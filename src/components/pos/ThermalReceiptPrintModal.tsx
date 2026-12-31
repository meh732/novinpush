import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import {
  CashRegisterClosing,
  CompanySettings,
  Invoice,
  StorePrintSettings,
} from '../../types/accounting';
import { useAccounting } from '../../context/AccountingContext';
import { formatCurrency, toPersianDigits } from '../../utils/dateUtils';
import {
  Printer,
  X,
  Receipt,
  SlidersHorizontal,
  Save,
  CheckCircle2,
} from 'lucide-react';

interface ThermalReceiptPaperProps {
  invoice?: Invoice | null;
  closingReport?: CashRegisterClosing | null;
  settings: CompanySettings;
  draftPrint?: StorePrintSettings;
  elementId?: string;
}

export const ThermalReceiptPaper: React.FC<ThermalReceiptPaperProps> = ({
  invoice,
  closingReport,
  settings,
  draftPrint,
  elementId = 'thermal-80mm-receipt',
}) => {
  const barcodeSvgRef = useRef<SVGSVGElement | null>(null);
  const storePrint: StorePrintSettings = {
    ...(settings.storePrint || {}),
    ...(draftPrint || {}),
  };

  const paperWidthMm = storePrint.receiptPaperWidthMm === 58 ? 58 : 80;
  const fontSizeMode = storePrint.receiptFontSize || 'md';
  const headerAlign = storePrint.receiptHeaderAlign || 'center';
  const dividerStyle = storePrint.receiptDividerStyle || 'dashed';
  const showBorder = Boolean(storePrint.receiptShowBorder);
  const showCustomerName = storePrint.receiptShowCustomerName !== false;
  const showCashier = storePrint.showCashierOnReceipt !== false;
  const showItemCode = storePrint.receiptShowItemCode !== false;
  const showPaymentDetails = storePrint.receiptShowPaymentDetails !== false;
  const showBarcode = storePrint.showBarcodeOnReceipt !== false;

  useEffect(() => {
    if (!invoice || !showBarcode || !barcodeSvgRef.current) return;
    try {
      const codeValue = `INV${invoice.invoiceNumber}`;
      JsBarcode(barcodeSvgRef.current, codeValue, {
        format: 'CODE128',
        width: paperWidthMm === 58 ? 1.2 : 1.5,
        height: paperWidthMm === 58 ? 30 : 36,
        displayValue: true,
        fontSize: paperWidthMm === 58 ? 10 : 11,
        margin: 4,
        background: '#ffffff',
        lineColor: '#000000',
      });
    } catch {
      // ignore barcode render errors
    }
  }, [invoice, showBarcode, paperWidthMm]);

  const storeTitle =
    storePrint.receiptHeaderTitle?.trim() ||
    storePrint.storeTitle?.trim() ||
    settings.companyName ||
    'فروشگاه پوشاک';
  const storeSubtitle = storePrint.receiptSubtitle?.trim() || '';
  const storePhone =
    storePrint.receiptPhone?.trim() ||
    storePrint.storePhone?.trim() ||
    settings.phone ||
    settings.mobile ||
    '';
  const storeAddress =
    storePrint.receiptAddress?.trim() ||
    storePrint.storeAddress?.trim() ||
    settings.address ||
    '';
  const storeSocial = storePrint.receiptSocialId?.trim() || '';
  const footerNote =
    storePrint.receiptFooterMessage?.trim() ||
    settings.invoiceFooterNote ||
    'با تشکر از خرید شما · تعویض کالا تا ۴۸ ساعت با ارائه فیش و اتیکت سالم';

  const dividerClass =
    dividerStyle === 'solid'
      ? 'border-solid border-[#222222]'
      : dividerStyle === 'dotted'
      ? 'border-dotted border-[#888888]'
      : 'border-dashed border-[#A8A8A0]';

  const baseTextSize =
    fontSizeMode === 'sm'
      ? 'text-[10px]'
      : fontSizeMode === 'lg'
      ? 'text-[12px]'
      : 'text-[11px]';

  const titleTextSize =
    fontSizeMode === 'sm'
      ? 'text-[13px]'
      : fontSizeMode === 'lg'
      ? 'text-[16px]'
      : 'text-[14px]';

  const cashTotal = invoice
    ? invoice.settlement.cashPayments.reduce((s, c) => s + (Number(c.amount) || 0), 0)
    : 0;
  const posTotal = invoice
    ? invoice.settlement.bankPayments
        .filter((b) => (b.trackingCode || '').trim().toUpperCase() !== 'CARD2CARD')
        .reduce((s, b) => s + (Number(b.amount) || 0), 0)
    : 0;
  const cardToCardTotal = invoice
    ? invoice.settlement.bankPayments
        .filter((b) => (b.trackingCode || '').trim().toUpperCase() === 'CARD2CARD')
        .reduce((s, b) => s + (Number(b.amount) || 0), 0)
    : 0;
  const chequeTotal = invoice
    ? invoice.settlement.chequePayments.reduce((s, ch) => s + (Number(ch.amount) || 0), 0)
    : 0;
  const torobPayTotal = invoice ? Number(invoice.settlement.torobPayAmount) || 0 : 0;
  const creditTotal = invoice ? Number(invoice.settlement.creditAmount) || 0 : 0;

  const docTitle = invoice
    ? invoice.exchangeSummary
      ? 'رسید تعویض پوشاک'
      : invoice.type === 'sales_return'
      ? 'رسید مرجوعی کالا'
      : 'فیش فروش فروشگاه'
    : 'گزارش بستن صندوق روزانه (Z-Report)';

  return (
    <div
      id={elementId}
      dir="rtl"
      className={`${
        paperWidthMm === 58 ? 'w-[224px]' : 'w-[302px]'
      } bg-white ${
        showBorder ? 'border-2 border-[#111111]' : 'border border-dashed border-[#D4D4CC]'
      } rounded-lg p-3.5 text-[#111111] ${baseTextSize} leading-relaxed shadow-xs transition-all`}
    >
      {/* Header */}
      <div
        className={`${
          headerAlign === 'right' ? 'text-right' : 'text-center'
        } border-b ${dividerClass} pb-2.5 mb-2.5`}
      >
        <div className={`${titleTextSize} font-extrabold tracking-tight`}>{storeTitle}</div>
        {storeSubtitle && (
          <div className="text-[10px] font-medium text-[#333333] mt-0.5">{storeSubtitle}</div>
        )}
        {storeAddress && (
          <div className="text-[9.5px] text-[#444444] mt-0.5">{storeAddress}</div>
        )}
        {(storePhone || storeSocial) && (
          <div className="text-[9.5px] text-[#333333] tabular-nums mt-0.5 flex flex-wrap gap-x-2 justify-center">
            {storePhone && <span>تلفن: {toPersianDigits(storePhone)}</span>}
            {storeSocial && <span dir="ltr">{storeSocial}</span>}
          </div>
        )}
        <div
          className={`mt-1.5 pt-1 border-t ${dividerClass} font-bold text-[11.5px] text-center`}
        >
          {docTitle}
        </div>
      </div>

      {invoice && (
        <>
          {/* Meta info */}
          <div className={`space-y-1 border-b ${dividerClass} pb-2 mb-2 tabular-nums`}>
            <div className="flex justify-between">
              <span className="text-[#555555]">شماره فیش:</span>
              <span className="font-bold">#{toPersianDigits(invoice.invoiceNumber)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#555555]">تاریخ:</span>
              <span>{toPersianDigits(invoice.date)}</span>
            </div>
            {showCustomerName && (
              <div className="flex justify-between">
                <span className="text-[#555555]">مشتری:</span>
                <span className="font-medium truncate max-w-[165px]">{invoice.contactName}</span>
              </div>
            )}
            {showCashier && invoice.cashierName && (
              <div className="flex justify-between">
                <span className="text-[#555555]">فروشنده:</span>
                <span className="font-medium">{invoice.cashierName}</span>
              </div>
            )}
            {invoice.relatedInvoiceNumber && (
              <div className="flex justify-between">
                <span className="text-[#555555]">عطف به فیش:</span>
                <span className="font-semibold">
                  #{toPersianDigits(invoice.relatedInvoiceNumber)}
                </span>
              </div>
            )}
          </div>

          {/* Items Table */}
          <table className="w-full border-collapse mb-2 tabular-nums">
            <thead>
              <tr className="border-b border-[#111111] text-[10px]">
                <th className="text-right py-1 font-bold">شرح کالا</th>
                <th className="text-center py-1 font-bold w-8">تعداد</th>
                <th className="text-left py-1 font-bold">مبلغ ({settings.currency})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dotted divide-[#D4D4CC]">
              {invoice.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-1.5 pl-1 align-top">
                    <div className="font-semibold leading-snug">{item.productTitle}</div>
                    <div className="text-[9.5px] text-[#555555]">
                      {showItemCode && item.productCode ? `کد: ${item.productCode} · ` : ''}
                      فی: {formatCurrency(item.unitPrice, '')}
                      {item.discountAmount > 0
                        ? ` · تخفیف: ${formatCurrency(item.discountAmount, '')}`
                        : ''}
                    </div>
                  </td>
                  <td className="py-1.5 text-center align-top font-bold">
                    {toPersianDigits(item.quantity)}
                  </td>
                  <td className="py-1.5 text-left align-top font-bold whitespace-nowrap">
                    {formatCurrency(item.totalPrice, '')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals */}
          <div className={`border-t ${dividerClass} pt-2 space-y-1 tabular-nums`}>
            <div className="flex justify-between">
              <span>جمع کل اقلام:</span>
              <span>{formatCurrency(invoice.subTotal, settings.currency)}</span>
            </div>
            {(invoice.totalItemsDiscount > 0 || invoice.totalInvoiceDiscount > 0) && (
              <div className="flex justify-between font-semibold">
                <span>جمع تخفیف:</span>
                <span>
                  -
                  {formatCurrency(
                    invoice.totalItemsDiscount + invoice.totalInvoiceDiscount,
                    settings.currency
                  )}
                </span>
              </div>
            )}
            {invoice.totalTax > 0 && (
              <div className="flex justify-between">
                <span>مالیات بر ارزش افزوده:</span>
                <span>{formatCurrency(invoice.totalTax, settings.currency)}</span>
              </div>
            )}
            <div className="flex justify-between text-[13px] font-extrabold pt-1.5 mt-1 border-t border-[#111111]">
              <span>{invoice.type === 'sales_return' ? 'مبلغ مرجوعی:' : 'قابل پرداخت:'}</span>
              <span>{formatCurrency(invoice.grandTotal, settings.currency)}</span>
            </div>
          </div>

          {/* Exchange Summary if applicable */}
          {invoice.exchangeSummary && (
            <div
              className={`mt-2 pt-2 border-t ${dividerClass} space-y-1 tabular-nums bg-[#F7F7F5] p-2 rounded`}
            >
              <div className="font-bold text-center mb-1">خلاصه تسویه تعویض</div>
              <div className="flex justify-between">
                <span>ارزش کالای برگشتی:</span>
                <span>
                  {formatCurrency(invoice.exchangeSummary.returnedTotal, settings.currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>ارزش کالای جدید:</span>
                <span>{formatCurrency(invoice.exchangeSummary.newTotal, settings.currency)}</span>
              </div>
              <div className="flex justify-between font-extrabold border-t border-dotted border-[#B8B8AF] pt-1">
                <span>
                  {invoice.exchangeSummary.netDifference > 0
                    ? 'مابه‌التفاوت دریافتی:'
                    : invoice.exchangeSummary.netDifference < 0
                    ? 'مابه‌التفاوت مسترد شده:'
                    : 'مابه‌التفاوت:'}
                </span>
                <span>
                  {formatCurrency(
                    Math.abs(invoice.exchangeSummary.netDifference),
                    settings.currency
                  )}
                </span>
              </div>
            </div>
          )}

          {/* Payment breakdown */}
          {showPaymentDetails && (
            <div className={`mt-2 pt-2 border-t ${dividerClass} text-[10px] space-y-0.5 tabular-nums`}>
              {posTotal > 0 && (
                <div className="flex justify-between">
                  <span>کارتخوان (POS):</span>
                  <span className="font-semibold">
                    {formatCurrency(posTotal, settings.currency)}
                  </span>
                </div>
              )}
              {cardToCardTotal > 0 && (
                <div className="flex justify-between">
                  <span>کارت‌به‌کارت:</span>
                  <span className="font-semibold">
                    {formatCurrency(cardToCardTotal, settings.currency)}
                  </span>
                </div>
              )}
              {cashTotal > 0 && (
                <div className="flex justify-between">
                  <span>پرداخت نقدی:</span>
                  <span className="font-semibold">
                    {formatCurrency(cashTotal, settings.currency)}
                  </span>
                </div>
              )}
              {torobPayTotal > 0 && (
                <div className="flex justify-between font-bold">
                  <span>
                    ترب‌پی{invoice?.settlement.torobPayTrackingCode ? ` (${invoice.settlement.torobPayTrackingCode})` : ''}:
                  </span>
                  <span>{formatCurrency(torobPayTotal, settings.currency)}</span>
                </div>
              )}
              {chequeTotal > 0 && (
                <div className="flex justify-between">
                  <span>چک:</span>
                  <span className="font-semibold">
                    {formatCurrency(chequeTotal, settings.currency)}
                  </span>
                </div>
              )}
              {creditTotal > 0 && (
                <div className="flex justify-between font-bold">
                  <span>مانده در حساب (نسیه):</span>
                  <span>{formatCurrency(creditTotal, settings.currency)}</span>
                </div>
              )}
            </div>
          )}

          {/* Scannable Receipt Barcode */}
          {showBarcode && (
            <div className={`mt-3 pt-2 border-t ${dividerClass} flex flex-col items-center`}>
              <svg ref={barcodeSvgRef} className="max-w-full" />
            </div>
          )}

          {/* Footer Policy */}
          {footerNote && (
            <div
              className={`mt-2 pt-2 border-t ${dividerClass} text-center text-[10px] text-[#333333] leading-relaxed`}
            >
              {footerNote}
            </div>
          )}
        </>
      )}

      {closingReport && (
        <div className="space-y-2 tabular-nums">
          <div className={`space-y-1 border-b ${dividerClass} pb-2`}>
            <div className="flex justify-between">
              <span>شماره بستن صندوق:</span>
              <span className="font-bold">#{toPersianDigits(closingReport.closingNumber)}</span>
            </div>
            <div className="flex justify-between">
              <span>تاریخ و شیفت:</span>
              <span>
                {toPersianDigits(closingReport.date)} · {closingReport.shiftLabel}
              </span>
            </div>
            <div className="flex justify-between">
              <span>فروشنده / صندوقدار:</span>
              <span className="font-bold">{closingReport.cashierName}</span>
            </div>
            <div className="flex justify-between">
              <span>وضعیت تایید مدیر:</span>
              <span className="font-bold">
                {closingReport.status === 'approved'
                  ? 'تایید نهایی شده'
                  : closingReport.status === 'rejected'
                  ? 'نیاز به بررسی مجدد'
                  : 'در انتظار تایید مدیر'}
              </span>
            </div>
          </div>

          <div className={`space-y-1 border-b ${dividerClass} pb-2`}>
            <div className="font-bold text-[11px] mb-1">خلاصه فروش سیستمی</div>
            <div className="flex justify-between">
              <span>تعداد فیش فروش / مرجوعی:</span>
              <span>
                {toPersianDigits(closingReport.salesCount)} /{' '}
                {toPersianDigits(closingReport.returnCount)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>فروش ناخالص:</span>
              <span>{formatCurrency(closingReport.grossSales, settings.currency)}</span>
            </div>
            <div className="flex justify-between">
              <span>جمع تخفیف‌ها:</span>
              <span>{formatCurrency(closingReport.totalDiscounts, settings.currency)}</span>
            </div>
            <div className="flex justify-between">
              <span>جمع مرجوعی‌ها:</span>
              <span>{formatCurrency(closingReport.totalReturns, settings.currency)}</span>
            </div>
            <div className="flex justify-between font-extrabold text-[12px] pt-1 border-t border-dotted border-[#B8B8AF]">
              <span>خالص فروش شیفت:</span>
              <span>{formatCurrency(closingReport.netSales, settings.currency)}</span>
            </div>
          </div>

          <div className={`space-y-1 border-b ${dividerClass} pb-2`}>
            <div className="font-bold text-[11px] mb-1">تطبیق صندوق، کارتخوان و کارت‌به‌کارت</div>
            <div className="flex justify-between">
              <span>نقد سیستمی / شمارش‌شده:</span>
              <span>
                {formatCurrency(closingReport.expectedCash, '')} /{' '}
                {formatCurrency(closingReport.countedCash, '')}
              </span>
            </div>
            <div className="flex justify-between font-bold">
              <span>اختلاف نقدی:</span>
              <span>
                {closingReport.cashVariance === 0
                  ? 'تراز کامل (۰)'
                  : `${closingReport.cashVariance > 0 ? '+' : ''}${formatCurrency(
                      closingReport.cashVariance,
                      settings.currency
                    )}`}
              </span>
            </div>
            <div className="flex justify-between font-bold pt-1 border-t border-dotted border-[#D4D4CC]">
              <span>جمع کارتخوان (POS) سیستمی:</span>
              <span>{formatCurrency(closingReport.expectedPos, settings.currency)}</span>
            </div>
            <div className="flex justify-between">
              <span>جمع ته‌برگ کارتخوان اعلامی:</span>
              <span>{formatCurrency(closingReport.countedPos, settings.currency)}</span>
            </div>
            {closingReport.countedPos !== closingReport.expectedPos && (
              <div className="flex justify-between font-bold">
                <span>اختلاف کارتخوان:</span>
                <span>
                  {closingReport.countedPos - closingReport.expectedPos > 0 ? '+' : ''}
                  {formatCurrency(
                    closingReport.countedPos - closingReport.expectedPos,
                    settings.currency
                  )}
                </span>
              </div>
            )}
            <div className="flex justify-between font-bold pt-1 border-t border-dotted border-[#D4D4CC]">
              <span>جمع کارت‌به‌کارت سیستمی:</span>
              <span>{formatCurrency(closingReport.expectedBankTransfer, settings.currency)}</span>
            </div>
            <div className="flex justify-between">
              <span>کارت‌به‌کارت تاییدشده:</span>
              <span>{formatCurrency(closingReport.countedBankTransfer, settings.currency)}</span>
            </div>
            {closingReport.countedBankTransfer !== closingReport.expectedBankTransfer && (
              <div className="flex justify-between font-bold">
                <span>اختلاف کارت‌به‌کارت:</span>
                <span>
                  {closingReport.countedBankTransfer - closingReport.expectedBankTransfer > 0
                    ? '+'
                    : ''}
                  {formatCurrency(
                    closingReport.countedBankTransfer - closingReport.expectedBankTransfer,
                    settings.currency
                  )}
                </span>
              </div>
            )}
            {(closingReport.expectedTorobPay || 0) !== 0 && (
              <div className="flex justify-between font-bold pt-1 border-t border-dotted border-[#D4D4CC]">
                <span>فروش اعتباری ترب‌پی:</span>
                <span>{formatCurrency(closingReport.expectedTorobPay || 0, settings.currency)}</span>
              </div>
            )}
            <div className="flex justify-between pt-1 border-t border-dotted border-[#D4D4CC]">
              <span>فروش نسیه (مانده مشتری):</span>
              <span>{formatCurrency(closingReport.expectedCredit, settings.currency)}</span>
            </div>
          </div>

          {closingReport.reviewedBy && (
            <div className="text-[10px] space-y-0.5 pt-1">
              <div className="flex justify-between">
                <span>تاییدکننده (مدیر):</span>
                <span className="font-bold">{closingReport.reviewedBy}</span>
              </div>
              {closingReport.reviewedAt && (
                <div className="flex justify-between">
                  <span>زمان تایید:</span>
                  <span>{closingReport.reviewedAt}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface ThermalReceiptPrintModalProps {
  invoice?: Invoice | null;
  closingReport?: CashRegisterClosing | null;
  settings: CompanySettings;
  autoPrint?: boolean;
  onClose: () => void;
}

export const ThermalReceiptPrintModal: React.FC<ThermalReceiptPrintModalProps> = ({
  invoice,
  closingReport,
  settings,
  autoPrint = false,
  onClose,
}) => {
  const { updateSettings } = useAccounting();
  const [isQuickEditing, setIsQuickEditing] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const autoPrintedKeyRef = useRef<string | null>(null);
  const [draft, setDraft] = useState<StorePrintSettings>(() => ({
    receiptHeaderTitle:
      settings.storePrint?.receiptHeaderTitle ||
      settings.storePrint?.storeTitle ||
      settings.companyName ||
      '',
    receiptSubtitle: settings.storePrint?.receiptSubtitle || '',
    receiptPhone:
      settings.storePrint?.receiptPhone ||
      settings.storePrint?.storePhone ||
      settings.phone ||
      '',
    receiptAddress:
      settings.storePrint?.receiptAddress ||
      settings.storePrint?.storeAddress ||
      settings.address ||
      '',
    receiptSocialId: settings.storePrint?.receiptSocialId || '',
    receiptFooterMessage:
      settings.storePrint?.receiptFooterMessage ||
      settings.invoiceFooterNote ||
      'با تشکر از خرید شما · تعویض کالا تا ۴۸ ساعت با ارائه فیش و اتیکت سالم',
    receiptPaperWidthMm: settings.storePrint?.receiptPaperWidthMm || 80,
    receiptFontSize: settings.storePrint?.receiptFontSize || 'md',
    receiptHeaderAlign: settings.storePrint?.receiptHeaderAlign || 'center',
    receiptDividerStyle: settings.storePrint?.receiptDividerStyle || 'dashed',
    receiptShowBorder: Boolean(settings.storePrint?.receiptShowBorder),
    receiptShowItemCode: settings.storePrint?.receiptShowItemCode !== false,
    receiptShowCustomerName: settings.storePrint?.receiptShowCustomerName !== false,
    receiptShowPaymentDetails: settings.storePrint?.receiptShowPaymentDetails !== false,
    showCashierOnReceipt: settings.storePrint?.showCashierOnReceipt !== false,
    showBarcodeOnReceipt: settings.storePrint?.showBarcodeOnReceipt !== false,
    autoPrintReceiptOnPosSale: settings.storePrint?.autoPrintReceiptOnPosSale !== false,
  }));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!autoPrint) return;
    const key = invoice?.id || (closingReport ? `closing-${closingReport.id}` : null);
    if (!key || autoPrintedKeyRef.current === key) return;
    autoPrintedKeyRef.current = key;
    const timer = window.setTimeout(() => {
      try {
        window.print();
      } catch {
        // ignore print dialog blocks
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [autoPrint, invoice?.id, closingReport]);

  const handleSaveDesign = () => {
    updateSettings({
      storePrint: {
        ...(settings.storePrint || {}),
        ...draft,
        storeTitle: draft.receiptHeaderTitle,
        storePhone: draft.receiptPhone,
        storeAddress: draft.receiptAddress,
      },
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handlePrint = () => {
    window.print();
  };

  if (!invoice && !closingReport) return null;

  const paperMm = draft.receiptPaperWidthMm === 58 ? 58 : 80;
  const printInnerMm = paperMm === 58 ? 54 : 76;

  const docTitle = invoice
    ? invoice.exchangeSummary
      ? 'رسید تعویض پوشاک'
      : invoice.type === 'sales_return'
      ? 'رسید مرجوعی کالا'
      : 'فیش فروش فروشگاه'
    : 'گزارش بستن صندوق روزانه (Z-Report)';

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/55 backdrop-blur-[2px] flex items-center justify-center p-3 overflow-y-auto">
      <style>{`
        @media print {
          @page {
            size: ${paperMm}mm auto;
            margin: 2mm;
          }
          body * {
            visibility: hidden;
          }
          #thermal-80mm-receipt, #thermal-80mm-receipt * {
            visibility: visible;
          }
          #thermal-80mm-receipt {
            position: fixed !important;
            inset: 0 auto auto 0 !important;
            width: ${printInnerMm}mm !important;
            max-width: ${printInnerMm}mm !important;
            margin: 0 !important;
            padding: 2mm !important;
            box-shadow: none !important;
            background: #ffffff !important;
            color: #000000 !important;
          }
        }
      `}</style>

      <div
        className={`bg-[#F7F7F5] rounded-2xl border border-[#E5E5DF] shadow-2xl w-full ${
          isQuickEditing ? 'max-w-4xl' : 'max-w-md'
        } overflow-hidden flex flex-col max-h-[92dvh] transition-all`}
      >
        {/* Modal Header (no-print) */}
        <div className="no-print px-4 py-3 bg-white border-b border-[#E5E5DF] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Receipt className="w-4 h-4 text-[#0F5C52] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#171717] truncate">{docTitle}</h3>
              <p className="text-[11px] text-[#8A8A82]">
                قالب پرینتر حرارتی Xprinter {toPersianDigits(paperMm)} میلی‌متری
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsQuickEditing((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition whitespace-nowrap ${
                isQuickEditing
                  ? 'bg-[#ECF5F3] border-[#0F5C52] text-[#0F5C52]'
                  : 'bg-[#F7F7F5] border-[#D4D4CC] text-[#171717] hover:bg-[#EFEFEA]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{isQuickEditing ? 'بستن طراح' : 'ویرایش سریع فیش'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-[#5C5C57] hover:text-[#171717] hover:bg-[#F2F2EE] rounded-lg transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Receipt Preview (+ optional Quick Visual Designer Drawer) */}
        <div
          className={`flex-1 overflow-y-auto p-4 ${
            isQuickEditing ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start' : 'flex justify-center'
          }`}
        >
          {isQuickEditing && (
            <div className="no-print lg:col-span-7 bg-white border border-[#E5E5DF] rounded-xl p-3.5 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-[#EFEFEA] pb-2">
                <span className="font-bold text-[#171717]">ویرایش سریع ظاهر و متن فیش پرینتر</span>
                <button
                  type="button"
                  onClick={handleSaveDesign}
                  className="px-3 py-1 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-lg text-[11px] font-bold flex items-center gap-1 transition"
                >
                  {savedNotice ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>ذخیره شد</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>ذخیره دائم طرح</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="ledger-label mb-1">عنوان فروشگاه در بالای فیش</label>
                  <input
                    type="text"
                    value={draft.receiptHeaderTitle || ''}
                    onChange={(e) => setDraft({ ...draft, receiptHeaderTitle: e.target.value })}
                    className="ledger-input py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="ledger-label mb-1">زیرعنوان / شعار (اختیاری)</label>
                  <input
                    type="text"
                    value={draft.receiptSubtitle || ''}
                    onChange={(e) => setDraft({ ...draft, receiptSubtitle: e.target.value })}
                    placeholder="مثال: پوشاک زنانه و مردانه..."
                    className="ledger-input py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="ledger-label mb-1">شماره تماس</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={draft.receiptPhone || ''}
                    onChange={(e) => setDraft({ ...draft, receiptPhone: e.target.value })}
                    className="ledger-input py-1.5 text-xs text-left font-mono"
                  />
                </div>
                <div>
                  <label className="ledger-label mb-1">آیدی اینستاگرام / کانال</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={draft.receiptSocialId || ''}
                    onChange={(e) => setDraft({ ...draft, receiptSocialId: e.target.value })}
                    placeholder="@shop_instagram"
                    className="ledger-input py-1.5 text-xs text-left font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="ledger-label mb-1">آدرس فروشگاه</label>
                <input
                  type="text"
                  value={draft.receiptAddress || ''}
                  onChange={(e) => setDraft({ ...draft, receiptAddress: e.target.value })}
                  className="ledger-input py-1.5 text-xs"
                />
              </div>

              <div>
                <label className="ledger-label mb-1">متن پایین فیش (شرایط تعویض / تشکر)</label>
                <textarea
                  rows={2}
                  value={draft.receiptFooterMessage || ''}
                  onChange={(e) => setDraft({ ...draft, receiptFooterMessage: e.target.value })}
                  className="ledger-input py-1.5 text-xs"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="ledger-label mb-1">عرض کاغذ</label>
                  <select
                    value={draft.receiptPaperWidthMm || 80}
                    onChange={(e) =>
                      setDraft({ ...draft, receiptPaperWidthMm: Number(e.target.value) as 80 | 58 })
                    }
                    className="ledger-input py-1.5 text-xs"
                  >
                    <option value={80}>۸۰ میلی‌متر</option>
                    <option value={58}>۵۸ میلی‌متر</option>
                  </select>
                </div>
                <div>
                  <label className="ledger-label mb-1">اندازه قلم</label>
                  <select
                    value={draft.receiptFontSize || 'md'}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        receiptFontSize: e.target.value as 'sm' | 'md' | 'lg',
                      })
                    }
                    className="ledger-input py-1.5 text-xs"
                  >
                    <option value="sm">فشرده</option>
                    <option value="md">متوسط</option>
                    <option value="lg">درشت</option>
                  </select>
                </div>
                <div>
                  <label className="ledger-label mb-1">خط جداکننده</label>
                  <select
                    value={draft.receiptDividerStyle || 'dashed'}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        receiptDividerStyle: e.target.value as 'dashed' | 'dotted' | 'solid',
                      })
                    }
                    className="ledger-input py-1.5 text-xs"
                  >
                    <option value="dashed">خط‌چین</option>
                    <option value="dotted">نقطه‌چین</option>
                    <option value="solid">خط ممتد</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                {[
                  { key: 'showCashierOnReceipt', label: 'نام فروشنده' },
                  { key: 'receiptShowCustomerName', label: 'نام مشتری' },
                  { key: 'receiptShowItemCode', label: 'کد زیر بارکد کالا' },
                  { key: 'receiptShowPaymentDetails', label: 'جزئیات پرداخت' },
                  { key: 'showBarcodeOnReceipt', label: 'بارکد شماره فیش' },
                  { key: 'receiptShowBorder', label: 'کادر دور فیش' },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center gap-1.5 text-[11px] text-[#171717] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(draft[opt.key as keyof StorePrintSettings])}
                      onChange={(e) => setDraft({ ...draft, [opt.key]: e.target.checked })}
                      className="accent-[#0F5C52]"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className={isQuickEditing ? 'lg:col-span-5 flex justify-center' : 'flex justify-center'}>
            <ThermalReceiptPaper
              invoice={invoice}
              closingReport={closingReport}
              settings={settings}
              draftPrint={draft}
              elementId="thermal-80mm-receipt"
            />
          </div>
        </div>

        {/* Footer Actions (no-print) */}
        <div className="no-print px-4 py-3 bg-white border-t border-[#E5E5DF] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[#D4D4CC] text-xs font-semibold text-[#5C5C57] hover:bg-[#F2F2EE] transition"
          >
            بستن
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 py-2 px-4 rounded-lg bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs font-semibold flex items-center justify-center gap-2 transition"
          >
            <Printer className="w-4 h-4" />
            <span>چاپ فیش حرارتی {toPersianDigits(paperMm)}mm</span>
          </button>
        </div>
      </div>
    </div>
  );
};
