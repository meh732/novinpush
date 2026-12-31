import { AppFontKey } from '../types/accounting';

export interface AppFontOption {
  key: AppFontKey;
  label: string;
  subtitle: string;
  badge: string;
  primaryFamily: string;
  cssStack: string;
  stylesheetHref?: string;
  sampleText: string;
}

export const GOOGLE_PERSIAN_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Alexandria:wght@400;500;600;700;800&family=Baloo+Bhaijaan+2:wght@400;500;600;700;800&family=Cairo:wght@400;500;600;700;800&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Noto+Naskh+Arabic:wght@400;500;600;700&family=Noto+Sans+Arabic:wght@400;500;600;700;800&family=Readex+Pro:wght@400;500;600;700&display=swap';

export const ESTEDAD_FONT_HREF =
  'https://cdn.jsdelivr.net/npm/@fontsource-variable/estedad@latest/index.css';
export const SHABNAM_FONT_HREF =
  'https://cdn.jsdelivr.net/gh/rastikerdar/shabnam-font@v5.0.1/dist/font-face.css';
export const SAHEL_FONT_HREF =
  'https://cdn.jsdelivr.net/gh/rastikerdar/sahel-font@v3.4.0/dist/font-face.css';
export const SAMIM_FONT_HREF =
  'https://cdn.jsdelivr.net/gh/rastikerdar/samim-font@v4.0.5/dist/font-face.css';
export const PARASTOO_FONT_HREF =
  'https://cdn.jsdelivr.net/gh/rastikerdar/parastoo-font@v1.0.0-alpha5/dist/font-face.css';

export const APP_FONT_OPTIONS: AppFontOption[] = [
  {
    key: 'vazirmatn',
    label: 'وزیرمتن (پیش‌فرض)',
    subtitle: 'استاندارد، فوق‌العاده خوانا و ۱۰۰٪ آفلاین',
    badge: 'آفلاین و رسمی',
    primaryFamily: 'Vazirmatn',
    cssStack: "'Vazirmatn', 'IRANSans', 'Segoe UI', 'Tahoma', system-ui, sans-serif",
    sampleText: 'فاکتور فروش فروشگاه مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'estedad',
    label: 'استعداد (Estedad)',
    subtitle: 'مدرن، استارتاپی و از محبوب‌ترین فونت‌های روز ایران',
    badge: 'بروز و حرفه‌ای',
    primaryFamily: 'Estedad Variable',
    cssStack: "'Estedad Variable', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    stylesheetHref: ESTEDAD_FONT_HREF,
    sampleText: 'فاکتور فروش فروشگاه مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'shabnam',
    label: 'شبنم (Shabnam)',
    subtitle: 'رسمی، اداری و بسیار تمیز برای فاکتور و لیبل',
    badge: 'رسمی و اداری',
    primaryFamily: 'Shabnam',
    cssStack: "'Shabnam', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    stylesheetHref: SHABNAM_FONT_HREF,
    sampleText: 'فاکتور فروش فروشگاه مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'sahel',
    label: 'ساحل (Sahel)',
    subtitle: 'خوش‌تراش، شرکتی و چشم‌نواز در چاپ و مانیتور',
    badge: 'حرفه‌ای و شرکتی',
    primaryFamily: 'Sahel',
    cssStack: "'Sahel', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    stylesheetHref: SAHEL_FONT_HREF,
    sampleText: 'فاکتور فروش فروشگاه مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'samim',
    label: 'صمیم (Samim)',
    subtitle: 'منظم، مالی و بسیار مناسب اسناد و گزارش‌های رسمی',
    badge: 'رسمی و مالی',
    primaryFamily: 'Samim',
    cssStack: "'Samim', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    stylesheetHref: SAMIM_FONT_HREF,
    sampleText: 'فاکتور فروش فروشگاه مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'parastoo',
    label: 'پرستو (Parastoo)',
    subtitle: 'کلاسیک، رسمی و چاپ‌پسند با خوانایی بالا',
    badge: 'رسمی و چاپی',
    primaryFamily: 'Parastoo',
    cssStack: "'Parastoo', 'Vazirmatn', 'Tahoma', serif",
    stylesheetHref: PARASTOO_FONT_HREF,
    sampleText: 'فاکتور فروش فروشگاه مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'ibm_plex',
    label: 'آی‌بی‌ام پلکس فارسی',
    subtitle: 'شرکتی، بین‌المللی و فوق‌العاده حرفه‌ای',
    badge: 'شرکتی رسمی',
    primaryFamily: 'IBM Plex Sans Arabic',
    cssStack: "'IBM Plex Sans Arabic', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    stylesheetHref: GOOGLE_PERSIAN_FONTS_HREF,
    sampleText: 'فاکتور فروش فروشگاه مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'noto_sans',
    label: 'نوتو سنس فارسی',
    subtitle: 'استاندارد مدرن، تمیز و بسیار متوازن برای اعداد',
    badge: 'استاندارد مدرن',
    primaryFamily: 'Noto Sans Arabic',
    cssStack: "'Noto Sans Arabic', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    stylesheetHref: GOOGLE_PERSIAN_FONTS_HREF,
    sampleText: 'فاکتور فروش فروشگاه مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'alexandria',
    label: 'الکساندرا (Alexandria)',
    subtitle: 'هندسی، بروز و مدرن مناسب برندهای پوشاک',
    badge: 'مدرن و لوکس',
    primaryFamily: 'Alexandria',
    cssStack: "'Alexandria', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    stylesheetHref: GOOGLE_PERSIAN_FONTS_HREF,
    sampleText: 'فاکتور فروش فروشگاه مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'readex_pro',
    label: 'ریدکس پرو',
    subtitle: 'مینیمال، مدرن و خوانا در ابعاد کوچک لیبل',
    badge: 'مینیمال و مدرن',
    primaryFamily: 'Readex Pro',
    cssStack: "'Readex Pro', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    stylesheetHref: GOOGLE_PERSIAN_FONTS_HREF,
    sampleText: 'فاکتور فروش فروشگاه مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'cairo',
    label: 'کایرو (قاهره)',
    subtitle: 'هندسی، پرقدرت و چشم‌نواز در تیترها',
    badge: 'هندسی و مدرن',
    primaryFamily: 'Cairo',
    cssStack: "'Cairo', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    stylesheetHref: GOOGLE_PERSIAN_FONTS_HREF,
    sampleText: 'فاکتور فروش فروشگاه مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'noto_naskh',
    label: 'نوتو نسخ رسمی',
    subtitle: 'اصیل، اداری و مجلسی برای فاکتورهای رسمی',
    badge: 'نسخ رسمی',
    primaryFamily: 'Noto Naskh Arabic',
    cssStack: "'Noto Naskh Arabic', 'Vazirmatn', 'Tahoma', serif",
    stylesheetHref: GOOGLE_PERSIAN_FONTS_HREF,
    sampleText: 'فاکتور فروش فروشگاه مِه — ۱,۲۵۰,۰۰۰ تومان',
  },
  {
    key: 'baloo',
    label: 'بالو فارسی',
    subtitle: 'نرم، گرد و صمیمی (ویژه فروشگاه پوشاک)',
    badge: 'فروشگاهی',
    primaryFamily: 'Baloo Bhaijaan 2',
    cssStack: "'Baloo Bhaijaan 2', 'Vazirmatn', 'Tahoma', system-ui, sans-serif",
    stylesheetHref: GOOGLE_PERSIAN_FONTS_HREF,
    sampleText: 'فاکتور فروش فروشگاه مِه — ۱,۲۵۰,۰۰۰ تومان',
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
 * Returns the HTML <link> tag(s) needed by print iframes and HTML exports
 * to load the currently selected Persian font cleanly and quickly.
 */
export function getActiveAppFontStylesheetLinksHtml(): string {
  const active = getActiveAppFontOption();
  if (!active.stylesheetHref) return '';
  return `<link rel="stylesheet" href="${active.stylesheetHref}" />`;
}

/**
 * Waits for the currently selected Persian font weights to finish loading
 * inside a target document (main page or hidden print iframe) before printing
 * or rasterizing to canvas, bounded by maxWaitMs so printing never stalls.
 */
export async function waitForActiveAppFont(
  targetDoc?: Document | null,
  maxWaitMs: number = 850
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
          new Promise<void>((resolve) => setTimeout(resolve, Math.min(500, maxWaitMs))),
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
