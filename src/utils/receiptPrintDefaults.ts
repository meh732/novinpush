import type { StorePrintSettings } from '../types/accounting';

export interface ResolvedReceiptLayoutSettings {
  paperWidthMm: 80 | 58;
  headWidthMm: number;
  contentWidthMm: number;
  topSpaceMm: number;
  bottomFeedMm: number;
  paddingXMm: number;
  offsetXMm: number;
  baseFontPt: number;
  titleFontPt: number;
  lineHeight: number;
}

export function getDefaultReceiptLayout(
  paperWidthMm: 80 | 58 = 80,
  fontSizeMode: 'sm' | 'md' | 'lg' = 'sm'
): ResolvedReceiptLayoutSettings {
  const is58 = paperWidthMm === 58;
  const baseFontPt = fontSizeMode === 'lg' ? 10 : fontSizeMode === 'md' ? 9 : 8.2;
  const titleFontPt = fontSizeMode === 'lg' ? 12.5 : fontSizeMode === 'md' ? 11.5 : 10.5;
  return {
    paperWidthMm: is58 ? 58 : 80,
    headWidthMm: is58 ? 48 : 72,
    contentWidthMm: is58 ? 46 : 68,
    topSpaceMm: 0,
    bottomFeedMm: 0,
    paddingXMm: 1,
    offsetXMm: 0,
    baseFontPt,
    titleFontPt,
    lineHeight: 1.25,
  };
}

function clampReceiptNumber(val: unknown, min: number, max: number, fallback: number): number {
  if (val === undefined || val === null || val === '') return fallback;
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function resolveReceiptLayoutSettings(
  storePrint?: StorePrintSettings | null
): ResolvedReceiptLayoutSettings {
  const sp = storePrint || {};
  const paperWidthMm: 80 | 58 = sp.receiptPaperWidthMm === 58 ? 58 : 80;
  const fontSizeMode: 'sm' | 'md' | 'lg' =
    sp.receiptFontSize === 'lg' ? 'lg' : sp.receiptFontSize === 'md' ? 'md' : 'sm';
  const defaults = getDefaultReceiptLayout(paperWidthMm, fontSizeMode);
  const maxContentW = paperWidthMm === 58 ? 56 : 78;

  return {
    paperWidthMm,
    headWidthMm: defaults.headWidthMm,
    contentWidthMm: clampReceiptNumber(sp.receiptContentWidthMm, 40, maxContentW, defaults.contentWidthMm),
    topSpaceMm: clampReceiptNumber(sp.receiptTopSpaceMm, -50, 50, defaults.topSpaceMm),
    bottomFeedMm: clampReceiptNumber(sp.receiptBottomFeedMm, 0, 60, defaults.bottomFeedMm),
    paddingXMm: clampReceiptNumber(sp.receiptPaddingXMm, 0, 10, defaults.paddingXMm),
    offsetXMm: clampReceiptNumber(sp.receiptOffsetXMm, -12, 12, defaults.offsetXMm),
    baseFontPt: clampReceiptNumber(sp.receiptBaseFontPt, 6, 15, defaults.baseFontPt),
    titleFontPt: clampReceiptNumber(sp.receiptTitleFontPt, 7, 20, defaults.titleFontPt),
    lineHeight: clampReceiptNumber(sp.receiptLineHeight, 1.0, 1.8, defaults.lineHeight),
  };
}
