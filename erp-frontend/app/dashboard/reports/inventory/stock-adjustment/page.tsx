'use client';
import { useState } from 'react';
import ReportLayout, { BATCH_REPORT_FILTERS } from '../../../../../components/reports/ReportLayout';
import InventoryReportHeader from '../../../../../components/reports/InventoryReportHeader';
import { reportsApi } from '../../../../../lib/erp-api';

export default function Page() {
  const [summary, setSummary] = useState<any>(null);

  const columns: any[] = [
    { key: 'adjustmentDate', label: 'Adjustment Date', format: (v: any) => v ? new Date(v).toLocaleDateString() : '-' },
    { key: 'itemName', label: 'Item Name' },
    { key: 'batchNo', label: 'Batch No.' },
    { key: 'shadeNo', label: 'Shade / Dye Lot' },
    { key: 'designNo', label: 'Design No.' },
    { key: 'shadeCode', label: 'Colour / Shade' },
    { key: 'rack', label: 'Rack' },
    { key: 'location', label: 'Location' },
    { key: 'previousQuantity', label: 'Prev Qty', align: 'center' },
    { key: 'adjustedQuantity', label: 'Adjusted Qty', align: 'center' },
    { key: 'difference', label: 'Difference', align: 'center' },
    { key: 'reason', label: 'Reason' },
    { key: 'user', label: 'User' },
  ];

  const fetchData = async () => {
    const res = await reportsApi.getStockAdjustment();
    if (res.data?.data?.summary) {
      setSummary(res.data.data.summary);
      return res.data.data.data || [];
    }
    return res.data?.data || [];
  };

  const summaryCards = summary ? [
    { label: 'Total Adjustments', value: summary.totalAdjustments },
    { label: 'Positive Adjustments', value: summary.positiveAdjustments },
    { label: 'Negative Adjustments', value: summary.negativeAdjustments },
    { label: 'Net Adjustment Qty', value: summary.netAdjustmentValue, highlight: true },
  ] : [];

  return (
    <ReportLayout
      title="Stock Adjustment"
      subtitle="Track manual stock corrections"
      category="Inventory"
      columns={columns}
      fetchData={fetchData}
      filterFields={BATCH_REPORT_FILTERS}
      extraHeader={<InventoryReportHeader summaryCards={summaryCards} />}
    />
  );
}
