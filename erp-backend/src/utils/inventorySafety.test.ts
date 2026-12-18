import {
  InventoryValidationError,
  formatInsufficientBatchError,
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
});
