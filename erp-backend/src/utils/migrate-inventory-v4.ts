import fs from 'fs';
import path from 'path';
import dns from 'dns';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

dns.setServers(['8.8.8.8', '1.1.1.1']);
dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });

import Batch from '../models/Batch.model';
import BatchLog from '../models/BatchLog.model';
import Product from '../models/Product.model';
import Business from '../models/Business.model';
import Invoice from '../models/Invoice.model';
import PurchaseBill from '../models/PurchaseBill.model';

function standardizeMasterText(val: any): string {
  if (typeof val !== 'string') return val;
  return val
    .replace(/\bFEBRICSS\b/gi, 'FABRICS')
    .replace(/\bFEBRICS\b/gi, 'FABRICS')
    .replace(/FEBRICS/gi, 'FABRICS')
    .replace(/FEBRIC\b/gi, 'FABRIC')
    .replace(/\bAMEJIG\b/gi, 'AMEJIYA')
    .replace(/AMEJIG/gi, 'AMEJIYA');
}

async function runMigration() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGO_URI is not set');
  await mongoose.connect(uri);
  const db = mongoose.connection.db!;

  const report: any = {
    startedAt: new Date().toISOString(),
    beforeStats: {},
    afterStats: {},
    batchReconciliations: [],
    masterDataUpdates: {},
    rateBackfills: 0,
    batchIdBackfills: 0,
    indexes: [],
  };

  // ── 0. Before Snapshot ─────────────────────────────────────────────────────
  report.beforeStats = {
    productsCount: await db.collection('products').countDocuments({}),
    batchesCount: await db.collection('batches').countDocuments({}),
    negativeBatchesCount: await db.collection('batches').countDocuments({ currentStock: { $lt: 0 } }),
    negativeOpeningStockCount: await db.collection('products').countDocuments({ openingStock: { $lt: 0 } }),
    zeroCostRateBatchesCount: await db.collection('batches').countDocuments({
      isActive: true,
      $or: [{ purchaseRate: null }, { purchaseRate: 0 }, { purchaseRate: { $exists: false } }],
    }),
  };

  // ── 1. Normalize Business.allowNegativeStock (default false) ───────────────
  await Business.updateMany(
    { allowNegativeStock: { $exists: false } },
    { $set: { allowNegativeStock: false } }
  );

  // ── 2. Reconcile Mismatched Batch Mapping (Phase 2.1 & 2.2) ────────────────
  // Target:
  //   PF-PRE-1226-COFFEE -> PF-D-COFFEE-1226-R1 (46.00 Meter)
  //   PF-PRE-1226-GREY   -> PF-DGREY-1226-R2   (8.25 Meter)
  const amejProdId = new mongoose.Types.ObjectId('6a3fa683e3e5429c229881ae');
  const mappingSpecs = [
    { wrongNo: 'PF-PRE-1226-COFFEE', rightNo: 'PF-D-COFFEE-1226-R1', expectedQty: 46 },
    { wrongNo: 'PF-PRE-1226-GREY', rightNo: 'PF-DGREY-1226-R2', expectedQty: 8.25 },
  ];

  for (const spec of mappingSpecs) {
    const wrongBatch = await Batch.findOne({ productId: amejProdId, batchNo: spec.wrongNo });
    const rightBatch = await Batch.findOne({ productId: amejProdId, batchNo: spec.rightNo });

    if (wrongBatch && rightBatch) {
      const beforeWrongStock = wrongBatch.currentStock;
      const beforeRightStock = rightBatch.currentStock;

      // Update Invoice references (e.g. INV/0249-26-27) from wrongNo to rightNo & rightBatch._id
      const invs = await Invoice.find({
        $or: [
          { 'lineItems.batchNo': spec.wrongNo },
          { 'lineItems.batches.batchNo': spec.wrongNo },
        ],
      });
      const updatedInvoices: string[] = [];
      for (const inv of invs) {
        let modified = false;
        for (const li of inv.lineItems as any[]) {
          if (String(li.productId) !== String(amejProdId)) continue;
          if (li.batchNo === spec.wrongNo) {
            li.batchNo = rightBatch.batchNo;
            li.batchId = rightBatch._id;
            modified = true;
          }
          if (Array.isArray(li.batches)) {
            for (const b of li.batches) {
              if (b.batchNo === spec.wrongNo) {
                b.batchNo = rightBatch.batchNo;
                b.batchId = rightBatch._id;
                modified = true;
              }
            }
          }
        }
        if (modified) {
          await inv.save();
          updatedInvoices.push(inv.invoiceNumber);
        }
      }

      // Reassign BatchLogs from wrongBatch._id to rightBatch._id (preserving audit trail)
      await BatchLog.updateMany(
        { batchId: wrongBatch._id },
        {
          $set: {
            batchId: rightBatch._id,
            notes: `Reconciled from mismatched batch ${spec.wrongNo} -> ${spec.rightNo}`,
          },
        }
      );

      // Reconcile stock: net sum of wrongBatch + rightBatch (46 + (-46) = 0; 8.25 + (-8.25) = 0)
      const reconciledStock = Math.max(0, Math.round(((rightBatch.currentStock || 0) + (wrongBatch.currentStock || 0)) * 10000) / 10000);
      rightBatch.currentStock = reconciledStock;
      await rightBatch.save();

      // Remove the orphaned phantom batch record so it cannot duplicate or show negative stock
      await Batch.deleteOne({ _id: wrongBatch._id });

      report.batchReconciliations.push({
        wrongBatch: spec.wrongNo,
        rightBatch: spec.rightNo,
        beforeWrongStock,
        beforeRightStock,
        afterRightStock: reconciledStock,
        updatedInvoices,
        action: 'Mapped invoice/logs to right batch, recalculated balance, deleted phantom negative batch',
      });
    }
  }

  // Fix typo in GT/4552.batches (PF-DCOFFEE-1226-R1 -> PF-D-COFFEE-1226-R1) & attach batchIds
  const gt4552 = await PurchaseBill.findById('6b213f45df2ee6ff3c14014a');
  if (gt4552 && Array.isArray(gt4552.batches)) {
    let changed = false;
    for (const b of gt4552.batches as any[]) {
      if (b.batchNo === 'PF-DCOFFEE-1226-R1') {
        b.batchNo = 'PF-D-COFFEE-1226-R1';
        changed = true;
      }
      const bDoc = await Batch.findOne({ productId: b.productId, batchNo: b.batchNo }).select('_id').lean();
      if (bDoc) {
        b.batchId = bDoc._id;
        changed = true;
      }
    }
    if (changed) {
      gt4552.markModified('batches');
      await gt4552.save();
    }
  }

  // Check duplicate / phantom stock on PREMIUM - AMEJIYA product
  const amejProd = await Product.findById(amejProdId);
  if (amejProd) {
    const beforeProdStock = amejProd.currentStock;
    const activeBatches = await Batch.find({ productId: amejProdId, isActive: true }).lean();
    const trueBatchSum = Math.round(
      activeBatches.reduce((s, b: any) => s + Math.max(0, Number(b.currentStock || 0)), 0) * 10000
    ) / 10000;
    // Note: actual batches sum = 2 + 18 + 12.5 + 0 + 0 + 0 + 1.65 + 0.8 = 34.95 Meter
    amejProd.currentStock = trueBatchSum;
    await amejProd.save();
    report.batchReconciliations.push({
      productId: String(amejProdId),
      productName: amejProd.name,
      beforeProductCurrentStock: beforeProdStock,
      afterProductCurrentStock: trueBatchSum,
      batchBreakdown: activeBatches.map((b: any) => ({
        batchNo: b.batchNo,
        currentStock: b.currentStock,
        purchaseRate: b.purchaseRate,
      })),
    });
  }

  // Fix typo AMEJIG-SR NO-02 -> AMEJIYA- SR NO-02 on INV/0050-26-27 (name consistency)
  await Invoice.updateMany(
    { 'lineItems.batchNo': 'AMEJIG-SR NO-02' },
    { $set: { 'lineItems.$[elem].batchNo': 'AMEJIYA- SR NO-02' } },
    { arrayFilters: [{ 'elem.batchNo': 'AMEJIG-SR NO-02' }] }
  );

  // ── 3. Master Data Standardization (FEBRICS -> FABRICS, AMEJIG -> AMEJIYA) ───
  const allProducts = await db.collection('products').find({}).toArray();
  let prodNamesUpdated = 0;
  for (const p of allProducts) {
    const newName = standardizeMasterText(p.name);
    const newPrint = standardizeMasterText(p.printName);
    const newGroup = standardizeMasterText(p.group);
    const newSubGroup = standardizeMasterText(p.subGroup);
    if (
      newName !== p.name ||
      newPrint !== p.printName ||
      newGroup !== p.group ||
      newSubGroup !== p.subGroup
    ) {
      await db.collection('products').updateOne(
        { _id: p._id },
        {
          $set: {
            ...(newName !== p.name ? { name: newName } : {}),
            ...(newPrint !== p.printName ? { printName: newPrint } : {}),
            ...(newGroup !== p.group ? { group: newGroup } : {}),
            ...(newSubGroup !== p.subGroup ? { subGroup: newSubGroup } : {}),
          },
        }
      );
      prodNamesUpdated++;
    }
  }
  report.masterDataUpdates.productsUpdated = prodNamesUpdated;

  const lineCollections = [
    'invoices',
    'purchasebills',
    'quotations',
    'purchaseorders',
    'purchasereturns',
    'salesreturns',
  ];
  for (const col of lineCollections) {
    const docs = await db.collection(col).find({
      $or: [
        { 'lineItems.productName': /FEBRIC|AMEJIG/i },
        { 'lineItems.printName': /FEBRIC|AMEJIG/i },
        { 'batches.productName': /FEBRIC|AMEJIG/i },
      ],
    }).toArray();
    let count = 0;
    for (const d of docs) {
      let dirty = false;
      if (Array.isArray(d.lineItems)) {
        for (const li of d.lineItems) {
          const n1 = standardizeMasterText(li.productName);
          const n2 = standardizeMasterText(li.printName);
          if (n1 !== li.productName) { li.productName = n1; dirty = true; }
          if (n2 !== li.printName) { li.printName = n2; dirty = true; }
        }
      }
      if (Array.isArray(d.batches)) {
        for (const b of d.batches) {
          const nb = standardizeMasterText(b.productName);
          if (nb !== b.productName) { b.productName = nb; dirty = true; }
        }
      }
      if (dirty) {
        await db.collection(col).updateOne(
          { _id: d._id },
          { $set: { lineItems: d.lineItems, ...(d.batches ? { batches: d.batches } : {}) } }
        );
        count++;
      }
    }
    report.masterDataUpdates[col] = count;
  }

  for (const col of ['boms', 'manufacturingorders', 'fabricwastages', 'cutpieceinventories']) {
    const docs = await db.collection(col).find({}).toArray();
    let count = 0;
    for (const d of docs) {
      const update: any = {};
      if (typeof d.productName === 'string' && /FEBRIC|AMEJIG/i.test(d.productName)) {
        update.productName = standardizeMasterText(d.productName);
      }
      if (typeof d.fabricName === 'string' && /FEBRIC|AMEJIG/i.test(d.fabricName)) {
        update.fabricName = standardizeMasterText(d.fabricName);
      }
      if (Array.isArray(d.components)) {
        let ch = false;
        for (const c of d.components) {
          const nn = standardizeMasterText(c.productName);
          if (nn !== c.productName) { c.productName = nn; ch = true; }
        }
        if (ch) update.components = d.components;
      }
      if (Array.isArray(d.rawMaterials)) {
        let ch = false;
        for (const r of d.rawMaterials) {
          const nn = standardizeMasterText(r.productName);
          if (nn !== r.productName) { r.productName = nn; ch = true; }
        }
        if (ch) update.rawMaterials = d.rawMaterials;
      }
      if (Object.keys(update).length > 0) {
        await db.collection(col).updateOne({ _id: d._id }, { $set: update });
        count++;
      }
    }
    report.masterDataUpdates[col] = count;
  }

  // ── 4. Normalize shadeNo & Backfill batch purchaseRate + batchId FKs ───────
  await db.collection('batches').updateMany(
    { $or: [{ shadeNo: null }, { shadeNo: { $exists: false } }] },
    { $set: { shadeNo: '' } }
  );

  // Backfill purchaseRate from PurchaseBills or Product.purchasePrice where batch.purchaseRate is 0/missing
  const rateMissingBatches = await db.collection('batches').find({
    $or: [{ purchaseRate: null }, { purchaseRate: 0 }, { purchaseRate: { $exists: false } }],
  }).toArray();
  const prodPriceMap = new Map<string, number>();
  const prodsLight = await db.collection('products').find({}, { projection: { purchasePrice: 1 } }).toArray();
  prodsLight.forEach(p => prodPriceMap.set(String(p._id), Number(p.purchasePrice || 0)));

  for (const b of rateMissingBatches) {
    let rate = 0;
    if (b.purchaseBillId) {
      const pb = await db.collection('purchasebills').findOne({ _id: b.purchaseBillId });
      const bEntry = (pb?.batches || []).find((x: any) => String(x.productId) === String(b.productId) && x.batchNo === b.batchNo);
      const liEntry = (pb?.lineItems || []).find((x: any) => String(x.productId) === String(b.productId));
      rate = Number(bEntry?.purchaseRate || liEntry?.rate || 0);
    }
    if (!rate) rate = prodPriceMap.get(String(b.productId)) || 0;
    if (rate >= 0) {
      await db.collection('batches').updateOne({ _id: b._id }, { $set: { purchaseRate: rate } });
      report.rateBackfills++;
    }
  }

  // Backfill batchId FKs on Invoices & InventoryAdjustments where batchNo matches
  const allBatches = await db.collection('batches').find({}, { projection: { businessId: 1, productId: 1, batchNo: 1 } }).toArray();
  const batchLookup = new Map<string, any>();
  allBatches.forEach(b => batchLookup.set(`${b.businessId}__${b.productId}__${b.batchNo}`, b._id));

  const invList = await db.collection('invoices').find({
    $or: [{ 'lineItems.batchNo': { $exists: true, $ne: '' } }, { 'lineItems.batches.0': { $exists: true } }],
  }).toArray();
  for (const inv of invList) {
    let changed = false;
    for (const li of inv.lineItems || []) {
      if (li.productId && li.batchNo && !li.batchId) {
        const bId = batchLookup.get(`${inv.businessId}__${li.productId}__${String(li.batchNo).trim()}`);
        if (bId) { li.batchId = bId; changed = true; report.batchIdBackfills++; }
      }
      if (Array.isArray(li.batches)) {
        for (const b of li.batches) {
          if (li.productId && b.batchNo && !b.batchId) {
            const bId = batchLookup.get(`${inv.businessId}__${li.productId}__${String(b.batchNo).trim()}`);
            if (bId) { b.batchId = bId; changed = true; report.batchIdBackfills++; }
          }
        }
      }
    }
    if (changed) {
      await db.collection('invoices').updateOne({ _id: inv._id }, { $set: { lineItems: inv.lineItems } });
    }
  }

  // ── 5. Migrate Batch Unique Index to (businessId, productId, batchNo, shadeNo) ─
  const existingIndexes = await db.collection('batches').indexes();
  if (existingIndexes.some(ix => ix.name === 'businessId_1_productId_1_batchNo_1')) {
    await db.collection('batches').dropIndex('businessId_1_productId_1_batchNo_1');
  }
  await Batch.syncIndexes();
  report.indexes = await db.collection('batches').indexes();

  // ── 6. Audit existing negative openingStock (set >= 0 only if present) ────────
  const negOpening = await db.collection('products').countDocuments({ openingStock: { $lt: 0 } });
  if (negOpening > 0) {
    await db.collection('products').updateMany({ openingStock: { $lt: 0 } }, { $set: { openingStock: 0 } });
  }

  // ── 7. After Snapshot ─────────────────────────────────────────────────────
  report.afterStats = {
    productsCount: await db.collection('products').countDocuments({}),
    batchesCount: await db.collection('batches').countDocuments({}),
    negativeBatchesCount: await db.collection('batches').countDocuments({ currentStock: { $lt: 0 } }),
    negativeOpeningStockCount: await db.collection('products').countDocuments({ openingStock: { $lt: 0 } }),
    zeroCostRateBatchesCount: await db.collection('batches').countDocuments({
      isActive: true,
      $or: [{ purchaseRate: null }, { purchaseRate: 0 }, { purchaseRate: { $exists: false } }],
    }),
  };
  report.finishedAt = new Date().toISOString();

  const reportPath = path.join(__dirname, '..', '..', 'backups', 'cleanup_report_v4_0_1.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log('MIGRATION COMPLETE. Report saved to:', reportPath);
  console.log(JSON.stringify(report, null, 2));

  await mongoose.disconnect();
}

runMigration().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
