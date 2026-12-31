import { Product } from '../types/accounting';

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * Normalizes Persian/Arabic numerals, Yeh/Kaf variants, and whitespace for fast barcode/code/name lookup.
 */
export function normalizeLookupText(raw: string): string {
  if (!raw) return '';
  let out = raw.trim();
  for (let i = 0; i < 10; i += 1) {
    out = out.split(PERSIAN_DIGITS[i]).join(String(i));
    out = out.split(ARABIC_DIGITS[i]).join(String(i));
  }
  return out
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Extracts clean code tokens from a scanned QR or barcode string (handles plain codes, JSON payloads, or URL/delimiter QR strings).
 */
export function extractScanCandidates(rawCode: string): string[] {
  const normalized = normalizeLookupText(rawCode);
  if (!normalized) return [];
  const candidates = new Set<string>([normalized]);

  // Strip spaces/dashes for code comparison
  const compact = normalized.replace(/[\s\-_]+/g, '');
  if (compact) candidates.add(compact);

  // Try JSON QR payload (e.g. {"code":"...","barcode":"...","id":"..."})
  if (rawCode.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawCode.trim());
      for (const key of ['barcode', 'qrCode', 'code', 'sku', 'productCode', 'id']) {
        if (typeof parsed?.[key] === 'string' && parsed[key].trim()) {
          candidates.add(normalizeLookupText(parsed[key]));
        }
      }
    } catch {
      // ignore non-JSON
    }
  }

  // Split common QR separators (|, ;, /, =) to catch embedded product codes
  const parts = normalized.split(/[|;,/=\s]+/).filter((part) => part.length >= 3);
  parts.forEach((part) => candidates.add(part));

  return Array.from(candidates);
}

/**
 * Checks whether a product matches a user search query by name, barcode, QR value, or code under the barcode.
 */
export function matchesProductQuery(product: Product, rawQuery: string): boolean {
  const q = normalizeLookupText(rawQuery);
  if (!q) return true;

  const title = normalizeLookupText(product.title || '');
  const code = normalizeLookupText(product.code || '');
  const barcode = normalizeLookupText(product.barcode || '');
  const category = normalizeLookupText(product.categoryTitle || '');
  const desc = normalizeLookupText(product.description || '');
  const compactQ = q.replace(/[\s\-_]+/g, '');

  if (title.includes(q) || code.includes(q) || barcode.includes(q) || category.includes(q)) {
    return true;
  }
  if (
    compactQ &&
    (code.replace(/[\s\-_]+/g, '').includes(compactQ) ||
      barcode.replace(/[\s\-_]+/g, '').includes(compactQ))
  ) {
    return true;
  }
  if (desc && desc.includes(q)) {
    return true;
  }

  // Multi-word fuzzy match across title + code + barcode
  const words = q.split(' ').filter(Boolean);
  if (words.length > 1) {
    const haystack = `${title} ${code} ${barcode} ${category}`;
    return words.every((w) => haystack.includes(w));
  }

  return false;
}

/**
 * Finds the best matching product for a barcode/QR scan or typed under-barcode code.
 * Priority: exact barcode -> exact code -> compact barcode/code -> unique suffix match -> unique partial match.
 */
export function findProductByScanCode(products: Product[], rawCode: string): Product | null {
  const candidates = extractScanCandidates(rawCode);
  if (candidates.length === 0) return null;

  // 1. Exact barcode match
  for (const cand of candidates) {
    const hit = products.find((p) => normalizeLookupText(p.barcode || '') === cand);
    if (hit) return hit;
  }

  // 2. Exact item code match (code printed under barcode)
  for (const cand of candidates) {
    const hit = products.find((p) => normalizeLookupText(p.code || '') === cand);
    if (hit) return hit;
  }

  // 3. Compact (no dashes/spaces) barcode or code match
  for (const cand of candidates) {
    const compactCand = cand.replace(/[\s\-_]+/g, '');
    if (!compactCand) continue;
    const hit = products.find(
      (p) =>
        normalizeLookupText(p.barcode || '').replace(/[\s\-_]+/g, '') === compactCand ||
        normalizeLookupText(p.code || '').replace(/[\s\-_]+/g, '') === compactCand
    );
    if (hit) return hit;
  }

  // 4. Unique suffix match (e.g., cashier types last 4–6 digits under the barcode)
  const primary = candidates[0];
  if (primary.length >= 3) {
    const suffixHits = products.filter((p) => {
      const b = normalizeLookupText(p.barcode || '');
      const c = normalizeLookupText(p.code || '');
      return (b && b.endsWith(primary)) || (c && c.endsWith(primary));
    });
    if (suffixHits.length === 1) return suffixHits[0];
  }

  // 5. Unique general match across name, barcode, or code
  const generalHits = products.filter((p) => matchesProductQuery(p, rawCode));
  if (generalHits.length === 1) return generalHits[0];

  return null;
}
