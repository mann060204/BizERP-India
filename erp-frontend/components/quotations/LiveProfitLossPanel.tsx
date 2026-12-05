'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { bomApi } from '../../lib/erp-api';

interface LiveProfitLossPanelProps {
  lineItems: any[];
  products: any[];
  globalDiscountAmount?: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

const fmtINR = (val: number) => {
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: abs % 1 !== 0 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `₹${formatted}`;
};

/**
 * Internal-only Live Profit / Loss Prediction panel for Quotations.
 * Never included in persisted payloads or printed outputs (`print:hidden`).
 */
export default function LiveProfitLossPanel({
  lineItems,
  products,
  globalDiscountAmount = 0,
}: LiveProfitLossPanelProps) {
  const [isVisible, setIsVisible] = useState(true);
  const [bomCache, setBomCache] = useState<Record<string, { hasBom: boolean; unitCost: number }>>({});
  const fetchedIdsRef = useRef<Set<string>>(new Set());

  // Restore saved hide/show state if previously toggled
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('erp_quotation_pnl_visible');
      if (saved === '0') setIsVisible(false);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleVisible = () => {
    setIsVisible((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('erp_quotation_pnl_visible', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Keyboard shortcut F9 to Hide/Show quickly when customer is nearby
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault();
        toggleVisible();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Lazy-fetch BOM unit costs for any products in lineItems not yet checked
  useEffect(() => {
    const productIds = Array.from(
      new Set(lineItems.map((it) => it.productId).filter(Boolean) as string[])
    );
    const pending = productIds.filter((pid) => !fetchedIdsRef.current.has(pid));
    if (pending.length === 0) return;

    pending.forEach((pid) => fetchedIdsRef.current.add(pid));

    Promise.all(
      pending.map(async (pid) => {
        try {
          const res = await bomApi.getByProduct(pid);
          const hasBom = Boolean(res.data?.bom);
          const unitCost = Number(res.data?.totalCostPerUnit || 0);
          return { pid, hasBom, unitCost };
        } catch {
          return { pid, hasBom: false, unitCost: 0 };
        }
      })
    ).then((results) => {
      setBomCache((prev) => {
        const next = { ...prev };
        for (const r of results) {
          next[r.pid] = { hasBom: r.hasBom, unitCost: r.unitCost };
        }
        return next;
      });
    });
  }, [lineItems]);

  const rows = useMemo(() => {
    return lineItems.map((item) => {
      const prod = products.find((p) => p._id === item.productId);
      const qty = Number(item.quantity || 0);

      // Determine base cost per primary unit:
      // 1) Selected batch purchaseRate if present
      // 2) BOM totalCostPerUnit if BOM exists
      // 3) Product default purchasePrice
      let basePrimaryCost = Number(prod?.purchasePrice || 0);
      let isBomCost = false;

      const bomInfo = item.productId ? bomCache[item.productId] : undefined;
      if (bomInfo?.hasBom && bomInfo.unitCost > 0) {
        basePrimaryCost = bomInfo.unitCost;
        isBomCost = true;
      }

      if (item.batchNo && prod) {
        const avail = prod.availableBatches || prod.batches || [];
        const batchMatch = avail.find((b: any) => String(b.batchNo) === String(item.batchNo));
        if (batchMatch && Number(batchMatch.purchaseRate || 0) > 0) {
          basePrimaryCost = Number(batchMatch.purchaseRate);
          isBomCost = false;
        }
      }

      // Adjust cost if quoting in secondary unit (1 primary = conversionRate * secondary)
      const secUnit = item.secondaryUnit || prod?.secondaryUnit;
      const convRate = Number(item.conversionRate || prod?.conversionRate || 0);
      const unitCost =
        secUnit && item.unit === secUnit && convRate > 0
          ? basePrimaryCost / convRate
          : basePrimaryCost;

      const totalCost = round2(unitCost * qty);
      const gross = qty * Number(item.rate || 0);
      const discAmt =
        item.discountType === 'amount'
          ? Number(item.discountAmount || 0)
          : (gross * Number(item.discount || 0)) / 100;
      const saleAmount = round2(
        item.taxableAmount !== undefined && item.taxableAmount !== null
          ? Number(item.taxableAmount)
          : gross - discAmt
      );
      const profitLoss = round2(saleAmount - totalCost);
      const marginPct =
        saleAmount > 0 ? (profitLoss / saleAmount) * 100 : totalCost > 0 ? -100 : 0;

      return {
        name: item.productName || 'Item',
        qty,
        unit: item.unit || 'Nos',
        unitCost,
        totalCost,
        saleAmount,
        profitLoss,
        marginPct,
        isBomCost,
      };
    });
  }, [lineItems, products, bomCache]);

  const totals = useMemo(() => {
    const totalCost = round2(rows.reduce((s, r) => s + r.totalCost, 0));
    const itemSaleSum = round2(rows.reduce((s, r) => s + r.saleAmount, 0));
    const netSale = round2(Math.max(0, itemSaleSum - Number(globalDiscountAmount || 0)));
    const netProfit = round2(netSale - totalCost);
    const netMarginPct =
      netSale > 0 ? (netProfit / netSale) * 100 : totalCost > 0 ? -100 : 0;
    return { totalCost, netSale, netProfit, netMarginPct };
  }, [rows, globalDiscountAmount]);

  return (
    <div className="print:hidden mt-2 rounded-lg border-2 border-dashed border-amber-400/90 bg-[#fefce8] px-3 py-2 shadow-sm">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-900">
            LIVE PROFIT / LOSS PREDICTION (INTERNAL ONLY)
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
            <Lock className="w-2.5 h-2.5" />
            HIDDEN ON PRINT / PDF
          </span>
        </div>

        <button
          type="button"
          onClick={toggleVisible}
          className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-amber-100 transition"
          title="Toggle visibility (F9)"
        >
          {isVisible ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
          {isVisible ? 'Hide/Show (F9)' : 'Show (F9)'}
        </button>
      </div>

      {isVisible && (
        <div className="mt-2">
          {rows.length === 0 ? (
            <div className="rounded border border-amber-200/80 bg-white/70 px-3 py-2 text-center text-[11px] italic text-slate-500">
              Add items to view live cost, profit/loss, and margin %.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded border border-amber-200/80 bg-white/80">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-amber-200 bg-amber-100/70 text-[10px] font-bold text-slate-800">
                      <th className="px-2 py-1">Item Name</th>
                      <th className="px-2 py-1 text-center">Qty</th>
                      <th className="px-2 py-1 text-right">Purchase/BOM Cost</th>
                      <th className="px-2 py-1 text-right">Sale Amount</th>
                      <th className="px-2 py-1 text-right">Profit / Loss</th>
                      <th className="px-2 py-1 text-right">Margin %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100">
                    {rows.map((r, i) => {
                      const isProfit = r.profitLoss >= 0;
                      const isLoss = r.profitLoss < 0;
                      return (
                        <tr key={i} className="hover:bg-amber-50/40">
                          <td className="px-2 py-1 font-medium text-slate-900 max-w-[180px] truncate" title={r.name}>
                            {r.name}
                            {r.isBomCost && (
                              <span className="ml-1 text-[9px] font-bold text-indigo-700">(BOM)</span>
                            )}
                          </td>
                          <td className="px-2 py-1 text-center text-slate-700 whitespace-nowrap">
                            {parseFloat(r.qty.toFixed(3))} {r.unit}
                          </td>
                          <td className="px-2 py-1 text-right text-slate-800 whitespace-nowrap">
                            {fmtINR(r.totalCost)}{' '}
                            <span className="text-[10px] text-slate-500">
                              ({fmtINR(round2(r.unitCost))}/{r.unit})
                            </span>
                          </td>
                          <td className="px-2 py-1 text-right font-semibold text-slate-900 whitespace-nowrap">
                            {fmtINR(r.saleAmount)}
                          </td>
                          <td
                            className={`px-2 py-1 text-right font-bold whitespace-nowrap ${
                              isLoss ? 'text-red-600' : 'text-emerald-700'
                            }`}
                          >
                            {isLoss
                              ? `-${fmtINR(r.profitLoss)} (LOSS)`
                              : `+${fmtINR(r.profitLoss)}`}
                          </td>
                          <td
                            className={`px-2 py-1 text-right font-bold whitespace-nowrap ${
                              isLoss ? 'text-red-600' : 'text-emerald-700'
                            }`}
                          >
                            {r.marginPct.toFixed(1)}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Net Totals Summary Strip */}
              <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-[11px] font-bold text-slate-800">
                <span>
                  Total Cost: <span className="text-slate-900">{fmtINR(totals.totalCost)}</span>
                </span>
                <span className="text-amber-400">|</span>
                <span>
                  Total Sale: <span className="text-slate-900">{fmtINR(totals.netSale)}</span>
                  {globalDiscountAmount > 0 && (
                    <span className="ml-1 text-[9px] font-normal text-slate-500">
                      (after disc.)
                    </span>
                  )}
                </span>
                <span className="text-amber-400">|</span>
                <span>
                  Net Estimated Profit:{' '}
                  <span className={totals.netProfit < 0 ? 'text-red-600' : 'text-emerald-700'}>
                    {totals.netProfit < 0
                      ? `-${fmtINR(totals.netProfit)} (LOSS)`
                      : `+${fmtINR(totals.netProfit)}`}{' '}
                    ({totals.netMarginPct.toFixed(1)}%)
                  </span>
                </span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
