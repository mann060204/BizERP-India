import { computeItemRegister } from './itemRegisterCalculator';

describe('Item Register Calculator', () => {
  const prodA = {
    _id: 'prod-a',
    sku: 'FAB-001',
    name: 'Royal Velvet Curtain',
    category: 'Curtain Cloth',
    group: 'Upholstery',
    subGroup: 'Velvet',
    brand: 'JAMCO',
    materialType: 'Velvet',
    fabricWidth: '54"',
    supplierMillName: 'Surat Mill',
    designNo: 'D-101',
    shadeCode: 'Ivory Cream',
    location: 'Showroom',
    unit: 'Meter',
    purchasePrice: 200,
    sellingPrice: 350,
    sellingPrice2: 300,
    reorderLevel: 15,
    openingStock: 50,
    currentStock: 120,
    isActive: true,
    type: 'product',
  };

  const batchA1 = {
    _id: 'batch-a1',
    productId: 'prod-a',
    batchNo: 'RV-B01',
    shadeNo: 'SH-01',
    designNo: 'D-101',
    shadeCode: 'Ivory Cream',
    rack: 'R-01',
    location: 'Showroom',
    supplierName: 'Surat Mill',
    originalQty: 50,
    currentStock: 120,
    purchaseRate: 200,
    salePrice: 350,
    salePrice2: 300,
    isActive: true,
  };

  it('TEST 1: Opening=50, Purchase=100, Sales=30 => Closing=120', () => {
    const res = computeItemRegister({
      products: [prodA],
      batches: [batchA1],
      purchases: [
        {
          _id: 'pb-1',
          billNumber: 'PB-001',
          billDate: '2026-06-10T10:00:00.000Z',
          supplierName: 'Surat Mill',
          status: 'received',
          lineItems: [{ productId: 'prod-a', batchId: 'batch-a1', batchNo: 'RV-B01', quantity: 100 }],
        },
      ],
      invoices: [
        {
          _id: 'inv-1',
          invoiceNumber: 'INV-001',
          invoiceDate: '2026-06-15T10:00:00.000Z',
          customerSnapshot: { name: 'Sharma Interiors' },
          status: 'paid',
          lineItems: [{ productId: 'prod-a', batchId: 'batch-a1', batchNo: 'RV-B01', quantity: 30 }],
        },
      ],
      salesReturns: [],
      purchaseReturns: [],
      adjustments: [],
    });

    expect(res.data).toHaveLength(1);
    const row = res.data[0];
    expect(row.openingStock).toBe(50);
    expect(row.stockIn).toBe(100);
    expect(row.stockOut).toBe(30);
    expect(row.closingStock).toBe(120);
    expect(row.stockValue).toBe(24000);
    expect(row.stockInDetails).toHaveLength(1);
    expect(row.stockInDetails[0].referenceNo).toBe('PB-001');
    expect(row.stockOutDetails).toHaveLength(1);
    expect(row.stockOutDetails[0].invoiceNo).toBe('INV-001');
    expect(row.stockOutDetails[0].customerName).toBe('Sharma Interiors');

    expect(res.summary.totalItems).toBe(1);
    expect(res.summary.totalOpeningStock).toBe(50);
    expect(res.summary.totalStockIn).toBe(100);
    expect(res.summary.totalStockOut).toBe(30);
    expect(res.summary.totalClosingStock).toBe(120);
    expect(res.summary.totalInventoryValue).toBe(24000);
  });

  it('TEST 2 & TEST 3 & TEST 4: Direct Stock Add, Sales Invoice, Sales Return, and Adjustments update Stock In / Stock Out accurately', () => {
    const res = computeItemRegister({
      products: [{ ...prodA, currentStock: 95 }],
      batches: [{ ...batchA1, currentStock: 95 }],
      purchases: [],
      invoices: [
        {
          _id: 'inv-2',
          invoiceNumber: 'INV-002',
          invoiceDate: '2026-07-02T10:00:00.000Z',
          customerSnapshot: { name: 'Patel Decor' },
          status: 'draft', // In bizERP, invoice creation deducts stock immediately unless cancelled
          lineItems: [{ productId: 'prod-a', batchId: 'batch-a1', batchNo: 'RV-B01', quantity: 40 }],
        },
      ],
      salesReturns: [
        {
          _id: 'sr-1',
          returnNumber: 'SR-001',
          returnDate: '2026-07-05T10:00:00.000Z',
          customerSnapshot: { name: 'Patel Decor' },
          status: 'approved',
          lineItems: [{ productId: 'prod-a', batchId: 'batch-a1', batchNo: 'RV-B01', quantity: 10 }],
        },
      ],
      purchaseReturns: [],
      adjustments: [],
      batchLogs: [
        {
          productId: 'prod-a',
          batchId: 'batch-a1',
          action: 'STOCK_IN',
          quantityChanged: 75,
          documentType: 'Manual',
          documentNumber: 'BATCH-101',
          notes: 'Direct Stock Entry',
          createdAt: '2026-07-01T10:00:00.000Z',
        },
      ],
    });

    const row = res.data[0];
    // Closing = 95, In = 75 (Direct Add) + 10 (Sales Return) = 85, Out = 40 (Sales Invoice) => Opening = 95 - 85 + 40 = 50
    expect(row.openingStock).toBe(50);
    expect(row.stockIn).toBe(85);
    expect(row.stockOut).toBe(40);
    expect(row.closingStock).toBe(95);
    expect(row.stockInDetails.map((d) => d.transactionType).sort()).toEqual([
      'Direct Stock Add',
      'Sales Return',
    ]);
    expect(row.stockOutDetails[0].transactionType).toBe('Sales Invoice');
  });

  it('TEST 5: Date range backward reconciliation computes exact historical Opening, In, Out, and Closing and updates charts', () => {
    // Current live stock on batch = 110.
    // Movements:
    //   2026-06-05: Purchase +80  (before fromDate) -> implied opening before June = 50; end of June closing = 130
    //   2026-07-10: Purchase +50  (inside window 2026-07-01..2026-07-31)
    //   2026-07-20: Sale     -40  (inside window)
    //   2026-08-05: Purchase +10  (after toDate)
    //   2026-08-10: Sale     -40  (after toDate) -> live currentStock = 130 + 50 - 40 + 10 - 40 = 110
    // Window [2026-07-01 .. 2026-07-31] expected:
    //   closingStock = 110 - 10 + 40 = 140
    //   stockIn = 50, stockOut = 40
    //   openingStock = 140 - 50 + 40 = 130
    const res = computeItemRegister({
      products: [{ ...prodA, currentStock: 110 }],
      batches: [{ ...batchA1, currentStock: 110 }],
      purchases: [
        {
          _id: 'pb-jun',
          billNumber: 'PB-JUN',
          billDate: '2026-06-05T10:00:00.000Z',
          status: 'received',
          lineItems: [{ productId: 'prod-a', batchId: 'batch-a1', batchNo: 'RV-B01', quantity: 80 }],
        },
        {
          _id: 'pb-jul',
          billNumber: 'PB-JUL',
          billDate: '2026-07-10T10:00:00.000Z',
          status: 'received',
          lineItems: [{ productId: 'prod-a', batchId: 'batch-a1', batchNo: 'RV-B01', quantity: 50 }],
        },
        {
          _id: 'pb-aug',
          billNumber: 'PB-AUG',
          billDate: '2026-08-05T10:00:00.000Z',
          status: 'received',
          lineItems: [{ productId: 'prod-a', batchId: 'batch-a1', batchNo: 'RV-B01', quantity: 10 }],
        },
      ],
      invoices: [
        {
          _id: 'inv-jul',
          invoiceNumber: 'INV-JUL',
          invoiceDate: '2026-07-20T10:00:00.000Z',
          status: 'paid',
          lineItems: [{ productId: 'prod-a', batchId: 'batch-a1', batchNo: 'RV-B01', quantity: 40 }],
        },
        {
          _id: 'inv-aug',
          invoiceNumber: 'INV-AUG',
          invoiceDate: '2026-08-10T10:00:00.000Z',
          status: 'paid',
          lineItems: [{ productId: 'prod-a', batchId: 'batch-a1', batchNo: 'RV-B01', quantity: 40 }],
        },
      ],
      salesReturns: [],
      purchaseReturns: [],
      adjustments: [],
      filters: {
        fromDate: '2026-07-01',
        toDate: '2026-07-31',
      },
    });

    const row = res.data[0];
    expect(row.openingStock).toBe(130);
    expect(row.stockIn).toBe(50);
    expect(row.stockOut).toBe(40);
    expect(row.closingStock).toBe(140);
    expect(res.charts.stockInVsOut[0].stockIn).toBe(50);
    expect(res.charts.stockInVsOut[0].stockOut).toBe(40);
    expect(res.charts.openingVsClosing[0].openingStock).toBe(130);
    expect(res.charts.openingVsClosing[0].closingStock).toBe(140);
    expect(res.charts.movementTrend.monthly).toEqual([
      { period: '2026-07', stockIn: 50, stockOut: 40, netChange: 10 },
    ]);
  });

  it('TEST 6: Multiple batches, secondary unit conversions, and non-duplication of Total Items', () => {
    const channelProd = {
      _id: 'prod-ch',
      sku: 'CH-100',
      name: 'Aluminum Track Channel',
      category: 'Channels',
      unit: 'Feet',
      secondaryUnit: 'Piece (12 ft)',
      conversionRate: 12,
      purchasePrice: 40,
      sellingPrice: 70,
      sellingPrice2: 60,
      currentStock: 120,
      isActive: true,
      type: 'product',
    };

    const res = computeItemRegister({
      products: [{ ...prodA, currentStock: 70 }, channelProd],
      batches: [
        { ...batchA1, currentStock: 40 },
        { ...batchA1, _id: 'batch-a2', batchNo: 'RV-B02', shadeNo: 'SH-02', shadeCode: 'Charcoal', currentStock: 30, purchaseRate: 210 },
      ],
      purchases: [
        {
          _id: 'pb-ch1',
          billNumber: 'PB-CH1',
          billDate: '2026-07-01T10:00:00.000Z',
          status: 'received',
          lineItems: [
            {
              productId: 'prod-ch',
              quantity: 10,
              enteredUnit: 'Piece (12 ft)',
              actualQty: 10,
              convertedQty: 120, // 10 pieces * 12 ft = 120 Feet
            },
          ],
        },
        {
          _id: 'pb-v1',
          billNumber: 'PB-V1',
          billDate: '2026-07-01T10:00:00.000Z',
          status: 'received',
          lineItems: [
            { productId: 'prod-a', batchId: 'batch-a1', batchNo: 'RV-B01', quantity: 40 },
            { productId: 'prod-a', batchId: 'batch-a2', batchNo: 'RV-B02', quantity: 30 },
          ],
        },
      ],
      invoices: [],
      salesReturns: [],
      purchaseReturns: [],
      adjustments: [],
    });

    // 2 products across 3 rows (2 batches for Velvet + 1 unbatched Channel)
    expect(res.data).toHaveLength(3);
    expect(res.summary.totalItems).toBe(2); // Must NOT double-count prod-a batches!
    expect(res.summary.activeItems).toBe(2);
    expect(res.summary.unitTotals).toHaveLength(2);
    const meterUnit = res.summary.unitTotals.find((u) => u.unit === 'Meter');
    const feetUnit = res.summary.unitTotals.find((u) => u.unit === 'Feet');
    expect(meterUnit?.closingStock).toBe(70);
    expect(feetUnit?.closingStock).toBe(120);
  });

  it('TEST 7: Cancelled Sales Invoices, Cancelled Purchase Bills, and Cancelled Returns are excluded from active movements', () => {
    const res = computeItemRegister({
      products: [{ ...prodA, currentStock: 50 }],
      batches: [{ ...batchA1, currentStock: 50 }],
      purchases: [
        {
          _id: 'pb-can',
          billNumber: 'PB-CAN',
          billDate: '2026-07-10T10:00:00.000Z',
          status: 'cancelled',
          lineItems: [{ productId: 'prod-a', batchId: 'batch-a1', batchNo: 'RV-B01', quantity: 100 }],
        },
      ],
      invoices: [
        {
          _id: 'inv-can',
          invoiceNumber: 'INV-CAN',
          invoiceDate: '2026-07-11T10:00:00.000Z',
          status: 'cancelled',
          lineItems: [{ productId: 'prod-a', batchId: 'batch-a1', batchNo: 'RV-B01', quantity: 20 }],
        },
      ],
      salesReturns: [],
      purchaseReturns: [],
      adjustments: [],
    });

    const row = res.data[0];
    expect(row.stockIn).toBe(0);
    expect(row.stockOut).toBe(0);
    expect(row.openingStock).toBe(50);
    expect(row.closingStock).toBe(50);
  });

  it('TEST 8: Manufacturing, Cutting Optimizer Reusable Pieces, and Dead Wastage avoid double counting & reconcile Opening+In-Out=Closing', () => {
    const res = computeItemRegister({
      products: [{ ...prodA, currentStock: 56 }],
      batches: [
        { ...batchA1, currentStock: 35 },
        { ...batchA1, _id: 'batch-cut', batchNo: 'CUT-RV-1', currentStock: 6 },
      ],
      purchases: [],
      invoices: [],
      salesReturns: [],
      purchaseReturns: [],
      adjustments: [
        {
          productId: 'prod-a',
          batchId: 'batch-a1',
          batchNo: 'RV-B01',
          type: 'subtract',
          quantity: 5,
          reason: 'Dead Wastage: Cutting Defect',
          createdAt: '2026-07-05T10:00:00.000Z',
        },
      ],
      manufacturingOrders: [
        {
          _id: 'mo-1',
          orderNumber: 'MO-001',
          productId: 'prod-a',
          productName: 'Royal Velvet Curtain',
          quantityToProduce: 10,
          batchNoGenerated: 'RV-B01',
          endDate: '2026-07-04T10:00:00.000Z',
          status: 'Completed',
          rawMaterials: [
            {
              productId: 'prod-a',
              batchId: 'batch-a1',
              batchNo: 'RV-B01',
              quantityConsumed: 12,
              convertedQty: 12,
            },
          ],
        },
      ],
      batchLogs: [
        // Duplicate Dead Wastage log written by wastage controller — MUST be ignored!
        {
          productId: 'prod-a',
          batchId: 'batch-a1',
          action: 'ADJUSTMENT',
          quantityChanged: -5,
          documentType: 'Adjustment',
          documentNumber: 'WST-001',
          notes: 'Dead Wastage — Defect',
          createdAt: '2026-07-05T10:00:00.000Z',
        },
        // Cutting Optimizer Reusable Cut Piece returned as new batch
        {
          productId: 'prod-a',
          batchId: 'batch-cut',
          action: 'CREATED',
          quantityChanged: 6,
          documentType: 'Adjustment',
          documentNumber: 'CO-001',
          notes: 'Reusable Cutting Piece CP-01 returned from RV-B01',
          createdAt: '2026-07-06T10:00:00.000Z',
        },
      ],
    });

    const mainBatch = res.data.find((r) => r.batchNo === 'RV-B01')!;
    const cutBatch = res.data.find((r) => r.batchNo === 'CUT-RV-1')!;
    // Main batch: Stock In = 10 (MO receipt), Stock Out = 12 (MO consumption) + 5 (Dead Wastage, counted ONCE!) = 17
    // Closing = 35 => Opening = 35 - 10 + 17 = 42
    expect(mainBatch.stockIn).toBe(10);
    expect(mainBatch.stockOut).toBe(17);
    expect(mainBatch.openingStock).toBe(42);
    expect(mainBatch.closingStock).toBe(35);

    // Cut piece batch: Stock In = 6 (Reusable Cut Piece), Closing = 6 => Opening = 0
    expect(cutBatch.stockIn).toBe(6);
    expect(cutBatch.closingStock).toBe(6);
    expect(cutBatch.openingStock).toBe(0);

    // Formula invariant holds across every row
    for (const row of res.data) {
      expect(row.openingStock + row.stockIn - row.stockOut).toBeCloseTo(row.closingStock, 3);
    }
  });
});
