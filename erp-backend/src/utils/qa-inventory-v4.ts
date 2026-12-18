import dns from 'dns';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import Business from '../models/Business.model';
import Product from '../models/Product.model';
import Batch from '../models/Batch.model';
import BatchLog from '../models/BatchLog.model';
import { getStockItemDetailReport } from '../controllers/reports.inventoryCustomer.controller';
import {
  InventoryValidationError,
  atomicAdjustBatchStock,
  generateAutoBatchCode,
  isNegativeStockAllowed,
  normalizeStockQty,
  resolveStrictExistingBatch,
  runWithTransactionFallback,
} from './inventorySafety';

function assert(cond: boolean, message: string) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${message}`);
}

async function runQA() {
  try {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  } catch {
    /* ignore */
  }
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) throw new Error('MONGODB_URI missing');
  await mongoose.connect(uri);

  let testBusinessId: mongoose.Types.ObjectId | null = null;
  const results: Array<{ tc: string; status: 'PASS' | 'FAIL'; details: string }> = [];

  try {
    const biz: any = await Business.create({
      businessName: '__QA_INVENTORY_V4_TEMP__',
      ownerName: 'QA Runner',
      mobile: '9999999999',
      email: 'qa-inventory-temp@bizerp.local',
      businessType: 'Retail',
      address: { state: 'Gujarat' },
    });
    testBusinessId = biz._id as mongoose.Types.ObjectId;

    // ─── TC1: Negative Stock Prevention & Insufficient Error Text ───
    const prod1: any = await Product.create({
      businessId: testBusinessId,
      name: 'QA FABRIC ROLL',
      unit: 'Meter',
      purchasePrice: 155,
      sellingPrice: 280,
      currentStock: 50,
      openingStock: 0,
      enableTracking: true,
    });
    const b1: any = await Batch.create({
      businessId: testBusinessId,
      productId: prod1._id,
      batchNo: 'QA-ROLL-01',
      shadeNo: '',
      currentStock: 50,
      purchaseRate: 155,
      salePrice: 280,
      mrp: 350,
      rack: 'R1',
      location: 'Main',
    });

    const allowNegDefault = await isNegativeStockAllowed(testBusinessId);
    assert(allowNegDefault === false, 'allowNegativeStock must default to false');

    let caughtInsufficient = '';
    try {
      await runWithTransactionFallback(async (session) => {
        await atomicAdjustBatchStock({
          businessId: testBusinessId,
          productId: prod1._id,
          batchId: b1._id,
          delta: -60,
          unit: 'Meter',
          allowNegative: false,
          session,
        });
      });
    } catch (e: any) {
      caughtInsufficient = e?.message || '';
    }
    const b1AfterReject: any = await Batch.findById(b1._id).lean();
    assert(
      caughtInsufficient === 'Insufficient stock in selected batch (Available: 50 Meter)',
      `Unexpected error text: "${caughtInsufficient}"`
    );
    assert(b1AfterReject.currentStock === 50, 'Batch stock mutated after rejected deduction');
    results.push({
      tc: 'TC1: Insufficient Stock Rejection',
      status: 'PASS',
      details: `Error="${caughtInsufficient}"; Batch stock remained 50 Meter`,
    });

    // ─── TC2: Mandatory Batch Validation, Auto-Batch & Strict Stock-Out Lookup ───
    let blankRejected = false;
    try {
      await Batch.create({
        businessId: testBusinessId,
        productId: prod1._id,
        batchNo: '-',
        currentStock: 5,
      });
    } catch {
      blankRejected = true;
    }
    assert(blankRejected, 'Blank/"-" batchNo must be rejected by Batch schema');

    let nonExistentOutRejected = false;
    try {
      await resolveStrictExistingBatch({
        businessId: testBusinessId,
        productId: prod1._id,
        batchNo: 'NON-EXISTENT-ARBITRARY-BATCH',
      });
    } catch (e: any) {
      nonExistentOutRejected = e instanceof InventoryValidationError;
    }
    assert(nonExistentOutRejected, 'Arbitrary manual batch on Stock Out must be rejected');

    const auto1 = await generateAutoBatchCode(testBusinessId, prod1._id);
    assert(/^AUTO-\d{8}-\d{2}$/.test(auto1), `Invalid auto-batch format: ${auto1}`);
    const bAuto: any = await Batch.create({
      businessId: testBusinessId,
      productId: prod1._id,
      batchNo: auto1,
      currentStock: 10,
      purchaseRate: 155,
      salePrice: 280,
      mrp: 350,
    });
    const auto2 = await generateAutoBatchCode(testBusinessId, prod1._id);
    assert(auto1 !== auto2 && auto2.endsWith('-02'), `Expected sequence increment, got ${auto2}`);
    await Batch.deleteOne({ _id: bAuto._id });
    results.push({
      tc: 'TC2: Mandatory Batch, Strict Lookup & AUTO Batch Code',
      status: 'PASS',
      details: `Rejected "-" & non-existent Out batch; generated sequential ${auto1} -> ${auto2}`,
    });

    // ─── TC3 & TC7: Parent-to-CUT Split & Batch-Level Cost Valuation ───
    const prodVal: any = await Product.create({
      businessId: testBusinessId,
      name: 'QA VALUATION FABRIC',
      unit: 'Meter',
      purchasePrice: 200, // generic rate differs deliberately
      sellingPrice: 320,
      currentStock: 140,
      enableTracking: true,
    });
    const parentBatch: any = await Batch.create({
      businessId: testBusinessId,
      productId: prodVal._id,
      batchNo: 'VAL-ROLL-155',
      shadeNo: 'LOT-A',
      currentStock: 100,
      purchaseRate: 155,
      salePrice: 320,
      mrp: 400,
      rack: 'R2',
      location: 'Main',
    });
    await Batch.create({
      businessId: testBusinessId,
      productId: prodVal._id,
      batchNo: 'VAL-ROLL-170',
      shadeNo: 'LOT-B',
      currentStock: 40,
      purchaseRate: 170,
      salePrice: 340,
      mrp: 420,
      rack: 'R3',
      location: 'Main',
    });

    const beforeTotalVal = 100 * 155 + 40 * 170; // 15500 + 6800 = 22300
    await runWithTransactionFallback(async (session) => {
      await atomicAdjustBatchStock({
        businessId: testBusinessId,
        productId: prodVal._id,
        batchId: parentBatch._id,
        delta: -10,
        unit: 'Meter',
        allowNegative: false,
        session,
      });
      const createdArr: any[] = await Batch.create(
        [
          {
            businessId: testBusinessId!,
            productId: prodVal._id,
            batchNo: 'VAL-ROLL-155-CUT',
            shadeNo: 'LOT-A',
            rack: 'CUT',
            location: 'Main',
            currentStock: 10,
            purchaseRate: parentBatch.purchaseRate,
            salePrice: parentBatch.salePrice,
            mrp: parentBatch.mrp,
            parentBatchId: parentBatch._id,
            parentBatchNo: parentBatch.batchNo,
          },
        ],
        session ? { session } : undefined
      );
      const cutBatch = createdArr[0];
      const dummyUserId = new mongoose.Types.ObjectId();
      await BatchLog.insertMany(
        [
          {
            businessId: testBusinessId!,
            productId: prodVal._id,
            batchId: parentBatch._id,
            action: 'ADJUSTMENT',
            quantityChanged: -10,
            currentStock: 90,
            documentType: 'Adjustment',
            userId: dummyUserId,
          },
          {
            businessId: testBusinessId!,
            productId: prodVal._id,
            batchId: cutBatch._id,
            action: 'ADJUSTMENT',
            quantityChanged: 10,
            currentStock: 10,
            documentType: 'Adjustment',
            userId: dummyUserId,
          },
        ],
        session ? { session } : {}
      );
    });

    const valBatches: any[] = await Batch.find({ businessId: testBusinessId, productId: prodVal._id }).lean();
    const afterTotalQty = valBatches.reduce((s, b) => s + Number(b.currentStock || 0), 0);
    const afterTotalVal = valBatches.reduce((s, b) => s + Number(b.currentStock || 0) * Number(b.purchaseRate || 0), 0);
    const cutCreated = valBatches.find((b) => b.batchNo === 'VAL-ROLL-155-CUT');
    assert(afterTotalQty === 140, `Expected qty 140, got ${afterTotalQty}`);
    assert(afterTotalVal === beforeTotalVal, `Valuation drift: before=${beforeTotalVal}, after=${afterTotalVal}`);
    assert(cutCreated?.purchaseRate === 155, 'CUT batch did not inherit parent purchaseRate 155');
    results.push({
      tc: 'TC3 & TC7: Parent-to-CUT & Multi-Rate Valuation',
      status: 'PASS',
      details: `Total Qty=${afterTotalQty}m invariant; Total Val=₹${afterTotalVal.toFixed(2)} (Parent 90*155 + CUT 10*155 + B2 40*170)`,
    });

    // ─── TC4: Negative Opening Stock Validation ───
    let negOpeningRejected = false;
    try {
      await Product.create({
        businessId: testBusinessId,
        name: 'QA NEG OPENING',
        unit: 'Meter',
        openingStock: -5,
        currentStock: 0,
      });
    } catch {
      negOpeningRejected = true;
    }
    assert(negOpeningRejected, 'Negative openingStock must be rejected');
    results.push({
      tc: 'TC4: Opening Stock >= 0 Constraint',
      status: 'PASS',
      details: 'Schema validation rejected openingStock=-5',
    });

    // ─── TC5: Ledger Math & Live Standardized Product Check ───
    const standardizedCount = await Product.countDocuments({ name: /FEBRICS|AMEJIG/i });
    const liveAmejiya: any = await Product.findById('6a3fa683e3e5429c229881ae').lean();
    const liveAmejiyaBatches: any[] = liveAmejiya
      ? await Batch.find({ productId: liveAmejiya._id, isActive: true }).lean()
      : [];
    const liveBatchSum = normalizeStockQty(
      liveAmejiyaBatches.reduce((s, b) => s + Number(b.currentStock || 0), 0)
    );
    assert(standardizedCount === 0, `Found unstandardized product names: ${standardizedCount}`);
    assert(
      !liveAmejiya || Math.abs(Number(liveAmejiya.currentStock || 0) - liveBatchSum) < 0.01,
      `Live product stock (${liveAmejiya?.currentStock}) != batch sum (${liveBatchSum})`
    );
    results.push({
      tc: 'TC5: Live DB Math & Master Data Standardization',
      status: 'PASS',
      details: `Remaining FEBRICS/AMEJIG=${standardizedCount}; AMEJIYA (${liveAmejiya?.name}) stock=${liveAmejiya?.currentStock}m == batchSum=${liveBatchSum}m`,
    });

    // ─── TC6: Duplicate Batch Prevention Unique Index ───
    let dupBlocked = false;
    try {
      await Batch.create({
        businessId: testBusinessId,
        productId: prod1._id,
        batchNo: 'QA-ROLL-01',
        shadeNo: '',
        currentStock: 20,
        salePrice: 280,
        mrp: 350,
      });
    } catch (e: any) {
      if (e?.code === 11000) dupBlocked = true;
    }
    assert(dupBlocked, 'Duplicate (businessId, productId, batchNo, shadeNo="") was not blocked by unique index');
    results.push({
      tc: 'TC6: Duplicate (businessId, productId, batchNo, shadeNo) Unique Index',
      status: 'PASS',
      details: 'MongoDB E11000 blocked duplicate batch + empty shade combination',
    });

    // ─── TC8: Report Controller Verification (Search, Formula & No Blank Phantom Duplicate) ───
    if (liveAmejiya) {
      let reportPayload: any = null;
      const mockRes: any = {
        status: () => mockRes,
        json: (body: any) => {
          reportPayload = body;
          return mockRes;
        },
      };
      await getStockItemDetailReport(
        {
          user: { businessId: String(liveAmejiya.businessId) },
          query: { productId: String(liveAmejiya._id) },
        } as any,
        mockRes
      );
      const rows: any[] = reportPayload?.data?.batchStockRows || [];
      const blankPhantom = rows.find((r) => !r.batchNo || r.batchNo === '-');
      assert(!blankPhantom, `Found phantom blank batch row in report: ${JSON.stringify(blankPhantom)}`);
      for (const r of rows) {
        const expectedClosing = normalizeStockQty(Number(r.openingQty || 0) + Number(r.inQty || 0) - Number(r.outQty || 0));
        assert(
          Math.abs(expectedClosing - Number(r.closingQty || 0)) < 0.02,
          `Closing formula mismatch for ${r.batchNo}: ${expectedClosing} vs ${r.closingQty}`
        );
      }

      let filteredPayload: any = null;
      await getStockItemDetailReport(
        {
          user: { businessId: String(liveAmejiya.businessId) },
          query: { productId: String(liveAmejiya._id), search: 'PF-PRE-1226-D.COFFEE' },
        } as any,
        { status: () => ({ json: () => {} }), json: (b: any) => (filteredPayload = b) } as any
      );
      const filteredRows: any[] = filteredPayload?.data?.batchStockRows || [];
      assert(
        filteredRows.length === 1 && filteredRows[0].batchNo === 'PF-PRE-1226-D.COFFEE',
        `Expected 1 filtered row for PF-PRE-1226-D.COFFEE, got ${filteredRows.length}`
      );
      results.push({
        tc: 'TC8: Stock Detail Report Formula, Filter & Zero Blank-Batch Duplication',
        status: 'PASS',
        details: `Verified ${rows.length} rows on ${liveAmejiya.name}; 0 blank phantom rows; search filter matched PF-PRE-1226-D.COFFEE (${filteredRows[0].closingQty}m @ ₹${filteredRows[0].stockValue})`,
      });
    }

    console.log('=== QA INTEGRATION SUITE RESULTS ===');
    console.log(JSON.stringify(results, null, 2));
  } finally {
    if (testBusinessId) {
      await BatchLog.deleteMany({ businessId: testBusinessId });
      await Batch.deleteMany({ businessId: testBusinessId });
      await Product.deleteMany({ businessId: testBusinessId });
      await Business.deleteOne({ _id: testBusinessId });
    }
    await mongoose.disconnect();
  }
}

runQA().catch((err) => {
  console.error('QA FAILED:', err);
  process.exit(1);
});
