import type { StorePrintSettings } from '../types/accounting';

export type TagLayoutMode =
  | 'thermal_3up_32x22'
  | 'thermal_3up_30x20'
  | 'thermal_3up_35x25'
  | 'thermal_2up_40x30'
  | 'thermal_1up_50x30'
  | 'a4_3x8'
  | 'a4_4x10';

export interface GarmentTagLayoutSpec {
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

export const GARMENT_TAG_LAYOUT_SPECS: Record<TagLayoutMode, GarmentTagLayoutSpec> = {
  thermal_3up_32x22: {
    label: 'رول POSTEK ۳ تایی (۳۲×۲۰ میلی‌متر — عرض کل ۱۰۳mm)',
    isA4: false,
    widthMm: 32,
    heightMm: 20,
    cols: 3,
    gapXMm: 2,
    gapYMm: 0,
    marginXMm: 1.5,
    barcodeHeight: 18,
  },
  thermal_3up_30x20: {
    label: 'رول POSTEK ۳ تایی (۳۳×۲۲ میلی‌متر — عرض کل ۱۰۶mm)',
    isA4: false,
    widthMm: 33,
    heightMm: 22,
    cols: 3,
    gapXMm: 2,
    gapYMm: 0,
    marginXMm: 1.5,
    barcodeHeight: 20,
  },
  thermal_3up_35x25: {
    label: 'رول ۳ تایی استاندارد (۳۵×۲۵ میلی‌متر — عرض کل ۱۱۲mm)',
    isA4: false,
    widthMm: 35,
    heightMm: 25,
    cols: 3,
    gapXMm: 2,
    gapYMm: 0,
    marginXMm: 1.5,
    barcodeHeight: 22,
  },
  thermal_2up_40x30: {
    label: 'رول ۲ تایی (۴۰×۳۰ میلی‌متر — عرض کل ۸۵mm)',
    isA4: false,
    widthMm: 40,
    heightMm: 30,
    cols: 2,
    gapXMm: 2,
    gapYMm: 0,
    marginXMm: 1.5,
    barcodeHeight: 25,
  },
  thermal_1up_50x30: {
    label: 'رول تکی (۵۰×۳۰ میلی‌متر)',
    isA4: false,
    widthMm: 50,
    heightMm: 30,
    cols: 1,
    gapXMm: 0,
    gapYMm: 0,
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

export interface TagTypographyDefaults {
  storeFontPt: number;
  titleFontPt: number;
  codeFontPt: number;
  priceFontPt: number;
  barcodeHeightMm: number;
  paddingXMm: number;
  paddingYMm: number;
  lineGapMm: number;
}

export function getDefaultTagTypography(labelHeightMm: number): TagTypographyDefaults {
  if (labelHeightMm <= 21) {
    return {
      storeFontPt: 4.8,
      titleFontPt: 5.2,
      codeFontPt: 4.6,
      priceFontPt: 5.8,
      barcodeHeightMm: 5.2,
      paddingXMm: 1.5,
      paddingYMm: 0.7,
      lineGapMm: 0.2,
    };
  }
  if (labelHeightMm <= 26) {
    return {
      storeFontPt: 5.8,
      titleFontPt: 6.5,
      codeFontPt: 5.5,
      priceFontPt: 7.0,
      barcodeHeightMm: 7.5,
      paddingXMm: 1.8,
      paddingYMm: 0.7,
      lineGapMm: 0.35,
    };
  }
  return {
    storeFontPt: 6.8,
    titleFontPt: 7.5,
    codeFontPt: 6.2,
    priceFontPt: 8.2,
    barcodeHeightMm: 10.0,
    paddingXMm: 2.0,
    paddingYMm: 1.0,
    lineGapMm: 0.45,
  };
}

export interface ResolvedTagPrintSettings {
  presetMode: TagLayoutMode;
  colsPerRow: number;
  labelWidthMm: number;
  labelHeightMm: number;
  gapXMm: number;
  gapYMm: number;
  marginXMm: number;
  offsetXMm: number;
  offsetYMm: number;
  showStoreName: boolean;
  showTitle: boolean;
  showPrice: boolean;
  showCode: boolean;
  showProductCode: boolean;
  storeFontPt: number;
  titleFontPt: number;
  codeFontPt: number;
  priceFontPt: number;
  barcodeHeightMm: number;
  paddingXMm: number;
  paddingYMm: number;
  lineGapMm: number;
}

export function isValidTagLayoutMode(value: unknown): value is TagLayoutMode {
  return typeof value === 'string' && value in GARMENT_TAG_LAYOUT_SPECS;
}

export function resolveTagPrintSettings(
  storePrint?: StorePrintSettings | null
): ResolvedTagPrintSettings {
  const sp = storePrint || {};
  const presetMode: TagLayoutMode = isValidTagLayoutMode(sp.tagPresetMode)
    ? sp.tagPresetMode
    : 'thermal_3up_32x22';
  const preset = GARMENT_TAG_LAYOUT_SPECS[presetMode];

  const colsPerRow = Math.max(1, Math.min(4, Math.round(Number(sp.tagColsPerRow) || preset.cols)));
  const labelWidthMm = Math.max(18, Math.min(120, Number(sp.tagWidthMm) || preset.widthMm));
  const labelHeightMm = Math.max(12, Math.min(100, Number(sp.tagHeightMm) || preset.heightMm));
  const gapXMm =
    sp.tagGapXMm !== undefined && Number.isFinite(Number(sp.tagGapXMm))
      ? Math.max(0, Math.min(20, Number(sp.tagGapXMm)))
      : preset.gapXMm;
  const gapYMm =
    sp.tagGapYMm !== undefined && Number.isFinite(Number(sp.tagGapYMm))
      ? Math.max(0, Math.min(20, Number(sp.tagGapYMm)))
      : preset.gapYMm;
  const marginXMm =
    sp.tagMarginXMm !== undefined && Number.isFinite(Number(sp.tagMarginXMm))
      ? Math.max(0, Math.min(20, Number(sp.tagMarginXMm)))
      : preset.marginXMm;
  const offsetXMm =
    sp.tagOffsetXMm !== undefined && Number.isFinite(Number(sp.tagOffsetXMm))
      ? Math.max(-15, Math.min(15, Number(sp.tagOffsetXMm)))
      : 0;
  const offsetYMm =
    sp.tagOffsetYMm !== undefined && Number.isFinite(Number(sp.tagOffsetYMm))
      ? Math.max(-15, Math.min(15, Number(sp.tagOffsetYMm)))
      : 0;

  const typo = getDefaultTagTypography(labelHeightMm);
  const clampNum = (val: unknown, min: number, max: number, fallback: number) =>
    val !== undefined && val !== null && Number.isFinite(Number(val))
      ? Math.max(min, Math.min(max, Number(val)))
      : fallback;

  return {
    presetMode,
    colsPerRow,
    labelWidthMm,
    labelHeightMm,
    gapXMm,
    gapYMm,
    marginXMm,
    offsetXMm,
    offsetYMm,
    showStoreName: sp.tagShowStoreName ?? true,
    showTitle: sp.tagShowTitle ?? true,
    showPrice: sp.tagShowPrice ?? true,
    showCode: sp.tagShowCode ?? true,
    showProductCode: sp.tagShowProductCode ?? false,
    storeFontPt: clampNum(sp.tagStoreFontPt, 3.5, 16, typo.storeFontPt),
    titleFontPt: clampNum(sp.tagTitleFontPt, 3.5, 18, typo.titleFontPt),
    codeFontPt: clampNum(sp.tagCodeFontPt, 3.5, 14, typo.codeFontPt),
    priceFontPt: clampNum(sp.tagPriceFontPt, 4.0, 18, typo.priceFontPt),
    barcodeHeightMm: clampNum(sp.tagBarcodeHeightMm, 3.0, 25, typo.barcodeHeightMm),
    paddingXMm: clampNum(sp.tagPaddingXMm, 0, 10, typo.paddingXMm),
    paddingYMm: clampNum(sp.tagPaddingYMm, 0, 8, typo.paddingYMm),
    lineGapMm: clampNum(sp.tagLineGapMm, 0, 4, typo.lineGapMm),
  };
}

export function computeTagRollWidthMm(
  colsPerRow: number,
  labelWidthMm: number,
  gapXMm: number,
  marginXMm: number
): number {
  const safeCols = Math.max(1, Math.min(4, colsPerRow));
  return Number((safeCols * labelWidthMm + Math.max(0, safeCols - 1) * gapXMm + marginXMm * 2).toFixed(1));
}

export function escapePrintHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
