import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import Estimation from '../models/Estimation.model';
import Business from '../models/Business.model';
import Quotation from '../models/Quotation.model';
import { generateSequenceNumber } from '../utils/sequenceGenerator';
import { buildDocumentShareTokens, generateDocumentShareToken } from '../utils/shareToken';
import {
  calculateCurtainRow,
  calculateCurtainSummary,
  calculateRomanBlindsRow,
  calculateRomanBlindsSummary,
  calculateBlindsRow,
  calculateBlindsSummary,
  calculateMattressRow,
  calculateMattressSummary,
  calculateMosquitoRow,
  calculateMosquitoSummary,
  roundCurrency,
} from '../utils/estimationCalculator';

function computeEstimationPayload(body: any) {
  const curtainRaw: any[] = Array.isArray(body.curtainItems) ? body.curtainItems : [];
  let romanRaw: any[] = Array.isArray(body.romanItems) ? body.romanItems : [];
  let blindsRaw: any[] = Array.isArray(body.blindsItems) ? body.blindsItems : [];
  const mattressRaw: any[] = Array.isArray(body.mattressItems) ? body.mattressItems : [];
  const mosquitoRaw: any[] = Array.isArray(body.mosquitoItems) ? body.mosquitoItems : [];

  // Backward compatibility: split legacy roman rows out of blindsItems if romanItems not provided
  if (romanRaw.length === 0 && blindsRaw.some((r) => r?.blindType === 'roman')) {
    romanRaw = blindsRaw
      .filter((r) => r?.blindType === 'roman')
      .map((r) => ({ ...r, ratePerMeter: r.ratePerMeter ?? r.ratePerSqFt ?? 0 }));
    blindsRaw = blindsRaw.filter((r) => r?.blindType !== 'roman');
  }

  const curtainSettings = body.curtainSettings || {};
  const curtainExtras = body.curtainSummary || body.curtainExtras || {};
  const romanSettings = body.romanSettings || {};
  const romanExtras = body.romanSummary || body.romanExtras || {};
  const blindsSettings = body.blindsSettings || {};
  const blindsExtras = body.blindsSummary || body.blindsExtras || {};
  const mattressExtras = body.mattressSummary || body.mattressExtras || {};
  const mosquitoSettings = body.mosquitoSettings || {};
  const mosquitoExtras = body.mosquitoSummary || body.mosquitoExtras || {};

  const curtainItems = curtainRaw.map((row) => calculateCurtainRow(row, curtainSettings));
  const curtainSummary = calculateCurtainSummary(curtainItems, curtainSettings, curtainExtras);
  const romanItems = romanRaw.map((row) => calculateRomanBlindsRow(row, romanSettings));
  const romanSummary = calculateRomanBlindsSummary(romanItems, romanSettings, romanExtras);
  const blindsItems = blindsRaw.map((row) => calculateBlindsRow(row, blindsSettings));
  const blindsSummary = calculateBlindsSummary(blindsItems, blindsExtras);
  const mattressItems = mattressRaw.map((row) => calculateMattressRow(row));
  const mattressSummary = calculateMattressSummary(mattressItems, mattressExtras);
  const mosquitoItems = mosquitoRaw.map((row) => calculateMosquitoRow(row, mosquitoSettings));
  const mosquitoSummary = calculateMosquitoSummary(mosquitoItems, mosquitoSettings, mosquitoExtras);

  const curtainTotal = curtainSummary.grandSectionTotal;
  const romanTotal = romanSummary.grandSectionTotal;
  const blindsTotal = blindsSummary.grandSectionTotal;
  const mattressTotal = mattressSummary.grandSectionTotal;
  const mosquitoTotal = mosquitoSummary.grandSectionTotal;
  const grandTotal = roundCurrency(
    curtainTotal + romanTotal + blindsTotal + mattressTotal + mosquitoTotal
  );

  return {
    curtainItems,
    curtainSummary,
    romanItems,
    romanSummary,
    blindsItems,
    blindsSummary,
    mattressItems,
    mattressSummary,
    mosquitoItems,
    mosquitoSummary,
    curtainTotal,
    romanTotal,
    blindsTotal,
    mattressTotal,
    mosquitoTotal,
    grandTotal,
  };
}

async function resolveUniqueEstimateNumber(businessId: string, requestedNumber?: string): Promise<string> {
  const business = await Business.findById(businessId);
  const fyStart = business?.financialYearStart || 4;
  const seqConfig = business?.documentSequences?.get('ESTIMATION');
  let nextNum = seqConfig?.nextNumber || 1;
  const format = seqConfig?.format || 'ESTB-YYYY-SEQ';

  if (requestedNumber && requestedNumber.trim()) {
    const clean = requestedNumber.trim();
    const exists = await Estimation.exists({ businessId, estimateNumber: clean });
    if (!exists) return clean;
  }

  let candidate = generateSequenceNumber(format, nextNum, fyStart);
  let guard = 0;
  while ((await Estimation.exists({ businessId, estimateNumber: candidate })) && guard < 100) {
    nextNum += 1;
    guard += 1;
    candidate = generateSequenceNumber(format, nextNum, fyStart);
  }

  await Business.findByIdAndUpdate(businessId, {
    $set: {
      'documentSequences.ESTIMATION': {
        nextNumber: nextNum + 1,
        format,
        resetMonthly: seqConfig?.resetMonthly ?? false,
      },
    },
  });

  return candidate;
}

// GET /api/v1/estimations/next-number
export const getNextEstimateNumber = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const business = await Business.findById(businessId);
    const fyStart = business?.financialYearStart || 4;
    const seqConfig = business?.documentSequences?.get('ESTIMATION');
    let nextNum = seqConfig?.nextNumber || 1;
    const format = seqConfig?.format || 'ESTB-YYYY-SEQ';

    let candidate = generateSequenceNumber(format, nextNum, fyStart);
    let guard = 0;
    while ((await Estimation.exists({ businessId, estimateNumber: candidate })) && guard < 50) {
      nextNum += 1;
      guard += 1;
      candidate = generateSequenceNumber(format, nextNum, fyStart);
    }

    res.json({ nextEstimateNumber: candidate });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};

// GET /api/v1/estimations
export const getEstimations = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const { search, status, customerId, limit = '50' } = req.query as Record<string, string>;
    const query: any = { businessId };
    if (status && status !== 'ALL') query.status = status;
    if (customerId) query.customerId = customerId;
    if (search && search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      query.$or = [
        { estimateNumber: regex },
        { 'customerSnapshot.name': regex },
        { 'customerSnapshot.mobile': regex },
      ];
    }

    const estimations = await Estimation.find(query)
      .populate('customerId', 'name mobile billingAddress')
      .sort({ estimateDate: -1, createdAt: -1 })
      .limit(Math.min(200, Math.max(1, parseInt(limit) || 50)))
      .lean();

    const estimationsWithTokens = estimations.map((est: any) => ({
      ...est,
      shareToken: generateDocumentShareToken('estimation', String(est._id), String(est.businessId), 'Original Copy'),
    }));

    res.json({ estimations: estimationsWithTokens });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};

// GET /api/v1/estimations/:id
export const getEstimation = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const estimation = await Estimation.findOne({
      _id: req.params['id'],
      businessId: req.user!.businessId,
    }).populate('customerId', 'name mobile email gstin billingAddress');

    if (!estimation) {
      res.status(404).json({ message: 'Estimate not found' });
      return;
    }
    const estObj = estimation.toObject();
    const idStr = String(estimation._id);
    const bizStr = String(estimation.businessId);
    res.json({
      estimation: {
        ...estObj,
        shareToken: generateDocumentShareToken('estimation', idStr, bizStr, 'Original Copy'),
        shareTokens: buildDocumentShareTokens('estimation', idStr, bizStr),
      },
    });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};

// POST /api/v1/estimations
export const createEstimation = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const computed = computeEstimationPayload(req.body);
    const estimateNumber = await resolveUniqueEstimateNumber(businessId, req.body.estimateNumber);

    const customerSnapshot = {
      name: (req.body.customerSnapshot?.name || 'Walk-in Customer').trim(),
      mobile: (req.body.customerSnapshot?.mobile || '').trim(),
      address: (req.body.customerSnapshot?.address || '').trim(),
      gstin: (req.body.customerSnapshot?.gstin || '').trim(),
    };

    const estDate = req.body.estimateDate ? new Date(req.body.estimateDate) : new Date();
    const defaultValidUntil = new Date(estDate.getTime() + 15 * 24 * 60 * 60 * 1000);

    const estimation = await Estimation.create({
      businessId,
      estimateNumber,
      estimateDate: estDate,
      validUntil: req.body.validUntil ? new Date(req.body.validUntil) : defaultValidUntil,
      customerId: req.body.customerId || undefined,
      customerSnapshot,
      curtainSettings: req.body.curtainSettings,
      romanSettings: req.body.romanSettings,
      blindsSettings: req.body.blindsSettings,
      mattressSettings: req.body.mattressSettings,
      mosquitoSettings: req.body.mosquitoSettings,
      ...computed,
      notes: req.body.notes || '',
      status: req.body.status === 'Draft' ? 'Draft' : 'Saved',
      createdBy: req.user!.userId,
    });

    const estObj = estimation.toObject();
    const idStr = String(estimation._id);
    const bizStr = String(estimation.businessId);
    res.status(201).json({
      estimation: {
        ...estObj,
        shareToken: generateDocumentShareToken('estimation', idStr, bizStr, 'Original Copy'),
        shareTokens: buildDocumentShareTokens('estimation', idStr, bizStr),
      },
    });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};

// PUT /api/v1/estimations/:id
export const updateEstimation = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const existing = await Estimation.findOne({ _id: req.params['id'], businessId });
    if (!existing) {
      res.status(404).json({ message: 'Estimate not found' });
      return;
    }

    const computed = computeEstimationPayload(req.body);
    const customerSnapshot = {
      name: (req.body.customerSnapshot?.name || existing.customerSnapshot?.name || 'Walk-in Customer').trim(),
      mobile: (req.body.customerSnapshot?.mobile ?? existing.customerSnapshot?.mobile ?? '').trim(),
      address: (req.body.customerSnapshot?.address ?? existing.customerSnapshot?.address ?? '').trim(),
      gstin: (req.body.customerSnapshot?.gstin ?? existing.customerSnapshot?.gstin ?? '').trim(),
    };

    const updatePayload: any = {
      estimateDate: req.body.estimateDate ? new Date(req.body.estimateDate) : existing.estimateDate,
      validUntil:
        req.body.validUntil !== undefined
          ? req.body.validUntil
            ? new Date(req.body.validUntil)
            : null
          : existing.validUntil,
      customerId: req.body.customerId || null,
      customerSnapshot,
      curtainSettings: req.body.curtainSettings || existing.curtainSettings,
      romanSettings: req.body.romanSettings || existing.romanSettings,
      blindsSettings: req.body.blindsSettings || existing.blindsSettings,
      mattressSettings: req.body.mattressSettings || existing.mattressSettings,
      mosquitoSettings: req.body.mosquitoSettings || existing.mosquitoSettings,
      ...computed,
      notes: req.body.notes ?? existing.notes,
    };

    if (req.body.estimateNumber && req.body.estimateNumber.trim() !== existing.estimateNumber) {
      const clean = req.body.estimateNumber.trim();
      const dup = await Estimation.exists({ businessId, estimateNumber: clean, _id: { $ne: existing._id } });
      if (!dup) updatePayload.estimateNumber = clean;
    }

    const estimation = await Estimation.findOneAndUpdate(
      { _id: existing._id, businessId },
      { $set: updatePayload },
      { new: true }
    );

    if (!estimation) {
      res.status(404).json({ message: 'Estimate not found' });
      return;
    }
    const estObj = estimation.toObject();
    const idStr = String(estimation._id);
    const bizStr = String(estimation.businessId);
    res.json({
      estimation: {
        ...estObj,
        shareToken: generateDocumentShareToken('estimation', idStr, bizStr, 'Original Copy'),
        shareTokens: buildDocumentShareTokens('estimation', idStr, bizStr),
      },
    });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};

// DELETE /api/v1/estimations/:id
export const deleteEstimation = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const deleted = await Estimation.findOneAndDelete({
      _id: req.params['id'],
      businessId: req.user!.businessId,
    });
    if (!deleted) {
      res.status(404).json({ message: 'Estimate not found' });
      return;
    }
    res.json({ message: 'Estimate deleted' });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};

// POST /api/v1/estimations/:id/convert-to-quotation
export const convertEstimationToQuotation = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const businessId = req.user!.businessId;
    const estimation = await Estimation.findOne({ _id: req.params['id'], businessId });
    if (!estimation) {
      res.status(404).json({ message: 'Estimate not found' });
      return;
    }

    // Prevent duplicate quotation creation if already converted
    if (estimation.convertedQuotationId) {
      const existingQuotation = await Quotation.findOne({
        _id: estimation.convertedQuotationId,
        businessId,
      });
      if (existingQuotation && existingQuotation.status !== 'Cancelled') {
        res.status(200).json({
          alreadyConverted: true,
          quotation: existingQuotation,
          estimation,
          message: `Estimate already converted to Quotation ${existingQuotation.quotationNumber}`,
        });
        return;
      }
    }

    // Recompute totals cleanly before mapping to Quotation
    const curtainItems = (estimation.curtainItems || []).map((r: any) =>
      calculateCurtainRow(r.toObject ? r.toObject() : r, estimation.curtainSettings)
    );
    const curtainSummary = calculateCurtainSummary(
      curtainItems,
      estimation.curtainSettings,
      estimation.curtainSummary || {}
    );
    const rawRoman = (estimation.romanItems || []).map((r: any) => (r.toObject ? r.toObject() : r));
    const rawBlindsAll = (estimation.blindsItems || []).map((r: any) => (r.toObject ? r.toObject() : r));
    const romanItems = (
      rawRoman.length > 0
        ? rawRoman
        : rawBlindsAll
            .filter((r: any) => r?.blindType === 'roman')
            .map((r: any) => ({ ...r, ratePerMeter: r.ratePerMeter ?? r.ratePerSqFt ?? 0 }))
    ).map((r: any) => calculateRomanBlindsRow(r, estimation.romanSettings));
    const romanSummary = calculateRomanBlindsSummary(
      romanItems,
      estimation.romanSettings,
      estimation.romanSummary || {}
    );
    const blindsItems = rawBlindsAll
      .filter((r: any) => r?.blindType !== 'roman')
      .map((r: any) => calculateBlindsRow(r, estimation.blindsSettings));
    const blindsSummary = calculateBlindsSummary(
      blindsItems,
      estimation.blindsSummary || {}
    );
    const mattressItems = (estimation.mattressItems || []).map((r: any) => calculateMattressRow(r));
    const mattressSummary = calculateMattressSummary(
      mattressItems,
      estimation.mattressSummary || {}
    );
    const mosquitoItems = (estimation.mosquitoItems || []).map((r: any) =>
      calculateMosquitoRow(r, estimation.mosquitoSettings)
    );
    const mosquitoSummary = calculateMosquitoSummary(
      mosquitoItems,
      estimation.mosquitoSettings,
      estimation.mosquitoSummary || {}
    );

    const lineItems: any[] = [];

    for (const c of curtainItems) {
      if (c.totalAmount <= 0 && c.totalMeters <= 0) continue;
      const roomLabel = c.areaName?.trim() || 'Curtain';
      if (c.fabricAmount > 0 || c.totalMeters > 0) {
        const clothPart = c.clothInfo?.trim() ? ` | ${c.clothInfo.trim()}` : '';
        lineItems.push({
          productName: `${roomLabel} — Curtain Fabric`,
          description: `Size: ${c.height} ${c.heightUnit} × ${c.width} ${c.widthUnit}${clothPart} | ${c.numberOfPana} Panna | Cut Ht: ${c.cutHeightMeters.toFixed(2)} m (+${c.heightMargin}" margin)`,
          quantity: Number(c.totalMeters.toFixed(2)) || 1,
          unit: 'Mtr',
          rate: c.ratePerMeter,
          discount: 0,
          taxableAmount: c.fabricAmount,
          gstRate: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: c.fabricAmount,
        });
      }
      if (c.stitchingAmount > 0) {
        lineItems.push({
          productName: `${roomLabel} — Curtain Stitching`,
          description: `${c.numberOfPana} Panna × ₹${c.stitchingPerPart}/Panna`,
          quantity: c.numberOfPana || 1,
          unit: 'Panna',
          rate: c.stitchingPerPart,
          discount: 0,
          taxableAmount: c.stitchingAmount,
          gstRate: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: c.stitchingAmount,
        });
      }
      if (c.asterEnabled && (Number(c.asterAmount || 0) > 0 || Number(c.asterMeters || 0) > 0)) {
        const asterMtrs = Number(c.asterMeters || c.totalMeters || 0);
        const asterRate = Number(c.asterRatePerMeter || 0);
        const asterAmt = Number(c.asterAmount || 0);
        const srPart = c.asterSrNo?.trim() ? ` (${c.asterSrNo.trim()})` : '';
        lineItems.push({
          productName: `${roomLabel} — Aster Lining`,
          description: `${c.asterProduct?.trim() || 'Aster Lining'}${srPart} | Matched to Curtain ${asterMtrs.toFixed(2)} Mtr`,
          quantity: Number(asterMtrs.toFixed(2)) || 1,
          unit: 'Mtr',
          rate: asterRate,
          discount: 0,
          taxableAmount: asterAmt,
          gstRate: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: asterAmt,
        });
      }
    }

    if (curtainItems.length > 0) {
      if (curtainSummary.trackCost > 0) {
        lineItems.push({
          productName: 'Curtain Track / Channel',
          description: `${curtainSummary.trackFeet} Ft × ₹${curtainSummary.trackRatePerFt}/Ft`,
          quantity: curtainSummary.trackFeet || 1,
          unit: 'Ft',
          rate: curtainSummary.trackRatePerFt,
          discount: 0,
          taxableAmount: curtainSummary.trackCost,
          gstRate: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: curtainSummary.trackCost,
        });
      }
      if (curtainSummary.installationCharge > 0) {
        lineItems.push({
          productName: 'Curtain Installation Charge',
          description: `${curtainSummary.installationWindows} Window(s) × ₹${curtainSummary.installationRatePerWindow}/Window — Fitting & hardware mounting`,
          quantity: curtainSummary.installationWindows || 1,
          unit: 'Window',
          rate: curtainSummary.installationRatePerWindow || curtainSummary.installationCharge,
          discount: 0,
          taxableAmount: curtainSummary.installationCharge,
          gstRate: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: curtainSummary.installationCharge,
        });
      }
      if (curtainSummary.extraWorkCharge > 0) {
        lineItems.push({
          productName: 'Curtain Extra Work',
          description: 'Tie-backs, pelmet, alterations, etc.',
          quantity: 1,
          unit: 'Job',
          rate: curtainSummary.extraWorkCharge,
          discount: 0,
          taxableAmount: curtainSummary.extraWorkCharge,
          gstRate: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: curtainSummary.extraWorkCharge,
        });
      }
      if (curtainSummary.transportCharge > 0) {
        lineItems.push({
          productName: 'Curtain Transport Charge',
          description: 'Site delivery & logistics',
          quantity: 1,
          unit: 'Job',
          rate: curtainSummary.transportCharge,
          discount: 0,
          taxableAmount: curtainSummary.transportCharge,
          gstRate: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: curtainSummary.transportCharge,
        });
      }
    }

    for (const rb of romanItems) {
      if (rb.totalAmount <= 0 && rb.totalMeters <= 0) continue;
      const areaLabel = rb.areaName?.trim() || 'Window';
      const clothPart = rb.clothInfo?.trim() ? ` | ${rb.clothInfo.trim()}` : '';
      lineItems.push({
        productName: `${areaLabel} — Roman Blinds Cloth`,
        description: `Size: ${rb.height} ${rb.heightUnit} × ${rb.width} ${rb.widthUnit}${clothPart} | ${rb.pannaCount} Panna | ${rb.totalMeters.toFixed(2)} Mtr`,
        quantity: Number(rb.totalMeters.toFixed(2)) || 1,
        unit: 'Mtr',
        rate: rb.ratePerMeter,
        discount: 0,
        taxableAmount: rb.totalAmount,
        gstRate: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalAmount: rb.totalAmount,
      });
    }

    if (romanItems.length > 0) {
      if (romanSummary.makingAmount > 0) {
        lineItems.push({
          productName: 'Roman Blinds Stitching & Channel Mechanism',
          description: `${romanSummary.totalBillableSqFt.toFixed(2)} Billable Sq.Ft × ₹${romanSummary.romanMakingRate}/Sq.Ft`,
          quantity: Number(romanSummary.totalBillableSqFt.toFixed(2)) || 1,
          unit: 'Sq.Ft',
          rate: romanSummary.romanMakingRate,
          discount: 0,
          taxableAmount: romanSummary.makingAmount,
          gstRate: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: romanSummary.makingAmount,
        });
      }
      if (romanSummary.installationCharge > 0) {
        lineItems.push({
          productName: 'Roman Blinds Installation Charge',
          description: 'Bracket fitting & Roman blind mounting',
          quantity: 1,
          unit: 'Job',
          rate: romanSummary.installationCharge,
          discount: 0,
          taxableAmount: romanSummary.installationCharge,
          gstRate: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: romanSummary.installationCharge,
        });
      }
      if (romanSummary.extraWorkCharge > 0) {
        lineItems.push({
          productName: 'Roman Blinds Extra Work / Transport',
          description: 'Channels, delivery & alterations',
          quantity: 1,
          unit: 'Job',
          rate: romanSummary.extraWorkCharge,
          discount: 0,
          taxableAmount: romanSummary.extraWorkCharge,
          gstRate: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: romanSummary.extraWorkCharge,
        });
      }
    }

    for (const b of blindsItems) {
      if (b.totalAmount <= 0 && b.billableSqFt <= 0) continue;
      const areaLabel = b.areaName?.trim() || 'Window';
      const clothPart = b.clothInfo?.trim() ? ` | ${b.clothInfo.trim()}` : '';
      const typeLabel =
        b.blindType === 'zebra'
          ? 'Zebra Blind'
          : b.blindType === 'digital'
            ? 'Digital Blind'
            : b.blindType === 'chip'
              ? 'Chip / Chick Blind'
              : 'Roller Blinds';
      lineItems.push({
        productName: `${areaLabel} — ${typeLabel}`,
        description: `Size: ${b.height} ${b.heightUnit} × ${b.width} ${b.widthUnit}${clothPart} | Actual: ${b.actualSqFt.toFixed(2)} Sq.Ft (Min ${b.minBillableSqFt} Sq.Ft)`,
        quantity: Number(b.billableSqFt.toFixed(2)) || 1,
        unit: 'Sq.Ft',
        rate: b.ratePerSqFt,
        discount: 0,
        taxableAmount: b.totalAmount,
        gstRate: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalAmount: b.totalAmount,
      });
    }

    if (blindsItems.length > 0) {
      if (blindsSummary.installationCharge > 0) {
        lineItems.push({
          productName: 'Blinds Installation Charge',
          description: 'Bracket fitting & blind mounting',
          quantity: 1,
          unit: 'Job',
          rate: blindsSummary.installationCharge,
          discount: 0,
          taxableAmount: blindsSummary.installationCharge,
          gstRate: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: blindsSummary.installationCharge,
        });
      }
      if (blindsSummary.extraWorkCharge > 0) {
        lineItems.push({
          productName: 'Blinds Extra Work / Transport',
          description: 'Motorization, side channels, delivery',
          quantity: 1,
          unit: 'Job',
          rate: blindsSummary.extraWorkCharge,
          discount: 0,
          taxableAmount: blindsSummary.extraWorkCharge,
          gstRate: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: blindsSummary.extraWorkCharge,
        });
      }
    }

    for (const m of mattressItems) {
      if (m.totalAmount <= 0 && m.totalSqFt <= 0) continue;
      const modelPart = m.modelName ? ` | ${m.modelName}` : '';
      const warrantyPart = m.warranty ? ` (Warranty: ${m.warranty})` : '';
      const slabPart =
        m.slabHeightInches && m.slabWidthInches
          ? ` | Sheet Slab: ${m.slabHeightInches}" × ${m.slabWidthInches}"`
          : '';
      lineItems.push({
        productName: `${m.bedSize || 'Custom'} Mattress`,
        description: `Size: ${m.height} ${m.heightUnit} × ${m.width} ${m.widthUnit}${slabPart} | Dip: ${m.dip} ${m.dipUnit}${modelPart}${warrantyPart}`,
        quantity: Number(m.totalSqFt.toFixed(2)) || 1,
        unit: 'Sq.Ft',
        rate: m.ratePerSqFt,
        discount: 0,
        taxableAmount: m.totalAmount,
        gstRate: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalAmount: m.totalAmount,
      });
    }
    if (mattressItems.length > 0 && mattressSummary.transportCharge > 0) {
      lineItems.push({
        productName: 'Mattress — Transportation Charge',
        description: 'Mattress delivery & tempo / vehicle charge',
        quantity: 1,
        unit: 'Job',
        rate: mattressSummary.transportCharge,
        discount: 0,
        taxableAmount: mattressSummary.transportCharge,
        gstRate: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalAmount: mattressSummary.transportCharge,
      });
    }
    if (mattressItems.length > 0 && mattressSummary.extraWorkCharge > 0) {
      lineItems.push({
        productName: 'Mattress — Pillows / Protector / Extra',
        description: 'Optional bedding accessories',
        quantity: 1,
        unit: 'Job',
        rate: mattressSummary.extraWorkCharge,
        discount: 0,
        taxableAmount: mattressSummary.extraWorkCharge,
        gstRate: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalAmount: mattressSummary.extraWorkCharge,
      });
    }

    for (const mq of mosquitoItems) {
      if (mq.totalAmount <= 0 && mq.billableSqFt <= 0) continue;
      lineItems.push({
        productName: `${mq.windowName || 'Window'} — Mosquito Net (${mq.brandColour})`,
        description: `Size: ${mq.height} ${mq.heightUnit} × ${mq.width} ${mq.widthUnit} | Roll: ${mq.matchedRollWidth}" (${mq.calcHeight}" × ${mq.calcWidth}")`,
        quantity: Number(mq.billableSqFt.toFixed(2)) || 1,
        unit: 'Sq.Ft',
        rate: mq.ratePerSqFt,
        discount: 0,
        taxableAmount: mq.totalAmount,
        gstRate: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalAmount: mq.totalAmount,
      });
    }
    if (mosquitoItems.length > 0 && mosquitoSummary.velcroAmount > 0) {
      lineItems.push({
        productName: 'Mosquito Net — Velcro Roll / Border Strip',
        description: `4-Side Perimeter: ${mosquitoSummary.totalVelcroMeters.toFixed(2)} Mtr × ₹${mosquitoSummary.velcroRatePerMeter}/Mtr`,
        quantity: Number(mosquitoSummary.totalVelcroMeters.toFixed(2)) || 1,
        unit: 'Mtr',
        rate: mosquitoSummary.velcroRatePerMeter,
        discount: 0,
        taxableAmount: mosquitoSummary.velcroAmount,
        gstRate: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalAmount: mosquitoSummary.velcroAmount,
      });
    }
    if (mosquitoItems.length > 0 && mosquitoSummary.stitchingAmount > 0) {
      lineItems.push({
        productName: 'Mosquito Net — Stitching Charge',
        description: `${mosquitoSummary.totalBillableSqFt.toFixed(2)} Sq.Ft × ₹${mosquitoSummary.stitchingRatePerSqFt}/Sq.Ft`,
        quantity: Number(mosquitoSummary.totalBillableSqFt.toFixed(2)) || 1,
        unit: 'Sq.Ft',
        rate: mosquitoSummary.stitchingRatePerSqFt,
        discount: 0,
        taxableAmount: mosquitoSummary.stitchingAmount,
        gstRate: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalAmount: mosquitoSummary.stitchingAmount,
      });
    }
    if (mosquitoItems.length > 0 && mosquitoSummary.laborCharge > 0) {
      lineItems.push({
        productName: 'Mosquito Net — Extra Labor / Fitting Charge',
        description: 'On-site frame pasting, stapling & labor',
        quantity: 1,
        unit: 'Job',
        rate: mosquitoSummary.laborCharge,
        discount: 0,
        taxableAmount: mosquitoSummary.laborCharge,
        gstRate: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalAmount: mosquitoSummary.laborCharge,
      });
    }

    if (lineItems.length === 0) {
      res.status(400).json({ message: 'Estimate has no billable items to convert' });
      return;
    }

    // Generate next Quotation Number using existing Business PROFORMA_INVOICE sequence
    const business = await Business.findById(businessId);
    const docKey = 'PROFORMA_INVOICE';
    const seqConfig = business?.documentSequences?.get(docKey);
    const nextNum = seqConfig?.nextNumber || 1;
    const fallbackPrefix = business?.nonGstQuotationPrefix || 'EST';
    const format = seqConfig?.format || `${fallbackPrefix}-YYYY-SEQ`;
    const quotationNumber = generateSequenceNumber(format, nextNum, business?.financialYearStart || 4);

    if (business) {
      await Business.findByIdAndUpdate(businessId, {
        $set: { [`documentSequences.${docKey}.nextNumber`]: nextNum + 1 },
      });
    }

    const subtotal = roundCurrency(lineItems.reduce((s, li) => s + li.totalAmount, 0));

    const quotation = await Quotation.create({
      businessId,
      quotationNumber,
      quotationType: 'NON-GST',
      quotationDate: new Date(),
      customerId: estimation.customerId || undefined,
      customerSnapshot: {
        name: estimation.customerSnapshot?.name || 'Walk-in Customer',
        mobile: estimation.customerSnapshot?.mobile || '',
        address: estimation.customerSnapshot?.address || '',
        gstin: estimation.customerSnapshot?.gstin || '',
      },
      placeOfSupply: business?.address?.state || '',
      isInterState: false,
      lineItems,
      subtotal,
      totalDiscount: 0,
      discountAmount: 0,
      totalTaxableAmount: subtotal,
      totalCGST: 0,
      totalSGST: 0,
      totalIGST: 0,
      totalGST: 0,
      grandTotal: subtotal,
      shippingCharge: 0,
      shippingGstRate: 0,
      status: 'Draft',
      billTo: estimation.customerId ? 'Customer' : 'Cash',
      contactNo: estimation.customerSnapshot?.mobile || '',
      notes: `Converted from Estimate Book ${estimation.estimateNumber}${estimation.notes ? `\n${estimation.notes}` : ''}`,
      isReverseCharge: false,
      printDescription: true,
      createdBy: req.user!.userId,
    });

    estimation.status = 'Converted';
    estimation.convertedQuotationId = quotation._id as any;
    estimation.convertedQuotationNumber = quotation.quotationNumber;
    await estimation.save();

    res.status(201).json({
      alreadyConverted: false,
      quotation,
      estimation,
    });
  } catch (e: any) {
    res.status(500).json({ message: e.message });
  }
};
