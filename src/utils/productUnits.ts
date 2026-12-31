import type { FabricPackageType, Product, ProductKind } from '../types/accounting';

export const FABRIC_SECONDARY_UNITS = ['طاقه', 'کامپکت'] as const;
export type FabricSecondaryUnit = (typeof FABRIC_SECONDARY_UNITS)[number];

export const YARN_PRIMARY_UNIT = 'کیلوگرم' as const;
export const YARN_SECONDARY_UNIT = 'کارتن' as const;

export const RETAIL_CLOTHING_UNITS = [
  'عدد',
  'دست',
  'جفت',
  'ست',
  'ثوب',
  'بسته',
  'جین',
  'قواره',
] as const;

export const GENERAL_SELECTABLE_UNITS = [
  'عدد',
  'دست',
  'جفت',
  'ست',
  'ثوب',
  'بسته',
  'جین',
  'قواره',
  'متر',
  'کیلوگرم',
  'کارتن',
] as const;

export const GENERAL_SECONDARY_UNITS = [
  '',
  'بسته',
  'جین',
  'دست',
  'کارتن',
  'عدد',
] as const;

/**
 * Generates a unique, scanner-friendly 12-digit numeric garment barcode (Code128 / EAN-compatible).
 */
export function generateGarmentBarcode(existingBarcodes: string[] = []): string {
  const existingSet = new Set(existingBarcodes.map((b) => String(b || '').trim()));
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const timePart = String(Date.now()).slice(-6);
    const randPart = String(Math.floor(1000 + Math.random() * 9000));
    const candidate = `20${timePart}${randPart}`;
    if (!existingSet.has(candidate)) {
      return candidate;
    }
  }
  return `20${String(Date.now()).slice(-10)}`;
}

/**
 * Infers the product kind cleanly for clothing store items while keeping legacy compatibility.
 */
export function getProductKind(product?: Partial<Product> | null): ProductKind {
  if (!product) return 'apparel';
  if (
    product.productKind === 'apparel' ||
    product.productKind === 'footwear' ||
    product.productKind === 'accessory' ||
    product.productKind === 'other'
  ) {
    return product.productKind;
  }
  return 'apparel';
}

export function isYarnProduct(_product?: Partial<Product> | null): boolean {
  return false;
}

export function isFabricProduct(_product?: Partial<Product> | null): boolean {
  return false;
}

export function getProductSecondaryUnit(product?: Partial<Product> | null): string {
  if (!product) return '';
  return product.secondaryUnit || '';
}

export function getDefaultFabricPackageType(_product?: Partial<Product> | null): FabricPackageType {
  return 'roll';
}

export function getProductDisplayUnit(product?: Partial<Product> | null): string {
  if (!product) return 'عدد';
  const primary = product.unit || 'عدد';
  const secondary = getProductSecondaryUnit(product);
  if (secondary && secondary !== primary) {
    return `${primary} / ${secondary}`;
  }
  return primary;
}

export function getProductKindLabel(kind: ProductKind): string {
  if (kind === 'apparel') return 'پوشاک';
  if (kind === 'footwear') return 'کیف و کفش';
  if (kind === 'accessory') return 'اکسسوری';
  return 'سایر کالاها';
}
