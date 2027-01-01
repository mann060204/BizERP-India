'use client';

import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Download, Loader2, Printer, ShieldAlert } from 'lucide-react';
import toast from 'react-hot-toast';
import PdfWatermark from '../../../../components/shared/PdfWatermark';
import { getPrintBillRootStyle } from '../../../../lib/printThemes';
import {
  EstimationSectionFilter,
  generateEstimationPdfDocument,
} from '../../../../lib/estimationPdf';

export default function CustomerEstimationViewPage() {
  const { id } = useParams();
  const searchParams = useSearchParams();
  const shareToken = searchParams.get('token') || '';
  const copyParam = searchParams.get('copy') || 'Original Copy';
  const sectionParam = (searchParams.get('section') || 'all') as EstimationSectionFilter;

  const [estimation, setEstimation] = useState<any>(null);
  const [business, setBusiness] = useState<any>(null);
  const [resolvedCopyType, setResolvedCopyType] = useState<string>('Original Copy');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const validSections: EstimationSectionFilter[] = [
    'all',
    'curtain',
    'roman',
    'blinds',
    'mattress',
    'mosquito',
  ];
  const sectionFilter: EstimationSectionFilter = validSections.includes(sectionParam)
    ? sectionParam
    : 'all';

  useEffect(() => {
    const fetchCustomerEstimation = async () => {
      if (!id || !shareToken.trim()) {
        setErrorMsg('Invalid or unauthorized estimate link. Please request a valid link from the seller.');
        setLoading(false);
        return;
      }

      try {
        const isDev = process.env.NODE_ENV !== 'production';
        const baseUrl = isDev
          ? `/backend-api/public/estimation/${id}`
          : `https://bizerp-api.vercel.app/api/v1/public/estimation/${id}`;
        const fetchUrl = `${baseUrl}?token=${encodeURIComponent(shareToken.trim())}&copy=${encodeURIComponent(
          copyParam
        )}`;

        const res = await fetch(fetchUrl);
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            throw new Error('Unauthorized or expired estimate link.');
          }
          if (res.status === 404) {
            throw new Error('Estimate not found.');
          }
          throw new Error(`Unable to load estimate (${res.status}).`);
        }

        const data = await res.json();
        setEstimation(data.estimation);
        setBusiness(data.business);
        setResolvedCopyType(data.copyType || 'Original Copy');
      } catch (e: any) {
        setErrorMsg(e?.message || 'Unable to verify estimate link.');
      } finally {
        setLoading(false);
      }
    };

    fetchCustomerEstimation();
  }, [id, shareToken, copyParam]);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-screen bg-slate-50">
        <Loader2 className="w-10 h-10 animate-spin text-slate-500" />
      </div>
    );
  }

  if (errorMsg || !estimation || !business) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl shadow-lg p-8 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-full bg-rose-50 text-rose-600 flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Access Restricted</h1>
          <p className="text-sm text-slate-600">
            {errorMsg || 'This estimate link is invalid or unauthorized.'}
          </p>
        </div>
      </div>
    );
  }

  const fmtINR = (v: number) =>
    `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const curtainItems: any[] = estimation.curtainItems || [];
  const romanItems: any[] = estimation.romanItems || [];
  const blindsItems: any[] = estimation.blindsItems || [];
  const mattressItems: any[] = estimation.mattressItems || [];
  const mosquitoItems: any[] = estimation.mosquitoItems || [];

  const showCurtain = (sectionFilter === 'all' || sectionFilter === 'curtain') && curtainItems.length > 0;
  const showRoman = (sectionFilter === 'all' || sectionFilter === 'roman') && romanItems.length > 0;
  const showBlinds = (sectionFilter === 'all' || sectionFilter === 'blinds') && blindsItems.length > 0;
  const showMattress = (sectionFilter === 'all' || sectionFilter === 'mattress') && mattressItems.length > 0;
  const showMosquito = (sectionFilter === 'all' || sectionFilter === 'mosquito') && mosquitoItems.length > 0;

  const effectiveGrandTotal =
    sectionFilter === 'all'
      ? Number(estimation.grandTotal || 0)
      : sectionFilter === 'curtain'
      ? Number(estimation.curtainTotal || 0)
      : sectionFilter === 'roman'
      ? Number(estimation.romanTotal || 0)
      : sectionFilter === 'blinds'
      ? Number(estimation.blindsTotal || 0)
      : sectionFilter === 'mattress'
      ? Number(estimation.mattressTotal || 0)
      : Number(estimation.mosquitoTotal || 0);

  const bizName = business.businessName || business.name || 'JAMCO HOME DECOR';
  const bizAddress = [
    business.address?.street,
    business.address?.city,
    business.address?.state,
    business.address?.pinCode,
  ]
    .filter(Boolean)
    .join(', ');

  const estDateObj = estimation.estimateDate ? new Date(estimation.estimateDate) : new Date();
  const validUntilObj = estimation.validUntil
    ? new Date(estimation.validUntil)
    : new Date(estDateObj.getTime() + 15 * 24 * 60 * 60 * 1000);

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      const pdf = await generateEstimationPdfDocument({
        businessName: bizName,
        businessPhone: business.mobile || business.phone,
        businessAddress: bizAddress,
        businessGstin: business.gstin,
        businessPan: business.pan,
        businessLogo: business.logo,
        estimateNumber: estimation.estimateNumber || 'DRAFT',
        estimateDate: estDateObj.toISOString().split('T')[0],
        validUntil: validUntilObj.toISOString().split('T')[0],
        status: estimation.status || 'Saved',
        customerName: estimation.customerSnapshot?.name || 'Walk-in Customer',
        customerPhone: estimation.customerSnapshot?.mobile,
        customerAddress: estimation.customerSnapshot?.address,
        customerGstin: estimation.customerSnapshot?.gstin,
        curtainRows: curtainItems,
        curtainSettings: estimation.curtainSettings,
        curtainSummary: estimation.curtainSummary,
        romanRows: romanItems,
        romanSettings: estimation.romanSettings,
        romanSummary: estimation.romanSummary,
        blindsRows: blindsItems,
        blindsSettings: estimation.blindsSettings,
        blindsSummary: estimation.blindsSummary,
        mattressRows: mattressItems,
        mattressSettings: estimation.mattressSettings,
        mattressSummary: estimation.mattressSummary,
        mosquitoRows: mosquitoItems,
        mosquitoSettings: estimation.mosquitoSettings,
        mosquitoSummary: estimation.mosquitoSummary,
        curtainTotal: Number(estimation.curtainTotal || 0),
        romanTotal: Number(estimation.romanTotal || 0),
        blindsTotal: Number(estimation.blindsTotal || 0),
        mattressTotal: Number(estimation.mattressTotal || 0),
        mosquitoTotal: Number(estimation.mosquitoTotal || 0),
        grandTotal: Number(estimation.grandTotal || 0),
        sectionFilter,
        notes: estimation.notes,
        copyType: resolvedCopyType,
      });
      pdf.download();
      toast.success(`Downloaded ${pdf.filename}`);
    } catch {
      toast.error('Failed to download Estimate PDF');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @media print {
              @page { size: A4; margin: 8mm; }
              body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            }
          `,
        }}
      />

      <div className="print:hidden fixed top-0 left-0 right-0 bg-slate-900 text-white px-4 py-3 flex flex-wrap justify-between items-center gap-2 z-50 shadow-md">
        <span className="text-sm font-semibold truncate">
          {bizName} — Estimate {estimation.estimateNumber}
        </span>

        <div className="flex gap-2 items-center">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-sm font-bold shadow transition disabled:opacity-60"
          >
            {downloadingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-bold shadow transition"
          >
            <Printer className="w-4 h-4" />
            Print
          </button>
        </div>
      </div>

      <div className="bg-[#525659] min-h-screen text-black print:bg-white p-4 sm:p-6 pt-20 print:p-0 font-sans flex justify-center text-[11px] overflow-x-auto">
        <div
          style={getPrintBillRootStyle(business.printColorTheme || 'classic-navy')}
          className="print-bill-root w-[210mm] min-h-[297mm] bg-white shadow-2xl print:shadow-none p-6 print:p-0 box-border relative flex flex-col"
        >
          <PdfWatermark logo={business.logo} multiPage />
          <div className="border-2 border-gray-800 flex-1 flex flex-col relative z-10">
            {/* Header */}
            <div className="flex justify-between items-start border-b-2 border-gray-800 p-2.5">
              <div className="flex items-center gap-3.5">
                {business.logo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={business.logo}
                    crossOrigin="anonymous"
                    className="w-16 h-16 object-contain"
                    alt="Business Logo"
                  />
                )}
                <div>
                  <h1 className="text-2xl font-black text-blue-900 uppercase tracking-tight">{bizName}</h1>
                  {bizAddress && <p className="text-[10px] text-gray-700 uppercase">{bizAddress}</p>}
                  {(business.mobile || business.phone) && (
                    <p className="text-[10px] text-gray-700 font-semibold mt-0.5">
                      Ph: {business.mobile || business.phone}
                    </p>
                  )}
                </div>
              </div>
              <div className="text-right flex flex-col items-end">
                <h2 className="pb-title text-xl font-black uppercase tracking-widest text-gray-800 border-b-2 border-gray-800 pb-0.5 mb-1">
                  ESTIMATE SHEET
                </h2>
                <p className="text-[10px] font-semibold text-gray-800 mb-0.5">{resolvedCopyType}</p>
                {business.gstin && <p className="text-[10px] font-bold text-gray-700">GSTIN: {business.gstin}</p>}
                {business.pan && <p className="text-[10px] font-bold text-gray-700">PAN: {business.pan}</p>}
                <p className="text-[10px] font-bold text-gray-800 mt-0.5">Est #: {estimation.estimateNumber}</p>
              </div>
            </div>

            {/* Meta Grid */}
            <div className="grid grid-cols-2 border-b-2 border-gray-800 text-[10px]">
              <div className="border-r-2 border-gray-800 p-2">
                <div className="font-bold text-blue-900 mb-1 border-b border-gray-300 pb-0.5 uppercase">
                  Customer Detail
                </div>
                <div className="grid grid-cols-[62px_1fr] gap-x-1 font-semibold text-gray-800">
                  <span>Name</span>
                  <span>: {(estimation.customerSnapshot?.name || 'Walk-in Customer').toUpperCase()}</span>
                  <span>Address</span>
                  <span>: {(estimation.customerSnapshot?.address || 'N/A').toUpperCase()}</span>
                  <span>Contact</span>
                  <span>: {estimation.customerSnapshot?.mobile || 'N/A'}</span>
                </div>
              </div>
              <div className="p-2">
                <div className="font-bold text-blue-900 mb-1 border-b border-gray-300 pb-0.5 uppercase">
                  Estimate Details
                </div>
                <div className="grid grid-cols-[80px_1fr] gap-x-1 font-semibold text-gray-800">
                  <span>Estimate No.</span>
                  <span>: {estimation.estimateNumber}</span>
                  <span>Date</span>
                  <span>: {estDateObj.toLocaleDateString('en-GB')}</span>
                  <span>Valid Till</span>
                  <span>: {validUntilObj.toLocaleDateString('en-GB')}</span>
                </div>
              </div>
            </div>

            {/* Sections */}
            <div className="flex-1 divide-y-2 divide-gray-800">
              {showCurtain && (
                <div className="p-2">
                  <div className="flex justify-between items-center mb-1.5 bg-action-50 px-2 py-1 border border-gray-300">
                    <span className="font-bold text-blue-900 uppercase">Curtain Estimate</span>
                    <span className="font-bold text-blue-900">{fmtINR(estimation.curtainTotal)}</span>
                  </div>
                  <table className="w-full border-collapse border border-gray-800 text-[9.5px]">
                    <thead>
                      <tr className="bg-action-50 text-blue-900 border-b border-gray-800">
                        <th className="border-r border-gray-800 p-1 text-left">Room / Area</th>
                        <th className="border-r border-gray-800 p-1">Size</th>
                        <th className="border-r border-gray-800 p-1">Panna</th>
                        <th className="border-r border-gray-800 p-1">Total Mtr</th>
                        <th className="border-r border-gray-800 p-1 text-right">Rate</th>
                        <th className="p-1 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {curtainItems.map((r: any, idx: number) => (
                        <tr key={idx} className="border-b border-gray-200">
                          <td className="border-r border-gray-800 p-1 font-semibold">
                            {r.areaName || `Room ${idx + 1}`}
                            {r.clothInfo ? ` (${r.clothInfo})` : ''}
                          </td>
                          <td className="border-r border-gray-800 p-1 text-center">
                            {r.height}
                            {r.heightUnit} × {r.width}
                            {r.widthUnit}
                          </td>
                          <td className="border-r border-gray-800 p-1 text-center">{r.numberOfPana}</td>
                          <td className="border-r border-gray-800 p-1 text-center">
                            {Number(r.totalMeters || 0).toFixed(2)}
                          </td>
                          <td className="border-r border-gray-800 p-1 text-right">{fmtINR(r.ratePerMeter)}</td>
                          <td className="p-1 text-right font-bold">{fmtINR(r.totalAmount || r.fabricAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {showRoman && (
                <div className="p-2">
                  <div className="flex justify-between items-center mb-1.5 bg-action-50 px-2 py-1 border border-gray-300">
                    <span className="font-bold text-blue-900 uppercase">Roman Blinds Estimate</span>
                    <span className="font-bold text-blue-900">{fmtINR(estimation.romanTotal)}</span>
                  </div>
                  <table className="w-full border-collapse border border-gray-800 text-[9.5px]">
                    <thead>
                      <tr className="bg-action-50 text-blue-900 border-b border-gray-800">
                        <th className="border-r border-gray-800 p-1 text-left">Area</th>
                        <th className="border-r border-gray-800 p-1">Size</th>
                        <th className="border-r border-gray-800 p-1">Panna / Mtr</th>
                        <th className="p-1 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {romanItems.map((r: any, idx: number) => (
                        <tr key={idx} className="border-b border-gray-200">
                          <td className="border-r border-gray-800 p-1 font-semibold">
                            {r.areaName || `Window ${idx + 1}`}
                            {r.clothInfo ? ` (${r.clothInfo})` : ''}
                          </td>
                          <td className="border-r border-gray-800 p-1 text-center">
                            {r.height}
                            {r.heightUnit} × {r.width}
                            {r.widthUnit}
                          </td>
                          <td className="border-r border-gray-800 p-1 text-center">
                            {r.pannaCount || 0} P / {Number(r.totalMeters || 0).toFixed(2)}m
                          </td>
                          <td className="p-1 text-right font-bold">{fmtINR(r.totalAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {showBlinds && (
                <div className="p-2">
                  <div className="flex justify-between items-center mb-1.5 bg-action-50 px-2 py-1 border border-gray-300">
                    <span className="font-bold text-blue-900 uppercase">Blinds Estimate</span>
                    <span className="font-bold text-blue-900">{fmtINR(estimation.blindsTotal)}</span>
                  </div>
                  <table className="w-full border-collapse border border-gray-800 text-[9.5px]">
                    <thead>
                      <tr className="bg-action-50 text-blue-900 border-b border-gray-800">
                        <th className="border-r border-gray-800 p-1 text-left">Window</th>
                        <th className="border-r border-gray-800 p-1">Size</th>
                        <th className="border-r border-gray-800 p-1">Sq.Ft</th>
                        <th className="p-1 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {blindsItems.map((r: any, idx: number) => (
                        <tr key={idx} className="border-b border-gray-200">
                          <td className="border-r border-gray-800 p-1 font-semibold">
                            {r.areaName || `Window ${idx + 1}`}
                            {r.clothInfo ? ` (${r.clothInfo})` : ''}
                          </td>
                          <td className="border-r border-gray-800 p-1 text-center">
                            {r.height}
                            {r.heightUnit} × {r.width}
                            {r.widthUnit}
                          </td>
                          <td className="border-r border-gray-800 p-1 text-center">
                            {Number(r.billableSqFt || 0).toFixed(2)}
                          </td>
                          <td className="p-1 text-right font-bold">{fmtINR(r.totalAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {showMattress && (
                <div className="p-2">
                  <div className="flex justify-between items-center mb-1.5 bg-action-50 px-2 py-1 border border-gray-300">
                    <span className="font-bold text-blue-900 uppercase">Mattress Estimate</span>
                    <span className="font-bold text-blue-900">{fmtINR(estimation.mattressTotal)}</span>
                  </div>
                  <table className="w-full border-collapse border border-gray-800 text-[9.5px]">
                    <thead>
                      <tr className="bg-action-50 text-blue-900 border-b border-gray-800">
                        <th className="border-r border-gray-800 p-1 text-left">Bed / Model</th>
                        <th className="border-r border-gray-800 p-1">Size</th>
                        <th className="border-r border-gray-800 p-1">Sq.Ft</th>
                        <th className="p-1 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mattressItems.map((r: any, idx: number) => (
                        <tr key={idx} className="border-b border-gray-200">
                          <td className="border-r border-gray-800 p-1 font-semibold">
                            {r.bedSize || 'Mattress'}
                            {r.modelName ? ` (${r.modelName})` : ''}
                          </td>
                          <td className="border-r border-gray-800 p-1 text-center">
                            {r.height}
                            {r.heightUnit} × {r.width}
                            {r.widthUnit} (Dip {r.dip}
                            {r.dipUnit})
                          </td>
                          <td className="border-r border-gray-800 p-1 text-center">
                            {Number(r.billableSqFt ?? r.totalSqFt ?? 0).toFixed(2)}
                          </td>
                          <td className="p-1 text-right font-bold">{fmtINR(r.totalAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {showMosquito && (
                <div className="p-2">
                  <div className="flex justify-between items-center mb-1.5 bg-action-50 px-2 py-1 border border-gray-300">
                    <span className="font-bold text-blue-900 uppercase">Mosquito Net Estimate</span>
                    <span className="font-bold text-blue-900">{fmtINR(estimation.mosquitoTotal)}</span>
                  </div>
                  <table className="w-full border-collapse border border-gray-800 text-[9.5px]">
                    <thead>
                      <tr className="bg-action-50 text-blue-900 border-b border-gray-800">
                        <th className="border-r border-gray-800 p-1 text-left">Window</th>
                        <th className="border-r border-gray-800 p-1">Size</th>
                        <th className="border-r border-gray-800 p-1">Sq.Ft</th>
                        <th className="p-1 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mosquitoItems.map((r: any, idx: number) => (
                        <tr key={idx} className="border-b border-gray-200">
                          <td className="border-r border-gray-800 p-1 font-semibold">
                            {r.windowName || `Window ${idx + 1}`}
                            {r.brandColour ? ` (${r.brandColour})` : ''}
                          </td>
                          <td className="border-r border-gray-800 p-1 text-center">
                            {r.height}
                            {r.heightUnit} × {r.width}
                            {r.widthUnit}
                          </td>
                          <td className="border-r border-gray-800 p-1 text-center">
                            {Number(r.billableSqFt || 0).toFixed(2)}
                          </td>
                          <td className="p-1 text-right font-bold">{fmtINR(r.totalAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Footer Totals */}
            <div className="grid grid-cols-[1fr_240px] border-t-2 border-gray-800 bg-white">
              <div className="border-r-2 border-gray-800 p-2 text-[9px] text-gray-700">
                <p className="font-bold text-blue-900 uppercase mb-1">Notes / Remarks:</p>
                <p className="whitespace-pre-wrap">
                  {estimation.notes?.trim() ||
                    '1. This is a measurement & price estimation sheet, not a GST tax invoice.\n2. Final site measurements will be confirmed before fabric cutting.'}
                </p>
              </div>
              <div className="flex flex-col font-bold text-gray-800 text-[10px]">
                {showCurtain && (
                  <div className="flex justify-between border-b border-gray-300 px-2.5 py-1">
                    <span>Curtains</span>
                    <span>{fmtINR(estimation.curtainTotal)}</span>
                  </div>
                )}
                {showRoman && (
                  <div className="flex justify-between border-b border-gray-300 px-2.5 py-1">
                    <span>Roman Blinds</span>
                    <span>{fmtINR(estimation.romanTotal)}</span>
                  </div>
                )}
                {showBlinds && (
                  <div className="flex justify-between border-b border-gray-300 px-2.5 py-1">
                    <span>Blinds</span>
                    <span>{fmtINR(estimation.blindsTotal)}</span>
                  </div>
                )}
                {showMattress && (
                  <div className="flex justify-between border-b border-gray-300 px-2.5 py-1">
                    <span>Mattress</span>
                    <span>{fmtINR(estimation.mattressTotal)}</span>
                  </div>
                )}
                {showMosquito && (
                  <div className="flex justify-between border-b border-gray-300 px-2.5 py-1">
                    <span>Mosquito Net</span>
                    <span>{fmtINR(estimation.mosquitoTotal)}</span>
                  </div>
                )}
                <div className="mt-auto flex justify-between border-t-2 border-gray-800 px-2.5 py-2 bg-action-100 text-blue-900 text-xs font-black">
                  <span>GRAND TOTAL</span>
                  <span>{fmtINR(effectiveGrandTotal)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
