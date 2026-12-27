// @ts-nocheck
'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Topbar from '../../../../../components/layout/Topbar';
import { suppliersApi, productsApi, purchaseReturnsApi, purchasesApi, businessApi } from '../../../../../lib/erp-api';
import { ChevronDown, Loader2, Plus, ArrowRight, X, Edit, Trash2, Search, Save, Printer, RotateCcw, Calculator, Bell, Truck, Barcode , Pencil } from 'lucide-react';
import toast from 'react-hot-toast';
import QuickAddItemModal from '../../../../../components/modals/QuickAddItemModal';
import QuickAddSupplierModal from '../../../../../components/modals/QuickAddSupplierModal';
import InlineBatchSelect from '../../../../../components/shared/InlineBatchSelect';
import SerialReorderCell from '../../../../../components/shared/SerialReorderCell';
import { useLineItemReorder } from '../../../../../hooks/useLineItemReorder';

interface Supplier { _id: string; name: string; mobile?: string; gstin?: string; address?: string; }
interface Product { _id: string; name: string; purchaseReturnPrice: number; gstRate: number; hsnCode?: string; unit: string; mrp?: number;  description?: string; printDescription?: boolean; batches?: any[]; availableBatches?: any[]; enableTracking?: boolean; }
interface LineItem { 
  productId?: string; productName: string; hsnCode: string; batchId?: string; batchNo: string; tag: string; description: string;
  quantity: number; unit: string; rate: number; mrp: number; discount: number; discountAmount?: number; discountType?: 'percentage' | 'amount'; gstRate: number; cess: number;
  taxableAmount: number; cgst: number; sgst: number; igst: number; totalAmount: number; 
}

interface BatchConfig {
  productId: string;
  productName: string;
  batchNo: string;
  shadeNo?: string;
  designNo?: string;
  shadeCode?: string;
  rack?: string;
  location?: string;
  mrp: number;
  salePrice: number;
  minSalePrice: number;
  expiryDate: string;
}

const emptyBatchInput: BatchConfig = {
  productId: '',
  productName: '',
  batchNo: '',
  shadeNo: '',
  designNo: '',
  shadeCode: '',
  rack: '',
  location: '',
  mrp: 0,
  salePrice: 0,
  minSalePrice: 0,
  expiryDate: '',
};

const PAYMENT_MODES = ['Cash', 'UPI', 'NEFT', 'RTGS', 'Cheque', 'Credit'];
const STATES = ['Andhra Pradesh','Assam','Bihar','Chhattisgarh','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal'];

const round2 = (n: number) => Math.round(n * 100) / 100;

export default function NewpurchaseReturnPage() {
  const router = useRouter();


  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [units, setUnits] = useState<string[]>(['Nos', 'Kg', 'Ltr', 'Box', 'Pcs', 'Mtr']);

  const [activeTab, setActiveTab] = useState<'bill' | 'batches'>('bill');
  const [batches, setBatches] = useState<BatchConfig[]>([]);
  const [batchInput, setBatchInput] = useState<BatchConfig>({ ...emptyBatchInput });

  // Header State
  const [purchaseReturnType, setpurchaseReturnType] = useState('GST');
  const [billDate, setBillDate] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [supplierSearch, setSupplierSearch] = useState('');
  const [supplierSnapshot, setSupplierSnapshot] = useState<any>(null);
  const [showSupplierDD, setShowSupplierDD] = useState(false);
  const [showQuickAddSupplierModal, setShowQuickAddSupplierModal] = useState(false);
  const [showEditSupplierModal, setShowEditSupplierModal] = useState(false);
  const [showQuickAddModal, setShowQuickAddModal] = useState(false);
  const [paymentTerms, setPaymentTerms] = useState('');
  const [dueDate, setDueDate] = useState('');
  
  const [placeOfSupply, setPlaceOfSupply] = useState('Gujarat');
  const [billNumber, setBillNumber] = useState('');
  const [purchaseReturnOrderNo, setpurchaseReturnOrderNo] = useState('');
  const [purchaseReturnOrderDate, setpurchaseReturnOrderDate] = useState('');
  const [ewayBillNo, setEwayBillNo] = useState('');

  const [contactNo, setContactNo] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [supplierGstin, setSupplierGstin] = useState('');

  // Particulars (Input Row) State
  const [itemInput, setItemInput] = useState<LineItem>({
    productName: '', hsnCode: '', batchNo: '', tag: '', description: '',
    quantity: 1, unit: 'Nos', rate: 0, mrp: 0, discount: 0, discountAmount: 0, discountType: 'percentage', gstRate: 0, cess: 0,
    taxableAmount: 0, cgst: 0, sgst: 0, igst: 0, totalAmount: 0
  });
  const [itemSearch, setItemSearch] = useState('');
  const [showItemDD, setShowItemDD] = useState(false);
  const [itemIdentifierType, setItemIdentifierType] = useState<'tag' | 'code'>('tag');
  const [lastPrices, setLastPrices] = useState<any[]>([]);
  
  const [searchBillNo, setSearchBillNo] = useState('');
  const [isFetchingBill, setIsFetchingBill] = useState(false);


  // Main List
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const { moveItem, getDragRowProps, getDragRowClassName } = useLineItemReorder({ setLineItems });

  // Footer State
  const [showAdditionalDiscount, setShowAdditionalDiscount] = useState(false);
  const [additionalDiscount, setAdditionalDiscount] = useState(0);
  const [shippingCharge, setShippingCharge] = useState(0);
  const [shippingGstRate, setShippingGstRate] = useState(0);
  const [remarks, setRemarks] = useState('');
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [amountPaid, setAmountPaid] = useState(0);
  
  const [txnId, setTxnId] = useState('');

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [sRes, pRes, bRes] = await Promise.all([
          suppliersApi.list({ limit: 200 }),
          productsApi.list({ limit: 500 }),
          businessApi.getProfile()
        ]);
        setSuppliers(sRes.data.suppliers);
        setProducts(pRes.data.products);
        const bizUnits = bRes.data?.business?.units;
        if (bizUnits && bizUnits.length > 0) {
          setUnits(bizUnits);
          setItemInput(prev => ({ ...prev, unit: bizUnits[0] }));
        }
        const today = new Date().toISOString().split('T')[0];
        setBillDate(today);
        setDueDate(today);
      } catch (err) {
        toast.error('Failed to load data');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const filteredSuppliers = suppliers.filter(s => s?.name?.toLowerCase().includes(supplierSearch.toLowerCase()));
  const filteredProducts = products.filter(p => p?.name?.toLowerCase().includes(itemSearch.toLowerCase()));


  const fetchOriginalBill = async () => {
    if (!searchBillNo) return;
    setIsFetchingBill(true);
    try {
      const res = await purchasesApi.list({ billNumber: searchBillNo, limit: 1 });
      const purchases = res.data.purchases;
      if (!purchases || purchases.length === 0) {
        toast.error('Purchase bill not found');
        return;
      }
      const pb = purchases[0];
      
      // Populate supplier
      if (pb.supplierId) {
        const s = suppliers.find(x => x._id === pb.supplierId._id || x._id === pb.supplierId);
        if (s) pickSupplier(s);
      } else {
        setSupplierSearch(pb.supplierSnapshot?.name || 'Walk-in Supplier');
        setSupplierSnapshot(pb.supplierSnapshot);
        setSupplierId('');
      }
      
      setPlaceOfSupply(pb.isInterState ? 'Other' : 'Gujarat');
      
      // Populate line items
      const newItems = pb.lineItems.map((item: any) => ({
        ...item,
        productId: item.productId?._id || item.productId,
        productName: item.productName || item.name,
      }));
      setLineItems(newItems.map((item: any) => calculateItem(item)));
      
      toast.success('Original Purchase Bill Fetched');
    } catch (err) {
      toast.error('Failed to fetch purchase bill');
    } finally {
      setIsFetchingBill(false);
    }
  };

  const pickSupplier = (s: Supplier) => {
    setSupplierId(s._id);
    setSupplierSearch(s.name);
    setSupplierSnapshot(s);
    setContactNo(s.mobile || '');
    let addrStr = '';
    if (s.address) {
      if (typeof s.address === 'string') {
        addrStr = s.address;
      } else {
        const parts = [
          (s.address as any).street,
          (s.address as any).city,
          (s.address as any).state,
          (s.address as any).pinCode,
          (s.address as any).country
        ].filter(Boolean);
        addrStr = parts.join(', ');
      }
    }
    setSupplierAddress(addrStr);
    
    setSupplierGstin(s.gstin || '');
    setShowSupplierDD(false);
  };

  const pickProduct = async (p: Product) => {
    setItemInput(prev => ({
      ...prev,
      productId: p._id,
      productName: p.name,
      hsnCode: p.hsnCode || '',
      batchId: undefined,
      batchNo: '',
      rate: p.purchaseReturnPrice,
      mrp: p.mrp || p.purchaseReturnPrice,
      gstRate: p.gstRate,
      unit: p.unit,
      description: p.description || ''
    }));
    setItemSearch(p.name);
    setShowItemDD(false);
    
    if (supplierId) {
      try {
        const { data } = await purchasesApi.getLastPrices(supplierId, p._id);
        setLastPrices(data.prices || []);
      } catch (err) {
        setLastPrices([]);
      }
    } else {
      setLastPrices([]);
    }
  };

  // Determine if Inter-State based on placeOfSupply vs 'Gujarat' (assuming company state is Gujarat for now)
  const isInterState = placeOfSupply !== 'Gujarat';

  const calculateItem = (item: LineItem) => {
    const gross = item.quantity * item.rate;
    let discountAmt = item.discountAmount || 0;
    let discountPerc = item.discount || 0;
    
    if (item.discountType === 'amount') {
      discountPerc = gross > 0 ? (discountAmt / gross) * 100 : 0;
    } else {
      discountAmt = (gross * discountPerc) / 100;
    }
    
    const taxableAmount = round2(gross - discountAmt);
    const cgst = isInterState ? 0 : round2((taxableAmount * item.gstRate) / 2 / 100);
    const sgst = isInterState ? 0 : round2((taxableAmount * item.gstRate) / 2 / 100);
    const igst = isInterState ? round2((taxableAmount * item.gstRate) / 100) : 0;
    const cessAmt = round2((taxableAmount * item.cess) / 100);
    return { ...item, discount: round2(discountPerc), discountAmount: round2(discountAmt), taxableAmount, cgst, sgst, igst, totalAmount: round2(taxableAmount + cgst + sgst + igst + cessAmt) };
  };

  const addItem = () => {
    if (!itemInput.productName) { toast.error('Select an item first'); return; }
    const prod = products.find(p => p._id === itemInput.productId);
    const prodBatches = prod?.availableBatches || prod?.batches || [];
    if ((prod?.enableTracking || prodBatches.length > 0) && !itemInput.batchNo) {
      toast.error('Please select an active Batch No. from the dropdown');
      return;
    }
    const newItem = calculateItem(itemInput);
    setLineItems([...lineItems, newItem]);
    setItemInput({
      productName: '', hsnCode: '', batchNo: '', tag: '', description: '',
      quantity: 1, unit: 'Nos', rate: 0, mrp: 0, discount: 0, discountAmount: 0, discountType: 'percentage', gstRate: 0, cess: 0,
      taxableAmount: 0, cgst: 0, sgst: 0, igst: 0, totalAmount: 0
    });
    setItemSearch('');
  };

  const removeItem = (idx: number) => setLineItems(lineItems.filter((_, i) => i !== idx));
  const editItem = (idx: number) => {
    setItemInput(lineItems[idx]);
    setItemSearch(lineItems[idx].productName);
    setLineItems(lineItems.filter((_, i) => i !== idx));
  };

  // Totals
  const totalTaxableAmount = lineItems.reduce((s, i) => s + i.taxableAmount, 0);

  let shipCGST = 0;
  let shipSGST = 0;
  let shipIGST = 0;
  
  if (shippingCharge > 0 && shippingGstRate > 0 && purchaseReturnType !== 'Non-GST') {
    if (isInterState) {
      shipIGST = (shippingCharge * shippingGstRate) / 100;
    } else {
      shipCGST = (shippingCharge * shippingGstRate) / 2 / 100;
      shipSGST = (shippingCharge * shippingGstRate) / 2 / 100;
    }
  }

  const totalCGST = lineItems.reduce((s, i) => s + i.cgst, 0) + shipCGST;
  const totalSGST = lineItems.reduce((s, i) => s + i.sgst, 0) + shipSGST;
  const totalIGST = lineItems.reduce((s, i) => s + i.igst, 0) + shipIGST;
  
  const totalGST = totalCGST + totalSGST + totalIGST;
  const subtotal = round2(totalTaxableAmount + totalGST);
  const totalDiscount = lineItems.reduce((s, i) => s + ((i.quantity * i.rate) * i.discount / 100), 0);
  const grandTotal = round2(subtotal - additionalDiscount + shippingCharge);
  const balance = round2(grandTotal - amountPaid);

  const handleSave = async (saveStatus: 'draft' | 'received' | 'paid') => {
    if (!billNumber.trim()) { toast.error('Purchase Return No. is required'); return; }
    if (lineItems.length === 0) { toast.error('Add at least one item'); return; }
    setSaving(true);
    try {
      const payload = {
        purchaseReturnType,
        billNumber,
        billDate,
        dueDate,
        placeOfSupply,
        purchaseReturnOrderNo,
        purchaseReturnOrderDate: purchaseReturnOrderDate ? purchaseReturnOrderDate : undefined,
        paymentTerms,
        ewayBillNo,
        supplierId: supplierId || undefined,
        supplierSnapshot: supplierSnapshot ? {
          name: supplierSnapshot?.name,
          mobile: contactNo,
          gstin: supplierGstin,
          address: supplierAddress
        } : { name: supplierSearch || 'Cash Supplier' },
        isInterState,
        lineItems,
        batches: lineItems.filter(i => i.batchNo).map(i => ({ productId: i.productId, batchNo: i.batchNo, mrp: i.mrp })),

        batches,
        subtotal,
        totalDiscount,
        totalTaxableAmount,
        totalCGST,
        totalSGST,
        totalIGST,
        totalGST,
        grandTotal,
        shippingCharge,
        shippingGstRate,
        additionalDiscount,
        amountPaid,
        paymentMode,
        txnId,
        notes: remarks,
        status: saveStatus === 'paid' ? 'paid' : amountPaid > 0 ? 'partial' : saveStatus,
      };
      await purchaseReturnsApi.create(payload);
      toast.success(`Purchase Return ${billNumber} Recorded!`);
      router.push('/dashboard/purchases/returns');
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to save Purchase Return');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex h-screen items-center justify-center bg-slate-50"><Loader2 className="w-10 h-10 animate-spin text-slate-900" /></div>;

  return (
    <div className="flex flex-col h-screen bg-slate-50 text-slate-900 font-sans overflow-hidden">
      <Topbar title="NEW Purchase Return" />

      {/* Tabs */}
      <div className="flex px-4 pt-2 border-b border-slate-200 bg-[#F1F5F9] gap-1">
         <div onClick={() => setActiveTab('bill')} className={`px-4 py-2 text-xs font-semibold cursor-pointer ${activeTab === 'bill' ? 'bg-[#F1F5F9] border border-b-0 border-slate-200 rounded-t text-slate-900' : 'text-slate-600 hover:text-slate-900 border border-transparent'}`}>Purchase Return</div>
         <div onClick={() => setActiveTab('batches')} className={`px-4 py-2 text-xs font-semibold cursor-pointer ${activeTab === 'batches' ? 'bg-white border-t-2 border-t-red-500 border-l border-r border-slate-200 rounded-t text-slate-900' : 'text-slate-600 hover:text-slate-900 border border-transparent'}`}>Batch Numbers</div>
      </div>

      <main className="flex-1 overflow-y-auto p-1 space-y-1 pb-14 bg-slate-50">
        
        {activeTab === 'bill' ? (
          <>
        <div className="erp-container">
          <div className="erp-header py-1 text-xs">Purchase Return information</div>
          <div className="p-2 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3">
            {/* Row 1 */}
            <div>
              <label className="erp-label block mb-1">Return Type <span className="text-red-500">*</span></label>
              <select value={purchaseReturnType} onChange={e => setpurchaseReturnType(e.target.value)} className="erp-input w-full">
                <option>GST</option>
                <option value="Non-GST">Non-GST</option>
                <option>Bill of Supply</option>
              </select>
            </div>
            <div>
              <label className="erp-label block mb-1">Date</label>
              <input type="date" value={billDate} onChange={e => setBillDate(e.target.value)} className="erp-input w-full" />
            </div>
            <div>
              <div className="flex justify-between items-center mb-1">
                 <label className="erp-label block">Supplier Name <span className="text-red-500">*</span></label>
                 <div className="flex gap-2">
                   {supplierId && supplierSnapshot && (
                     <span onClick={() => setShowEditSupplierModal(true)} className="text-[10px] text-blue-600 hover:text-blue-800 cursor-pointer underline flex items-center"><Edit className="w-3 h-3 mr-0.5" /> Edit</span>
                   )}
                   <span onClick={() => setShowQuickAddSupplierModal(true)} className="text-[10px] text-blue-600 hover:text-blue-800 cursor-pointer underline flex items-center"><Plus className="w-3 h-3 mr-0.5" /> Add</span>
                 </div>
              </div>
              <div className="relative">
                <div className="flex w-full relative">
                  <input value={supplierSearch} onChange={e => { setSupplierSearch(e.target.value); setShowSupplierDD(true); }} onFocus={() => setShowSupplierDD(true)} className="erp-input w-full pr-8" placeholder="Select or type..." />
                  <button type="button" onClick={() => setShowSupplierDD(!showSupplierDD)} className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-600 bg-white px-1">
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
                {showSupplierDD && filteredSuppliers.length > 0 && (
                  <div className="absolute top-full left-0 right-0 bg-white border border-slate-200 z-50 max-h-40 overflow-y-auto shadow-2xl">
                    {filteredSuppliers.map(s => (
                      <div key={s._id} onClick={() => pickSupplier(s)} className="px-2 py-1 text-xs hover:bg-slate-100 cursor-pointer border-b border-slate-200">
                        {s.name}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Row 2 */}
            <div>
              <label className="erp-label block mb-1">Place of Supply <span className="text-red-500">*</span></label>
              <select value={placeOfSupply} onChange={e => setPlaceOfSupply(e.target.value)} className="erp-input w-full">
                {STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="erp-label block mb-1">Return Bill No. <span className="text-red-500">*</span></label>
              <input value={billNumber} onChange={e => setBillNumber(e.target.value)} className="erp-input w-full" />
            </div>
            <div>
              <label className="erp-label block mb-1">Purchase Bill No.</label>
              <div className="flex w-full">
                <input value={searchBillNo} onChange={e => setSearchBillNo(e.target.value)} placeholder="Original Bill No" className="erp-input w-full rounded-r-none" />
                <button onClick={fetchOriginalBill} disabled={isFetchingBill || !searchBillNo} className="bg-blue-600 hover:bg-blue-700 text-white px-3 border border-blue-600 rounded-r flex items-center justify-center transition disabled:opacity-50">
                  {isFetchingBill ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Fetch'}
                </button>
              </div>
            </div>

            {/* Hidden / Extra fields moved to a details block or bottom */}
            <div className="col-span-3 grid grid-cols-5 gap-x-2 gap-y-1 mt-2 p-2 bg-slate-50 border border-slate-200 rounded">
              <div>
                <label className="erp-label block mb-1 text-[10px]">Payment Terms</label>
                <input list="paymentTermsOptions" value={paymentTerms} onChange={e => setPaymentTerms(e.target.value)} className="erp-input w-full text-xs" />
              </div>
              <div>
                <label className="erp-label block mb-1 text-[10px]">Due Date</label>
                <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="erp-input w-full text-xs" />
              </div>
              <div>
                <label className="erp-label block mb-1 text-[10px]">Order No.</label>
                <input value={purchaseReturnOrderNo} onChange={e => setpurchaseReturnOrderNo(e.target.value)} className="erp-input w-full text-xs" />
              </div>
              <div>
                <label className="erp-label block mb-1 text-[10px]">Order Date</label>
                <input type="date" value={purchaseReturnOrderDate} onChange={e => setpurchaseReturnOrderDate(e.target.value)} className="erp-input w-full text-xs" />
              </div>
              <div>
                <label className="erp-label block mb-1 text-[10px]">E-Way Bill No.</label>
                <input value={ewayBillNo} onChange={e => setEwayBillNo(e.target.value)} className="erp-input w-full text-xs" />
              </div>
            </div>
          </div>
        </div>

        <div className="erp-container">
          <div className="erp-header py-1 text-xs flex justify-between items-center">
            <span>Particulars</span>
          </div>
          <div className="p-1.5 space-y-1">
            <div className="grid grid-cols-[1fr_2fr_0.8fr_0.8fr_1fr_0.8fr_0.8fr_0.8fr_1fr_auto] gap-2 items-end">
              <div>
                <label className="erp-label block mb-1">Batch No.</label>
                {itemInput.productId ? (() => {
                  const prod = products.find(p => p._id === itemInput.productId);
                  const avail = prod?.availableBatches || prod?.batches || [];
                  return (
                    <InlineBatchSelect
                      availableBatches={avail}
                      selectedBatchNo={itemInput.batchNo}
                      unit={itemInput.unit}
                      item={prod}
                      placeholder="-- Select Batch --"
                      onChange={(bNo, bObj) => setItemInput(prev => ({
                        ...prev,
                        batchId: bObj?._id || undefined,
                        batchNo: bNo,
                      }))}
                    />
                  );
                })() : (
                  <input disabled value="" className="erp-input w-full bg-slate-100 text-slate-400" placeholder="Select item first" />
                )}
              </div>
              <div>
                <div className="flex justify-between items-center mb-1">
                   <label className="erp-label block">Item Name <span className="text-red-500">*</span></label>
                   <span onClick={() => setShowQuickAddModal(true)} className="text-[10px] text-primary hover:text-blue-400 cursor-pointer underline">Add Item</span>
                </div>
                <div className="relative">
                  <div className="flex w-full relative">
                    <input value={itemSearch} onChange={e => { setItemSearch(e.target.value); setShowItemDD(true); }} onFocus={() => setShowItemDD(true)} className="erp-input w-full pr-8" placeholder="Select item..." />
                    <button type="button" onClick={() => setShowItemDD(!showItemDD)} className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-600 bg-white px-1">
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>
                  {showItemDD && filteredProducts.length > 0 && (
                    <div className="absolute top-full left-0 right-0 bg-white border border-slate-200 z-50 max-h-40 overflow-y-auto shadow-2xl">
                      {filteredProducts.map(p => (
                        <div key={p._id} onClick={() => pickProduct(p)} className="px-2 py-1 text-xs hover:bg-slate-100 cursor-pointer border-b border-slate-200 flex justify-between">
                          <span>{p.name}</span>
                          <span className="text-slate-600">₹{p.purchaseReturnPrice}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div>
                <label className="erp-label block mb-1">Unit <span className="text-red-500">*</span></label>
                <select value={itemInput.unit} onChange={e => setItemInput({...itemInput, unit: e.target.value})} className="erp-input w-full uppercase">
                  {units.map(u => <option key={u} value={u}>{u.toUpperCase()}</option>)}
                </select>
              </div>
              <div>
                <label className="erp-label block mb-1">Quantity <span className="text-red-500">*</span></label>
                <input type="number" value={itemInput.quantity === 0 ? '' : itemInput.quantity} step="0.001" onChange={e => setItemInput({...itemInput, quantity: parseFloat(e.target.value) || 0})} className="erp-input w-full" />
              </div>
              <div>
                <label className="erp-label block mb-1">Return Price <span className="text-red-500">*</span></label>
                <div className="flex">
                   <span className="bg-slate-100 px-2 py-1 text-xs border border-slate-200 border-r-0 flex items-center">₹</span>
                   <input type="number" value={itemInput.rate === 0 ? '' : itemInput.rate} onChange={e => setItemInput({...itemInput, rate: parseFloat(e.target.value) || 0})} className="erp-input w-full rounded-none" />
                </div>
              </div>
                            <div>
                <label className="erp-label block mb-1">Discount</label>
                <div className="flex">
                  <input 
                    type="number" 
                    value={itemInput.discountType === 'percentage' ? (itemInput.discount === 0 ? '' : itemInput.discount) : (itemInput.discountAmount === 0 ? '' : itemInput.discountAmount)} 
                    onChange={e => {
                      const val = parseFloat(e.target.value) || 0;
                      if(itemInput.discountType === 'percentage') {
                        setItemInput({...itemInput, discount: val, discountAmount: 0});
                      } else {
                        setItemInput({...itemInput, discountAmount: val, discount: 0});
                      }
                    }} 
                    className="erp-input w-full rounded-none" 
                  />
                  <select 
                    value={itemInput.discountType || 'percentage'} 
                    onChange={e => setItemInput({...itemInput, discountType: e.target.value as 'percentage' | 'amount', discount: 0, discountAmount: 0})} 
                    className="erp-input rounded-l-none bg-slate-100 px-1 border-l-0 text-xs w-12 cursor-pointer outline-none focus:ring-0">
                    <option value="percentage">%</option>
                    <option value="amount">₹</option>
                  </select>
                </div>
              </div>
                            {purchaseReturnType !== 'Non-GST' && (
                <>
                  <div>
                    <label className="erp-label block mb-1">Tax (%)</label>
                    <input type="number" value={itemInput.gstRate === 0 ? '' : itemInput.gstRate} onChange={e => setItemInput({...itemInput, gstRate: parseFloat(e.target.value) || 0}) } className="erp-input w-full" />
                  </div>
                  <div>
                    <label className="erp-label block mb-1">Cess (%)</label>
                    <input type="number" value={itemInput.cess === 0 ? '' : itemInput.cess} onChange={e => setItemInput({...itemInput, cess: parseFloat(e.target.value) || 0}) } className="erp-input w-full" />
                  </div>
                </>
              )}
              <div>
                <label className="erp-label block mb-1">Amount <span className="text-red-500">*</span></label>
                <div className="flex">
                   <span className="bg-slate-100 px-2 py-1 text-xs border border-slate-200 border-r-0 flex items-center">₹</span>
                   <div className="erp-input w-full rounded-none bg-white flex items-center">{calculateItem(itemInput).totalAmount > 0 ? calculateItem(itemInput).totalAmount.toFixed(2) : ''}</div>
                </div>
              </div>
              <div className="flex items-center justify-center pb-[2px]">
                 <button onClick={addItem} className="bg-slate-900 hover:bg-slate-800 text-white p-1 rounded-sm w-7 h-7 flex items-center justify-center transition">
                   <Plus className="w-5 h-5" />
                 </button>
              </div>
            </div>
            
            <div className="grid grid-cols-[1fr_8fr] gap-2 items-center pt-1">
               <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1 text-[11px] cursor-pointer">
                    <input type="radio" checked={itemIdentifierType === 'tag'} onChange={() => setItemIdentifierType('tag')} className="accent-blue-600" /> Item Tag
                  </label>
                  <label className="flex items-center gap-1 text-[11px] cursor-pointer">
                    <input type="radio" checked={itemIdentifierType === 'code'} onChange={() => setItemIdentifierType('code')} className="accent-blue-600" /> Item Code
                  </label>
               </div>
               <div>
                 <input value={itemInput.description} onChange={e => setItemInput({...itemInput, description: e.target.value})} className="erp-input w-full" placeholder="Item Description" />
               </div>
            </div>
          </div>
        </div>

        <div className="erp-container flex-1 overflow-hidden flex flex-col min-h-[150px]">
           <div className={`grid ${ purchaseReturnType !== 'Non-GST' ? 'grid-cols-13' : 'grid-cols-10' } bg-[#F1F5F9] text-slate-600 text-[10px] font-bold uppercase tracking-wider sticky top-0 z-10 border-b border-slate-200`}>
             <div className="border-r border-slate-200 px-2 py-1.5 text-center">S. No.</div>
             <div className="border-r border-slate-200 px-2 py-1.5 text-center">Item Name</div>
             <div className="border-r border-slate-200 px-2 py-1.5 text-center">Quantity</div>
             <div className="border-r border-slate-200 px-2 py-1.5 text-center">Unit</div>
             <div className="border-r border-slate-200 px-2 py-1.5 text-center">Price/Unit</div>
             <div className="border-r border-slate-200 px-2 py-1.5 text-center">Discount</div>
             {purchaseReturnType !== 'Non-GST' && (
                <>
                  <div className="border-r border-slate-200 px-2 py-1.5 text-center">Tax (%)</div>
                  <div className="border-r border-slate-200 px-2 py-1.5 text-center">CGST</div>
                  <div className="border-r border-slate-200 px-2 py-1.5 text-center">SGST</div>
                  <div className="border-r border-slate-200 px-2 py-1.5 text-center">IGST</div>
                  <div className="border-r border-slate-200 px-2 py-1.5 text-center">Cess (%)</div>
                </>
             )}
             <div className=" px-2 py-1.5 text-center">Amount</div>
           </div>
           
           <div className="flex-1 overflow-y-auto bg-white">
              {lineItems.length === 0 ? (
                <div className="p-10 text-center text-slate-400 italic text-sm">No items added yet.</div>
              ) : (
                lineItems.map((item, idx) => (
                  <div
                    key={idx}
                    {...getDragRowProps(idx)}
                    className={`grid ${ purchaseReturnType !== 'Non-GST' ? 'grid-cols-13' : 'grid-cols-10' } hover:bg-slate-50 border-b border-slate-100 text-[11px] group ${getDragRowClassName(idx)}`}
                  >
                    <div className="border-r border-slate-100 px-1 py-1.5 text-center text-slate-600">
                      <SerialReorderCell
                        index={idx}
                        total={lineItems.length}
                        onMoveUp={() => moveItem(idx, idx - 1)}
                        onMoveDown={() => moveItem(idx, idx + 1)}
                      />
                    </div>
                    <div className="border-r border-slate-100 px-2 py-1.5 font-medium text-slate-900">
                      {item.productName}
                      {item.tag && <span className="ml-2 text-[9px] bg-slate-200 px-1 rounded text-slate-600">{item.tag}</span>}
                      {item.batchNo && <span className="ml-1.5 text-[9px] text-slate-500 border border-slate-200 rounded px-1">Batch: {item.batchNo}</span>}
                      {item.description && (
                        <div className="text-[10px] text-slate-500 font-normal truncate mt-0.5" title={item.description}>
                          {item.description}
                        </div>
                      )}
                    </div>
                    <div className="border-r border-slate-100 px-2 py-1.5 text-center">{item.quantity}</div>
                    <div className="border-r border-slate-100 px-2 py-1.5 text-center">{item.unit}</div>
                    <div className="border-r border-slate-100 px-2 py-1.5 text-right">₹{(item.rate || 0).toFixed(3)}</div>
                    <div className="border-r border-slate-100 px-2 py-1.5 text-center text-red-500">
                      {item.discountType === 'percentage' && item.discount > 0 ? `${item.discount}%` : ''}
                      {item.discountType === 'amount' && item.discountAmount > 0 ? `₹${item.discountAmount.toFixed(2)}` : ''}
                    </div>
                    {purchaseReturnType !== 'Non-GST' && (
                        <>
                          <div className="border-r border-slate-100 px-2 py-1.5 text-center">{item.gstRate}</div>
                          <div className="border-r border-slate-100 px-2 py-1.5 text-right">{item.cgst > 0 ? item.cgst.toFixed(2) : '-'}</div>
                          <div className="border-r border-slate-100 px-2 py-1.5 text-right">{item.sgst > 0 ? item.sgst.toFixed(2) : '-'}</div>
                          <div className="border-r border-slate-100 px-2 py-1.5 text-right">{item.igst > 0 ? item.igst.toFixed(2) : '-'}</div>
                          <div className="border-r border-slate-100 px-2 py-1.5 text-center">{item.cess || ''}</div>
                        </>
                    )}
                    <div className=" px-2 py-1.5 text-right font-medium flex justify-between items-center">
                      <span>₹{item.totalAmount.toFixed(2)}</span>
                      <button onClick={() => editItem(idx)} className="opacity-0 group-hover:opacity-100 p-0.5 text-blue-400 hover:text-blue-500 transition"><Pencil className="w-3.5 h-3.5" /></button>
                      <button onClick={() => removeItem(idx)} className="opacity-0 group-hover:opacity-100 p-0.5 text-red-500 hover:text-red-400 transition"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                ))
              )}
           </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-1">
           <div className="col-span-1 space-y-2">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input type="checkbox" checked={showAdditionalDiscount} onChange={e => setShowAdditionalDiscount(e.target.checked)} className="accent-blue-600" />
                <span className="text-slate-700">Add'l Discount</span>
              </label>
              {showAdditionalDiscount && (
                <div className="flex">
                   <span className="bg-slate-100 px-2 py-1 text-xs border border-slate-200 border-r-0 flex items-center">₹</span>
                   <input type="number" value={additionalDiscount === 0 ? '' : additionalDiscount} onChange={e => setAdditionalDiscount(parseFloat(e.target.value) || 0)} className="erp-input w-full rounded-none" />
                </div>
              )}

              {lastPrices.length > 0 && (
                <div className="mt-4 w-full p-2 bg-blue-50 border border-blue-100 rounded text-[10px] text-blue-800">
                  <p className="font-bold mb-1 border-b border-blue-200 pb-1">Last 5 Returns ({itemInput.productName})</p>
                  {lastPrices.map((lp, idx) => (
                    <div key={idx} className="flex justify-between border-b border-blue-200/50 last:border-0 py-1">
                      <span>{new Date(lp.date).toLocaleDateString('en-GB')}</span>
                      <span>{lp.billNumber}</span>
                      <span className="font-medium text-sm">₹{lp.rate}</span>
                    </div>
                  ))}
                </div>
              )}
           </div>

           <div className="col-span-1">
              <div className="erp-container border-slate-200">
                <div className="erp-header bg-transparent border-none py-1">Remarks (Private Use)</div>
                <textarea value={remarks} onChange={e => setRemarks(e.target.value)} className="erp-input w-full min-h-[80px] resize-y border-none border-t border-slate-200" />
              </div>
           </div>

           <div className="col-span-1">
              <div className="erp-container border-slate-200">
                <div className="erp-header bg-transparent border-none py-1">Payments</div>
                <div className="p-2 space-y-2 border-t border-slate-200">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-600 w-12">Mode</span>
                    <select value={paymentMode} onChange={e => setPaymentMode(e.target.value)} className="erp-input flex-1">
                      {PAYMENT_MODES.map(m => <option key={m}>{m}</option>)}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-600 w-12">Txn. ID</span>
                    <input value={txnId} onChange={e => setTxnId(e.target.value)} className="erp-input flex-1" />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-600 w-12">Amount</span>
                    <div className="flex flex-1">
                       <span className="bg-slate-100 px-2 py-1 text-[10px] border border-slate-200 border-r-0 flex items-center">₹</span>
                       <input type="number" value={amountPaid === 0 ? '' : amountPaid} onChange={e => setAmountPaid(parseFloat(e.target.value) || 0)} className="erp-input w-full rounded-none" />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-600 w-12">Balance</span>
                    <div className="flex flex-1">
                       <span className="bg-slate-100 px-2 py-1 text-[10px] border border-slate-200 border-r-0 flex items-center">₹</span>
                       <div className="erp-input w-full rounded-none bg-white flex items-center">{balance.toFixed(2)}</div>
                    </div>
                  </div>
                </div>
              </div>
           </div>

           <div className="col-span-1">
              <div className="erp-container border-slate-200 h-full flex flex-col p-3 space-y-2">
                 <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                   <span className="text-xs font-bold text-slate-600">Sub Total</span>
                   <span className="text-sm font-bold text-slate-800">₹ {subtotal.toFixed(2)}</span>
                 </div>
                 <div className="flex justify-between items-center py-2 border-b border-slate-100">
                   <span className="text-[10px] text-slate-500 font-medium uppercase">Shipping / GST%</span>
                   <div className="flex gap-2">
                     <input type="number" value={shippingCharge === 0 ? '' : shippingCharge} onChange={e => setShippingCharge(parseFloat(e.target.value) || 0)} className="erp-input w-20 text-right" placeholder="Amt" />
                     <input type="number" value={shippingGstRate === 0 ? '' : shippingGstRate} onChange={e => setShippingGstRate(parseFloat(e.target.value) || 0)} className="erp-input w-16 text-right" placeholder="GST %" />
                   </div>
                 </div>
                 <div className="flex justify-between items-center pt-2">
                   <span className="text-xs font-bold text-slate-800 uppercase">Total Amount</span>
                   <span className="text-base font-bold text-slate-900">₹ {grandTotal.toFixed(2)}</span>
                 </div>
              </div>
           </div>
        </div>
          </>
        ) : (
          <div className="erp-container h-full flex flex-col">
            <div className="erp-header py-1 text-xs">Add batch number</div>
            <div className="p-2 grid grid-cols-2 md:grid-cols-6 gap-2 items-end border-b border-slate-200 bg-white">
              <div className="col-span-1">
                 <label className="erp-label block mb-1">Item Name</label>
                 <select 
                    value={batchInput.productId} 
                    onChange={e => {
                       const pName = e.target.options[e.target.selectedIndex].text;
                       const existingBatch = lineItems.find(l => l.productId === e.target.value)?.batchNo || '';
                       const prod: any = products.find(p => p._id === e.target.value);
                       setBatchInput({
                         ...batchInput,
                         productId: e.target.value,
                         productName: pName,
                         batchNo: existingBatch,
                         designNo: prod?.designNo || '',
                         shadeCode: prod?.shadeCode || '',
                         location: prod?.location || '',
                         mrp: prod?.mrp || 0,
                         salePrice: prod?.sellingPrice || 0,
                       });
                    }} 
                    className="erp-input w-full"
                 >
                   <option value="">Select</option>
                   {Array.from(new Set(lineItems.filter(l => !!l.productId).map(l => l.productId))).map(pid => {
                      const item = lineItems.find(l => l.productId === pid);
                      return item && <option key={pid} value={pid}>{item.productName}</option>;
                   })}
                 </select>
              </div>
              <div className="col-span-1">
                 <label className="erp-label block mb-1">Batch No.</label>
                 <input value={batchInput.batchNo} onChange={e => setBatchInput({...batchInput, batchNo: e.target.value})} className="erp-input w-full" placeholder="||||||" />
              </div>
              <div className="col-span-1">
                 <label className="erp-label block mb-1">Shade / Dye Lot No.</label>
                 <input value={batchInput.shadeNo || ''} onChange={e => setBatchInput({...batchInput, shadeNo: e.target.value})} className="erp-input w-full" placeholder="Lot-A1" />
              </div>
              <div className="col-span-1">
                 <label className="erp-label block mb-1">Design No. (D.No.)</label>
                 <input value={batchInput.designNo || ''} onChange={e => setBatchInput({...batchInput, designNo: e.target.value})} className="erp-input w-full" placeholder="D-1045" />
              </div>
              <div className="col-span-1">
                 <label className="erp-label block mb-1">Colour / Shade Code</label>
                 <input value={batchInput.shadeCode || ''} onChange={e => setBatchInput({...batchInput, shadeCode: e.target.value})} className="erp-input w-full" placeholder="Beige - 402" />
              </div>
              <div className="col-span-1">
                 <label className="erp-label block mb-1">Rack</label>
                 <input value={batchInput.rack || ''} onChange={e => setBatchInput({...batchInput, rack: e.target.value})} className="erp-input w-full" placeholder="Rack A-03" />
              </div>
              <div className="col-span-1">
                 <label className="erp-label block mb-1">Location</label>
                 <input value={batchInput.location || ''} onChange={e => setBatchInput({...batchInput, location: e.target.value})} className="erp-input w-full" placeholder="Godown 1" />
              </div>
              <div className="col-span-1">
                 <label className="erp-label block mb-1">M.R.P.</label>
                 <div className="flex">
                    <span className="bg-slate-100 px-2 py-1 text-xs border border-slate-200 border-r-0 flex items-center">₹</span>
                    <input type="number" value={batchInput.mrp || ''} onChange={e => setBatchInput({...batchInput, mrp: parseFloat(e.target.value) || 0})} className="erp-input w-full rounded-none" />
                 </div>
              </div>
              <div className="col-span-1">
                 <label className="erp-label block mb-1">Sale Price</label>
                 <div className="flex">
                    <span className="bg-slate-100 px-2 py-1 text-xs border border-slate-200 border-r-0 flex items-center">₹</span>
                    <input type="number" value={batchInput.salePrice || ''} onChange={e => setBatchInput({...batchInput, salePrice: parseFloat(e.target.value) || 0})} className="erp-input w-full rounded-none" />
                 </div>
              </div>
              <div className="col-span-1">
                 <label className="erp-label block mb-1">Min. Sale Price</label>
                 <div className="flex">
                    <span className="bg-slate-100 px-2 py-1 text-xs border border-slate-200 border-r-0 flex items-center">₹</span>
                    <input type="number" value={batchInput.minSalePrice || ''} onChange={e => setBatchInput({...batchInput, minSalePrice: parseFloat(e.target.value) || 0})} className="erp-input w-full rounded-none" />
                 </div>
              </div>
              <div className="col-span-1">
                 <label className="erp-label block mb-1">Expiry Date</label>
                 {batchInput.expiryDate ? (
                   <input type="date" value={batchInput.expiryDate} onChange={e => setBatchInput({...batchInput, expiryDate: e.target.value})} className="erp-input w-full text-[10px] p-1" />
                 ) : (
                   <button type="button" onClick={() => setBatchInput({...batchInput, expiryDate: new Date().toISOString().split('T')[0]})} className="w-full bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-[10px] py-1.5 rounded transition">Set Expiry Date</button>
                 )}
              </div>
              <div className="col-span-1 flex gap-2">
                 <button type="button" onClick={() => {
                    if(!batchInput.productId || !batchInput.batchNo) { toast.error("Select item and enter Batch No"); return; }
                    setBatches([...batches.filter(b => !(b.productId === batchInput.productId && b.batchNo === batchInput.batchNo)), batchInput]);
                    setBatchInput({ ...emptyBatchInput });
                 }} className="bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded text-xs flex items-center gap-1 transition"><Save className="w-3.5 h-3.5" /> Save</button>
                 <button type="button" onClick={() => setBatchInput({ ...emptyBatchInput })} className="bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded text-xs flex items-center gap-1 transition"><RotateCcw className="w-3.5 h-3.5" /> Reset</button>
              </div>
            </div>

            <div className="erp-header py-1 text-xs border-t-0 bg-transparent text-slate-500 font-medium ml-1 mt-1">Existing batch number(s)</div>
            <div className="flex-1 overflow-y-auto bg-slate-50 p-2">
               {batches.length === 0 ? (
                 <div className="flex flex-col items-center justify-center h-[200px] text-slate-400 opacity-50">
                    <Search className="w-16 h-16 mb-2 text-slate-400 opacity-80" />
                    <span className="text-sm">No batches added yet</span>
                 </div>
               ) : (
                 <div className="erp-table-scroll overflow-auto max-h-[45vh] relative w-full border border-slate-200 rounded bg-white shadow-sm">
                 <table className="w-full text-left border-collapse bg-white">
                   <thead>
                     <tr className="bg-[#F1F5F9] text-slate-700 text-[10px] uppercase">
                       <th className="p-2 border border-slate-200 w-[160px] min-w-[160px] sticky top-0 md:left-0 z-30 bg-[#F1F5F9]">Item Name</th>
                       <th className="p-2 border border-slate-200 w-[130px] min-w-[130px] sticky top-0 md:left-[160px] z-30 bg-[#F1F5F9] md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]">Batch No</th>
                       <th className="p-2 border border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#F1F5F9]">Shade / Dye Lot</th>
                       <th className="p-2 border border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#F1F5F9]">Design No.</th>
                       <th className="p-2 border border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#F1F5F9]">Colour / Shade</th>
                       <th className="p-2 border border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#F1F5F9]">Rack / Location</th>
                       <th className="p-2 border border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#F1F5F9]">M.R.P.</th>
                       <th className="p-2 border border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#F1F5F9]">Sale Price</th>
                       <th className="p-2 border border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#F1F5F9]">Min. Sale Price</th>
                       <th className="p-2 border border-slate-200 whitespace-nowrap sticky top-0 z-20 bg-[#F1F5F9]">Expiry</th>
                       <th className="p-2 border border-slate-200 w-10 sticky top-0 md:right-0 z-30 bg-[#F1F5F9] md:shadow-[-3px_0_6px_-2px_rgba(15,23,42,0.06)]"></th>
                     </tr>
                   </thead>
                   <tbody>
                     {batches.map((b, i) => (
                       <tr key={i} className="group text-xs hover:bg-slate-50">
                         <td className="p-2 border border-slate-200 text-slate-800 w-[160px] min-w-[160px] md:sticky md:left-0 z-10 bg-white group-hover:bg-slate-50">{b.productName}</td>
                         <td className="p-2 border border-slate-200 font-medium text-slate-900 w-[130px] min-w-[130px] md:sticky md:left-[160px] z-10 bg-white group-hover:bg-slate-50 md:shadow-[3px_0_6px_-2px_rgba(15,23,42,0.08)]">{b.batchNo}</td>
                         <td className="p-2 border border-slate-200 text-slate-700 whitespace-nowrap">{b.shadeNo || '-'}</td>
                         <td className="p-2 border border-slate-200 text-slate-700 whitespace-nowrap">{b.designNo || '-'}</td>
                         <td className="p-2 border border-slate-200 text-slate-700 whitespace-nowrap">{b.shadeCode || '-'}</td>
                         <td className="p-2 border border-slate-200 text-slate-700 whitespace-nowrap">
                           {b.rack || b.location ? [b.rack, b.location].filter(Boolean).join(' / ') : '-'}
                         </td>
                         <td className="p-2 border border-slate-200 whitespace-nowrap">₹{(b.mrp || 0).toFixed(2)}</td>
                         <td className="p-2 border border-slate-200 whitespace-nowrap">₹{(b.salePrice || 0).toFixed(2)}</td>
                         <td className="p-2 border border-slate-200 whitespace-nowrap">₹{(b.minSalePrice || 0).toFixed(2)}</td>
                         <td className="p-2 border border-slate-200 text-slate-600 whitespace-nowrap">{b.expiryDate || '-'}</td>
                         <td className="p-2 border border-slate-200 text-center md:sticky md:right-0 z-10 bg-white group-hover:bg-slate-50 md:shadow-[-3px_0_6px_-2px_rgba(15,23,42,0.06)]">
                            <button onClick={() => setBatches(batches.filter((_, idx) => idx !== i))} className="text-red-500 hover:text-red-700 p-1 bg-red-50 rounded"><Trash2 className="w-3.5 h-3.5" /></button>
                         </td>
                       </tr>
                     ))}
                   </tbody>
                 </table>
                 </div>
               )}
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      {showQuickAddSupplierModal && (
        <QuickAddSupplierModal 
          onClose={() => setShowQuickAddSupplierModal(false)}
          onAdded={(s) => {
            setSuppliers([s, ...suppliers]);
            pickSupplier(s);
            setShowQuickAddSupplierModal(false);
          }}
        />
      )}

      {showEditSupplierModal && supplierSnapshot && (
        <QuickAddSupplierModal 
          supplierToEdit={suppliers.find((sup: any) => sup._id === supplierId) || { ...supplierSnapshot, _id: supplierId }}
          onClose={() => setShowEditSupplierModal(false)}
          onAdded={(s) => {
            setSuppliers(suppliers.map(sup => sup._id === s._id ? s : sup));
            pickSupplier(s);
            setShowEditSupplierModal(false);
          }}
        />
      )}
      {showQuickAddModal && (
        <QuickAddItemModal 
          onClose={() => setShowQuickAddModal(false)}
          onAdded={(newProduct: any) => {
            setProducts([...products, newProduct]);
            setShowQuickAddModal(false);
            pickProduct(newProduct);
          }}
        />
      )}

      {/* Bottom Toolbar */}
      <footer className="fixed bottom-0 left-0 right-0 h-12 bg-[#F1F5F9] border-t border-slate-200 flex items-center justify-between px-4 z-50">
          <div className="flex gap-4"></div>
          <div className="flex items-center gap-4">
            <button onClick={() => handleSave('received')} disabled={saving} className="bg-[#1e3a8a] hover:bg-action-700 text-white px-6 py-1.5 rounded flex items-center gap-2 text-xs font-bold transition">
              <Printer className="w-4 h-4" /> Save and Print
            </button>
            <button onClick={() => handleSave('received')} disabled={saving} className="bg-action-700 hover:bg-action-800 text-white px-6 py-1.5 rounded flex items-center gap-2 text-xs font-bold transition">
              <Save className="w-4 h-4" /> Save
            </button>
          </div>
      </footer>
    </div>
  );
}










