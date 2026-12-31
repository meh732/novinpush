import jsPDF from 'jspdf';
import JsBarcode from 'jsbarcode';

export interface ExactTagPdfItem {
  title: string;
  code: string;
  barcode: string;
  salePrice: number;
}

export interface ExactTagPdfOptions {
  tags: ExactTagPdfItem[];
  storeTitle: string;
  currency: string;
  isA4: boolean;
  colsPerRow: number;
  labelWidthMm: number;
  labelHeightMm: number;
  gapXMm: number;
  gapYMm: number;
  marginXMm: number;
  offsetXMm: number;
  offsetYMm: number;
  showStoreName: boolean;
  showPrice: boolean;
  showCode: boolean;
  formatPrice: (amount: number, currency: string) => string;
  fileName?: string;
}

function hasDistinctSecondaryCode(productCode: string, barcode: string): boolean {
  const a = (productCode || '').trim().toLowerCase();
  const b = (barcode || '').trim().toLowerCase();
  return Boolean(a && b && a !== b);
}

/**
 * Renders a single line of RTL Persian text onto a high-DPI offscreen canvas
 * using the bundled offline Vazirmatn font so jsPDF prints crisp, properly
 * shaped Persian letters without needing external CDN fonts.
 */
function renderTextLineDataUrl(
  text: string,
  opts: {
    widthMm: number;
    heightMm: number;
    fontSizeMm: number;
    fontWeight?: string;
    fontFamily?: string;
    color?: string;
    align?: CanvasTextAlign;
    direction?: 'rtl' | 'ltr';
  }
): string | null {
  const clean = (text || '').trim();
  if (!clean || typeof document === 'undefined') return null;

  // ~305 DPI (12 px per mm) for razor-sharp output on 203/300dpi thermal heads
  const pxPerMm = 12;
  const wPx = Math.max(16, Math.round(opts.widthMm * pxPerMm));
  const hPx = Math.max(10, Math.round(opts.heightMm * pxPerMm));
  const fontPx = Math.max(8, opts.fontSizeMm * pxPerMm);

  const canvas = document.createElement('canvas');
  canvas.width = wPx;
  canvas.height = hPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, wPx, hPx);
  ctx.direction = opts.direction || 'rtl';
  ctx.fillStyle = opts.color || '#000000';
  ctx.textBaseline = 'middle';
  const weight = opts.fontWeight || '700';
  const family = opts.fontFamily || "'Vazirmatn', 'Tahoma', sans-serif";
  ctx.font = `${weight} ${fontPx}px ${family}`;

  // Auto-shrink font slightly if a long product title exceeds the sticker width
  const maxTextWidth = wPx - 4;
  let measured = ctx.measureText(clean).width;
  let activeFontPx = fontPx;
  while (measured > maxTextWidth && activeFontPx > fontPx * 0.62) {
    activeFontPx -= 0.8;
    ctx.font = `${weight} ${activeFontPx}px ${family}`;
    measured = ctx.measureText(clean).width;
  }

  const align = opts.align || 'center';
  ctx.textAlign = align;
  let x = wPx / 2;
  if (align === 'left') x = 2;
  if (align === 'right') x = wPx - 2;

  ctx.fillText(clean, x, hPx / 2 + 0.5, maxTextWidth);
  return canvas.toDataURL('image/png');
}

/**
 * Draws a crisp VECTOR CODE128 barcode directly onto jsPDF as pure black
 * rectangles so 203dpi POSTEK thermal heads print sharp edges with zero blur.
 */
function drawVectorBarcode(
  pdf: jsPDF,
  value: string,
  xMm: number,
  yMm: number,
  maxWidthMm: number,
  heightMm: number
): boolean {
  const clean = (value || '').trim();
  if (!clean || typeof document === 'undefined') return false;

  try {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    JsBarcode(svg, clean, {
      format: 'CODE128',
      width: 1,
      height: 100,
      displayValue: false,
      margin: 0,
      background: 'transparent',
      lineColor: '#000000',
    });

    const viewBoxAttr = svg.getAttribute('viewBox') || '';
    const vbParts = viewBoxAttr.split(/\s+/).map(Number);
    const totalW =
      vbParts.length === 4 && vbParts[2] > 0
        ? vbParts[2]
        : Number(svg.getAttribute('width')) || 0;
    if (totalW <= 0) return false;

    const rects = Array.from(svg.querySelectorAll('rect'));
    if (rects.length === 0) return false;

    // Fit tightly inside maxWidthMm while keeping balanced left/right quiet zones
    const scaleX = maxWidthMm / totalW;
    const drawStartX = xMm;

    pdf.setFillColor(0, 0, 0);
    for (const r of rects) {
      const rx = Number(r.getAttribute('x')) || 0;
      const rw = Number(r.getAttribute('width')) || 0;
      // Ignore full-canvas background rect if JsBarcode inserts one
      if (rw <= 0 || rw >= totalW * 0.99) continue;
      pdf.rect(drawStartX + rx * scaleX, yMm, rw * scaleX, heightMm, 'F');
    }
    return true;
  } catch {
    return false;
  }
}

export async function exportGarmentTagsExactPdf(
  options: ExactTagPdfOptions
): Promise<boolean> {
  const {
    tags,
    storeTitle,
    currency,
    isA4,
    colsPerRow,
    labelWidthMm,
    labelHeightMm,
    gapXMm,
    gapYMm,
    marginXMm,
    offsetXMm,
    offsetYMm,
    showStoreName,
    showPrice,
    showCode,
    formatPrice,
    fileName,
  } = options;

  if (!tags || tags.length === 0) return false;

  // Ensure bundled offline Vazirmatn font is loaded before rendering to canvas
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 600)),
      ]);
    } catch {
      // Proceed even if font readiness promise rejects
    }
  }

  const safeCols = Math.max(1, Math.min(4, Math.round(colsPerRow) || 3));
  const totalRollWidthMm = Number(
    (safeCols * labelWidthMm + Math.max(0, safeCols - 1) * gapXMm + marginXMm * 2).toFixed(1)
  );
  const rowPageHeightMm = isA4
    ? 297
    : Number((labelHeightMm + Math.max(0, gapYMm)).toFixed(1));

  const pageW = isA4 ? 210 : totalRollWidthMm;
  const pageH = isA4 ? 297 : rowPageHeightMm;
  const orientation: 'p' | 'l' = pageW > pageH ? 'l' : 'p';

  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: [pageW, pageH],
    compress: true,
  });

  // Explicit helper to paint one single sticker strictly within [x, y, labelWidthMm, labelHeightMm]
  const drawSticker = (tag: ExactTagPdfItem, cellX: number, cellY: number) => {
    const isCompact = !isA4 && labelHeightMm <= 24;
    const padX = isCompact ? Math.max(1.8, labelWidthMm * 0.065) : Math.max(2.2, labelWidthMm * 0.06);
    const padY = isCompact ? 0.9 : 1.3;
    const innerW = Math.max(12, labelWidthMm - padX * 2);
    const innerH = Math.max(10, labelHeightMm - padY * 2);
    const innerX = cellX + padX;
    const innerY = cellY + padY;

    if (isA4) {
      pdf.setDrawColor(190, 190, 190);
      pdf.setLineWidth(0.15);
      pdf.setLineDashPattern([1, 1], 0);
      pdf.rect(cellX, cellY, labelWidthMm, labelHeightMm);
      pdf.setLineDashPattern([], 0);
    }

    const showSecondary = showCode && hasDistinctSecondaryCode(tag.code, tag.barcode);

    // Exact vertical millimeter budget so NO element ever spills onto the next sticker row
    const gap = isCompact ? 0.3 : 0.45;
    const storeH = showStoreName ? (isCompact ? 2.0 : 2.6) : 0;
    const titleH = isCompact ? 2.4 : 3.2;
    const codeNumH = showCode ? (isCompact ? 2.0 : 2.5) : 0;
    const footerH = showPrice || showSecondary ? (isCompact ? 2.3 : 3.1) : 0;

    const visibleBlocks =
      (showStoreName ? 1 : 0) +
      1 + // title
      1 + // barcode
      (showCode ? 1 : 0) +
      (showPrice || showSecondary ? 1 : 0);
    const totalGaps = Math.max(0, visibleBlocks - 1) * gap;
    const reservedTextH = storeH + titleH + codeNumH + footerH + totalGaps;
    const barcodeH = Math.max(4.5, Math.min(isCompact ? 11 : 16, innerH - reservedTextH));

    const actualTotalH = reservedTextH + barcodeH;
    let cursorY = innerY + Math.max(0, (innerH - actualTotalH) / 2);

    if (showStoreName && storeTitle.trim()) {
      const url = renderTextLineDataUrl(storeTitle, {
        widthMm: innerW,
        heightMm: storeH,
        fontSizeMm: isCompact ? 1.65 : 2.2,
        fontWeight: '700',
        color: '#222222',
      });
      if (url) {
        pdf.addImage(url, 'PNG', innerX, cursorY, innerW, storeH);
      }
      cursorY += storeH + gap;
    }

    if (tag.title.trim()) {
      const url = renderTextLineDataUrl(tag.title, {
        widthMm: innerW,
        heightMm: titleH,
        fontSizeMm: isCompact ? 1.95 : 2.6,
        fontWeight: '800',
        color: '#000000',
      });
      if (url) {
        pdf.addImage(url, 'PNG', innerX, cursorY, innerW, titleH);
      }
      cursorY += titleH + gap;
    }

    drawVectorBarcode(pdf, tag.barcode, innerX, cursorY, innerW, barcodeH);
    cursorY += barcodeH + gap;

    if (showCode && tag.barcode.trim()) {
      const url = renderTextLineDataUrl(tag.barcode.trim(), {
        widthMm: innerW,
        heightMm: codeNumH,
        fontSizeMm: isCompact ? 1.75 : 2.2,
        fontWeight: '700',
        fontFamily: 'monospace',
        color: '#000000',
        direction: 'ltr',
      });
      if (url) {
        pdf.addImage(url, 'PNG', innerX, cursorY, innerW, codeNumH);
      }
      cursorY += codeNumH + gap;
    }

    if (showPrice || showSecondary) {
      const priceText = showPrice ? formatPrice(tag.salePrice, currency) : '';
      if (showPrice && showSecondary) {
        const leftUrl = renderTextLineDataUrl(tag.code, {
          widthMm: innerW * 0.36,
          heightMm: footerH,
          fontSizeMm: isCompact ? 1.5 : 2.0,
          fontWeight: '700',
          fontFamily: 'monospace',
          color: '#222222',
          align: 'left',
          direction: 'ltr',
        });
        const rightUrl = renderTextLineDataUrl(priceText, {
          widthMm: innerW * 0.62,
          heightMm: footerH,
          fontSizeMm: isCompact ? 1.9 : 2.5,
          fontWeight: '800',
          color: '#000000',
          align: 'right',
          direction: 'rtl',
        });
        if (leftUrl) pdf.addImage(leftUrl, 'PNG', innerX, cursorY, innerW * 0.36, footerH);
        if (rightUrl) pdf.addImage(rightUrl, 'PNG', innerX + innerW * 0.38, cursorY, innerW * 0.62, footerH);
      } else {
        const single = showPrice ? priceText : tag.code;
        const url = renderTextLineDataUrl(single, {
          widthMm: innerW,
          heightMm: footerH,
          fontSizeMm: isCompact ? 2.0 : 2.6,
          fontWeight: '800',
          fontFamily: showPrice ? "'Vazirmatn', 'Tahoma', sans-serif" : 'monospace',
          color: '#000000',
          direction: showPrice ? 'rtl' : 'ltr',
        });
        if (url) {
          pdf.addImage(url, 'PNG', innerX, cursorY, innerW, footerH);
        }
      }
    }
  };

  if (isA4) {
    const gridW = safeCols * labelWidthMm + Math.max(0, safeCols - 1) * gapXMm;
    const startX = Math.max(marginXMm, (210 - gridW) / 2) + offsetXMm;
    const startY = 6 + offsetYMm;
    const rowStepY = labelHeightMm + Math.max(0, gapYMm);
    const rowsPerPage = Math.max(1, Math.floor((297 - 12 + Math.max(0, gapYMm)) / rowStepY));
    const tagsPerPage = rowsPerPage * safeCols;

    tags.forEach((tag, idx) => {
      if (idx > 0 && idx % tagsPerPage === 0) {
        pdf.addPage([210, 297], 'p');
      }
      const indexInPage = idx % tagsPerPage;
      const r = Math.floor(indexInPage / safeCols);
      const c = indexInPage % safeCols;
      const cellX = startX + c * (labelWidthMm + gapXMm);
      const cellY = startY + r * rowStepY;
      drawSticker(tag, cellX, cellY);
    });
  } else {
    const rows: ExactTagPdfItem[][] = [];
    for (let i = 0; i < tags.length; i += safeCols) {
      rows.push(tags.slice(i, i + safeCols));
    }

    rows.forEach((row, rIdx) => {
      if (rIdx > 0) {
        pdf.addPage([pageW, pageH], orientation);
      }
      row.forEach((tag, cIdx) => {
        const cellX = marginXMm + offsetXMm + cIdx * (labelWidthMm + gapXMm);
        const cellY = offsetYMm;
        drawSticker(tag, cellX, cellY);
      });
    });
  }

  const outName =
    fileName ||
    `labels_${safeCols}up_${labelWidthMm}x${labelHeightMm}mm_${tags.length}pcs.pdf`;
  pdf.save(outName);
  return true;
}
