import api from './api';

// ─── Customers ────────────────────────────────────────────────────────────────
export const customersApi = {
  list: (params?: any) => api.get('/customers', { params }),
  get: (id: string) => api.get(`/customers/${id}`),
  create: (data: any) => api.post('/customers', data),
  bulkCreate: (data: any) => api.post('/customers/bulk', data),
  update: (id: string, data: any) => api.put(`/customers/${id}`, data),
  delete: (id: string) => api.delete(`/customers/${id}`),
    getLedger: (id: string) => api.get(`/customers/${id}/ledger`),
    recordPayment: (id: string, data: any) => api.post(`/customers/${id}/payments`, data),
    addAdjustment: (id: string, data: any) => api.post(`/customers/${id}/adjustments`, data),
    updateLedgerEntry: (id: string, ledgerId: string, data: any) => api.put(`/customers/${id}/ledger/${ledgerId}`, data),
    deleteLedgerEntry: (id: string, ledgerId: string) => api.delete(`/customers/${id}/ledger/${ledgerId}`),
};

// ─── Products ─────────────────────────────────────────────────────────────────
export const productsApi = {
  list: (params?: any) => api.get('/products', { params }),
  get: (id: string) => api.get(`/products/${id}`),
  create: (data: any) => api.post('/products', data),
  bulkCreate: (data: any) => api.post('/products/bulk', data),
  update: (id: string, data: any) => api.put(`/products/${id}`, data),
  delete: (id: string) => api.delete(`/products/${id}`),
};

// ─── Invoices ─────────────────────────────────────────────────────────────────
export const invoicesApi = {
  list: (params?: any) => api.get('/invoices', { params }),
  get: (id: string) => api.get(`/invoices/${id}`),
  getPublic: (id: string) => api.get(`/invoices/public/${id}`),
  create: (data: any) => api.post('/invoices', data),
  update: (id: string, data: any) => api.put(`/invoices/${id}`, data),
  updateStatus: (id: string, data: any) => api.put(`/invoices/${id}/status`, data),
  cancel: (id: string) => api.delete(`/invoices/${id}`),
  hardDelete: (id: string) => api.delete(`/invoices/${id}/hard`),
  summary: (params?: any) => api.get('/invoices/analytics/summary', { params }),
  dueAlerts: () => api.get('/invoices/due-alerts'),
  getNextNumber: (type: 'GST' | 'NON-GST') => api.get('/invoices/next-number', { params: { type } }),
  getLastPrice: (customerId: string, productId: string) => api.get('/invoices/last-price', { params: { customerId, productId } }),
};

// ─── Suppliers ────────────────────────────────────────────────────────────────
export const suppliersApi = {
  list: (params?: any) => api.get('/suppliers', { params }),
  get: (id: string) => api.get(`/suppliers/${id}`),
  create: (data: any) => api.post('/suppliers', data),
  bulkCreate: (data: any) => api.post('/suppliers/bulk', data),
  update: (id: string, data: any) => api.put(`/suppliers/${id}`, data),
  delete: (id: string) => api.delete(`/suppliers/${id}`),
    getLedger: (id: string) => api.get(`/suppliers/${id}/ledger`),
    recordPayment: (id: string, data: any) => api.post(`/suppliers/${id}/payments`, data),
    addAdjustment: (id: string, data: any) => api.post(`/suppliers/${id}/adjustments`, data),
    updateLedgerEntry: (id: string, ledgerId: string, data: any) => api.put(`/suppliers/${id}/ledger/${ledgerId}`, data),
    deleteLedgerEntry: (id: string, ledgerId: string) => api.delete(`/suppliers/${id}/ledger/${ledgerId}`),
};

// ─── Purchases ────────────────────────────────────────────────────────────────
export const salesReturnsApi = {
  list: (params?: any) => api.get('/sales-returns', { params }),
  get: (id: string) => api.get(`/sales-returns/${id}`),
  create: (data: any) => api.post('/sales-returns', data),
  update: (id: string, data: any) => api.put(`/sales-returns/${id}`, data),
  delete: (id: string) => api.delete(`/sales-returns/${id}`),
  cancel: (id: string) => api.delete(`/sales-returns/${id}`),
  summary: () => api.get('/sales-returns/analytics/summary'),
  getNextNumber: (type: string) => api.get(`/sales-returns/next-number/${type}`),
};
export const salesReturnApi = salesReturnsApi;

export const purchaseReturnsApi = {
  list: (params?: any) => api.get('/purchase-returns', { params }),
  get: (id: string) => api.get(`/purchase-returns/${id}`),
  create: (data: any) => api.post('/purchase-returns', data),
  update: (id: string, data: any) => api.put(`/purchase-returns/${id}`, data),
  delete: (id: string) => api.delete(`/purchase-returns/${id}`),
  cancel: (id: string) => api.delete(`/purchase-returns/${id}`),
  summary: () => api.get('/purchase-returns/analytics/summary'),
  getNextNumber: (type: string) => api.get(`/purchase-returns/next-number/${type}`),
};
export const purchaseReturnApi = purchaseReturnsApi;

export const purchasesApi = {
  list: (params?: any) => api.get('/purchases', { params }),
  get: (id: string) => api.get(`/purchases/${id}`),
  create: (data: any) => api.post('/purchases', data),
  update: (id: string, data: any) => api.put(`/purchases/${id}`, data),
  updateStatus: (id: string, data: any) => api.put(`/purchases/${id}/status`, data),
  getLastPrices: (supplierId: string, productId: string) =>
    api.get('/purchases/last-prices', { params: { ...(supplierId ? { supplierId } : {}), productId } }),
  cancel: (id: string) => api.delete(`/purchases/${id}`),
  hardDelete: (id: string) => api.delete(`/purchases/${id}/hard`),
  summary: (params?: any) => api.get('/purchases/analytics/summary', { params }),
  dueAlerts: () => api.get('/purchases/due-alerts'),
};

export const purchaseOrdersApi = {
  list: (params?: any) => api.get('/purchase-orders', { params }).then(res => res.data),
  get: (id: string) => api.get(`/purchase-orders/${id}`).then(res => res.data),
  create: (data: any) => api.post('/purchase-orders', data).then(res => res.data),
  update: (id: string, data: any) => api.put(`/purchase-orders/${id}`, data).then(res => res.data),
  delete: (id: string) => api.delete(`/purchase-orders/${id}`).then(res => res.data),
  summary: () => api.get('/purchase-orders/analytics/summary').then(res => res.data),
  getNextNumber: () => api.get(`/purchase-orders/next-number`).then(res => res.data),
  getLastPrices: (supplierId: string, productId: string) =>
    api.get('/purchases/last-prices', { params: { ...(supplierId ? { supplierId } : {}), productId } }),
  convert: (id: string) => api.post(`/purchase-orders/${id}/convert`).then(res => res.data),
};

// ─── Inventory ────────────────────────────────────────────────────────────────
export const inventoryApi = {
  list: (params?: any) => api.get('/inventory', { params }),
  adjust: (data: any) => api.post('/inventory/adjust', data),
  getAdjustments: () => api.get('/inventory/adjustments'),
  autoSequence: (data: any) => api.post('/inventory/auto-sequence', data).then(res => res.data),
  getBatchAlerts: () => api.get('/inventory/batch-alerts').then(res => res.data),
  getBatchLogs: (params?: any) => api.get('/inventory/batch-logs', { params }).then(res => res.data),
  listBatches: (params?: any) => api.get('/inventory/batches', { params }),
  saveBatch: (data: any) => api.post('/inventory/batches', data),
  updateBatch: (id: string, data: any) => api.put(`/inventory/batches/${id}`, data),
  deleteBatch: (id: string) => api.delete(`/inventory/batches/${id}`),
  cutBatch: (id: string, data: any) => api.post(`/inventory/batches/${id}/cut`, data),
  bulkImport: (data: any) => api.post('/inventory/bulk-import', data),
};

// ─── Expenses ─────────────────────────────────────────────────────────────────
export const expensesApi = {
  list: (params?: any) => api.get('/expenses', { params }),
  create: (data: any) => api.post('/expenses', data),
  update: (id: string, data: any) => api.put(`/expenses/${id}`, data),
  delete: (id: string) => api.delete(`/expenses/${id}`),
  summary: (params?: any) => api.get('/expenses/analytics/summary', { params }),
};

// ─── Reports ──────────────────────────────────────────────────────────────────
export const reportsApi = {

  // --- Core ---
  pnl: (params?: any) => api.get('/reports/pnl', { params }),
  gstr: (params?: any) => api.get('/reports/gstr', { params }),
  daybook: (params?: any) => api.get('/reports/daybook', { params }),
  dashboardCharts: () => api.get('/reports/dashboard-charts'),

  // --- Accounts ---
  getCashBook: () => api.get('/reports/accounts/cash-book'),
  getBusinessBook: () => api.get('/reports/accounts/business-book'),
  getPaymentPaid: () => api.get('/reports/accounts/payment-paid'),
  getPaymentReceived: () => api.get('/reports/accounts/payment-received'),
  getChartOfAccounts: () => api.get('/reports/accounts/chart-of-accounts'),
  getBalanceSheet: () => api.get('/reports/accounts/balance-sheet'),

  // --- Inventory ---
  getItemRegister: (params?: any) => api.get('/reports/inventory/item-register', { params }),
  getLowLevelStock: () => api.get('/reports/inventory/low-level-stock'),
  getStockAvailability: () => api.get('/reports/inventory/stock-availability'),
  getStockAdjustment: () => api.get('/reports/inventory/stock-adjustment'),
  getConsumableStock: () => api.get('/reports/inventory/consumable-stock'),
  getFastMovingItems: () => api.get('/reports/inventory/fast-moving'),
  getSlowMovingItems: () => api.get('/reports/inventory/slow-moving'),
  getAvailableSerials: () => api.get('/reports/inventory/available-serials'),
  getItemList: () => api.get('/reports/inventory/item-list'),

  // --- Sales ---
  getSalesAging: (params?: any) => api.get('/reports/sales/aging', { params }),
  getSalesItemwise: (params?: any) => api.get('/reports/sales/itemwise', { params }),
  getSalesInvoicewise: (params?: any) => api.get('/reports/sales/invoicewise', { params }),
  getInvoicewiseMargin: (params?: any) => api.get('/reports/sales/invoicewise-margin', { params }),
  getItemwiseMargin: (params?: any) => api.get('/reports/sales/itemwise-margin', { params }),
  getCustomerwiseMargin: (params?: any) => api.get('/reports/sales/customerwise-margin', { params }),
  getSalesInvoicewiseSummary: (params?: any) => api.get('/reports/sales/invoicewise-summary', { params }),
  getSalesCustomerwiseSummary: (params?: any) => api.get('/reports/sales/customerwise-summary', { params }),
  getSalesItemwiseSummary: (params?: any) => api.get('/reports/sales/itemwise-summary', { params }),
  getSalesGST: (params?: any) => api.get('/reports/sales/gst', { params }),
  getActiveRecurring: (params?: any) => api.get('/reports/sales/recurring', { params }),
  getAreaWiseSales: (params?: any) => api.get('/reports/sales/area-wise', { params }),

  // --- Customers ---
  getCustomerAmountDue: (params?: any) => api.get('/reports/customers/amount-due', { params }),
  getCustomerPaymentHistory: (params?: any) => api.get('/reports/customers/payment-history', { params }),
  getCustomerAccountBalances: (params?: any) => api.get('/reports/customers/account-balances', { params }),

  // --- Purchases ---
  getPurchaseAging: (params?: any) => api.get('/reports/purchases/aging', { params }),
  getPurchasesBillwise: (params?: any) => api.get('/reports/purchases/billwise', { params }),
  getPurchasesItemwise: (params?: any) => api.get('/reports/purchases/itemwise', { params }),
  getPurchasesBillwiseSummary: (params?: any) => api.get('/reports/purchases/billwise-summary', { params }),
  getPurchasesItemwiseSummary: (params?: any) => api.get('/reports/purchases/itemwise-summary', { params }),
  getPurchasesSupplierwise: (params?: any) => api.get('/reports/purchases/supplierwise-summary', { params }),
  getPurchasesGST: (params?: any) => api.get('/reports/purchases/gst', { params }),

  // --- Suppliers ---
  getSupplierAccountBalances: (params?: any) => api.get('/reports/suppliers/account-balances', { params }),
  getSupplierPaymentHistory: (params?: any) => api.get('/reports/suppliers/payment-history', { params }),

  // --- Expenses ---
  getExpensesSearch: (params?: any) => api.get('/reports/expenses/search', { params }),
  getIndirectExpenses: (params?: any) => api.get('/reports/expenses/indirect', { params }),
  getMonthlyExpenses: (params?: any) => api.get('/reports/expenses/monthly', { params }),

  // --- Extended GSTR ---
  getGSTR1: (params?: any) => api.get('/reports/gstr/gstr1', { params }),
  getGSTR3B: (params?: any) => api.get('/reports/gstr/gstr3b', { params }),

  // --- ADVANCED FINANCIAL REPORTS ---
  getTrialBalance: () => api.get('/reports/advanced/trial-balance'),
  getGeneralLedger: () => api.get('/reports/advanced/general-ledger'),
  getBankBook: () => api.get('/reports/advanced/bank-book'),
  getBankLedgerDetailed: (params?: any) => api.get('/reports/advanced/bank-ledger', { params }),
  getBankReconciliation: () => api.get('/reports/advanced/bank-reconciliation'),
  getCashFlowStatement: () => api.get('/reports/advanced/cash-flow'),
  getOutstandingReceivables: (params?: any) => api.get('/reports/advanced/outstanding-receivables', { params }),
  getOutstandingPayables: (params?: any) => api.get('/reports/advanced/outstanding-payables', { params }),

  // --- ADVANCED INVENTORY REPORTS ---
  getInventoryValuation: () => api.get('/reports/advanced/inventory-valuation'),
  getStockMovement: () => api.get('/reports/advanced/stock-movement'),
  getWarehouseWiseStock: () => api.get('/reports/advanced/warehouse-stock'),
  getExpiryItems: () => api.get('/reports/advanced/expiry-items'),
  getDeadStockAdvanced: () => api.get('/reports/advanced/dead-stock-advanced'),

  // --- ADVANCED SALES & PURCHASE REPORTS ---
  getSalespersonPerformance: (params?: any) => api.get('/reports/advanced/salesperson-performance', { params }),
  getSalesTrend: (params?: any) => api.get('/reports/advanced/sales-trend', { params }),
  getTopCustomersAdvanced: (params?: any) => api.get('/reports/advanced/top-customers-advanced', { params }),
  getTopSellingProducts: (params?: any) => api.get('/reports/advanced/top-selling-products', { params }),
  getSupplierPerformance: (params?: any) => api.get('/reports/advanced/supplier-performance', { params }),
  getPurchaseTrend: (params?: any) => api.get('/reports/advanced/purchase-trend', { params }),

  // --- COMPLIANCE & MANAGEMENT REPORTS ---
  getGSTAudit: (params?: any) => api.get('/reports/advanced/gst-audit', { params }),
  getEInvoiceRegister: (params?: any) => api.get('/reports/advanced/e-invoice-register', { params }),
  getEwayBillRegister: (params?: any) => api.get('/reports/advanced/eway-bill-register', { params }),
  getBusinessDashboardAdvanced: (params?: any) => api.get('/reports/advanced/business-dashboard-advanced', { params }),
  getProfitabilityAnalysis: (params?: any) => api.get('/reports/advanced/profitability-analysis', { params }),
  getBudgetVsActual: () => api.get('/reports/advanced/budget-vs-actual'),
  getAuditTrail: () => api.get('/reports/advanced/audit-trail'),

  // --- SPECIAL REPORTS ---
  getInventoryWiseCustomerSummary: (params?: any) => api.get('/reports/special/inventory-wise-customer-summary', { params }),
  getInventoryWiseSupplierSummary: () => api.get('/reports/special/inventory-wise-supplier-summary'),
  getSupplierWiseBillSummary: () => api.get('/reports/special/supplier-wise-bill-summary'),
  getGroupWiseProfitAndLoss: () => api.get('/reports/special/group-wise-profit-loss'),
  getCategoryWiseSummary: () => api.get('/reports/special/category-wise-summary'),
  getCategoryWiseProfitAndLoss: () => api.get('/reports/special/category-wise-profit-loss'),
  getCategoryWiseSales: () => api.get('/reports/special/category-wise-sales'),
  getCategoryWiseMargin: () => api.get('/reports/special/category-wise-margin'),
  getCategoryWiseSupplierAnalysis: () => api.get('/reports/special/category-wise-supplier-analysis'),
  getAbcAnalysis: () => api.get('/reports/special/abc-analysis'),
  getInventoryTurnoverRatio: () => api.get('/reports/special/inventory-turnover-ratio'),
  getGrossProfitPct: () => api.get('/reports/special/gross-profit-pct'),
  getNetProfitPct: () => api.get('/reports/special/net-profit-pct'),
  getCustomerLifetimeValue: () => api.get('/reports/special/customer-lifetime-value'),
  getRepeatCustomerReport: () => api.get('/reports/special/repeat-customer-report'),
  getTop100Products: () => api.get('/reports/special/top-100-products'),
  getBottom100Products: () => api.get('/reports/special/bottom-100-products'),
  getSeasonalAnalysis: () => api.get('/reports/special/seasonal-analysis'),
  getDeadStockRecovery: () => api.get('/reports/special/dead-stock-recovery'),
  getForecastPurchasePlanning: () => api.get('/reports/special/forecast-purchase-planning'),
  getForecastSalesPlanning: () => api.get('/reports/special/forecast-sales-planning'),
  
  getCityWiseCustomerReport: () => api.get('/reports/special/city-wise-customer-report'),
  getCustomerLedgerReport: (params?: any) => api.get('/reports/special/customer-ledger-report', { params }),
  getCustomerPurchaseFrequency: () => api.get('/reports/special/customer-purchase-frequency'),
  getTop50Customers: () => api.get('/reports/special/top-50-customers'),
  getCustomerWiseItemSales: (params?: any) => api.get('/reports/special/customer-wise-item-sales', { params }),
  getSupplierLedgerReport: (params?: any) => api.get('/reports/special/supplier-ledger-report', { params }),
  getSpecialSupplierPaymentHistory: () => api.get('/reports/special/supplier-payment-history'),
  getSupplierWisePurchase: () => api.get('/reports/special/supplier-wise-purchase'),
  getSupplierRateComparison: () => api.get('/reports/special/supplier-rate-comparison'),
  getSupplierItemHistory: () => api.get('/reports/special/supplier-item-history'),
  getTopSuppliers: () => api.get('/reports/special/top-suppliers'),
  getPurchaseReturnReport: () => api.get('/reports/special/purchase-return-report'),
  getPurchaseSummaryReport: () => api.get('/reports/special/purchase-summary-report'),
  getItemWiseProfit: () => api.get('/reports/special/item-wise-profit'),
  getCategoryWiseProfit: () => api.get('/reports/special/category-wise-profit'),
  getCustomerWiseProfit: () => api.get('/reports/special/customer-wise-profit'),
  getSupplierWiseProfit: () => api.get('/reports/special/supplier-wise-profit'),
  getInvoiceWiseProfit: () => api.get('/reports/special/invoice-wise-profit'),
  getBrandWiseProfit: () => api.get('/reports/special/brand-wise-profit'),

  // --- DISCOUNT IMPACT & CASH INVOICE (NEW) ---
  getDiscountImpact: (params?: any) => api.get('/reports/advanced/discount-impact', { params }),
  getCashInvoiceReport: (params?: any) => api.get('/reports/sales/cash-invoice', { params }),
  getStockItemDetail: (params?: any) => api.get('/reports/inventory/stock-item-detail', { params }),
  getDiscountReport: (params?: any) => api.get('/reports/inventory/discount-report', { params }),
  getMarginAnalysis: (params?: any) => api.get('/reports/management/margin-analysis', { params }),
  getProductPerformance: (params?: any) => api.get('/reports/management/product-performance', { params }),
  getAgingSummary: (params?: any) => api.get('/reports/management/aging-summary', { params }),
  getProductPriceAnalytics: (params?: any) => api.get('/reports/management/product-price-analytics', { params }),
};

// ─── Business / Settings ──────────────────────────────────────────────────────
export const businessApi = {
  getProfile: () => api.get('/business'),
  updateProfile: (data: any) => api.put('/business', data),
  updateSequences: (data: any) => api.put('/business/sequences', data).then(res => res.data),
  sendDirectEmail: (data: {
    to: string;
    cc?: string;
    subject: string;
    text: string;
    html?: string;
    attachmentName?: string;
    attachmentBase64?: string;
  }) => api.post('/business/send-email', data),
  testEmail: (data: { to?: string; emailSettings?: any }) =>
    api.post('/business/email/test', data),
};


export const quotationsApi = {
  summary: (params?: any) => api.get('/quotations/summary', { params }).then(res => res.data),
  getAll: (params?: any) => api.get('/quotations', { params }).then(res => res.data),
  getById: (id: string) => api.get(`/quotations/${id}`).then(res => res.data),
  create: (data: any) => api.post('/quotations', data).then(res => res.data),
  update: (id: string, data: any) => api.put(`/quotations/${id}`, data).then(res => res.data),
  delete: (id: string) => api.delete(`/quotations/${id}`).then(res => res.data),
  getNextNumber: (type?: string) => api.get(`/quotations/next-number${type ? `?type=${type}` : ''}`).then(res => res.data),
  getLastPrice: (customerId: string, productId: string) =>
    api.get('/quotations/last-price', { params: { customerId, productId } }),
  convertToInvoice: (id: string) => api.post(`/quotations/${id}/convert`).then(res => res.data),
};

// ─── Accounts ─────────────────────────────────────────────────────────────────
export const accountsApi = {
  list: (params?: any) => api.get('/accounts', { params }).then(res => res.data),
  create: (data: any) => api.post('/accounts', data).then(res => res.data),
  update: (id: string, data: any) => api.put(`/accounts/${id}`, data).then(res => res.data),
  delete: (id: string, force?: boolean) => api.delete(`/accounts/${id}${force ? '?force=true' : ''}`).then(res => res.data),
  getLedger: (id: string, params?: any) => api.get(`/accounts/${id}/ledger`, { params }).then(res => res.data),
  addTransaction: (id: string, data: any) => api.post(`/accounts/${id}/transaction`, data).then(res => res.data),
  deleteTransaction: (id: string, txnId: string) => api.delete(`/accounts/${id}/transaction/${txnId}`).then(res => res.data),
  transfer: (data: any) => api.post(`/accounts/transfer`, data).then(res => res.data),
};

// ─── Banks ────────────────────────────────────────────────────────────────────
export const banksApi = {
  list: (params?: any) => api.get('/banks', { params }).then(res => res.data),
  get: (id: string) => api.get(`/banks/${id}`).then(res => res.data),
  create: (data: any) => api.post('/banks', data).then(res => res.data),
  update: (id: string, data: any) => api.put(`/banks/${id}`, data).then(res => res.data),
  delete: (id: string) => api.delete(`/banks/${id}`).then(res => res.data),
};

// ─── Manufacturing & BOM ──────────────────────────────────────────────────────
export const bomApi = {
  create: (data: any) => api.post('/bom', data),
  getAll: () => api.get('/bom'),
  getById: (id: string) => api.get(`/bom/${id}`),
  getByProduct: (productId: string) => api.get(`/bom/product/${productId}`),
  saveForProduct: (productId: string, data: any) => api.post(`/bom/product/${productId}`, data),
  update: (id: string, data: any) => api.put(`/bom/${id}`, data),
  delete: (id: string) => api.delete(`/bom/${id}`),
};

export const manufacturingApi = {
  create: (data: any) => api.post('/manufacturing', data),
  preview: (data: any) => api.post('/manufacturing/preview', data),
  createDirect: (data: any) => api.post('/manufacturing/direct', data),
  createReverse: (data: any) => api.post('/manufacturing/reverse', data),
  getPlan: (data: any) => api.post('/manufacturing/plan', data),
  getAll: () => api.get('/manufacturing'),
  getById: (id: string) => api.get(`/manufacturing/${id}`),
  confirm: (id: string) => api.post(`/manufacturing/${id}/confirm`),
  cancel: (id: string) => api.post(`/manufacturing/${id}/cancel`),
  updateStatus: (id: string, status: string) => api.put(`/manufacturing/${id}/status`, { status }),
  delete: (id: string) => api.delete(`/manufacturing/${id}`),
};

// ─── Data Management ──────────────────────────────────────────────────────────
export const dataApi = {
  export: () => api.get('/business/data/export').then(res => res.data),
  erase: () => api.delete('/business/data/erase').then(res => res.data),
  import: (data: any) => api.post('/business/data/import', data).then(res => res.data),
};

// ─── Financial Year Management ──────────────────────────────────────────────
export const financialYearApi = {
  startNewYear: (data: { customYearLabel?: string, carryForwardStock?: boolean, carryForwardCustomerBalances?: boolean, carryForwardSupplierBalances?: boolean, carryForwardBankBalances?: boolean, lockPreviousFY?: boolean, isHistorical?: boolean, copyCustomers?: boolean, copySuppliers?: boolean, copyProducts?: boolean }) => api.post('/business/financial-year/start', data).then(res => res.data),
  getAvailableYears: () => api.get('/business/financial-year/available').then(res => res.data),
  switchYear: (targetBusinessId: string) => api.post('/business/financial-year/switch', { targetBusinessId }).then(res => res.data),
  deleteYear: (id: string) => api.delete('/business/financial-year/' + id).then(res => res.data),
};

// ─── Dashboard Analytics ─────────────────────────────────────────────────────
export const dashboardApi = {
  businessTrend: (params?: any) => api.get('/reports/dashboard/business-trend', { params }).then(res => res.data),
  inventoryVolume: (params?: any) => api.get('/reports/dashboard/inventory-volume', { params }).then(res => res.data),
  topItemsProfit: (params?: any) => api.get('/reports/dashboard/top-items-profit', { params }).then(res => res.data),
  bottomItemsProfit: (params?: any) => api.get('/reports/dashboard/top-items-profit', { params: { ...params, order: 'asc' } }).then(res => res.data),
  stockMovement: (params?: any) => api.get('/reports/dashboard/stock-movement', { params }).then(res => res.data),
  topCustomers: (params?: any) => api.get('/reports/dashboard/top-customers', { params }).then(res => res.data),
  customerPending: () => api.get('/reports/dashboard/customer-pending').then(res => res.data),
  supplierPending: () => api.get('/reports/dashboard/supplier-pending').then(res => res.data),
  todayActivity: (params?: any) => api.get('/reports/dashboard/today-activity', { params }).then(res => res.data),
  dailyTransactions: (params?: any) => api.get('/reports/dashboard/daily-transactions', { params }).then(res => res.data),
  reconciliation: () => api.get('/reports/admin/reconciliation').then(res => res.data),
};

// ─── Payment Modes ────────────────────────────────────────────────────────────
export const paymentModesApi = {
  list: () => api.get('/payment-modes'),
  resolve: (mode: string) => api.get('/payment-modes/resolve', { params: { mode } }),
  create: (data: any) => api.post('/payment-modes', data),
  update: (id: string, data: any) => api.put(`/payment-modes/${id}`, data),
  delete: (id: string) => api.delete(`/payment-modes/${id}`),
};

export const discountSchemesApi = {
  list: () => api.get('/discount-schemes'),
  getById: (id: string) => api.get(`/discount-schemes/${id}`),
  create: (data: any) => api.post('/discount-schemes', data),
  update: (id: string, data: any) => api.put(`/discount-schemes/${id}`, data),
  updateStatus: (id: string, status: string) => api.put(`/discount-schemes/${id}/status`, { status }),
  calculate: (data: any) => api.post('/discount-schemes/calculate', data),
};

// ─── Reminders ────────────────────────────────────────────────────────────────
export const remindersApi = {
  list: (params?: { today?: string }) => api.get('/reminders', { params }),
  create: (data: any) => api.post('/reminders', data),
  update: (id: string, data: any) => api.put(`/reminders/${id}`, data),
  markDone: (id: string, status: 'done' | 'pending' = 'done') => api.patch(`/reminders/${id}/done`, { status }),
  delete: (id: string) => api.delete(`/reminders/${id}`),
};

// ─── Estimation Book ──────────────────────────────────────────────────────────
export const estimationsApi = {
  nextNumber: () => api.get('/estimations/next-number'),
  list: (params?: { search?: string; status?: string; customerId?: string; limit?: number }) => api.get('/estimations', { params }),
  get: (id: string) => api.get(`/estimations/${id}`),
  create: (data: any) => api.post('/estimations', data),
  update: (id: string, data: any) => api.put(`/estimations/${id}`, data),
  delete: (id: string) => api.delete(`/estimations/${id}`),
  convertToQuotation: (id: string) => api.post(`/estimations/${id}/convert-to-quotation`),
};

// ─── Shared UPI Options & Module APIs (v3.0.1) ───────────────────────────────
export const UPI_APP_OPTIONS = ['Shop QR', 'Google Pay', 'PhonePe', 'Paytm', 'BHIM UPI', 'Amazon Pay', 'Other UPI'];

export const upiReconciliationApi = {
  report: (params?: any) => api.get('/reconciliation/upi', { params }).then(res => res.data),
  importStatement: (data: { rows: any[]; defaultUpiAccount?: string }) =>
    api.post('/reconciliation/upi/statement-import', data).then(res => res.data),
  match: (data: { paymentId?: string; statementId?: string; action: 'confirm' | 'reject' | 'mark_matched' | 'mark_unmatched' | 'mark_pending' }) =>
    api.post('/reconciliation/upi/match', data).then(res => res.data),
  updateDetails: (id: string, data: { utrNumber?: string; upiApp?: string; notes?: string }) =>
    api.patch(`/reconciliation/upi/${id}`, data).then(res => res.data),
};

export const wastageApi = {
  report: (params?: any) => api.get('/wastage', { params }).then(res => res.data),
  create: (data: any) => api.post('/wastage', data).then(res => res.data),
  update: (id: string, data: any) => api.put(`/wastage/${id}`, data).then(res => res.data),
  delete: (id: string) => api.delete(`/wastage/${id}`).then(res => res.data),
  getSettings: () => api.get('/wastage/settings').then(res => res.data),
  updateSettings: (data: any) => api.put('/wastage/settings', data).then(res => res.data),
  listCutPieces: (params?: any) => api.get('/wastage/cut-pieces', { params }).then(res => res.data),
  createCutPiece: (data: any) => api.post('/wastage/cut-pieces', data).then(res => res.data),
  updateCutPiece: (id: string, data: any) => api.put(`/wastage/cut-pieces/${id}`, data).then(res => res.data),
  topUpCutPiece: (id: string, data: { addQty: number; notes?: string }) =>
    api.post(`/wastage/cut-pieces/${id}/topup`, data).then(res => res.data),
  moveCutPieceToDead: (id: string, data?: { notes?: string }) =>
    api.post(`/wastage/cut-pieces/${id}/dead`, data || {}).then(res => res.data),
  consumeCutPiece: (id: string, data: { usedLength?: number; referenceNo?: string; notes?: string; markUsedInBill?: boolean }) =>
    api.post(`/wastage/cut-pieces/${id}/consume`, data).then(res => res.data),
};

export const quotationConversionApi = {
  report: (params?: any) => api.get('/reports/quotations/conversion', { params }).then(res => res.data),
  pendingFollowUps: (params?: any) => api.get('/quotations/pending-followups', { params }).then(res => res.data),
  scheduleFollowUp: (id: string, data: { followUpDate?: string; followUpStatus?: string; followUpRemarks?: string; markCompleted?: boolean }) =>
    api.post(`/quotations/${id}/follow-up`, data).then(res => res.data),
  markLost: (id: string, data: { status: 'Rejected' | 'Cancelled'; lostReason: string; lostRemarks?: string }) =>
    api.post(`/quotations/${id}/lost`, data).then(res => res.data),
};

// ─── 1D Cutting Stock Optimizer ──────────────────────────────────────────────
export const cuttingOptimizerApi = {
  getSettings: () => api.get('/cutting-optimizer/settings').then(res => res.data),
  updateSettings: (data: any) => api.put('/cutting-optimizer/settings', data).then(res => res.data),
  getResources: () => api.get('/cutting-optimizer/resources').then(res => res.data),
  listStock: (params?: any) => api.get('/cutting-optimizer/stock', { params }).then(res => res.data),
  createStock: (data: any) => api.post('/cutting-optimizer/stock', data).then(res => res.data),
  updateStock: (id: string, data: any) => api.put(`/cutting-optimizer/stock/${id}`, data).then(res => res.data),
  deleteStock: (id: string) => api.delete(`/cutting-optimizer/stock/${id}`).then(res => res.data),
  preview: (data: any) => api.post('/cutting-optimizer/preview', data).then(res => res.data),
  recalculate: (data: any) => api.post('/cutting-optimizer/recalculate', data).then(res => res.data),
  listJobsAndReport: (params?: any) => api.get('/cutting-optimizer/jobs', { params }).then(res => res.data),
  getJob: (id: string) => api.get(`/cutting-optimizer/jobs/${id}`).then(res => res.data),
  createJob: (data: any) => api.post('/cutting-optimizer/jobs', data).then(res => res.data),
  confirmJob: (id: string) => api.post(`/cutting-optimizer/jobs/${id}/confirm`).then(res => res.data),
  cancelJob: (id: string) => api.post(`/cutting-optimizer/jobs/${id}/cancel`).then(res => res.data),
};
