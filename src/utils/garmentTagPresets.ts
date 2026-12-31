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
  showPrice: boolean;
  showCode: boolean;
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
    showPrice: sp.tagShowPrice ?? true,
    showCode: sp.tagShowCode ?? true,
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
