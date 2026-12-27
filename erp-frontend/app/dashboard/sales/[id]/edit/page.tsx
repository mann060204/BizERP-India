// @ts-nocheck
'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Topbar from '../../../../../components/layout/Topbar';
import { customersApi, productsApi, invoicesApi, businessApi, inventoryApi, banksApi, accountsApi, UPI_APP_OPTIONS } from '../../../../../lib/erp-api';
import { formatAccountingBalance } from '@/lib/utils';
import { 
  Plus, Trash2, Search, Loader2, Save, CheckCircle, 
  Printer, RotateCcw, Calculator, Bell, Truck, Wallet, Hand, X, 
  Calendar, ChevronDown, User, MapPin, CreditCard, Tag as TagIcon, Pencil, UserPlus
} from 'lucide-react';
import toast from 'react-hot-toast';
import QuickAddItemModal from '../../../../../components/modals/QuickAddItemModal';
import QuickAddCustomerModal from '../../../../../components/modals/QuickAddCustomerModal';
import ManualBatchSelectModal from '../../../../../components/modals/ManualBatchSelectModal';
import InlineBatchSelect from '../../../../../components/shared/InlineBatchSelect';
import DecimalNumberInput from '../../../../../components/shared/DecimalNumberInput';
import SerialReorderCell from '../../../../../components/shared/SerialReorderCell';
import { useLineItemReorder } from '../../../../../hooks/useLineItemReorder';
import { getSelectedBatchesMaxStock, getBatchMaxStockInUnit, getUsedBatchQtyInGrid, clampQtyToBatchLimit, round3 } from '../../../../../lib/batchStockUtils';
import { convertQuantity } from '../../../../../lib/unitConversion';
import {
  resolveCustomerPricingProfile,
  getCustomerBatchPrice,
  getItemEffectiveRateForCustomer,
  getCustomerDropdownPriceMeta,
  repriceDraftItemForCustomer,
  repriceLineItemsForCustomer,
} from '../../../../../lib/partyUtils';

interface Customer { _id: string; name: string; mobile?: string; gstin?: string; billingAddress?: string; priceCategory?: string; customerType?: string; category?: string; openingBalance?: number; currentBalance?: number; }
interface Product { _id: string; name: string; printName?: string; type?: 'product' | 'service' | string; productType?: string; category?: string; enableTracking?: boolean; sellingPrice: number; sellingPrice2?: number; sellingPrice3?: number; gstRate: number; hsnCode?: string; unit: string; secondaryUnit?: string; secSalePrice?: number; conversionRate?: number; isDefaultSecondaryUnit?: boolean; mrp?: number; location?: string; currentStock?: number; group?: string; brand?: string; batches?: any[]; availableBatches?: any[]; description?: string; printDescription?: boolean; }
const isServiceItem = (p?: Partial<Product> | null): boolean => {
  if (!p) return false;
  if (String(p.type || '').trim().toLowerCase() === 'service') return true;
  if (String(p.productType || '').trim().toLowerCase() === 'service') return true;
  const cat = String(p.category || '').trim().toLowerCase();
  return (cat === 'service' || cat === 'services') && !p.enableTracking;
};
interface LineItem { 
  productId?: string; productName: string; printName?: string; hsnCode: string; batchNo: string; tag: string; description: string;
  quantity: number; actualQty?: number; unit: string; rate: number; mrp: number; discount: number; gstRate: number; cess: number;
  taxableAmount: number; cgst: number; sgst: number; igst: number; totalAmount: number; 
  primaryUnit?: string; secondaryUnit?: string; primaryRate?: number; sellingPrice2?: number; sellingPrice3?: number; secSalePrice?: number; conversionRate?: number;
  selectedBaseRate?: number;
  batches?: { batchNo: string; quantity: number }[];
}

const PAYMENT_MODES = ['Cash', 'UPI', 'NEFT', 'RTGS', 'Cheque', 'Credit'];
const STATES = ['Andhra Pradesh','Assam','Bihar','Chhattisgarh','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal'];

const round2 = (n: number) => Math.round(n * 100) / 100;

export default function EditInvoicePage() {
  const router = useRouter();
  const { id } = useParams();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [units, setUnits] = useState<string[]>(['Nos', 'Kg', 'Ltr', 'Box', 'Pcs', 'Mtr']);
  const [discountSchemes, setDiscountSchemes] = useState<any[]>([]);
  const [selectedSchemeId, setSelectedSchemeId] = useState('');
  const [enableActualQty, setEnableActualQty] = useState(false);

  // Header State
  const [invoiceType, setInvoiceType] = useState('GST');
  const [printDescription, setPrintDescription] = useState(false);
  const [invoiceNumber, setInvoiceNumber] = useState('GST-001');
  // FY date range — clamped to selected financial year
  const [fyDateRange, setFyDateRange] = useState<{ min: string; max: string; default: string } | null>(null);
  const [invoiceDate, setInvoiceDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState('Gujarat');
  const [billTo, setBillTo] = useState<'Cash' | 'Customer'>('Customer');
  const [contactNo, setContactNo] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [showCustomerDD, setShowCustomerDD] = useState(false);
  const [customerHighlightIndex, setCustomerHighlightIndex] = useState(-1);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [customerToEdit, setCustomerToEdit] = useState<Customer | null>(null);
  const [contactPersonName, setContactPersonName] = useState('');
  const [contactPersonNumber, setContactPersonNumber] = useState('');
  const [isInterState, setIsInterState] = useState(false);
  const [useShippingAddress, setUseShippingAddress] = useState(false);
  const [shippingAddress, setShippingAddress] = useState('');

  // Particulars (Input Row) State
  const [itemInput, setItemInput] = useState<LineItem>({
    productName: '', hsnCode: '', batchNo: '', tag: '', description: '',
    quantity: 1, actualQty: 0, unit: 'Nos', rate: 0, mrp: 0, discount: 0, discountAmount: 0, discountType: 'percentage', gstRate: 0, cess: 0,
    taxableAmount: 0, cgst: 0, sgst: 0, igst: 0, totalAmount: 0, batches: []
  });
  const [batchOpenTrigger, setBatchOpenTrigger] = useState(0);
  const [itemSearch, setItemSearch] = useState('');
  const [showItemDD, setShowItemDD] = useState(false);
  const [itemHighlightIndex, setItemHighlightIndex] = useState(-1);
  const [lastPrices, setLastPrices] = useState<{ price: number, date: string, invoiceNumber?: string }[]>([]);
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [pendingBatchItem, setPendingBatchItem] = useState<{product: Product, quantity: number, itemInputData: any} | null>(null);
  const [pendingBatchRowIdx, setPendingBatchRowIdx] = useState<number | null>(null);

  // Advanced Search Modal State
  const [showAdvancedSearch, setShowAdvancedSearch] = useState(false);
  const [showQuickAddModal, setShowQuickAddModal] = useState(false);
  const [showQuickAddCustomerModal, setShowQuickAddCustomerModal] = useState(false);
  const [advGroup, setAdvGroup] = useState('');
  const [advBrand, setAdvBrand] = useState('');
  const [advLocation, setAdvLocation] = useState('');
  const [advText, setAdvText] = useState('');

  // Track original invoice batch allocations so editing existing rows preserves stock allowance
  const [originalSavedItems, setOriginalSavedItems] = useState<any[]>([]);

  // Main List
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [editingItemIdx, setEditingItemIdx] = useState<number | null>(null);
  const { moveItem, getDragRowProps, getDragRowClassName } = useLineItemReorder({ setLineItems, setEditingItemIdx });

  // Footer State
  const [soldBy, setSoldBy] = useState('');
  const [deliveryTerms, setDeliveryTerms] = useState('');
  const [deliveryRemarks, setDeliveryRemarks] = useState('');
  const [remarks, setRemarks] = useState('');
  const [paymentMode1, setPaymentMode1] = useState('Cash');
  const [bankId1, setBankId1] = useState('');
  const [banks, setBanks] = useState<any[]>([]);

  useEffect(() => {
    accountsApi.list({ type: 'Bank' }).then((res: any) => setBanks(res.accounts || []));
  }, []);

  const [amountReceived1, setAmountReceived1] = useState(0);
  const [txnId1, setTxnId1] = useState('');
  const [upiApp1, setUpiApp1] = useState('Shop QR');
  const [paymentDate1, setPaymentDate1] = useState('');

  const [paymentMode2, setPaymentMode2] = useState('');
  const [bankId2, setBankId2] = useState('');
  const [amountReceived2, setAmountReceived2] = useState(0);
  const [txnId2, setTxnId2] = useState('');
  const [upiApp2, setUpiApp2] = useState('Shop QR');
  const [paymentDate2, setPaymentDate2] = useState('');

  useEffect(() => {
    if (paymentMode1 === 'UPI') {
      const defaultUpiBank = banks.find(b => b.isDefaultUpi);
      if (defaultUpiBank) setBankId1(defaultUpiBank._id);
    } else if (paymentMode1 === 'Bank Transfer' || paymentMode1 === 'NEFT' || paymentMode1 === 'RTGS') {
      const defaultNeftBank = banks.find(b => b.isDefaultNeft);
      if (defaultNeftBank) setBankId1(defaultNeftBank._id);
    } else if (paymentMode1 === 'Cheque') {
      const defaultChequeBank = banks.find(b => b.isDefaultCheque);
      if (defaultChequeBank) setBankId1(defaultChequeBank._id);
    }
  }, [paymentMode1, banks]);

  useEffect(() => {
    if (paymentMode2 === 'UPI') {
      const defaultUpiBank = banks.find(b => b.isDefaultUpi);
      if (defaultUpiBank) setBankId2(defaultUpiBank._id);
    } else if (paymentMode2 === 'Bank Transfer' || paymentMode2 === 'NEFT' || paymentMode2 === 'RTGS') {
      const defaultNeftBank = banks.find(b => b.isDefaultNeft);
      if (defaultNeftBank) setBankId2(defaultNeftBank._id);
    } else if (paymentMode2 === 'Cheque') {
      const defaultChequeBank = banks.find(b => b.isDefaultCheque);
      if (defaultChequeBank) setBankId2(defaultChequeBank._id);
    }
  }, [paymentMode2, banks]);

  const [shippingCharge, setShippingCharge] = useState(0);
  const [shippingGstRate, setShippingGstRate] = useState(0);
  const [globalDiscountType, setGlobalDiscountType] = useState('%');
  const [globalDiscountValue, setGlobalDiscountValue] = useState(0);
  
  
  const totalAmountReceived = amountReceived1 + amountReceived2;
  const formatDate = (d: string) => d.split('-').reverse().join('/');
  const combinedPaymentMode = paymentMode2 && amountReceived2 > 0 
    ? `${paymentMode1} (₹${amountReceived1} on ${formatDate(paymentDate1)}) & ${paymentMode2} (₹${amountReceived2} on ${formatDate(paymentDate2)})` 
    : paymentMode1;
  const combinedTxnId = (txnId1 && txnId2 && amountReceived2 > 0) ? `${txnId1} | ${txnId2}` : (txnId1 ? txnId1 : (txnId2 ? txnId2 : ''));

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [cRes, pRes, iRes, bRes] = await Promise.all([
          customersApi.list({ limit: 200 }),
          productsApi.list({ limit: 500 }),
          invoicesApi.get(id as string),
          businessApi.getProfile()
        ]);
        setCustomers(cRes.data.customers);
        setProducts(pRes.data.products);
        const bizUnits = bRes.data?.business?.units;
        if (bizUnits && bizUnits.length > 0) setUnits(bizUnits);
        const bizDiscounts = bRes.data?.business?.discountSchemes || [];
        setDiscountSchemes(bizDiscounts.filter((d: any) => d.isActive));
        setEnableActualQty(bRes.data?.business?.enableActualQty || false);
        
        const inv = iRes.data.invoice;
        setInvoiceNumber(inv.invoiceNumber);
        setPrintDescription(Boolean(inv.printDescription));
        if (inv.invoiceType) setInvoiceType(inv.invoiceType);
        else if (inv.invoiceNumber.startsWith('NON-GST')) setInvoiceType('NON-GST');
        else if (inv.invoiceNumber.startsWith('GST')) setInvoiceType('GST');
        
        setInvoiceDate(new Date(inv.invoiceDate).toISOString().split('T')[0]);
        if (inv.dueDate) setDueDate(new Date(inv.dueDate).toISOString().split('T')[0]);
        setPlaceOfSupply(inv.placeOfSupply);
        setIsInterState(inv.isInterState);
        setBillTo(inv.billTo || 'Customer');
        setCustomerSearch(inv.customerSnapshot?.name || '');
        setContactNo(inv.customerSnapshot?.mobile || '');
        setContactPersonName(inv.customerSnapshot?.contactPerson || '');
        setContactPersonNumber(inv.customerSnapshot?.contactPersonNumber || '');
        setCustomerAddress(inv.customerSnapshot?.address || '');
        setCustomerGstin(inv.customerSnapshot?.gstin || '');
        if (inv.customerId) setSelectedCustomer(cRes.data.customers.find((c: any) => c._id === (inv.customerId._id || inv.customerId)));
        
        // Recalculate each item correctly on load to fix any bad legacy DB data
        const mappedItems = inv.lineItems.map((item: any) => calculateItem({
          ...item,
          batchNo: item.batchNo || '',
          tag: item.tag || '',
          description: item.description || '',
          cess: item.cess || 0,
          mrp: item.mrp || item.rate,
          primaryUnit: item.primaryUnit || item.unit,
          secondaryUnit: item.secondaryUnit || item.unit,
          primaryRate: item.primaryRate || item.rate,
          selectedBaseRate: item.selectedBaseRate || item.rate,
          discountType: item.discountType || 'percentage',
          discountAmount: item.discountAmount || 0,
          discount: item.discount || 0,
          actualQty: item.actualQty ?? null
        }, inv.invoiceType || 'GST', inv.isInterState || false));
        
        setLineItems(mappedItems);
        setOriginalSavedItems(mappedItems);
        
        setPaymentMode1(inv.paymentHistory?.[0]?.mode || inv.paymentMode || 'Cash');
        setAmountReceived1(inv.paymentHistory?.[0]?.amount ?? inv.amountReceived ?? 0);
        setTxnId1(inv.paymentHistory?.[0]?.utrNumber || inv.paymentHistory?.[0]?.txnId || inv.txnId || '');
        if (inv.paymentHistory?.[0]?.upiApp) setUpiApp1(inv.paymentHistory[0].upiApp);
        let pDate1 = '';
        let pDate2 = '';

        const savedDate1 = inv.paymentHistory?.[0]?.date || inv.invoiceDate; // Fallback to invoiceDate if no payment date
        if (savedDate1) {
          pDate1 = new Date(savedDate1).toISOString().split('T')[0];
          setPaymentDate1(pDate1);
        }

        if (inv.paymentHistory?.[1]) {
          setPaymentMode2(inv.paymentHistory[1].mode || '');
          setAmountReceived2(inv.paymentHistory[1].amount || 0);
          setTxnId2(inv.paymentHistory[1].utrNumber || inv.paymentHistory[1].txnId || '');
          if (inv.paymentHistory[1].upiApp) setUpiApp2(inv.paymentHistory[1].upiApp);
          const savedDate2 = inv.paymentHistory[1].date;
          if (savedDate2) {
            pDate2 = new Date(savedDate2).toISOString().split('T')[0];
            setPaymentDate2(pDate2);
          }
        }
        
        setShippingCharge(inv.shippingCharge || 0);
        setShippingGstRate(inv.shippingGstRate || 0);
        
        if (inv.discountAmount) { 
          setGlobalDiscountType('₹'); 
          setGlobalDiscountValue(inv.discountAmount); 
        }
        
        setRemarks(inv.notes || '');
        setDeliveryTerms(inv.deliveryTerms || '');
        setDeliveryRemarks(inv.deliveryRemarks || '');
        setSoldBy(inv.soldBy || '');

        // ── Parse Financial Year to clamp invoice dates ──────────────────
        const fyLabel: string = bRes.data?.business?.financialYearLabel || '';
        // Expected format: "FY 2025-26" or "FY 2024-25"
        const match = fyLabel.match(/(\d{4})-(\d{2,4})/);
        if (match) {
          const startYear = parseInt(match[1]);
          // Indian FY: 1 Apr YYYY to 31 Mar YYYY+1
          const fyStart = `${startYear}-04-01`;
          const fyEnd   = `${startYear + 1}-03-31`;
          const today   = new Date().toISOString().split('T')[0];
          // Default to today if within FY range, else clamp to FY start
          const defaultDate = today >= fyStart && today <= fyEnd ? today : fyStart;
          setFyDateRange({ min: fyStart, max: fyEnd, default: defaultDate });
          // Only apply FY default to payment dates if no date was loaded from the invoice
          if (!pDate1) setPaymentDate1(defaultDate);
          if (!pDate2) setPaymentDate2(defaultDate);
        }
      } catch (err) {
        toast.error('Failed to load data');
      } finally {
        setLoading(false);
      }
    };
    if (id) fetchData();
  }, [id]);

  // Auto-calculate Due Date based on Payment Terms
  useEffect(() => {
    if (!invoiceDate || !paymentTerms) return;
    const match = paymentTerms.match(/\d+/);
    if (match) {
      const days = parseInt(match[0], 10);
      const d = new Date(invoiceDate);
      d.setDate(d.getDate() + days);
      setDueDate(d.toISOString().split('T')[0]);
    } else if (paymentTerms.toLowerCase() === 'due on receipt' || paymentTerms.toLowerCase().includes('cash')) {
      setDueDate(invoiceDate);
    }
  }, [paymentTerms, invoiceDate]);

  const applyDiscountScheme = (schemeId: string) => {
    setSelectedSchemeId(schemeId);
    if (!schemeId) {
      setLineItems(prev => prev.map(item => calculateItem({ ...item, discount: 0 })));
      setItemInput(prev => ({ ...prev, discount: 0 }));
      toast.success('Discount scheme cleared');
      return;
    }
    const scheme = discountSchemes.find(s => (s._id || s.name) === schemeId);
    if (!scheme) return;
    
    let discountPercent = 0;
    if (scheme.type === 'PERCENTAGE') {
      discountPercent = scheme.value;
    } else {
      if (subtotal > 0) {
        discountPercent = round2((scheme.value / subtotal) * 100);
      }
    }
    
    setLineItems(prev => prev.map(item => calculateItem({ ...item, discount: discountPercent })));
    setItemInput(prev => ({ ...prev, discount: discountPercent }));
    toast.success(`Discount scheme "${scheme.name}" (${discountPercent}%) applied!`);
  };

  const filteredCustomers = customers.filter(c => c?.name?.toLowerCase().includes(customerSearch.toLowerCase()));
  const filteredProducts = products.filter(p => p?.name?.toLowerCase().includes(itemSearch.toLowerCase()));

  const uniqueGroups = Array.from(new Set(products.map(p => p.group).filter(Boolean))) as string[];
  const uniqueBrands = Array.from(new Set(products.map(p => p.brand).filter(Boolean))) as string[];
  const uniqueLocations = Array.from(new Set(products.map(p => p.location).filter(Boolean))) as string[];

  const advFilteredProducts = products.filter(p => {
    if (advGroup && p.group !== advGroup) return false;
    if (advBrand && p.brand !== advBrand) return false;
    if (advLocation && p.location !== advLocation) return false;
    if (advText && !p.name.toLowerCase().includes(advText.toLowerCase()) && !p.hsnCode?.includes(advText)) return false;
    return true;
  });

  const pickCustomer = (c: Customer) => {
    const prevCustomer = selectedCustomer;
    setSelectedCustomer(c);
    setCustomerSearch(c.name);
    setContactNo(c.mobile || '');
    setContactPersonName(c.contactPerson || '');
    setContactPersonNumber(c.contactPersonNumber || '');
    
    let addrStr = '';
    if (c.billingAddress) {
      if (typeof c.billingAddress === 'string') {
        addrStr = c.billingAddress;
      } else {
        const parts = [
          (c.billingAddress as any).street,
          (c.billingAddress as any).city,
          (c.billingAddress as any).state,
          (c.billingAddress as any).pinCode,
          (c.billingAddress as any).country
        ].filter(Boolean);
        addrStr = parts.join(', ');
      }
    }
    setCustomerAddress(addrStr);
    
    setCustomerGstin(c.gstin || '');
    setShowCustomerDD(false);

    setItemInput(prev => repriceDraftItemForCustomer(prev, c, products));
    setLineItems(prev => repriceLineItemsForCustomer(prev, prevCustomer, c, products, calculateItem));
  };

  const pickProduct = async (p: Product) => {
    const { baseRate, unitRate, retailBaseRate } = getItemEffectiveRateForCustomer(p, selectedCustomer);
    const defaultUnit = p.isDefaultSecondaryUnit && p.secondaryUnit ? p.secondaryUnit : p.unit;
    let initialRate = unitRate;
    let initialMrp = p.mrp || p.sellingPrice;
    let initialBatchNo = '';

    setItemInput(prev => ({
      ...prev,
      productId: p._id,
      productName: p.name,
      printName: p.printName || '',
      description: p.description || '',
      hsnCode: p.hsnCode || '',
      batchNo: initialBatchNo,
      batches: [],
      actualQty: 0,
      rate: initialRate,
      mrp: initialMrp,
      gstRate: p.gstRate,
      unit: defaultUnit,
      primaryUnit: p.unit,
      secondaryUnit: p.secondaryUnit,
      primaryRate: retailBaseRate,
      sellingPrice2: p.sellingPrice2,
      sellingPrice3: p.sellingPrice3,
      secSalePrice: p.secSalePrice,
      conversionRate: p.conversionRate,
      selectedBaseRate: baseRate
    }));
    setItemSearch(p.name);
    setShowItemDD(false);
    const availBatches = isServiceItem(p) ? [] : ((p as any).availableBatches || (p as any).batches || []);
    if (availBatches.length > 0) {
      setBatchOpenTrigger(t => t + 1);
    }

    if (selectedCustomer?._id) {
        try {
          const { data } = await invoicesApi.getLastPrice(selectedCustomer._id, p._id);
          if (data && data.lastPrices && data.lastPrices.length > 0) {
            setLastPrices(data.lastPrices.map((lp: any) => ({
              price: lp.price,
              date: new Date(lp.date).toLocaleDateString('en-IN'),
              invoiceNumber: lp.invoiceNumber
            })));
          } else if (data && data.lastPrice !== null) {
            setLastPrices([{ price: data.lastPrice, date: new Date(data.invoiceDate).toLocaleDateString('en-IN') }]);
          } else {
            setLastPrices([]);
          }
        } catch (e) {
          setLastPrices([]);
        }
    }
  };

  const calculateItem = (item: LineItem, invType = invoiceType, interState = isInterState) => {
    const gross = item.quantity * item.rate;
    const discountAmt = item.discountType === 'amount' ? (item.discountAmount || 0) : ((gross * item.discount) / 100);
    const taxableAmount = round2(gross - discountAmt);
    const cgst = (invType === 'GST' && !interState) ? round2((taxableAmount * item.gstRate) / 2 / 100) : 0;
    const sgst = (invType === 'GST' && !interState) ? round2((taxableAmount * item.gstRate) / 2 / 100) : 0;
    const igst = (invType === 'GST' && interState) ? round2((taxableAmount * item.gstRate) / 100) : 0;
    const cessAmt = invType === 'GST' ? round2((taxableAmount * item.cess) / 100) : 0;
    return { ...item, taxableAmount, cgst, sgst, igst, totalAmount: round2(taxableAmount + cgst + sgst + igst + cessAmt) };
  };

  useEffect(() => {
    setLineItems(prev => prev.map(item => calculateItem(item, invoiceType, isInterState)));
    // We do NOT fetch the next invoice number here because this is the Edit page.
    // The invoice number is already fixed and comes from the existing invoice data.
  }, [invoiceType, isInterState]);

  const getExtraAllowedMapForProduct = (productId: string | undefined, targetUnit: string, prod: any) => {
    const map: Record<string, number> = {};
    if (!productId) return map;
    for (const orig of originalSavedItems) {
      if (String(orig.productId || '') !== String(productId)) continue;
      if (Array.isArray(orig.batches) && orig.batches.length > 0) {
        for (const b of orig.batches) {
          if (!b.batchNo) continue;
          const conv = prod ? convertQuantity(Number(b.quantity || 0), orig.unit || prod.unit, targetUnit || orig.unit, prod) : Number(b.quantity || 0);
          map[String(b.batchNo)] = round3((map[String(b.batchNo)] || 0) + conv);
        }
      } else if (orig.batchNo) {
        const qty = Number(orig.actualQty && orig.actualQty > 0 ? orig.actualQty : orig.quantity || 0);
        const conv = prod ? convertQuantity(qty, orig.unit || prod.unit, targetUnit || orig.unit, prod) : qty;
        map[String(orig.batchNo)] = round3((map[String(orig.batchNo)] || 0) + conv);
      }
    }
    return map;
  };

  const getCurrentMaxBatchStock = (input = itemInput): number | null => {
    if (!input.productId) return null;
    const prod = products.find(p => p._id === input.productId);
    const avail = prod?.availableBatches || prod?.batches || [];
    const extraAllowedMap = getExtraAllowedMapForProduct(input.productId, input.unit, prod);
    return getSelectedBatchesMaxStock({
      availableBatches: avail,
      selectedBatchNo: input.batchNo,
      selectedBatches: input.batches,
      item: prod || input,
      targetUnit: input.unit,
      lineItems,
      extraAllowedMap,
    });
  };

  const addItem = () => {
    if (!itemInput.productName) { toast.error('Select an item first'); return; }

    const selectedProd = itemInput.productId ? products.find(p => p._id === itemInput.productId) : null;
    const isService = isServiceItem(selectedProd);
    const maxBatchStock = isService ? null : getCurrentMaxBatchStock(itemInput);
    if (!isService && enableActualQty && maxBatchStock !== null && (itemInput.actualQty || 0) > maxBatchStock + 1e-6) {
      toast.error(`Actual Qty (${itemInput.actualQty}) cannot exceed available batch stock (${maxBatchStock} ${itemInput.unit})`);
      return;
    }

    const effectiveSingleBatchQty = (enableActualQty && (itemInput.actualQty || 0) > 0)
      ? itemInput.actualQty!
      : itemInput.quantity;

    const enteredUnit = itemInput.unit || itemInput.primaryUnit || 'Nos';
    const mainUnit = itemInput.primaryUnit || enteredUnit;
    let convertedQty = itemInput.quantity;
    let conversionRateUsed: number | undefined;
    if (enteredUnit !== mainUnit && itemInput.secondaryUnit && enteredUnit === itemInput.secondaryUnit) {
      const rate = itemInput.conversionRate || 0;
      if (rate > 0) {
        convertedQty = itemInput.quantity / rate;
        conversionRateUsed = rate;
      }
    }

    const newItem = calculateItem({
      ...itemInput,
      batches: (itemInput.batches && itemInput.batches.length > 1)
        ? itemInput.batches
        : (itemInput.batchNo ? [{ batchId: (itemInput as any).batchId, batchNo: itemInput.batchNo, quantity: effectiveSingleBatchQty }] : []),
      enteredUnit,
      convertedQty,
      conversionRateUsed,
    });
    if (editingItemIdx !== null) {
      setLineItems(prev => [newItem, ...prev]);
      setEditingItemIdx(null);
    } else {
      setLineItems(prev => [...prev, newItem]);
    }
    // Reset input
    setItemInput({
      productName: '', hsnCode: '', batchNo: '', tag: '', description: '',
      quantity: 0, actualQty: 0, unit: 'Nos', rate: 0, mrp: 0, discount: 0, discountAmount: 0, discountType: 'percentage', gstRate: 0, cess: 0,
      taxableAmount: 0, cgst: 0, sgst: 0, igst: 0, totalAmount: 0, batches: []
    });
    setItemSearch('');
    setLastPrices([]);
  };

  const handleBatchModalConfirm = (selectedBatches: any[]) => {
    if (!pendingBatchItem) return;
    
    const totalQty = selectedBatches.reduce((acc, curr) => acc + curr.quantity, 0);
    const totalVal = selectedBatches.reduce((acc, curr) => acc + ((curr.salePrice || 0) * curr.quantity), 0);
    const baseData = pendingBatchItem.itemInputData;
    const firstBatch = selectedBatches[0];
    let updatedRate = baseData.rate;
    if (totalQty > 0 && totalVal > 0) {
      const avgBatchBasePrice = totalVal / totalQty;
      updatedRate = (baseData.unit === baseData.secondaryUnit && baseData.conversionRate)
        ? avgBatchBasePrice / baseData.conversionRate
        : avgBatchBasePrice;
    }

    if (pendingBatchRowIdx === -1) {
      setItemInput({
        ...baseData,
        rate: updatedRate,
        mrp: firstBatch?.mrp || baseData.mrp,
        primaryRate: firstBatch?.salePrice || baseData.primaryRate,
        sellingPrice2: firstBatch?.salePrice2 || baseData.sellingPrice2,
        sellingPrice3: firstBatch?.salePrice3 || baseData.sellingPrice3,
        batchNo: selectedBatches.length === 1 ? selectedBatches[0].batchNo : '',
        actualQty: totalQty,
        batches: selectedBatches,
      });
      setShowBatchModal(false);
      setPendingBatchItem(null);
      setPendingBatchRowIdx(null);
      return;
    }

    const newItem = calculateItem({
      ...baseData,
      rate: updatedRate,
      mrp: firstBatch?.mrp || baseData.mrp,
      primaryRate: firstBatch?.salePrice || baseData.primaryRate,
      sellingPrice2: firstBatch?.salePrice2 || baseData.sellingPrice2,
      sellingPrice3: firstBatch?.salePrice3 || baseData.sellingPrice3,
      batchNo: selectedBatches.length === 1 ? selectedBatches[0].batchNo : '',
      actualQty: totalQty,
      batches: selectedBatches
    });

    if (pendingBatchRowIdx !== null) {
      setLineItems(prev => prev.map((it, i) => (i === pendingBatchRowIdx ? newItem : it)));
    } else if (editingItemIdx !== null) {
      setLineItems(prev => [newItem, ...prev]);
      setEditingItemIdx(null);
    } else {
      setLineItems(prev => [...prev, newItem]);
    }
    
    // Reset input
    setItemInput({
      productName: '', hsnCode: '', batchNo: '', tag: '', description: '',
      quantity: 1, actualQty: 0, unit: 'Nos', rate: 0, mrp: 0, discount: 0, discountAmount: 0, discountType: 'percentage', gstRate: 0, cess: 0,
      taxableAmount: 0, cgst: 0, sgst: 0, igst: 0, totalAmount: 0, batches: []
    });
    setItemSearch('');
    setLastPrices([]);
    setShowBatchModal(false);
    setPendingBatchItem(null);
    setPendingBatchRowIdx(null);
  };

  const handleInputBatchChange = (batchNo: string, batchObj: any | null) => {
    setItemInput(prev => {
      let nextRate = prev.rate;
      let nextMrp = prev.mrp;
      let nextPrimaryRate = prev.primaryRate;
      let nextSellingPrice2 = prev.sellingPrice2;
      let nextSellingPrice3 = prev.sellingPrice3;
      let nextBaseRate = prev.selectedBaseRate;
      let nextActualQty = prev.actualQty || 0;

      if (batchObj && batchNo) {
        const tierRate = getCustomerBatchPrice(batchObj, selectedCustomer);
        if (tierRate > 0) {
          nextBaseRate = tierRate;
          nextRate = (prev.unit === prev.secondaryUnit && prev.conversionRate)
            ? tierRate / prev.conversionRate
            : tierRate;
          nextPrimaryRate = batchObj.salePrice || prev.primaryRate;
        }
        if (batchObj.salePrice2 > 0) nextSellingPrice2 = batchObj.salePrice2;
        if (batchObj.salePrice3 > 0) nextSellingPrice3 = batchObj.salePrice3;
        if (batchObj.mrp > 0) nextMrp = batchObj.mrp;

        const prod = products.find(p => p._id === prev.productId);
        const extraMap = getExtraAllowedMapForProduct(prev.productId, prev.unit, prod);
        const batchMax = getBatchMaxStockInUnit(batchObj, prod || prev, prev.unit, extraMap[batchNo] || 0);
        const used = getUsedBatchQtyInGrid(lineItems, prev.productId, batchNo);
        const remainingMax = Math.max(0, round3(batchMax - used));
        nextActualQty = prev.quantity > 0 ? Math.min(prev.quantity, remainingMax) : remainingMax;
      } else {
        nextActualQty = 0;
      }

      return {
        ...prev,
        batchId: batchObj?._id || undefined,
        batchNo,
        actualQty: nextActualQty,
        batches: batchNo ? [{ batchId: batchObj?._id, batchNo, quantity: nextActualQty }] : [],
        rate: nextRate,
        mrp: nextMrp,
        primaryRate: nextPrimaryRate,
        sellingPrice2: nextSellingPrice2,
        sellingPrice3: nextSellingPrice3,
        selectedBaseRate: nextBaseRate,
      };
    });
  };

  const handleAutoAssign = async () => {
    if (lineItems.length === 0) {
      toast.error('Add items first to auto-assign batches');
      return;
    }
    
    // Check if we need to auto-assign any items (items without batchNo but with non-service product Id)
    const itemsToAssign = lineItems.filter(i => {
      if (i.batchNo || !i.productId) return false;
      const p = products.find(pr => pr._id === i.productId);
      return !isServiceItem(p);
    });
    if (itemsToAssign.length === 0) {
      toast.error('All stock items already have batches assigned or only services selected.');
      return;
    }

    const toastId = toast.loading('Auto-assigning batches...');
    try {
      const payload = {
        items: itemsToAssign.map(i => ({ productId: i.productId, quantity: i.quantity }))
      };
      const res = await inventoryApi.autoSequence(payload);
      
      const newItems: LineItem[] = [];
      let didAssign = false;

      lineItems.forEach(item => {
        if (item.batchNo || !item.productId) {
          newItems.push(item);
          return;
        }

        const allocationInfo = res.allocations.find((a: any) => a.productId === item.productId);
        if (!allocationInfo || allocationInfo.allocatedBatches.length === 0) {
          newItems.push(item); // couldn't allocate
          return;
        }

        didAssign = true;
        // Split item if multiple batches are assigned
        allocationInfo.allocatedBatches.forEach((alloc: any) => {
          newItems.push({
            ...item,
            batchNo: alloc.batchNo,
            quantity: alloc.allocatedQuantity,
            actualQty: alloc.allocatedQuantity,
            batches: [{ batchNo: alloc.batchNo, quantity: alloc.allocatedQuantity }],
            rate: alloc.salePrice || item.rate, // Optionally use batch salePrice
            mrp: alloc.mrp || item.mrp
          });
        });
      });

      if (didAssign) {
        setLineItems(newItems.map(item => calculateItem(item)));
        toast.success(`Batches auto-assigned via ${res.strategy} strategy!`, { id: toastId });
      } else {
        toast.error('Could not auto-assign batches (insufficient stock?).', { id: toastId });
      }
    } catch (e: any) {
      toast.error('Failed to auto-assign batches', { id: toastId });
    }
  };

  const removeItem = (idx: number) => setLineItems(lineItems.filter((_, i) => i !== idx));

  const editItem = (idx: number) => {
    setItemInput(lineItems[idx]);
    setItemSearch(lineItems[idx].productName);
    setLineItems(lineItems.filter((_, i) => i !== idx));
    setEditingItemIdx(idx);
  };

  // Totals
  const totalQty = lineItems.reduce((s, i) => s + i.quantity, 0);
  const subtotal = lineItems.reduce((s, i) => s + i.quantity * i.rate, 0);
    const totalDiscount = lineItems.reduce((s, i) => s + (i.discountType === 'amount' ? (i.discountAmount || 0) : (i.quantity * i.rate * i.discount) / 100), 0);
  const totalTaxable = lineItems.reduce((s, i) => s + i.taxableAmount, 0);
  
  let shipCGST = 0;
  let shipSGST = 0;
  let shipIGST = 0;
  
  if (shippingCharge > 0 && shippingGstRate > 0 && invoiceType === 'GST') {
    if (isInterState) {
      shipIGST = round2((shippingCharge * shippingGstRate) / 100);
    } else {
      shipCGST = round2((shippingCharge * shippingGstRate) / 2 / 100);
      shipSGST = round2((shippingCharge * shippingGstRate) / 2 / 100);
    }
  }

  const totalCGST = lineItems.reduce((s, i) => s + i.cgst, 0) + shipCGST;
  const totalSGST = lineItems.reduce((s, i) => s + i.sgst, 0) + shipSGST;
  const totalIGST = lineItems.reduce((s, i) => s + i.igst, 0) + shipIGST;
  
  const globalDiscountAmount = globalDiscountType === '%' ? round2((totalTaxable * globalDiscountValue) / 100) : globalDiscountValue;
  const preRoundTotal = totalTaxable - globalDiscountAmount + totalCGST + totalSGST + totalIGST + shippingCharge;
  const grandTotal = Math.round(preRoundTotal);
  const roundOff = round2(grandTotal - preRoundTotal);
  const balance = round2(grandTotal - totalAmountReceived);

  const handleSave = async (printAfterSave: boolean) => {
    if (lineItems.length === 0) { toast.error('Add at least one item'); return; }
    setSaving(true);
    try {
      const payload = {
        invoiceNumber,
        invoiceDate,
        dueDate,
        customerId: selectedCustomer?._id,
        customerSnapshot: selectedCustomer ? {
          name: selectedCustomer.name,
          mobile: contactNo,
          gstin: customerGstin,
          address: customerAddress,
          contactPerson: contactPersonName,
          contactPersonNumber: contactPersonNumber
        } : { name: customerSearch || 'Cash Customer' },
        placeOfSupply,
        isInterState,
        invoiceType,
        printDescription,
        discountAmount: globalDiscountAmount,
        lineItems,
        paymentMode: combinedPaymentMode,
        paymentHistory: [
          ...(amountReceived1 > 0 ? [{ mode: paymentMode1, bankId: bankId1 === '' ? undefined : bankId1, upiApp: paymentMode1 === 'UPI' ? upiApp1 : undefined, utrNumber: paymentMode1 === 'UPI' ? txnId1 : undefined, amount: amountReceived1, date: paymentDate1, txnId: txnId1 }] : []),
          ...(amountReceived2 > 0 ? [{ mode: paymentMode2, bankId: bankId2 === '' ? undefined : bankId2, upiApp: paymentMode2 === 'UPI' ? upiApp2 : undefined, utrNumber: paymentMode2 === 'UPI' ? txnId2 : undefined, amount: amountReceived2, date: paymentDate2, txnId: txnId2 }] : [])
        ],
        amountReceived: totalAmountReceived,
        txnId: combinedTxnId,
        shippingCharge,
        shippingGstRate,
        grandTotal,
        balance,
        roundOff,
        subtotal,
        shippingAddress: useShippingAddress ? shippingAddress : '',
        notes: remarks,
        deliveryTerms,
        deliveryRemarks,
        soldBy,
        billTo,
        status: (totalAmountReceived + 0.05 >= preRoundTotal || totalAmountReceived + 0.05 >= grandTotal) ? 'paid' : totalAmountReceived > 0 ? 'partial' : 'draft',
      };
      const { data } = await invoicesApi.update(id as string, payload);
      toast.success(`Invoice ${data.invoice.invoiceNumber} Updated!`);
      if (printAfterSave) {
        window.open(`/print/invoice/${data.invoice._id}`, '_blank');
      }
      router.push('/dashboard/sales');
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to save invoice');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex h-screen items-center justify-center bg-slate-50"><Loader2 className="w-10 h-10 animate-spin text-slate-900" /></div>;

  return (
    <div className="flex flex-col h-screen bg-slate-50 text-slate-900 font-sans overflow-hidden">
      <Topbar title="Update Invoice" />

      <main className="flex-1 overflow-y-auto p-1 space-y-1 pb-14">
        
        {/* Section 1: Invoice Information */}
        <div className="erp-container">
          <div className="erp-header py-1 text-xs">Invoice Information</div>
          <div className="p-1.5 grid grid-cols-6 gap-x-2 gap-y-1">
            <div>
              <label className="erp-label">Invoice Type</label>
              <select value={invoiceType} onChange={e => setInvoiceType(e.target.value)} className="erp-input w-full bg-gray-100 cursor-not-allowed" disabled>
                <option>GST</option>
                <option>NON-GST</option>
                <option>Bill of Supply</option>
              </select>
            </div>
            <div>
              <label className="erp-label">Invoice No. <span className="text-red-500">*</span></label>
              <input value={invoiceNumber} onChange={e => setInvoiceNumber(e.target.value)} className="erp-input w-full" />
            </div>
            <div>
              <label className="erp-label">Date {fyDateRange && <span className="ml-1 text-[9px] bg-indigo-100 text-indigo-600 font-semibold px-1.5 py-0.5 rounded-full">{fyDateRange.min.slice(0,4)}-{fyDateRange.max.slice(0,4)}</span>}</label>
              <input type="date" value={invoiceDate}
                min={fyDateRange?.min}
                max={fyDateRange?.max}
                title={fyDateRange ? `FY: ${fyDateRange.min} to ${fyDateRange.max}` : ''}
                onChange={e => setInvoiceDate(e.target.value)} className="erp-input w-full" />
            </div>
            <div>
              <label className="erp-label">Place of Supply <span className="text-red-500">*</span></label>
              <select value={placeOfSupply} onChange={e => setPlaceOfSupply(e.target.value)} className="erp-input w-full">
                {STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="erp-label">Due Date</label>
              <input type="date" value={dueDate}
                min={fyDateRange?.min}
                max={fyDateRange?.max}
                onChange={e => setDueDate(e.target.value)} className="erp-input w-full" />
            </div>
            <div className="flex items-center gap-2 pt-4">
               <label className="flex items-center gap-1 text-[10px] cursor-pointer">
                 <input type="radio" checked={billTo === 'Cash'} onChange={() => setBillTo('Cash')} className="accent-white" /> Cash A/c
               </label>
               <label className="flex items-center gap-1 text-[10px] cursor-pointer">
                 <input type="radio" checked={billTo === 'Customer'} onChange={() => setBillTo('Customer')} className="accent-white" /> Customer A/c
               </label>
            </div>

            <div className="col-span-2">
              <div className="flex justify-between items-center mb-1">
                 <label className="erp-label !mb-0 flex items-center gap-1.5">
                   Customer <span className="text-red-500">*</span>
                   <button onClick={() => { setCustomerToEdit(null); setShowQuickAddCustomerModal(true); }} className="text-emerald-500 hover:text-emerald-400 bg-emerald-500/10 p-0.5 rounded transition" title="Add Customer">
                     <UserPlus className="w-3.5 h-3.5" />
                   </button>
                   {selectedCustomer && (
                     <button onClick={() => { setCustomerToEdit(selectedCustomer); setShowQuickAddCustomerModal(true); }} className="text-blue-500 hover:text-blue-400 bg-blue-500/10 p-0.5 rounded transition" title="Edit Customer">
                       <Pencil className="w-3.5 h-3.5" />
                     </button>
                   )}
                 </label>
                 {selectedCustomer && (
                   (() => {
                     const bal = selectedCustomer.currentBalance !== undefined ? selectedCustomer.currentBalance : (selectedCustomer.openingBalance || 0);
                     return (
                       <div className={`text-xs px-2 py-0.5 rounded font-bold border ${bal > 0 ? 'bg-red-50 text-red-700 border-red-200' : bal < 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-yellow-50 text-yellow-700 border-yellow-200'}`}>
                         A/C Bal: {formatAccountingBalance(bal, 'customer').text}
                       </div>
                     );
                   })()
                 )}
              </div>
              <div className="relative">
                <div className="flex w-full relative">
                  <input value={customerSearch} onChange={e => { setCustomerSearch(e.target.value); setShowCustomerDD(true); setCustomerHighlightIndex(-1); }} onFocus={() => setShowCustomerDD(true)} 
                    onKeyDown={e => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        if (!showCustomerDD) { setShowCustomerDD(true); setCustomerHighlightIndex(0); }
                        else { setCustomerHighlightIndex(prev => Math.min(prev + 1, filteredCustomers.length - 1)); }
                        requestAnimationFrame(() => (e.currentTarget.closest('.relative')?.parentElement?.querySelector('[data-ac-active="true"]') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' }));
                        return;
                      }
                      if (!showCustomerDD) return;
                      if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setCustomerHighlightIndex(prev => Math.max(prev - 1, 0));
                        requestAnimationFrame(() => (e.currentTarget.closest('.relative')?.parentElement?.querySelector('[data-ac-active="true"]') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' }));
                      }
                      else if (e.key === 'Enter' && (customerHighlightIndex >= 0 || customerSearch.trim().length > 0)) {
                        e.preventDefault();
                        e.stopPropagation();
                        const chosen = filteredCustomers[customerHighlightIndex >= 0 ? customerHighlightIndex : 0];
                        if (chosen) pickCustomer(chosen);
                      }
                      else if (e.key === 'Escape') { setShowCustomerDD(false); }
                    }}
                    className="erp-input w-full pr-36" placeholder="Search customer..." />
                  <button type="button" onClick={() => setShowCustomerDD(!showCustomerDD)} className="absolute right-1.5 top-1.5 text-slate-400 hover:text-slate-600 bg-white px-1">
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
                {selectedCustomer && (() => {
                  const custPricing = resolveCustomerPricingProfile(selectedCustomer);
                  return (
                    <span title={`${selectedCustomer.customerType || custPricing.badgeLabel} • ${selectedCustomer.priceCategory || 'Retail'} Pricing`} className={`absolute right-7 top-1 text-[9px] px-1.5 py-1 rounded font-bold uppercase tracking-wider max-w-[110px] truncate ${custPricing.badgeClassName}`}>
                      {custPricing.badgeLabel}
                    </span>
                  );
                })()}
                {showCustomerDD && filteredCustomers.length > 0 && (
                  <div className="absolute top-full left-0 right-0 bg-white border border-slate-200 z-50 max-h-40 overflow-y-auto shadow-2xl">
                    {filteredCustomers.map((c, idx) => (
                      <div key={c._id} data-ac-active={customerHighlightIndex === idx ? 'true' : undefined} onClick={() => pickCustomer(c)} className={`px-2 py-1 text-xs cursor-pointer border-b border-slate-200 ${customerHighlightIndex === idx ? 'bg-blue-100' : 'hover:bg-slate-100'}`}>
                        {c.name} {c.mobile ? `(${c.mobile})` : ''}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div>
              <label className="erp-label">Contact No.</label>
              <input value={contactNo} onChange={e => setContactNo(e.target.value)} className="erp-input w-full" />
            </div>
            <div className="col-span-2">
              <label className="erp-label">Address</label>
              <input value={customerAddress} onChange={e => setCustomerAddress(e.target.value)} className="erp-input w-full" />
            </div>
            <div>
              <label className="erp-label">Customer GSTIN</label>
              <input value={customerGstin} onChange={e => setCustomerGstin(e.target.value)} className="erp-input w-full font-mono uppercase" />
            </div>
            
            <div className="col-span-6 border-t border-slate-200 mt-2 pt-2">
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input type="checkbox" checked={useShippingAddress} onChange={e => setUseShippingAddress(e.target.checked)} className="accent-white" />
                Custom Shipping Address
              </label>
              {useShippingAddress && (
                <div className="mt-2">
                  <label className="erp-label">Shipping Address</label>
                  <textarea value={shippingAddress} onChange={e => setShippingAddress(e.target.value)} className="erp-input w-full resize-none h-12" placeholder="Enter complete shipping address..." />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Section 2: Particulars Input */}
        <div className="erp-container">
          <div className="erp-header py-1 text-xs">Particulars</div>
          <div className="p-2 bg-slate-50 border-b border-slate-200">
            {/* Row 1 */}
            <div className="grid grid-cols-12 gap-3 items-start mb-3">
              <div className="col-span-5 flex flex-col justify-end">
                <div className="flex justify-between items-center mb-1 min-h-[18px]">
                  <label className="erp-label !mb-0 flex items-center gap-1.5">
                    Item Name <span className="text-red-500">*</span>
                    <button onClick={() => setShowAdvancedSearch(true)} className="text-primary hover:text-blue-400 bg-primary/10 p-0.5 rounded transition" title="Advanced Search">
                      <Search className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => setShowQuickAddModal(true)} className="text-emerald-500 hover:text-emerald-400 bg-emerald-500/10 p-0.5 rounded transition" title="Add New Item">
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={async () => { try { const { data } = await productsApi.list({limit:500}); setProducts(data.products); toast.success('Products Refreshed!'); } catch(e){} }} className="text-slate-600 hover:text-slate-900 bg-[#E2E8F0] hover:bg-slate-100 p-0.5 rounded transition" title="Refresh Items">
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </label>
                  {itemInput.productId && (() => {
                    const prod = products.find(p => p._id === itemInput.productId);
                    if (isServiceItem(prod)) {
                      return <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700">Service Item</span>;
                    }
                    return (
                      <span className="text-[10px] text-slate-600">
                        Stk: <span className="text-emerald-600 font-bold">{parseFloat((prod?.currentStock || 0).toFixed(2))}</span> | Rk: <span className="text-slate-900">{prod?.location || 'N/A'}</span>
                      </span>
                    );
                  })()}
                </div>
                <div className="relative">
                  <div className="flex w-full relative">
                    <input value={itemSearch} onChange={e => { setItemSearch(e.target.value); setShowItemDD(true); setItemHighlightIndex(-1); }} onFocus={() => setShowItemDD(true)} 
                      onKeyDown={e => {
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          if (!showItemDD) { setShowItemDD(true); setItemHighlightIndex(0); }
                          else { setItemHighlightIndex(prev => Math.min(prev + 1, filteredProducts.length - 1)); }
                          requestAnimationFrame(() => (e.currentTarget.closest('.relative')?.parentElement?.querySelector('[data-ac-active="true"]') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' }));
                          return;
                        }
                        if (!showItemDD) return;
                        if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setItemHighlightIndex(prev => Math.max(prev - 1, 0));
                          requestAnimationFrame(() => (e.currentTarget.closest('.relative')?.parentElement?.querySelector('[data-ac-active="true"]') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' }));
                        }
                        else if (e.key === 'Enter' && (itemHighlightIndex >= 0 || itemSearch.trim().length > 0)) {
                          e.preventDefault();
                          e.stopPropagation();
                          const chosen = filteredProducts[itemHighlightIndex >= 0 ? itemHighlightIndex : 0];
                          if (chosen) pickProduct(chosen);
                        }
                        else if (e.key === 'Escape') { setShowItemDD(false); }
                      }}
                      className="erp-input w-full pr-6 text-xs" placeholder="Type item name..." />
                    <button type="button" onClick={() => setShowItemDD(!showItemDD)} className="absolute right-1 top-1 text-slate-400 hover:text-slate-600 bg-white px-1">
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>
                  {showItemDD && filteredProducts.length > 0 && (
                    <div className="absolute top-full left-0 right-0 bg-white border border-slate-200 z-50 max-h-40 overflow-y-auto shadow-2xl min-w-[300px]">
                      {filteredProducts.map((p, idx) => (
                        <div key={p._id} data-ac-active={itemHighlightIndex === idx ? 'true' : undefined} onClick={() => pickProduct(p)} className={`px-2 py-1.5 text-xs cursor-pointer border-b border-slate-200 flex justify-between items-center group ${itemHighlightIndex === idx ? 'bg-blue-100' : 'hover:bg-slate-100'}`}>
                          <div className="flex flex-col">
                            <span className="text-slate-900 font-medium">{p.name}</span>
                            {isServiceItem(p) ? (
                              <span className="text-[9px] font-semibold text-violet-700">Service (No stock limit)</span>
                            ) : (
                              <span className="text-[9px] text-slate-600">Stock: <span className={p.currentStock! <= 0 ? 'text-red-600 font-bold' : 'text-emerald-600'}>{parseFloat((p.currentStock || 0).toFixed(2))}</span></span>
                            )}
                          </div>
                          <div className="flex gap-2 items-center">
                             {(() => {
                               const pm = getCustomerDropdownPriceMeta(p, selectedCustomer);
                               return (
                                 <>
                                   {pm.secondaryHint && (
                                     <span className="text-[9px] text-slate-500 bg-slate-100 px-1 rounded opacity-0 group-hover:opacity-100">{pm.secondaryHint}</span>
                                   )}
                                   <span className={pm.priceClassName}>{pm.tierTag ? `${pm.tierTag} ` : ''}₹{pm.activePrice}</span>
                                 </>
                               );
                             })()}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {itemInput.productId && (() => {
                    const prod = products.find(p => p._id === itemInput.productId);
                    if (isServiceItem(prod)) return null;
                    const avail = prod?.availableBatches || prod?.batches || [];
                    const custPricing = resolveCustomerPricingProfile(selectedCustomer);
                    return (
                      <InlineBatchSelect
                        availableBatches={avail}
                        selectedBatchNo={itemInput.batchNo}
                        selectedBatches={itemInput.batches}
                        unit={itemInput.unit}
                        item={prod}
                        isWholesale={custPricing.isWholesale}
                        priceTier={custPricing.priceTier}
                        extraAllowedMap={getExtraAllowedMapForProduct(itemInput.productId, itemInput.unit, prod)}
                        autoOpenTrigger={batchOpenTrigger}
                        onChange={handleInputBatchChange}
                        onOpenMultiBatch={prod && avail.length > 1 ? () => {
                          setPendingBatchItem({ product: prod, quantity: enableActualQty ? (itemInput.actualQty || itemInput.quantity) : itemInput.quantity, itemInputData: { ...itemInput } });
                          setPendingBatchRowIdx(-1);
                          setShowBatchModal(true);
                        } : undefined}
                      />
                    );
                  })()}
                  {itemInput.productId && lastPrices.length > 0 && (
                    <div className="relative group/lastsold mt-1 inline-block">
                      <div className="text-[10px] text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 cursor-pointer flex items-center gap-1">
                        Last Sold: ₹{lastPrices[0].price} ({lastPrices[0].date})
                        <svg className="w-3 h-3 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                      </div>
                      <div className="absolute top-full left-0 z-50 mt-1 hidden group-hover/lastsold:block bg-white border border-slate-200 p-1 rounded-lg shadow-2xl min-w-max">
                         <div className="text-[10px] px-2 py-1 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200 mb-1">Last 5 Sales</div>
                         {lastPrices.map((lp, i) => (
                           <div key={i} className="px-3 py-1.5 text-xs text-slate-700 flex justify-between gap-4 border-b border-slate-100 last:border-0 hover:bg-slate-50 cursor-default">
                             <span>{lp.date}</span> 
                             <span className="font-semibold text-emerald-600">₹{lp.price}</span>
                             <span className="text-[9px] text-slate-400">{lp.invoiceNumber ? `#${lp.invoiceNumber}` : ''}</span>
                           </div>
                         ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              
              <div className="col-span-1">
                <label className="erp-label truncate">Unit*</label>
                <select 
                  value={itemInput.unit}
                  onChange={e => {
                    const newUnit = e.target.value;
                    let newRate = itemInput.rate;
                    if (newUnit === itemInput.secondaryUnit) {
                       newRate = itemInput.conversionRate ? (itemInput.selectedBaseRate || 0) / itemInput.conversionRate : (itemInput.secSalePrice || itemInput.rate);
                    } else if (newUnit === itemInput.primaryUnit) {
                       newRate = itemInput.selectedBaseRate || itemInput.primaryRate || 0;
                    }
                    setItemInput({...itemInput, unit: newUnit, rate: newRate});
                  }} 
                  className="erp-input w-full px-1"
                >
                  {itemInput.primaryUnit ? (
                    <>
                      <option value={itemInput.primaryUnit}>{itemInput.primaryUnit}</option>
                      {itemInput.secondaryUnit && <option value={itemInput.secondaryUnit}>{itemInput.secondaryUnit}</option>}
                    </>
                  ) : (
                    <>{units.map(u => <option key={u} value={u}>{u}</option>)}</>
                  )}
                </select>
              </div>

              <div className="col-span-1">
                <label className="erp-label truncate">{enableActualQty ? 'B.Qty*' : 'Qty*'}</label>
                <DecimalNumberInput
                  min={0}
                  value={itemInput.quantity}
                  onChangeValue={entered => {
                    setItemInput(prev => ({ ...prev, quantity: Math.max(0, entered) }));
                  }}
                  placeholder="0"
                  className="erp-input w-full px-1"
                />
              </div>
              
              {enableActualQty ? (
                <div className="col-span-1">
                  <label className="erp-label truncate">Actual Qty</label>
                  <DecimalNumberInput
                    min={0}
                    max={getCurrentMaxBatchStock() ?? undefined}
                    value={itemInput.actualQty}
                    onChangeValue={val => {
                      const maxBatchStock = getCurrentMaxBatchStock();
                      const clampedActual = clampQtyToBatchLimit(val, maxBatchStock, itemInput.unit, 'Actual Qty');
                      setItemInput(prev => {
                        const singleBatchNo = prev.batches?.length === 1 ? prev.batches[0].batchNo : prev.batchNo;
                        const singleBatchId = (prev as any).batchId || (prev.batches?.[0] as any)?.batchId;
                        const nextBatches = singleBatchNo && (!prev.batches || prev.batches.length <= 1)
                          ? [{ batchId: singleBatchId, batchNo: singleBatchNo, quantity: clampedActual }]
                          : prev.batches;
                        return { ...prev, actualQty: clampedActual, batches: nextBatches };
                      });
                    }}
                    className="erp-input w-full px-1"
                    placeholder="Auto"
                    title="Auto-populated from batch selection; editable up to batch stock"
                  />
                </div>
              ) : (
                <div className="col-span-1" />
              )}
              
              <div className="col-span-1 relative group">
                <label className="erp-label truncate">Sale Price <span className="text-[8px] text-blue-400 lowercase cursor-pointer">▼</span></label>
                <div className="relative">
                   <span className="absolute left-1 top-1 text-[10px] text-slate-600">₹</span>
                   <input type="number" value={itemInput.rate === 0 ? '' : itemInput.rate} onChange={e => setItemInput({...itemInput, rate: parseFloat(e.target.value) || 0})} className="erp-input w-full pl-3 px-1" />
                </div>
                
                {itemInput.productId && (
                  <div className="absolute top-full left-0 z-50 mt-1 hidden group-hover:block bg-white border border-slate-200 p-1 rounded-lg shadow-2xl min-w-max border-t-[#0078D7]">
                     <div className="text-[10px] px-2 py-1.5 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200 mb-1">Available Prices</div>
                     
                     {[
                       { label: 'Retail', price: itemInput.primaryRate, color: 'text-slate-900' },
                       { label: 'Wholesale', price: itemInput.sellingPrice2, color: 'text-purple-600' },
                       { label: 'Price 3', price: itemInput.sellingPrice3, color: 'text-primary' },
                       { label: 'M.R.P.', price: itemInput.mrp, color: 'text-orange-600' },
                       ...lastPrices.map(lp => ({ label: `Last Sold (${lp.date})`, price: lp.price, color: 'text-emerald-600', isLast: true }))
                     ].map((opt, i) => opt.price ? (
                        <div key={i} onClick={() => {
                           const basePrice = opt.price!;
                           let newRate = basePrice;
                           if (itemInput.unit === itemInput.secondaryUnit && itemInput.conversionRate) {
                             newRate = basePrice / itemInput.conversionRate;
                           }
                           setItemInput({...itemInput, rate: newRate, selectedBaseRate: basePrice});
                        }} className={`px-3 py-1.5 text-xs hover:bg-[#F1F5F9] cursor-pointer flex justify-between gap-4 rounded ${opt.color} ${(opt as any).isLast ? 'border-t border-slate-200 mt-1 pt-2' : ''}`}>
                          <span>{opt.label}</span> <span>₹{opt.price}</span>
                        </div>
                     ) : null)}
                  </div>
                )}
              </div>
              
              <div className="col-span-1">
                <label className="erp-label truncate">MRP</label>
                <div className="relative">
                   <span className="absolute left-1 top-1 text-[10px] text-slate-600">₹</span>
                   <input type="number" value={itemInput.mrp === 0 ? '' : itemInput.mrp} onChange={e => setItemInput({...itemInput, mrp: parseFloat(e.target.value) || 0})} className="erp-input w-full pl-3 px-1" />
                </div>
              </div>
              
              <div className="col-span-1">
                <label className="erp-label truncate block mb-1">Discount</label>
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
                    className="erp-input w-full rounded-none px-1" 
                  />
                  <select 
                    value={itemInput.discountType || 'percentage'} 
                    onChange={e => setItemInput({...itemInput, discountType: e.target.value as 'percentage' | 'amount', discount: 0, discountAmount: 0})} 
                    className="erp-input rounded-l-none bg-slate-100 px-0.5 border-l-0 text-xs w-8 cursor-pointer outline-none focus:ring-0">
                    <option value="percentage">%</option>
                    <option value="amount">₹</option>
                  </select>
                </div>
              </div>

              <div className="col-span-1">
                <label className="erp-label truncate">Tax (%)</label>
                <input type="number" value={itemInput.gstRate === 0 ? '' : itemInput.gstRate} onChange={e => setItemInput({...itemInput, gstRate: parseFloat(e.target.value) || 0})} className="erp-input w-full px-1" />
              </div>
            </div>

            {/* Row 2 */}
            <div className="grid grid-cols-12 gap-3 items-end">
              <div className="col-span-2 flex flex-col justify-end">
                <div className="flex items-center gap-1 mb-1">
                   <label className="flex items-center gap-0.5 text-[8px] cursor-pointer leading-none"><input type="radio" checked className="accent-white" /> Tag</label>
                   <label className="flex items-center gap-0.5 text-[8px] cursor-pointer leading-none"><input type="radio" className="accent-white" /> Code</label>
                </div>
                <input value={itemInput.tag} onChange={e => setItemInput({...itemInput, tag: e.target.value})} className="erp-input w-full px-1" placeholder="Tag..." />
              </div>

              <div className="col-span-6">
                <label className="erp-label truncate">Item Description</label>
                <input value={itemInput.description} onChange={e => setItemInput({...itemInput, description: e.target.value})} className="erp-input w-full px-1" placeholder="Optional" />
              </div>

              <div className="col-span-1">
                <label className="erp-label truncate">Cess (%)</label>
                <input type="number" value={itemInput.cess === 0 ? '' : itemInput.cess} onChange={e => setItemInput({...itemInput, cess: parseFloat(e.target.value) || 0})} className="erp-input w-full px-1" />
              </div>

              <div className="col-span-2">
                <label className="erp-label truncate">Amount</label>
                <div className="erp-input w-full bg-emerald-50 text-emerald-600 font-bold px-1 overflow-hidden truncate">₹{calculateItem(itemInput).totalAmount.toFixed(2)}</div>
              </div>

              <div className="col-span-1 flex justify-end">
                <button onClick={addItem} className="h-[28px] w-full flex items-center justify-center bg-green-600 hover:bg-green-700 text-white rounded transition" title="Add Item">
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Section 3: Item Grid */}
        <div className="erp-container flex-1 overflow-hidden flex flex-col min-h-[150px]">
           <div className="flex justify-between items-center bg-[#F8FAFC] px-2 py-1 border-b border-slate-200">
             <div className="text-xs font-bold text-slate-700">Added Items</div>
             <button onClick={handleAutoAssign} className="text-[10px] bg-action-100 text-action-700 font-bold px-2 py-1 rounded hover:bg-action-200 transition">
               ✨ Auto-Assign Batches
             </button>
           </div>
           <div
             className="grid erp-grid-header border-b border-slate-200"
             style={{
               gridTemplateColumns:
                 invoiceType === 'GST'
                   ? (enableActualQty
                       ? '0.5fr 3fr 0.8fr 0.8fr 0.7fr 0.9fr 0.7fr 0.6fr 0.6fr 1.1fr 0.7fr'
                       : '0.5fr 3.2fr 0.8fr 0.7fr 0.9fr 0.7fr 0.7fr 0.7fr 1.1fr 0.7fr')
                   : (enableActualQty
                       ? '0.5fr 3.6fr 0.9fr 0.9fr 0.8fr 1fr 0.8fr 1.2fr 0.7fr'
                       : '0.5fr 4fr 0.9fr 0.8fr 1fr 0.8fr 1.3fr 0.7fr')
             }}
           >
             <div className="erp-grid-cell">S.No</div>
             <div className="erp-grid-cell">Item Name</div>
             <div className="erp-grid-cell text-center">{enableActualQty ? 'Billed Qty' : 'Qty'}</div>
             {enableActualQty && <div className="erp-grid-cell text-center text-amber-600">Actual Qty</div>}
             <div className="erp-grid-cell">Unit</div>
             <div className="erp-grid-cell text-right">Unit Price</div>
             <div className="erp-grid-cell text-center">Disc%</div>
             {invoiceType === 'GST' && <div className="erp-grid-cell text-center">Tax%</div>}
             {invoiceType === 'GST' && <div className="erp-grid-cell text-center">Cess%</div>}
             <div className="erp-grid-cell text-right">Total</div>
             <div className="erp-grid-cell text-center"></div>
           </div>
           <div className="flex-1 overflow-y-auto bg-white">
              {lineItems.length === 0 ? (
                <div className="p-10 text-center text-slate-400 italic text-sm">No items added yet...</div>
              ) : (
                lineItems.map((item, idx) => (
                  <div
                    key={idx}
                    {...getDragRowProps(idx)}
                    className={`grid erp-grid-row group ${getDragRowClassName(idx)}`}
                    style={{
                      gridTemplateColumns:
                        invoiceType === 'GST'
                          ? (enableActualQty
                              ? '0.5fr 3fr 0.8fr 0.8fr 0.7fr 0.9fr 0.7fr 0.6fr 0.6fr 1.1fr 0.7fr'
                              : '0.5fr 3.2fr 0.8fr 0.7fr 0.9fr 0.7fr 0.7fr 0.7fr 1.1fr 0.7fr')
                          : (enableActualQty
                              ? '0.5fr 3.6fr 0.9fr 0.9fr 0.8fr 1fr 0.8fr 1.2fr 0.7fr'
                              : '0.5fr 4fr 0.9fr 0.8fr 1fr 0.8fr 1.3fr 0.7fr')
                    }}
                  >
                    <div className="erp-grid-cell text-slate-600">
                      <SerialReorderCell
                        index={idx}
                        total={lineItems.length}
                        onMoveUp={() => moveItem(idx, idx - 1)}
                        onMoveDown={() => moveItem(idx, idx + 1)}
                      />
                    </div>
                    <div className="erp-grid-cell font-medium flex items-center overflow-hidden whitespace-nowrap min-w-0">
                      <span className="truncate" title={item.productName}>{item.productName}{item.printName?.trim() ? <span className="ml-1.5 text-[10px] font-semibold text-indigo-600">(Print: {item.printName})</span> : null}</span>
                      {item.tag && <span className="ml-1 text-[9px] bg-[#E2E8F0] px-1 rounded text-slate-600 whitespace-nowrap">{item.tag}</span>}
                      {item.batches && item.batches.length > 0 ? (
                        <span className="ml-1 text-[9px] text-slate-500 border border-slate-200 rounded px-1 whitespace-nowrap" title={item.batches.map(b => `${b.batchNo} (${b.quantity})`).join(', ')}>
                          Batches: {item.batches.map(b => b.batchNo).join(', ')}
                        </span>
                      ) : item.batchNo && (
                        <span className="ml-1 text-[9px] text-slate-500 border border-slate-200 rounded px-1 whitespace-nowrap">Batch: {item.batchNo}</span>
                      )}
                      {item.description && <span className="ml-1 text-[10px] text-slate-400 font-normal truncate" title={item.description}>({item.description})</span>}
                    </div>
                    <div className="erp-grid-cell text-center">{item.quantity}</div>
                    {enableActualQty && <div className="erp-grid-cell text-center text-amber-600 font-semibold">{item.actualQty ?? '—'}</div>}
                    <div className="erp-grid-cell">{item.unit}</div>
                    <div className="erp-grid-cell text-right">₹{(item.rate || 0).toFixed(3)}</div>
                    <div className="erp-grid-cell text-center text-red-400">
                      {item.discountType === 'percentage' && item.discount > 0 ? `${item.discount}%` : ''}
                      {item.discountType === 'amount' && item.discountAmount > 0 ? `₹${item.discountAmount.toFixed(2)}` : ''}
                    </div>
                    {invoiceType === 'GST' && <div className="erp-grid-cell text-center text-blue-400">{item.gstRate}%</div>}
                    {invoiceType === 'GST' && <div className="erp-grid-cell text-center">{item.cess}%</div>}
                    <div className="erp-grid-cell text-right font-bold text-emerald-500 flex items-center justify-end">
                      ₹{item.totalAmount.toFixed(2)}
                    </div>
                    <div className="erp-grid-cell flex items-center justify-center gap-1">
                      <button onClick={() => editItem(idx)} className="p-1 text-blue-400 hover:bg-primary/10 rounded">
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button onClick={() => removeItem(idx)} className="p-1 text-red-500 hover:bg-red-500/10 rounded">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))
              )}
           </div>
        </div>

        {/* Section 4: Footer */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
           
           {/* Column 1: Summary */}
           <div className="erp-footer-box flex flex-col justify-start space-y-3">
              <div>
                <label className="erp-label block mb-1">Total Quantity</label>
                <div className="text-xl font-bold bg-yellow-50 p-1 border border-yellow-200 text-yellow-700 rounded text-center">{totalQty}</div>
              </div>
              
              <div>
                <label className="erp-label block mb-1">Overall Discount</label>
                <div className="flex">
                  <input type="number" value={globalDiscountValue === 0 ? '' : globalDiscountValue} onChange={e => setGlobalDiscountValue(parseFloat(e.target.value) || 0)} className="erp-input w-full rounded-r-none border-r-0 pl-2" placeholder="0.00" />
                  <select value={globalDiscountType} onChange={e => setGlobalDiscountType(e.target.value)} className="erp-input w-16 rounded-l-none bg-gray-50 text-gray-700 px-1 font-bold text-center border-l-0">
                    <option value="%">%</option>
                    <option value="₹">₹</option>
                  </select>
                </div>
              </div>

              {discountSchemes.length > 0 && (
                <div>
                  <label className="erp-label block mb-1">Discount Scheme</label>
                  <select 
                    value={selectedSchemeId} 
                    onChange={e => applyDiscountScheme(e.target.value)} 
                    className="erp-input w-full text-slate-900"
                  >
                    <option value="">No Scheme</option>
                    {discountSchemes.map(s => (
                      <option key={s._id || s.name} value={s._id || s.name}>
                        {s.name} ({s.type === 'PERCENTAGE' ? `${s.value}%` : `₹${s.value}`})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="erp-label block mb-1">Shipping / GST%</label>
                <div className="flex gap-1">
                  <input type="number" value={shippingCharge === 0 ? '' : shippingCharge} onChange={e => setShippingCharge(parseFloat(e.target.value) || 0)} className="erp-input w-2/3" placeholder="Amount" />
                  <input type="number" value={shippingGstRate === 0 ? '' : shippingGstRate} onChange={e => setShippingGstRate(parseFloat(e.target.value) || 0)} className="erp-input w-1/3" placeholder="GST%" />
                </div>
              </div>
              <div>
                <label className="erp-label block mb-1">Sold By</label>
                <select value={soldBy} onChange={e => setSoldBy(e.target.value)} className="erp-input w-full">
                  <option value="">Select Agent</option>
                  <option>Admin</option><option>Sales Executive A</option>
                </select>
              </div>
           </div>

           {/* Column 2 & 3: Payment Details & Remarks */}
           <div className="erp-footer-box space-y-2 col-span-2 flex flex-col">
              <div className="bg-[#F1F5F9] p-1 text-[10px] font-bold text-center border border-slate-200">PAYMENT DETAILS</div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1">
                <div className="space-y-1">
                  <div className="text-[9px] text-slate-600 font-bold">PAYMENT 1</div>
                  <select value={paymentMode1} onChange={e => setPaymentMode1(e.target.value)} className="erp-input w-full text-xs p-1 h-7 mb-1">
                    {PAYMENT_MODES.map(m => <option key={m}>{m}</option>)}
                  </select>
                  {['Bank Transfer', 'UPI', 'Cheque', 'NEFT', 'RTGS'].includes(paymentMode1) && (
                    <>
                      {paymentMode1 === 'UPI' && (
                        <select value={upiApp1} onChange={e => setUpiApp1(e.target.value)} className="erp-input w-full text-xs p-1 h-7 mb-1 bg-indigo-50/40">
                          {UPI_APP_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                        </select>
                      )}
                      <select value={bankId1} onChange={e => setBankId1(e.target.value)} className="erp-input w-full text-xs p-1 h-7 mb-1">
                        <option value="">-- Select Bank --</option>
                        {banks.map(b => <option key={b._id} value={b._id}>{b.name} {b.accountNumber ? `(${b.accountNumber})` : ''}</option>)}
                      </select>
                      {banks.length === 0 && (
                        <a href="/dashboard/accounts/Bank" target="_blank" className="text-[9px] text-blue-600 underline hover:text-blue-800">⚠️ No banks found. Click to add bank account →</a>
                      )}
                    </>
                  )}
                  <div className="relative">
                    <span className="absolute left-1 top-1 text-[10px] text-slate-600">₹</span>
                    <input type="number" value={amountReceived1 === 0 ? '' : amountReceived1} onChange={e => setAmountReceived1(parseFloat(e.target.value) || 0)} className="erp-input w-full pl-3 text-xs p-1 h-7 text-emerald-400 font-bold" placeholder="Amt 1" />
                  </div>
                  <div className="flex gap-1">
                    <input value={txnId1} onChange={e => setTxnId1(e.target.value)} className="erp-input w-1/2 text-xs p-1 h-7" placeholder={paymentMode1 === 'UPI' ? 'UTR / Ref' : 'Txn ID'} />
                    <input type="date" value={paymentDate1} onChange={e => setPaymentDate1(e.target.value)} className="erp-input w-1/2 text-xs p-1 h-7" />
                  </div>
                </div>
                
                <div className="space-y-1">
                  <div className="text-[9px] text-slate-600 font-bold">PAYMENT 2 (Opt)</div>
                  <select value={paymentMode2} onChange={e => setPaymentMode2(e.target.value)} className="erp-input w-full text-xs p-1 h-7 mb-1">
                    <option value="">None</option>
                    {PAYMENT_MODES.map(m => <option key={m}>{m}</option>)}
                  </select>
                  {['Bank Transfer', 'UPI', 'Cheque', 'NEFT', 'RTGS'].includes(paymentMode2) && (
                    <>
                      {paymentMode2 === 'UPI' && (
                        <select value={upiApp2} onChange={e => setUpiApp2(e.target.value)} className="erp-input w-full text-xs p-1 h-7 mb-1 bg-indigo-50/40">
                          {UPI_APP_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                        </select>
                      )}
                      <select value={bankId2} onChange={e => setBankId2(e.target.value)} className="erp-input w-full text-xs p-1 h-7 mb-1">
                        <option value="">-- Select Bank --</option>
                        {banks.map(b => <option key={b._id} value={b._id}>{b.name} {b.accountNumber ? `(${b.accountNumber})` : ''}</option>)}
                      </select>
                      {banks.length === 0 && (
                        <a href="/dashboard/accounts/Bank" target="_blank" className="text-[9px] text-blue-600 underline hover:text-blue-800">⚠️ No banks found. Click to add bank account →</a>
                      )}
                    </>
                  )}
                  <div className="relative">
                    <span className="absolute left-1 top-1 text-[10px] text-slate-600">₹</span>
                    <input type="number" value={amountReceived2 === 0 ? '' : amountReceived2} onChange={e => setAmountReceived2(parseFloat(e.target.value) || 0)} className="erp-input w-full pl-3 text-xs p-1 h-7 text-emerald-400 font-bold" placeholder="Amt 2" />
                  </div>
                  <div className="flex gap-1">
                    <input value={txnId2} onChange={e => setTxnId2(e.target.value)} className="erp-input w-1/2 text-xs p-1 h-7" placeholder={paymentMode2 === 'UPI' ? 'UTR / Ref' : 'Txn ID'} />
                    <input type="date" value={paymentDate2} onChange={e => setPaymentDate2(e.target.value)} className="erp-input w-1/2 text-xs p-1 h-7" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 mt-2">
                 <div>
                    <label className="erp-label block mb-1">Delivery Terms</label>
                    <textarea value={deliveryTerms} onChange={e => setDeliveryTerms(e.target.value)} className="erp-input w-full min-h-[40px] resize-y" />
                 </div>
                 <div>
                    <label className="erp-label block mb-1">Delivery Remarks</label>
                    <textarea value={deliveryRemarks} onChange={e => setDeliveryRemarks(e.target.value)} className="erp-input w-full min-h-[40px] resize-y" placeholder="e.g. Courier Name" />
                 </div>
                 <div>
                    <label className="erp-label block mb-1">Remarks (Private)</label>
                    <textarea value={remarks} onChange={e => setRemarks(e.target.value)} className="erp-input w-full min-h-[40px] resize-y" />
                 </div>
              </div>
           </div>

           {/* Column 4: Totals & Grand Total */}
           <div className="erp-footer-box flex flex-col justify-start">
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>₹{subtotal.toFixed(2)}</span>
                </div>
                {(totalDiscount + globalDiscountAmount) > 0 && (
                  <div className="flex justify-between text-red-400">
                    <span>Discount</span>
                    <span>-₹{(totalDiscount + globalDiscountAmount).toFixed(2)}</span>
                  </div>
                )}
                
                
                {invoiceType === 'GST' && (
                  <>
                    {!isInterState ? (
                      <>
                        <div className="flex justify-between text-slate-600">
                          <span>CGST</span>
                          <span>₹{totalCGST.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>SGST</span>
                          <span>₹{totalSGST.toFixed(2)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between text-slate-600">
                        <span>IGST</span>
                        <span>₹{totalIGST.toFixed(2)}</span>
                      </div>
                    )}
                  </>
                )}
                {shippingCharge > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Shipping Charge</span>
                    <span>₹{shippingCharge.toFixed(2)}</span>
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t-2 border-slate-300 space-y-1 bg-white -mx-2 -mb-2 p-3 rounded-b-lg">
                 {roundOff !== 0 && (
                   <div className="flex justify-between text-xs font-medium text-slate-600 mb-1">
                     <span>Round Off</span>
                     <span>{roundOff > 0 ? '+' : ''}{roundOff.toFixed(2)}</span>
                   </div>
                 )}
                 <div className="flex justify-between items-end">
                    <span className="text-sm font-bold text-yellow-600">GRAND TOTAL</span>
                    <span className="text-3xl font-black text-emerald-600 tracking-tight">₹{grandTotal.toFixed(2)}</span>
                 </div>
                 <div className="flex justify-between text-[11px] font-bold text-slate-600 mt-2 border-t border-slate-200 pt-2">
                    <span>Total Received</span>
                    <span>₹{totalAmountReceived.toFixed(2)}</span>
                 </div>
              </div>
           </div>
        </div>

      </main>

      {/* Advanced Item Search Modal */}
      {showAdvancedSearch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-50/60 backdrop-blur-sm">
          <div className="bg-[#F1F5F9] border border-slate-200 rounded-xl w-full max-w-4xl shadow-2xl flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between p-3 border-b border-slate-200 bg-white">
              <h3 className="text-slate-900 font-bold text-sm">Item Search</h3>
              <button onClick={() => setShowAdvancedSearch(false)} className="p-1 rounded-lg hover:bg-[#F1F5F9] text-slate-600 hover:text-slate-900 transition"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-3 bg-white border-b border-slate-200 grid grid-cols-5 gap-3 items-end">
               <div className="col-span-1">
                 <label className="erp-label">Group</label>
                 <select value={advGroup} onChange={e => setAdvGroup(e.target.value)} className="erp-input w-full"><option value="">All Groups</option>{uniqueGroups.map(g => <option key={g} value={g}>{g}</option>)}</select>
               </div>
               <div className="col-span-1">
                 <label className="erp-label">Brand</label>
                 <select value={advBrand} onChange={e => setAdvBrand(e.target.value)} className="erp-input w-full"><option value="">All Brands</option>{uniqueBrands.map(g => <option key={g} value={g}>{g}</option>)}</select>
               </div>
               <div className="col-span-1">
                 <label className="erp-label">Location/Rack</label>
                 <select value={advLocation} onChange={e => setAdvLocation(e.target.value)} className="erp-input w-full"><option value="">All Locations</option>{uniqueLocations.map(g => <option key={g} value={g}>{g}</option>)}</select>
               </div>
               <div className="col-span-2 relative">
                 <label className="erp-label">Enter text to search</label>
                 <div className="relative">
                   <input value={advText} onChange={e => setAdvText(e.target.value)} className="erp-input w-full pr-10" placeholder="Search by name or code..." />
                   <Search className="w-4 h-4 text-slate-600 absolute right-3 top-1/2 -translate-y-1/2" />
                 </div>
               </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2 bg-[#F1F5F9]">
              <div className="text-[10px] text-slate-600 uppercase font-bold mb-2 ml-1">Search Result(s) - {advFilteredProducts.length} items</div>
              {advFilteredProducts.length === 0 ? (
                 <div className="flex flex-col items-center justify-center py-20 text-slate-600">
                   <Search className="w-10 h-10 mb-2 opacity-50" />
                   <p className="text-xs">No items found.</p>
                 </div>
              ) : (
                 <div className="overflow-x-auto w-full">
                 <table className="w-full text-xs text-left">
                   <thead className="bg-white text-slate-600 sticky top-0">
                     <tr>
                       <th className="p-2 font-medium border-b border-slate-200">Item Name</th>
                       <th className="p-2 font-medium border-b border-slate-200">Group</th>
                       <th className="p-2 font-medium border-b border-slate-200">Brand</th>
                       <th className="p-2 font-medium border-b border-slate-200">Location</th>
                       <th className="p-2 font-medium border-b border-slate-200">Stock</th>
                       <th className="p-2 font-medium border-b border-slate-200">Price</th>
                     </tr>
                   </thead>
                   <tbody>
                     {advFilteredProducts.map(p => (
                       <tr key={p._id} onClick={() => { pickProduct(p); setShowAdvancedSearch(false); }} className="border-b border-[#1A1A1A]/50 hover:bg-[#F1F5F9] cursor-pointer transition">
                         <td className="p-2 text-slate-900 font-medium">{p.name}</td>
                         <td className="p-2 text-slate-600">{p.group || '—'}</td>
                         <td className="p-2 text-slate-600">{p.brand || '—'}</td>
                         <td className="p-2 text-slate-600">{p.location || '—'}</td>
                         <td className={`p-2 font-bold ${p.currentStock! > 0 ? 'text-emerald-400' : 'text-red-400'}`}>{parseFloat((p.currentStock || 0).toFixed(2))}</td>
                         <td className="p-2 text-slate-600">₹{p.sellingPrice}</td>
                       </tr>
                     ))}
                   </tbody>
                 </table>
                 </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Item Modal */}
      {showQuickAddModal && (
        <QuickAddItemModal 
          onClose={() => setShowQuickAddModal(false)}
          onAdded={(newProduct) => {
            setShowQuickAddModal(false);
            setProducts([...products, newProduct]);
            pickProduct(newProduct);
          }}
        />
      )}

      {/* Quick Add Customer Modal */}
      {showQuickAddCustomerModal && (
        <QuickAddCustomerModal 
          initialData={customerToEdit}
          onClose={() => setShowQuickAddCustomerModal(false)}
          onAdded={(newCustomer) => {
            setShowQuickAddCustomerModal(false);
            if (customerToEdit) {
              setCustomers(customers.map(c => c._id === newCustomer._id ? newCustomer : c));
            } else {
              setCustomers([...customers, newCustomer]);
            }
            pickCustomer(newCustomer);
          }}
        />
      )}

      {showBatchModal && pendingBatchItem && (
        <ManualBatchSelectModal
          productName={pendingBatchItem.product.name}
          requestedQuantity={pendingBatchItem.quantity}
          unit={pendingBatchItem.itemInputData.unit}
          availableBatches={pendingBatchItem.product.availableBatches || pendingBatchItem.product.batches || []}
          item={pendingBatchItem.product}
          defaultPriceTier={resolveCustomerPricingProfile(selectedCustomer).priceTier}
          onClose={() => {
            setShowBatchModal(false);
            setPendingBatchItem(null);
          }}
          onConfirm={handleBatchModalConfirm}
        />
      )}

      {/* Bottom Toolbar */}
      <footer className="fixed bottom-0 left-0 right-0 h-12 bg-[#F1F5F9] border-t border-slate-200 flex items-center justify-between px-4 z-50">
        <div className="flex gap-4"></div>
        
        <div className="flex items-center gap-4">
          <div className="text-xs font-mono text-slate-600">
            Balance : <span className={balance > 0 ? 'text-red-500' : 'text-emerald-500'}>₹{balance.toFixed(2)}</span>
          </div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none bg-white px-2.5 py-1 rounded border border-slate-200 hover:border-indigo-300 transition" title="If checked, item descriptions will be included when printing this invoice">
            <input
              type="checkbox"
              checked={printDescription}
              onChange={(e) => setPrintDescription(e.target.checked)}
              className="w-3.5 h-3.5 accent-indigo-600 rounded"
            />
            Print Description
          </label>
        </div>

        <div className="flex gap-2">
            <button onClick={() => handleSave(true)} disabled={saving} className="btn-primary py-1.5 px-3 flex items-center gap-1 text-sm"><Printer className="w-4 h-4" /> Save and Print</button>
            <button onClick={() => handleSave(false)} disabled={saving} className="btn-secondary py-1.5 px-3 flex items-center gap-1 text-sm"><Save className="w-4 h-4" /> Update</button>
        </div>
      </footer>
    </div>
  );
}

