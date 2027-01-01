'use client';
import { Fragment, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2, Download, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import PdfWatermark from '../../../../components/shared/PdfWatermark';
import PrintColorSelect from '../../../../components/shared/PrintColorSelect';
import { getPrintBillRootStyle, PRINT_COLOR_STORAGE_KEY } from '../../../../lib/printThemes';
import {
  exportEstimationPDF,
  buildEstimationFileTitle,
  EstimationSectionFilter,
} from '../../../../lib/estimationPdf';
import { SHARE_COPY_TYPES } from '../../../../lib/invoicePdf';

function numberToWords(num: number): string {
  const a = [
    '', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ',
    'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ',
    'Seventeen ', 'Eighteen ', 'Nineteen ',
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  let n = Math.round(Number(num || 0));
  if (!Number.isFinite(n) || n <= 0) return 'Zero';

  const convert = (val: number): string => {
    let str = '';
    if (val >= 10000000) {
      str += `${convert(Math.floor(val / 10000000))} Crore `;
      val %= 10000000;
    }
    if (val >= 100000) {
      str += `${convert(Math.floor(val / 100000))} Lakh `;
      val %= 100000;
    }
    if (val >= 1000) {
      str += `${convert(Math.floor(val / 1000))} Thousand `;
      val %= 1000;
    }
    if (val >= 100) {
      str += `${a[Math.floor(val / 100)]}Hundred `;
      val %= 100;
    }
    if (val > 0) {
      if (val < 20) str += a[val];
      else {
        str += `${b[Math.floor(val / 10)]} `;
        if (val % 10 > 0) str += a[val % 10];
      }
    }
    return str.trim();
  };

  return convert(n);
}

export default function PrintableEstimationPage() {
  const { id } = useParams();
  const router = useRouter();
  const [estimation, setEstimation] = useState<any>(null);
  const [business, setBusiness] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [sectionFilter, setSectionFilter] = useState<EstimationSectionFilter>('all');
  const [copyType, setCopyType] = useState<string>('Original Copy');
  const [printColor, setPrintColor] = useState<string>('classic-navy');

  useEffect(() => {
    const validSections: EstimationSectionFilter[] = [
      'all',
      'curtain',
      'roman',
      'blinds',
      'mattress',
      'mosquito',
    ];
    let initialScope: EstimationSectionFilter = 'all';
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('section') as EstimationSectionFilter | null;
      if (param && validSections.includes(param)) {
        initialScope = param;
        setSectionFilter(param);
      }
    }

    const fetchData = async () => {
      const token = typeof window !== 'undefined' ? localStorage.getItem('erp_token') : null;
      if (!token) {
        setLoading(false);
        router.replace('/login');
        return;
      }
      try {
        const isDev = process.env.NODE_ENV !== 'production';
        const fetchUrl = isDev
          ? `/backend-api/public/estimation/${id}`
          : `https://bizerp-api.vercel.app/api/v1/public/estimation/${id}`;

        const res = await fetch(fetchUrl, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401 || res.status === 403) {
          localStorage.removeItem('erp_token');
          router.replace('/login');
          return;
        }
        if (!res.ok) throw new Error(`HTTP Error: ${res.status}`);
        const data = await res.json();
        setEstimation(data.estimation);
        setBusiness(data.business);
        setPrintColor(
          data.business?.printColorTheme ||
            (typeof window !== 'undefined' ? localStorage.getItem(PRINT_COLOR_STORAGE_KEY) : null) ||
            'classic-navy'
        );
        if (data.estimation && typeof document !== 'undefined') {
          document.title = buildEstimationFileTitle(
            data.estimation.customerSnapshot?.name || 'Walk-in Customer',
            data.estimation.estimateNumber || 'DRAFT',
            initialScope
          );
        }
        setTimeout(() => window.print(), 700);
      } catch {
        toast.error('Failed to load estimate for printing');
      } finally {
        setLoading(false);
      }
    };
    if (id) fetchData();
  }, [id, router]);

  useEffect(() => {
    if (!estimation || typeof document === 'undefined') return;
    document.title = buildEstimationFileTitle(
      estimation.customerSnapshot?.name || 'Walk-in Customer',
      estimation.estimateNumber || 'DRAFT',
      sectionFilter
    );
  }, [estimation, sectionFilter]);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-screen bg-white">
        <Loader2 className="w-10 h-10 animate-spin text-gray-400" />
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

  const bizName = business?.businessName || business?.name || 'JAMCO HOME DECOR';
  const bizAddress = [
    business?.address?.street,
    business?.address?.city,
    business?.address?.state,
    business?.address?.pinCode,
  ]
    .filter(Boolean)
    .join(', ');

  const estDateObj = estimation.estimateDate ? new Date(estimation.estimateDate) : new Date();
  const validUntilDateObj = estimation.validUntil
    ? new Date(estimation.validUntil)
    : new Date(estDateObj.getTime() + 15 * 24 * 60 * 60 * 1000);
  const validUntilIso = validUntilDateObj.toISOString().split('T')[0];

  const handleDownloadBillPdf = async () => {
    await exportEstimationPDF({
      businessName: bizName,
      businessPhone: business?.mobile || business?.phone,
      businessAddress: bizAddress,
      businessGstin: business?.gstin,
      businessPan: business?.pan,
      businessLogo: business?.logo,
      estimateNumber: estimation.estimateNumber || 'DRAFT',
      estimateDate: estDateObj.toISOString().split('T')[0],
      validUntil: validUntilIso,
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
      copyType,
    });
    toast.success('Estimate PDF downloaded');
  };

  const installWindows =
    estimation.curtainSummary?.installationWindows ??
    estimation.curtainSummary?.autoInstallWindowsCount ??
    1;
  const installRate =
    estimation.curtainSummary?.installationRatePerWindow ??
    estimation.curtainSummary?.installationCharge ??
    0;

  let nextSectionNo = 1;
  const curtainSectionNo = showCurtain ? nextSectionNo++ : 0;
  const romanSectionNo = showRoman ? nextSectionNo++ : 0;
  const blindsSectionNo = showBlinds ? nextSectionNo++ : 0;
  const mattressSectionNo = showMattress ? nextSectionNo++ : 0;
  const mosquitoSectionNo = showMosquito ? nextSectionNo++ : 0;

  const availableSectionTabs: { id: EstimationSectionFilter; label: string }[] = [
    { id: 'all', label: 'All Sections' },
    ...(curtainItems.length > 0 ? [{ id: 'curtain' as const, label: 'Curtain' }] : []),
    ...(romanItems.length > 0 ? [{ id: 'roman' as const, label: 'Roman Blinds' }] : []),
    ...(blindsItems.length > 0 ? [{ id: 'blinds' as const, label: 'Blinds' }] : []),
    ...(mattressItems.length > 0 ? [{ id: 'mattress' as const, label: 'Mattress' }] : []),
    ...(mosquitoItems.length > 0 ? [{ id: 'mosquito' as const, label: 'Mosquito Net' }] : []),
  ];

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
      <div className="print:hidden fixed top-0 left-0 right-0 bg-slate-800 text-white px-4 py-2.5 flex flex-wrap justify-between items-center gap-2 z-50 shadow-md">
        <span className="text-xs sm:text-sm font-semibold">
          {buildEstimationFileTitle(
            estimation.customerSnapshot?.name || 'Walk-in Customer',
            estimation.estimateNumber || 'DRAFT',
            sectionFilter
          )}
        </span>

        {availableSectionTabs.length > 2 && (
          <div className="inline-flex flex-wrap items-center bg-slate-900/70 rounded-lg p-0.5 gap-0.5 border border-slate-700">
            {availableSectionTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSectionFilter(tab.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                  sectionFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={copyType}
            onChange={(e) => setCopyType(e.target.value)}
            className="text-xs bg-slate-700 border-none rounded px-2 py-1 text-white outline-none"
          >
            {SHARE_COPY_TYPES.map((ct) => (
              <option key={ct} value={ct}>
                {ct}
              </option>
            ))}
          </select>
          <PrintColorSelect value={printColor} onChange={setPrintColor} />
          <button
            type="button"
            onClick={handleDownloadBillPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold shadow transition"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-bold shadow transition"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      <div className="bg-[#525659] min-h-screen text-black print:bg-white p-6 pt-16 print:p-0 font-sans flex justify-center text-[11px]">
        <div
          style={getPrintBillRootStyle(printColor)}
          className="print-bill-root w-[210mm] min-h-[297mm] bg-white shadow-2xl print:shadow-none p-6 print:p-0 box-border relative flex flex-col"
        >
          <PdfWatermark logo={business?.logo} multiPage />
          <div className="border-2 border-gray-800 flex-1 flex flex-col relative z-10">
            {/* Header (Matches Invoice / Purchase Bill Print) */}
            <div className="flex justify-between items-start border-b-2 border-gray-800 p-2.5">
              <div className="flex items-center gap-3.5">
                {business?.logo && (
                  <img
                    src={business.logo}
                    className="w-16 h-16 object-contain"
                    alt="Business Logo"
                  />
                )}
                <div>
                  <h1 className="text-2xl font-black text-blue-900 uppercase tracking-tight">
                    {bizName}
                  </h1>
                  {bizAddress && (
                    <p className="text-[10px] text-gray-700 uppercase">{bizAddress}</p>
                  )}
                  {(business?.mobile || business?.phone) && (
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
                <p className="text-[10px] font-semibold text-gray-800 mb-0.5">{copyType}</p>
                {business?.gstin && (
                  <p className="text-[10px] font-bold text-gray-700">GSTIN: {business.gstin}</p>
                )}
                {business?.pan && (
                  <p className="text-[10px] font-bold text-gray-700">PAN: {business.pan}</p>
                )}
                <p className="text-[10px] font-bold text-gray-800 mt-0.5">
                  Est #: {estimation.estimateNumber}
                </p>
              </div>
            </div>

            {/* Split Meta Strip */}
            <div className="grid grid-cols-2 border-b-2 border-gray-800 text-[10px]">
              <div className="border-r-2 border-gray-800 p-2">
                <div className="font-bold text-blue-900 mb-1 border-b border-gray-300 pb-0.5 uppercase">
                  Customer Detail
                </div>
                <div className="grid grid-cols-[62px_1fr] gap-x-1 font-semibold text-gray-800">
                  <span>Name</span>
                  <span>: {(estimation.customerSnapshot?.name || 'Walk-in Customer').toUpperCase()}</span>
                  <span>Address</span>
                  <span className="whitespace-pre-wrap leading-tight">
                    : {estimation.customerSnapshot?.address?.toUpperCase() || 'N/A'}
                  </span>
                  <span>Contact</span>
                  <span>: {estimation.customerSnapshot?.mobile || 'N/A'}</span>
                  {estimation.customerSnapshot?.gstin && (
                    <>
                      <span>GSTIN</span>
                      <span>: {estimation.customerSnapshot.gstin}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="p-2">
                <div className="font-bold text-blue-900 mb-1 border-b border-gray-300 pb-0.5 uppercase">
                  Estimate Details
                </div>
                <div className="grid grid-cols-[95px_1fr] gap-x-1 font-semibold text-gray-800">
                  <span>Estimate No.</span>
                  <span>: {estimation.estimateNumber}</span>
                  <span>Estimate Date</span>
                  <span>
                    :{' '}
                    {estimation.estimateDate
                      ? new Date(estimation.estimateDate).toLocaleDateString('en-GB')
                      : '-'}
                  </span>
                  <span>Valid Until</span>
                  <span>: {validUntilDateObj.toLocaleDateString('en-GB')}</span>
                  <span>Status</span>
                  <span>: {estimation.status || 'Saved'}</span>
                </div>
              </div>
            </div>

            {/* Sections Body */}
            <div className="flex-1 p-2.5 space-y-4">
              {/* 1. Curtain Estimate */}
              {showCurtain && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[11px] font-black uppercase tracking-wider text-blue-900">
                      {curtainSectionNo}. Curtain Estimate
                    </h3>
                  </div>

                  <table className="w-full border border-gray-800 text-[9.5px] border-collapse font-semibold text-gray-800">
                    <thead>
                      <tr className="bg-action-50 text-blue-900 font-bold border-b border-gray-800">
                        <th className="border border-gray-800 px-1.5 py-1 text-center w-8">Sr</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-left">Area / Room</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-left">Cloth / File &amp; Sr No.</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-center">Height</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-center">Width</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-center">Panna</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Total Mtrs</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Rate/Mtr</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {curtainItems.map((r, i) => {
                        const roomLabel = r.areaName || `Room ${i + 1}`;
                        const asterMtrs = Number(r.asterMeters ?? r.totalMeters ?? 0);
                        const asterRate = Number(r.asterRatePerMeter || 0);
                        const asterAmt = Number(r.asterAmount || 0);
                        return (
                          <Fragment key={i}>
                            <tr className={i % 2 === 1 ? 'bg-slate-50/70' : ''}>
                              <td className="border border-gray-800 px-1.5 py-1 text-center">{i + 1}</td>
                              <td className="border border-gray-800 px-1.5 py-1 font-bold text-gray-900">{r.areaName || '-'}</td>
                              <td className="border border-gray-800 px-1.5 py-1 text-gray-700">{r.clothInfo || '-'}</td>
                              <td className="border border-gray-800 px-1.5 py-1 text-center">{r.height} {r.heightUnit}</td>
                              <td className="border border-gray-800 px-1.5 py-1 text-center">{r.width} {r.widthUnit}</td>
                              <td className="border border-gray-800 px-1.5 py-1 text-center font-bold">{r.numberOfPana ?? r.panna ?? 0}</td>
                              <td className="border border-gray-800 px-1.5 py-1 text-right font-bold">{Number(r.totalMeters || 0).toFixed(2)} Mtr</td>
                              <td className="border border-gray-800 px-1.5 py-1 text-right">₹{Number(r.ratePerMeter || 0)}</td>
                              <td className="border border-gray-800 px-1.5 py-1 text-right font-bold">{fmtINR(r.fabricAmount)}</td>
                            </tr>
                            {r.asterEnabled && (
                              <tr className="bg-purple-50/70 text-purple-950">
                                <td className="border border-gray-800 px-1.5 py-1 text-center font-bold text-purple-700">&rarr;</td>
                                <td className="border border-gray-800 px-1.5 py-1 font-bold">Aster (Lining) &bull; {roomLabel}</td>
                                <td className="border border-gray-800 px-1.5 py-1">
                                  {r.asterProduct || 'Aster Lining'}{r.asterSrNo ? ` (${r.asterSrNo})` : ''}
                                </td>
                                <td className="border border-gray-800 px-1.5 py-1 text-center text-gray-600">Matched</td>
                                <td className="border border-gray-800 px-1.5 py-1 text-center text-gray-600">Curtain</td>
                                <td className="border border-gray-800 px-1.5 py-1 text-center">-</td>
                                <td className="border border-gray-800 px-1.5 py-1 text-right font-bold">{asterMtrs.toFixed(2)} Mtr</td>
                                <td className="border border-gray-800 px-1.5 py-1 text-right">₹{asterRate}</td>
                                <td className="border border-gray-800 px-1.5 py-1 text-right font-bold">{fmtINR(asterAmt)}</td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      {(() => {
                        const totalAsterMtrs = Number(
                          estimation.curtainSummary?.totalAsterMeters ??
                            curtainItems.reduce((s, r) => s + (r.asterEnabled ? Number(r.asterMeters ?? r.totalMeters ?? 0) : 0), 0)
                        );
                        const totalAsterCost = Number(
                          estimation.curtainSummary?.asterCost ??
                            curtainItems.reduce((s, r) => s + (r.asterEnabled ? Number(r.asterAmount || 0) : 0), 0)
                        );
                        const hasAster = totalAsterCost > 0 || totalAsterMtrs > 0;
                        const totalFabric = Number(
                          estimation.curtainSummary?.fabricCost ??
                            curtainItems.reduce((s, r) => s + Number(r.fabricAmount || 0), 0)
                        );
                        const totalMtrs = Number(
                          estimation.curtainSummary?.totalMeters ??
                            curtainItems.reduce((s, r) => s + Number(r.totalMeters || 0), 0)
                        );
                        return (
                          <tr className="bg-action-50 font-bold text-blue-900">
                            <td colSpan={5} className="border border-gray-800 px-2 py-1 text-right">
                              {hasAster ? 'All Totals (Cloth + Aster)' : 'All Totals'}
                            </td>
                            <td className="border border-gray-800 px-1.5 py-1 text-center">
                              {estimation.curtainSummary?.totalPanna ?? curtainItems.reduce((s, r) => s + Number(r.numberOfPana ?? r.panna ?? 0), 0)} Panna
                            </td>
                            <td className="border border-gray-800 px-1.5 py-1 text-right">
                              {totalMtrs.toFixed(2)} Mtrs
                              {hasAster && (
                                <span className="block text-[8.5px] text-purple-800">
                                  + {totalAsterMtrs.toFixed(2)} Aster
                                </span>
                              )}
                            </td>
                            <td className="border border-gray-800 px-1.5 py-1" />
                            <td className="border border-gray-800 px-1.5 py-1 text-right">
                              {fmtINR(totalFabric + totalAsterCost)}
                            </td>
                          </tr>
                        );
                      })()}
                    </tfoot>
                  </table>

                  {estimation.curtainSummary && (() => {
                    const cs = estimation.curtainSummary;
                    const hasAster = Number(cs.asterCost || 0) > 0 || Number(cs.totalAsterMeters || 0) > 0;
                    let stepNo = 1;
                    return (
                    <table className="w-full border border-gray-800 text-[9.5px] border-collapse font-semibold text-gray-800">
                      <thead>
                        <tr className="bg-action-50 text-blue-900 font-bold">
                          <th className="border border-gray-800 px-2 py-1 text-left">Curtain Billing Breakdown</th>
                          <th className="border border-gray-800 px-2 py-1 text-left">Calculation</th>
                          <th className="border border-gray-800 px-2 py-1 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-gray-800 px-2 py-1 font-bold">{stepNo++}. Total Fabric Cost (Room-Wise Sum)</td>
                          <td className="border border-gray-800 px-2 py-1 text-gray-600">
                            Total {Number(cs.totalMeters || 0).toFixed(2)} Mtrs across all rooms
                          </td>
                          <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(cs.fabricCost)}</td>
                        </tr>
                        {hasAster && (
                          <tr className="bg-purple-50/50 text-purple-950">
                            <td className="border border-gray-800 px-2 py-1 font-bold">{stepNo++}. Aster / Lining Cloth Cost (Ticked Windows)</td>
                            <td className="border border-gray-800 px-2 py-1 text-purple-800">
                              Matched Aster: {Number(cs.totalAsterMeters || 0).toFixed(2)} Mtrs
                            </td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(cs.asterCost)}</td>
                          </tr>
                        )}
                        <tr>
                          <td className="border border-gray-800 px-2 py-1 font-bold">{stepNo++}. Stitching Cost (Panna-Wise)</td>
                          <td className="border border-gray-800 px-2 py-1 text-gray-600">
                            {cs.totalPanna || 0} Panna &times; ₹{estimation.curtainSettings?.defaultStitchingPerPart ?? 0}/Panna
                          </td>
                          <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(cs.stitchingCost)}</td>
                        </tr>
                        {(Number(cs.trackCost || 0) > 0 || Number(cs.trackFeet || 0) > 0) && (
                          <tr>
                            <td className="border border-gray-800 px-2 py-1 font-bold">{stepNo++}. Track / Channel</td>
                            <td className="border border-gray-800 px-2 py-1 text-gray-600">
                              {cs.trackFeet} Ft &times; ₹{cs.trackRatePerFt}/Ft
                            </td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(cs.trackCost)}</td>
                          </tr>
                        )}
                        {(Number(cs.installationCharge || 0) > 0 || installWindows > 0) && (
                          <tr>
                            <td className="border border-gray-800 px-2 py-1 font-bold">{stepNo++}. Installation Charge (Per Window)</td>
                            <td className="border border-gray-800 px-2 py-1 text-gray-600">
                              {installWindows} Win &times; ₹{installRate}/Window
                            </td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(cs.installationCharge)}</td>
                          </tr>
                        )}
                        {Number(cs.extraWorkCharge || 0) > 0 && (
                          <tr>
                            <td className="border border-gray-800 px-2 py-1 font-bold">{stepNo++}. Extra Work</td>
                            <td className="border border-gray-800 px-2 py-1 text-gray-600">Tie-backs, pelmet, alterations</td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(cs.extraWorkCharge)}</td>
                          </tr>
                        )}
                        {Number(cs.transportCharge || 0) > 0 && (
                          <tr>
                            <td className="border border-gray-800 px-2 py-1 font-bold">{stepNo++}. Transport Charge</td>
                            <td className="border border-gray-800 px-2 py-1 text-gray-600">Site delivery &amp; logistics</td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(cs.transportCharge)}</td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="bg-action-50 font-bold text-blue-900">
                          <td colSpan={2} className="border border-gray-800 px-2 py-1 text-right">Curtain Section Grand Total</td>
                          <td className="border border-gray-800 px-2 py-1 text-right">{fmtINR(estimation.curtainTotal)}</td>
                        </tr>
                      </tfoot>
                    </table>
                    );
                  })()}
                </div>
              )}

              {/* 2. Blinds Estimate */}
              {/* Roman Blinds Estimate */}
              {showRoman && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[11px] font-black uppercase tracking-wider text-blue-900">
                      {romanSectionNo}. Roman Blinds Estimate
                    </h3>
                  </div>
                  <table className="w-full border border-gray-800 text-[9.5px] border-collapse font-semibold text-gray-800">
                    <thead>
                      <tr className="bg-action-50 text-blue-900 font-bold">
                        <th className="border border-gray-800 px-1.5 py-1 text-center w-8">Sr</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-left">Area / Window</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-left">Cloth / File</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-center">Height &times; Width</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-center">Panna</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Total Mtrs</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Billable Sq.Ft</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Cloth Rate/m</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Cloth Amt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {romanItems.map((r, i) => (
                        <tr key={i} className={i % 2 === 1 ? 'bg-slate-50/70' : ''}>
                          <td className="border border-gray-800 px-1.5 py-1 text-center">{i + 1}</td>
                          <td className="border border-gray-800 px-1.5 py-1 font-bold">{r.areaName || '-'}</td>
                          <td className="border border-gray-800 px-1.5 py-1 text-gray-600">{r.clothInfo || '-'}</td>
                          <td className="border border-gray-800 px-1.5 py-1 text-center">{r.height} {r.heightUnit} &times; {r.width} {r.widthUnit}</td>
                          <td className="border border-gray-800 px-1.5 py-1 text-center font-bold">{r.pannaCount || 0}</td>
                          <td className="border border-gray-800 px-1.5 py-1 text-right">{Number(r.totalMeters || 0).toFixed(2)}m</td>
                          <td className="border border-gray-800 px-1.5 py-1 text-right font-bold">{Number(r.billableSqFt || 0).toFixed(2)}</td>
                          <td className="border border-gray-800 px-1.5 py-1 text-right">₹{Number(r.ratePerMeter || 0)}</td>
                          <td className="border border-gray-800 px-1.5 py-1 text-right font-bold">{fmtINR(r.totalAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-action-50 font-bold text-blue-900">
                        <td colSpan={4} className="border border-gray-800 px-2 py-1 text-right">Roman Cloth Subtotal</td>
                        <td className="border border-gray-800 px-1.5 py-1 text-center">
                          {estimation.romanSummary?.totalPanna ?? romanItems.reduce((s, r) => s + Number(r.pannaCount || 0), 0)}
                        </td>
                        <td className="border border-gray-800 px-1.5 py-1 text-right">
                          {Number(estimation.romanSummary?.totalMeters ?? romanItems.reduce((s, r) => s + Number(r.totalMeters || 0), 0)).toFixed(2)}m
                        </td>
                        <td className="border border-gray-800 px-1.5 py-1 text-right">
                          {Number(estimation.romanSummary?.totalBillableSqFt ?? romanItems.reduce((s, r) => s + Number(r.billableSqFt || 0), 0)).toFixed(2)}
                        </td>
                        <td className="border border-gray-800 px-1.5 py-1" />
                        <td className="border border-gray-800 px-1.5 py-1 text-right">
                          {fmtINR(estimation.romanSummary?.clothAmount ?? romanItems.reduce((s, r) => s + Number(r.totalAmount || 0), 0))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>

                  {estimation.romanSummary && (
                    <table className="w-full border border-gray-800 text-[9.5px] border-collapse font-semibold text-gray-800">
                      <thead>
                        <tr className="bg-action-50 text-blue-900 font-bold">
                          <th className="border border-gray-800 px-2 py-1 text-left">Roman Blinds Billing Breakdown</th>
                          <th className="border border-gray-800 px-2 py-1 text-left">Calculation</th>
                          <th className="border border-gray-800 px-2 py-1 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-gray-800 px-2 py-1 font-bold">1. Roman Blinds Cloth Amount</td>
                          <td className="border border-gray-800 px-2 py-1 text-gray-600">
                            {estimation.romanSummary.totalPanna} Panna &bull; {Number(estimation.romanSummary.totalMeters || 0).toFixed(2)} Mtrs
                          </td>
                          <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.romanSummary.clothAmount)}</td>
                        </tr>
                        <tr>
                          <td className="border border-gray-800 px-2 py-1 font-bold">2. Roman Stitching &amp; Channel Mechanism</td>
                          <td className="border border-gray-800 px-2 py-1 text-gray-600">
                            {Number(estimation.romanSummary.totalBillableSqFt || 0).toFixed(2)} Sq.Ft &times; ₹{estimation.romanSummary.romanMakingRate}/Sq.Ft
                          </td>
                          <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.romanSummary.makingAmount)}</td>
                        </tr>
                        {Number(estimation.romanSummary.installationCharge || 0) > 0 && (
                          <tr>
                            <td className="border border-gray-800 px-2 py-1 font-bold">3. Roman Installation Charge</td>
                            <td className="border border-gray-800 px-2 py-1 text-gray-600">Bracket fitting &amp; Roman channel mounting</td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.romanSummary.installationCharge)}</td>
                          </tr>
                        )}
                        {Number(estimation.romanSummary.extraWorkCharge || 0) > 0 && (
                          <tr>
                            <td className="border border-gray-800 px-2 py-1 font-bold">4. Extra Work / Transport</td>
                            <td className="border border-gray-800 px-2 py-1 text-gray-600">Motorization, side channels, delivery</td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.romanSummary.extraWorkCharge)}</td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="bg-action-50 font-bold text-blue-900">
                          <td colSpan={2} className="border border-gray-800 px-2 py-1 text-right">Roman Blinds Grand Total</td>
                          <td className="border border-gray-800 px-2 py-1 text-right">{fmtINR(estimation.romanTotal)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  )}
                </div>
              )}

              {/* Blinds Estimate (Sq.Ft Only) */}
              {showBlinds && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[11px] font-black uppercase tracking-wider text-blue-900">
                      {blindsSectionNo}. Blinds Estimate
                    </h3>
                  </div>
                  <table className="w-full border border-gray-800 text-[9.5px] border-collapse font-semibold text-gray-800">
                    <thead>
                      <tr className="bg-action-50 text-blue-900 font-bold">
                        <th className="border border-gray-800 px-1.5 py-1 text-center w-8">Sr</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-left">Area / Window</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-left">Type</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-left">Design / File</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-center">Height &times; Width</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Actual Sq.Ft</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Billable Sq.Ft</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Rate/Sq.Ft</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {blindsItems.map((r, i) => {
                        const typeMap: Record<string, string> = {
                          roller: 'Roller',
                          zebra: 'Zebra',
                          digital: 'Digital',
                          chip: 'Chip/Chick',
                        };
                        return (
                          <tr key={i} className={i % 2 === 1 ? 'bg-slate-50/70' : ''}>
                            <td className="border border-gray-800 px-1.5 py-1 text-center">{i + 1}</td>
                            <td className="border border-gray-800 px-1.5 py-1 font-bold">{r.areaName || '-'}</td>
                            <td className="border border-gray-800 px-1.5 py-1">{typeMap[r.blindType || 'roller'] || 'Roller'}</td>
                            <td className="border border-gray-800 px-1.5 py-1 text-gray-600">{r.clothInfo || '-'}</td>
                            <td className="border border-gray-800 px-1.5 py-1 text-center">{r.height} {r.heightUnit} &times; {r.width} {r.widthUnit}</td>
                            <td className="border border-gray-800 px-1.5 py-1 text-right">{Number(r.actualSqFt || 0).toFixed(2)}</td>
                            <td className="border border-gray-800 px-1.5 py-1 text-right font-bold">{Number(r.billableSqFt || 0).toFixed(2)}</td>
                            <td className="border border-gray-800 px-1.5 py-1 text-right">₹{Number(r.ratePerSqFt || 0)}</td>
                            <td className="border border-gray-800 px-1.5 py-1 text-right font-bold">{fmtINR(r.totalAmount)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-action-50 font-bold text-blue-900">
                        <td colSpan={6} className="border border-gray-800 px-2 py-1 text-right">Blinds Subtotal</td>
                        <td className="border border-gray-800 px-1.5 py-1 text-right">
                          {Number(estimation.blindsSummary?.totalBillableSqFt ?? blindsItems.reduce((s, r) => s + Number(r.billableSqFt || 0), 0)).toFixed(2)}
                        </td>
                        <td className="border border-gray-800 px-1.5 py-1" />
                        <td className="border border-gray-800 px-1.5 py-1 text-right">
                          {fmtINR(estimation.blindsSummary?.blindsSubtotal ?? blindsItems.reduce((s, r) => s + Number(r.totalAmount || 0), 0))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>

                  {estimation.blindsSummary && (
                    <table className="w-full border border-gray-800 text-[9.5px] border-collapse font-semibold text-gray-800">
                      <thead>
                        <tr className="bg-action-50 text-blue-900 font-bold">
                          <th className="border border-gray-800 px-2 py-1 text-left">Blinds Billing Breakdown</th>
                          <th className="border border-gray-800 px-2 py-1 text-left">Calculation</th>
                          <th className="border border-gray-800 px-2 py-1 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-gray-800 px-2 py-1 font-bold">1. Roller / Zebra / Digital / Chip Blinds</td>
                          <td className="border border-gray-800 px-2 py-1 text-gray-600">
                            {Number(estimation.blindsSummary.totalBillableSqFt || 0).toFixed(2)} Billable Sq.Ft (Min {estimation.blindsSettings?.defaultMinBillableSqFt ?? 12} Sq.Ft)
                          </td>
                          <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.blindsSummary.blindsSubtotal)}</td>
                        </tr>
                        {Number(estimation.blindsSummary.installationCharge || 0) > 0 && (
                          <tr>
                            <td className="border border-gray-800 px-2 py-1 font-bold">2. Blinds Installation Charge</td>
                            <td className="border border-gray-800 px-2 py-1 text-gray-600">Bracket fitting &amp; blind mounting</td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.blindsSummary.installationCharge)}</td>
                          </tr>
                        )}
                        {Number(estimation.blindsSummary.extraWorkCharge || 0) > 0 && (
                          <tr>
                            <td className="border border-gray-800 px-2 py-1 font-bold">3. Extra Work / Transport</td>
                            <td className="border border-gray-800 px-2 py-1 text-gray-600">Motorization, side channels, delivery</td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.blindsSummary.extraWorkCharge)}</td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="bg-action-50 font-bold text-blue-900">
                          <td colSpan={2} className="border border-gray-800 px-2 py-1 text-right">Blinds Section Grand Total</td>
                          <td className="border border-gray-800 px-2 py-1 text-right">{fmtINR(estimation.blindsTotal)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  )}
                </div>
              )}

              {/* Mattress Estimate */}
              {showMattress && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[11px] font-black uppercase tracking-wider text-blue-900">
                      {mattressSectionNo}. Mattress Estimate
                    </h3>
                  </div>
                  <table className="w-full border border-gray-800 text-[9.5px] border-collapse font-semibold text-gray-800">
                    <thead>
                      <tr className="bg-action-50 text-blue-900 font-bold">
                        <th className="border border-gray-800 px-1.5 py-1 text-center w-8">Sr</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-left">Bed Size</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-left">Model &amp; Warranty</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-center">Height &times; Width</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-center">Dip</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-center">Sheet Slab</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Billable Sq.Ft</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Rate/Sq.Ft</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mattressItems.map((r, i) => {
                        const modelText = r.modelName
                          ? `${r.modelName}${r.warranty ? ` (${r.warranty})` : ''}`
                          : '-';
                        const slabText =
                          r.slabHeightInches && r.slabWidthInches
                            ? `${r.slabHeightInches}" × ${r.slabWidthInches}"`
                            : '-';
                        const sqFt = Number(r.billableSqFt ?? r.totalSqFt ?? 0);
                        return (
                          <tr key={i} className={i % 2 === 1 ? 'bg-slate-50/70' : ''}>
                            <td className="border border-gray-800 px-1.5 py-1 text-center">{i + 1}</td>
                            <td className="border border-gray-800 px-1.5 py-1 font-bold">{r.bedSize || 'Custom'}</td>
                            <td className="border border-gray-800 px-1.5 py-1 text-gray-700">{modelText}</td>
                            <td className="border border-gray-800 px-1.5 py-1 text-center">{r.height} {r.heightUnit} &times; {r.width} {r.widthUnit}</td>
                            <td className="border border-gray-800 px-1.5 py-1 text-center">{r.dip} {r.dipUnit}</td>
                            <td className="border border-gray-800 px-1.5 py-1 text-center">{slabText}</td>
                            <td className="border border-gray-800 px-1.5 py-1 text-right font-bold">{sqFt.toFixed(2)}</td>
                            <td className="border border-gray-800 px-1.5 py-1 text-right">₹{Number(r.ratePerSqFt || 0)}</td>
                            <td className="border border-gray-800 px-1.5 py-1 text-right font-bold">{fmtINR(r.totalAmount)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-action-50 font-bold text-blue-900">
                        <td colSpan={6} className="border border-gray-800 px-2 py-1 text-right">Mattress Subtotal</td>
                        <td className="border border-gray-800 px-1.5 py-1 text-right">
                          {Number(estimation.mattressSummary?.totalBillableSqFt ?? mattressItems.reduce((s, r) => s + Number(r.billableSqFt ?? r.totalSqFt ?? 0), 0)).toFixed(2)}
                        </td>
                        <td className="border border-gray-800 px-1.5 py-1" />
                        <td className="border border-gray-800 px-1.5 py-1 text-right">
                          {fmtINR(estimation.mattressSummary?.mattressSubtotal ?? mattressItems.reduce((s, r) => s + Number(r.totalAmount || 0), 0))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>

                  {estimation.mattressSummary && (
                    <table className="w-full border border-gray-800 text-[9.5px] border-collapse font-semibold text-gray-800">
                      <thead>
                        <tr className="bg-action-50 text-blue-900 font-bold">
                          <th className="border border-gray-800 px-2 py-1 text-left">Mattress Billing Breakdown</th>
                          <th className="border border-gray-800 px-2 py-1 text-left">Calculation</th>
                          <th className="border border-gray-800 px-2 py-1 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-gray-800 px-2 py-1 font-bold">1. Total Mattress Cost (Sq.Ft &times; Model Rate)</td>
                          <td className="border border-gray-800 px-2 py-1 text-gray-600">
                            {Number(estimation.mattressSummary.totalBillableSqFt || 0).toFixed(2)} Billable Sq.Ft across all beds
                          </td>
                          <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.mattressSummary.mattressSubtotal)}</td>
                        </tr>
                        {Number(estimation.mattressSummary.transportCharge || 0) > 0 && (
                          <tr>
                            <td className="border border-gray-800 px-2 py-1 font-bold">2. Transportation Charge</td>
                            <td className="border border-gray-800 px-2 py-1 text-gray-600">Mattress delivery &amp; vehicle charge</td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.mattressSummary.transportCharge)}</td>
                          </tr>
                        )}
                        {Number(estimation.mattressSummary.extraWorkCharge || 0) > 0 && (
                          <tr>
                            <td className="border border-gray-800 px-2 py-1 font-bold">
                              {Number(estimation.mattressSummary.transportCharge || 0) > 0 ? '3' : '2'}. Pillows / Mattress Protector / Extra
                            </td>
                            <td className="border border-gray-800 px-2 py-1 text-gray-600">Optional bedding accessories</td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.mattressSummary.extraWorkCharge)}</td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="bg-action-50 font-bold text-blue-900">
                          <td colSpan={2} className="border border-gray-800 px-2 py-1 text-right">Mattress Section Grand Total</td>
                          <td className="border border-gray-800 px-2 py-1 text-right">{fmtINR(estimation.mattressTotal)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  )}
                </div>
              )}
              {/* Mosquito Net Estimate */}
              {showMosquito && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[11px] font-black uppercase tracking-wider text-blue-900">
                      {mosquitoSectionNo}. Mosquito Net Estimate
                    </h3>
                  </div>
                  <table className="w-full border border-gray-800 text-[9.5px] border-collapse font-semibold text-gray-800">
                    <thead>
                      <tr className="bg-action-50 text-blue-900 font-bold">
                        <th className="border border-gray-800 px-1.5 py-1 text-center w-8">Sr</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-left">Window / Door</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-left">Brand &amp; Colour</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-center">Height &times; Width</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-center">Auto Roll Size</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Billable Sq.Ft</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Rate/Sq.Ft</th>
                        <th className="border border-gray-800 px-1.5 py-1 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mosquitoItems.map((r, i) => (
                        <tr key={i} className={i % 2 === 1 ? 'bg-slate-50/70' : ''}>
                          <td className="border border-gray-800 px-1.5 py-1 text-center">{i + 1}</td>
                          <td className="border border-gray-800 px-1.5 py-1 font-bold">{r.windowName || `Window ${i + 1}`}</td>
                          <td className="border border-gray-800 px-1.5 py-1 text-gray-700">{r.brandColour || '-'}</td>
                          <td className="border border-gray-800 px-1.5 py-1 text-center">{r.height} {r.heightUnit} &times; {r.width} {r.widthUnit}</td>
                          <td className="border border-gray-800 px-1.5 py-1 text-center">
                            {r.calcHeight}&quot; &times; {r.calcWidth}&quot; (Roll {r.matchedRollWidth}&quot;)
                          </td>
                          <td className="border border-gray-800 px-1.5 py-1 text-right font-bold">{Number(r.billableSqFt || 0).toFixed(2)}</td>
                          <td className="border border-gray-800 px-1.5 py-1 text-right">₹{Number(r.ratePerSqFt || 0)}</td>
                          <td className="border border-gray-800 px-1.5 py-1 text-right font-bold">{fmtINR(r.totalAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-action-50 font-bold text-blue-900">
                        <td colSpan={5} className="border border-gray-800 px-2 py-1 text-right">Mosquito Net Subtotal</td>
                        <td className="border border-gray-800 px-1.5 py-1 text-right">
                          {Number(estimation.mosquitoSummary?.totalBillableSqFt ?? mosquitoItems.reduce((s, r) => s + Number(r.billableSqFt || 0), 0)).toFixed(2)}
                        </td>
                        <td className="border border-gray-800 px-1.5 py-1" />
                        <td className="border border-gray-800 px-1.5 py-1 text-right">
                          {fmtINR(estimation.mosquitoSummary?.mosquitoSubtotal ?? mosquitoItems.reduce((s, r) => s + Number(r.totalAmount || 0), 0))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>

                  {estimation.mosquitoSummary && (
                    <table className="w-full border border-gray-800 text-[9.5px] border-collapse font-semibold text-gray-800">
                      <thead>
                        <tr className="bg-action-50 text-blue-900 font-bold">
                          <th className="border border-gray-800 px-2 py-1 text-left">Mosquito Net Billing Breakdown</th>
                          <th className="border border-gray-800 px-2 py-1 text-left">Calculation</th>
                          <th className="border border-gray-800 px-2 py-1 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-gray-800 px-2 py-1 font-bold">1. Total Mosquito Net Cost (Sq.Ft &times; Rate)</td>
                          <td className="border border-gray-800 px-2 py-1 text-gray-600">
                            {Number(estimation.mosquitoSummary.totalBillableSqFt || 0).toFixed(2)} Billable Sq.Ft
                          </td>
                          <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.mosquitoSummary.mosquitoSubtotal)}</td>
                        </tr>
                        {(Number(estimation.mosquitoSummary.velcroAmount || 0) > 0 || Number(estimation.mosquitoSummary.totalVelcroMeters || 0) > 0) && (
                          <tr>
                            <td className="border border-gray-800 px-2 py-1 font-bold">2. Velcro Roll / Border Strip (4-Side)</td>
                            <td className="border border-gray-800 px-2 py-1 text-gray-600">
                              {Number(estimation.mosquitoSummary.totalVelcroMeters || 0).toFixed(2)} Mtrs &times; ₹{estimation.mosquitoSummary.velcroRatePerMeter}/Mtr
                            </td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.mosquitoSummary.velcroAmount)}</td>
                          </tr>
                        )}
                        {Number(estimation.mosquitoSummary.stitchingAmount || 0) > 0 && (
                          <tr>
                            <td className="border border-gray-800 px-2 py-1 font-bold">
                              {(Number(estimation.mosquitoSummary.velcroAmount || 0) > 0 || Number(estimation.mosquitoSummary.totalVelcroMeters || 0) > 0) ? '3' : '2'}. Stitching Charge (Sq.Ft Wise)
                            </td>
                            <td className="border border-gray-800 px-2 py-1 text-gray-600">
                              {Number(estimation.mosquitoSummary.totalBillableSqFt || 0).toFixed(2)} Sq.Ft &times; ₹{estimation.mosquitoSummary.stitchingRatePerSqFt}/Sq.Ft
                            </td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.mosquitoSummary.stitchingAmount)}</td>
                          </tr>
                        )}
                        {Number(estimation.mosquitoSummary.laborCharge || 0) > 0 && (
                          <tr>
                            <td className="border border-gray-800 px-2 py-1 font-bold">4. Extra Labor / Window Fitting Charge</td>
                            <td className="border border-gray-800 px-2 py-1 text-gray-600">Frame pasting, stapling &amp; labor</td>
                            <td className="border border-gray-800 px-2 py-1 text-right font-bold">{fmtINR(estimation.mosquitoSummary.laborCharge)}</td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="bg-action-50 font-bold text-blue-900">
                          <td colSpan={2} className="border border-gray-800 px-2 py-1 text-right">Mosquito Net Section Grand Total</td>
                          <td className="border border-gray-800 px-2 py-1 text-right">{fmtINR(estimation.mosquitoTotal)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  )}
                </div>
              )}
            </div>

            {/* Bill-Print Split Footer */}
            <div className="flex border-t-2 border-gray-800 text-[10px] font-bold bg-white">
              {/* Left Side */}
              <div className="w-[62%] flex flex-col border-r-2 border-gray-800">
                <div className="border-b-2 border-gray-800 px-2.5 py-1.5 flex flex-wrap justify-between gap-1 bg-action-50 text-blue-900">
                  <span>Estimate Total in Words:</span>
                  <span className="italic uppercase text-gray-900">
                    Rupees {numberToWords(effectiveGrandTotal)} Only
                  </span>
                </div>
                <div className="p-2.5 text-[9px] text-gray-700 font-normal flex-1">
                  <p className="font-bold text-[10px] mb-1 text-blue-900 uppercase">
                    Notes / Remarks:
                  </p>
                  <p className="whitespace-pre-wrap leading-relaxed">
                    {estimation.notes?.trim() ||
                      '1. This is a measurement & price estimation sheet, not a GST tax invoice.\n2. Final site measurements will be confirmed before fabric cutting.'}
                  </p>
                </div>
              </div>

              {/* Right Side */}
              <div className="w-[38%] flex flex-col font-bold text-gray-800">
                <div className="flex justify-between border-b-2 border-gray-800 px-2.5 py-1.5 bg-action-50 text-blue-900">
                  <span>SUMMARY</span>
                  <span>AMOUNT</span>
                </div>
                {(showCurtain || (sectionFilter === 'curtain' && Number(estimation.curtainTotal || 0) > 0)) && (
                  <div className="flex justify-between border-b border-gray-300 px-2.5 py-1">
                    <span>Curtains Section</span>
                    <span>{fmtINR(estimation.curtainTotal)}</span>
                  </div>
                )}
                {(showRoman || (sectionFilter === 'roman' && Number(estimation.romanTotal || 0) > 0)) && (
                  <div className="flex justify-between border-b border-gray-300 px-2.5 py-1">
                    <span>Roman Blinds Section</span>
                    <span>{fmtINR(estimation.romanTotal)}</span>
                  </div>
                )}
                {(showBlinds || (sectionFilter === 'blinds' && Number(estimation.blindsTotal || 0) > 0)) && (
                  <div className="flex justify-between border-b border-gray-300 px-2.5 py-1">
                    <span>Blinds Section</span>
                    <span>{fmtINR(estimation.blindsTotal)}</span>
                  </div>
                )}
                {(showMattress || (sectionFilter === 'mattress' && Number(estimation.mattressTotal || 0) > 0)) && (
                  <div className="flex justify-between border-b border-gray-300 px-2.5 py-1">
                    <span>Mattress Section</span>
                    <span>{fmtINR(estimation.mattressTotal)}</span>
                  </div>
                )}
                {(showMosquito || (sectionFilter === 'mosquito' && Number(estimation.mosquitoTotal || 0) > 0)) && (
                  <div className="flex justify-between border-b border-gray-300 px-2.5 py-1">
                    <span>Mosquito Net Section</span>
                    <span>{fmtINR(estimation.mosquitoTotal)}</span>
                  </div>
                )}
                <div className="mt-auto flex justify-between border-t-2 border-gray-800 px-2.5 py-2 bg-action-50 text-blue-900 text-xs font-black">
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
