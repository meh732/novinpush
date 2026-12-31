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
  showTitle?: boolean;
  showPrice: boolean;
  showCode: boolean;
  showProductCode?: boolean;
  storeFontPt?: number;
  titleFontPt?: number;
  codeFontPt?: number;
  priceFontPt?: number;
  barcodeHeightMm?: number;
  paddingXMm?: number;
  paddingYMm?: number;
  lineGapMm?: number;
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
    showTitle = true,
    showPrice,
    showCode,
    showProductCode = false,
    storeFontPt,
    titleFontPt,
    codeFontPt,
    priceFontPt,
    barcodeHeightMm,
    paddingXMm,
    paddingYMm,
    lineGapMm,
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
    const ptToMm = 0.3528;
    const isCompact = !isA4 && labelHeightMm <= 24;
    const padX = paddingXMm !== undefined ? paddingXMm : isCompact ? 1.5 : 2.0;
    const padY = paddingYMm !== undefined ? paddingYMm : isCompact ? 0.5 : 0.9;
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

    const showSecondary = Boolean(showProductCode) && hasDistinctSecondaryCode(tag.code, tag.barcode);
    const storeFontMm = (storeFontPt ?? (isCompact ? 5.0 : 6.2)) * ptToMm;
    const titleFontMm = (titleFontPt ?? (isCompact ? 5.5 : 6.8)) * ptToMm;
    const codeFontMm = (codeFontPt ?? (isCompact ? 5.0 : 5.8)) * ptToMm;
    const priceFontMm = (priceFontPt ?? (isCompact ? 6.0 : 7.4)) * ptToMm;
    const gap = lineGapMm !== undefined ? lineGapMm : isCompact ? 0.25 : 0.4;

    // Generous 1.45x box height per line so Persian ascenders/descenders NEVER clip
    const storeH = showStoreName ? Number((storeFontMm * 1.42).toFixed(2)) : 0;
    const titleH = showTitle ? Number((titleFontMm * 1.45).toFixed(2)) : 0;
    const codeNumH = showCode ? Number((codeFontMm * 1.35).toFixed(2)) : 0;
    const footerH = showPrice || showSecondary ? Number((priceFontMm * 1.48).toFixed(2)) : 0;

    const visibleBlocks =
      (showStoreName ? 1 : 0) +
      (showTitle ? 1 : 0) +
      1 + // barcode
      (showCode ? 1 : 0) +
      (showPrice || showSecondary ? 1 : 0);
    const totalGaps = Math.max(0, visibleBlocks - 1) * gap;
    const reservedTextH = storeH + titleH + codeNumH + footerH + totalGaps;
    const requestedBarcodeH = barcodeHeightMm ?? (isCompact ? 6.0 : 8.5);
    const barcodeH = Math.max(3.2, Math.min(requestedBarcodeH, Math.max(3.2, innerH - reservedTextH)));

    const actualTotalH = reservedTextH + barcodeH;
    let cursorY = innerY + Math.max(0, (innerH - actualTotalH) / 2);

    if (showStoreName && storeTitle.trim()) {
      const url = renderTextLineDataUrl(storeTitle, {
        widthMm: innerW,
        heightMm: storeH,
        fontSizeMm: storeFontMm,
        fontWeight: '700',
        color: '#111111',
      });
      if (url) {
        pdf.addImage(url, 'PNG', innerX, cursorY, innerW, storeH);
      }
      cursorY += storeH + gap;
    }

    if (showTitle && tag.title.trim()) {
      const url = renderTextLineDataUrl(tag.title, {
        widthMm: innerW,
        heightMm: titleH,
        fontSizeMm: titleFontMm,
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
        fontSizeMm: codeFontMm,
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
          fontSizeMm: Math.min(codeFontMm, priceFontMm * 0.85),
          fontWeight: '700',
          fontFamily: 'monospace',
          color: '#111111',
          align: 'left',
          direction: 'ltr',
        });
        const rightUrl = renderTextLineDataUrl(priceText, {
          widthMm: innerW * 0.62,
          heightMm: footerH,
          fontSizeMm: priceFontMm,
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
          fontSizeMm: showPrice ? priceFontMm : codeFontMm,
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

function drawBarcodeOntoCanvas(
  ctx: CanvasRenderingContext2D,
  value: string,
  xPx: number,
  yPx: number,
  maxWidthPx: number,
  heightPx: number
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
    const scaleX = maxWidthPx / totalW;
    ctx.fillStyle = '#000000';
    for (const r of rects) {
      const rx = Number(r.getAttribute('x')) || 0;
      const rw = Number(r.getAttribute('width')) || 0;
      if (rw <= 0 || rw >= totalW * 0.99) continue;
      ctx.fillRect(
        Math.round(xPx + rx * scaleX),
        Math.round(yPx),
        Math.max(1, Math.round(rw * scaleX)),
        Math.round(heightPx)
      );
    }
    return true;
  } catch {
    return false;
  }
}

function drawTextOntoCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  opts: {
    xPx: number;
    yPx: number;
    widthPx: number;
    heightPx: number;
    fontPx: number;
    fontWeight?: string;
    fontFamily?: string;
    color?: string;
    align?: CanvasTextAlign;
    direction?: 'rtl' | 'ltr';
  }
): void {
  const clean = (text || '').trim();
  if (!clean) return;
  ctx.save();
  ctx.direction = opts.direction || 'rtl';
  ctx.fillStyle = opts.color || '#000000';
  ctx.textBaseline = 'middle';
  const weight = opts.fontWeight || '700';
  const family = opts.fontFamily || "'Vazirmatn', 'Tahoma', sans-serif";
  let activeFontPx = opts.fontPx;
  ctx.font = `${weight} ${activeFontPx}px ${family}`;
  const maxW = Math.max(8, opts.widthPx - 2);
  let measured = ctx.measureText(clean).width;
  while (measured > maxW && activeFontPx > opts.fontPx * 0.6) {
    activeFontPx -= 0.6;
    ctx.font = `${weight} ${activeFontPx}px ${family}`;
    measured = ctx.measureText(clean).width;
  }
  const align = opts.align || 'center';
  ctx.textAlign = align;
  let drawX = opts.xPx + opts.widthPx / 2;
  if (align === 'left') drawX = opts.xPx + 1;
  if (align === 'right') drawX = opts.xPx + opts.widthPx - 1;
  ctx.fillText(clean, drawX, opts.yPx + opts.heightPx / 2 + 0.5, maxW);
  ctx.restore();
}

/**
 * Renders each thermal sticker row as a crisp 203-DPI (8 px/mm) PNG data URL
 * strictly aligned to (0, 0) for direct Windows Print Spooler output.
 */
export async function renderGarmentTagRowsPngDataUrls(
  options: ExactTagPdfOptions
): Promise<string[]> {
  const {
    tags,
    storeTitle,
    currency,
    colsPerRow,
    labelWidthMm,
    labelHeightMm,
    gapXMm,
    gapYMm,
    marginXMm,
    offsetXMm,
    offsetYMm,
    showStoreName,
    showTitle = true,
    showPrice,
    showCode,
    showProductCode = false,
    storeFontPt,
    titleFontPt,
    codeFontPt,
    priceFontPt,
    barcodeHeightMm,
    paddingXMm,
    paddingYMm,
    lineGapMm,
    formatPrice,
  } = options;

  if (!tags || tags.length === 0 || typeof document === 'undefined') return [];

  if (document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 600)),
      ]);
    } catch {
      // proceed
    }
  }

  // 203 DPI thermal head density (~8 px/mm)
  const pxPerMm = 8;
  const ptToMm = 0.3528;
  const safeCols = Math.max(1, Math.min(4, Math.round(colsPerRow) || 3));
  const totalRollWidthMm = Number(
    (safeCols * labelWidthMm + Math.max(0, safeCols - 1) * gapXMm + marginXMm * 2).toFixed(1)
  );
  const rowPageHeightMm = Number((labelHeightMm + Math.max(0, gapYMm)).toFixed(1));
  const canvasW = Math.max(80, Math.round(totalRollWidthMm * pxPerMm));
  const canvasH = Math.max(40, Math.round(rowPageHeightMm * pxPerMm));
  const isCompact = labelHeightMm <= 24;

  const rows: ExactTagPdfItem[][] = [];
  for (let i = 0; i < tags.length; i += safeCols) {
    rows.push(tags.slice(i, i + safeCols));
  }

  return rows.map((row) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasW, canvasH);

    row.forEach((tag, cIdx) => {
      const cellX = (marginXMm + offsetXMm + cIdx * (labelWidthMm + gapXMm)) * pxPerMm;
      const cellY = offsetYMm * pxPerMm;
      const padX = (paddingXMm !== undefined ? paddingXMm : isCompact ? 1.5 : 2.0) * pxPerMm;
      const padY = (paddingYMm !== undefined ? paddingYMm : isCompact ? 0.5 : 0.9) * pxPerMm;
      const innerX = cellX + padX;
      const innerY = cellY + padY;
      const innerW = Math.max(12 * pxPerMm, labelWidthMm * pxPerMm - padX * 2);
      const innerH = Math.max(10 * pxPerMm, labelHeightMm * pxPerMm - padY * 2);

      const showSecondary = Boolean(showProductCode) && hasDistinctSecondaryCode(tag.code, tag.barcode);
      const storeFontMm = (storeFontPt ?? (isCompact ? 5.0 : 6.2)) * ptToMm;
      const titleFontMm = (titleFontPt ?? (isCompact ? 5.5 : 6.8)) * ptToMm;
      const codeFontMm = (codeFontPt ?? (isCompact ? 5.0 : 5.8)) * ptToMm;
      const priceFontMm = (priceFontPt ?? (isCompact ? 6.0 : 7.4)) * ptToMm;
      const gap = (lineGapMm !== undefined ? lineGapMm : isCompact ? 0.25 : 0.4) * pxPerMm;

      const storeH = showStoreName ? storeFontMm * 1.42 * pxPerMm : 0;
      const titleH = showTitle ? titleFontMm * 1.45 * pxPerMm : 0;
      const codeNumH = showCode ? codeFontMm * 1.35 * pxPerMm : 0;
      const footerH = showPrice || showSecondary ? priceFontMm * 1.48 * pxPerMm : 0;
      const visibleBlocks =
        (showStoreName ? 1 : 0) +
        (showTitle ? 1 : 0) +
        1 +
        (showCode ? 1 : 0) +
        (showPrice || showSecondary ? 1 : 0);
      const reservedH = storeH + titleH + codeNumH + footerH + Math.max(0, visibleBlocks - 1) * gap;
      const requestedBarcodePx = (barcodeHeightMm ?? (isCompact ? 6.0 : 8.5)) * pxPerMm;
      const barcodeH = Math.max(3.2 * pxPerMm, Math.min(requestedBarcodePx, Math.max(3.2 * pxPerMm, innerH - reservedH)));
      let cursorY = innerY + Math.max(0, (innerH - (reservedH + barcodeH)) / 2);

      if (showStoreName && storeTitle.trim()) {
        drawTextOntoCanvas(ctx, storeTitle, {
          xPx: innerX,
          yPx: cursorY,
          widthPx: innerW,
          heightPx: storeH,
          fontPx: storeFontMm * pxPerMm,
          fontWeight: '700',
          color: '#111111',
        });
        cursorY += storeH + gap;
      }

      if (showTitle && tag.title.trim()) {
        drawTextOntoCanvas(ctx, tag.title, {
          xPx: innerX,
          yPx: cursorY,
          widthPx: innerW,
          heightPx: titleH,
          fontPx: titleFontMm * pxPerMm,
          fontWeight: '800',
          color: '#000000',
        });
        cursorY += titleH + gap;
      }

      drawBarcodeOntoCanvas(ctx, tag.barcode, innerX, cursorY, innerW, barcodeH);
      cursorY += barcodeH + gap;

      if (showCode && tag.barcode.trim()) {
        drawTextOntoCanvas(ctx, tag.barcode.trim(), {
          xPx: innerX,
          yPx: cursorY,
          widthPx: innerW,
          heightPx: codeNumH,
          fontPx: codeFontMm * pxPerMm,
          fontWeight: '700',
          fontFamily: 'monospace',
          color: '#000000',
          direction: 'ltr',
        });
        cursorY += codeNumH + gap;
      }

      if (showPrice || showSecondary) {
        const priceText = showPrice ? formatPrice(tag.salePrice, currency) : '';
        if (showPrice && showSecondary) {
          drawTextOntoCanvas(ctx, tag.code, {
            xPx: innerX,
            yPx: cursorY,
            widthPx: innerW * 0.36,
            heightPx: footerH,
            fontPx: Math.min(codeFontMm, priceFontMm * 0.85) * pxPerMm,
            fontWeight: '700',
            fontFamily: 'monospace',
            color: '#111111',
            align: 'left',
            direction: 'ltr',
          });
          drawTextOntoCanvas(ctx, priceText, {
            xPx: innerX + innerW * 0.38,
            yPx: cursorY,
            widthPx: innerW * 0.62,
            heightPx: footerH,
            fontPx: priceFontMm * pxPerMm,
            fontWeight: '800',
            color: '#000000',
            align: 'right',
            direction: 'rtl',
          });
        } else {
          drawTextOntoCanvas(ctx, showPrice ? priceText : tag.code, {
            xPx: innerX,
            yPx: cursorY,
            widthPx: innerW,
            heightPx: footerH,
            fontPx: (showPrice ? priceFontMm : codeFontMm) * pxPerMm,
            fontWeight: '800',
            fontFamily: showPrice ? "'Vazirmatn', 'Tahoma', sans-serif" : 'monospace',
            color: '#000000',
            direction: showPrice ? 'rtl' : 'ltr',
          });
        }
      }
    });

    return canvas.toDataURL('image/png');
  }).filter(Boolean);
}
