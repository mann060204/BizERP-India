'use client';
import { useState } from 'react';
import ReportLayout, { BATCH_REPORT_FILTERS, createRackLocationColumn } from '../../../../../components/reports/ReportLayout';
import ReportHeader from '../../../../../components/reports/ReportHeader';
import { reportsApi } from '../../../../../lib/erp-api';

export default function Page() {
  const [summary, setSummary] = useState<any>(null);

  const columns: any[] = [createRackLocationColumn('rack', 'warehouse', 'Rack / Location'),
    { key: 'item', label: 'Item' },
    { key: 'batchNo', label: 'Batch No.' },
    { key: 'shadeNo', label: 'Shade / Dye Lot' },
    { key: 'designNo', label: 'Design No.' },
    { key: 'shadeCode', label: 'Colour / Shade' },
    { key: 'quantity', label: 'Quantity', align: 'right' },
    { key: 'reserved', label: 'Reserved', align: 'right' },
    { key: 'available', label: 'Available', align: 'right' },
    { key: 'value', label: 'Value', align: 'right', format: (v: any) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format((v || 0)) },];

  const fetchData = async () => {
    const res = await reportsApi.getWarehouseWiseStock();
    if (res.data?.data?.summary) {
      setSummary(res.data.data.summary);
      return res.data.data.data || [];
    }
    return res.data?.data || [];
  };

  const summaryCards = summary ? [{ label: 'Warehouses', value: summary.warehousesCount || 0 },
    { label: 'Total Inventory', value: summary.totalInventory || 0, highlight: true },
    { label: 'Reserved Stock', value: summary.reservedStock || 0 },
    { label: 'Available Stock', value: summary.availableStock || 0 },] : [];

  return (
    <ReportLayout
      title="Warehouse Wise Stock"
      subtitle="Inventory visibility grouped by warehouse/location"
      category="Inventory"
      columns={columns}
      fetchData={fetchData}
      filterFields={BATCH_REPORT_FILTERS}
      extraHeader={<ReportHeader summaryCards={summaryCards} />}
    />
  );
}
