import {
  InventoryValidationError,
  diffUnchangedStockItems,
  formatInsufficientBatchError,
  isServiceProduct,
  normalizeStockQty,
  round2,
  round3,
} from './inventorySafety';

describe('inventorySafety helpers', () => {
  it('formats exact insufficient batch error message', () => {
    expect(formatInsufficientBatchError(50, 'Meter')).toBe(
      'Insufficient stock in selected batch (Available: 50 Meter)'
    );
    expect(formatInsufficientBatchError(8.25, 'Meter')).toBe(
      'Insufficient stock in selected batch (Available: 8.25 Meter)'
    );
    expect(formatInsufficientBatchError(-2, 'Meter')).toBe(
      'Insufficient stock in selected batch (Available: 0 Meter)'
    );
  });

  it('normalizes floating-point noise and zero clamps', () => {
    expect(normalizeStockQty(16.5 - 15)).toBe(1.5);
    expect(normalizeStockQty(0.00004)).toBe(0);
    expect(normalizeStockQty(-0.00004)).toBe(0);
    expect(round2(45.996)).toBe(46);
    expect(round3(12.3456)).toBe(12.346);
  });

  it('constructs InventoryValidationError with statusCode', () => {
    const err = new InventoryValidationError('Opening stock cannot be negative', 400);
    expect(err.name).toBe('InventoryValidationError');
    expect(err.statusCode).toBe(400);
    expect(err.message).toBe('Opening stock cannot be negative');
  });

  it('matches unchanged line items and preserves batch/unit metadata even when frontend omits batchId', () => {
    const oldItems = [
      {
        productId: 'p1',
        quantity: 52,
        actualQty: 46,
        unit: 'Meter',
        enteredUnit: 'Meter',
        convertedQty: 46,
        batchId: 'b1_id',
        batchNo: 'PF-D-COFFEE',
        batches: [{ batchId: 'b1_id', batchNo: 'PF-D-COFFEE', quantity: 46 }],
      },
      {
        productId: 'p2',
        quantity: 26,
        actualQty: 0,
        unit: 'Pat',
        batches: [],
      },
    ];
    const newItems: any[] = [
      {
        productId: 'p1',
        quantity: 52,
        actualQty: 46,
        unit: 'Meter',
        batchNo: 'PF-D-COFFEE',
        batches: [{ batchNo: 'PF-D-COFFEE', quantity: 46 }],
      },
      {
        productId: 'p2',
        quantity: 26,
        actualQty: 0,
        unit: 'Pat',
        batches: [],
      },
    ];

    const diff = diffUnchangedStockItems(oldItems, newItems);
    expect(diff.hasStockChanges).toBe(false);
    expect(diff.changedOldItems).toHaveLength(0);
    expect(diff.changedNewItems).toHaveLength(0);
    expect(newItems[0].batchId).toBe('b1_id');
    expect(newItems[0].batches[0].batchId).toBe('b1_id');
    expect(newItems[0].convertedQty).toBe(46);

    const modifiedItems = [
      { ...newItems[0], actualQty: 48, batches: [{ batchNo: 'PF-D-COFFEE', quantity: 48 }] },
      newItems[1],
    ];
    const diff2 = diffUnchangedStockItems(oldItems, modifiedItems);
    expect(diff2.hasStockChanges).toBe(true);
    expect(diff2.changedOldItems).toHaveLength(1);
    expect(diff2.changedOldItems[0].productId).toBe('p1');
    expect(diff2.changedNewItems).toHaveLength(1);
    expect(diff2.changedNewItems[0].productId).toBe('p1');
  });

  it('identifies service items across type, productType, and untracked Service category', () => {
    expect(isServiceProduct({ type: 'service', name: 'Installation' })).toBe(true);
    expect(isServiceProduct({ type: 'product', productType: 'Service', name: 'Stitching' })).toBe(true);
    expect(isServiceProduct({ type: 'product', category: 'Services', enableTracking: false })).toBe(true);
    expect(isServiceProduct({ type: 'product', category: 'Services', enableTracking: true })).toBe(false);
    expect(isServiceProduct({ type: 'product', productType: 'Fabric', category: 'Curtains' })).toBe(false);
    expect(isServiceProduct(null)).toBe(false);
  });
});
