import { Product } from '../types/accounting';

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * Cleans scanned barcode/QR values for safe storage and lookup:
 * strips invisible bidi/control characters and newlines, converts Persian/Arabic digits to Latin.
 */
export function sanitizeBarcodeValue(raw: string): string {
  if (!raw) return '';
  let out = raw
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\r\n\t]+/g, '')
    .trim();
  for (let i = 0; i < 10; i += 1) {
    out = out.split(PERSIAN_DIGITS[i]).join(String(i));
    out = out.split(ARABIC_DIGITS[i]).join(String(i));
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Normalizes Persian/Arabic numerals, Yeh/Kaf variants, and whitespace for fast barcode/code/name lookup.
 */
export function normalizeLookupText(raw: string): string {
  if (!raw) return '';
  let out = sanitizeBarcodeValue(raw);
  return out
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Extracts clean code tokens from a scanned QR or barcode string
 * (handles plain codes, JSON payloads, URLs, query strings, and delimited QR strings).
 */
export function extractScanCandidates(rawCode: string): string[] {
  const normalized = normalizeLookupText(rawCode);
  if (!normalized) return [];
  const candidates = new Set<string>([normalized]);

  // Strip spaces/dashes/underscores for compact comparison
  const compact = normalized.replace(/[\s\-_]+/g, '');
  if (compact) candidates.add(compact);

  // Try JSON QR payload (e.g. {"code":"...","barcode":"...","id":"..."})
  const trimmedRaw = sanitizeBarcodeValue(rawCode);
  if (trimmedRaw.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmedRaw);
      for (const key of ['barcode', 'qrCode', 'qr', 'code', 'sku', 'productCode', 'ref', 'referenceCode', 'id']) {
        if (typeof parsed?.[key] === 'string' && parsed[key].trim()) {
          const val = normalizeLookupText(parsed[key]);
          if (val) {
            candidates.add(val);
            const valCompact = val.replace(/[\s\-_]+/g, '');
            if (valCompact) candidates.add(valCompact);
          }
        }
      }
    } catch {
      // ignore non-JSON
    }
  }

  // Split common QR/URL/key-value separators to catch embedded product codes
  const parts = normalized.split(/[|;,/=?:&#\s]+/).filter((part) => part.length >= 2);
  parts.forEach((part) => {
    candidates.add(part);
    const partCompact = part.replace(/[\s\-_]+/g, '');
    if (partCompact.length >= 2) candidates.add(partCompact);
  });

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

  // Check embedded candidate tokens inside either query OR stored QR barcode
  const queryCandidates = extractScanCandidates(rawQuery);
  const storedCandidates = extractScanCandidates(product.barcode || '');
  if (
    queryCandidates.some(
      (qc) =>
        qc.length >= 3 &&
        (qc === barcode || qc === code || storedCandidates.includes(qc))
    )
  ) {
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
 * Priority: exact barcode -> exact code -> compact barcode/code -> embedded QR token -> unique suffix -> unique partial match.
 */
export function findProductByScanCode(products: Product[], rawCode: string): Product | null {
  const candidates = extractScanCandidates(rawCode);
  if (candidates.length === 0) return null;

  // 1. Exact barcode match
  for (const cand of candidates) {
    const hit = products.find((p) => {
      const b = normalizeLookupText(p.barcode || '');
      return Boolean(b) && b === cand;
    });
    if (hit) return hit;
  }

  // 2. Exact item code match (code printed under barcode)
  for (const cand of candidates) {
    const hit = products.find((p) => {
      const c = normalizeLookupText(p.code || '');
      return Boolean(c) && c === cand;
    });
    if (hit) return hit;
  }

  // 3. Compact (no dashes/spaces) barcode or code match
  for (const cand of candidates) {
    const compactCand = cand.replace(/[\s\-_]+/g, '');
    if (!compactCand) continue;
    const hit = products.find((p) => {
      const cb = normalizeLookupText(p.barcode || '').replace(/[\s\-_]+/g, '');
      const cc = normalizeLookupText(p.code || '').replace(/[\s\-_]+/g, '');
      return (Boolean(cb) && cb === compactCand) || (Boolean(cc) && cc === compactCand);
    });
    if (hit) return hit;
  }

  // 4. Match when the stored product.barcode itself is a complex QR string containing the scanned short token
  for (const cand of candidates) {
    if (cand.length < 3) continue;
    const hits = products.filter((p) => {
      if (!p.barcode) return false;
      return extractScanCandidates(p.barcode).includes(cand);
    });
    if (hits.length === 1) return hits[0];
  }

  // 5. Unique suffix match (e.g., cashier types last 4–6 digits under the barcode)
  const primary = candidates[0];
  if (primary.length >= 3) {
    const suffixHits = products.filter((p) => {
      const b = normalizeLookupText(p.barcode || '');
      const c = normalizeLookupText(p.code || '');
      return (Boolean(b) && b.endsWith(primary)) || (Boolean(c) && c.endsWith(primary));
    });
    if (suffixHits.length === 1) return suffixHits[0];
  }

  // 6. Unique general match across name, barcode, or code
  const generalHits = products.filter((p) => matchesProductQuery(p, rawCode));
  if (generalHits.length === 1) return generalHits[0];

  return null;
}
