import { AppFontKey } from '../types/accounting';

export interface AppFontOption {
  key: AppFontKey;
  label: string;
  subtitle: string;
  primaryFamily: string;
  cssStack: string;
  sampleText: string;
}

export const GOOGLE_PERSIAN_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Baloo+Bhaijaan+2:wght@400;500;600;700;800&family=Cairo:wght@400;500;600;700;800&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Noto+Naskh+Arabic:wght@400;500;600;700&family=Readex+Pro:wght@400;500;600;700&display=swap';

export const APP_FONT_OPTIONS: AppFontOption[] = [
  {
    key: 'vazirmatn',
    label: 'وزیرمتن (پیش‌فرض)',
    subtitle: 'استاندارد، خوانا و ۱۰۰٪ آفلاین',
    primaryFamily: 'Vazirmatn',
    cssStack: "'Vazirmatn', 'IRANSans', 'Segoe UI', 'Tahoma', system-ui, sans-serif",
    sampleText: 'فروشگاه پوشاک مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'ibm_plex',
    label: 'آی‌بی‌ام پلکس فارسی',
    subtitle: 'رسمی، شرکتی و فوق‌العاده شکیل',
    primaryFamily: 'IBM Plex Sans Arabic',
    cssStack: "'IBM Plex Sans Arabic', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    sampleText: 'فروشگاه پوشاک مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'readex_pro',
    label: 'ریدکس پرو',
    subtitle: 'مینیمال، مدرن و لوکس فروشگاهی',
    primaryFamily: 'Readex Pro',
    cssStack: "'Readex Pro', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    sampleText: 'فروشگاه پوشاک مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'baloo',
    label: 'بالو فارسی',
    subtitle: 'نرم، گرد و صمیمی (ویژه پوشاک)',
    primaryFamily: 'Baloo Bhaijaan 2',
    cssStack: "'Baloo Bhaijaan 2', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    sampleText: 'فروشگاه پوشاک مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'cairo',
    label: 'کایرو (قاهره)',
    subtitle: 'هندسی، پرقدرت و چشم‌نواز',
    primaryFamily: 'Cairo',
    cssStack: "'Cairo', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    sampleText: 'فروشگاه پوشاک مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'noto_naskh',
    label: 'نوتو نسخ کلاسیک',
    subtitle: 'اصیل، مجلسی و اداری',
    primaryFamily: 'Noto Naskh Arabic',
    cssStack: "'Noto Naskh Arabic', 'Vazirmatn', 'Tahoma', serif",
    sampleText: 'فروشگاه پوشاک مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
];

const APP_FONT_STORAGE_KEY = 'meh_app_font_family_v1';

export function isValidAppFontKey(value: unknown): value is AppFontKey {
  return APP_FONT_OPTIONS.some((opt) => opt.key === value);
}

export function getAppFontOption(key?: AppFontKey | string | null): AppFontOption {
  const found = APP_FONT_OPTIONS.find((opt) => opt.key === key);
  return found || APP_FONT_OPTIONS[0];
}

export function loadSavedAppFontKey(): AppFontKey {
  if (typeof window === 'undefined') return 'vazirmatn';
  try {
    const raw = window.localStorage.getItem(APP_FONT_STORAGE_KEY);
    if (isValidAppFontKey(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return 'vazirmatn';
}

export function applyAppFont(key?: AppFontKey | null): AppFontOption {
  const resolvedKey: AppFontKey = key && isValidAppFontKey(key) ? key : loadSavedAppFontKey();
  const opt = getAppFontOption(resolvedKey);

  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--app-font-family', opt.cssStack);
    document.documentElement.style.setProperty('--font-sans', opt.cssStack);
    document.documentElement.style.setProperty('--font-mono', opt.cssStack);
    document.documentElement.setAttribute('data-app-font', opt.key);

    if (document.fonts?.load) {
      const fam = `"${opt.primaryFamily}"`;
      void Promise.allSettled([
        document.fonts.load(`400 14px ${fam}`),
        document.fonts.load(`600 14px ${fam}`),
        document.fonts.load(`700 14px ${fam}`),
        document.fonts.load(`800 14px ${fam}`),
      ]);
    }
  }

  if (typeof window !== 'undefined' && key && isValidAppFontKey(key)) {
    try {
      window.localStorage.setItem(APP_FONT_STORAGE_KEY, opt.key);
    } catch {
      // ignore storage errors
    }
  }

  return opt;
}

export function getActiveAppFontOption(): AppFontOption {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-app-font');
    if (isValidAppFontKey(attr)) {
      return getAppFontOption(attr);
    }
  }
  return getAppFontOption(loadSavedAppFontKey());
}

export function getActiveAppFontStack(): string {
  return getActiveAppFontOption().cssStack;
}

export function getActiveAppFontPrimaryName(): string {
  return getActiveAppFontOption().primaryFamily;
}

/**
 * Waits for the currently selected Persian font weights to finish loading
 * inside a target document (main page or hidden print iframe) before printing
 * or rasterizing to canvas, bounded by maxWaitMs so printing never stalls.
 */
export async function waitForActiveAppFont(
  targetDoc?: Document | null,
  maxWaitMs: number = 800
): Promise<void> {
  const doc = targetDoc || (typeof document !== 'undefined' ? document : null);
  if (!doc) return;

  const activeFont = getActiveAppFontPrimaryName();
  const loadTask = async () => {
    try {
      const links = Array.from(doc.querySelectorAll('link[rel="stylesheet"]')) as HTMLLinkElement[];
      const pendingLinks = links
        .filter((l) => !l.sheet)
        .map(
          (l) =>
            new Promise<void>((resolve) => {
              l.addEventListener('load', () => resolve(), { once: true });
              l.addEventListener('error', () => resolve(), { once: true });
            })
        );
      if (pendingLinks.length > 0) {
        await Promise.race([
          Promise.allSettled(pendingLinks),
          new Promise<void>((resolve) => setTimeout(resolve, Math.min(450, maxWaitMs))),
        ]);
      }

      if (doc.fonts?.load) {
        const fam = `"${activeFont}"`;
        const queries: Promise<FontFace[]>[] = [
          doc.fonts.load(`400 12px ${fam}`),
          doc.fonts.load(`600 12px ${fam}`),
          doc.fonts.load(`700 12px ${fam}`),
          doc.fonts.load(`800 14px ${fam}`),
        ];
        if (activeFont !== 'Vazirmatn') {
          queries.push(doc.fonts.load('700 12px "Vazirmatn"'));
        }
        await Promise.allSettled(queries);
      }
      if (doc.fonts?.ready) {
        await doc.fonts.ready;
      }
    } catch {
      // proceed safely even if font API is restricted
    }
  };

  await Promise.race([
    loadTask(),
    new Promise<void>((resolve) => setTimeout(resolve, maxWaitMs)),
  ]);
}
