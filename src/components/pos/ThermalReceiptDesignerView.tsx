import React, { useMemo, useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { Invoice, StorePrintSettings } from '../../types/accounting';
import { getCurrentShamsiDate, toPersianDigits } from '../../utils/dateUtils';
import { ThermalReceiptPaper, ThermalReceiptPrintModal } from './ThermalReceiptPrintModal';
import {
  getDefaultReceiptLayout,
  resolveReceiptLayoutSettings,
} from '../../utils/receiptPrintDefaults';
import {
  Receipt,
  Save,
  Printer,
  CheckCircle2,
  Sparkles,
  RotateCcw,
} from 'lucide-react';

export const ThermalReceiptDesignerView: React.FC = () => {
  const { settings, invoices, products, updateSettings } = useAccounting();
  const storePrint = settings.storePrint || {};

  const initialLayout = resolveReceiptLayoutSettings(storePrint);
  const [draft, setDraft] = useState<StorePrintSettings>(() => ({
    receiptHeaderTitle:
      storePrint.receiptHeaderTitle ||
      storePrint.storeTitle ||
      settings.companyName ||
      'فروشگاه پوشاک',
    receiptSubtitle: storePrint.receiptSubtitle || '',
    receiptPhone: storePrint.receiptPhone || storePrint.storePhone || settings.phone || '',
    receiptAddress: storePrint.receiptAddress || storePrint.storeAddress || settings.address || '',
    receiptSocialId: storePrint.receiptSocialId || '',
    receiptFooterMessage:
      storePrint.receiptFooterMessage ||
      settings.invoiceFooterNote ||
      'با تشکر از خرید شما · تعویض کالا تا ۴۸ ساعت با ارائه فیش و اتیکت سالم',
    receiptPaperWidthMm: initialLayout.paperWidthMm,
    receiptFontSize: storePrint.receiptFontSize || 'sm',
    receiptHeaderAlign: storePrint.receiptHeaderAlign || 'center',
    receiptDividerStyle: storePrint.receiptDividerStyle || 'dashed',
    receiptShowBorder: Boolean(storePrint.receiptShowBorder),
    receiptShowItemCode: storePrint.receiptShowItemCode !== false,
    receiptShowCustomerName: storePrint.receiptShowCustomerName !== false,
    receiptShowPaymentDetails: storePrint.receiptShowPaymentDetails !== false,
    showCashierOnReceipt: storePrint.showCashierOnReceipt !== false,
    showBarcodeOnReceipt: storePrint.showBarcodeOnReceipt === true,
    autoPrintReceiptOnPosSale: storePrint.autoPrintReceiptOnPosSale !== false,
    receiptTopSpaceMm: initialLayout.topSpaceMm,
    receiptBottomFeedMm: initialLayout.bottomFeedMm,
    receiptContentWidthMm: initialLayout.contentWidthMm,
    receiptPaddingXMm: initialLayout.paddingXMm,
    receiptOffsetXMm: initialLayout.offsetXMm,
    receiptBaseFontPt: initialLayout.baseFontPt,
    receiptTitleFontPt: initialLayout.titleFontPt,
    receiptLineHeight: initialLayout.lineHeight,
  }));

  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [showTestPrintModal, setShowTestPrintModal] = useState(false);

  // Use latest real sales invoice if available, else realistic sample garment receipt
  const previewInvoice: Invoice = useMemo(() => {
    const latestSale = invoices.find((inv) => inv.type === 'sales');
    if (latestSale) return latestSale;
    const sample1 = products[0];
    const sample2 = products[1];
    const price1 = sample1?.salePrice || 680000;
    const price2 = sample2?.salePrice || 950000;
    const subTotal = price1 + price2;
    return {
      id: 'sample-receipt-preview',
      invoiceNumber: 1024,
      type: 'sales',
      date: getCurrentShamsiDate(),
      contactId: 'cnt-walkin',
      contactName: 'مشتری گذری (فروش نقدی فروشگاه)',
      cashierName: 'فروشنده شیفت صبح',
      items: [
        {
          id: 'sp-1',
          productId: sample1?.id || 'p1',
          productCode: sample1?.code || 'CL-101',
          productTitle: sample1?.title || 'تیشرت نخی یقه گرد',
          unit: 'عدد',
          quantity: 1,
          unitPrice: price1,
          discountPercent: 0,
          discountAmount: 0,
          taxPercent: 0,
          taxAmount: 0,
          totalPrice: price1,
        },
        {
          id: 'sp-2',
          productId: sample2?.id || 'p2',
          productCode: sample2?.code || 'CL-102',
          productTitle: sample2?.title || 'شلوار جین مام استایل',
          unit: 'عدد',
          quantity: 1,
          unitPrice: price2,
          discountPercent: 0,
          discountAmount: 30000,
          taxPercent: 0,
          taxAmount: 0,
          totalPrice: price2 - 30000,
        },
      ],
      subTotal,
      totalItemsDiscount: 30000,
      totalInvoiceDiscount: 0,
      totalTax: 0,
      grandTotal: subTotal - 30000,
      paidAmount: subTotal - 30000,
      paymentMethod: 'pos',
      status: 'paid',
      settlement: {
        cashPayments: [],
        bankPayments: [
          {
            bankId: 'pos-1',
            bankTitle: 'کارتخوان فروشگاه',
            amount: subTotal - 30000,
            trackingCode: 'POS',
          },
        ],
        chequePayments: [],
        creditAmount: 0,
        discountAmount: 0,
      },
      createdAt: new Date().toISOString(),
    };
  }, [invoices, products]);

  const applyPreset = (preset: 'classic80' | 'compact58' | 'boutique80') => {
    if (preset === 'classic80') {
      setDraft((prev) => ({
        ...prev,
        receiptPaperWidthMm: 80,
        receiptFontSize: 'md',
        receiptHeaderAlign: 'center',
        receiptDividerStyle: 'dashed',
        receiptShowBorder: false,
        receiptShowItemCode: true,
        receiptShowCustomerName: true,
        receiptShowPaymentDetails: true,
        showCashierOnReceipt: true,
        showBarcodeOnReceipt: true,
      }));
    } else if (preset === 'compact58') {
      setDraft((prev) => ({
        ...prev,
        receiptPaperWidthMm: 58,
        receiptFontSize: 'sm',
        receiptHeaderAlign: 'center',
        receiptDividerStyle: 'dotted',
        receiptShowBorder: false,
        receiptShowItemCode: false,
        receiptShowCustomerName: false,
        receiptShowPaymentDetails: true,
        showCashierOnReceipt: true,
        showBarcodeOnReceipt: false,
      }));
    } else {
      setDraft((prev) => ({
        ...prev,
        receiptPaperWidthMm: 80,
        receiptFontSize: 'lg',
        receiptHeaderAlign: 'center',
        receiptDividerStyle: 'solid',
        receiptShowBorder: true,
        receiptShowItemCode: true,
        receiptShowCustomerName: true,
        receiptShowPaymentDetails: true,
        showCashierOnReceipt: true,
        showBarcodeOnReceipt: true,
      }));
    }
  };

  const handleSave = () => {
    updateSettings({
      storePrint: {
        ...storePrint,
        ...draft,
      },
    });
    setSavedBanner('طراحی فیش پرینتر ذخیره شد و از این پس در تمام فروش‌های صندوق اعمال می‌شود.');
    setTimeout(() => setSavedBanner(null), 4000);
  };

  const handleResetDefaults = () => {
    const def = getDefaultReceiptLayout(80, 'sm');
    setDraft({
      receiptHeaderTitle: settings.companyName || 'فروشگاه پوشاک',
      receiptSubtitle: '',
      receiptPhone: settings.phone || '',
      receiptAddress: settings.address || '',
      receiptSocialId: '',
      receiptFooterMessage: 'با تشکر از خرید شما · تعویض کالا تا ۴۸ ساعت با ارائه فیش و اتیکت سالم',
      receiptPaperWidthMm: 80,
      receiptFontSize: 'sm',
      receiptHeaderAlign: 'center',
      receiptDividerStyle: 'dashed',
      receiptShowBorder: false,
      receiptShowItemCode: true,
      receiptShowCustomerName: true,
      receiptShowPaymentDetails: true,
      showCashierOnReceipt: true,
      showBarcodeOnReceipt: false,
      autoPrintReceiptOnPosSale: true,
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

  const resolvedLayout = resolveReceiptLayoutSettings(draft);
  const paperMm = resolvedLayout.paperWidthMm;
  const printInnerMm = resolvedLayout.contentWidthMm;

  return (
    <div className="space-y-4">
      <style>{`
        @media print {
          @page {
            size: portrait;
            margin: 0;
          }
          body * {
            visibility: hidden !important;
          }
          #thermal-designer-preview-receipt, #thermal-designer-preview-receipt * {
            visibility: visible !important;
          }
          #thermal-designer-preview-receipt {
            position: fixed !important;
            top: 0 !important;
            left: 2mm !important;
            width: ${printInnerMm}mm !important;
            max-width: ${printInnerMm}mm !important;
            margin: 0 !important;
            padding: 1mm !important;
            box-shadow: none !important;
            background: #ffffff !important;
            color: #000000 !important;
          }
        }
      `}</style>

      {/* Top Action Header */}
      <div className="bg-white border border-[#E5E5DF] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#171717] flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#0F5C52]" />
            <span>طراحی و ویرایش سریع فیش پرینتر حرارتی (۸۰mm / ۵۸mm)</span>
          </h2>
          <p className="text-xs text-[#5C5C57] mt-0.5">
            هر تغییری که در متن، آدرس، اینستاگرام، کادر یا اجزای فیش بدهید، لحظه‌ای در پیش‌نمایش سمت چپ دیده می‌شود.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-3 py-2 bg-[#F7F7F5] hover:bg-[#EFEFEA] border border-[#E5E5DF] text-[#5C5C57] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>بازنشانی پیش‌فرض</span>
          </button>
          <button
            type="button"
            onClick={() => setShowTestPrintModal(true)}
            className="px-3 py-2 bg-white hover:bg-[#F7F7F5] border border-[#D4D4CC] text-[#171717] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-[#0F5C52]" />
            <span>چاپ آزمایشی</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>ذخیره طراحی فیش</span>
          </button>
        </div>
      </div>

      {savedBanner && (
        <div className="px-4 py-2.5 bg-[#ECF5F3] border border-[#C6E2DC] text-[#0F5C52] rounded-xl text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}

      {/* Split Designer + Live Receipt Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Designer Controls */}
        <div className="lg:col-span-7 bg-white border border-[#E5E5DF] rounded-2xl p-4 space-y-4">
          {/* Quick Presets */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-[#171717] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#0F5C52]" />
              <span>قالب‌های آماده سریع</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => applyPreset('classic80')}
                className="p-2.5 rounded-xl border border-[#E5E5DF] hover:border-[#0F5C52] hover:bg-[#ECF5F3]/35 text-right transition"
              >
                <div className="text-xs font-bold text-[#171717]">کلاسیک پوشاک (۸۰mm)</div>
                <div className="text-[10.5px] text-[#8A8A82] mt-0.5">متعادل با بارکد فیش و کد کالا</div>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('boutique80')}
                className="p-2.5 rounded-xl border border-[#E5E5DF] hover:border-[#0F5C52] hover:bg-[#ECF5F3]/35 text-right transition"
              >
                <div className="text-xs font-bold text-[#171717]">بوتیک کادردار (۸۰mm)</div>
                <div className="text-[10.5px] text-[#8A8A82] mt-0.5">فونت خوانا و کادر مشکی شیک</div>
              </button>
              <button
                type="button"
                onClick={() => applyPreset('compact58')}
                className="p-2.5 rounded-xl border border-[#E5E5DF] hover:border-[#0F5C52] hover:bg-[#ECF5F3]/35 text-right transition"
              >
                <div className="text-xs font-bold text-[#171717]">فشرده اقتصادی (۵۸mm)</div>
                <div className="text-[10.5px] text-[#8A8A82] mt-0.5">مناسب رول باریک و مصرف کاغذ کمتر</div>
              </button>
            </div>
          </div>

          {/* Header & Footer Copy */}
          <div className="border-t border-[#EFEFEA] pt-3 space-y-3">
            <div className="text-xs font-bold text-[#171717]">متن سرصفحه و اطلاعات فروشگاه</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="ledger-label">نام فروشگاه (سرصفحه فیش)</label>
                <input
                  type="text"
                  value={draft.receiptHeaderTitle || ''}
                  onChange={(e) => setDraft({ ...draft, receiptHeaderTitle: e.target.value })}
                  className="ledger-input text-xs font-semibold"
                />
              </div>
              <div>
                <label className="ledger-label">زیرعنوان یا شعار فروشگاه</label>
                <input
                  type="text"
                  value={draft.receiptSubtitle || ''}
                  onChange={(e) => setDraft({ ...draft, receiptSubtitle: e.target.value })}
                  placeholder="مثال: عرضه مستقیم پوشاک زنانه و مردانه"
                  className="ledger-input text-xs"
                />
              </div>
              <div>
                <label className="ledger-label">شماره تماس روی فیش</label>
                <input
                  type="text"
                  dir="ltr"
                  value={draft.receiptPhone || ''}
                  onChange={(e) => setDraft({ ...draft, receiptPhone: e.target.value })}
                  className="ledger-input text-xs text-left font-mono"
                />
              </div>
              <div>
                <label className="ledger-label">آیدی اینستاگرام / تلگرام</label>
                <input
                  type="text"
                  dir="ltr"
                  value={draft.receiptSocialId || ''}
                  onChange={(e) => setDraft({ ...draft, receiptSocialId: e.target.value })}
                  placeholder="@boutique_name"
                  className="ledger-input text-xs text-left font-mono"
                />
              </div>
            </div>
            <div>
              <label className="ledger-label">آدرس فروشگاه</label>
              <input
                type="text"
                value={draft.receiptAddress || ''}
                onChange={(e) => setDraft({ ...draft, receiptAddress: e.target.value })}
                className="ledger-input text-xs"
              />
            </div>
            <div>
              <label className="ledger-label">پیام پایین فیش (قوانین تعویض / تشکر از خرید)</label>
              <textarea
                rows={2}
                value={draft.receiptFooterMessage || ''}
                onChange={(e) => setDraft({ ...draft, receiptFooterMessage: e.target.value })}
                className="ledger-input text-xs"
              />
            </div>
          </div>

          {/* Layout & Style Controls */}
          <div className="border-t border-[#EFEFEA] pt-3 space-y-3">
            <div className="text-xs font-bold text-[#171717]">چیدمان، کاغذ و اجزای نمایشی</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="ledger-label">عرض کاغذ پرینتر</label>
                <select
                  value={draft.receiptPaperWidthMm || 80}
                  onChange={(e) =>
                    setDraft({ ...draft, receiptPaperWidthMm: Number(e.target.value) as 80 | 58 })
                  }
                  className="ledger-input text-xs font-semibold"
                >
                  <option value={80}>۸۰ میلی‌متر</option>
                  <option value={58}>۵۸ میلی‌متر</option>
                </select>
              </div>
              <div>
                <label className="ledger-label">اندازه فونت</label>
                <select
                  value={draft.receiptFontSize || 'md'}
                  onChange={(e) =>
                    setDraft({ ...draft, receiptFontSize: e.target.value as 'sm' | 'md' | 'lg' })
                  }
                  className="ledger-input text-xs"
                >
                  <option value="sm">کوچک و فشرده</option>
                  <option value="md">متوسط (استاندارد)</option>
                  <option value="lg">درشت و خوانا</option>
                </select>
              </div>
              <div>
                <label className="ledger-label">تراز سرصفحه</label>
                <select
                  value={draft.receiptHeaderAlign || 'center'}
                  onChange={(e) =>
                    setDraft({ ...draft, receiptHeaderAlign: e.target.value as 'center' | 'right' })
                  }
                  className="ledger-input text-xs"
                >
                  <option value="center">وسط‌چین</option>
                  <option value="right">راست‌چین</option>
                </select>
              </div>
              <div>
                <label className="ledger-label">سبک خط جداکننده</label>
                <select
                  value={draft.receiptDividerStyle || 'dashed'}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      receiptDividerStyle: e.target.value as 'dashed' | 'dotted' | 'solid',
                    })
                  }
                  className="ledger-input text-xs"
                >
                  <option value="dashed">خط‌چین (---)</option>
                  <option value="dotted">نقطه‌چین (...)</option>
                  <option value="solid">خط ممتد (___)</option>
                </select>
              </div>
            </div>

            {/* Manual Spacing, Blank Margins, Width & Typography Calibration */}
            <div className="pt-3 border-t border-[#EFEFEA] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#171717]">
                  تنظیم دستی فضای خالی بالا/پایین، عرض، حاشیه و فونت فیش (mm / pt)
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, receiptTopSpaceMm: 0, receiptBottomFeedMm: 0 })}
                    className="px-2 py-1 rounded-lg bg-[#ECF5F3] border border-[#C6E2DC] text-[#0F5C52] text-[11px] font-bold"
                  >
                    کاتر خودکار (۰ و ۰)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, receiptTopSpaceMm: 0, receiptBottomFeedMm: 35 })}
                    className="px-2 py-1 rounded-lg bg-[#F7F7F5] border border-[#E5E5DF] text-[#5C5C57] text-[11px] font-semibold"
                  >
                    برش دستی (پایین ۳۵mm)
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px] tabular-nums">
                <div>
                  <label className="ledger-label">فاصله از بالا (mm)</label>
                  <div className="flex items-center gap-1" dir="ltr">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({ ...draft, receiptTopSpaceMm: Math.max(-50, resolvedLayout.topSpaceMm - 1) })
                      }
                      className="w-7 h-8 shrink-0 rounded-lg border border-[#D4D4CC] bg-[#F7F7F5] hover:bg-[#EFEFEA] font-bold text-xs text-[#171717]"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      step="1"
                      min={-50}
                      max={50}
                      dir="ltr"
                      value={resolvedLayout.topSpaceMm}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isFinite(n)) {
                          setDraft({ ...draft, receiptTopSpaceMm: Math.max(-50, Math.min(50, n)) });
                        }
                      }}
                      className="ledger-input py-1.5 px-1 text-xs text-center font-mono font-bold min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({ ...draft, receiptTopSpaceMm: Math.min(50, resolvedLayout.topSpaceMm + 1) })
                      }
                      className="w-7 h-8 shrink-0 rounded-lg border border-[#D4D4CC] bg-[#F7F7F5] hover:bg-[#EFEFEA] font-bold text-xs text-[#171717]"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div>
                  <label className="ledger-label">فضای خالی پایین / تغذیه (mm)</label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={60}
                    dir="ltr"
                    value={resolvedLayout.bottomFeedMm}
                    onChange={(e) =>
                      setDraft({ ...draft, receiptBottomFeedMm: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })
                    }
                    className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="ledger-label">عرض محتوا (mm)</label>
                  <input
                    type="number"
                    step="1"
                    min={40}
                    max={paperMm === 58 ? 56 : 78}
                    dir="ltr"
                    value={resolvedLayout.contentWidthMm}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        receiptContentWidthMm: Math.max(40, Math.min(paperMm === 58 ? 56 : 78, Number(e.target.value) || 68)),
                      })
                    }
                    className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="ledger-label">حاشیه چپ و راست (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={10}
                    dir="ltr"
                    value={resolvedLayout.paddingXMm}
                    onChange={(e) =>
                      setDraft({ ...draft, receiptPaddingXMm: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })
                    }
                    className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="ledger-label">جابجایی افقی X (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={-12}
                    max={12}
                    dir="ltr"
                    value={resolvedLayout.offsetXMm}
                    onChange={(e) =>
                      setDraft({ ...draft, receiptOffsetXMm: Math.max(-12, Math.min(12, Number(e.target.value) || 0)) })
                    }
                    className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="ledger-label">فونت عنوان فروشگاه (pt)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={7}
                    max={20}
                    dir="ltr"
                    value={resolvedLayout.titleFontPt}
                    onChange={(e) =>
                      setDraft({ ...draft, receiptTitleFontPt: Math.max(7, Math.min(20, Number(e.target.value) || 10.5)) })
                    }
                    className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="ledger-label">فونت متن فیش (pt)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={6}
                    max={15}
                    dir="ltr"
                    value={resolvedLayout.baseFontPt}
                    onChange={(e) =>
                      setDraft({ ...draft, receiptBaseFontPt: Math.max(6, Math.min(15, Number(e.target.value) || 8.2)) })
                    }
                    className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="ledger-label">فاصله خطوط</label>
                  <input
                    type="number"
                    step="0.05"
                    min={1}
                    max={1.8}
                    dir="ltr"
                    value={resolvedLayout.lineHeight}
                    onChange={(e) =>
                      setDraft({ ...draft, receiptLineHeight: Math.max(1, Math.min(1.8, Number(e.target.value) || 1.25)) })
                    }
                    className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-1 text-xs">
              {[
                { key: 'showCashierOnReceipt', label: 'نمایش نام فروشنده' },
                { key: 'receiptShowCustomerName', label: 'نمایش نام مشتری' },
                { key: 'receiptShowItemCode', label: 'نمایش کد زیر بارکد هر کالا' },
                { key: 'receiptShowPaymentDetails', label: 'نمایش جزئیات پرداخت (کارتخوان/نقد)' },
                { key: 'showBarcodeOnReceipt', label: 'بارکد اسکن‌پذیر شماره فیش (مرجوعی)' },
                { key: 'receiptShowBorder', label: 'نمایش کادر مشکی دور فیش' },
                { key: 'autoPrintReceiptOnPosSale', label: 'باز شدن خودکار چاپ پس از فروش' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2 p-2 rounded-xl bg-[#FBFBF9] border border-[#EFEFEA] cursor-pointer hover:border-[#D4D4CC]"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(draft[item.key as keyof StorePrintSettings])}
                    onChange={(e) => setDraft({ ...draft, [item.key]: e.target.checked })}
                    className="accent-[#0F5C52]"
                  />
                  <span className="text-[11.5px] font-medium text-[#171717]">{item.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Live Thermal Preview Column */}
        <div className="lg:col-span-5 bg-[#EFEFEA]/70 border border-[#E5E5DF] rounded-2xl p-4 flex flex-col items-center gap-3 sticky top-14">
          <div className="w-full flex items-center justify-between text-xs">
            <span className="font-bold text-[#171717]">پیش‌نمایش زنده فیش پرینتر</span>
            <span className="text-[#5C5C57] tabular-nums">
              کاغذ {toPersianDigits(paperMm)} میلی‌متری
            </span>
          </div>
          <ThermalReceiptPaper
            invoice={previewInvoice}
            settings={settings}
            draftPrint={draft}
            elementId="thermal-designer-preview-receipt"
          />
        </div>
      </div>

      {showTestPrintModal && (
        <ThermalReceiptPrintModal
          invoice={previewInvoice}
          settings={{
            ...settings,
            storePrint: {
              ...(settings.storePrint || {}),
              ...draft,
            },
          }}
          onClose={() => setShowTestPrintModal(false)}
        />
      )}
    </div>
  );
};
