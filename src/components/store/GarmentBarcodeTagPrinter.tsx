import React, { useEffect, useMemo, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { useAccounting } from '../../context/AccountingContext';
import { Product } from '../../types/accounting';
import { formatCurrency, toPersianDigits } from '../../utils/dateUtils';
import { generateGarmentBarcode } from '../../utils/productUnits';
import { matchesProductQuery } from '../../utils/productSearch';
import {
  Printer,
  Search,
  Plus,
  Minus,
  Trash2,
  Sparkles,
  Tag,
  CheckCircle2,
  SlidersHorizontal,
  Save,
  X,
} from 'lucide-react';

export interface TagPrintQueueItem {
  productId: string;
  quantity: number;
}

type TagLayoutMode =
  | 'thermal_3up_32x22'
  | 'thermal_3up_30x20'
  | 'thermal_3up_35x25'
  | 'thermal_2up_40x30'
  | 'thermal_1up_50x30'
  | 'a4_3x8'
  | 'a4_4x10';

interface GarmentBarcodeTagPrinterProps {
  initialItems?: TagPrintQueueItem[];
  isModal?: boolean;
  onClose?: () => void;
}

const BarcodeSvg: React.FC<{
  value: string;
  height?: number;
  fontSize?: number;
  barWidth?: number;
}> = ({ value, height = 24, fontSize = 9, barWidth = 1.15 }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        width: barWidth,
        height,
        displayValue: true,
        fontSize,
        font: 'monospace',
        textMargin: 1,
        margin: 1,
        background: 'transparent',
        lineColor: '#000000',
      });
    } catch {
      // Fallback if unsupported characters exist
    }
  }, [value, height, fontSize, barWidth]);

  return <svg ref={svgRef} className="max-w-full h-auto mx-auto block" />;
};

const LAYOUT_SPECS: Record<
  TagLayoutMode,
  {
    label: string;
    isA4: boolean;
    widthMm: number;
    heightMm: number;
    cols: number;
    gapXMm: number;
    gapYMm: number;
    marginXMm: number;
    barcodeHeight: number;
  }
> = {
  thermal_3up_32x22: {
    label: 'رول POSTEK ۳ تایی در هر ردیف (۳۲×۲۰ میلی‌متر — پیش‌فرض)',
    isA4: false,
    widthMm: 32,
    heightMm: 20,
    cols: 3,
    gapXMm: 2,
    gapYMm: 2,
    marginXMm: 1.5,
    barcodeHeight: 18,
  },
  thermal_3up_30x20: {
    label: 'رول POSTEK ۳ تایی در هر ردیف (۳۳×۲۲ میلی‌متر — کمی بزرگ‌تر)',
    isA4: false,
    widthMm: 33,
    heightMm: 22,
    cols: 3,
    gapXMm: 2,
    gapYMm: 2,
    marginXMm: 1.5,
    barcodeHeight: 20,
  },
  thermal_3up_35x25: {
    label: 'رول لیبل‌پرینتر ۳ تایی در هر ردیف (۳۵×۲۵ میلی‌متر — استاندارد)',
    isA4: false,
    widthMm: 35,
    heightMm: 25,
    cols: 3,
    gapXMm: 2,
    gapYMm: 2,
    marginXMm: 1.5,
    barcodeHeight: 22,
  },
  thermal_2up_40x30: {
    label: 'رول لیبل‌پرینتر ۲ تایی در هر ردیف (۴۰×۳۰ میلی‌متر)',
    isA4: false,
    widthMm: 40,
    heightMm: 30,
    cols: 2,
    gapXMm: 2,
    gapYMm: 2,
    marginXMm: 1.5,
    barcodeHeight: 25,
  },
  thermal_1up_50x30: {
    label: 'رول لیبل‌پرینتر تکی (۵۰×۳۰ میلی‌متر)',
    isA4: false,
    widthMm: 50,
    heightMm: 30,
    cols: 1,
    gapXMm: 0,
    gapYMm: 2,
    marginXMm: 0,
    barcodeHeight: 28,
  },
  a4_3x8: {
    label: 'برگه برچسب A4 (۲۴ عددی - ۳×۸)',
    isA4: true,
    widthMm: 64,
    heightMm: 34,
    cols: 3,
    gapXMm: 2,
    gapYMm: 2,
    marginXMm: 6,
    barcodeHeight: 28,
  },
  a4_4x10: {
    label: 'برگه برچسب A4 (۴۰ عددی - ۴×۱۰)',
    isA4: true,
    widthMm: 48,
    heightMm: 27,
    cols: 4,
    gapXMm: 2,
    gapYMm: 2,
    marginXMm: 6,
    barcodeHeight: 22,
  },
};

export const GarmentBarcodeTagPrinter: React.FC<GarmentBarcodeTagPrinterProps> = ({
  initialItems,
  isModal = false,
  onClose,
}) => {
  const { products, settings, updateProduct, updateSettings } = useAccounting();
  const currency = settings.currency || 'تومان';
  const storePrint = settings.storePrint || {};
  const storeTitle =
    storePrint.receiptHeaderTitle || storePrint.storeTitle || settings.companyName || 'فروشگاه پوشاک';

  const [search, setSearch] = useState('');
  const [layout, setLayout] = useState<TagLayoutMode>('thermal_3up_32x22');

  // Fine millimeter roll calibration (defaults to POSTEK 3-across thermal roll)
  const [colsPerRow, setColsPerRow] = useState<number>(() => storePrint.tagColsPerRow ?? 3);
  const [labelWidthMm, setLabelWidthMm] = useState<number>(() => storePrint.tagWidthMm ?? 32);
  const [labelHeightMm, setLabelHeightMm] = useState<number>(() => storePrint.tagHeightMm ?? 20);
  const [gapXMm, setGapXMm] = useState<number>(() => storePrint.tagGapXMm ?? 2);
  const [gapYMm, setGapYMm] = useState<number>(() => storePrint.tagGapYMm ?? 2);
  const [marginXMm, setMarginXMm] = useState<number>(() => storePrint.tagMarginXMm ?? 1.5);
  const [showCalibration, setShowCalibration] = useState(false);

  const [showStoreName, setShowStoreName] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showCode, setShowCode] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const [queue, setQueue] = useState<TagPrintQueueItem[]>(() => {
    if (initialItems && initialItems.length > 0) {
      return initialItems.filter((item) => item.quantity > 0);
    }
    return [];
  });

  useEffect(() => {
    if (initialItems && initialItems.length > 0) {
      setQueue(initialItems.filter((item) => item.quantity > 0));
    }
  }, [initialItems]);

  const handleSelectLayoutPreset = (nextLayout: TagLayoutMode) => {
    setLayout(nextLayout);
    const preset = LAYOUT_SPECS[nextLayout];
    setColsPerRow(preset.cols);
    setLabelWidthMm(preset.widthMm);
    setLabelHeightMm(preset.heightMm);
    setGapXMm(preset.gapXMm);
    setGapYMm(preset.gapYMm);
    setMarginXMm(preset.marginXMm);
  };

  const handleSaveRollCalibration = () => {
    updateSettings({
      storePrint: {
        ...storePrint,
        tagColsPerRow: colsPerRow,
        tagWidthMm: labelWidthMm,
        tagHeightMm: labelHeightMm,
        tagGapXMm: gapXMm,
        tagGapYMm: gapYMm,
        tagMarginXMm: marginXMm,
      },
    });
    setNotice('تنظیمات رول لیبل‌پرینتر (ابعاد و تعداد بارکد در هر ردیف) ذخیره شد.');
    setTimeout(() => setNotice(null), 3500);
  };

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => matchesProductQuery(p, search));
  }, [products, search]);

  const ensureProductBarcode = (product: Product): string => {
    if (product.barcode && product.barcode.trim()) {
      return product.barcode.trim();
    }
    const existing = products.map((p) => p.barcode).filter(Boolean) as string[];
    const generated = generateGarmentBarcode(existing);
    updateProduct(product.id, { barcode: generated });
    return generated;
  };

  const addToQueue = (product: Product, qty = 1) => {
    ensureProductBarcode(product);
    setQueue((prev) => {
      const idx = prev.findIndex((item) => item.productId === product.id);
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, quantity: item.quantity + qty } : item
        );
      }
      return [...prev, { productId: product.id, quantity: qty }];
    });
  };

  const updateQueueQty = (productId: string, nextQty: number) => {
    if (nextQty <= 0) {
      setQueue((prev) => prev.filter((item) => item.productId !== productId));
      return;
    }
    setQueue((prev) =>
      prev.map((item) =>
        item.productId === productId
          ? { ...item, quantity: Math.min(500, Math.round(nextQty)) }
          : item
      )
    );
  };

  const handleGenerateMissingBarcodes = () => {
    const existing = products.map((p) => p.barcode).filter(Boolean) as string[];
    let created = 0;
    products.forEach((p) => {
      if (!p.barcode || !p.barcode.trim()) {
        const nextCode = generateGarmentBarcode(existing);
        existing.push(nextCode);
        updateProduct(p.id, { barcode: nextCode });
        created += 1;
      }
    });
    setNotice(
      created > 0
        ? `برای ${toPersianDigits(created)} کالای فاقد بارکد، بارکد یکتا تولید و ذخیره شد.`
        : 'همه کالاها دارای بارکد یکتا هستند.'
    );
    setTimeout(() => setNotice(null), 3500);
  };

  const handleFillAllInStock = () => {
    const items: TagPrintQueueItem[] = [];
    products.forEach((p) => {
      if (p.stockQuantity > 0) {
        ensureProductBarcode(p);
        items.push({
          productId: p.id,
          quantity: Math.min(100, Math.max(1, Math.round(p.stockQuantity))),
        });
      }
    });
    setQueue(items);
  };

  const expandedTags = useMemo(() => {
    const tags: Array<{ key: string; product: Product; barcode: string }> = [];
    queue.forEach((entry) => {
      const product = productMap.get(entry.productId);
      if (!product) return;
      const barcode = product.barcode?.trim() || product.code;
      for (let i = 0; i < entry.quantity; i += 1) {
        tags.push({
          key: `${product.id}-${i}`,
          product,
          barcode,
        });
      }
    });
    return tags;
  }, [queue, productMap]);

  const spec = LAYOUT_SPECS[layout];
  const safeCols = Math.max(1, Math.min(4, colsPerRow));
  const totalTagsCount = expandedTags.length;

  // Group tags into rows of `safeCols` (default 3-across) for exact roll printing & preview
  const tagRows = useMemo(() => {
    const rows: Array<Array<{ key: string; product: Product; barcode: string }>> = [];
    for (let i = 0; i < expandedTags.length; i += safeCols) {
      rows.push(expandedTags.slice(i, i + safeCols));
    }
    return rows;
  }, [expandedTags, safeCols]);

  const totalRollWidthMm = Number(
    (safeCols * labelWidthMm + Math.max(0, safeCols - 1) * gapXMm + marginXMm * 2).toFixed(1)
  );
  const rowPageHeightMm = Number((labelHeightMm + gapYMm).toFixed(1));
  const isCompact3Up = !spec.isA4 && safeCols >= 3 && labelWidthMm <= 36;
  const computedBarcodeHeight = isCompact3Up
    ? Math.max(14, Math.min(22, Math.round(labelHeightMm * 0.8)))
    : spec.barcodeHeight;

  const handlePrint = () => {
    if (totalTagsCount === 0) return;
    window.print();
  };

  const content = (
    <div className="space-y-4">
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #garment-barcode-print-root,
          #garment-barcode-print-root * {
            visibility: visible !important;
          }
          #garment-barcode-print-root {
            position: fixed !important;
            inset: 0 !important;
            background: #ffffff !important;
            margin: 0 !important;
            padding: ${spec.isA4 ? '6mm' : '0'} !important;
            z-index: 99999 !important;
            display: ${spec.isA4 ? 'grid' : 'block'} !important;
            ${
              spec.isA4
                ? `grid-template-columns: repeat(${safeCols}, 1fr) !important; gap: ${gapYMm}mm ${gapXMm}mm !important; align-content: start !important;`
                : ''
            }
          }
          .garment-tag-row {
            display: grid !important;
            grid-template-columns: repeat(${safeCols}, ${labelWidthMm}mm) !important;
            column-gap: ${gapXMm}mm !important;
            width: ${totalRollWidthMm}mm !important;
            height: ${labelHeightMm}mm !important;
            padding: 0 ${marginXMm}mm !important;
            margin: 0 !important;
            box-sizing: border-box !important;
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            align-items: stretch !important;
          }
          .garment-tag-row:last-child {
            page-break-after: auto !important;
            break-after: auto !important;
          }
          .garment-tag-card {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            width: ${spec.isA4 ? '100%' : `${labelWidthMm}mm`} !important;
            height: ${labelHeightMm}mm !important;
            border: ${spec.isA4 ? '0.3pt dashed #cccccc' : 'none'} !important;
            box-sizing: border-box !important;
            padding: ${isCompact3Up ? '0.8mm 1mm' : '1.4mm 1.8mm'} !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            align-items: center !important;
            text-align: center !important;
            background: #ffffff !important;
            overflow: hidden !important;
          }
          @page {
            size: ${spec.isA4 ? 'A4 portrait' : `${totalRollWidthMm}mm ${rowPageHeightMm}mm`};
            margin: 0;
          }
        }
      `}</style>

      {/* Top Toolbar */}
      <div className="bg-white border border-[#E5E5DF] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#171717] flex items-center gap-2">
            <Tag className="w-4 h-4 text-[#0F5C52]" />
            <span>چاپ اتیکت بارکد و قیمت پوشاک (رول ۳ تایی و A4)</span>
          </h2>
          <p className="text-xs text-[#5C5C57] mt-0.5 tabular-nums">
            چیدمان فعلی: هر ردیف {toPersianDigits(safeCols)} بارکد · ابعاد هر لیبل{' '}
            {toPersianDigits(labelWidthMm)}×{toPersianDigits(labelHeightMm)} میلی‌متر (عرض کل رول:{' '}
            {toPersianDigits(totalRollWidthMm)}mm)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCalibration((v) => !v)}
            className={`px-3 py-2 border rounded-xl text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
              showCalibration
                ? 'bg-[#ECF5F3] border-[#0F5C52] text-[#0F5C52]'
                : 'bg-[#F7F7F5] hover:bg-[#EFEFEA] border-[#E5E5DF] text-[#171717]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>تنظیم دقیق ابعاد رول (mm)</span>
          </button>
          <button
            type="button"
            onClick={handleGenerateMissingBarcodes}
            className="px-3 py-2 bg-[#F7F7F5] hover:bg-[#EFEFEA] border border-[#E5E5DF] text-[#171717] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#0F5C52]" />
            <span>تولید بارکدهای خالی</span>
          </button>
          <button
            type="button"
            onClick={handleFillAllInStock}
            className="px-3 py-2 bg-[#F7F7F5] hover:bg-[#EFEFEA] border border-[#E5E5DF] text-[#171717] rounded-xl text-xs font-semibold transition whitespace-nowrap"
          >
            افزودن کل موجودی
          </button>
          <button
            type="button"
            disabled={totalTagsCount === 0}
            onClick={handlePrint}
            className="px-4 py-2 bg-[#0F5C52] hover:bg-[#0B463E] disabled:opacity-45 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span className="tabular-nums">
              چاپ ({toPersianDigits(totalTagsCount)} اتیکت · {toPersianDigits(tagRows.length)} ردیف)
            </span>
          </button>
        </div>
      </div>

      {/* Collapsible Millimeter Roll Calibration Panel */}
      {showCalibration && (
        <div className="bg-white border border-[#0F5C52]/30 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[#171717]">
                کالیبراسیون دقیق رول لیبل‌پرینتر حرارتی (میلی‌متر)
              </div>
              <div className="text-[11px] text-[#5C5C57]">
                ابعاد دقیق هر برچسب و فاصله بین آن‌ها را روی رول خود تنظیم و ذخیره کنید تا چاپ دقیقاً در کادر بیفتد.
              </div>
            </div>
            <button
              type="button"
              onClick={handleSaveRollCalibration}
              className="px-3.5 py-1.5 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition"
            >
              <Save className="w-3.5 h-3.5" />
              <span>ذخیره کالیبراسیون رول</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs tabular-nums">
            <div>
              <label className="ledger-label mb-1">تعداد در هر ردیف</label>
              <select
                value={colsPerRow}
                onChange={(e) => setColsPerRow(Number(e.target.value))}
                className="ledger-input py-1.5 text-xs font-bold"
              >
                <option value={3}>۳ تایی در ردیف</option>
                <option value={2}>۲ تایی در ردیف</option>
                <option value={1}>تکی (۱ در ردیف)</option>
                <option value={4}>۴ تایی در ردیف</option>
              </select>
            </div>
            <div>
              <label className="ledger-label mb-1">عرض هر لیبل (mm)</label>
              <input
                type="number"
                step="0.5"
                min={18}
                max={100}
                dir="ltr"
                value={labelWidthMm}
                onChange={(e) => setLabelWidthMm(Math.max(18, Number(e.target.value) || 32))}
                className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
              />
            </div>
            <div>
              <label className="ledger-label mb-1">ارتفاع هر لیبل (mm)</label>
              <input
                type="number"
                step="0.5"
                min={12}
                max={80}
                dir="ltr"
                value={labelHeightMm}
                onChange={(e) => setLabelHeightMm(Math.max(12, Number(e.target.value) || 22))}
                className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
              />
            </div>
            <div>
              <label className="ledger-label mb-1">فاصله افقی (mm)</label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={15}
                dir="ltr"
                value={gapXMm}
                onChange={(e) => setGapXMm(Math.max(0, Number(e.target.value) || 0))}
                className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
              />
            </div>
            <div>
              <label className="ledger-label mb-1">فاصله عمودی ردیف (mm)</label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={15}
                dir="ltr"
                value={gapYMm}
                onChange={(e) => setGapYMm(Math.max(0, Number(e.target.value) || 0))}
                className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
              />
            </div>
            <div>
              <label className="ledger-label mb-1">حاشیه کنار رول (mm)</label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={15}
                dir="ltr"
                value={marginXMm}
                onChange={(e) => setMarginXMm(Math.max(0, Number(e.target.value) || 0))}
                className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
              />
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="px-4 py-2.5 bg-[#ECF5F3] border border-[#C6E2DC] text-[#0F5C52] rounded-xl text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Product picker */}
        <div className="lg:col-span-5 bg-white border border-[#E5E5DF] rounded-2xl p-4 flex flex-col gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#8A8A82] absolute right-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی نام لباس، بارکد، QR یا کد زیر بارکد..."
              className="ledger-input pr-9 pl-3 py-2 text-xs"
            />
          </div>

          <div className="max-h-[420px] overflow-y-auto divide-y divide-[#EFEFEA] border border-[#EFEFEA] rounded-xl">
            {filteredProducts.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#8A8A82]">کالایی یافت نشد.</div>
            ) : (
              filteredProducts.map((product) => {
                const queued = queue.find((item) => item.productId === product.id);
                return (
                  <div
                    key={product.id}
                    className="p-3 flex items-center justify-between gap-2 hover:bg-[#FBFBF9] transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#171717] truncate">
                        {product.title}
                      </div>
                      <div className="text-[11px] text-[#5C5C57] mt-0.5 flex items-center gap-2 flex-wrap tabular-nums">
                        <span className="font-mono" dir="ltr">
                          {product.code}
                          {product.barcode && product.barcode !== product.code
                            ? ` · ${product.barcode}`
                            : ''}
                        </span>
                        <span>·</span>
                        <span>
                          موجودی: {toPersianDigits(product.stockQuantity)} {product.unit}
                        </span>
                        <span>·</span>
                        <span className="font-semibold text-[#0F5C52]">
                          {formatCurrency(product.salePrice, currency)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => addToQueue(product, 3)}
                        title="افزودن ۱ ردیف کامل (۳ عدد)"
                        className="px-2 py-1.5 bg-[#F7F7F5] hover:bg-[#EFEFEA] border border-[#E5E5DF] text-[#5C5C57] rounded-lg text-[11px] font-semibold tabular-nums transition whitespace-nowrap"
                      >
                        +۳
                      </button>
                      <button
                        type="button"
                        onClick={() => addToQueue(product, 1)}
                        className="px-2.5 py-1.5 bg-[#ECF5F3] hover:bg-[#DCEEE9] text-[#0F5C52] rounded-lg text-xs font-semibold flex items-center gap-1 transition whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{queued ? `(${toPersianDigits(queued.quantity)})` : 'افزودن'}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Print Queue + Layout Options + Live 3-Across Roll Preview */}
        <div className="lg:col-span-7 space-y-4">
          {/* Print Settings */}
          <div className="bg-white border border-[#E5E5DF] rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="ledger-label">الگوی کاغذ و رول چاپ اتیکت</label>
                <select
                  value={layout}
                  onChange={(e) => handleSelectLayoutPreset(e.target.value as TagLayoutMode)}
                  className="ledger-input py-2 text-xs font-semibold"
                >
                  {(Object.keys(LAYOUT_SPECS) as TagLayoutMode[]).map((key) => (
                    <option key={key} value={key}>
                      {LAYOUT_SPECS[key].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-end gap-4 pb-1">
                <label className="flex items-center gap-1.5 text-xs text-[#171717] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showStoreName}
                    onChange={(e) => setShowStoreName(e.target.checked)}
                    className="accent-[#0F5C52]"
                  />
                  <span>نام فروشگاه</span>
                </label>
                <label className="flex items-center gap-1.5 text-xs text-[#171717] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPrice}
                    onChange={(e) => setShowPrice(e.target.checked)}
                    className="accent-[#0F5C52]"
                  />
                  <span>قیمت فروش</span>
                </label>
                <label className="flex items-center gap-1.5 text-xs text-[#171717] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showCode}
                    onChange={(e) => setShowCode(e.target.checked)}
                    className="accent-[#0F5C52]"
                  />
                  <span>کد زیر بارکد</span>
                </label>
              </div>
            </div>

            {/* Selected Queue */}
            <div className="border-t border-[#EFEFEA] pt-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-[#171717] tabular-nums">
                  صف چاپ انتخاب‌شده ({toPersianDigits(queue.length)} کالا ·{' '}
                  {toPersianDigits(totalTagsCount)} اتیکت در {toPersianDigits(tagRows.length)} ردیف{' '}
                  {toPersianDigits(safeCols)} تایی)
                </span>
                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQueue([])}
                    className="text-[11px] text-[#B91C1C] hover:underline font-semibold"
                  >
                    پاک کردن صف
                  </button>
                )}
              </div>

              {queue.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#8A8A82] bg-[#FBFBF9] border border-dashed border-[#D4D4CC] rounded-xl">
                  از لیست سمت راست، لباس‌های موردنظر را برای چاپ روی رول {toPersianDigits(safeCols)} تایی انتخاب کنید.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {queue.map((entry) => {
                    const p = productMap.get(entry.productId);
                    if (!p) return null;
                    return (
                      <div
                        key={entry.productId}
                        className="px-3 py-2 bg-[#FBFBF9] border border-[#EFEFEA] rounded-xl flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#171717] truncate block">
                            {p.title}
                          </span>
                          <span className="text-[11px] text-[#8A8A82] font-mono" dir="ltr">
                            کد: {p.code} · {p.barcode || p.code}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateQueueQty(entry.productId, entry.quantity - 1)}
                            className="w-7 h-7 rounded-lg border border-[#E5E5DF] bg-white hover:bg-[#EFEFEA] flex items-center justify-center"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={500}
                            value={entry.quantity}
                            onChange={(e) =>
                              updateQueueQty(entry.productId, Number(e.target.value) || 1)
                            }
                            className="w-14 text-center py-1 border border-[#E5E5DF] rounded-lg bg-white font-mono font-bold tabular-nums text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => updateQueueQty(entry.productId, entry.quantity + 1)}
                            className="w-7 h-7 rounded-lg border border-[#E5E5DF] bg-white hover:bg-[#EFEFEA] flex items-center justify-center"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => updateQueueQty(entry.productId, 0)}
                            className="p-1.5 text-[#8A8A82] hover:text-[#B91C1C] rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Live Roll Row-by-Row Preview (3-Across Visual Strips) */}
          {totalTagsCount > 0 && (
            <div className="bg-white border border-[#E5E5DF] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#171717]">
                  پیش‌نمایش واقعی ردیف‌های {toPersianDigits(safeCols)} تایی رول پرینتر
                </span>
                <span className="text-[#8A8A82] tabular-nums">
                  نمایش {toPersianDigits(Math.min(4, tagRows.length))} ردیف از{' '}
                  {toPersianDigits(tagRows.length)} ردیف
                </span>
              </div>

              <div className="space-y-2.5 bg-[#F7F7F5] p-3 rounded-xl border border-[#E5E5DF]">
                {tagRows.slice(0, 4).map((row, rIdx) => (
                  <div key={`preview-row-${rIdx}`} className="space-y-1">
                    <div className="text-[10px] font-mono text-[#8A8A82] tabular-nums">
                      ردیف {toPersianDigits(rIdx + 1)} ({toPersianDigits(row.length)} از{' '}
                      {toPersianDigits(safeCols)} برچسب)
                    </div>
                    <div
                      className="grid gap-2 bg-[#EFEFEA] p-2 rounded-xl border border-dashed border-[#D4D4CC]"
                      style={{
                        gridTemplateColumns: `repeat(${safeCols}, minmax(0, 1fr))`,
                      }}
                    >
                      {Array.from({ length: safeCols }).map((_, cIdx) => {
                        const tag = row[cIdx];
                        if (!tag) {
                          return (
                            <div
                              key={`empty-${rIdx}-${cIdx}`}
                              className="border border-dashed border-[#D4D4CC]/70 rounded-lg p-2 bg-white/40 flex items-center justify-center text-[10px] text-[#B8B8AF]"
                            >
                              خالی
                            </div>
                          );
                        }
                        return (
                          <div
                            key={tag.key}
                            className="border border-[#D4D4CC] rounded-lg p-1.5 bg-white flex flex-col items-center justify-between text-center gap-0.5 min-w-0"
                          >
                            {showStoreName && (
                              <div className="text-[9px] font-bold text-[#5C5C57] truncate w-full">
                                {storeTitle}
                              </div>
                            )}
                            <div className="text-[10.5px] font-bold text-[#171717] line-clamp-1 w-full">
                              {tag.product.title}
                            </div>
                            <BarcodeSvg
                              value={tag.barcode}
                              height={computedBarcodeHeight}
                              fontSize={8}
                              barWidth={isCompact3Up ? 1.0 : 1.2}
                            />
                            <div className="flex items-center justify-between w-full pt-0.5 text-[9.5px] tabular-nums gap-1">
                              {showCode ? (
                                <span className="font-mono font-bold text-[#5C5C57] truncate" dir="ltr">
                                  {tag.product.code}
                                </span>
                              ) : (
                                <span />
                              )}
                              {showPrice && (
                                <span className="font-extrabold text-[#171717] whitespace-nowrap">
                                  {formatCurrency(tag.product.salePrice, currency)}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Actual Hidden-on-Screen / Visible-on-Print Container */}
      <div id="garment-barcode-print-root" className="hidden print:block">
        {spec.isA4
          ? expandedTags.map((tag) => (
              <div key={`print-${tag.key}`} className="garment-tag-card">
                {showStoreName && (
                  <div
                    style={{
                      fontSize: '7.5pt',
                      fontWeight: 700,
                      width: '100%',
                      overflow: 'hidden',
                      whiteSpace: 'nowrap',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {storeTitle}
                  </div>
                )}
                <div
                  style={{
                    fontSize: '8pt',
                    fontWeight: 800,
                    width: '100%',
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {tag.product.title}
                </div>
                <BarcodeSvg value={tag.barcode} height={computedBarcodeHeight} fontSize={8} />
                <div
                  style={{
                    width: '100%',
                    display: 'flex',
                    justifyContent: showCode && showPrice ? 'space-between' : 'center',
                    alignItems: 'center',
                    fontSize: '8pt',
                    fontWeight: 800,
                  }}
                >
                  {showCode && (
                    <span style={{ fontSize: '6.8pt', fontFamily: 'monospace' }}>
                      {tag.product.code}
                    </span>
                  )}
                  {showPrice && <span>{formatCurrency(tag.product.salePrice, currency)}</span>}
                </div>
              </div>
            ))
          : tagRows.map((row, rIdx) => (
              <div key={`print-row-${rIdx}`} className="garment-tag-row">
                {row.map((tag) => (
                  <div key={`print-${tag.key}`} className="garment-tag-card">
                    {showStoreName && (
                      <div
                        style={{
                          fontSize: isCompact3Up ? '6pt' : '7.5pt',
                          fontWeight: 700,
                          width: '100%',
                          overflow: 'hidden',
                          whiteSpace: 'nowrap',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {storeTitle}
                      </div>
                    )}
                    <div
                      style={{
                        fontSize: isCompact3Up ? '6.8pt' : '8pt',
                        fontWeight: 800,
                        width: '100%',
                        overflow: 'hidden',
                        whiteSpace: 'nowrap',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {tag.product.title}
                    </div>
                    <BarcodeSvg
                      value={tag.barcode}
                      height={computedBarcodeHeight}
                      fontSize={isCompact3Up ? 7 : 8.5}
                      barWidth={isCompact3Up ? 0.95 : 1.2}
                    />
                    <div
                      style={{
                        width: '100%',
                        display: 'flex',
                        justifyContent: showCode && showPrice ? 'space-between' : 'center',
                        alignItems: 'center',
                        fontSize: isCompact3Up ? '6.5pt' : '8pt',
                        fontWeight: 800,
                      }}
                    >
                      {showCode && (
                        <span
                          style={{
                            fontSize: isCompact3Up ? '6pt' : '7pt',
                            fontFamily: 'monospace',
                          }}
                        >
                          {tag.product.code}
                        </span>
                      )}
                      {showPrice && (
                        <span>{formatCurrency(tag.product.salePrice, currency)}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ))}
      </div>
    </div>
  );

  if (isModal) {
    return (
      <div className="fixed inset-0 bg-[#171717]/45 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 z-50 overflow-hidden">
        <div className="bg-[#F7F7F5] rounded-2xl border border-[#E5E5DF] shadow-2xl w-full max-w-6xl max-h-[94dvh] flex flex-col overflow-hidden">
          <div className="px-5 py-3.5 bg-white border-b border-[#EFEFEA] flex items-center justify-between">
            <span className="font-bold text-sm text-[#171717]">
              چاپ اتیکت بارکد و قیمت لباس (رول ۳ تایی)
            </span>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-[#8A8A82] hover:text-[#171717] hover:bg-[#EFEFEA] rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
          <div className="p-4 overflow-y-auto flex-1">{content}</div>
        </div>
      </div>
    );
  }

  return content;
};
