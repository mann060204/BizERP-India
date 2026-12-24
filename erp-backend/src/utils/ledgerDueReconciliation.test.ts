import {
  computeDueMetrics,
  computePartyLedgerBalances,
  reconcileDocsAgainstLedger,
  toIstCalendarYmd,
} from './ledgerDueReconciliation';

describe('ledgerDueReconciliation', () => {
  describe('IST calendar date & daysLeft calculation', () => {
    it('handles UTC-midnight date strings and IST-shifted timestamps identically across midnight UTC', () => {
      // 2026-12-24 01:00 AM IST == 2026-12-23 19:30 UTC (server clock in UTC is still Dec 23!)
      const refNow = new Date('2026-12-23T19:30:00.000Z');

      const utcMidnightDue = computeDueMetrics('2026-12-24T00:00:00.000Z', null, refNow);
      expect(utcMidnightDue.todayYmd).toBe('2026-12-24');
      expect(utcMidnightDue.dueYmd).toBe('2026-12-24');
      expect(utcMidnightDue.daysLeft).toBe(0);
      expect(utcMidnightDue.dueStatus).toBe('due_today');
      expect(utcMidnightDue.dueLabel).toBe('Due Today');

      // Midnight IST saved as 18:30 UTC previous day also represents Dec 24 IST
      const istMidnightDue = computeDueMetrics('2026-12-23T18:30:00.000Z', null, refNow);
      expect(istMidnightDue.dueYmd).toBe('2026-12-24');
      expect(istMidnightDue.daysLeft).toBe(0);
      expect(istMidnightDue.dueLabel).toBe('Due Today');

      // Past & future dates
      const yesterdayDue = computeDueMetrics('2026-12-23T00:00:00.000Z', null, refNow);
      expect(yesterdayDue.daysLeft).toBe(-1);
      expect(yesterdayDue.agingDays).toBe(1);
      expect(yesterdayDue.dueLabel).toBe('Overdue by 1 day');

      const futureDue = computeDueMetrics('2026-12-27T00:00:00.000Z', null, refNow);
      expect(futureDue.daysLeft).toBe(3);
      expect(futureDue.agingDays).toBe(0);
      expect(futureDue.dueLabel).toBe('3 days left');
      expect(toIstCalendarYmd('2026-12-27')).toBe('2026-12-27');
    });
  });

  describe('Customer Ledger -> Invoice due reconciliation', () => {
    const refNow = new Date('2026-12-24T04:47:00.000Z'); // Dec 24 IST 10:17 AM

    it('excludes open invoices when Customer Ledger shows 0 or Credit advance balance', () => {
      const customers = [
        { _id: 'c1', name: 'Arunbhai Jain', openingBalance: 0, balanceType: 'Debit', currentBalance: 8992 },
      ];
      const ledgers = [
        { _id: 'l1', customerId: 'c1', debit: 8992, credit: 0, referenceType: 'Invoice', referenceId: 'inv1' },
        { _id: 'l2', customerId: 'c1', debit: 0, credit: 11500, referenceType: 'Payment', referenceId: 'UTR123' },
      ];
      const docsByParty = new Map([
        ['c1', [{ _id: 'inv1', docNumber: 'INV/0021', settledAmount: 0 }]],
      ]);

      const { partyMap } = computePartyLedgerBalances(customers, ledgers, docsByParty, 'customer');
      expect(partyMap.get('c1')?.ledgerBalance).toBe(-2508);
      expect(partyMap.get('c1')?.netDue).toBe(0);

      const reconciled = reconcileDocsAgainstLedger({
        docs: [
          {
            _id: 'inv1',
            partyId: 'c1',
            docNumber: 'INV/0021',
            docDate: new Date('2026-05-24T00:00:00.000Z'),
            dueDate: new Date('2026-05-24T00:00:00.000Z'),
            grandTotal: 8992,
            settledAmount: 0,
            rawBalance: 8992,
            status: 'draft',
            raw: { _id: 'inv1', invoiceNumber: 'INV/0021' },
          },
        ],
        partyLedgerMap: partyMap,
        referenceNow: refNow,
      });

      expect(reconciled).toHaveLength(0);
    });

    it('applies unlinked ledger credits FIFO across oldest unpaid/draft invoices', () => {
      const customers = [
        { _id: 'c1', name: 'Riya Decor', openingBalance: 0, balanceType: 'Debit', currentBalance: 10000 },
      ];
      const ledgers = [
        { _id: 'l1', customerId: 'c1', debit: 6000, credit: 0, referenceType: 'Invoice', referenceId: 'inv1' },
        { _id: 'l2', customerId: 'c1', debit: 4000, credit: 0, referenceType: 'Invoice', referenceId: 'inv2' },
        { _id: 'l3', customerId: 'c1', debit: 0, credit: 7000, referenceType: 'SalesReturn', referenceId: 'sr1' },
      ];
      const docsByParty = new Map([
        [
          'c1',
          [
            { _id: 'inv1', docNumber: 'INV/01', settledAmount: 0 },
            { _id: 'inv2', docNumber: 'INV/02', settledAmount: 0 },
          ],
        ],
      ]);

      const { partyMap } = computePartyLedgerBalances(customers, ledgers, docsByParty, 'customer');
      expect(partyMap.get('c1')?.netDue).toBe(3000);

      const reconciled = reconcileDocsAgainstLedger({
        docs: [
          {
            _id: 'inv1',
            partyId: 'c1',
            docNumber: 'INV/01',
            docDate: new Date('2026-12-01T00:00:00.000Z'),
            dueDate: new Date('2026-12-05T00:00:00.000Z'),
            grandTotal: 6000,
            settledAmount: 0,
            rawBalance: 6000,
            status: 'draft', // unpaid status in BizERP Sales
            raw: { _id: 'inv1', invoiceNumber: 'INV/01' },
          },
          {
            _id: 'inv2',
            partyId: 'c1',
            docNumber: 'INV/02',
            docDate: new Date('2026-12-15T00:00:00.000Z'),
            dueDate: new Date('2026-12-28T00:00:00.000Z'),
            grandTotal: 4000,
            settledAmount: 0,
            rawBalance: 4000,
            status: 'draft',
            raw: { _id: 'inv2', invoiceNumber: 'INV/02' },
          },
        ],
        partyLedgerMap: partyMap,
        referenceNow: refNow,
      });

      expect(reconciled).toHaveLength(1);
      expect(reconciled[0].doc.invoiceNumber).toBe('INV/02');
      expect(reconciled[0].balance).toBe(3000);
      expect(reconciled[0].dueMetrics.daysLeft).toBe(4);
      expect(reconciled[0].dueMetrics.dueLabel).toBe('4 days left');
    });

    it('deduplicates legacy duplicate payment rows when computing customer balance', () => {
      const customers = [
        { _id: 'c1', name: 'Malay Ghosh', openingBalance: 0, balanceType: 'Debit', currentBalance: 2551 },
      ];
      const ledgers = [
        { _id: 'l1', customerId: 'c1', debit: 12551, credit: 0, referenceType: 'Invoice', referenceId: 'inv1' },
        {
          _id: 'l2',
          customerId: 'c1',
          debit: 0,
          credit: 5000,
          referenceType: 'Payment',
          referenceId: 'inv1',
          description: 'Payment Received (Inv #INV/0250) - UPI',
        },
        {
          _id: 'l3',
          customerId: 'c1',
          debit: 0,
          credit: 5000,
          referenceType: 'Payment',
          referenceId: 'INV/0250',
          description: 'Payment against Invoice #INV/0250',
        },
      ];
      const docsByParty = new Map([
        ['c1', [{ _id: 'inv1', docNumber: 'INV/0250', settledAmount: 5000 }]],
      ]);

      const { partyMap, duplicateIds } = computePartyLedgerBalances(
        customers,
        ledgers,
        docsByParty,
        'customer'
      );
      expect(duplicateIds).toEqual(['l3']);
      expect(partyMap.get('c1')?.netDue).toBe(7551);
    });
  });

  describe('Supplier Ledger -> Purchase Bill due reconciliation', () => {
    const refNow = new Date('2026-12-24T04:47:00.000Z');

    it('reduces unpaid purchase bill balances by Debit Notes / ledger payments', () => {
      const suppliers = [
        { _id: 's1', name: 'Krishna Sales', openingBalance: 0, balanceType: 'Credit', currentBalance: -1938 },
      ];
      const ledgers = [
        { _id: 'l1', supplierId: 's1', debit: 0, credit: 10000, referenceType: 'Purchase', referenceId: 'b1' },
        { _id: 'l2', supplierId: 's1', debit: 3000, credit: 0, referenceType: 'PurchaseReturn', referenceId: 'pr1' },
      ];
      const docsByParty = new Map([
        ['s1', [{ _id: 'b1', docNumber: 'BILL-101', settledAmount: 0 }]],
      ]);

      const { partyMap } = computePartyLedgerBalances(suppliers, ledgers, docsByParty, 'supplier');
      expect(partyMap.get('s1')?.ledgerBalance).toBe(-7000);
      expect(partyMap.get('s1')?.netDue).toBe(7000);

      const reconciled = reconcileDocsAgainstLedger({
        docs: [
          {
            _id: 'b1',
            partyId: 's1',
            docNumber: 'BILL-101',
            docDate: new Date('2026-12-10T00:00:00.000Z'),
            dueDate: new Date('2026-12-24T00:00:00.000Z'),
            grandTotal: 10000,
            settledAmount: 0,
            rawBalance: 10000,
            status: 'received',
            raw: { _id: 'b1', billNumber: 'BILL-101' },
          },
        ],
        partyLedgerMap: partyMap,
        referenceNow: refNow,
      });

      expect(reconciled).toHaveLength(1);
      expect(reconciled[0].balance).toBe(7000);
      expect(reconciled[0].dueMetrics.daysLeft).toBe(0);
      expect(reconciled[0].dueMetrics.dueLabel).toBe('Due Today');
    });

    it('excludes sub-rupee round-off paisa residuals (< ₹1.00) from overdue alerts and pending dues', () => {
      const suppliers = [
        { _id: 's1', name: 'Reliable Drapes', openingBalance: 0, balanceType: 'Credit', currentBalance: -0.37 },
        { _id: 's2', name: 'Ashmita Enterprise', openingBalance: 0, balanceType: 'Credit', currentBalance: -0.6 },
        { _id: 's3', name: 'Snf Shee Nidhi', openingBalance: 0, balanceType: 'Credit', currentBalance: -1425 },
      ];
      const ledgers = [
        { _id: 'l1', supplierId: 's1', debit: 0, credit: 10000.37, referenceType: 'Purchase', referenceId: 'b1' },
        { _id: 'l2', supplierId: 's1', debit: 10000, credit: 0, referenceType: 'Payment', referenceId: 'b1' },
        { _id: 'l3', supplierId: 's2', debit: 0, credit: 5000.6, referenceType: 'Purchase', referenceId: 'b2' },
        { _id: 'l4', supplierId: 's2', debit: 5000, credit: 0, referenceType: 'Payment', referenceId: 'b2' },
        { _id: 'l5', supplierId: 's3', debit: 0, credit: 1425, referenceType: 'Purchase', referenceId: 'b3' },
      ];
      const docsByParty = new Map([
        ['s1', [{ _id: 'b1', docNumber: 'SAP/02416', settledAmount: 10000 }]],
        ['s2', [{ _id: 'b2', docNumber: '306', settledAmount: 5000 }]],
        ['s3', [{ _id: 'b3', docNumber: '221226', settledAmount: 0 }]],
      ]);

      const { partyMap } = computePartyLedgerBalances(suppliers, ledgers, docsByParty, 'supplier');
      expect(partyMap.get('s1')?.netDue).toBe(0);
      expect(partyMap.get('s2')?.netDue).toBe(0);
      expect(partyMap.get('s3')?.netDue).toBe(1425);

      const reconciled = reconcileDocsAgainstLedger({
        docs: [
          {
            _id: 'b1',
            partyId: 's1',
            docNumber: 'SAP/02416',
            docDate: new Date('2026-09-21T00:00:00.000Z'),
            dueDate: new Date('2026-09-30T00:00:00.000Z'),
            grandTotal: 10000.37,
            settledAmount: 10000,
            rawBalance: 0.37,
            status: 'partial',
            raw: { _id: 'b1', billNumber: 'SAP/02416' },
          },
          {
            _id: 'b2',
            partyId: 's2',
            docNumber: '306',
            docDate: new Date('2026-05-04T00:00:00.000Z'),
            dueDate: new Date('2026-05-04T00:00:00.000Z'),
            grandTotal: 5000.6,
            settledAmount: 5000,
            rawBalance: 0.6,
            status: 'partial',
            raw: { _id: 'b2', billNumber: '306' },
          },
          {
            _id: 'b3',
            partyId: 's3',
            docNumber: '221226',
            docDate: new Date('2026-12-23T00:00:00.000Z'),
            dueDate: new Date('2026-12-23T00:00:00.000Z'),
            grandTotal: 1425,
            settledAmount: 0,
            rawBalance: 1425,
            status: 'received',
            raw: { _id: 'b3', billNumber: '221226' },
          },
        ],
        partyLedgerMap: partyMap,
        referenceNow: refNow,
      });

      expect(reconciled).toHaveLength(1);
      expect(reconciled[0].doc.billNumber).toBe('221226');
      expect(reconciled[0].balance).toBe(1425);
    });
  });
});
