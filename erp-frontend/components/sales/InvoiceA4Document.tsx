'use client';

import React, { forwardRef } from 'react';
import PdfWatermark from '../shared/PdfWatermark';
import RubberStamp from '../shared/RubberStamp';
import { getPrintBillRootStyle } from '../../lib/printThemes';

export function numberToWords(num: number): string {
  const a = [
    '',
    'One ',
    'Two ',
    'Three ',
    'Four ',
    'Five ',
    'Six ',
    'Seven ',
    'Eight ',
    'Nine ',
    'Ten ',
    'Eleven ',
    'Twelve ',
    'Thirteen ',
    'Fourteen ',
    'Fifteen ',
    'Sixteen ',
    'Seventeen ',
    'Eighteen ',
    'Nineteen ',
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const parsed = Number(String(num).replace(/[, ]/g, ''));
  if (!Number.isFinite(parsed)) return 'Not a Number';
  let n = Math.trunc(parsed);
  if (n === 0) return 'Zero';

  let str = '';
  if (n > 9999999) {
    str += numberToWords(Math.floor(n / 10000000)) + 'Crore ';
    n %= 10000000;
  }
  if (n > 99999) {
    str += numberToWords(Math.floor(n / 100000)) + 'Lakh ';
    n %= 100000;
  }
  if (n > 999) {
    str += numberToWords(Math.floor(n / 1000)) + 'Thousand ';
    n %= 1000;
  }
  if (n > 99) {
    str += a[Math.floor(n / 100)] + 'Hundred ';
    n %= 100;
  }
  if (n > 0) {
    if (n < 20) str += a[n];
    else {
      str += b[Math.floor(n / 10)] + ' ';
      if (n % 10 > 0) str += a[n % 10];
    }
  }
  return str.trim();
}

export function getPrintedInvoiceItemName(item: any): string {
  const pName =
    typeof item?.printName === 'string' && item.printName.trim()
      ? item.printName.trim()
      : typeof item?.productId?.printName === 'string' && item.productId.printName.trim()
      ? item.productId.printName.trim()
      : '';
  return pName || item?.productName || '';
}

interface InvoiceA4DocumentProps {
  id?: string;
  invoice: any;
  business: any;
  copyType?: string;
  showDescription?: boolean;
  printColor?: string;
  stampStyle?: string;
  stampColor?: string;
}

const InvoiceA4Document = forwardRef<HTMLDivElement, InvoiceA4DocumentProps>(
  function InvoiceA4Document(
    {
      id = 'invoice-print-area',
      invoice,
      business,
      copyType = 'Original Copy',
      showDescription = false,
      printColor = 'classic-navy',
      stampStyle,
      stampColor,
    },
    ref
  ) {
    if (!invoice || !business) return null;

    const isInterState = Boolean(invoice.isInterState);
    const isNonGst =
      invoice.invoiceType?.toUpperCase() === 'NON-GST' || invoice.invoiceType === 'Bill of Supply';
    const tAndC =
      invoice.termsAndConditions ||
      business.termsAndConditions ||
      '1. Any complaint regarding goods should be made within 24 hrs from the Receipt.\n2. Interest will be charged @ 18% p.a. on invoice amount including GST amount.\n3. Goods once sold will not be taken back.';

    const lineItems: any[] = Array.isArray(invoice.lineItems) ? invoice.lineItems : [];
    const totalTaxable = Number(invoice.totalTaxableAmount || 0);
    const totalGst = Number(invoice.totalGST || 0);
    const totalCgst = Number(invoice.totalCGST || 0);
    const totalSgst = Number(invoice.totalSGST || 0);
    const totalIgst = Number(invoice.totalIGST || 0);
    const subtotal = Number(invoice.subtotal || 0);
    const totalDiscount = Number(invoice.totalDiscount || 0) + Number(invoice.discountAmount || 0);
    const shippingCharge = Number(invoice.shippingCharge || 0);
    const grandTotal = Number(invoice.grandTotal || 0);
    const roundOffVal =
      invoice.roundOff !== undefined
        ? Number(invoice.roundOff)
        : grandTotal - (totalTaxable + totalGst + shippingCharge - Number(invoice.discountAmount || 0));

    return (
      <div
        ref={ref}
        id={id}
        style={getPrintBillRootStyle(printColor)}
        className="print-bill-root a4-page w-[210mm] h-[297mm] bg-white shadow-2xl print:shadow-none p-8 print:p-0 box-border relative flex flex-col overflow-hidden text-black font-sans text-[11px]"
      >
        <PdfWatermark logo={business.logo} />

        {/* Outer Container */}
        <div className="border-2 border-gray-800 flex-1 flex flex-col relative z-10">
          {/* Header */}
          <div className="flex justify-between items-start border-b-2 border-gray-800 p-2">
            <div className="flex items-center gap-4">
              {business.logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={business.logo} crossOrigin="anonymous" className="w-20 h-20 object-contain" alt="Logo" />
              )}
              <div>
                <h1 className="text-3xl font-black text-blue-900 uppercase tracking-tight">
                  {business.businessName || business.name}
                </h1>
                <p className="text-gray-700">{business.address?.street?.toUpperCase()}</p>
                <p className="text-gray-700">
                  {business.address?.city?.toUpperCase()}, {business.address?.state?.toUpperCase()}{' '}
                  {business.gstin?.length >= 2 && `(${business.gstin.substring(0, 2)})`} {business.address?.pinCode}
                </p>
                <p className="text-gray-700 font-semibold mt-1">Ph: {business.mobile || business.phone}</p>
              </div>
            </div>
            <div className="text-right flex flex-col items-end">
              <h2 className="pb-title text-2xl font-black uppercase tracking-widest text-gray-800 border-b-2 border-gray-800 pb-1 mb-2">
                {isNonGst ? 'RETAIL INVOICE' : 'TAX INVOICE'}
              </h2>
              <p className="text-[10px] font-semibold">{copyType}</p>
              {business.gstin && <p className="text-[11px] font-bold mt-1 text-gray-700">GSTIN: {business.gstin}</p>}
              {business.pan && <p className="text-[11px] font-bold text-gray-700">PAN: {business.pan}</p>}
            </div>
          </div>

          {/* Meta Info Grid */}
          <div className="grid grid-cols-2 border-b-2 border-gray-800 text-[10px]">
            {/* Bill To */}
            <div className="border-r-2 border-gray-800 p-2 flex flex-col">
              <div className="font-bold text-blue-900 mb-1 border-b border-gray-300 pb-1">
                Billed To (Customer Detail)
              </div>
              <div className="grid grid-cols-[60px_1fr] gap-x-1 font-semibold text-gray-800">
                <span>Name</span>
                <span>: {invoice.customerSnapshot?.name?.toUpperCase()}</span>
                <span>Address</span>
                <span className="whitespace-pre-wrap leading-tight">
                  : {invoice.customerSnapshot?.address?.toUpperCase() || 'N/A'}
                </span>
                {invoice.shippingAddress && (
                  <>
                    <span>Shipped To</span>
                    <span className="whitespace-pre-wrap leading-tight">
                      : {invoice.shippingAddress.toUpperCase()}
                    </span>
                  </>
                )}
                <span>Contact</span>
                <span>: {invoice.customerSnapshot?.mobile || invoice.contactNo || 'N/A'}</span>
                {!isNonGst && (
                  <>
                    <span>GSTIN</span>
                    <span>: {invoice.customerSnapshot?.gstin || 'N/A'}</span>
                  </>
                )}
                <span>State</span>
                <span>
                  : {invoice.placeOfSupply?.toUpperCase() || 'N/A'}{' '}
                  {invoice.customerSnapshot?.gstin && invoice.customerSnapshot.gstin.length >= 2
                    ? `(${invoice.customerSnapshot.gstin.substring(0, 2)})`
                    : ''}
                </span>
              </div>
            </div>

            {/* Invoice Meta */}
            <div className="p-2 flex flex-col">
              <div className="font-bold text-blue-900 mb-1 border-b border-gray-300 pb-1">Invoice Details</div>
              <div className="grid grid-cols-[100px_1fr] gap-x-1 font-semibold text-gray-800">
                <span>Invoice No.</span>
                <span>: {invoice.invoiceNumber}</span>
                <span>Invoice Date</span>
                <span>: {new Date(invoice.invoiceDate).toLocaleDateString('en-GB')}</span>
                <span>Payment Mode</span>
                <span className="whitespace-pre-wrap leading-tight">: {invoice.paymentMode}</span>
                <span>Reverse Charge</span>
                <span>: {invoice.isReverseCharge ? 'YES' : 'NO'}</span>
                <span>Transport</span>
                <span>: {invoice.deliveryTerms || 'N/A'}</span>
                {invoice.txnId && (
                  <>
                    <span>Transaction ID</span>
                    <span className="whitespace-pre-wrap leading-tight">: {invoice.txnId}</span>
                  </>
                )}
                {invoice.deliveryRemarks && (
                  <>
                    <span>Delivery Note</span>
                    <span className="whitespace-pre-wrap leading-tight">: {invoice.deliveryRemarks}</span>
                  </>
                )}
                {invoice.paymentHistory && invoice.paymentHistory.length > 0 && (
                  <>
                    <span className="self-start pt-1">Payment Hist.</span>
                    <span className="whitespace-pre-wrap leading-tight pt-1 border-t border-gray-100 mt-1">
                      :{' '}
                      {invoice.paymentHistory
                        .map(
                          (p: any) =>
                            `${new Date(p.date).toLocaleDateString('en-GB')} - ${p.mode}${
                              p.bankId && p.bankId.bankName ? ` (${p.bankId.bankName})` : ''
                            } - ₹${p.amount}`
                        )
                        .join('\n  ')}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Items Table */}
          <div className="flex-1 border-b-2 border-gray-800">
            <table className="w-full h-full text-center border-collapse text-[10px] table-fixed font-semibold text-gray-800">
              <thead>
                <tr className="border-b-2 border-gray-800 bg-action-50 text-blue-900">
                  <th className="border-r-2 border-gray-800 p-1 w-[4%]">Sr</th>
                  <th className={`border-r-2 border-gray-800 p-1 text-left ${isNonGst ? 'w-[60%]' : 'w-[32%]'}`}>
                    Product / Service Description
                  </th>
                  {!isNonGst && <th className="border-r-2 border-gray-800 p-1 w-[10%]">HSN/SAC</th>}
                  <th className={`border-r-2 border-gray-800 p-1 ${isNonGst ? 'w-[12%]' : 'w-[8%]'}`}>Qty</th>
                  <th className={`border-r-2 border-gray-800 p-1 ${isNonGst ? 'w-[12%]' : 'w-[10%]'}`}>Rate</th>
                  {!isNonGst && <th className="border-r-2 border-gray-800 p-1 w-[12%]">Taxable</th>}
                  {!isNonGst && (
                    <th className="border-r-2 border-gray-800 p-0 w-[12%]">
                      <div className="border-b-2 border-gray-800 pb-[1px]">GST</div>
                      <div className="flex">
                        <span className="w-1/2 border-r-2 border-gray-800">%</span>
                        <span className="w-1/2">Amt</span>
                      </div>
                    </th>
                  )}
                  <th className="p-1 w-[12%]">Total</th>
                </tr>
              </thead>
              <tbody>
                {lineItems.map((item: any, idx: number) => {
                  const taxAmt = Number(item.cgst || 0) + Number(item.sgst || 0) + Number(item.igst || 0);
                  const taxable = Number(item.taxableAmount || 0);
                  const totalAmt = taxable + taxAmt;
                  return (
                    <tr key={idx} className="align-top border-b border-gray-200">
                      <td className="border-r-2 border-gray-800 px-1 py-1">{idx + 1}</td>
                      <td className="border-r-2 border-gray-800 px-1 py-1 text-left">
                        <span className="font-bold text-gray-900">
                          {getPrintedInvoiceItemName(item).toUpperCase()}
                        </span>
                        {showDescription && item.description && (
                          <span className="block text-[8px] text-gray-500">{item.description.toUpperCase()}</span>
                        )}
                      </td>
                      {!isNonGst && <td className="border-r-2 border-gray-800 px-1 py-1">{item.hsnCode || '-'}</td>}
                      <td className="border-r-2 border-gray-800 px-1 py-1">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="border-r-2 border-gray-800 px-1 py-1 text-right">
                        {Number(item.rate || 0).toFixed(3)}
                      </td>
                      {!isNonGst && (
                        <td className="border-r-2 border-gray-800 px-1 py-1 text-right">{taxable.toFixed(2)}</td>
                      )}
                      {!isNonGst && (
                        <td className="border-r-2 border-gray-800 p-0">
                          <div className="flex h-full min-h-[24px]">
                            <span className="w-1/2 border-r-2 border-gray-800 pt-[2px]">{item.gstRate}%</span>
                            <span className="w-1/2 pt-[2px] text-right pr-1">{taxAmt.toFixed(2)}</span>
                          </div>
                        </td>
                      )}
                      <td className="px-1 py-1 text-right">
                        {isNonGst ? (Number(item.quantity || 0) * Number(item.rate || 0)).toFixed(2) : totalAmt.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}

                {/* Sub-Total Row */}
                <tr className="border-t-2 border-b-2 border-gray-800 bg-action-50 h-6 font-bold text-blue-900">
                  <td className="border-r-2 border-gray-800" />
                  <td className="border-r-2 border-gray-800 text-right pr-2">Sub-Total:</td>
                  {!isNonGst && <td className="border-r-2 border-gray-800" />}
                  <td className="border-r-2 border-gray-800">
                    {lineItems.reduce((s: number, i: any) => s + Number(i.quantity || 0), 0)}
                  </td>
                  <td className="border-r-2 border-gray-800" />
                  {!isNonGst && (
                    <td className="border-r-2 border-gray-800 text-right pr-1">{totalTaxable.toFixed(2)}</td>
                  )}
                  {!isNonGst && (
                    <td className="border-r-2 border-gray-800 p-0">
                      <div className="flex h-full">
                        <span className="w-1/2 border-r-2 border-gray-800" />
                        <span className="w-1/2 text-right pr-1 pt-[2px]">{totalGst.toFixed(2)}</span>
                      </div>
                    </td>
                  )}
                  <td className="text-right pr-1">
                    {isNonGst ? subtotal.toFixed(2) : (totalTaxable + totalGst).toFixed(2)}
                  </td>
                </tr>

                {/* Filler Vertical Row */}
                <tr className="h-full">
                  <td className="border-r-2 border-gray-800" />
                  <td className="border-r-2 border-gray-800" />
                  {!isNonGst && <td className="border-r-2 border-gray-800" />}
                  <td className="border-r-2 border-gray-800" />
                  <td className="border-r-2 border-gray-800" />
                  {!isNonGst && <td className="border-r-2 border-gray-800" />}
                  {!isNonGst && (
                    <td className="border-r-2 border-gray-800 p-0">
                      <div className="flex h-full">
                        <span className="w-1/2 border-r-2 border-gray-800" />
                        <span className="w-1/2" />
                      </div>
                    </td>
                  )}
                  <td />
                </tr>
              </tbody>
            </table>
          </div>

          {/* Footer */}
          <div className="flex border-t-2 border-gray-800 text-[10px] font-bold min-h-[14rem] bg-white">
            {/* Left Side */}
            <div className="w-[65%] flex flex-col border-r-2 border-gray-800">
              <div className="border-b-2 border-gray-800 px-2 py-1 flex justify-between bg-action-50 text-blue-900">
                <span>Invoice Total in Words:</span>
                <span className="italic uppercase">Rupees {numberToWords(Math.round(grandTotal))} Only</span>
              </div>

              <div className="flex border-b-2 border-gray-800 flex-1 relative">
                <div className="w-[70%] p-2 border-r-2 border-gray-800 flex flex-col justify-center">
                  <p className="mb-1 text-blue-900 border-b border-gray-300 pb-1 uppercase">Our Bank Details</p>
                  <div className="grid grid-cols-[80px_1fr] gap-x-1 leading-tight text-[10px] text-gray-800">
                    <span>Bank Name</span>
                    <span>: {business.bankDetails?.bankName || 'N/A'}</span>
                    <span>A/C Number</span>
                    <span>: {business.bankDetails?.accountNumber || 'N/A'}</span>
                    <span>IFSC Code</span>
                    <span>: {business.bankDetails?.ifsc || 'N/A'}</span>
                    <span>Branch</span>
                    <span>: {business.bankDetails?.branch || 'N/A'}</span>
                    <span>UPI ID</span>
                    <span>: {business.bankDetails?.upiId || 'N/A'}</span>
                  </div>
                </div>
                <div className="w-[30%] p-1 flex flex-col justify-center items-center">
                  {business.bankDetails?.upiId && (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=80x80&data=${encodeURIComponent(
                          `upi://pay?pa=${business.bankDetails.upiId}&pn=${
                            business.ownerName || business.businessName
                          }&am=${grandTotal.toFixed(2)}&cu=INR`
                        )}`}
                        crossOrigin="anonymous"
                        alt="UPI QR"
                        className="w-[80px] h-[80px]"
                      />
                      <span className="text-[9px] mt-1 text-blue-900 font-bold">Pay using UPI</span>
                    </>
                  )}
                </div>
              </div>

              <div className="p-2 text-[8.5px] text-gray-700 relative">
                <p className="font-bold text-[10px] mb-1 text-blue-900 uppercase">
                  Terms &amp; Conditions / Declaration:
                </p>
                <div className="whitespace-pre-wrap leading-tight">{tAndC}</div>
              </div>
            </div>

            {/* Right Side */}
            <div className="w-[35%] flex flex-col font-bold text-gray-800">
              <div className="flex justify-between border-b-2 border-gray-800 px-2 py-1 bg-action-50 text-blue-900">
                <span>SUMMARY</span>
                <span>AMOUNT</span>
              </div>
              <div className="flex justify-between border-b border-gray-300 px-2 py-1">
                <span>{isNonGst ? 'Subtotal :' : 'Taxable Amount :'}</span>
                <span>{isNonGst ? subtotal.toFixed(2) : totalTaxable.toFixed(2)}</span>
              </div>
              {!isNonGst &&
                (isInterState ? (
                  <div className="flex justify-between border-b border-gray-300 px-2 py-1">
                    <span>IGST Amt :</span>
                    <span>{totalIgst.toFixed(2)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between border-b border-gray-300 px-2 py-1">
                      <span>CGST Amt :</span>
                      <span>{totalCgst.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between border-b border-gray-300 px-2 py-1">
                      <span>SGST Amt :</span>
                      <span>{totalSgst.toFixed(2)}</span>
                    </div>
                  </>
                ))}
              <div className="flex justify-between border-b border-gray-300 px-2 py-1">
                <span>Discount :</span>
                <span className="text-red-600">-{totalDiscount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-b border-gray-300 px-2 py-1">
                <span>Shipping / Freight :</span>
                <span>{shippingCharge.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-b-2 border-gray-800 px-2 py-1">
                <span>Round off :</span>
                <span>{roundOffVal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-b-2 border-gray-800 px-2 py-1.5 bg-action-100 text-[13px] text-blue-900">
                <span>Total Amount :</span>
                <span>{grandTotal.toFixed(2)}</span>
              </div>

              <div className="p-2 flex-1 flex flex-col justify-end items-center text-center">
                <p className="font-bold text-[10px] text-blue-900 uppercase">
                  For, {business.businessName || business.name}
                </p>
                <RubberStamp
                  business={business}
                  stampStyle={stampStyle}
                  stampColor={stampColor}
                  printColor={printColor}
                />
                <p className="text-[10px] text-gray-500">Authorised Signatory</p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Tagline */}
        <div className="text-center text-[10px] mt-1 text-gray-500 font-semibold print:text-gray-800">
          Thank You For Business With Us! | This is a computer generated invoice.
        </div>
      </div>
    );
  }
);

export default InvoiceA4Document;
