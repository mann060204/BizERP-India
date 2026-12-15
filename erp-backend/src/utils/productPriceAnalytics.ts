export type PriceTypeKey =
  | 'purchasePrice'
  | 'mrp'
  | 'sellingPrice'
  | 'sellingPrice2'
  | 'sellingPrice3'
  | 'minSalePrice';

export const PRICE_TYPE_OPTIONS: { key: PriceTypeKey; label: string; restricted?: boolean }[] = [
  { key: 'sellingPrice', label: 'Sale Price 1 (Retail)' },
  { key: 'sellingPrice2', label: 'Sale Price 2 (Wholesale)' },
  { key: 'sellingPrice3', label: 'Sale Price 3' },
  { key: 'mrp', label: 'MRP' },
  { key: 'minSalePrice', label: 'Minimum Sale Price' },
  { key: 'purchasePrice', label: 'Purchase Price', restricted: true },
];

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function isFinancialRestricted(role?: string): boolean {
  return String(role || '').toLowerCase() === 'staff';
}

export function parseMultiParam(val: unknown): string[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val
      .flatMap((v) => String(v).split(','))
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return String(val)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export interface ProductAnalyticsQuery {
  priceType?: string;
  fromPrice?: string | number;
  toPrice?: string | number;
  productName?: string | string[];
  sku?: string | string[];
  category?: string | string[];
  group?: string | string[];
  subGroup?: string | string[];
  brand?: string | string[];
  shadeCode?: string | string[];
  materialType?: string | string[];
  designNo?: string | string[];
  catalogueName?: string | string[];
  fabricWidth?: string | string[];
  supplierMillName?: string | string[];
  productType?: string | string[];
  sizeDimension?: string | string[];
  batchNo?: string | string[];
  location?: string | string[];
  stockStatus?: string;
  fromDate?: string;
  toDate?: string;
  sortBy?: string;
  sortOrder?: string;
  page?: string | number;
  limit?: string | number;
  exportAll?: string | boolean;
}

export interface ProductEnrichmentMaps {
  batchesByProduct: Map<string, { batchNos: string[]; shades: string[]; locations: string[]; suppliers: string[] }>;
  soldQtyByProduct: Map<string, number>;
  purchaseDatesByProduct: Map<string, number[]>;
}

const PRICE_BUCKETS = [
  { label: '₹0 - ₹200', min: 0, max: 200 },
  { label: '₹201 - ₹500', min: 200.01, max: 500 },
  { label: '₹501 - ₹1,000', min: 500.01, max: 1000 },
  { label: '₹1,001 - ₹2,500', min: 1000.01, max: 2500 },
  { label: '₹2,501 - ₹5,000', min: 2500.01, max: 5000 },
  { label: '₹5,000+', min: 5000.01, max: Infinity },
];

function matchesMultiOrSubstring(
  selected: string[],
  candidates: (string | undefined | null)[]
): boolean {
  if (selected.length === 0) return true;
  const loweredCandidates = candidates
    .map((c) => String(c || '').trim().toLowerCase())
    .filter(Boolean);
  if (loweredCandidates.length === 0) return false;
  return selected.some((sel) => {
    const q = sel.toLowerCase();
    return loweredCandidates.some((cand) => cand === q || cand.includes(q));
  });
}

function getStockStatus(currentStock: number, threshold: number): 'out_of_stock' | 'low_stock' | 'overstock' | 'in_stock' {
  if (currentStock <= 0) return 'out_of_stock';
  if (threshold > 0 && currentStock <= threshold) return 'low_stock';
  if (threshold > 0 && currentStock > threshold * 3) return 'overstock';
  return 'in_stock';
}

export function buildProductPriceAnalytics(params: {
  products: any[];
  maps: ProductEnrichmentMaps;
  query: ProductAnalyticsQuery;
  userRole?: string;
}) {
  const { products, maps, query, userRole } = params;
  const restricted = isFinancialRestricted(userRole);

  let priceType = (query.priceType || 'sellingPrice') as PriceTypeKey;
  if (!PRICE_TYPE_OPTIONS.some((o) => o.key === priceType)) {
    priceType = 'sellingPrice';
  }
  if (restricted && priceType === 'purchasePrice') {
    priceType = 'sellingPrice';
  }

  const fromPrice =
    query.fromPrice !== undefined && query.fromPrice !== '' && !isNaN(Number(query.fromPrice))
      ? Number(query.fromPrice)
      : null;
  const toPrice =
    query.toPrice !== undefined && query.toPrice !== '' && !isNaN(Number(query.toPrice))
      ? Number(query.toPrice)
      : null;

  const fromDateMs = query.fromDate ? new Date(`${query.fromDate}T00:00:00.000Z`).getTime() : null;
  const toDateMs = query.toDate ? new Date(`${query.toDate}T23:59:59.999Z`).getTime() : null;

  const fName = parseMultiParam(query.productName);
  const fSku = parseMultiParam(query.sku);
  const fCategory = parseMultiParam(query.category);
  const fGroup = parseMultiParam(query.group);
  const fSubGroup = parseMultiParam(query.subGroup);
  const fBrand = parseMultiParam(query.brand);
  const fShade = parseMultiParam(query.shadeCode);
  const fMaterial = parseMultiParam(query.materialType);
  const fDesign = parseMultiParam(query.designNo);
  const fCatalogue = parseMultiParam(query.catalogueName);
  const fWidth = parseMultiParam(query.fabricWidth);
  const fSupplier = parseMultiParam(query.supplierMillName);
  const fProductType = parseMultiParam(query.productType);
  const fSize = parseMultiParam(query.sizeDimension);
  const fBatch = parseMultiParam(query.batchNo);
  const fLocation = parseMultiParam(query.location);
  const fStockStatus = String(query.stockStatus || '').trim().toLowerCase();

  // Collect facet dropdown options across all active business products + batches
  const facetSets = {
    productNames: new Set<string>(),
    skus: new Set<string>(),
    categories: new Set<string>(),
    groups: new Set<string>(),
    subGroups: new Set<string>(),
    brands: new Set<string>(),
    shadeCodes: new Set<string>(),
    materialTypes: new Set<string>(),
    designNos: new Set<string>(),
    catalogueNames: new Set<string>(),
    fabricWidths: new Set<string>(),
    supplierMillNames: new Set<string>(),
    productTypes: new Set<string>(),
    sizeDimensions: new Set<string>(),
    batchNos: new Set<string>(),
    locations: new Set<string>(),
  };

  for (const p of products) {
    const pid = String(p._id);
    const bInfo = maps.batchesByProduct.get(pid);
    if (p.name) facetSets.productNames.add(String(p.name));
    if (p.sku) facetSets.skus.add(String(p.sku));
    if (p.category) facetSets.categories.add(String(p.category));
    if (p.group) facetSets.groups.add(String(p.group));
    if (p.subGroup) facetSets.subGroups.add(String(p.subGroup));
    if (p.brand) facetSets.brands.add(String(p.brand));
    if (p.shadeCode) facetSets.shadeCodes.add(String(p.shadeCode));
    if (p.materialType) facetSets.materialTypes.add(String(p.materialType));
    if (p.designNo) facetSets.designNos.add(String(p.designNo));
    if (p.catalogueName) facetSets.catalogueNames.add(String(p.catalogueName));
    if (p.fabricWidth) facetSets.fabricWidths.add(String(p.fabricWidth));
    if (p.supplierMillName) facetSets.supplierMillNames.add(String(p.supplierMillName));
    if (p.productType) facetSets.productTypes.add(String(p.productType));
    if (p.sizeDimension) facetSets.sizeDimensions.add(String(p.sizeDimension));
    if (p.batchNo) facetSets.batchNos.add(String(p.batchNo));
    if (p.location) facetSets.locations.add(String(p.location));
    if (bInfo) {
      bInfo.batchNos.forEach((b) => facetSets.batchNos.add(b));
      bInfo.shades.forEach((s) => facetSets.shadeCodes.add(s));
      bInfo.locations.forEach((l) => facetSets.locations.add(l));
      bInfo.suppliers.forEach((sup) => facetSets.supplierMillNames.add(sup));
    }
  }

  const enrichedFiltered: any[] = [];

  for (const p of products) {
    const pid = String(p._id);
    const bInfo = maps.batchesByProduct.get(pid);
    const soldQty = round2(maps.soldQtyByProduct.get(pid) || 0);
    const currentStock = round2(Number(p.currentStock || 0));
    const threshold = Number(p.lowLevelLimit || p.reorderLevel || 0);
    const stockStatus = getStockStatus(currentStock, threshold);

    const activePriceVal = Number(p[priceType] ?? 0);
    if (fromPrice !== null && activePriceVal < fromPrice) continue;
    if (toPrice !== null && activePriceVal > toPrice) continue;

    if (!matchesMultiOrSubstring(fName, [p.name, p.printName])) continue;
    if (!matchesMultiOrSubstring(fSku, [p.sku, p.barcode])) continue;
    if (!matchesMultiOrSubstring(fCategory, [p.category])) continue;
    if (!matchesMultiOrSubstring(fGroup, [p.group])) continue;
    if (!matchesMultiOrSubstring(fSubGroup, [p.subGroup])) continue;
    if (!matchesMultiOrSubstring(fBrand, [p.brand])) continue;
    if (!matchesMultiOrSubstring(fShade, [p.shadeCode, ...(bInfo?.shades || [])])) continue;
    if (!matchesMultiOrSubstring(fMaterial, [p.materialType])) continue;
    if (!matchesMultiOrSubstring(fDesign, [p.designNo])) continue;
    if (!matchesMultiOrSubstring(fCatalogue, [p.catalogueName])) continue;
    if (!matchesMultiOrSubstring(fWidth, [p.fabricWidth])) continue;
    if (!matchesMultiOrSubstring(fSupplier, [p.supplierMillName, ...(bInfo?.suppliers || [])])) continue;
    if (!matchesMultiOrSubstring(fProductType, [p.productType])) continue;
    if (!matchesMultiOrSubstring(fSize, [p.sizeDimension])) continue;
    if (!matchesMultiOrSubstring(fBatch, [p.batchNo, ...(bInfo?.batchNos || [])])) continue;
    if (!matchesMultiOrSubstring(fLocation, [p.location, ...(bInfo?.locations || [])])) continue;

    if (fStockStatus) {
      if (fStockStatus === 'in_stock') {
        if (stockStatus !== 'in_stock' && stockStatus !== 'overstock') continue;
      } else if (stockStatus !== fStockStatus) {
        continue;
      }
    }

    if (fromDateMs !== null || toDateMs !== null) {
      const createdMs = p.createdAt ? new Date(p.createdAt).getTime() : NaN;
      const pDates = maps.purchaseDatesByProduct.get(pid) || [];
      const candidateDates = [...pDates, ...(isNaN(createdMs) ? [] : [createdMs])];
      const dateMatched = candidateDates.some((ms) => {
        if (fromDateMs !== null && ms < fromDateMs) return false;
        if (toDateMs !== null && ms > toDateMs) return false;
        return true;
      });
      if (!dateMatched) continue;
    }

    const purchasePriceRaw = Number(p.purchasePrice || 0);
    const sellingPrice = Number(p.sellingPrice || 0);
    const stockValueRaw = round2(currentStock * purchasePriceRaw);

    enrichedFiltered.push({
      _id: pid,
      name: p.name || '',
      sku: p.sku || p.barcode || '',
      category: p.category || '-',
      group: p.group || '-',
      subGroup: p.subGroup || '-',
      brand: p.brand || '-',
      designNo: p.designNo || '-',
      shadeCode: p.shadeCode || (bInfo?.shades[0] || '-'),
      catalogueName: p.catalogueName || '-',
      materialType: p.materialType || '-',
      fabricWidth: p.fabricWidth || '-',
      supplierMillName: p.supplierMillName || (bInfo?.suppliers[0] || '-'),
      productType: p.productType || 'General',
      sizeDimension: p.sizeDimension || '-',
      batchNo: p.batchNo || (bInfo?.batchNos[0] || '-'),
      location: p.location || (bInfo?.locations[0] || '-'),
      purchasePrice: restricted ? null : round2(purchasePriceRaw),
      mrp: round2(Number(p.mrp || 0)),
      sellingPrice: round2(sellingPrice),
      sellingPrice2: round2(Number(p.sellingPrice2 || 0)),
      sellingPrice3: round2(Number(p.sellingPrice3 || 0)),
      minSalePrice: round2(Number(p.minSalePrice || 0)),
      currentStock,
      reorderLevel: threshold,
      stockStatus,
      unit: p.unit || 'Nos',
      stockValue: restricted ? null : stockValueRaw,
      soldQty,
      swatchImage: p.swatchImage || '',
      createdAt: p.createdAt,
      _internalStockValue: stockValueRaw,
      _internalPurchasePrice: purchasePriceRaw,
    });
  }

  // Summary Metrics
  const totalProducts = enrichedFiltered.length;
  const totalStockQty = round2(enrichedFiltered.reduce((s, r) => s + r.currentStock, 0));
  const totalStockValuationRaw = round2(
    enrichedFiltered.reduce((s, r) => s + r._internalStockValue, 0)
  );
  const avgSellingPrice =
    totalProducts > 0
      ? round2(enrichedFiltered.reduce((s, r) => s + r.sellingPrice, 0) / totalProducts)
      : 0;
  const productsInPriceRange = totalProducts;
  const lowStockCount = enrichedFiltered.filter(
    (r) => r.stockStatus === 'low_stock' || r.stockStatus === 'out_of_stock'
  ).length;

  // Aggregations for Category Stock Value & 8 Charts
  const priceDistCounts = PRICE_BUCKETS.map((b) => ({ range: b.label, count: 0, stockQty: 0 }));
  const catMap = new Map<string, { name: string; count: number; stockQty: number; stockValue: number }>();
  const colorMap = new Map<string, { name: string; stockQty: number; count: number }>();
  const fabricMap = new Map<string, { name: string; count: number; stockQty: number }>();
  const brandMap = new Map<string, { name: string; stockQty: number; count: number }>();

  let fastCount = 0;
  let fastSold = 0;
  let modCount = 0;
  let modSold = 0;
  let slowCount = 0;
  let slowStock = 0;

  for (const r of enrichedFiltered) {
    const pVal = Number(r[priceType] ?? r.sellingPrice ?? 0);
    const bucketIdx = PRICE_BUCKETS.findIndex((b) => pVal >= b.min && pVal <= b.max);
    if (bucketIdx >= 0) {
      priceDistCounts[bucketIdx].count += 1;
      priceDistCounts[bucketIdx].stockQty = round2(priceDistCounts[bucketIdx].stockQty + r.currentStock);
    }

    const catKey = r.category && r.category !== '-' ? r.category : 'Uncategorized';
    const cEntry = catMap.get(catKey) || { name: catKey, count: 0, stockQty: 0, stockValue: 0 };
    cEntry.count += 1;
    cEntry.stockQty = round2(cEntry.stockQty + r.currentStock);
    cEntry.stockValue = round2(cEntry.stockValue + r._internalStockValue);
    catMap.set(catKey, cEntry);

    const colKey = r.shadeCode && r.shadeCode !== '-' ? r.shadeCode : 'Unspecified';
    const colEntry = colorMap.get(colKey) || { name: colKey, stockQty: 0, count: 0 };
    colEntry.stockQty = round2(colEntry.stockQty + r.currentStock);
    colEntry.count += 1;
    colorMap.set(colKey, colEntry);

    const fabKey = r.materialType && r.materialType !== '-' ? r.materialType : 'Other / Unspecified';
    const fabEntry = fabricMap.get(fabKey) || { name: fabKey, count: 0, stockQty: 0 };
    fabEntry.count += 1;
    fabEntry.stockQty = round2(fabEntry.stockQty + r.currentStock);
    fabricMap.set(fabKey, fabEntry);

    const brKey = r.brand && r.brand !== '-' ? r.brand : 'Unbranded';
    const brEntry = brandMap.get(brKey) || { name: brKey, stockQty: 0, count: 0 };
    brEntry.stockQty = round2(brEntry.stockQty + r.currentStock);
    brEntry.count += 1;
    brandMap.set(brKey, brEntry);

    if (r.soldQty >= 20) {
      fastCount++;
      fastSold = round2(fastSold + r.soldQty);
    } else if (r.soldQty > 0) {
      modCount++;
      modSold = round2(modSold + r.soldQty);
    } else {
      slowCount++;
      slowStock = round2(slowStock + r.currentStock);
    }
  }

  const categoryStockValue = Array.from(catMap.values())
    .sort((a, b) => b.stockValue - a.stockValue)
    .map((c) => ({
      category: c.name,
      count: c.count,
      stockQty: c.stockQty,
      stockValue: restricted ? null : c.stockValue,
    }));

  const categoryWiseProducts = Array.from(catMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)
    .map((c) => ({ name: c.name, value: c.count, stockQty: c.stockQty }));

  const colourWiseStock = Array.from(colorMap.values())
    .sort((a, b) => b.stockQty - a.stockQty)
    .slice(0, 10);

  const fabricWiseProducts = Array.from(fabricMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const brandWiseStock = Array.from(brandMap.values())
    .sort((a, b) => b.stockQty - a.stockQty)
    .slice(0, 10);

  const purchaseVsSellingPrice = [...enrichedFiltered]
    .sort((a, b) => b.sellingPrice - a.sellingPrice)
    .slice(0, 10)
    .map((r) => ({
      name: r.name.length > 18 ? `${r.name.slice(0, 18)}…` : r.name,
      purchasePrice: restricted ? undefined : r._internalPurchasePrice,
      sellingPrice: r.sellingPrice,
      mrp: r.mrp,
    }));

  const lowStockProducts = enrichedFiltered
    .filter((r) => r.stockStatus === 'low_stock' || r.stockStatus === 'out_of_stock')
    .sort((a, b) => a.currentStock - b.currentStock)
    .slice(0, 10)
    .map((r) => ({
      name: r.name.length > 18 ? `${r.name.slice(0, 18)}…` : r.name,
      currentStock: r.currentStock,
      reorderLevel: r.reorderLevel,
    }));

  const fastVsSlowMoving = [
    { group: 'Fast Moving (20+)', products: fastCount, soldQty: fastSold },
    { group: 'Moderate (1-19)', products: modCount, soldQty: modSold },
    { group: 'Slow / Dead (0)', products: slowCount, soldQty: slowStock },
  ];

  // Sorting
  const sortBy = String(query.sortBy || 'name');
  const sortOrder = String(query.sortOrder || 'asc').toLowerCase() === 'desc' ? -1 : 1;
  const effectiveSortBy = restricted && (sortBy === 'purchasePrice' || sortBy === 'stockValue') ? 'sellingPrice' : sortBy;

  const sortedRows = [...enrichedFiltered].sort((a, b) => {
    const va = a[effectiveSortBy];
    const vb = b[effectiveSortBy];
    if (typeof va === 'number' && typeof vb === 'number') {
      return (va - vb) * sortOrder;
    }
    return String(va ?? '').localeCompare(String(vb ?? ''), undefined, { numeric: true, sensitivity: 'base' }) * sortOrder;
  });

  // Strip internal fields before returning
  const cleanRow = ({ _internalStockValue, _internalPurchasePrice, ...rest }: any) => rest;

  const exportAll = query.exportAll === true || query.exportAll === 'true';
  const page = Math.max(1, parseInt(String(query.page || '1'), 10) || 1);
  const limit = Math.min(200, Math.max(10, parseInt(String(query.limit || '25'), 10) || 25));
  const totalPages = Math.max(1, Math.ceil(sortedRows.length / limit));
  const safePage = Math.min(page, totalPages);

  const pagedRows = exportAll
    ? sortedRows.map(cleanRow)
    : sortedRows.slice((safePage - 1) * limit, safePage * limit).map(cleanRow);

  const facets: Record<string, string[]> = {};
  Object.entries(facetSets).forEach(([k, s]) => {
    facets[k] = Array.from(s).sort((a, b) => a.localeCompare(b));
  });

  return {
    restricted,
    activePriceType: priceType,
    summary: {
      totalProducts,
      totalStockQty,
      totalStockValuation: restricted ? null : totalStockValuationRaw,
      avgSellingPrice,
      productsInPriceRange,
      lowStockCount,
      topCategory: categoryStockValue[0] || null,
      categoryStockValue: categoryStockValue.slice(0, 6),
    },
    charts: {
      priceRangeDistribution: priceDistCounts,
      categoryWiseProducts,
      colourWiseStock,
      fabricWiseProducts,
      purchaseVsSellingPrice,
      brandWiseStock,
      lowStockProducts,
      fastVsSlowMoving,
    },
    pagination: {
      page: safePage,
      limit,
      totalItems: sortedRows.length,
      totalPages,
    },
    rows: pagedRows,
    facets,
  };
}
