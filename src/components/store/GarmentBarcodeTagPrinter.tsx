import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import JsBarcode from 'jsbarcode';
import { useAccounting } from '../../context/AccountingContext';
import { Product } from '../../types/accounting';
import { formatCurrency, toPersianDigits } from '../../utils/dateUtils';
import { generateGarmentBarcode } from '../../utils/productUnits';
import { matchesProductQuery } from '../../utils/productSearch';
import {
  GARMENT_TAG_LAYOUT_SPECS,
  TagLayoutMode,
  computeTagRollWidthMm,
  escapePrintHtml,
  getDefaultTagTypography,
  resolveTagPrintSettings,
} from '../../utils/garmentTagPresets';
import {
  exportGarmentTagsExactPdf,
  renderGarmentTagRowsPngDataUrls,
} from '../../utils/garmentTagPdf';
import { downloadWindowsPostekAutoSetupBat } from '../../utils/postekAutoSetup';
import { getApiUrl } from '../../utils/apiConfig';
import { getAuthHeaders } from '../../utils/authSessionStore';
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
  FileDown,
  Wand2,
  RotateCcw,
} from 'lucide-react';

export interface TagPrintQueueItem {
  productId: string;
  quantity: number;
}

interface GarmentBarcodeTagPrinterProps {
  initialItems?: TagPrintQueueItem[];
  isModal?: boolean;
  onClose?: () => void;
}

interface ExpandedTagEntry {
  key: string;
  title: string;
  code: string;
  barcode: string;
  salePrice: number;
}

function generateBarcodeSvgMarkup(
  value: string,
  options: {
    height: number;
    fontSize: number;
    barWidth: number;
    displayValue: boolean;
  }
): string {
  const clean = (value || '').trim();
  if (!clean || typeof document === 'undefined') return '';
  try {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    JsBarcode(svg, clean, {
      format: 'CODE128',
      width: options.barWidth,
      height: options.height,
      displayValue: options.displayValue,
      fontSize: options.fontSize,
      font: 'monospace',
      fontOptions: 'bold',
      textMargin: 1,
      margin: 0,
      background: 'transparent',
      lineColor: '#000000',
    });
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.style.width = '100%';
    svg.style.height = '100%';
    svg.style.display = 'block';
    svg.style.margin = '0 auto';
    return svg.outerHTML;
  } catch {
    return '';
  }
}

const BarcodeSvg: React.FC<{
  value: string;
  height?: number;
  fontSize?: number;
  barWidth?: number;
  displayValue?: boolean;
}> = ({ value, height = 24, fontSize = 9, barWidth = 1.15, displayValue = true }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        width: barWidth,
        height,
        displayValue,
        fontSize,
        font: 'monospace',
        fontOptions: 'bold',
        textMargin: 1,
        margin: 0,
        background: 'transparent',
        lineColor: '#000000',
      });
    } catch {
      // Fallback if unsupported characters exist
    }
  }, [value, height, fontSize, barWidth, displayValue]);

  return <svg ref={svgRef} className="max-w-full h-auto mx-auto block" />;
};

function hasDistinctSecondaryCode(productCode: string, barcode: string): boolean {
  const a = (productCode || '').trim().toLowerCase();
  const b = (barcode || '').trim().toLowerCase();
  return Boolean(a && b && a !== b);
}

export const GarmentBarcodeTagPrinter: React.FC<GarmentBarcodeTagPrinterProps> = ({
  initialItems,
  isModal = false,
  onClose,
}) => {
  const { products, settings, updateProduct, updateSettings } = useAccounting();
  const currency = settings.currency || 'تومان';
  const storePrint = settings.storePrint || {};
  // Independent label store title (separate from XP-80 receipt header)
  const storeTitle =
    storePrint.storeTitle || settings.companyName || 'فروشگاه پوشاک';

  const resolvedInit = useMemo(() => resolveTagPrintSettings(settings.storePrint), [settings.storePrint]);

  const [search, setSearch] = useState('');
  const [layout, setLayout] = useState<TagLayoutMode>(resolvedInit.presetMode);

  // Saved millimeter roll calibration (auto-loaded from Settings, defaults to POSTEK 3-across 32x20mm)
  const [colsPerRow, setColsPerRow] = useState<number>(resolvedInit.colsPerRow);
  const [labelWidthMm, setLabelWidthMm] = useState<number>(resolvedInit.labelWidthMm);
  const [labelHeightMm, setLabelHeightMm] = useState<number>(resolvedInit.labelHeightMm);
  const [gapXMm, setGapXMm] = useState<number>(resolvedInit.gapXMm);
  const [gapYMm, setGapYMm] = useState<number>(resolvedInit.gapYMm);
  const [marginXMm, setMarginXMm] = useState<number>(resolvedInit.marginXMm);
  const [offsetXMm, setOffsetXMm] = useState<number>(resolvedInit.offsetXMm);
  const [offsetYMm, setOffsetYMm] = useState<number>(resolvedInit.offsetYMm);
  // Full manual typography & internal spacing controls
  const [storeFontPt, setStoreFontPt] = useState<number>(resolvedInit.storeFontPt);
  const [titleFontPt, setTitleFontPt] = useState<number>(resolvedInit.titleFontPt);
  const [codeFontPt, setCodeFontPt] = useState<number>(resolvedInit.codeFontPt);
  const [priceFontPt, setPriceFontPt] = useState<number>(resolvedInit.priceFontPt);
  const [barcodeHeightMm, setBarcodeHeightMm] = useState<number>(resolvedInit.barcodeHeightMm);
  const [paddingXMm, setPaddingXMm] = useState<number>(resolvedInit.paddingXMm);
  const [paddingYMm, setPaddingYMm] = useState<number>(resolvedInit.paddingYMm);
  const [lineGapMm, setLineGapMm] = useState<number>(resolvedInit.lineGapMm);
  const [showCalibration, setShowCalibration] = useState(false);

  const [showStoreName, setShowStoreName] = useState<boolean>(resolvedInit.showStoreName);
  const [showTitle, setShowTitle] = useState<boolean>(resolvedInit.showTitle);
  const [showPrice, setShowPrice] = useState<boolean>(resolvedInit.showPrice);
  const [showCode, setShowCode] = useState<boolean>(resolvedInit.showCode);
  const [showProductCode, setShowProductCode] = useState<boolean>(resolvedInit.showProductCode);
  const [notice, setNotice] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isDirectPrinting, setIsDirectPrinting] = useState(false);
  const [directPrinter, setDirectPrinter] = useState<{
    mode: 'electron' | 'server_win32' | 'browser';
    name?: string;
  }>({ mode: 'browser' });

  useEffect(() => {
    let cancelled = false;
    const detectPrinter = async () => {
      try {
        if (window.electronAPI?.listPrinters && window.electronAPI?.printLabelSilent) {
          const res = await window.electronAPI.listPrinters();
          if (!cancelled && res?.ok && res.autoSelected) {
            setDirectPrinter({ mode: 'electron', name: res.autoSelected });
            return;
          }
        }
      } catch {
        // fall through to server spooler check
      }
      try {
        const res = await fetch(getApiUrl('/api/print/printers'), {
          headers: getAuthHeaders(),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data?.ok && data.available && data.autoSelected) {
          setDirectPrinter({ mode: 'server_win32', name: data.autoSelected });
        }
      } catch {
        // browser/PWA fallback mode
      }
    };
    void detectPrinter();
    return () => {
      cancelled = true;
    };
  }, []);

  const [queue, setQueue] = useState<TagPrintQueueItem[]>(() => {
    if (initialItems && initialItems.length > 0) {
      return initialItems.filter((item) => item.quantity > 0);
    }
    return [];
  });

  // Auto-sync whenever user updates barcode label settings in SettingsView
  useEffect(() => {
    setLayout(resolvedInit.presetMode);
    setColsPerRow(resolvedInit.colsPerRow);
    setLabelWidthMm(resolvedInit.labelWidthMm);
    setLabelHeightMm(resolvedInit.labelHeightMm);
    setGapXMm(resolvedInit.gapXMm);
    setGapYMm(resolvedInit.gapYMm);
    setMarginXMm(resolvedInit.marginXMm);
    setOffsetXMm(resolvedInit.offsetXMm);
    setOffsetYMm(resolvedInit.offsetYMm);
    setShowStoreName(resolvedInit.showStoreName);
    setShowTitle(resolvedInit.showTitle);
    setShowPrice(resolvedInit.showPrice);
    setShowCode(resolvedInit.showCode);
    setShowProductCode(resolvedInit.showProductCode);
    setStoreFontPt(resolvedInit.storeFontPt);
    setTitleFontPt(resolvedInit.titleFontPt);
    setCodeFontPt(resolvedInit.codeFontPt);
    setPriceFontPt(resolvedInit.priceFontPt);
    setBarcodeHeightMm(resolvedInit.barcodeHeightMm);
    setPaddingXMm(resolvedInit.paddingXMm);
    setPaddingYMm(resolvedInit.paddingYMm);
    setLineGapMm(resolvedInit.lineGapMm);
  }, [resolvedInit]);

  useEffect(() => {
    if (initialItems && initialItems.length > 0) {
      setQueue(initialItems.filter((item) => item.quantity > 0));
    }
  }, [initialItems]);

  const applyTypographyDefaultsForHeight = (hMm: number) => {
    const typo = getDefaultTagTypography(hMm);
    setStoreFontPt(typo.storeFontPt);
    setTitleFontPt(typo.titleFontPt);
    setCodeFontPt(typo.codeFontPt);
    setPriceFontPt(typo.priceFontPt);
    setBarcodeHeightMm(typo.barcodeHeightMm);
    setPaddingXMm(typo.paddingXMm);
    setPaddingYMm(typo.paddingYMm);
    setLineGapMm(typo.lineGapMm);
  };

  const handleSelectLayoutPreset = (nextLayout: TagLayoutMode) => {
    setLayout(nextLayout);
    const preset = GARMENT_TAG_LAYOUT_SPECS[nextLayout];
    setColsPerRow(preset.cols);
    setLabelWidthMm(preset.widthMm);
    setLabelHeightMm(preset.heightMm);
    setGapXMm(preset.gapXMm);
    setGapYMm(preset.gapYMm);
    setMarginXMm(preset.marginXMm);
    applyTypographyDefaultsForHeight(preset.heightMm);
  };

  const handleResetTypographyDefaults = () => {
    applyTypographyDefaultsForHeight(labelHeightMm);
    setOffsetXMm(0);
    setOffsetYMm(0);
    setShowStoreName(true);
    setShowTitle(true);
    setShowCode(true);
    setShowPrice(true);
    setShowProductCode(false);
  };

  const handleSnapTo2CmPreset = () => {
    const preset = GARMENT_TAG_LAYOUT_SPECS.thermal_3up_32x22;
    setLayout('thermal_3up_32x22');
    setColsPerRow(preset.cols);
    setLabelWidthMm(32);
    setLabelHeightMm(20);
    setGapXMm(2);
    setGapYMm(0);
    setMarginXMm(1.5);
    setOffsetXMm(0);
    setOffsetYMm(0);
    applyTypographyDefaultsForHeight(20);
    setShowStoreName(true);
    setShowTitle(true);
    setShowCode(true);
    setShowPrice(true);
    setShowProductCode(false);
  };

  const handleSaveRollCalibration = () => {
    updateSettings({
      storePrint: {
        ...(settings.storePrint || {}),
        tagPresetMode: layout,
        tagColsPerRow: colsPerRow,
        tagWidthMm: labelWidthMm,
        tagHeightMm: labelHeightMm,
        tagGapXMm: gapXMm,
        tagGapYMm: gapYMm,
        tagMarginXMm: marginXMm,
        tagOffsetXMm: offsetXMm,
        tagOffsetYMm: offsetYMm,
        tagShowStoreName: showStoreName,
        tagShowTitle: showTitle,
        tagShowPrice: showPrice,
        tagShowCode: showCode,
        tagShowProductCode: showProductCode,
        tagStoreFontPt: storeFontPt,
        tagTitleFontPt: titleFontPt,
        tagCodeFontPt: codeFontPt,
        tagPriceFontPt: priceFontPt,
        tagBarcodeHeightMm: barcodeHeightMm,
        tagPaddingXMm: paddingXMm,
        tagPaddingYMm: paddingYMm,
        tagLineGapMm: lineGapMm,
      },
    });
    setNotice('ابعاد، فونت‌ها و تنظیمات دستی POSTEK ذخیره شد.');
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

  const expandedTags = useMemo<ExpandedTagEntry[]>(() => {
    const tags: ExpandedTagEntry[] = [];
    queue.forEach((entry) => {
      const product = productMap.get(entry.productId);
      if (!product) return;
      const barcode = product.barcode?.trim() || product.code;
      for (let i = 0; i < entry.quantity; i += 1) {
        tags.push({
          key: `${product.id}-${i}`,
          title: product.title,
          code: product.code,
          barcode,
          salePrice: product.salePrice,
        });
      }
    });
    return tags;
  }, [queue, productMap]);

  const spec = GARMENT_TAG_LAYOUT_SPECS[layout];
  const safeCols = Math.max(1, Math.min(4, Math.round(colsPerRow) || 3));
  const totalTagsCount = expandedTags.length;

  const tagRows = useMemo(() => {
    const rows: ExpandedTagEntry[][] = [];
    for (let i = 0; i < expandedTags.length; i += safeCols) {
      rows.push(expandedTags.slice(i, i + safeCols));
    }
    return rows;
  }, [expandedTags, safeCols]);

  const totalRollWidthMm = computeTagRollWidthMm(safeCols, labelWidthMm, gapXMm, marginXMm);
  const rowPageHeightMm = spec.isA4
    ? 297
    : Number((labelHeightMm + Math.max(0, gapYMm)).toFixed(1));
  const isCompact3Up = !spec.isA4 && labelHeightMm <= 24;
  const ptToMm = 0.3528;
  const computedBarcodePreviewPx = Math.max(14, Math.min(48, Math.round(barcodeHeightMm * 3.2)));

  // Calculate safe barcode height using real Vazirmatn Persian glyph metrics (1.45x) so all 5 lines fit inside 20mm (2cm)
  const computeSafeBarcodeBoxMm = (hasFooter: boolean): number => {
    const innerH = Math.max(10, labelHeightMm - paddingYMm * 2);
    const estStoreH = showStoreName ? storeFontPt * ptToMm * 1.45 : 0;
    const estTitleH = showTitle ? titleFontPt * ptToMm * 1.45 : 0;
    const estCodeH = showCode ? codeFontPt * ptToMm * 1.25 : 0;
    const estFooterH = hasFooter ? priceFontPt * ptToMm * 1.48 : 0;
    const blocks =
      (showStoreName ? 1 : 0) +
      (showTitle ? 1 : 0) +
      1 +
      (showCode ? 1 : 0) +
      (hasFooter ? 1 : 0);
    const reserved = estStoreH + estTitleH + estCodeH + estFooterH + Math.max(0, blocks - 1) * lineGapMm;
    const maxAvail = Math.max(3.0, Number((innerH - reserved).toFixed(2)));
    return Math.max(3.0, Math.min(barcodeHeightMm, maxAvail));
  };

  const safePreviewBarcodeMm = computeSafeBarcodeBoxMm(showPrice);
  const estimatedContentHeightMm = Number(
    (
      paddingYMm * 2 +
      (showStoreName ? storeFontPt * ptToMm * 1.45 : 0) +
      (showTitle ? titleFontPt * ptToMm * 1.45 : 0) +
      safePreviewBarcodeMm +
      (showCode ? codeFontPt * ptToMm * 1.25 : 0) +
      (showPrice ? priceFontPt * ptToMm * 1.48 : 0) +
      Math.max(
        0,
        (showStoreName ? 1 : 0) +
          (showTitle ? 1 : 0) +
          1 +
          (showCode ? 1 : 0) +
          (showPrice ? 1 : 0) -
          1
      ) *
        lineGapMm
    ).toFixed(1)
  );
  const fitsInLabelHeight = estimatedContentHeightMm <= labelHeightMm + 0.1;

  const buildTagCardHtml = (tag: ExpandedTagEntry) => {
    const svgMarkup = generateBarcodeSvgMarkup(tag.barcode, {
      height: 24,
      fontSize: 8,
      barWidth: 1.0,
      displayValue: false,
    });
    const showSecondaryCode = showProductCode && hasDistinctSecondaryCode(tag.code, tag.barcode);
    const hasFooter = showPrice || showSecondaryCode;
    const priceText = formatCurrency(tag.salePrice, currency);
    const barcodeBoxH = computeSafeBarcodeBoxMm(hasFooter);

    return `
      <div class="tag-card">
        ${showStoreName ? `<div class="tag-store">${escapePrintHtml(storeTitle)}</div>` : ''}
        ${showTitle ? `<div class="tag-title">${escapePrintHtml(tag.title)}</div>` : ''}
        <div class="tag-barcode" style="height:${barcodeBoxH}mm">${svgMarkup}</div>
        ${showCode ? `<div class="tag-barcode-num" dir="ltr">${escapePrintHtml(tag.barcode)}</div>` : ''}
        ${
          hasFooter
            ? `<div class="tag-footer ${showPrice && showSecondaryCode ? 'between' : 'center'}">
                ${showSecondaryCode ? `<span class="tag-code" dir="ltr">${escapePrintHtml(tag.code)}</span>` : ''}
                ${showPrice ? `<span class="tag-price">${escapePrintHtml(priceText)}</span>` : ''}
              </div>`
            : ''
        }
      </div>
    `;
  };

  const buildPrintableHtml = (tagsToPrint: ExpandedTagEntry[]) => {
    const rowsToPrint: ExpandedTagEntry[][] = [];
    for (let i = 0; i < tagsToPrint.length; i += safeCols) {
      rowsToPrint.push(tagsToPrint.slice(i, i + safeCols));
    }

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const pageWidthCss = spec.isA4 ? '210mm' : `${totalRollWidthMm}mm`;
    const pageSizeCss = spec.isA4 ? 'A4 portrait' : `${totalRollWidthMm}mm ${rowPageHeightMm}mm`;
    const shiftTransform =
      offsetXMm !== 0 || offsetYMm !== 0
        ? `transform: translate(${offsetXMm}mm, ${offsetYMm}mm);`
        : '';
    const singleRollRow = !spec.isA4 && rowsToPrint.length === 1;

    const bodyHtml = spec.isA4
      ? `<div class="a4-sheet">${tagsToPrint.map((tag) => buildTagCardHtml(tag)).join('')}</div>`
      : rowsToPrint
          .map((row) => `<div class="tag-row">${row.map((tag) => buildTagCardHtml(tag)).join('')}</div>`)
          .join('');

    return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title></title>
  <link rel="stylesheet" href="${origin}/fonts/vazirmatn.css" />
  <style>
    @page {
      size: ${pageSizeCss};
      margin: 0mm !important;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: ${pageWidthCss};
      ${singleRollRow ? `height: ${rowPageHeightMm}mm; overflow: hidden;` : ''}
      background: #ffffff;
      color: #000000;
      font-family: 'Vazirmatn', 'Tahoma', sans-serif;
      display: block;
      vertical-align: top;
    }
    .a4-sheet {
      width: 210mm;
      padding: 6mm ${marginXMm}mm;
      display: grid;
      grid-template-columns: repeat(${safeCols}, ${labelWidthMm}mm);
      column-gap: ${gapXMm}mm;
      row-gap: ${Math.max(0, gapYMm)}mm;
      justify-content: center;
      align-content: start;
      ${shiftTransform}
    }
    .tag-row {
      position: relative;
      top: 0;
      left: 0;
      width: ${totalRollWidthMm}mm;
      height: ${rowPageHeightMm}mm;
      padding: 0 ${marginXMm}mm;
      display: grid;
      grid-template-columns: repeat(${safeCols}, ${labelWidthMm}mm);
      column-gap: ${gapXMm}mm;
      align-items: start;
      align-content: start;
      justify-items: stretch;
      margin: 0;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
      page-break-inside: avoid;
      break-inside: avoid;
      ${shiftTransform}
    }
    .tag-row:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .tag-card {
      width: ${labelWidthMm}mm;
      height: ${labelHeightMm}mm;
      padding: ${paddingYMm}mm ${paddingXMm}mm;
      border: ${spec.isA4 ? '0.25pt dashed #bbbbbb' : 'none'};
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      gap: ${lineGapMm}mm;
      text-align: center;
      background: #ffffff;
      overflow: hidden;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    /* Natural line heights with zero vertical height slicing so Persian glyphs and price NEVER clip */
    .tag-store {
      font-size: ${storeFontPt}pt;
      font-weight: 700;
      line-height: 1.2;
      flex-shrink: 0;
      max-width: 100%;
      width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: #000000;
    }
    .tag-title {
      font-size: ${titleFontPt}pt;
      font-weight: 800;
      line-height: 1.2;
      flex-shrink: 0;
      max-width: 100%;
      width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: #000000;
    }
    .tag-barcode {
      width: 100%;
      flex: 0 1 auto;
      min-height: 3mm;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      margin: 0;
      padding: 0;
    }
    .tag-barcode svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .tag-barcode-num {
      font-family: monospace;
      font-size: ${codeFontPt}pt;
      font-weight: 700;
      line-height: 1.15;
      flex-shrink: 0;
      width: 100%;
      white-space: nowrap;
      color: #000000;
      letter-spacing: 0.12mm;
    }
    .tag-footer {
      width: 100%;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      gap: 0.8mm;
      line-height: 1.22;
      overflow: visible;
    }
    .tag-footer.between {
      justify-content: space-between;
    }
    .tag-footer.center {
      justify-content: center;
    }
    .tag-code {
      font-family: monospace;
      font-size: ${Math.max(3.5, Number((codeFontPt * 0.9).toFixed(1)))}pt;
      font-weight: 700;
      color: #000000;
      white-space: nowrap;
    }
    .tag-price {
      font-size: ${priceFontPt}pt;
      font-weight: 900;
      color: #000000;
      white-space: nowrap;
      line-height: 1.22;
    }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;
  };

  const printTagsViaIframe = (tagsToPrint: ExpandedTagEntry[]) => {
    if (tagsToPrint.length === 0) return;
    const html = buildPrintableHtml(tagsToPrint);

    // Clean up any stale iframe from an earlier print job BEFORE creating a fresh one
    const staleFrame = document.getElementById('meh-label-print-iframe');
    if (staleFrame && staleFrame.parentNode) {
      staleFrame.parentNode.removeChild(staleFrame);
    }

    const iframe = document.createElement('iframe');
    iframe.id = 'meh-label-print-iframe';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.left = '-10000px';
    iframe.style.top = '0';
    iframe.style.width = spec.isA4 ? '210mm' : `${Math.max(110, totalRollWidthMm)}mm`;
    iframe.style.height = spec.isA4 ? '297mm' : `${Math.max(40, rowPageHeightMm * 2)}mm`;
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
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
        // Never remove iframe after 2.5s while Chrome Print Preview is still open!
        // Remove ONLY after afterprint fires (or a generous 5-minute safety fallback).
        win.addEventListener('afterprint', cleanup, { once: true });
        window.addEventListener('afterprint', cleanup, { once: true });
        setTimeout(cleanup, 300000);
        win.focus();
        win.print();
      } catch {
        cleanup();
      }
    };

    // Keep font wait short (<= 220ms) so Chromium never loses user-gesture activation
    const fontsReady = (doc as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
    if (fontsReady) {
      Promise.race([fontsReady, new Promise((resolve) => setTimeout(resolve, 220))])
        .then(() => requestAnimationFrame(triggerPrint))
        .catch(() => requestAnimationFrame(triggerPrint));
    } else {
      setTimeout(triggerPrint, 80);
    }
  };

  const printTagsSmart = async (tagsToPrint: ExpandedTagEntry[]) => {
    if (tagsToPrint.length === 0 || isDirectPrinting) return;

    // 1. Electron silent direct print (zero dialog, zero headers, exact mm size)
    if (directPrinter.mode === 'electron' && window.electronAPI?.printLabelSilent) {
      setIsDirectPrinting(true);
      try {
        const res = await window.electronAPI.printLabelSilent({
          html: buildPrintableHtml(tagsToPrint),
          widthMm: spec.isA4 ? 210 : totalRollWidthMm,
          heightMm: spec.isA4 ? 297 : rowPageHeightMm,
          printerName: directPrinter.name,
        });
        if (res?.ok) {
          setNotice(`ارسال مستقیم و بی‌وقفه به «${res.printerName || directPrinter.name || 'پرینتر'}» انجام شد.`);
          setTimeout(() => setNotice(null), 4000);
          return;
        }
      } catch {
        // fallback below
      } finally {
        setIsDirectPrinting(false);
      }
    }

    // 2. Local Windows Server Spooler direct print (zero dialog, zero headers, strictly Row 1)
    if (!spec.isA4 && directPrinter.mode === 'server_win32') {
      setIsDirectPrinting(true);
      try {
        const rowsPngDataUrls = await renderGarmentTagRowsPngDataUrls({
          tags: tagsToPrint,
          storeTitle,
          currency,
          isA4: false,
          colsPerRow: safeCols,
          labelWidthMm,
          labelHeightMm,
          gapXMm,
          gapYMm,
          marginXMm,
          offsetXMm,
          offsetYMm,
          showStoreName,
          showTitle,
          showPrice,
          showCode,
          showProductCode,
          storeFontPt,
          titleFontPt,
          codeFontPt,
          priceFontPt,
          barcodeHeightMm,
          paddingXMm,
          paddingYMm,
          lineGapMm,
          formatPrice: formatCurrency,
        });
        if (rowsPngDataUrls.length > 0) {
          const resp = await fetch(getApiUrl('/api/print/label-direct'), {
            method: 'POST',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              rowsPngDataUrls,
              widthMm: totalRollWidthMm,
              heightMm: rowPageHeightMm,
              printerName: directPrinter.name,
            }),
          });
          const data = await resp.json().catch(() => null);
          if (resp.ok && data?.ok) {
            setNotice(
              `چاپ مستقیم (${toPersianDigits(rowsPngDataUrls.length)} ردیف) روی «${data.printerName || directPrinter.name || 'پرینتر'}» از ردیف اول ارسال شد.`
            );
            setTimeout(() => setNotice(null), 4500);
            return;
          }
        }
      } catch {
        // fallback to browser iframe print
      } finally {
        setIsDirectPrinting(false);
      }
    }

    // 3. Browser / Remote Windows PWA fallback
    printTagsViaIframe(tagsToPrint);
  };

  const getSampleRowTags = (): ExpandedTagEntry[] =>
    expandedTags.length > 0
      ? expandedTags.slice(0, safeCols)
      : Array.from({ length: safeCols }).map((_, idx) => ({
          key: `test-${idx}`,
          title: 'تست تراز لیبل بارکد',
          code: '00401078',
          barcode: '00401078',
          salePrice: 12000000,
        }));

  const handlePrint = () => {
    if (totalTagsCount === 0) return;
    void printTagsSmart(expandedTags);
  };

  const handlePrintTestRow = () => {
    void printTagsSmart(getSampleRowTags());
  };

  const handleDownloadAutoSetup = () => {
    downloadWindowsPostekAutoSetupBat({
      widthMm: spec.isA4 ? 210 : totalRollWidthMm,
      heightMm: spec.isA4 ? 297 : rowPageHeightMm,
      printerHint: 'POSTEK',
    });
    setNotice(
      `فایل تنظیم خودکار (${toPersianDigits(totalRollWidthMm)}×${toPersianDigits(rowPageHeightMm)}mm) دانلود شد. روی آن دوبار کلیک کنید تا پرینتر POSTEK و تنظیمات چاپ Chrome/Edge/PWA برای همیشه خودکار قفل شوند.`
    );
    setTimeout(() => setNotice(null), 7000);
  };

  const handleExportPdf = async (tagsToExport: ExpandedTagEntry[], isTest = false) => {
    if (tagsToExport.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const ok = await exportGarmentTagsExactPdf({
        tags: tagsToExport,
        storeTitle,
        currency,
        isA4: spec.isA4,
        colsPerRow: safeCols,
        labelWidthMm,
        labelHeightMm,
        gapXMm,
        gapYMm,
        marginXMm,
        offsetXMm,
        offsetYMm,
        showStoreName,
        showTitle,
        showPrice,
        showCode,
        showProductCode,
        storeFontPt,
        titleFontPt,
        codeFontPt,
        priceFontPt,
        barcodeHeightMm,
        paddingXMm,
        paddingYMm,
        lineGapMm,
        formatPrice: formatCurrency,
        fileName: isTest
          ? `test_row1_${safeCols}up_${labelWidthMm}x${labelHeightMm}mm.pdf`
          : undefined,
      });
      if (ok) {
        setNotice(
          spec.isA4
            ? 'فایل PDF دقیق A4 بدون هیچ متن اضافه‌ای دانلود شد.'
            : `فایل PDF دقیق با ابعاد واقعی ${toPersianDigits(totalRollWidthMm)}×${toPersianDigits(rowPageHeightMm)}mm (شروع از اولین ردیف، بدون هدر و آدرس سایت) دانلود شد.`
        );
        setTimeout(() => setNotice(null), 5000);
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  const content = (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-white border border-[#E5E5DF] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#171717] flex items-center gap-2">
            <Tag className="w-4 h-4 text-[#0F5C52]" />
            <span>چاپ اتیکت بارکد و قیمت پوشاک (رول ۳ تایی POSTEK و A4)</span>
          </h2>
          <p className="text-xs text-[#5C5C57] mt-0.5 tabular-nums">
            چیدمان فعال: هر ردیف {toPersianDigits(safeCols)} بارکد · ابعاد هر لیبل{' '}
            {toPersianDigits(labelWidthMm)}×{toPersianDigits(labelHeightMm)}mm (عرض کل رول:{' '}
            {toPersianDigits(totalRollWidthMm)}mm) · بدون متن سایت و حاشیه اضافی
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
            <span>{showCalibration ? 'بستن تنظیمات لیبل' : 'تنظیمات لیبل (mm)'}</span>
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
            disabled={totalTagsCount === 0 || isExportingPdf}
            onClick={() => void handleExportPdf(expandedTags, false)}
            className="px-3.5 py-2 bg-[#ECF5F3] hover:bg-[#DCEEE9] disabled:opacity-45 border border-[#0F5C52]/30 text-[#0F5C52] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            <span>{isExportingPdf ? 'در حال ساخت...' : 'PDF دقیق (بدون هدر)'}</span>
          </button>
          <button
            type="button"
            disabled={totalTagsCount === 0}
            onClick={handlePrint}
            className="px-4 py-2 bg-[#0F5C52] hover:bg-[#0B463E] disabled:opacity-45 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span className="tabular-nums">
              چاپ مستقیم ({toPersianDigits(totalTagsCount)} اتیکت · {toPersianDigits(tagRows.length)} ردیف)
            </span>
          </button>
        </div>
      </div>

      {/* Collapsible Full Manual POSTEK Calibration & Font Designer Panel (Hidden by default) */}
      {showCalibration && (
        <div className="bg-white border border-[#0F5C52]/30 rounded-2xl p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <div className="text-xs font-bold text-[#171717] flex flex-wrap items-center gap-2">
                <span>تنظیمات دستی کامل لیبل POSTEK (ابعاد رول، فونت‌ها، ارتفاع بارکد و فاصله‌ها)</span>
                <span
                  className={`text-[11px] font-mono px-2 py-0.5 rounded-lg border tabular-nums ${
                    fitsInLabelHeight
                      ? 'bg-[#ECF5F3] border-[#C6E2DC] text-[#0F5C52]'
                      : 'bg-[#FEF3C7] border-[#F59E0B]/40 text-[#92400E]'
                  }`}
                >
                  ارتفاع محتوا: {toPersianDigits(estimatedContentHeightMm)}mm از {toPersianDigits(labelHeightMm)}mm{' '}
                  {fitsInLabelHeight ? '✓ کامل جا می‌شود' : '— فونت یا بارکد را کمی کمتر کنید'}
                </span>
              </div>
              <div className="text-[11px] text-[#5C5C57]">
                همه اعداد زنده در پیش‌نمایش و چاپ اعمال می‌شوند؛ پس از رسیدن به نتیجه دلخواه دکمه ذخیره را بزنید.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleSnapTo2CmPreset}
                className="px-2.5 py-1.5 bg-[#ECF5F3] hover:bg-[#DCEEE9] border border-[#0F5C52]/40 text-[#0F5C52] rounded-xl text-xs font-bold whitespace-nowrap transition"
              >
                قفل ۲ سانت (۳۲×۲۰mm)
              </button>
              <button
                type="button"
                onClick={handleResetTypographyDefaults}
                className="px-2.5 py-1.5 bg-[#F7F7F5] hover:bg-[#EFEFEA] border border-[#E5E5DF] text-[#5C5C57] rounded-xl text-xs font-semibold flex items-center gap-1 whitespace-nowrap transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>بازنشانی پیش‌فرض</span>
              </button>
              <button
                type="button"
                disabled={isExportingPdf}
                onClick={() => void handleExportPdf(getSampleRowTags(), true)}
                className="px-2.5 py-1.5 bg-[#ECF5F3] hover:bg-[#DCEEE9] border border-[#0F5C52]/30 text-[#0F5C52] rounded-xl text-xs font-semibold flex items-center gap-1 whitespace-nowrap transition"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>تست PDF</span>
              </button>
              <button
                type="button"
                onClick={handlePrintTestRow}
                className="px-2.5 py-1.5 bg-[#F7F7F5] hover:bg-[#EFEFEA] border border-[#E5E5DF] text-[#171717] rounded-xl text-xs font-semibold flex items-center gap-1 whitespace-nowrap transition"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>چاپ تست ۱ ردیف</span>
              </button>
              <button
                type="button"
                onClick={handleSaveRollCalibration}
                className="px-3.5 py-1.5 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <Save className="w-3.5 h-3.5" />
                <span>ذخیره دائم POSTEK</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCalibration(false)}
                title="بستن پنل تنظیمات لیبل"
                className="px-2.5 py-1.5 bg-[#F7F7F5] hover:bg-[#EFEFEA] border border-[#D4D4CC] text-[#5C5C57] hover:text-[#171717] rounded-xl text-xs font-semibold flex items-center gap-1 whitespace-nowrap transition"
              >
                <X className="w-3.5 h-3.5" />
                <span>بستن</span>
              </button>
            </div>
          </div>

          {/* Compact Auto-Setup & Direct Printer Status Strip (Inside collapsible settings) */}
          <div className="px-3 py-2 bg-[#FBFBF9] border border-[#E5E5DF] rounded-xl text-[11px] text-[#5C5C57] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-0.5 leading-relaxed">
              {directPrinter.mode !== 'browser' ? (
                <div className="text-[#0F5C52] font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    چاپ مستقیم خودکار فعال است: <span dir="ltr" className="font-mono">{directPrinter.name}</span> (بدون هدر، بدون پنجره چاپ، دقیقاً از ردیف اول)
                  </span>
                </div>
              ) : (
                <span>
                  در حالت <strong className="text-[#171717]">PWA ویندوز / مرورگر</strong>، برای تنظیم یک‌باره ابعاد <strong className="text-[#171717]" dir="ltr">{totalRollWidthMm}×{rowPageHeightMm}mm</strong> و حذف هدر/آدرس سایت فایل <strong className="text-[#0F5C52]">تنظیم خودکار POSTEK و PWA</strong> را اجرا کنید.
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!spec.isA4 && (
                <button
                  type="button"
                  onClick={handleDownloadAutoSetup}
                  className="px-3 py-1.5 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition whitespace-nowrap"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>تنظیم خودکار POSTEK و PWA</span>
                </button>
              )}
              <span className="font-mono text-[#0F5C52] font-bold tabular-nums" dir="ltr">
                {spec.isA4 ? 'A4 Portrait' : `${totalRollWidthMm}×${rowPageHeightMm}mm`}
              </span>
            </div>
          </div>

          {/* Row 1: Roll & Sticker Physical Dimensions (mm) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-[#0F5C52]">
              ۱. ابعاد فیزیکی رول و جایگاه لیبل (میلی‌متر)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs tabular-nums">
              <div>
                <label className="ledger-label mb-1">تعداد در ردیف</label>
                <select
                  value={colsPerRow}
                  onChange={(e) => setColsPerRow(Number(e.target.value))}
                  className="ledger-input py-1.5 text-xs font-bold"
                >
                  <option value={3}>۳ تایی</option>
                  <option value={2}>۲ تایی</option>
                  <option value={1}>تکی</option>
                  <option value={4}>۴ تایی</option>
                </select>
              </div>
              <div>
                <label className="ledger-label mb-1">عرض لیبل (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  min={18}
                  max={120}
                  dir="ltr"
                  value={labelWidthMm}
                  onChange={(e) => setLabelWidthMm(Math.max(18, Number(e.target.value) || 32))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
              <div>
                <label className="ledger-label mb-1">ارتفاع لیبل (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  min={12}
                  max={100}
                  dir="ltr"
                  value={labelHeightMm}
                  onChange={(e) => setLabelHeightMm(Math.max(12, Number(e.target.value) || 20))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
              <div>
                <label className="ledger-label mb-1">فاصله افقی (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={20}
                  dir="ltr"
                  value={gapXMm}
                  onChange={(e) => setGapXMm(Math.max(0, Number(e.target.value) || 0))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
              <div>
                <label className="ledger-label mb-1">فاصله عمودی (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={20}
                  dir="ltr"
                  value={gapYMm}
                  onChange={(e) => setGapYMm(Math.max(0, Number(e.target.value) || 0))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
              <div>
                <label className="ledger-label mb-1">حاشیه کنار رول</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={20}
                  dir="ltr"
                  value={marginXMm}
                  onChange={(e) => setMarginXMm(Math.max(0, Number(e.target.value) || 0))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
              <div>
                <label className="ledger-label mb-1">جابجایی X (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  min={-15}
                  max={15}
                  dir="ltr"
                  value={offsetXMm}
                  onChange={(e) => setOffsetXMm(Math.max(-15, Math.min(15, Number(e.target.value) || 0)))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
              <div>
                <label className="ledger-label mb-1">جابجایی Y (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  min={-15}
                  max={15}
                  dir="ltr"
                  value={offsetYMm}
                  onChange={(e) => setOffsetYMm(Math.max(-15, Math.min(15, Number(e.target.value) || 0)))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
            </div>
          </div>

          {/* Row 2: Manual Typography, Barcode Height & Internal Padding */}
          <div className="space-y-1.5 pt-2.5 border-t border-[#EFEFEA]">
            <div className="text-[11px] font-bold text-[#0F5C52]">
              ۲. تنظیم دستی فونت‌ها، ارتفاع بارکد و فاصله خطوط داخل هر لیبل
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs tabular-nums">
              <div>
                <label className="ledger-label mb-1">فونت فروشگاه (pt)</label>
                <input
                  type="number"
                  step="0.5"
                  min={3.5}
                  max={16}
                  dir="ltr"
                  value={storeFontPt}
                  onChange={(e) => setStoreFontPt(Math.max(3.5, Math.min(16, Number(e.target.value) || 5)))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
              <div>
                <label className="ledger-label mb-1">فونت نام کالا (pt)</label>
                <input
                  type="number"
                  step="0.5"
                  min={3.5}
                  max={18}
                  dir="ltr"
                  value={titleFontPt}
                  onChange={(e) => setTitleFontPt(Math.max(3.5, Math.min(18, Number(e.target.value) || 5.5)))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
              <div>
                <label className="ledger-label mb-1">ارتفاع بارکد (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  min={3}
                  max={25}
                  dir="ltr"
                  value={barcodeHeightMm}
                  onChange={(e) => setBarcodeHeightMm(Math.max(3, Math.min(25, Number(e.target.value) || 6)))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
              <div>
                <label className="ledger-label mb-1">فونت کد بارکد (pt)</label>
                <input
                  type="number"
                  step="0.5"
                  min={3.5}
                  max={14}
                  dir="ltr"
                  value={codeFontPt}
                  onChange={(e) => setCodeFontPt(Math.max(3.5, Math.min(14, Number(e.target.value) || 5)))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
              <div>
                <label className="ledger-label mb-1">فونت مبلغ/قیمت (pt)</label>
                <input
                  type="number"
                  step="0.5"
                  min={4}
                  max={18}
                  dir="ltr"
                  value={priceFontPt}
                  onChange={(e) => setPriceFontPt(Math.max(4, Math.min(18, Number(e.target.value) || 6)))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
              <div>
                <label className="ledger-label mb-1">فاصله چپ/راست (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={10}
                  dir="ltr"
                  value={paddingXMm}
                  onChange={(e) => setPaddingXMm(Math.max(0, Math.min(10, Number(e.target.value) || 0)))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
              <div>
                <label className="ledger-label mb-1">فاصله بالا/پایین (mm)</label>
                <input
                  type="number"
                  step="0.2"
                  min={0}
                  max={8}
                  dir="ltr"
                  value={paddingYMm}
                  onChange={(e) => setPaddingYMm(Math.max(0, Math.min(8, Number(e.target.value) || 0)))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
              <div>
                <label className="ledger-label mb-1">فاصله خطوط (mm)</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={4}
                  dir="ltr"
                  value={lineGapMm}
                  onChange={(e) => setLineGapMm(Math.max(0, Math.min(4, Number(e.target.value) || 0)))}
                  className="ledger-input py-1.5 text-xs text-center font-mono font-bold"
                />
              </div>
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
                        onClick={() => addToQueue(product, safeCols)}
                        title={`افزودن ۱ ردیف کامل (${toPersianDigits(safeCols)} عدد)`}
                        className="px-2 py-1.5 bg-[#F7F7F5] hover:bg-[#EFEFEA] border border-[#E5E5DF] text-[#5C5C57] rounded-lg text-[11px] font-semibold tabular-nums transition whitespace-nowrap"
                      >
                        +{toPersianDigits(safeCols)}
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

        {/* Right: Print Queue + Layout Options + Live Roll Preview */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-[#E5E5DF] rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="ledger-label">الگوی کاغذ و رول چاپ اتیکت</label>
                <select
                  value={layout}
                  onChange={(e) => handleSelectLayoutPreset(e.target.value as TagLayoutMode)}
                  className="ledger-input py-2 text-xs font-semibold"
                >
                  {(Object.keys(GARMENT_TAG_LAYOUT_SPECS) as TagLayoutMode[]).map((key) => (
                    <option key={key} value={key}>
                      {GARMENT_TAG_LAYOUT_SPECS[key].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-end gap-3 pb-1">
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
                    checked={showTitle}
                    onChange={(e) => setShowTitle(e.target.checked)}
                    className="accent-[#0F5C52]"
                  />
                  <span>نام کالا</span>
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
                <label className="flex items-center gap-1.5 text-xs text-[#171717] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showProductCode}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setShowProductCode(next);
                      if (!showCalibration) {
                        updateSettings({
                          storePrint: {
                            ...(settings.storePrint || {}),
                            tagShowProductCode: next,
                          },
                        });
                      }
                    }}
                    className="accent-[#0F5C52]"
                  />
                  <span>کد کالا (CL)</span>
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
                    const barcodeVal = p.barcode?.trim() || p.code;
                    const distinct = hasDistinctSecondaryCode(p.code, barcodeVal);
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
                            {distinct ? `${p.code} · ${barcodeVal}` : barcodeVal}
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

          {/* Live Roll Row-by-Row Preview */}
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
                        const showSecondaryCode =
                          showProductCode && hasDistinctSecondaryCode(tag.code, tag.barcode);
                        return (
                          <div
                            key={tag.key}
                            className="border border-[#D4D4CC] rounded-lg p-1.5 bg-white flex flex-col items-center justify-center text-center min-w-0"
                            style={{ gap: `${Math.max(1, lineGapMm * 3)}px` }}
                          >
                            {showStoreName && (
                              <div
                                className="font-bold text-[#171717] truncate w-full leading-tight"
                                style={{ fontSize: `${Math.max(7, storeFontPt * 1.45)}px` }}
                              >
                                {storeTitle}
                              </div>
                            )}
                            {showTitle && (
                              <div
                                className="font-extrabold text-[#171717] line-clamp-1 w-full leading-tight"
                                style={{ fontSize: `${Math.max(7.5, titleFontPt * 1.45)}px` }}
                              >
                                {tag.title}
                              </div>
                            )}
                            <div className="w-full px-1">
                              <BarcodeSvg
                                value={tag.barcode}
                                height={computedBarcodePreviewPx}
                                fontSize={8}
                                barWidth={isCompact3Up ? 1.0 : 1.15}
                                displayValue={false}
                              />
                            </div>
                            {showCode && (
                              <div
                                className="font-mono font-bold text-[#171717] leading-tight tracking-wide"
                                style={{ fontSize: `${Math.max(7, codeFontPt * 1.4)}px` }}
                                dir="ltr"
                              >
                                {tag.barcode}
                              </div>
                            )}
                            {(showPrice || showSecondaryCode) && (
                              <div
                                className={`flex items-center w-full tabular-nums gap-1 leading-tight ${
                                  showPrice && showSecondaryCode
                                    ? 'justify-between'
                                    : 'justify-center'
                                }`}
                                style={{ fontSize: `${Math.max(8, priceFontPt * 1.45)}px` }}
                              >
                                {showSecondaryCode && (
                                  <span
                                    className="font-mono font-bold text-[#5C5C57] truncate"
                                    dir="ltr"
                                  >
                                    {tag.code}
                                  </span>
                                )}
                                {showPrice && (
                                  <span className="font-extrabold text-[#171717] whitespace-nowrap">
                                    {formatCurrency(tag.salePrice, currency)}
                                  </span>
                                )}
                              </div>
                            )}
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
    </div>
  );

  if (isModal) {
    const modalContent = (
      <div
        dir="rtl"
        className="fixed inset-0 bg-[#171717]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center pt-[max(0.75rem,env(safe-area-inset-top))] px-0 pb-0 sm:p-4 z-[100] overflow-hidden"
      >
        <div className="bg-[#F7F7F5] rounded-t-2xl sm:rounded-2xl border border-[#E5E5DF] shadow-2xl w-full max-w-6xl max-h-full sm:max-h-[94dvh] flex flex-col overflow-hidden">
          <div className="px-5 py-3.5 bg-white border-b border-[#EFEFEA] flex items-center justify-between shrink-0">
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
          <div className="p-4 overflow-y-auto flex-1 min-h-0">{content}</div>
        </div>
      </div>
    );
    if (typeof document !== 'undefined') {
      return createPortal(modalContent, document.body);
    }
    return modalContent;
  }

  return content;
};
