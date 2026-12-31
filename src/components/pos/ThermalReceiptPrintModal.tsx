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
  MessageSquarePlus,
} from 'lucide-react';

interface ThermalReceiptPaperProps {
  invoice?: Invoice | null;
  closingReport?: CashRegisterClosing | null;
  settings: CompanySettings;
  draftPrint?: StorePrintSettings;
  extraNote?: string;
  elementId?: string;
}

export const ThermalReceiptPaper: React.FC<ThermalReceiptPaperProps> = ({
  invoice,
  closingReport,
  settings,
  draftPrint,
  extraNote,
  elementId = 'thermal-80mm-receipt',
}) => {
  const barcodeSvgRef = useRef<SVGSVGElement | null>(null);
  const storePrint: StorePrintSettings = {
    ...(settings.storePrint || {}),
    ...(draftPrint || {}),
  };

  const paperWidthMm = storePrint.receiptPaperWidthMm === 58 ? 58 : 80;
  const fontSizeMode = storePrint.receiptFontSize || 'sm';
  const headerAlign = storePrint.receiptHeaderAlign || 'center';
  const dividerStyle = storePrint.receiptDividerStyle || 'dashed';
  const showBorder = Boolean(storePrint.receiptShowBorder);
  const showCustomerName = storePrint.receiptShowCustomerName !== false;
  const showCashier = storePrint.showCashierOnReceipt !== false;
  const showItemCode = storePrint.receiptShowItemCode !== false;
  const showPaymentDetails = storePrint.receiptShowPaymentDetails !== false;
  // Default OFF per user request (thermal receipts stay compact without bottom barcode)
  const showBarcode = storePrint.showBarcodeOnReceipt === true;

  useEffect(() => {
    if (!invoice || !showBarcode || !barcodeSvgRef.current) return;
    try {
      const codeValue = `INV${invoice.invoiceNumber}`;
      JsBarcode(barcodeSvgRef.current, codeValue, {
        format: 'CODE128',
        width: paperWidthMm === 58 ? 1.1 : 1.35,
        height: paperWidthMm === 58 ? 24 : 28,
        displayValue: true,
        fontSize: paperWidthMm === 58 ? 9 : 10,
        margin: 2,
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
    '';
  const customExtraNote = (extraNote || '').trim();

  // Pure solid black dividers so thermal heads never produce faint speckles
  const dividerClass =
    dividerStyle === 'solid'
      ? 'border-solid border-black'
      : dividerStyle === 'dotted'
      ? 'border-dotted border-black'
      : 'border-dashed border-black';

  const baseTextSize =
    fontSizeMode === 'lg'
      ? 'text-[11.5px]'
      : fontSizeMode === 'md'
      ? 'text-[10.5px]'
      : 'text-[9.5px]';

  const titleTextSize =
    fontSizeMode === 'lg'
      ? 'text-[15px]'
      : fontSizeMode === 'md'
      ? 'text-[13.5px]'
      : 'text-[12.5px]';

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
      : 'فیش فروش'
    : 'گزارش بستن صندوق روزانه';

  return (
    <div
      id={elementId}
      dir="rtl"
      className={`${
        paperWidthMm === 58 ? 'w-[200px]' : 'w-[272px]'
      } bg-white ${
        showBorder ? 'border-2 border-black' : 'border border-dashed border-black/40'
      } rounded-md px-2.5 py-2 text-black font-semibold ${baseTextSize} leading-tight shadow-xs transition-all`}
    >
      {/* Compact High-Contrast Header */}
      <div
        className={`${
          headerAlign === 'right' ? 'text-right' : 'text-center'
        } border-b ${dividerClass} pb-1 mb-1`}
      >
        <div className={`${titleTextSize} font-extrabold text-black`}>{storeTitle}</div>
        {storeSubtitle && (
          <div className="text-[9.5px] font-bold text-black mt-0.5">{storeSubtitle}</div>
        )}
        {storeAddress && (
          <div className="text-[9px] font-semibold text-black mt-0.5">{storeAddress}</div>
        )}
        {(storePhone || storeSocial) && (
          <div className="text-[9px] font-bold text-black tabular-nums mt-0.5 flex flex-wrap gap-x-2 justify-center">
            {storePhone && <span>تلفن: {toPersianDigits(storePhone)}</span>}
            {storeSocial && <span dir="ltr">{storeSocial}</span>}
          </div>
        )}
        <div className="mt-1 pt-0.5 border-t border-black font-extrabold text-[10.5px] text-center text-black">
          {docTitle}
        </div>
      </div>

      {invoice && (
        <>
          {/* Compact Meta Grid (2 columns -> saves vertical height) */}
          <div className={`grid grid-cols-2 gap-x-2 gap-y-0.5 border-b ${dividerClass} pb-1 mb-1 text-[9.5px] tabular-nums text-black`}>
            <div className="flex justify-between gap-1">
              <span className="font-bold">شماره:</span>
              <span className="font-extrabold">#{toPersianDigits(invoice.invoiceNumber)}</span>
            </div>
            <div className="flex justify-between gap-1">
              <span className="font-bold">تاریخ:</span>
              <span className="font-bold">{toPersianDigits(invoice.date)}</span>
            </div>
            {showCustomerName && (
              <div className="col-span-2 flex justify-between gap-1">
                <span className="font-bold shrink-0">مشتری:</span>
                <span className="font-bold truncate">{invoice.contactName}</span>
              </div>
            )}
            {showCashier && invoice.cashierName && (
              <div className="col-span-2 flex justify-between gap-1">
                <span className="font-bold shrink-0">فروشنده:</span>
                <span className="font-bold truncate">{invoice.cashierName}</span>
              </div>
            )}
            {invoice.relatedInvoiceNumber && (
              <div className="col-span-2 flex justify-between gap-1">
                <span className="font-bold">عطف به فیش:</span>
                <span className="font-extrabold">
                  #{toPersianDigits(invoice.relatedInvoiceNumber)}
                </span>
              </div>
            )}
          </div>

          {/* Compact High-Contrast Items Table */}
          <table className="w-full border-collapse mb-1 tabular-nums text-black">
            <thead>
              <tr className="border-b border-black text-[9.5px]">
                <th className="text-right py-0.5 font-extrabold">کالا</th>
                <th className="text-center py-0.5 font-extrabold w-7">تعد</th>
                <th className="text-left py-0.5 font-extrabold">مبلغ ({settings.currency})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dotted divide-black">
              {invoice.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-1 pl-1 align-top">
                    <div className="font-extrabold leading-tight text-black">
                      {item.productTitle}
                    </div>
                    <div className="text-[8.5px] font-bold text-black mt-0.5">
                      {showItemCode && item.productCode ? `${item.productCode} · ` : ''}
                      فی: {formatCurrency(item.unitPrice, '')}
                      {item.discountAmount > 0
                        ? ` · تخفیف: ${formatCurrency(item.discountAmount, '')}`
                        : ''}
                    </div>
                  </td>
                  <td className="py-1 text-center align-top font-extrabold text-black">
                    {toPersianDigits(item.quantity)}
                  </td>
                  <td className="py-1 text-left align-top font-extrabold whitespace-nowrap text-black">
                    {formatCurrency(item.totalPrice, '')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Compact Totals */}
          <div className={`border-t ${dividerClass} pt-1 space-y-0.5 tabular-nums text-black`}>
            <div className="flex justify-between font-bold text-[9.5px]">
              <span>جمع اقلام:</span>
              <span>{formatCurrency(invoice.subTotal, settings.currency)}</span>
            </div>
            {(invoice.totalItemsDiscount > 0 || invoice.totalInvoiceDiscount > 0) && (
              <div className="flex justify-between font-extrabold text-[9.5px]">
                <span>تخفیف:</span>
                <span>
                  -{formatCurrency(
                    invoice.totalItemsDiscount + invoice.totalInvoiceDiscount,
                    settings.currency
                  )}
                </span>
              </div>
            )}
            {invoice.totalTax > 0 && (
              <div className="flex justify-between font-bold text-[9.5px]">
                <span>مالیات:</span>
                <span>{formatCurrency(invoice.totalTax, settings.currency)}</span>
              </div>
            )}
            <div className="flex justify-between text-[12px] font-extrabold pt-1 mt-0.5 border-t border-black text-black">
              <span>{invoice.type === 'sales_return' ? 'مبلغ مرجوعی:' : 'قابل پرداخت:'}</span>
              <span>{formatCurrency(invoice.grandTotal, settings.currency)}</span>
            </div>
          </div>

          {/* Exchange Summary if applicable */}
          {invoice.exchangeSummary && (
            <div className={`mt-1 pt-1 border-t ${dividerClass} space-y-0.5 tabular-nums text-black text-[9.5px]`}>
              <div className="font-extrabold text-center">خلاصه تسویه تعویض</div>
              <div className="flex justify-between font-bold">
                <span>کالای برگشتی:</span>
                <span>
                  {formatCurrency(invoice.exchangeSummary.returnedTotal, settings.currency)}
                </span>
              </div>
              <div className="flex justify-between font-bold">
                <span>کالای جدید:</span>
                <span>{formatCurrency(invoice.exchangeSummary.newTotal, settings.currency)}</span>
              </div>
              <div className="flex justify-between font-extrabold border-t border-dotted border-black pt-0.5">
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
          {showPaymentDetails &&
            (posTotal > 0 ||
              cardToCardTotal > 0 ||
              cashTotal > 0 ||
              torobPayTotal > 0 ||
              chequeTotal > 0 ||
              creditTotal > 0) && (
              <div className={`mt-1 pt-1 border-t ${dividerClass} text-[9.5px] space-y-0.5 tabular-nums text-black`}>
                {posTotal > 0 && (
                  <div className="flex justify-between font-bold">
                    <span>کارتخوان (POS):</span>
                    <span className="font-extrabold">
                      {formatCurrency(posTotal, settings.currency)}
                    </span>
                  </div>
                )}
                {cardToCardTotal > 0 && (
                  <div className="flex justify-between font-bold">
                    <span>کارت‌به‌کارت:</span>
                    <span className="font-extrabold">
                      {formatCurrency(cardToCardTotal, settings.currency)}
                    </span>
                  </div>
                )}
                {cashTotal > 0 && (
                  <div className="flex justify-between font-bold">
                    <span>نقدی:</span>
                    <span className="font-extrabold">
                      {formatCurrency(cashTotal, settings.currency)}
                    </span>
                  </div>
                )}
                {torobPayTotal > 0 && (
                  <div className="flex justify-between font-extrabold">
                    <span>
                      ترب‌پی{invoice?.settlement.torobPayTrackingCode ? ` (${invoice.settlement.torobPayTrackingCode})` : ''}:
                    </span>
                    <span>{formatCurrency(torobPayTotal, settings.currency)}</span>
                  </div>
                )}
                {chequeTotal > 0 && (
                  <div className="flex justify-between font-bold">
                    <span>چک:</span>
                    <span className="font-extrabold">
                      {formatCurrency(chequeTotal, settings.currency)}
                    </span>
                  </div>
                )}
                {creditTotal > 0 && (
                  <div className="flex justify-between font-extrabold">
                    <span>مانده پرداخت‌نشده (نسیه):</span>
                    <span>{formatCurrency(creditTotal, settings.currency)}</span>
                  </div>
                )}
              </div>
            )}

          {/* Custom bold note right below totals/payments */}
          {customExtraNote && (
            <div className={`mt-1 pt-1 border-t ${dividerClass} text-right text-[9.5px] font-extrabold text-black whitespace-pre-wrap leading-snug`}>
              {customExtraNote}
            </div>
          )}

          {/* Optional Scannable Receipt Barcode (OFF by default) */}
          {showBarcode && (
            <div className={`mt-1.5 pt-1 border-t ${dividerClass} flex flex-col items-center`}>
              <svg ref={barcodeSvgRef} className="max-w-full" />
            </div>
          )}

          {/* Bold Footer Policy */}
          {footerNote && (
            <div className={`mt-1 pt-1 border-t ${dividerClass} text-center text-[9px] font-extrabold text-black leading-snug whitespace-pre-wrap`}>
              {footerNote}
            </div>
          )}
        </>
      )}

      {closingReport && (
        <div className="space-y-1 tabular-nums text-black text-[9.5px]">
          <div className={`space-y-0.5 border-b ${dividerClass} pb-1`}>
            <div className="flex justify-between font-bold">
              <span>شماره بستن صندوق:</span>
              <span className="font-extrabold">#{toPersianDigits(closingReport.closingNumber)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>تاریخ و شیفت:</span>
              <span>
                {toPersianDigits(closingReport.date)} · {closingReport.shiftLabel}
              </span>
            </div>
            <div className="flex justify-between font-bold">
              <span>فروشنده:</span>
              <span className="font-extrabold">{closingReport.cashierName}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>وضعیت تایید:</span>
              <span className="font-extrabold">
                {closingReport.status === 'approved'
                  ? 'تایید نهایی شده'
                  : closingReport.status === 'rejected'
                  ? 'نیاز به بررسی مجدد'
                  : 'در انتظار تایید مدیر'}
              </span>
            </div>
          </div>

          <div className={`space-y-0.5 border-b ${dividerClass} pb-1`}>
            <div className="font-extrabold">خلاصه فروش سیستمی</div>
            <div className="flex justify-between font-bold">
              <span>فیش فروش / مرجوعی:</span>
              <span>
                {toPersianDigits(closingReport.salesCount)} /{' '}
                {toPersianDigits(closingReport.returnCount)}
              </span>
            </div>
            <div className="flex justify-between font-bold">
              <span>فروش ناخالص:</span>
              <span>{formatCurrency(closingReport.grossSales, settings.currency)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>تخفیف‌ها:</span>
              <span>{formatCurrency(closingReport.totalDiscounts, settings.currency)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>مرجوعی‌ها:</span>
              <span>{formatCurrency(closingReport.totalReturns, settings.currency)}</span>
            </div>
            <div className="flex justify-between font-extrabold text-[11px] pt-0.5 border-t border-dotted border-black">
              <span>خالص فروش شیفت:</span>
              <span>{formatCurrency(closingReport.netSales, settings.currency)}</span>
            </div>
          </div>

          <div className={`space-y-0.5 border-b ${dividerClass} pb-1`}>
            <div className="font-extrabold">تطبیق صندوق و کارتخوان</div>
            <div className="flex justify-between font-bold">
              <span>نقد سیستم / شمارش:</span>
              <span>
                {formatCurrency(closingReport.expectedCash, '')} /{' '}
                {formatCurrency(closingReport.countedCash, '')}
              </span>
            </div>
            <div className="flex justify-between font-extrabold">
              <span>اختلاف نقدی:</span>
              <span>
                {closingReport.cashVariance === 0
                  ? 'تراز (۰)'
                  : `${closingReport.cashVariance > 0 ? '+' : ''}${formatCurrency(
                      closingReport.cashVariance,
                      settings.currency
                    )}`}
              </span>
            </div>
            <div className="flex justify-between font-bold pt-0.5 border-t border-dotted border-black">
              <span>کارتخوان (POS):</span>
              <span>{formatCurrency(closingReport.expectedPos, settings.currency)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>ته‌برگ کارتخوان:</span>
              <span>{formatCurrency(closingReport.countedPos, settings.currency)}</span>
            </div>
            <div className="flex justify-between font-bold pt-0.5 border-t border-dotted border-black">
              <span>کارت‌به‌کارت سیستم:</span>
              <span>{formatCurrency(closingReport.expectedBankTransfer, settings.currency)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>کارت‌به‌کارت تایید:</span>
              <span>{formatCurrency(closingReport.countedBankTransfer, settings.currency)}</span>
            </div>
            {(closingReport.expectedTorobPay || 0) !== 0 && (
              <div className="flex justify-between font-extrabold pt-0.5 border-t border-dotted border-black">
                <span>ترب‌پی:</span>
                <span>{formatCurrency(closingReport.expectedTorobPay || 0, settings.currency)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold pt-0.5 border-t border-dotted border-black">
              <span>نسیه (مانده مشتری):</span>
              <span>{formatCurrency(closingReport.expectedCredit, settings.currency)}</span>
            </div>
          </div>

          {customExtraNote && (
            <div className={`pt-1 text-right text-[9.5px] font-extrabold text-black whitespace-pre-wrap leading-snug`}>
              {customExtraNote}
            </div>
          )}

          {closingReport.reviewedBy && (
            <div className="text-[9px] font-bold space-y-0.5 pt-0.5">
              <div className="flex justify-between">
                <span>تاییدکننده:</span>
                <span className="font-extrabold">{closingReport.reviewedBy}</span>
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
  const [customNote, setCustomNote] = useState<string>('');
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
      'تعویض کالا تا ۷ روز با همراه داشتن فیش و اتیکت امکان‌پذیر است.',
    receiptPaperWidthMm: settings.storePrint?.receiptPaperWidthMm || 80,
    receiptFontSize: settings.storePrint?.receiptFontSize || 'sm',
    receiptHeaderAlign: settings.storePrint?.receiptHeaderAlign || 'center',
    receiptDividerStyle: settings.storePrint?.receiptDividerStyle || 'dashed',
    receiptShowBorder: Boolean(settings.storePrint?.receiptShowBorder),
    receiptShowItemCode: settings.storePrint?.receiptShowItemCode !== false,
    receiptShowCustomerName: settings.storePrint?.receiptShowCustomerName !== false,
    receiptShowPaymentDetails: settings.storePrint?.receiptShowPaymentDetails !== false,
    showCashierOnReceipt: settings.storePrint?.showCashierOnReceipt !== false,
    // OFF by default per user request
    showBarcodeOnReceipt: settings.storePrint?.showBarcodeOnReceipt === true,
    autoPrintReceiptOnPosSale: settings.storePrint?.autoPrintReceiptOnPosSale !== false,
  }));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const paperMm = draft.receiptPaperWidthMm === 58 ? 58 : 80;
  // Standard Xprinter safe printable head width so right/left edges NEVER clip
  const printInnerMm = paperMm === 58 ? 48 : 72;

  const printReceiptViaIframe = () => {
    const sourceEl = document.getElementById('thermal-80mm-receipt');
    if (!sourceEl) {
      window.print();
      return;
    }

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map((el) => el.outerHTML)
      .join('\n');

    const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title></title>
  <base href="${origin}/" />
  ${styles}
  <style>
    @page {
      size: ${paperMm}mm auto;
      margin: 0;
    }
    * {
      box-sizing: border-box !important;
      color: #000000 !important;
      border-color: #000000 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      width: ${paperMm}mm !important;
      background: #ffffff !important;
      color: #000000 !important;
      font-family: 'Vazirmatn', 'Tahoma', sans-serif !important;
    }
    #thermal-print-root {
      width: ${printInnerMm}mm !important;
      max-width: ${printInnerMm}mm !important;
      margin: 0 auto !important;
      padding: 1.5mm 1mm 2mm 1mm !important;
      border: ${draft.receiptShowBorder ? '1.5px solid #000' : 'none'} !important;
      border-radius: 0 !important;
      box-shadow: none !important;
    }
  </style>
</head>
<body>
  <div id="thermal-print-root">${sourceEl.innerHTML}</div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.left = '-10000px';
    iframe.style.top = '0';
    iframe.style.width = `${paperMm}mm`;
    iframe.style.height = '200mm';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      window.print();
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    let printed = false;
    const triggerPrint = () => {
      if (printed) return;
      printed = true;
      const prevTitle = document.title;
      try {
        document.title = '\u200B';
        doc.title = '\u200B';
        win.focus();
        win.print();
      } finally {
        setTimeout(() => {
          document.title = prevTitle;
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 2500);
      }
    };

    const fontsReady = (doc as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
    if (fontsReady) {
      Promise.race([fontsReady, new Promise((resolve) => setTimeout(resolve, 600))])
        .then(() => setTimeout(triggerPrint, 80))
        .catch(() => setTimeout(triggerPrint, 120));
    } else {
      setTimeout(triggerPrint, 250);
    }
  };

  useEffect(() => {
    if (!autoPrint) return;
    const key = invoice?.id || (closingReport ? `closing-${closingReport.id}` : null);
    if (!key || autoPrintedKeyRef.current === key) return;
    autoPrintedKeyRef.current = key;
    const timer = window.setTimeout(() => {
      try {
        printReceiptViaIframe();
      } catch {
        // ignore print dialog blocks
      }
    }, 280);
    return () => window.clearTimeout(timer);
  });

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

  const handleSaveFooterNotePermanently = () => {
    const trimmed = customNote.trim();
    if (!trimmed) return;
    const nextFooter = trimmed;
    setDraft((prev) => ({ ...prev, receiptFooterMessage: nextFooter }));
    setCustomNote('');
    updateSettings({
      storePrint: {
        ...(settings.storePrint || {}),
        ...draft,
        receiptFooterMessage: nextFooter,
        storeTitle: draft.receiptHeaderTitle,
        storePhone: draft.receiptPhone,
        storeAddress: draft.receiptAddress,
      },
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handlePrint = () => {
    printReceiptViaIframe();
  };

  if (!invoice && !closingReport) return null;

  const docTitle = invoice
    ? invoice.exchangeSummary
      ? 'رسید تعویض پوشاک'
      : invoice.type === 'sales_return'
      ? 'رسید مرجوعی کالا'
      : 'فیش فروش فروشگاه'
    : 'گزارش بستن صندوق روزانه (Z-Report)';

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/55 backdrop-blur-[2px] flex items-center justify-center p-3 overflow-y-auto">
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
                چاپ فشرده و پررنگ Xprinter {toPersianDigits(paperMm)}mm (عرض چاپ امن {toPersianDigits(printInnerMm)}mm)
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
          className={`flex-1 overflow-y-auto p-3.5 ${
            isQuickEditing ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start' : 'space-y-3'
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
                <label className="ledger-label mb-1">متن ثابت پایین فیش (شرایط تعویض / تشکر)</label>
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
                    value={draft.receiptFontSize || 'sm'}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        receiptFontSize: e.target.value as 'sm' | 'md' | 'lg',
                      })
                    }
                    className="ledger-input py-1.5 text-xs"
                  >
                    <option value="sm">فشرده (کوچک)</option>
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
                  { key: 'receiptShowItemCode', label: 'کد کالا' },
                  { key: 'receiptShowPaymentDetails', label: 'جزئیات پرداخت' },
                  { key: 'showBarcodeOnReceipt', label: 'بارکد زیر فیش' },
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

          <div className={isQuickEditing ? 'lg:col-span-5 space-y-2.5 flex flex-col items-center' : 'space-y-2.5 flex flex-col items-center'}>
            <ThermalReceiptPaper
              invoice={invoice}
              closingReport={closingReport}
              settings={settings}
              draftPrint={draft}
              extraNote={customNote}
              elementId="thermal-80mm-receipt"
            />

            {/* Direct inline custom note input right below the preview */}
            <div className="no-print w-full bg-white border border-[#E5E5DF] rounded-xl p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-[#171717] flex items-center gap-1">
                  <MessageSquarePlus className="w-3.5 h-3.5 text-[#0F5C52]" />
                  <span>توضیحات اختصاصی زیر فیش (پررنگ چاپ می‌شود)</span>
                </label>
                {customNote.trim() && (
                  <button
                    type="button"
                    onClick={handleSaveFooterNotePermanently}
                    className="text-[10.5px] font-bold text-[#0F5C52] hover:underline whitespace-nowrap"
                  >
                    ذخیره دائم برای همه فیش‌ها
                  </button>
                )}
              </div>
              <textarea
                rows={2}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="مثلاً: سایز عوض شد / ارسال با پیک / بیعانه دریافت شد..."
                className="ledger-input py-1.5 text-xs bg-[#FBFBF9]"
              />
              {savedNotice && !isQuickEditing && (
                <div className="text-[10.5px] font-semibold text-[#0F5C52] flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>این متن به‌عنوان متن دائمی پایین فیش ذخیره شد.</span>
                </div>
              )}
            </div>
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
