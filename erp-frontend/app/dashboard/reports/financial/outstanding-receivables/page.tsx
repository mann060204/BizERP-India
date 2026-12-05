'use client';
import { useState } from 'react';
import ReportLayout from '../../../../../components/reports/ReportLayout';
import ReportHeader from '../../../../../components/reports/ReportHeader';
import { reportsApi } from '../../../../../lib/erp-api';

export default function Page() {
  const [summary, setSummary] = useState<any>(null);

  const columns: any[] = [{ key: 'customer', label: 'Customer' },
    { key: 'invoice', label: 'Invoice' },
    { key: 'invoiceDate', label: 'Invoice Date', format: (v: any) => v ? new Date(v).toLocaleDateString('en-IN') : '-' },
    { key: 'dueDate', label: 'Due Date', format: (v: any) => v ? new Date(v).toLocaleDateString('en-IN') : '-' },
    {
      key: 'dueStatusLabel',
      label: 'Days Left',
      align: 'center',
      format: (v: any) => v || '-',
      renderCell: (v: any, row: any) => {
        const d = row?.daysLeft;
        const cls = d < 0
          ? 'bg-red-100 text-red-700 border-red-200'
          : d === 0
            ? 'bg-amber-100 text-amber-800 border-amber-200'
            : 'bg-emerald-50 text-emerald-700 border-emerald-200';
        return (
          <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold border ${cls}`}>
            {v || '-'}
          </span>
        );
      }
    },
    { key: 'outstandingAmount', label: 'Outstanding Amount', align: 'right', format: (v: any) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format((v || 0)) },
    { key: 'agingDays', label: 'Overdue Days', align: 'center' },];

  const fetchData = async () => {
    const res = await reportsApi.getOutstandingReceivables();
    if (res.data?.data?.summary) {
      setSummary(res.data.data.summary);
      return res.data.data.data || [];
    }
    return res.data?.data || [];
  };

  const summaryCards = summary ? [{ label: 'Total Receivables', value: new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(summary.totalReceivables || 0), highlight: true },
    { label: 'Due Today', value: new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(summary.dueTodayReceivables || 0), highlight: (summary.dueTodayReceivables || 0) > 0 },
    { label: 'Overdue Amount', value: new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(summary.overdueAmount || 0), highlight: (summary.overdueAmount || 0) > 0 },
    { label: 'Current Receivables', value: new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(summary.currentReceivables || 0) },
    { label: 'Collection Efficiency', value: `${(summary.collectionEfficiency || 0).toFixed(2)}%` },] : [];

  return (
    <ReportLayout
      title="Outstanding Receivables"
      subtitle="Track customer dues and aging"
      category="Accounts"
      columns={columns}
      fetchData={fetchData}
      extraHeader={<ReportHeader summaryCards={summaryCards} />}
    />
  );
}
