'use client';
import { useState } from 'react';
import ReportLayout, { BATCH_REPORT_FILTERS } from '../../../../../components/reports/ReportLayout';
import InventoryReportHeader from '../../../../../components/reports/InventoryReportHeader';
import { reportsApi } from '../../../../../lib/erp-api';

export default function Page() {
  const [summary, setSummary] = useState<any>(null);

  const columns: any[] = [
    { key: 'serialNumber', label: 'Batch / Serial No.' },
    { key: 'itemName', label: 'Item Name' },
    { key: 'shadeNo', label: 'Shade / Dye Lot' },
    { key: 'designNo', label: 'Design No.' },
    { key: 'shadeCode', label: 'Colour / Shade Code' },
    { key: 'rack', label: 'Rack' },
    { key: 'location', label: 'Location' },
    { key: 'currentStock', label: 'Stock', align: 'right', format: (v: any) => typeof v === 'number' ? Number(v.toFixed(3)) : v },
    { key: 'status', label: 'Status' },
    { key: 'purchaseDate', label: 'Added Date', format: (v: any) => v ? new Date(v).toLocaleDateString() : '-' },
    { key: 'warrantyExpiry', label: 'Expiry Date', format: (v: any) => v && v !== '-' ? new Date(v).toLocaleDateString() : '-' },
  ];

  const fetchData = async () => {
    const res = await reportsApi.getAvailableSerials();
    if (res.data?.data?.summary) {
      setSummary(res.data.data.summary);
      return res.data.data.data || [];
    }
    return res.data?.data || [];
  };

  const summaryCards = summary ? [
    { label: 'Total Serials', value: summary.totalSerials },
    { label: 'Available Serials', value: summary.availableSerials, highlight: true },
    { label: 'Sold Serials', value: summary.soldSerials },
    { label: 'Reserved Serials', value: summary.reservedSerials },
  ] : [];

  return (
    <ReportLayout
      title="Available Serials"
      subtitle="Track serial-controlled inventory"
      category="Inventory"
      columns={columns}
      fetchData={fetchData}
      filterFields={BATCH_REPORT_FILTERS}
      extraHeader={<InventoryReportHeader summaryCards={summaryCards} />}
    />
  );
}
