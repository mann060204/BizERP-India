'use client';
import { useState } from 'react';
import ReportLayout, { BATCH_REPORT_FILTERS } from '../../../../../components/reports/ReportLayout';
import ReportHeader from '../../../../../components/reports/ReportHeader';
import { reportsApi } from '../../../../../lib/erp-api';

export default function Page() {
  const [summary, setSummary] = useState<any>(null);

  const columns: any[] = [{ key: 'itemCode', label: 'Item Code' },
    { key: 'itemName', label: 'Item Name' },
    { key: 'batchNo', label: 'Batch No.' },
    { key: 'shadeNo', label: 'Shade / Dye Lot' },
    { key: 'designNo', label: 'Design No.' },
    { key: 'shadeCode', label: 'Colour / Shade' },
    { key: 'rack', label: 'Rack' },
    { key: 'location', label: 'Location' },
    { key: 'quantity', label: 'Quantity', align: 'right' },
    { key: 'unitCost', label: 'Unit Cost', align: 'right', format: (v: any) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format((v || 0)) },
    { key: 'totalValue', label: 'Total Value', align: 'right', format: (v: any) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format((v || 0)) },];

  const fetchData = async () => {
    const res = await reportsApi.getInventoryValuation();
    if (res.data?.data?.summary) {
      setSummary(res.data.data.summary);
      return res.data.data.data || [];
    }
    return res.data?.data || [];
  };

  const summaryCards = summary ? [{ label: 'Total Items (SKUs)', value: summary.totalSKUs || 0 },
    { label: 'Total Stock Quantity', value: summary.totalInventoryQuantity || 0 },
    { label: 'Total Inventory Value', value: new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(summary.totalInventoryValue || 0), highlight: true },
    { label: 'Average Cost', value: new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(summary.averageCost || 0) },] : [];

  return (
    <ReportLayout
      title="Inventory Valuation"
      subtitle="Determine total stock value across all products"
      category="Inventory"
      columns={columns}
      fetchData={fetchData}
      filterFields={BATCH_REPORT_FILTERS}
      extraHeader={<ReportHeader summaryCards={summaryCards} />}
    />
  );
}
