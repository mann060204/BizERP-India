'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';

export default function PrintableEstimationPage() {
  const { id } = useParams();
  const [estimation, setEstimation] = useState<any>(null);
  const [business, setBusiness] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const isDev = process.env.NODE_ENV !== 'production';
        const fetchUrl = isDev
          ? `/backend-api/public/estimation/${id}`
          : `https://bizerp-api.vercel.app/api/v1/public/estimation/${id}`;

        const res = await fetch(fetchUrl);
        if (!res.ok) throw new Error(`HTTP Error: ${res.status}`);
        const data = await res.json();
        setEstimation(data.estimation);
        setBusiness(data.business);
        setTimeout(() => window.print(), 700);
      } catch {
        toast.error('Failed to load estimate for printing');
      } finally {
        setLoading(false);
      }
    };
    if (id) fetchData();
  }, [id]);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-screen bg-white">
        <Loader2 className="w-10 h-10 animate-spin text-slate-400" />
      </div>
    );
  }
  if (!estimation) {
    return (
      <div className="p-10 text-center text-red-600 font-bold bg-white min-h-screen">
        Estimate not found
      </div>
    );
  }

  const fmtINR = (v: number) =>
    `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const curtainItems: any[] = estimation.curtainItems || [];
  const blindsItems: any[] = estimation.blindsItems || [];
  const mattressItems: any[] = estimation.mattressItems || [];

  return (
    <>
      <style dangerouslySetInnerHTML={{
        __html: `
          @media print {
            @page { size: A4; margin: 8mm; }
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          }
        `,
      }} />
      <div className="print:hidden fixed top-0 left-0 right-0 bg-slate-900 text-white px-5 py-3 flex justify-between items-center z-50 shadow-md">
        <span className="text-sm font-semibold">Estimate Book • {estimation.estimateNumber}</span>
        <button
          onClick={() => window.print()}
          className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-bold shadow transition"
        >
          Print / Save PDF
        </button>
      </div>

      <div className="bg-slate-200 min-h-screen text-slate-900 print:bg-white p-6 pt-16 print:p-0 flex justify-center text-[11px]">
        <div className="w-[210mm] min-h-[297mm] bg-white shadow-xl print:shadow-none p-7 print:p-4 space-y-5 border border-slate-300 print:border-none">
          {/* Header */}
          <div className="border-b-2 border-slate-800 pb-4 flex justify-between items-start gap-4">
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                {business?.businessName || 'JAMCO HOME DECOR'}
              </h1>
              {business?.address && (
                <p className="text-xs text-slate-600 mt-0.5">
                  {[business.address.street, business.address.city, business.address.state].filter(Boolean).join(', ')}
                </p>
              )}
              {business?.mobile && <p className="text-xs text-slate-600">Ph: {business.mobile}</p>}
            </div>
            <div className="text-right">
              <span className="inline-block px-2.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wider">
                Measurement Estimate
              </span>
              <p className="font-mono font-bold text-sm mt-1">{estimation.estimateNumber}</p>
              <p className="text-xs text-slate-600">
                Date: {estimation.estimateDate ? new Date(estimation.estimateDate).toLocaleDateString('en-IN') : '-'}
              </p>
            </div>
          </div>

          {/* Customer Box */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap justify-between gap-4">
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400">Customer Name</span>
              <p className="text-sm font-bold text-slate-900">{estimation.customerSnapshot?.name || 'Walk-in Customer'}</p>
              {estimation.customerSnapshot?.address && (
                <p className="text-xs text-slate-600">{estimation.customerSnapshot.address}</p>
              )}
            </div>
            <div className="text-right">
              <span className="text-[10px] font-bold uppercase text-slate-400">Contact Phone</span>
              <p className="text-sm font-semibold text-slate-900">{estimation.customerSnapshot?.mobile || '-'}</p>
            </div>
          </div>

          {/* Curtain Table */}
          {curtainItems.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                  1. Curtain Estimate
                </h2>
                <span className="text-[10px] text-slate-500">
                  Backend Margin: +{estimation.curtainSettings?.applyMarginInBackend === false ? 0 : (estimation.curtainSettings?.defaultHeightMargin ?? 18)}&quot; &bull; 0.25m Round Up
                </span>
              </div>
              <table className="w-full border border-slate-300 text-[10px] border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold">
                    <th className="border border-slate-300 px-2 py-1.5 text-center w-9">Sr</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Area / Room</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Cloth / File &amp; Sr No.</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-center">Height</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-center">Width</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-center">Panna</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Total Mtrs</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Rate/Mtr</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Fabric Amt</th>
                  </tr>
                </thead>
                <tbody>
                  {curtainItems.map((r, i) => (
                    <tr key={i}>
                      <td className="border border-slate-300 px-2 py-1 text-center">{i + 1}</td>
                      <td className="border border-slate-300 px-2 py-1 font-semibold">{r.areaName || '-'}</td>
                      <td className="border border-slate-300 px-2 py-1 text-slate-600">{r.clothInfo || '-'}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center">{r.height} {r.heightUnit}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center">{r.width} {r.widthUnit}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center font-bold">{r.numberOfPana ?? r.panna ?? 0}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-bold">{Number(r.totalMeters || 0).toFixed(2)} Mtr</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">₹{Number(r.ratePerMeter || 0)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-bold">{fmtINR(r.fabricAmount)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-bold">
                    <td colSpan={5} className="border border-slate-300 px-2 py-1.5 text-right">All Totals</td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center">
                      {estimation.curtainSummary?.totalPanna ?? curtainItems.reduce((s, r) => s + Number(r.numberOfPana ?? r.panna ?? 0), 0)} Panna
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right">
                      {Number(estimation.curtainSummary?.totalMeters ?? curtainItems.reduce((s, r) => s + Number(r.totalMeters || 0), 0)).toFixed(2)} Mtrs
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5" />
                    <td className="border border-slate-300 px-2 py-1.5 text-right">
                      {fmtINR(estimation.curtainSummary?.fabricCost ?? curtainItems.reduce((s, r) => s + Number(r.fabricAmount || 0), 0))}
                    </td>
                  </tr>
                </tfoot>
              </table>

              {/* Curtain Section Billing Breakdown */}
              {estimation.curtainSummary && (
                <table className="w-full border border-slate-300 text-[10px] border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-bold">
                      <th className="border border-slate-300 px-2 py-1 text-left">Curtain Billing Item</th>
                      <th className="border border-slate-300 px-2 py-1 text-left">Calculation</th>
                      <th className="border border-slate-300 px-2 py-1 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-slate-300 px-2 py-1 font-semibold">1. Total Fabric Cost (Room-Wise Sum)</td>
                      <td className="border border-slate-300 px-2 py-1 text-slate-600">
                        Total {Number(estimation.curtainSummary.totalMeters || 0).toFixed(2)} Mtrs across all rooms
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{fmtINR(estimation.curtainSummary.fabricCost)}</td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 px-2 py-1 font-semibold">2. Stitching Cost (Panna-Wise)</td>
                      <td className="border border-slate-300 px-2 py-1 text-slate-600">
                        {estimation.curtainSummary.totalPanna || 0} Panna &times; ₹{estimation.curtainSettings?.defaultStitchingPerPart ?? 0}/Panna
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{fmtINR(estimation.curtainSummary.stitchingCost)}</td>
                    </tr>
                    {(Number(estimation.curtainSummary.trackCost || 0) > 0 || Number(estimation.curtainSummary.trackFeet || 0) > 0) && (
                      <tr>
                        <td className="border border-slate-300 px-2 py-1 font-semibold">3. Track / Channel</td>
                        <td className="border border-slate-300 px-2 py-1 text-slate-600">
                          {estimation.curtainSummary.trackFeet} Ft &times; ₹{estimation.curtainSummary.trackRatePerFt}/Ft
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{fmtINR(estimation.curtainSummary.trackCost)}</td>
                      </tr>
                    )}
                    {Number(estimation.curtainSummary.installationCharge || 0) > 0 && (
                      <tr>
                        <td className="border border-slate-300 px-2 py-1 font-semibold">4. Installation Charge</td>
                        <td className="border border-slate-300 px-2 py-1 text-slate-600">Fitting &amp; hardware mounting</td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{fmtINR(estimation.curtainSummary.installationCharge)}</td>
                      </tr>
                    )}
                    {Number(estimation.curtainSummary.extraWorkCharge || 0) > 0 && (
                      <tr>
                        <td className="border border-slate-300 px-2 py-1 font-semibold">5. Extra Work</td>
                        <td className="border border-slate-300 px-2 py-1 text-slate-600">Tie-backs, pelmet, alterations</td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{fmtINR(estimation.curtainSummary.extraWorkCharge)}</td>
                      </tr>
                    )}
                    {Number(estimation.curtainSummary.transportCharge || 0) > 0 && (
                      <tr>
                        <td className="border border-slate-300 px-2 py-1 font-semibold">6. Transport Charge</td>
                        <td className="border border-slate-300 px-2 py-1 text-slate-600">Site delivery &amp; logistics</td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{fmtINR(estimation.curtainSummary.transportCharge)}</td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-orange-50 font-bold text-orange-800">
                      <td colSpan={2} className="border border-slate-300 px-2 py-1.5 text-right">Curtain Section Grand Total</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right">{fmtINR(estimation.curtainTotal)}</td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>
          )}

          {/* Blinds Table */}
          {blindsItems.length > 0 && (
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 mb-1.5">
                2. Blinds Estimate
              </h2>
              <table className="w-full border border-slate-300 text-[10px] border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold">
                    <th className="border border-slate-300 px-2 py-1.5 text-center">Sr</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Area / Window</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-center">Height × Width</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Actual Sq.Ft</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Min Sq.Ft</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Billable Sq.Ft</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Rate/Sq.Ft</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {blindsItems.map((r, i) => (
                    <tr key={i}>
                      <td className="border border-slate-300 px-2 py-1 text-center">{i + 1}</td>
                      <td className="border border-slate-300 px-2 py-1 font-semibold">{r.areaName || '-'}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center">{r.height} {r.heightUnit} × {r.width} {r.widthUnit}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{Number(r.actualSqFt || 0).toFixed(2)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">{r.minBillableSqFt}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{Number(r.billableSqFt || 0).toFixed(2)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">₹{Number(r.ratePerSqFt || 0)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-bold">{fmtINR(r.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-bold">
                    <td colSpan={7} className="border border-slate-300 px-2 py-1.5 text-right">Blinds Total</td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right">{fmtINR(estimation.blindsTotal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {/* Mattress Table */}
          {mattressItems.length > 0 && (
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 mb-1.5">
                3. Mattress Estimate
              </h2>
              <table className="w-full border border-slate-300 text-[10px] border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold">
                    <th className="border border-slate-300 px-2 py-1.5 text-center">Sr</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Bed Size</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-center">Height × Width</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-center">Dip (Depth)</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Total Sq.Ft</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Rate/Sq.Ft</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {mattressItems.map((r, i) => (
                    <tr key={i}>
                      <td className="border border-slate-300 px-2 py-1 text-center">{i + 1}</td>
                      <td className="border border-slate-300 px-2 py-1 font-semibold">{r.bedSize}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center">{r.height} {r.heightUnit} × {r.width} {r.widthUnit}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center">{r.dip} {r.dipUnit}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-semibold">{Number(r.totalSqFt || 0).toFixed(2)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">₹{Number(r.ratePerSqFt || 0)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-bold">{fmtINR(r.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-bold">
                    <td colSpan={6} className="border border-slate-300 px-2 py-1.5 text-right">Mattress Total</td>
                    <td className="border border-slate-300 px-2 py-1.5 text-right">{fmtINR(estimation.mattressTotal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {/* Grand Summary */}
          <div className="border-2 border-slate-800 rounded-lg p-4 bg-slate-50 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-slate-600 space-x-3">
              <span>Curtains: <strong>{fmtINR(estimation.curtainTotal)}</strong></span>
              <span>|</span>
              <span>Blinds: <strong>{fmtINR(estimation.blindsTotal)}</strong></span>
              <span>|</span>
              <span>Mattress: <strong>{fmtINR(estimation.mattressTotal)}</strong></span>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Grand Total</span>
              <p className="text-xl font-extrabold text-emerald-700">{fmtINR(estimation.grandTotal)}</p>
            </div>
          </div>

          {estimation.notes && (
            <p className="text-xs text-slate-600 border-t border-slate-200 pt-2">
              <strong>Notes:</strong> {estimation.notes}
            </p>
          )}
        </div>
      </div>
    </>
  );
}
