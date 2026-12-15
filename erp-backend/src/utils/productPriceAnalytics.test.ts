import {
  buildProductPriceAnalytics,
  ProductEnrichmentMaps,
} from './productPriceAnalytics';

const sampleProducts = [
  {
    _id: 'p1',
    name: 'Royal Velvet Curtain',
    sku: 'RV-101',
    category: 'Curtains',
    group: 'Premium',
    subGroup: 'Heavy',
    brand: 'Heritage',
    shadeCode: 'Gold Beige',
    materialType: 'Velvet',
    designNo: 'D-101',
    catalogueName: 'Vol 1',
    fabricWidth: '54"',
    supplierMillName: 'Surat Mill A',
    productType: 'Fabric',
    sizeDimension: '7ft',
    batchNo: 'LOT-1',
    location: 'Rack A1',
    purchasePrice: 120,
    mrp: 350,
    sellingPrice: 200,
    sellingPrice2: 180,
    sellingPrice3: 170,
    minSalePrice: 150,
    currentStock: 50,
    reorderLevel: 10,
    unit: 'Mtr',
    createdAt: '2026-12-01T10:00:00Z',
  },
  {
    _id: 'p2',
    name: 'Sheer White Panel',
    sku: 'SW-202',
    category: 'Sheer',
    group: 'Standard',
    subGroup: 'Light',
    brand: 'Aura',
    shadeCode: 'Ivory White',
    materialType: 'Sheer',
    designNo: 'D-202',
    catalogueName: 'Vol 2',
    fabricWidth: '110"',
    supplierMillName: 'Surat Mill B',
    productType: 'Fabric',
    sizeDimension: '9ft',
    batchNo: 'LOT-2',
    location: 'Rack B2',
    purchasePrice: 60,
    mrp: 150,
    sellingPrice: 100,
    sellingPrice2: 90,
    sellingPrice3: 85,
    minSalePrice: 80,
    currentStock: 5,
    reorderLevel: 10,
    unit: 'Mtr',
    createdAt: '2026-12-05T10:00:00Z',
  },
  {
    _id: 'p3',
    name: 'Luxury Jacquard Sofa',
    sku: 'LJ-303',
    category: 'Upholstery',
    group: 'Luxury',
    subGroup: 'Jacquard',
    brand: 'Heritage',
    shadeCode: 'Crimson',
    materialType: 'Jacquard',
    designNo: 'D-303',
    catalogueName: 'Vol 1',
    fabricWidth: '54"',
    supplierMillName: 'Surat Mill A',
    productType: 'Fabric',
    sizeDimension: '54in',
    batchNo: 'LOT-3',
    location: 'Rack A2',
    purchasePrice: 250,
    mrp: 450,
    sellingPrice: 300,
    sellingPrice2: 280,
    sellingPrice3: 270,
    minSalePrice: 260,
    currentStock: 0,
    reorderLevel: 8,
    unit: 'Mtr',
    createdAt: '2026-11-15T10:00:00Z',
  },
];

function createMaps(): ProductEnrichmentMaps {
  return {
    batchesByProduct: new Map([
      ['p1', { batchNos: ['LOT-1', 'LOT-1B'], shades: ['Gold Beige'], locations: ['Rack A1'], suppliers: ['Surat Mill A'] }],
      ['p2', { batchNos: ['LOT-2'], shades: ['Ivory White'], locations: ['Rack B2'], suppliers: ['Surat Mill B'] }],
    ]),
    soldQtyByProduct: new Map([
      ['p1', 35], // Fast moving
      ['p2', 4],  // Moderate
      ['p3', 0],  // Slow / dead
    ]),
    purchaseDatesByProduct: new Map([
      ['p1', [new Date('2026-12-02T00:00:00Z').getTime()]],
      ['p3', [new Date('2026-11-20T00:00:00Z').getTime()]],
    ]),
  };
}

describe('buildProductPriceAnalytics', () => {
  it('filters inclusively by priceType and price range (From ₹100 to ₹300)', () => {
    const res = buildProductPriceAnalytics({
      products: sampleProducts,
      maps: createMaps(),
      query: { priceType: 'sellingPrice', fromPrice: 100, toPrice: 300 },
      userRole: 'admin',
    });

    expect(res.summary.totalProducts).toBe(3);
    expect(res.summary.productsInPriceRange).toBe(3);

    const wholesaleOnly = buildProductPriceAnalytics({
      products: sampleProducts,
      maps: createMaps(),
      query: { priceType: 'sellingPrice2', fromPrice: 150, toPrice: 290 },
      userRole: 'admin',
    });
    expect(wholesaleOnly.rows.map((r: any) => r.sku)).toEqual(['LJ-303', 'RV-101']);
  });

  it('combines multi-select filters, batch lookup, stock status, and purchase date range accurately', () => {
    const res = buildProductPriceAnalytics({
      products: sampleProducts,
      maps: createMaps(),
      query: {
        brand: 'Heritage',
        fabricWidth: '54"',
        batchNo: 'LOT-1B',
        stockStatus: 'in_stock',
        fromDate: '2026-12-01',
        toDate: '2026-12-10',
      },
      userRole: 'admin',
    });

    expect(res.rows).toHaveLength(1);
    expect(res.rows[0]._id).toBe('p1');
    expect(res.summary.totalStockQty).toBe(50);
    expect(res.summary.totalStockValuation).toBe(6000); // 50 * 120
  });

  it('computes accurate summary metrics and all 8 dashboard charts', () => {
    const res = buildProductPriceAnalytics({
      products: sampleProducts,
      maps: createMaps(),
      query: {},
      userRole: 'admin',
    });

    expect(res.summary.totalProducts).toBe(3);
    expect(res.summary.totalStockQty).toBe(55);
    expect(res.summary.totalStockValuation).toBe(50 * 120 + 5 * 60); // 6300
    expect(res.summary.avgSellingPrice).toBe(200);
    expect(res.summary.lowStockCount).toBe(2); // p2 (5<=10) & p3 (0<=8)

    expect(res.charts.priceRangeDistribution).toHaveLength(6);
    expect(res.charts.categoryWiseProducts.length).toBeGreaterThanOrEqual(3);
    expect(res.charts.colourWiseStock.length).toBeGreaterThanOrEqual(3);
    expect(res.charts.fabricWiseProducts.length).toBeGreaterThanOrEqual(3);
    expect(res.charts.purchaseVsSellingPrice).toHaveLength(3);
    expect(res.charts.brandWiseStock).toHaveLength(2);
    expect(res.charts.lowStockProducts).toHaveLength(2);
    expect(res.charts.fastVsSlowMoving).toEqual([
      { group: 'Fast Moving (20+)', products: 1, soldQty: 35 },
      { group: 'Moderate (1-19)', products: 1, soldQty: 4 },
      { group: 'Slow / Dead (0)', products: 1, soldQty: 0 },
    ]);
  });

  it('enforces financial data access restriction for staff users', () => {
    const res = buildProductPriceAnalytics({
      products: sampleProducts,
      maps: createMaps(),
      query: { priceType: 'purchasePrice', fromPrice: 50, toPrice: 130 },
      userRole: 'staff',
    });

    expect(res.restricted).toBe(true);
    expect(res.activePriceType).toBe('sellingPrice');
    expect(res.summary.totalStockValuation).toBeNull();
    expect(res.rows.every((r: any) => r.purchasePrice === null && r.stockValue === null)).toBe(true);
    expect(res.charts.purchaseVsSellingPrice.every((c: any) => c.purchasePrice === undefined)).toBe(true);
  });

  it('supports sorting and pagination vs exportAll', () => {
    const page1 = buildProductPriceAnalytics({
      products: sampleProducts,
      maps: createMaps(),
      query: { sortBy: 'sellingPrice', sortOrder: 'desc', page: 1, limit: 2 },
      userRole: 'admin',
    });
    expect(page1.pagination.totalItems).toBe(3);
    expect(page1.rows).toHaveLength(3); // min limit clamps to 10 -> returns 3
    expect(page1.rows[0].sellingPrice).toBe(300);
    expect(page1.rows[2].sellingPrice).toBe(100);
  });
});
