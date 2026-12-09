import {
  normalizeUtr,
  extractUtrFromText,
  computeStatementHash,
  scoreStatementToPayment,
} from './upiReconciliation';
import { computeWastageMetrics } from './wastageCalculator';
import {
  gcd,
  simplifyRatio,
  isConvertedStatus,
  isLostStatus,
  computeConversionMetrics,
} from './quotationMetrics';

describe('BizERP v3.0.1 Pure Calculation & Matching Suites', () => {
  describe('Module 1: UPI Payment Reconciliation Matching & Hashing', () => {
    it('normalizes and extracts 12-digit / explicit UTR tokens accurately', () => {
      expect(normalizeUtr(' 4340-1829-4512 ')).toBe('434018294512');
      expect(extractUtrFromText('UPI/CR/434018294512/ANAND SHARMA')).toBe('434018294512');
      expect(extractUtrFromText('NEFT UTR: hdfcr5202612051234')).toBe('HDFCR5202612051234');
      expect(extractUtrFromText('')).toBe('');
    });

    it('produces deterministic SHA-256 hashes for duplicate bank statement import prevention', () => {
      const h1 = computeStatementHash({
        businessId: 'biz-1',
        transactionDate: new Date('2026-12-05T11:20:00Z'),
        amount: 6000,
        utrNumber: '4340-1829-4512',
        description: '  UPI/ANAND SHARMA  ',
        upiAccount: 'HDFC Shop QR',
      });
      const h2 = computeStatementHash({
        businessId: 'biz-1',
        transactionDate: new Date('2026-12-05T04:00:00Z'),
        amount: 6000.0,
        utrNumber: '434018294512',
        description: 'upi/anand sharma',
        upiAccount: 'hdfc shop qr',
      });
      const h3 = computeStatementHash({
        businessId: 'biz-1',
        transactionDate: new Date('2026-12-06T11:20:00Z'),
        amount: 6000,
        utrNumber: '434018294512',
        description: 'upi/anand sharma',
        upiAccount: 'hdfc shop qr',
      });

      expect(h1).toBe(h2);
      expect(h1).not.toBe(h3);
      expect(h1).toHaveLength(64);
    });

    it('scores exact UTR + amount match highest (score 100, exact_utr)', () => {
      const res = scoreStatementToPayment(
        {
          utrNumber: '434018294512',
          amount: 6000,
          transactionDate: '2026-12-05',
          upiAccount: 'HDFC Shop QR',
        },
        {
          _id: 'pmt-1',
          utrNumber: '434018294512',
          amount: 6000,
          paymentDate: '2026-12-05',
          upiApp: 'Shop QR',
        }
      );
      expect(res).not.toBeNull();
      expect(res?.score).toBe(100);
      expect(res?.confidence).toBe('exact_utr');
    });

    it('scores 4-6 digit suffix UTR + amount match as partial_utr suggestion', () => {
      const res = scoreStatementToPayment(
        {
          utrNumber: '434018294512',
          amount: 6000,
          transactionDate: '2026-12-05',
        },
        {
          _id: 'pmt-2',
          utrNumber: '294512',
          amount: 6000,
          paymentDate: '2026-12-06',
        }
      );
      expect(res).not.toBeNull();
      expect(res?.confidence).toBe('partial_utr');
      expect(res?.score).toBe(90);
    });

    it('never scores amount+date match as exact_utr (suggests only as amount_date)', () => {
      const res = scoreStatementToPayment(
        {
          utrNumber: '',
          amount: 6000,
          transactionDate: '2026-12-05',
          upiAccount: 'PhonePe',
        },
        {
          _id: 'pmt-3',
          utrNumber: '',
          amount: 6000,
          paymentDate: '2026-12-05',
          upiApp: 'PhonePe',
        }
      );
      expect(res).not.toBeNull();
      expect(res?.confidence).toBe('amount_date');
      expect(res?.score).toBe(65);
    });

    it('returns null when amount differs beyond tolerance or dates are far apart without UTR', () => {
      const amtMismatch = scoreStatementToPayment(
        { utrNumber: '434018294512', amount: 6000, transactionDate: '2026-12-05' },
        { _id: 'pmt-4', utrNumber: '434018294512', amount: 5990, paymentDate: '2026-12-05' }
      );
      expect(amtMismatch).toBeNull();

      const dateFar = scoreStatementToPayment(
        { utrNumber: '', amount: 6000, transactionDate: '2026-12-05' },
        { _id: 'pmt-5', utrNumber: '', amount: 6000, paymentDate: '2026-12-15' }
      );
      expect(dateFar).toBeNull();
    });
  });

  describe('Module 2: Fabric Wastage Formulas', () => {
    it('computes specification example (16.5 issued, 15 billed, ₹210 rate => 1.5 mtr, 9.09%, ₹315)', () => {
      const result = computeWastageMetrics({
        entryMode: 'auto',
        issuedQty: 16.5,
        billedQty: 15,
        purchaseRate: 210,
      });
      expect(result.wastageQty).toBe(1.5);
      expect(result.wastagePercent).toBe(9.09);
      expect(result.wastageLossValue).toBe(315);
    });

    it('supports manual wastage entry even without separate billed quantity', () => {
      const result = computeWastageMetrics({
        entryMode: 'manual',
        issuedQty: 10,
        manualWastageQty: 2,
        purchaseRate: 150,
      });
      expect(result.wastageQty).toBe(2);
      expect(result.billedQty).toBe(8);
      expect(result.wastagePercent).toBe(20);
      expect(result.wastageLossValue).toBe(300);
    });

    it('rejects negative wastage and zero issued quantity in auto mode', () => {
      expect(() =>
        computeWastageMetrics({
          entryMode: 'auto',
          issuedQty: 10,
          billedQty: 12,
          purchaseRate: 200,
        })
      ).toThrow(/negative/i);

      expect(() =>
        computeWastageMetrics({
          entryMode: 'auto',
          issuedQty: 0,
          billedQty: 0,
          purchaseRate: 200,
        })
      ).toThrow(/greater than 0/i);
    });
  });

  describe('Module 3: Quotation Conversion Metrics & Simplified Ratios', () => {
    it('computes gcd and mathematically simplified ratios safely', () => {
      expect(gcd(20, 50)).toBe(10);
      expect(simplifyRatio(20, 50)).toBe('2:5');
      expect(simplifyRatio(15, 30)).toBe('1:2');
      expect(simplifyRatio(0, 0)).toBe('0:0');
      expect(simplifyRatio(0, 12)).toBe('0:12');
    });

    it('recognizes both Converted and legacy Invoiced statuses as converted', () => {
      expect(isConvertedStatus('Converted')).toBe(true);
      expect(isConvertedStatus('Invoiced')).toBe(true);
      expect(isConvertedStatus('Draft')).toBe(false);
      expect(isLostStatus('Rejected')).toBe(true);
      expect(isLostStatus('Cancelled')).toBe(true);
      expect(isLostStatus('Sent')).toBe(false);
    });

    it('computes exact spec example (50 quotes ₹12,50,000, 20 converted ₹5,50,000, 18 pending, 12 lost)', () => {
      const quotes = [
        ...Array.from({ length: 20 }, (_, i) => ({
          status: i % 2 === 0 ? 'Converted' : 'Invoiced',
          grandTotal: 27500, // 20 * 27,500 = 5,50,000
          quotationDate: '2026-12-01',
          convertedAt: '2026-12-05', // 4 closing days
        })),
        ...Array.from({ length: 18 }, () => ({
          status: 'Sent',
          grandTotal: 420000 / 18,
          quotationDate: '2026-12-02',
        })),
        ...Array.from({ length: 12 }, () => ({
          status: 'Cancelled',
          grandTotal: 280000 / 12,
          quotationDate: '2026-12-03',
        })),
      ];

      const stats = computeConversionMetrics(quotes);
      expect(stats.totalCount).toBe(50);
      expect(stats.totalValue).toBe(1250000);
      expect(stats.convertedCount).toBe(20);
      expect(stats.convertedValue).toBe(550000);
      expect(stats.pendingCount).toBe(18);
      expect(stats.pendingValue).toBe(420000);
      expect(stats.lostCount).toBe(12);
      expect(stats.lostValue).toBe(280000);
      expect(stats.ratio).toBe('2:5');
      expect(stats.countConversionPct).toBe(40);
      expect(stats.valueConversionPct).toBe(44);
      expect(stats.avgClosingDays).toBe(4);
    });

    it('handles zero quotations and zero values without NaN or division errors', () => {
      const empty = computeConversionMetrics([]);
      expect(empty.totalCount).toBe(0);
      expect(empty.ratio).toBe('0:0');
      expect(empty.countConversionPct).toBe(0);
      expect(empty.valueConversionPct).toBe(0);
      expect(empty.avgClosingDays).toBe(0);
    });
  });
});
