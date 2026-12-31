import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  Wand2,
  RotateCcw,
} from 'lucide-react';
import { downloadWindowsXp80AutoSetupBat } from '../../utils/xp80AutoSetup';
import {
  getDefaultReceiptLayout,
  resolveReceiptLayoutSettings,
} from '../../utils/receiptPrintDefaults';
import {
  GOOGLE_PERSIAN_FONTS_HREF,
  getActiveAppFontStack,
} from '../../utils/appFonts';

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

  const resolvedLayout = resolveReceiptLayoutSettings(storePrint);
  const paperWidthMm = resolvedLayout.paperWidthMm;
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

  const previewBasePx = Math.max(8, Number((resolvedLayout.baseFontPt * 1.15).toFixed(1)));
  const previewTitlePx = Math.max(10, Number((resolvedLayout.titleFontPt * 1.15).toFixed(1)));
  const previewWidthPx = Math.max(160, Math.min(280, Math.round(resolvedLayout.contentWidthMm * 3.55)));
  const previewTopPx = resolvedLayout.topSpaceMm > 0 ? Math.round(resolvedLayout.topSpaceMm * 2.2) : 0;
  const previewBottomPx = Math.round(resolvedLayout.bottomFeedMm * 2.2);
  const previewPadXPx = Math.max(2, Math.round(resolvedLayout.paddingXMm * 3));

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
      style={{
        width: `${previewWidthPx}px`,
        fontSize: `${previewBasePx}px`,
        lineHeight: resolvedLayout.lineHeight,
        paddingLeft: `${previewPadXPx}px`,
        paddingRight: `${previewPadXPx}px`,
        paddingTop: `${Math.max(6, previewTopPx)}px`,
        paddingBottom: `${Math.max(6, previewBottomPx)}px`,
      }}
      className={`bg-white ${
        showBorder ? 'border-2 border-black' : 'border border-dashed border-black/40'
      } rounded-md text-black font-semibold shadow-xs transition-all relative`}
    >
      {resolvedLayout.topSpaceMm !== 0 && (
        <div className="mb-1 text-center text-[9px] text-[#8A8A82] border-b border-dotted border-[#D4D4CC] pb-0.5 select-none">
          {resolvedLayout.topSpaceMm > 0
            ? `فضای خالی بالا (+${toPersianDigits(resolvedLayout.topSpaceMm)}mm)`
            : `کشیدن محتوا به بالا (${toPersianDigits(resolvedLayout.topSpaceMm)}mm)`}
        </div>
      )}
      {/* Compact High-Contrast Header */}
      <div
        className={`${
          headerAlign === 'right' ? 'text-right' : 'text-center'
        } border-b ${dividerClass} pb-0.5 mb-0.5`}
      >
        <div style={{ fontSize: `${previewTitlePx}px` }} className="font-extrabold text-black">
          {storeTitle}
        </div>
        {storeSubtitle && (
          <div className="text-[9px] font-bold text-black">{storeSubtitle}</div>
        )}
        {storeAddress && (
          <div className="text-[8.5px] font-semibold text-black">{storeAddress}</div>
        )}
        {(storePhone || storeSocial) && (
          <div className="text-[8.5px] font-bold text-black tabular-nums flex flex-wrap gap-x-1.5 justify-center">
            {storePhone && <span>تلفن: {toPersianDigits(storePhone)}</span>}
            {storeSocial && <span dir="ltr">{storeSocial}</span>}
          </div>
        )}
        <div className="mt-0.5 pt-0.5 border-t border-black font-extrabold text-[10px] text-center text-black">
          {docTitle}
        </div>
      </div>

      {invoice && (
        <>
          {/* Compact Meta Grid (2 columns -> saves vertical height) */}
          <div className={`grid grid-cols-2 gap-x-1.5 gap-y-0 border-b ${dividerClass} pb-0.5 mb-0.5 text-[9px] tabular-nums text-black`}>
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
          <table className="w-full border-collapse mb-0.5 tabular-nums text-black">
            <thead>
              <tr className="border-b border-black text-[9px]">
                <th className="text-right py-0.5 font-extrabold">کالا</th>
                <th className="text-center py-0.5 font-extrabold w-6">تعد</th>
                <th className="text-left py-0.5 font-extrabold">مبلغ ({settings.currency})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dotted divide-black">
              {invoice.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-0.5 pl-1 align-top">
                    <div className="font-extrabold leading-tight text-black">
                      {item.productTitle}
                    </div>
                    <div className="text-[8px] font-bold text-black">
                      {showItemCode && item.productCode ? `${item.productCode} · ` : ''}
                      فی: {formatCurrency(item.unitPrice, '')}
                      {item.discountAmount > 0
                        ? ` · تخفیف: ${formatCurrency(item.discountAmount, '')}`
                        : ''}
                    </div>
                  </td>
                  <td className="py-0.5 text-center align-top font-extrabold text-black">
                    {toPersianDigits(item.quantity)}
                  </td>
                  <td className="py-0.5 text-left align-top font-extrabold whitespace-nowrap text-black">
                    {formatCurrency(item.totalPrice, '')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Compact Totals */}
          <div className={`border-t ${dividerClass} pt-0.5 space-y-0 tabular-nums text-black`}>
            <div className="flex justify-between font-bold text-[9px]">
              <span>جمع اقلام:</span>
              <span>{formatCurrency(invoice.subTotal, settings.currency)}</span>
            </div>
            {(invoice.totalItemsDiscount > 0 || invoice.totalInvoiceDiscount > 0) && (
              <div className="flex justify-between font-extrabold text-[9px]">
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
              <div className="flex justify-between font-bold text-[9px]">
                <span>مالیات:</span>
                <span>{formatCurrency(invoice.totalTax, settings.currency)}</span>
              </div>
            )}
            <div className="flex justify-between text-[11px] font-extrabold pt-0.5 mt-0.5 border-t border-black text-black">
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
      {resolvedLayout.bottomFeedMm > 0 && (
        <div className="mt-1.5 pt-1 text-center text-[9px] text-[#8A8A82] border-t border-dotted border-[#D4D4CC] select-none">
          فضای خالی پایین / تغذیه کاغذ ({toPersianDigits(resolvedLayout.bottomFeedMm)}mm)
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
    receiptTopSpaceMm: resolveReceiptLayoutSettings(settings.storePrint).topSpaceMm,
    receiptBottomFeedMm: resolveReceiptLayoutSettings(settings.storePrint).bottomFeedMm,
    receiptContentWidthMm: resolveReceiptLayoutSettings(settings.storePrint).contentWidthMm,
    receiptPaddingXMm: resolveReceiptLayoutSettings(settings.storePrint).paddingXMm,
    receiptOffsetXMm: resolveReceiptLayoutSettings(settings.storePrint).offsetXMm,
    receiptBaseFontPt: resolveReceiptLayoutSettings(settings.storePrint).baseFontPt,
    receiptTitleFontPt: resolveReceiptLayoutSettings(settings.storePrint).titleFontPt,
    receiptLineHeight: resolveReceiptLayoutSettings(settings.storePrint).lineHeight,
  }));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const resolvedLayout = resolveReceiptLayoutSettings(draft);
  const paperMm = resolvedLayout.paperWidthMm;
  const headWidthMm = resolvedLayout.headWidthMm;
  const printInnerMm = resolvedLayout.contentWidthMm;
  const topSpaceMm = resolvedLayout.topSpaceMm;
  const bottomFeedMm = resolvedLayout.bottomFeedMm;
  const paddingXMm = resolvedLayout.paddingXMm;
  const offsetXMm = resolvedLayout.offsetXMm;
  const basePt = resolvedLayout.baseFontPt;
  const titlePt = resolvedLayout.titleFontPt;
  const lineHeightVal = resolvedLayout.lineHeight;

  const updateAndPersistReceiptField = (patch: Partial<StorePrintSettings>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    updateSettings({
      storePrint: {
        ...(settings.storePrint || {}),
        ...draft,
        ...patch,
      },
    });
  };

  const handleResetReceiptLayoutDefaults = () => {
    const def = getDefaultReceiptLayout(paperMm, draft.receiptFontSize || 'sm');
    updateAndPersistReceiptField({
      receiptTopSpaceMm: def.topSpaceMm,
      receiptBottomFeedMm: def.bottomFeedMm,
      receiptContentWidthMm: def.contentWidthMm,
      receiptPaddingXMm: def.paddingXMm,
      receiptOffsetXMm: def.offsetXMm,
      receiptBaseFontPt: def.baseFontPt,
      receiptTitleFontPt: def.titleFontPt,
      receiptLineHeight: def.lineHeight,
    });
  };

  const esc = (value: unknown): string =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const buildSelfContainedReceiptBodyHtml = (): string => {
    const storeTitle =
      draft.receiptHeaderTitle?.trim() ||
      settings.storePrint?.storeTitle?.trim() ||
      settings.companyName ||
      'فروشگاه پوشاک';
    const storeSubtitle = draft.receiptSubtitle?.trim() || '';
    const storePhone =
      draft.receiptPhone?.trim() ||
      settings.storePrint?.storePhone?.trim() ||
      settings.phone ||
      settings.mobile ||
      '';
    const storeAddress =
      draft.receiptAddress?.trim() ||
      settings.storePrint?.storeAddress?.trim() ||
      settings.address ||
      '';
    const storeSocial = draft.receiptSocialId?.trim() || '';
    const footerNote =
      draft.receiptFooterMessage?.trim() ||
      settings.invoiceFooterNote ||
      '';
    const customExtraNote = customNote.trim();

    const fontSizeMode = draft.receiptFontSize || 'sm';
    const headerAlign = draft.receiptHeaderAlign === 'right' ? 'right' : 'center';
    const dividerStyle =
      draft.receiptDividerStyle === 'solid'
        ? 'solid'
        : draft.receiptDividerStyle === 'dotted'
        ? 'dotted'
        : 'dashed';
    const showCustomerName = draft.receiptShowCustomerName !== false;
    const showCashier = draft.showCashierOnReceipt !== false;
    const showItemCode = draft.receiptShowItemCode !== false;
    const showPaymentDetails = draft.receiptShowPaymentDetails !== false;
    const showBarcode = draft.showBarcodeOnReceipt === true;

    const docTitleText = invoice
      ? invoice.exchangeSummary
        ? 'رسید تعویض پوشاک'
        : invoice.type === 'sales_return'
        ? 'رسید مرجوعی کالا'
        : 'فیش فروش'
      : 'گزارش بستن صندوق روزانه';

    let body = '';

    // Compact pure-black header
    body += `<div class="rc-head" style="text-align:${headerAlign};border-bottom:1px ${dividerStyle} #000;">`;
    body += `<div class="rc-title" style="font-size:${titlePt}pt;">${esc(storeTitle)}</div>`;
    if (storeSubtitle) {
      body += `<div class="rc-sub">${esc(storeSubtitle)}</div>`;
    }
    if (storeAddress) {
      body += `<div class="rc-addr">${esc(storeAddress)}</div>`;
    }
    if (storePhone || storeSocial) {
      body += `<div class="rc-contact">`;
      if (storePhone) body += `<span>تلفن: ${esc(toPersianDigits(storePhone))}</span>`;
      if (storeSocial) body += `<span dir="ltr">${esc(storeSocial)}</span>`;
      body += `</div>`;
    }
    body += `<div class="rc-doctitle">${esc(docTitleText)}</div>`;
    body += `</div>`;

    if (invoice) {
      const cashTotal = invoice.settlement.cashPayments.reduce(
        (s, c) => s + (Number(c.amount) || 0),
        0
      );
      const posTotal = invoice.settlement.bankPayments
        .filter((b) => (b.trackingCode || '').trim().toUpperCase() !== 'CARD2CARD')
        .reduce((s, b) => s + (Number(b.amount) || 0), 0);
      const cardToCardTotal = invoice.settlement.bankPayments
        .filter((b) => (b.trackingCode || '').trim().toUpperCase() === 'CARD2CARD')
        .reduce((s, b) => s + (Number(b.amount) || 0), 0);
      const chequeTotal = invoice.settlement.chequePayments.reduce(
        (s, ch) => s + (Number(ch.amount) || 0),
        0
      );
      const torobPayTotal = Number(invoice.settlement.torobPayAmount) || 0;
      const creditTotal = Number(invoice.settlement.creditAmount) || 0;

      // Meta grid
      body += `<div class="rc-meta" style="border-bottom:1px ${dividerStyle} #000;">`;
      body += `<div class="rc-row"><span>شماره: <b>#${esc(toPersianDigits(invoice.invoiceNumber))}</b></span><span>تاریخ: <b>${esc(toPersianDigits(invoice.date))}</b></span></div>`;
      if (showCustomerName) {
        body += `<div class="rc-row"><span>مشتری:</span><b>${esc(invoice.contactName)}</b></div>`;
      }
      if (showCashier && invoice.cashierName) {
        body += `<div class="rc-row"><span>فروشنده:</span><b>${esc(invoice.cashierName)}</b></div>`;
      }
      if (invoice.relatedInvoiceNumber) {
        body += `<div class="rc-row"><span>عطف به فیش:</span><b>#${esc(toPersianDigits(invoice.relatedInvoiceNumber))}</b></div>`;
      }
      body += `</div>`;

      // Items table (fixed layout prevents long numbers/text from overflowing left edge)
      body += `<table class="rc-items"><thead><tr>`;
      body += `<th class="col-name">کالا</th><th class="col-qty">تعد</th><th class="col-amt">مبلغ</th>`;
      body += `</tr></thead><tbody>`;
      for (const item of invoice.items) {
        const subParts: string[] = [];
        if (showItemCode && item.productCode) subParts.push(item.productCode);
        subParts.push(`فی: ${formatCurrency(item.unitPrice, '')}`);
        if (item.discountAmount > 0) {
          subParts.push(`تخفیف: ${formatCurrency(item.discountAmount, '')}`);
        }
        body += `<tr>`;
        body += `<td class="col-name"><div class="it-name">${esc(item.productTitle)}</div><div class="it-sub">${esc(subParts.join(' · '))}</div></td>`;
        body += `<td class="col-qty">${esc(toPersianDigits(item.quantity))}</td>`;
        body += `<td class="col-amt">${esc(formatCurrency(item.totalPrice, ''))}</td>`;
        body += `</tr>`;
      }
      body += `</tbody></table>`;

      // Totals
      body += `<div class="rc-totals" style="border-top:1px ${dividerStyle} #000;">`;
      body += `<div class="rc-row"><span>جمع اقلام:</span><span>${esc(formatCurrency(invoice.subTotal, settings.currency))}</span></div>`;
      if (invoice.totalItemsDiscount > 0 || invoice.totalInvoiceDiscount > 0) {
        body += `<div class="rc-row"><b>تخفیف:</b><b>-${esc(
          formatCurrency(invoice.totalItemsDiscount + invoice.totalInvoiceDiscount, settings.currency)
        )}</b></div>`;
      }
      if (invoice.totalTax > 0) {
        body += `<div class="rc-row"><span>مالیات:</span><span>${esc(formatCurrency(invoice.totalTax, settings.currency))}</span></div>`;
      }
      body += `<div class="rc-grand"><span>${esc(
        invoice.type === 'sales_return' ? 'مبلغ مرجوعی:' : 'قابل پرداخت:'
      )}</span><span>${esc(formatCurrency(invoice.grandTotal, settings.currency))}</span></div>`;
      body += `</div>`;

      // Exchange summary
      if (invoice.exchangeSummary) {
        const diff = invoice.exchangeSummary.netDifference;
        const diffLabel =
          diff > 0
            ? 'مابه‌التفاوت دریافتی:'
            : diff < 0
            ? 'مابه‌التفاوت مسترد شده:'
            : 'مابه‌التفاوت:';
        body += `<div class="rc-block" style="border-top:1px ${dividerStyle} #000;">`;
        body += `<div class="rc-block-title">خلاصه تسویه تعویض</div>`;
        body += `<div class="rc-row"><span>کالای برگشتی:</span><span>${esc(
          formatCurrency(invoice.exchangeSummary.returnedTotal, settings.currency)
        )}</span></div>`;
        body += `<div class="rc-row"><span>کالای جدید:</span><span>${esc(
          formatCurrency(invoice.exchangeSummary.newTotal, settings.currency)
        )}</span></div>`;
        body += `<div class="rc-row rc-bold-top"><span>${esc(diffLabel)}</span><span>${esc(
          formatCurrency(Math.abs(diff), settings.currency)
        )}</span></div>`;
        body += `</div>`;
      }

      // Payment breakdown
      if (
        showPaymentDetails &&
        (posTotal > 0 ||
          cardToCardTotal > 0 ||
          cashTotal > 0 ||
          torobPayTotal > 0 ||
          chequeTotal > 0 ||
          creditTotal > 0)
      ) {
        body += `<div class="rc-block" style="border-top:1px ${dividerStyle} #000;">`;
        if (posTotal > 0) {
          body += `<div class="rc-row"><span>کارتخوان (POS):</span><b>${esc(
            formatCurrency(posTotal, settings.currency)
          )}</b></div>`;
        }
        if (cardToCardTotal > 0) {
          body += `<div class="rc-row"><span>کارت‌به‌کارت:</span><b>${esc(
            formatCurrency(cardToCardTotal, settings.currency)
          )}</b></div>`;
        }
        if (cashTotal > 0) {
          body += `<div class="rc-row"><span>نقدی:</span><b>${esc(
            formatCurrency(cashTotal, settings.currency)
          )}</b></div>`;
        }
        if (torobPayTotal > 0) {
          const code = invoice.settlement.torobPayTrackingCode
            ? ` (${invoice.settlement.torobPayTrackingCode})`
            : '';
          body += `<div class="rc-row"><b>ترب‌پی${esc(code)}:</b><b>${esc(
            formatCurrency(torobPayTotal, settings.currency)
          )}</b></div>`;
        }
        if (chequeTotal > 0) {
          body += `<div class="rc-row"><span>چک:</span><b>${esc(
            formatCurrency(chequeTotal, settings.currency)
          )}</b></div>`;
        }
        if (creditTotal > 0) {
          body += `<div class="rc-row"><b>مانده پرداخت‌نشده (نسیه):</b><b>${esc(
            formatCurrency(creditTotal, settings.currency)
          )}</b></div>`;
        }
        body += `</div>`;
      }

      if (customExtraNote) {
        body += `<div class="rc-note" style="border-top:1px ${dividerStyle} #000;">${esc(
          customExtraNote
        )}</div>`;
      }

      if (showBarcode) {
        const svgEl = document.querySelector('#thermal-80mm-receipt svg');
        if (svgEl) {
          body += `<div class="rc-barcode" style="border-top:1px ${dividerStyle} #000;">${svgEl.outerHTML}</div>`;
        }
      }

      if (footerNote) {
        body += `<div class="rc-footer" style="border-top:1px ${dividerStyle} #000;">${esc(
          footerNote
        )}</div>`;
      }
    } else if (closingReport) {
      const statusLabel =
        closingReport.status === 'approved'
          ? 'تایید نهایی شده'
          : closingReport.status === 'rejected'
          ? 'نیاز به بررسی مجدد'
          : 'در انتظار تایید مدیر';
      body += `<div class="rc-meta" style="border-bottom:1px ${dividerStyle} #000;">`;
      body += `<div class="rc-row"><span>شماره بستن صندوق:</span><b>#${esc(
        toPersianDigits(closingReport.closingNumber)
      )}</b></div>`;
      body += `<div class="rc-row"><span>تاریخ و شیفت:</span><span>${esc(
        toPersianDigits(closingReport.date)
      )} · ${esc(closingReport.shiftLabel)}</span></div>`;
      body += `<div class="rc-row"><span>فروشنده:</span><b>${esc(closingReport.cashierName)}</b></div>`;
      body += `<div class="rc-row"><span>وضعیت:</span><b>${esc(statusLabel)}</b></div>`;
      body += `</div>`;

      body += `<div class="rc-block">`;
      body += `<div class="rc-block-title">خلاصه فروش سیستمی</div>`;
      body += `<div class="rc-row"><span>فیش فروش / مرجوعی:</span><span>${esc(
        toPersianDigits(closingReport.salesCount)
      )} / ${esc(toPersianDigits(closingReport.returnCount))}</span></div>`;
      body += `<div class="rc-row"><span>فروش ناخالص:</span><span>${esc(
        formatCurrency(closingReport.grossSales, settings.currency)
      )}</span></div>`;
      body += `<div class="rc-row"><span>تخفیف‌ها:</span><span>${esc(
        formatCurrency(closingReport.totalDiscounts, settings.currency)
      )}</span></div>`;
      body += `<div class="rc-row"><span>مرجوعی‌ها:</span><span>${esc(
        formatCurrency(closingReport.totalReturns, settings.currency)
      )}</span></div>`;
      body += `<div class="rc-grand"><span>خالص فروش شیفت:</span><span>${esc(
        formatCurrency(closingReport.netSales, settings.currency)
      )}</span></div>`;
      body += `</div>`;

      body += `<div class="rc-block" style="border-top:1px ${dividerStyle} #000;">`;
      body += `<div class="rc-block-title">تطبیق صندوق و کارتخوان</div>`;
      body += `<div class="rc-row"><span>نقد سیستم / شمارش:</span><span>${esc(
        formatCurrency(closingReport.expectedCash, '')
      )} / ${esc(formatCurrency(closingReport.countedCash, ''))}</span></div>`;
      const varianceText =
        closingReport.cashVariance === 0
          ? 'تراز (۰)'
          : `${closingReport.cashVariance > 0 ? '+' : ''}${formatCurrency(
              closingReport.cashVariance,
              settings.currency
            )}`;
      body += `<div class="rc-row"><b>اختلاف نقدی:</b><b>${esc(varianceText)}</b></div>`;
      body += `<div class="rc-row rc-bold-top"><span>کارتخوان (POS):</span><span>${esc(
        formatCurrency(closingReport.expectedPos, settings.currency)
      )}</span></div>`;
      body += `<div class="rc-row"><span>ته‌برگ کارتخوان:</span><span>${esc(
        formatCurrency(closingReport.countedPos, settings.currency)
      )}</span></div>`;
      body += `<div class="rc-row rc-bold-top"><span>کارت‌به‌کارت سیستم:</span><span>${esc(
        formatCurrency(closingReport.expectedBankTransfer, settings.currency)
      )}</span></div>`;
      body += `<div class="rc-row"><span>کارت‌به‌کارت تایید:</span><span>${esc(
        formatCurrency(closingReport.countedBankTransfer, settings.currency)
      )}</span></div>`;
      if ((closingReport.expectedTorobPay || 0) !== 0) {
        body += `<div class="rc-row rc-bold-top"><b>ترب‌پی:</b><b>${esc(
          formatCurrency(closingReport.expectedTorobPay || 0, settings.currency)
        )}</b></div>`;
      }
      body += `<div class="rc-row rc-bold-top"><span>نسیه (مانده مشتری):</span><span>${esc(
        formatCurrency(closingReport.expectedCredit, settings.currency)
      )}</span></div>`;
      body += `</div>`;

      if (customExtraNote) {
        body += `<div class="rc-note" style="border-top:1px ${dividerStyle} #000;">${esc(
          customExtraNote
        )}</div>`;
      }
    }

    // Return wrapped content with explicit base font size
    return `<div id="thermal-receipt-box" dir="rtl" style="font-size:${basePt}pt;">${body}</div>`;
  };

  const printReceiptViaIframe = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const innerHtml = buildSelfContainedReceiptBodyHtml();
    const sheetShiftCss = offsetXMm !== 0 ? `transform: translateX(${offsetXMm}mm);` : '';

    // Pure self-contained HTML: ZERO parent CSS leaks, pure Portrait orientation so Chrome never flips landscape/portrait.
    const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title></title>
  <base href="${esc(origin)}/" />
  <link rel="stylesheet" href="${esc(origin)}/fonts/vazirmatn.css" />
  <link rel="stylesheet" href="${GOOGLE_PERSIAN_FONTS_HREF}" />
  <style>
    @page {
      size: portrait;
      margin: 0mm !important;
    }
    * {
      box-sizing: border-box;
      color: #000000;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: ${headWidthMm}mm;
      height: auto;
      background: #ffffff;
      font-family: ${getActiveAppFontStack()};
      direction: rtl;
      overflow: visible;
    }
    /* Centered symmetrically inside the exact ${headWidthMm}mm physical printhead starting at (0,0) */
    #thermal-sheet {
      width: ${printInnerMm}mm;
      max-width: ${printInnerMm}mm;
      margin: ${topSpaceMm < 0 ? `${topSpaceMm}mm` : '0'} auto 0 auto;
      padding: 0 ${paddingXMm}mm 0 ${paddingXMm}mm;
      background: #ffffff;
      ${sheetShiftCss}
    }
    ${
      topSpaceMm > 0
        ? `#xp-top-anchor {
      height: ${topSpaceMm}mm;
      display: flex;
      align-items: flex-start;
      justify-content: center;
      font-size: 3px;
      line-height: 1;
      color: #000000;
    }`
        : ''
    }
    #thermal-receipt-box {
      width: 100%;
      direction: rtl;
      text-align: right;
      line-height: ${lineHeightVal};
      font-weight: 800;
      font-size: ${basePt}pt;
      ${draft.receiptShowBorder ? 'border: 1.2px solid #000; padding: 1.2mm;' : ''}
    }
    .rc-head { padding-bottom: 1.2mm; margin-bottom: 1.2mm; }
    .rc-title { font-weight: 900; line-height: 1.2; }
    .rc-sub { font-size: 0.88em; font-weight: 700; margin-top: 0.4mm; }
    .rc-addr { font-size: 0.85em; font-weight: 700; margin-top: 0.4mm; }
    .rc-contact {
      font-size: 0.85em;
      font-weight: 700;
      margin-top: 0.4mm;
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0 2mm;
    }
    .rc-doctitle {
      margin-top: 1mm;
      padding-top: 0.8mm;
      border-top: 1px solid #000;
      text-align: center;
      font-weight: 900;
      font-size: 1.05em;
    }
    .rc-meta { padding-bottom: 1mm; margin-bottom: 1mm; font-size: 0.92em; }
    .rc-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 1.5mm;
      margin: 0.4mm 0;
      font-variant-numeric: tabular-nums;
    }
    .rc-row > span:last-child, .rc-row > b:last-child {
      text-align: left;
      word-break: break-word;
    }
    .rc-items {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      margin-bottom: 1mm;
      font-variant-numeric: tabular-nums;
    }
    .rc-items th {
      border-bottom: 1px solid #000;
      padding: 0.6mm 0;
      font-weight: 900;
      font-size: 0.92em;
    }
    .rc-items td {
      padding: 0.9mm 0;
      vertical-align: top;
      border-bottom: 1px dotted #000;
    }
    .rc-items tr:last-child td { border-bottom: none; }
    .col-name { width: 56%; text-align: right; padding-left: 1mm !important; word-break: break-word; }
    .col-qty { width: 12%; text-align: center; font-weight: 900; }
    .col-amt { width: 32%; text-align: left; font-weight: 900; word-break: break-word; }
    .it-name { font-weight: 900; line-height: 1.2; }
    .it-sub { font-size: 0.8em; font-weight: 700; margin-top: 0.25mm; }
    .rc-totals { padding-top: 1mm; margin-top: 0.5mm; font-size: 0.92em; }
    .rc-grand {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 1mm;
      border-top: 1.2px solid #000;
      margin-top: 1mm;
      padding-top: 0.9mm;
      font-size: 1.12em;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
    }
    .rc-grand > span:last-child { text-align: left; }
    .rc-block { padding-top: 1mm; margin-top: 1mm; font-size: 0.92em; }
    .rc-block-title { text-align: center; font-weight: 900; margin-bottom: 0.6mm; }
    .rc-bold-top { border-top: 1px dotted #000; padding-top: 0.6mm; margin-top: 0.6mm; }
    .rc-note {
      margin-top: 1.2mm;
      padding-top: 1mm;
      font-size: 0.95em;
      font-weight: 900;
      white-space: pre-wrap;
      line-height: 1.3;
    }
    .rc-barcode {
      margin-top: 1.2mm;
      padding-top: 1mm;
      text-align: center;
    }
    .rc-barcode svg { max-width: 100%; height: auto; }
    .rc-footer {
      margin-top: 1.2mm;
      padding-top: 1mm;
      text-align: center;
      font-size: 0.88em;
      font-weight: 900;
      white-space: pre-wrap;
      line-height: 1.3;
    }
    ${
      bottomFeedMm > 0
        ? `#xp-feed-anchor {
      height: ${bottomFeedMm}mm;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      font-size: 4px;
      line-height: 1;
      color: #000000;
    }`
        : ''
    }
  </style>
</head>
<body>
  <div id="thermal-sheet">
    ${topSpaceMm > 0 ? '<div id="xp-top-anchor">.</div>' : ''}
    ${innerHtml}
    ${bottomFeedMm > 0 ? '<div id="xp-feed-anchor">.</div>' : ''}
  </div>
</body>
</html>`;

    const staleFrame = document.getElementById('meh-receipt-print-iframe');
    if (staleFrame && staleFrame.parentNode) {
      staleFrame.parentNode.removeChild(staleFrame);
    }

    const iframe = document.createElement('iframe');
    iframe.id = 'meh-receipt-print-iframe';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.left = '-10000px';
    iframe.style.top = '0';
    iframe.style.width = `${headWidthMm}mm`;
    iframe.style.height = '297mm';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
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
    let cleaned = false;
    const prevTitle = document.title;

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      document.title = prevTitle;
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    };

    const triggerPrint = () => {
      if (printed) return;
      printed = true;

      try {
        document.title = '\u200B';
        doc.title = '\u200B';
        win.addEventListener('afterprint', cleanup, { once: true });
        window.addEventListener('afterprint', cleanup, { once: true });
        setTimeout(cleanup, 300000);
        win.focus();
        win.print();
      } catch {
        cleanup();
      }
    };

    const fontsReady = (doc as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
    if (fontsReady) {
      Promise.race([fontsReady, new Promise((resolve) => setTimeout(resolve, 220))])
        .then(() => requestAnimationFrame(triggerPrint))
        .catch(() => requestAnimationFrame(triggerPrint));
    } else {
      setTimeout(triggerPrint, 80);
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

  const modalContent = (
    <div
      dir="rtl"
      className="fixed inset-0 z-[100] bg-neutral-950/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center pt-[max(0.75rem,env(safe-area-inset-top))] px-0 pb-0 sm:p-3 overflow-hidden"
    >
      <div
        className={`bg-[#F7F7F5] rounded-t-2xl sm:rounded-2xl border border-[#E5E5DF] shadow-2xl w-full ${
          isQuickEditing ? 'max-w-4xl' : 'max-w-md'
        } overflow-hidden flex flex-col max-h-full sm:max-h-[92dvh] transition-all`}
      >
        {/* Modal Header (no-print) */}
        <div className="no-print px-4 py-3 bg-white border-b border-[#E5E5DF] flex items-center justify-between gap-2 shrink-0">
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
              onClick={() => downloadWindowsXp80AutoSetupBat({ paperWidthMm: paperMm })}
              title="دانلود تنظیم خودکار فیش‌پرینتر XP-80 (مجزا از لیبل‌زن)"
              className="px-2 py-1.5 rounded-lg border border-[#D4D4CC] bg-[#F7F7F5] text-[#171717] hover:bg-[#EFEFEA] text-[11px] font-semibold flex items-center gap-1 transition whitespace-nowrap"
            >
              <Wand2 className="w-3.5 h-3.5 text-[#0F5C52]" />
              <span className="hidden sm:inline">تنظیم XP-80</span>
            </button>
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

              {/* Manual Spacing, Blank Margins & Font Size Controls (just like POSTEK) */}
              <div className="pt-2 border-t border-[#EFEFEA] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#171717] text-[11px]">
                    تنظیم دستی فضای خالی بالا/پایین، عرض، جابجایی و فونت فیش
                  </span>
                  <button
                    type="button"
                    onClick={handleResetReceiptLayoutDefaults}
                    className="px-2 py-1 rounded-lg border border-[#E5E5DF] bg-[#F7F7F5] hover:bg-[#EFEFEA] text-[10.5px] font-semibold text-[#5C5C57] flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>پیش‌فرض</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-0.5">فاصله از بالا (mm)</label>
                    <div className="flex items-center gap-1" dir="ltr">
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({ ...draft, receiptTopSpaceMm: Math.max(-50, topSpaceMm - 1) })
                        }
                        className="w-6 h-7 shrink-0 rounded border border-[#D4D4CC] bg-[#F7F7F5] hover:bg-[#EFEFEA] font-bold text-xs text-[#171717]"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        step="1"
                        min={-50}
                        max={50}
                        dir="ltr"
                        value={topSpaceMm}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (Number.isFinite(n)) {
                            setDraft({ ...draft, receiptTopSpaceMm: Math.max(-50, Math.min(50, n)) });
                          }
                        }}
                        className="ledger-input py-1 px-1 text-xs text-center font-mono font-bold min-w-0"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({ ...draft, receiptTopSpaceMm: Math.min(50, topSpaceMm + 1) })
                        }
                        className="w-6 h-7 shrink-0 rounded border border-[#D4D4CC] bg-[#F7F7F5] hover:bg-[#EFEFEA] font-bold text-xs text-[#171717]"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-0.5">فضای خالی پایین (mm)</label>
                    <input
                      type="number"
                      step="1"
                      min={0}
                      max={60}
                      dir="ltr"
                      value={bottomFeedMm}
                      onChange={(e) =>
                        setDraft({ ...draft, receiptBottomFeedMm: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })
                      }
                      className="ledger-input py-1 text-xs text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-0.5">عرض محتوا (mm)</label>
                    <input
                      type="number"
                      step="1"
                      min={40}
                      max={paperMm === 58 ? 56 : 78}
                      dir="ltr"
                      value={printInnerMm}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          receiptContentWidthMm: Math.max(40, Math.min(paperMm === 58 ? 56 : 78, Number(e.target.value) || 68)),
                        })
                      }
                      className="ledger-input py-1 text-xs text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-0.5">حاشیه چپ/راست (mm)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={10}
                      dir="ltr"
                      value={paddingXMm}
                      onChange={(e) =>
                        setDraft({ ...draft, receiptPaddingXMm: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })
                      }
                      className="ledger-input py-1 text-xs text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-0.5">جابجایی افقی X (mm)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={-12}
                      max={12}
                      dir="ltr"
                      value={offsetXMm}
                      onChange={(e) =>
                        setDraft({ ...draft, receiptOffsetXMm: Math.max(-12, Math.min(12, Number(e.target.value) || 0)) })
                      }
                      className="ledger-input py-1 text-xs text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-0.5">فونت عنوان (pt)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={7}
                      max={20}
                      dir="ltr"
                      value={titlePt}
                      onChange={(e) =>
                        setDraft({ ...draft, receiptTitleFontPt: Math.max(7, Math.min(20, Number(e.target.value) || 10.5)) })
                      }
                      className="ledger-input py-1 text-xs text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-0.5">فونت متن (pt)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={6}
                      max={15}
                      dir="ltr"
                      value={basePt}
                      onChange={(e) =>
                        setDraft({ ...draft, receiptBaseFontPt: Math.max(6, Math.min(15, Number(e.target.value) || 8.2)) })
                      }
                      className="ledger-input py-1 text-xs text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-0.5">فاصله خطوط</label>
                    <input
                      type="number"
                      step="0.05"
                      min={1}
                      max={1.8}
                      dir="ltr"
                      value={lineHeightVal}
                      onChange={(e) =>
                        setDraft({ ...draft, receiptLineHeight: Math.max(1, Math.min(1.8, Number(e.target.value) || 1.25)) })
                      }
                      className="ledger-input py-1 text-xs text-center font-mono font-bold"
                    />
                  </div>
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
            {/* Manual Top/Bottom Blank Space & Feed Calibration Bar */}
            <div className="no-print w-full bg-white border border-[#E5E5DF] rounded-xl p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-[#171717]">تنظیم سریع فضای خالی بالا و پایین فیش (mm)</span>
                <button
                  type="button"
                  onClick={() => downloadWindowsXp80AutoSetupBat({ paperWidthMm: paperMm })}
                  className="text-[10.5px] font-bold text-[#0F5C52] hover:underline flex items-center gap-1"
                >
                  <Wand2 className="w-3 h-3" />
                  <span>تنظیم XP-{paperMm}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-0.5">فاصله از بالا (mm)</label>
                  <div className="flex items-center gap-1" dir="ltr">
                    <button
                      type="button"
                      onClick={() =>
                        updateAndPersistReceiptField({
                          receiptTopSpaceMm: Math.max(-50, topSpaceMm - 1),
                        })
                      }
                      className="w-7 h-7 shrink-0 rounded-lg border border-[#D4D4CC] bg-[#F7F7F5] hover:bg-[#EFEFEA] font-bold text-xs text-[#171717]"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      step="1"
                      min={-50}
                      max={50}
                      dir="ltr"
                      value={topSpaceMm}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isFinite(n)) {
                          updateAndPersistReceiptField({
                            receiptTopSpaceMm: Math.max(-50, Math.min(50, n)),
                          });
                        }
                      }}
                      className="ledger-input py-1 px-1 text-xs text-center font-mono font-bold bg-[#FBFBF9] min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateAndPersistReceiptField({
                          receiptTopSpaceMm: Math.min(50, topSpaceMm + 1),
                        })
                      }
                      className="w-7 h-7 shrink-0 rounded-lg border border-[#D4D4CC] bg-[#F7F7F5] hover:bg-[#EFEFEA] font-bold text-xs text-[#171717]"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-0.5">فضای خالی پایین / تغذیه (mm)</label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={60}
                    dir="ltr"
                    value={bottomFeedMm}
                    onChange={(e) =>
                      updateAndPersistReceiptField({
                        receiptBottomFeedMm: Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                      })
                    }
                    className="ledger-input py-1 text-xs text-center font-mono font-bold bg-[#FBFBF9]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => updateAndPersistReceiptField({ receiptTopSpaceMm: 0, receiptBottomFeedMm: 0 })}
                  className={`py-1.5 px-2 rounded-lg border font-bold transition ${
                    bottomFeedMm === 0 && topSpaceMm === 0
                      ? 'bg-[#ECF5F3] border-[#0F5C52] text-[#0F5C52]'
                      : 'bg-[#F7F7F5] border-[#E5E5DF] text-[#5C5C57] hover:bg-[#EFEFEA]'
                  }`}
                >
                  کاتر خودکار (۰ و ۰)
                </button>
                <button
                  type="button"
                  onClick={() => updateAndPersistReceiptField({ receiptTopSpaceMm: 0, receiptBottomFeedMm: 35 })}
                  className={`py-1.5 px-2 rounded-lg border font-bold transition ${
                    bottomFeedMm === 35 && topSpaceMm === 0
                      ? 'bg-[#ECF5F3] border-[#0F5C52] text-[#0F5C52]'
                      : 'bg-[#F7F7F5] border-[#E5E5DF] text-[#5C5C57] hover:bg-[#EFEFEA]'
                  }`}
                >
                  برش دستی (پایین ۳۵mm)
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions (no-print) */}
        <div className="no-print px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white border-t border-[#E5E5DF] flex items-center justify-between gap-2 shrink-0">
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

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
