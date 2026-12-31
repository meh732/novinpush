/**
 * Model Context Protocol (MCP) Gateway for Hesabdari Meh
 * -----------------------------------------------------------------------------
 * Enables external AI clients (Gemini CLI, Gemini Custom Apps / Gems via OpenAPI,
 * Cursor, Claude Desktop, Antigravity, n8n, etc.) to read financial state and
 * automatically record validated double-entry accounting documents.
 *
 * Security model:
 *   - Shares PostgreSQL `api_proxy_keys` (SHA-256 hashed, timingSafeEqual check)
 *   - Enforces scopes (`mcp:read`, `mcp:write`), expiry, and sliding-window rate limits
 *   - Zero hardcoded credentials; never exposes password hashes or bot tokens
 *   - Strictly validates every double-entry voucher & recomputes invoice totals server-side
 *   - Logs every MCP call in `api_proxy_logs` (`direction = 'mcp'`) and `audit_logs`
 */

const crypto = require('crypto');
const { sha256Hex, safeEqualHex, createSlidingRateLimiter } = require('./api-proxy-gateway.cjs');

const PROTOCOL_VERSION = '2025-03-26';
const SUPPORTED_VERSIONS = new Set(['2024-11-05', '2025-03-26']);

// ---------- Helpers ----------
function toAsciiDigits(str) {
  return String(str || '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

function getTodayShamsi() {
  try {
    const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = toAsciiDigits(parts.find((p) => p.type === 'year')?.value || '1405').padStart(4, '0');
    const m = toAsciiDigits(parts.find((p) => p.type === 'month')?.value || '01').padStart(2, '0');
    const d = toAsciiDigits(parts.find((p) => p.type === 'day')?.value || '01').padStart(2, '0');
    return `${y}/${m}/${d}`;
  } catch {
    return '1405/01/01';
  }
}

function normalizeShamsiDate(raw) {
  const clean = toAsciiDigits(String(raw || '').trim()).replace(/-/g, '/');
  if (/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(clean)) {
    const [y, m, d] = clean.split('/');
    return `${y}/${m.padStart(2, '0')}/${d.padStart(2, '0')}`;
  }
  return getTodayShamsi();
}

function sanitizeBarcode(raw) {
  return toAsciiDigits(String(raw || ''))
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\x00-\x1F\x7F]/g, '')
    .trim()
    .slice(0, 128);
}

function parseFiniteNonNeg(val, fieldName) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0 || n > 1e15) {
    throw new Error(`مقدار عددی نامعتبر برای فیلد ${fieldName}`);
  }
  return Math.round(n);
}

function parseFinitePositive(val, fieldName) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0 || n > 1e15) {
    throw new Error(`مقدار فیلد ${fieldName} باید عدد مثبت معتبر باشد.`);
  }
  return n;
}

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

function findAccount(accounts, code, fallbackTitle) {
  const found = (accounts || []).find((a) => String(a.code) === String(code));
  if (found) return { code: String(found.code), title: String(found.title) };
  return { code: String(code), title: String(fallbackTitle || code) };
}

function computeNextNumber(list, key) {
  let max = 0;
  for (const row of list || []) {
    const n = Number(row?.[key] || 0);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max + 1;
}

function getBaseServerUrl(req) {
  const host = req.get('host') || 'localhost:3000';
  const proto = String(req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
  return `${proto}://${host}`;
}

// ---------- Tool Catalog (Read & Write) ----------
const MCP_TOOLS = [
  {
    name: 'get_financial_summary',
    title: 'خلاصه مالی و تراز',
    requiredScope: 'mcp:read',
    category: 'read',
    description:
      'دریافت خلاصه سریع وضعیت مالی فروشگاه شامل فروش، خرید، هزینه‌ها، موجودی نقد و بانک، تعداد اشخاص، کالاها و اسناد.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'list_accounts',
    title: 'فهرست کدینگ حساب‌ها',
    requiredScope: 'mcp:read',
    category: 'read',
    description:
      'دریافت سرفصل‌ها و کدهای حسابداری (کل و معین) برای استفاده دقیق در صدور سند حسابداری و ثبت هزینه.',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'جستجو در کد یا عنوان حساب (مثلا: اجاره، صندوق، فروش)' },
        level: { type: 'string', enum: ['group', 'kol', 'moein', 'tafsili'], description: 'فیلتر سطح حساب' },
        limit: { type: 'number', description: 'حداکثر تعداد نتیجه (پیش‌فرض ۱۰۰)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_contacts',
    title: 'فهرست اشخاص (مشتری و تامین‌کننده)',
    requiredScope: 'mcp:read',
    category: 'read',
    description: 'جستجو و دریافت لیست مشتریان، تامین‌کنندگان و شرکا.',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'نام، موبایل یا کد شخص' },
        type: { type: 'string', enum: ['customer', 'supplier', 'both', 'partner', 'employee', 'other'] },
        limit: { type: 'number', description: 'حداکثر تعداد (پیش‌فرض ۵۰)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_products',
    title: 'فهرست کالاها و موجودی',
    requiredScope: 'mcp:read',
    category: 'read',
    description: 'جستجوی کالاهای پوشاک بر اساس نام، کد یا بارکد به همراه موجودی، قیمت خرید و قیمت فروش.',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'نام کالا، کد یا بارکد/QR' },
        limit: { type: 'number', description: 'حداکثر تعداد (پیش‌فرض ۵۰)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_bank_accounts',
    title: 'فهرست صندوق، بانک و کارتخوان‌ها',
    requiredScope: 'mcp:read',
    category: 'read',
    description: 'دریافت شناسه و عنوان صندوق‌ها، حساب‌های بانکی و دستگاه‌های کارتخوان (POS) فعال.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'list_vouchers',
    title: 'فهرست اسناد حسابداری',
    requiredScope: 'mcp:read',
    category: 'read',
    description: 'دریافت آخرین اسناد حسابداری ثبت‌شده به همراه آرتیکل‌های بدهکار و بستانکار.',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'جستجو در شرح یا شماره سند' },
        limit: { type: 'number', description: 'حداکثر تعداد (پیش‌فرض ۲۰)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_invoices',
    title: 'فهرست فاکتورها',
    requiredScope: 'mcp:read',
    category: 'read',
    description: 'دریافت آخرین فاکتورهای فروش، خرید و مرجوعی.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['sales', 'purchase', 'sales_return', 'purchase_return'] },
        limit: { type: 'number', description: 'حداکثر تعداد (پیش‌فرض ۲۰)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_expenses',
    title: 'فهرست هزینه‌ها',
    requiredScope: 'mcp:read',
    category: 'read',
    description: 'دریافت لیست هزینه‌های ثبت‌شده به همراه حساب هزینه و وضعیت پرداخت.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'حداکثر تعداد (پیش‌فرض ۳۰)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_debtors_creditors',
    title: 'گزارش بدهکاران و بستانکاران',
    requiredScope: 'mcp:read',
    category: 'read',
    description: 'محاسبه مانده حساب اشخاص (بدهکاران ۱۰۳۰۱ و بستانکاران ۳۰۱۰۱) بر اساس اسناد ثبت‌شده.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'حداکثر تعداد (پیش‌فرض ۵۰)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'create_journal_voucher',
    title: 'ثبت سند حسابداری دوبل',
    requiredScope: 'mcp:write',
    category: 'write',
    description:
      'ثبت خودکار یک سند حسابداری متوازن (جمع بدهکار باید دقیقاً برابر جمع بستانکار باشد). قبل از صدا زدن، کد حساب‌ها را با list_accounts بررسی کنید.',
    inputSchema: {
      type: 'object',
      required: ['description', 'items'],
      properties: {
        date: { type: 'string', description: 'تاریخ شمسی به فرمت YYYY/MM/DD (خالی = امروز)' },
        description: { type: 'string', description: 'شرح کلی سند حسابداری' },
        referenceNumber: { type: 'string', description: 'شماره عطف / مرجع برای جلوگیری از ثبت تکراری' },
        status: { type: 'string', enum: ['draft', 'permanent'], description: 'پیش‌فرض permanent' },
        items: {
          type: 'array',
          minItems: 2,
          description: 'آرتیکل‌های سند (حداقل ۲ ردیف، جمع debit برابر جمع credit)',
          items: {
            type: 'object',
            required: ['accountCode', 'debit', 'credit'],
            properties: {
              accountCode: { type: 'string', description: 'کد حساب معین از list_accounts' },
              accountTitle: { type: 'string', description: 'عنوان حساب (اختیاری)' },
              contactId: { type: 'string', description: 'شناسه شخص مرتبط (اختیاری)' },
              description: { type: 'string', description: 'شرح ردیف' },
              debit: { type: 'number', description: 'مبلغ بدهکار' },
              credit: { type: 'number', description: 'مبلغ بستانکار' },
            },
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'create_expense',
    title: 'ثبت هزینه + سند خودکار',
    requiredScope: 'mcp:write',
    category: 'write',
    description:
      'ثبت هزینه (نقدی، بانکی، کارتخوان یا نسیه/پرداختنی) و صدور خودکار سند حسابداری دوبل متوازن آن.',
    inputSchema: {
      type: 'object',
      required: ['accountCode', 'amount', 'paymentType', 'description'],
      properties: {
        date: { type: 'string', description: 'تاریخ شمسی YYYY/MM/DD (خالی = امروز)' },
        accountCode: { type: 'string', description: 'کد حساب هزینه (مثلا ۷۰۱۰۱ یا سایر کدهای ۷xxxx از list_accounts)' },
        amount: { type: 'number', description: 'مبلغ هزینه به واحد پول سیستم' },
        paymentType: { type: 'string', enum: ['cash', 'bank', 'credit'], description: 'cash=صندوق، bank=بانک/کارتخوان، credit=نسیه/پرداختنی' },
        sourceAccountId: { type: 'string', description: 'شناسه صندوق یا بانک از list_bank_accounts (برای cash/bank)' },
        beneficiary: { type: 'string', description: 'نام دریافت‌کننده یا طرف حساب' },
        trackingNumber: { type: 'string', description: 'شماره پیگیری یا قبض' },
        description: { type: 'string', description: 'شرح دقیق هزینه' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'create_contact',
    title: 'تعریف شخص جدید',
    requiredScope: 'mcp:write',
    category: 'write',
    description: 'ثبت مشتری، تامین‌کننده، شریک یا کارمند جدید در دفتر اشخاص.',
    inputSchema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', description: 'نام کامل شخص یا فروشگاه' },
        type: { type: 'string', enum: ['customer', 'supplier', 'both', 'partner', 'employee', 'other'] },
        mobile: { type: 'string', description: 'شماره موبایل' },
        phone: { type: 'string', description: 'شماره ثابت' },
        companyName: { type: 'string', description: 'نام شرکت / برند' },
        address: { type: 'string', description: 'آدرس' },
        notes: { type: 'string', description: 'توضیحات' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'create_product',
    title: 'تعریف کالای جدید',
    requiredScope: 'mcp:write',
    category: 'write',
    description: 'تعریف کالای جدید پوشاک همراه با بارکد، قیمت خرید، قیمت فروش و موجودی اولیه.',
    inputSchema: {
      type: 'object',
      required: ['title', 'buyPrice', 'salePrice'],
      properties: {
        title: { type: 'string', description: 'نام کالا (مثلا: شلوار جین آبی)' },
        code: { type: 'string', description: 'کد کالا (اختیاری - در صورت خالی بودن خودکار ساخته می‌شود)' },
        barcode: { type: 'string', description: 'بارکد یا متن QR کالا' },
        unit: { type: 'string', description: 'واحد کالا (پیش‌فرض: عدد)' },
        buyPrice: { type: 'number', description: 'قیمت خرید واحد' },
        salePrice: { type: 'number', description: 'قیمت فروش واحد' },
        initialStock: { type: 'number', description: 'موجودی اولیه (پیش‌فرض ۰)' },
        reorderPoint: { type: 'number', description: 'نقطه سفارش (پیش‌فرض ۲)' },
        description: { type: 'string', description: 'توضیحات' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'create_invoice',
    title: 'ثبت فاکتور خرید/فروش + سند خودکار',
    requiredScope: 'mcp:write',
    category: 'write',
    description:
      'ثبت فاکتور فروش، خرید یا مرجوعی، محاسبه دقیق جمع/تخفیف/مالیات روی سرور، بروزرسانی موجودی انبار و صدور خودکار سند حسابداری متوازن.',
    inputSchema: {
      type: 'object',
      required: ['type', 'items'],
      properties: {
        type: { type: 'string', enum: ['sales', 'purchase', 'sales_return', 'purchase_return'] },
        date: { type: 'string', description: 'تاریخ شمسی YYYY/MM/DD (خالی = امروز)' },
        contactId: { type: 'string', description: 'شناسه شخص از list_contacts' },
        contactName: { type: 'string', description: 'نام شخص (اگر شناسه ندهید یا مشتری گذری باشد)' },
        invoiceDiscount: { type: 'number', description: 'تخفیف مبلغی پای فاکتور (اختیاری)' },
        paymentMode: { type: 'string', enum: ['credit', 'cash', 'bank'], description: 'نحوه تسویه کل فاکتور (پیش‌فرض credit=نسیه در حساب)' },
        sourceAccountId: { type: 'string', description: 'شناسه صندوق یا بانک برای تسویه نقدی/بانکی' },
        notes: { type: 'string', description: 'توضیحات یا شماره مرجع فاکتور' },
        items: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            required: ['quantity', 'unitPrice'],
            properties: {
              productId: { type: 'string', description: 'شناسه کالا از list_products' },
              barcode: { type: 'string', description: 'یا بارکد/کد کالا' },
              productTitle: { type: 'string', description: 'عنوان کالا (اگر productId داده نشود)' },
              quantity: { type: 'number', description: 'تعداد' },
              unitPrice: { type: 'number', description: 'قیمت واحد' },
              discountAmount: { type: 'number', description: 'تخفیف مبلغی ردیف (اختیاری)' },
              taxPercent: { type: 'number', description: 'درصد مالیات ردیف (پیش‌فرض ۰)' },
            },
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
  },
];

const MCP_PROMPTS = [
  {
    name: 'daily_financial_brief',
    description: 'خلاصه امروز فروشگاه: فروش، خرید، هزینه‌ها، موجودی نقد و بانک و مانده بدهکاران/بستانکاران.',
    arguments: [],
  },
  {
    name: 'record_expense_from_receipt',
    description: 'ثبت خودکار هزینه از روی متن رسید یا فاکتور قبض پس از بررسی حساب‌های هزینه.',
    arguments: [{ name: 'receipt_text', description: 'متن یا توضیحات رسید هزینه', required: true }],
  },
];

function buildOpenApiSpec(baseUrl) {
  const paths = {};
  for (const tool of MCP_TOOLS) {
    paths[`/api/mcp/tools/${tool.name}`] = {
      post: {
        operationId: tool.name,
        summary: tool.title,
        description: tool.description,
        'x-required-scope': tool.requiredScope,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: tool.inputSchema,
            },
          },
        },
        responses: {
          200: {
            description: 'نتیجه اجرای ابزار حسابداری',
            content: {
              'application/json': {
                schema: { type: 'object' },
              },
            },
          },
          400: { description: 'خطای اعتبارسنجی یا توازن سند' },
          401: { description: 'کلید API نامعتبر یا غایب' },
          403: { description: 'عدم وجود دسترسی (scope) لازم' },
        },
      },
    };
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'Hesabdari Meh MCP & Accounting AI API',
      version: '1.0.0',
      description:
        'اتصال مستقیم جمینای و ابزارهای هوش مصنوعی برای دریافت گزارش‌ها و ثبت خودکار اسناد حسابداری، هزینه‌ها و فاکتورها.',
    },
    servers: [{ url: baseUrl }],
    components: {
      securitySchemes: {
        BearerAuth: { type: 'http', scheme: 'bearer' },
        ApiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-API-Key' },
      },
    },
    security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
    paths,
  };
}

// ---------- Gateway Factory ----------
function mountMcpGateway(app, { pgEngine, requireAdmin, broadcastDatabaseUpdate }) {
  const rateLimiter = createSlidingRateLimiter();

  async function logMcpCall({ routeSlug, method, statusCode, latencyMs, actor, clientIp, errorSummary = '' }) {
    try {
      const id = makeId('mlog');
      await pgEngine.query(
        `INSERT INTO api_proxy_logs (id, direction, route_slug, method, status_code, latency_ms, actor, client_ip, error_summary, created_at)
         VALUES ($1, 'mcp', $2, $3, $4, $5, $6, $7, $8, NOW())`,
        [
          id,
          String(routeSlug || 'mcp:rpc').slice(0, 80),
          String(method || 'POST').slice(0, 12),
          Number(statusCode || 0),
          Math.max(0, Math.round(Number(latencyMs || 0))),
          String(actor || 'mcp').slice(0, 120),
          String(clientIp || '').slice(0, 64),
          String(errorSummary || '').slice(0, 300),
        ]
      );
    } catch {
      // Never break MCP response on log failure
    }
  }

  function extractRawApiKey(req) {
    const headerKey = String(req.headers['x-api-key'] || '').trim();
    if (headerKey) return headerKey;
    const auth = String(req.headers.authorization || '').trim();
    if (auth.toLowerCase().startsWith('bearer ')) {
      return auth.slice(7).trim();
    }
    return '';
  }

  async function authenticateMcpKey(req, requiredScope) {
    const startMs = Date.now();
    const rawKey = extractRawApiKey(req);
    if (!rawKey) {
      await logMcpCall({
        routeSlug: `mcp:${req.path.replace(/^\/api\/mcp\/?/, '') || 'rpc'}`,
        method: req.method,
        statusCode: 401,
        latencyMs: Date.now() - startMs,
        actor: 'anonymous',
        clientIp: req.ip || '',
        errorSummary: 'Missing MCP API key',
      });
      return { ok: false, status: 401, error: 'Missing Authorization Bearer or X-API-Key header.' };
    }

    const incomingHash = sha256Hex(rawKey);
    const keysRes = await pgEngine.query('SELECT * FROM api_proxy_keys WHERE is_active = TRUE');
    const matched = keysRes.rows.find((row) => safeEqualHex(row.key_hash, incomingHash));

    if (!matched) {
      await logMcpCall({
        routeSlug: 'mcp:auth',
        method: req.method,
        statusCode: 401,
        latencyMs: Date.now() - startMs,
        actor: 'invalid_key',
        clientIp: req.ip || '',
        errorSummary: 'Invalid or revoked API key',
      });
      return { ok: false, status: 401, error: 'Invalid or revoked API key.' };
    }

    if (matched.expires_at && new Date(matched.expires_at).getTime() < Date.now()) {
      return { ok: false, status: 401, error: 'API key has expired.' };
    }

    const rl = rateLimiter(`mcp:${matched.id}`, Number(matched.rate_limit_per_min || 60));
    if (!rl.allowed) {
      await logMcpCall({
        routeSlug: 'mcp:ratelimit',
        method: req.method,
        statusCode: 429,
        latencyMs: Date.now() - startMs,
        actor: matched.key_prefix,
        clientIp: req.ip || '',
        errorSummary: 'Rate limit exceeded',
      });
      return { ok: false, status: 429, error: 'Rate limit exceeded.' };
    }

    const scopes = Array.isArray(matched.scopes) ? matched.scopes : [];
    const hasScope =
      !requiredScope ||
      scopes.includes(requiredScope) ||
      (requiredScope === 'mcp:read' && scopes.includes('mcp:write'));

    if (!hasScope) {
      await logMcpCall({
        routeSlug: 'mcp:scope',
        method: req.method,
        statusCode: 403,
        latencyMs: Date.now() - startMs,
        actor: matched.key_prefix,
        clientIp: req.ip || '',
        errorSummary: `Missing scope: ${requiredScope}`,
      });
      return { ok: false, status: 403, error: `Forbidden: API key lacks required scope '${requiredScope}'.` };
    }

    try {
      await pgEngine.query('UPDATE api_proxy_keys SET last_used_at = NOW(), last_ip = $1 WHERE id = $2', [
        String(req.ip || '').slice(0, 64),
        matched.id,
      ]);
    } catch {
      // ignore non-critical timestamp update error
    }

    return { ok: true, keyRow: matched, scopes };
  }

  async function executeTool(toolName, rawArgs, actorLabel, clientIp) {
    const startMs = Date.now();
    const args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {};
    const toolDef = MCP_TOOLS.find((t) => t.name === toolName);
    if (!toolDef) {
      throw Object.assign(new Error(`ابزار ناشناخته: ${toolName}`), { statusCode: 404 });
    }

    const db = await pgEngine.getDatabaseSnapshot();
    const accounts = db.accounts || [];
    const contacts = db.contacts || [];
    const products = db.products || [];
    const bankAccounts = db.bankAccounts || [];
    const vouchers = db.vouchers || [];
    const invoices = db.invoices || [];
    const expenses = db.expenses || [];
    const currency = db.settings?.currency || 'تومان';
    let lastMutationSnap = null;

    const persistEntity = async (collection, item) => {
      const res = await pgEngine.mutateEntity({
        collection,
        action: 'upsert',
        item,
        id: item.id,
        clientId: `mcp_${actorLabel}`,
        clientTimestamp: new Date().toISOString(),
      });
      lastMutationSnap = res;
      return res;
    };

    const appendMcpAudit = async (entityLabel, details) => {
      try {
        await pgEngine.appendAuditLog({
          userId: 'mcp_ai',
          username: `mcp:${actorLabel}`,
          fullName: 'هوش مصنوعی (MCP)',
          role: 'ai_agent',
          actionType: 'create',
          module: 'mcp',
          entityLabel,
          details,
        });
      } catch {
        // ignore audit failure
      }
    };

    let output;
    try {
      switch (toolName) {
        case 'get_financial_summary': {
          let salesTotal = 0;
          let purchaseTotal = 0;
          let salesReturnTotal = 0;
          for (const inv of invoices) {
            const gt = Number(inv.grandTotal || 0);
            if (inv.type === 'sales') salesTotal += gt;
            else if (inv.type === 'purchase') purchaseTotal += gt;
            else if (inv.type === 'sales_return') salesReturnTotal += gt;
          }
          const expenseTotal = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
          output = {
            currency,
            todayShamsi: getTodayShamsi(),
            companyName: db.settings?.companyName || '',
            totals: {
              salesTotal,
              salesReturnTotal,
              netSales: salesTotal - salesReturnTotal,
              purchaseTotal,
              expenseTotal,
            },
            counts: {
              contacts: contacts.length,
              products: products.length,
              invoices: invoices.length,
              vouchers: vouchers.length,
              expenses: expenses.length,
              bankAccounts: bankAccounts.filter((b) => b.isActive !== false).length,
            },
          };
          break;
        }

        case 'list_accounts': {
          const search = toAsciiDigits(String(args.search || '').trim()).toLowerCase();
          const level = String(args.level || '').trim();
          const limit = Math.min(300, Math.max(1, Number(args.limit) || 100));
          const list = accounts
            .filter((a) => (!level || a.level === level))
            .filter((a) => {
              if (!search) return true;
              return (
                String(a.code || '').toLowerCase().includes(search) ||
                String(a.title || '').toLowerCase().includes(search)
              );
            })
            .slice(0, limit)
            .map((a) => ({
              code: a.code,
              title: a.title,
              level: a.level,
              nature: a.nature,
              parentCode: a.parentCode || '',
            }));
          output = { count: list.length, accounts: list };
          break;
        }

        case 'list_contacts': {
          const search = toAsciiDigits(String(args.search || '').trim()).toLowerCase();
          const type = String(args.type || '').trim();
          const limit = Math.min(200, Math.max(1, Number(args.limit) || 50));
          const list = contacts
            .filter((c) => (!type || c.type === type))
            .filter((c) => {
              if (!search) return true;
              return (
                String(c.name || '').toLowerCase().includes(search) ||
                String(c.code || '').toLowerCase().includes(search) ||
                String(c.mobile || '').toLowerCase().includes(search) ||
                String(c.phone || '').toLowerCase().includes(search)
              );
            })
            .slice(0, limit)
            .map((c) => ({
              id: c.id,
              code: c.code,
              name: c.name,
              companyName: c.companyName || '',
              type: c.type,
              mobile: c.mobile || '',
              phone: c.phone || '',
            }));
          output = { count: list.length, contacts: list };
          break;
        }

        case 'list_products': {
          const search = toAsciiDigits(String(args.search || '').trim()).toLowerCase();
          const limit = Math.min(200, Math.max(1, Number(args.limit) || 50));
          const list = products
            .filter((p) => {
              if (!search) return true;
              return (
                String(p.title || '').toLowerCase().includes(search) ||
                String(p.code || '').toLowerCase().includes(search) ||
                String(p.barcode || '').toLowerCase().includes(search)
              );
            })
            .slice(0, limit)
            .map((p) => ({
              id: p.id,
              code: p.code,
              barcode: p.barcode || '',
              title: p.title,
              unit: p.unit || 'عدد',
              stockQuantity: Number(p.stockQuantity || 0),
              buyPrice: Number(p.buyPrice || 0),
              salePrice: Number(p.salePrice || 0),
            }));
          output = { count: list.length, currency, products: list };
          break;
        }

        case 'list_bank_accounts': {
          const list = bankAccounts
            .filter((b) => b.isActive !== false)
            .map((b) => ({
              id: b.id,
              code: b.code,
              title: b.title,
              type: b.type,
              bankName: b.bankName || '',
              initialBalance: Number(b.initialBalance || 0),
            }));
          output = { count: list.length, bankAccounts: list };
          break;
        }

        case 'list_vouchers': {
          const search = toAsciiDigits(String(args.search || '').trim()).toLowerCase();
          const limit = Math.min(100, Math.max(1, Number(args.limit) || 20));
          const list = vouchers
            .filter((v) => {
              if (!search) return true;
              return (
                String(v.voucherNumber || '').includes(search) ||
                String(v.description || '').toLowerCase().includes(search)
              );
            })
            .slice(0, limit)
            .map((v) => ({
              id: v.id,
              voucherNumber: v.voucherNumber,
              date: v.date,
              description: v.description,
              type: v.type || 'manual',
              status: v.status || 'permanent',
              totalDebit: Number(v.totalDebit || 0),
              totalCredit: Number(v.totalCredit || 0),
              itemsCount: Array.isArray(v.items) ? v.items.length : 0,
            }));
          output = { count: list.length, currency, vouchers: list };
          break;
        }

        case 'list_invoices': {
          const type = String(args.type || '').trim();
          const limit = Math.min(100, Math.max(1, Number(args.limit) || 20));
          const list = invoices
            .filter((inv) => (!type || inv.type === type))
            .slice(0, limit)
            .map((inv) => ({
              id: inv.id,
              invoiceNumber: inv.invoiceNumber,
              type: inv.type,
              date: inv.date,
              contactName: inv.contactName,
              grandTotal: Number(inv.grandTotal || 0),
              itemsCount: Array.isArray(inv.items) ? inv.items.length : 0,
              notes: inv.notes || '',
            }));
          output = { count: list.length, currency, invoices: list };
          break;
        }

        case 'list_expenses': {
          const limit = Math.min(100, Math.max(1, Number(args.limit) || 30));
          const list = expenses.slice(0, limit).map((e) => ({
            id: e.id,
            expenseNumber: e.expenseNumber,
            date: e.date,
            accountCode: e.accountCode,
            accountTitle: e.accountTitle,
            amount: Number(e.amount || 0),
            paymentType: e.paymentType,
            sourceAccountTitle: e.sourceAccountTitle || '',
            beneficiary: e.beneficiary || '',
            description: e.description || '',
          }));
          output = { count: list.length, currency, expenses: list };
          break;
        }

        case 'get_debtors_creditors': {
          const limit = Math.min(200, Math.max(1, Number(args.limit) || 50));
          const balMap = new Map();
          for (const c of contacts) {
            balMap.set(c.id, { id: c.id, name: c.name, type: c.type, debit: 0, credit: 0 });
          }
          for (const v of vouchers) {
            for (const it of v.items || []) {
              if (it.contactId && balMap.has(it.contactId) && (it.accountCode === '10301' || it.accountCode === '30101')) {
                const row = balMap.get(it.contactId);
                row.debit += Number(it.debit || 0);
                row.credit += Number(it.credit || 0);
              }
            }
          }
          const rows = Array.from(balMap.values())
            .map((r) => ({ ...r, balance: r.debit - r.credit }))
            .filter((r) => r.balance !== 0)
            .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance))
            .slice(0, limit);
          output = { currency, count: rows.length, rows };
          break;
        }

        case 'create_journal_voucher': {
          const description = String(args.description || '').trim().slice(0, 400);
          if (!description) throw Object.assign(new Error('شرح سند حسابداری الزامی است.'), { statusCode: 400 });
          const refNum = String(args.referenceNumber || '').trim().slice(0, 80);
          if (refNum && vouchers.some((v) => v.referenceNumber && String(v.referenceNumber) === refNum)) {
            throw Object.assign(new Error(`سند با شماره مرجع ${refNum} قبلاً ثبت شده است.`), { statusCode: 409 });
          }

          if (!Array.isArray(args.items) || args.items.length < 2) {
            throw Object.assign(new Error('سند حسابداری باید حداقل شامل ۲ آرتیکل باشد.'), { statusCode: 400 });
          }

          let totalDebit = 0;
          let totalCredit = 0;
          const items = args.items.map((rawItem, idx) => {
            const code = toAsciiDigits(String(rawItem?.accountCode || '').trim());
            const acc = accounts.find((a) => String(a.code) === code);
            if (!acc) {
              throw Object.assign(new Error(`کد حساب «${code}» در کدینگ سیستم یافت نشد. ابتدا list_accounts را صدا بزنید.`), {
                statusCode: 400,
              });
            }
            const debit = parseFiniteNonNeg(rawItem?.debit || 0, `debit ردیف ${idx + 1}`);
            const credit = parseFiniteNonNeg(rawItem?.credit || 0, `credit ردیف ${idx + 1}`);
            if ((debit > 0 && credit > 0) || (debit === 0 && credit === 0)) {
              throw Object.assign(
                new Error(`ردیف ${idx + 1}: دقیقاً یکی از مبلغ بدهکار یا بستانکار باید بزرگ‌تر از صفر باشد.`),
                { statusCode: 400 }
              );
            }
            totalDebit += debit;
            totalCredit += credit;
            const contactId = rawItem?.contactId ? String(rawItem.contactId).trim() : undefined;
            const contact = contactId ? contacts.find((c) => c.id === contactId) : undefined;
            return {
              id: makeId('vi'),
              accountCode: String(acc.code),
              accountTitle: String(rawItem?.accountTitle || acc.title).trim().slice(0, 160),
              contactId: contact ? contact.id : undefined,
              tafsiliId: contact ? contact.id : undefined,
              tafsiliTitle: contact ? contact.name : undefined,
              description: String(rawItem?.description || description).trim().slice(0, 300),
              debit,
              credit,
            };
          });

          if (totalDebit <= 0 || totalDebit !== totalCredit) {
            throw Object.assign(
              new Error(`سند متوازن نیست! جمع بدهکار (${totalDebit}) باید دقیقاً برابر جمع بستانکار (${totalCredit}) باشد.`),
              { statusCode: 400 }
            );
          }

          const voucherNumber = computeNextNumber(vouchers, 'voucherNumber');
          const voucher = {
            id: makeId('vch'),
            voucherNumber,
            date: normalizeShamsiDate(args.date),
            gregorianDate: new Date().toISOString(),
            description,
            referenceNumber: refNum || `MCP-${voucherNumber}`,
            totalDebit,
            totalCredit,
            type: 'manual',
            status: args.status === 'draft' ? 'draft' : 'permanent',
            isAutoGenerated: false,
            sourceType: 'manual',
            items,
            createdAt: new Date().toISOString(),
          };

          await persistEntity('vouchers', voucher);
          await appendMcpAudit(`ثبت سند حسابداری #${voucherNumber} (MCP)`, `${description} | مبلغ: ${totalDebit} ${currency}`);
          output = { ok: true, currency, voucher };
          break;
        }

        case 'create_expense': {
          const amount = parseFiniteNonNeg(args.amount, 'amount');
          if (amount <= 0) throw Object.assign(new Error('مبلغ هزینه باید بزرگ‌تر از صفر باشد.'), { statusCode: 400 });
          const description = String(args.description || '').trim().slice(0, 400);
          if (!description) throw Object.assign(new Error('شرح هزینه الزامی است.'), { statusCode: 400 });

          const accCode = toAsciiDigits(String(args.accountCode || '').trim());
          const expAcc = accounts.find((a) => String(a.code) === accCode);
          if (!expAcc) {
            throw Object.assign(new Error(`کد حساب هزینه «${accCode}» یافت نشد.`), { statusCode: 400 });
          }

          const paymentType = ['cash', 'bank', 'credit'].includes(args.paymentType) ? args.paymentType : 'bank';
          let sourceAcc = null;
          if (paymentType !== 'credit') {
            if (args.sourceAccountId) {
              sourceAcc = bankAccounts.find((b) => b.id === String(args.sourceAccountId) && b.isActive !== false);
              if (!sourceAcc) {
                throw Object.assign(new Error('حساب صندوق/بانک انتخاب‌شده یافت نشد.'), { statusCode: 400 });
              }
            } else {
              sourceAcc =
                bankAccounts.find((b) => b.isActive !== false && (paymentType === 'cash' ? b.type === 'cash' : b.type === 'bank' || b.type === 'pos')) ||
                bankAccounts.find((b) => b.isActive !== false) ||
                null;
              if (!sourceAcc) {
                throw Object.assign(new Error('هیچ صندوق یا حساب بانکی فعالی تعریف نشده است.'), { statusCode: 400 });
              }
            }
          }

          const date = normalizeShamsiDate(args.date);
          const expenseNumber = computeNextNumber(expenses, 'expenseNumber');
          const voucherNumber = computeNextNumber(vouchers, 'voucherNumber');
          const voucherId = makeId('vch');
          const expenseId = makeId('exp');

          const creditAccMeta =
            paymentType === 'credit'
              ? findAccount(accounts, '30101', 'تامین‌کنندگان کالا و خدمات (بستانکاران)')
              : sourceAcc?.type === 'cash'
              ? findAccount(accounts, '10101', 'صندوق‌ها')
              : sourceAcc?.type === 'pos'
              ? findAccount(accounts, '10104', 'دستگاه‌های کارتخوان (POS)')
              : findAccount(accounts, '10102', 'حساب‌های بانکی ریالی');

          const voucher = {
            id: voucherId,
            voucherNumber,
            date,
            gregorianDate: new Date().toISOString(),
            description: `ثبت هزینه #${expenseNumber} (MCP): ${description}`,
            referenceNumber: `EXP-${expenseNumber}`,
            totalDebit: amount,
            totalCredit: amount,
            type: 'expense',
            status: 'permanent',
            isAutoGenerated: true,
            sourceType: 'expense',
            sourceId: expenseId,
            items: [
              {
                id: makeId('vi'),
                accountCode: String(expAcc.code),
                accountTitle: String(expAcc.title),
                description,
                debit: amount,
                credit: 0,
              },
              {
                id: makeId('vi'),
                accountCode: creditAccMeta.code,
                accountTitle: creditAccMeta.title,
                tafsiliId: sourceAcc?.id,
                tafsiliTitle: sourceAcc?.title || String(args.beneficiary || '').trim() || undefined,
                description: paymentType === 'credit' ? `هزینه نسیه / پرداختنی: ${description}` : `پرداخت از ${sourceAcc?.title || creditAccMeta.title}`,
                debit: 0,
                credit: amount,
              },
            ],
            createdAt: new Date().toISOString(),
          };

          const expense = {
            id: expenseId,
            expenseNumber,
            date,
            accountCode: String(expAcc.code),
            accountTitle: String(expAcc.title),
            title: String(expAcc.title),
            amount,
            paymentType,
            sourceAccountId: sourceAcc?.id,
            sourceAccountTitle: sourceAcc?.title,
            trackingNumber: String(args.trackingNumber || '').trim().slice(0, 80),
            beneficiary: String(args.beneficiary || '').trim().slice(0, 120),
            description,
            voucherId,
            createdAt: new Date().toISOString(),
          };

          await persistEntity('vouchers', voucher);
          await persistEntity('expenses', expense);
          await appendMcpAudit(`ثبت هزینه #${expenseNumber} (MCP)`, `${expAcc.title} | ${amount} ${currency} | سند #${voucherNumber}`);
          output = { ok: true, currency, expense, voucherNumber };
          break;
        }

        case 'create_contact': {
          const name = String(args.name || '').trim().slice(0, 140);
          if (!name) throw Object.assign(new Error('نام شخص الزامی است.'), { statusCode: 400 });
          const nextNum = contacts.length + 1001;
          const contact = {
            id: makeId('cnt'),
            code: String(nextNum),
            name,
            companyName: String(args.companyName || '').trim().slice(0, 140),
            type: ['customer', 'supplier', 'both', 'partner', 'employee', 'other'].includes(args.type) ? args.type : 'customer',
            phone: toAsciiDigits(String(args.phone || '').trim()).slice(0, 32),
            mobile: toAsciiDigits(String(args.mobile || '').trim()).slice(0, 32),
            address: String(args.address || '').trim().slice(0, 300),
            creditLimit: 0,
            initialBalance: 0,
            initialBalanceType: 'none',
            notes: String(args.notes || 'تعریف‌شده توسط هوش مصنوعی (MCP)').trim().slice(0, 300),
            createdAt: new Date().toISOString(),
          };
          await persistEntity('contacts', contact);
          await appendMcpAudit(`تعریف شخص جدید (MCP)`, `${contact.name} (${contact.code})`);
          output = { ok: true, contact };
          break;
        }

        case 'create_product': {
          const title = String(args.title || '').trim().slice(0, 160);
          if (!title) throw Object.assign(new Error('نام کالا الزامی است.'), { statusCode: 400 });
          const buyPrice = parseFiniteNonNeg(args.buyPrice, 'buyPrice');
          const salePrice = parseFiniteNonNeg(args.salePrice, 'salePrice');
          const initialStock = args.initialStock !== undefined ? parseFiniteNonNeg(args.initialStock, 'initialStock') : 0;
          const reorderPoint = args.reorderPoint !== undefined ? parseFiniteNonNeg(args.reorderPoint, 'reorderPoint') : 2;
          const barcode = sanitizeBarcode(args.barcode || '');

          if (barcode && products.some((p) => sanitizeBarcode(p.barcode || '') === barcode)) {
            throw Object.assign(new Error(`کالایی با بارکد «${barcode}» از قبل در سیستم وجود دارد.`), { statusCode: 409 });
          }

          const code = toAsciiDigits(String(args.code || '').trim()).slice(0, 48) || String(1000 + products.length + 1);
          if (products.some((p) => String(p.code || '') === code)) {
            throw Object.assign(new Error(`کالایی با کد «${code}» از قبل وجود دارد.`), { statusCode: 409 });
          }

          const defaultCat = (db.categories || [])[0];
          const product = {
            id: makeId('prd'),
            code,
            barcode: barcode || undefined,
            title,
            categoryId: defaultCat?.id || 'cat-apparel',
            categoryTitle: defaultCat?.title || 'پوشاک',
            productKind: 'apparel',
            unit: String(args.unit || 'عدد').trim().slice(0, 24) || 'عدد',
            buyPrice,
            salePrice,
            stockQuantity: initialStock,
            initialStock,
            reorderPoint,
            description: String(args.description || 'تعریف‌شده توسط هوش مصنوعی (MCP)').trim().slice(0, 300),
          };
          await persistEntity('products', product);
          await appendMcpAudit(`تعریف کالای جدید (MCP)`, `${product.title} | کد: ${product.code} | بارکد: ${product.barcode || '-'}`);
          output = { ok: true, currency, product };
          break;
        }

        case 'create_invoice': {
          const type = ['sales', 'purchase', 'sales_return', 'purchase_return'].includes(args.type) ? args.type : 'sales';
          if (!Array.isArray(args.items) || args.items.length === 0) {
            throw Object.assign(new Error('فاکتور باید حداقل یک ردیف کالا داشته باشد.'), { statusCode: 400 });
          }

          let contact = args.contactId ? contacts.find((c) => c.id === String(args.contactId)) : null;
          if (!contact && args.contactName) {
            const needle = String(args.contactName).trim().toLowerCase();
            contact = contacts.find((c) => String(c.name || '').trim().toLowerCase() === needle) || null;
          }
          const contactId = contact?.id || 'walk-in';
          const contactName = contact?.name || String(args.contactName || 'مشتری حضوری (MCP)').trim().slice(0, 120);

          let subTotal = 0;
          let totalItemsDiscount = 0;
          let totalTax = 0;
          let totalCogs = 0;
          const stockDeltas = new Map();

          const invoiceItems = args.items.map((raw, idx) => {
            const qty = parseFinitePositive(raw?.quantity, `quantity ردیف ${idx + 1}`);
            const unitPrice = parseFiniteNonNeg(raw?.unitPrice, `unitPrice ردیف ${idx + 1}`);
            const discAmt = raw?.discountAmount ? parseFiniteNonNeg(raw.discountAmount, `discountAmount ردیف ${idx + 1}`) : 0;
            const taxPct = raw?.taxPercent ? Math.min(100, Math.max(0, Number(raw.taxPercent) || 0)) : 0;

            let matchedProd = raw?.productId ? products.find((p) => p.id === String(raw.productId)) : null;
            if (!matchedProd && raw?.barcode) {
              const bc = sanitizeBarcode(raw.barcode);
              matchedProd = products.find((p) => sanitizeBarcode(p.barcode || '') === bc || String(p.code) === bc) || null;
            }
            if (!matchedProd && raw?.productTitle) {
              const tNeedle = String(raw.productTitle).trim().toLowerCase();
              matchedProd = products.find((p) => String(p.title || '').trim().toLowerCase() === tNeedle) || null;
            }

            const gross = Math.round(qty * unitPrice);
            const netBeforeTax = Math.max(0, gross - discAmt);
            const taxAmount = Math.round((netBeforeTax * taxPct) / 100);
            const totalPrice = netBeforeTax + taxAmount;

            subTotal += gross;
            totalItemsDiscount += discAmt;
            totalTax += taxAmount;

            if (matchedProd) {
              const prevDelta = stockDeltas.get(matchedProd.id) || 0;
              const sign = type === 'purchase' || type === 'sales_return' ? 1 : -1;
              stockDeltas.set(matchedProd.id, prevDelta + sign * qty);
              if ((type === 'sales' || type === 'sales_return') && Number(matchedProd.buyPrice || 0) > 0) {
                totalCogs += Math.round(qty * Number(matchedProd.buyPrice || 0));
              }
            }

            return {
              id: makeId('ii'),
              productId: matchedProd?.id || `custom-${idx + 1}`,
              productCode: matchedProd?.code,
              productTitle: matchedProd?.title || String(raw?.productTitle || `کالا ${idx + 1}`).trim().slice(0, 140),
              unit: matchedProd?.unit || 'عدد',
              quantity: qty,
              unitPrice,
              discountPercent: gross > 0 ? Math.round((discAmt / gross) * 10000) / 100 : 0,
              discountAmount: discAmt,
              taxPercent: taxPct,
              taxAmount,
              totalPrice,
            };
          });

          const totalInvoiceDiscount = args.invoiceDiscount ? parseFiniteNonNeg(args.invoiceDiscount, 'invoiceDiscount') : 0;
          const grandTotal = Math.max(0, subTotal - totalItemsDiscount - totalInvoiceDiscount + totalTax);
          if (grandTotal <= 0) {
            throw Object.assign(new Error('مبلغ نهایی فاکتور باید بزرگ‌تر از صفر باشد.'), { statusCode: 400 });
          }

          const paymentMode = ['credit', 'cash', 'bank'].includes(args.paymentMode) ? args.paymentMode : 'credit';
          let sourceAcc = null;
          if (paymentMode !== 'credit') {
            sourceAcc = args.sourceAccountId
              ? bankAccounts.find((b) => b.id === String(args.sourceAccountId) && b.isActive !== false)
              : bankAccounts.find((b) => b.isActive !== false && (paymentMode === 'cash' ? b.type === 'cash' : b.type === 'bank' || b.type === 'pos')) ||
                bankAccounts.find((b) => b.isActive !== false);
          }

          const date = normalizeShamsiDate(args.date);
          const invoiceNumber = computeNextNumber(invoices, 'invoiceNumber');
          const voucherNumber = computeNextNumber(vouchers, 'voucherNumber');
          const invoiceId = makeId('inv');
          const voucherId = makeId('vch');

          const arAcc = findAccount(accounts, '10301', 'مشتریان تجاری داخلی (بدهکاران)');
          const apAcc = findAccount(accounts, '30101', 'تامین‌کنندگان کالا و خدمات (بستانکاران)');
          const invAcc = findAccount(accounts, '10401', 'موجودی کالای انبار مرکزی');
          const salesAcc = findAccount(accounts, '50101', 'فروش کالای بازرگانی');
          const salesRetAcc = findAccount(accounts, '50201', 'برگشت از فروش کالا');
          const discAcc = findAccount(accounts, '50202', 'تخفیفات نقدی اعطایی فروش');
          const cogsAcc = findAccount(accounts, '60101', 'بهای تمام‌شده کالای فروش‌رفته (COGS)');
          const vatSaleAcc = findAccount(accounts, '30301', 'مالیات و عوارض بر ارزش افزوده فروش');
          const vatBuyAcc = findAccount(accounts, '10502', 'مالیات بر ارزش افزوده خرید');

          const settleAcc =
            paymentMode === 'credit' || !sourceAcc
              ? type === 'sales' || type === 'sales_return'
                ? arAcc
                : apAcc
              : sourceAcc.type === 'cash'
              ? findAccount(accounts, '10101', 'صندوق‌ها')
              : sourceAcc.type === 'pos'
              ? findAccount(accounts, '10104', 'دستگاه‌های کارتخوان (POS)')
              : findAccount(accounts, '10102', 'حساب‌های بانکی ریالی');

          const vItems = [];
          const totalDiscount = totalItemsDiscount + totalInvoiceDiscount;

          if (type === 'sales') {
            vItems.push({
              id: makeId('vi'),
              accountCode: settleAcc.code,
              accountTitle: settleAcc.title,
              contactId: contact?.id,
              tafsiliId: sourceAcc?.id || contact?.id,
              tafsiliTitle: sourceAcc?.title || contactName,
              description: `فاکتور فروش #${invoiceNumber} - ${contactName}`,
              debit: grandTotal,
              credit: 0,
            });
            if (totalDiscount > 0) {
              vItems.push({
                id: makeId('vi'),
                accountCode: discAcc.code,
                accountTitle: discAcc.title,
                description: `تخفیف فاکتور فروش #${invoiceNumber}`,
                debit: totalDiscount,
                credit: 0,
              });
            }
            vItems.push({
              id: makeId('vi'),
              accountCode: salesAcc.code,
              accountTitle: salesAcc.title,
              description: `فروش کالا - فاکتور #${invoiceNumber}`,
              debit: 0,
              credit: subTotal,
            });
            if (totalTax > 0) {
              vItems.push({
                id: makeId('vi'),
                accountCode: vatSaleAcc.code,
                accountTitle: vatSaleAcc.title,
                description: `مالیات فروش - فاکتور #${invoiceNumber}`,
                debit: 0,
                credit: totalTax,
              });
            }
            if (totalCogs > 0) {
              vItems.push({
                id: makeId('vi'),
                accountCode: cogsAcc.code,
                accountTitle: cogsAcc.title,
                description: `بهای تمام‌شده فروش #${invoiceNumber}`,
                debit: totalCogs,
                credit: 0,
              });
              vItems.push({
                id: makeId('vi'),
                accountCode: invAcc.code,
                accountTitle: invAcc.title,
                description: `خروج کالا از انبار - فروش #${invoiceNumber}`,
                debit: 0,
                credit: totalCogs,
              });
            }
          } else if (type === 'purchase') {
            const netInventory = Math.max(0, subTotal - totalDiscount);
            vItems.push({
              id: makeId('vi'),
              accountCode: invAcc.code,
              accountTitle: invAcc.title,
              description: `ورود کالا - خرید #${invoiceNumber}`,
              debit: netInventory,
              credit: 0,
            });
            if (totalTax > 0) {
              vItems.push({
                id: makeId('vi'),
                accountCode: vatBuyAcc.code,
                accountTitle: vatBuyAcc.title,
                description: `مالیات خرید - فاکتور #${invoiceNumber}`,
                debit: totalTax,
                credit: 0,
              });
            }
            vItems.push({
              id: makeId('vi'),
              accountCode: settleAcc.code,
              accountTitle: settleAcc.title,
              contactId: contact?.id,
              tafsiliId: sourceAcc?.id || contact?.id,
              tafsiliTitle: sourceAcc?.title || contactName,
              description: `بستانکاری/پرداخت فاکتور خرید #${invoiceNumber} - ${contactName}`,
              debit: 0,
              credit: grandTotal,
            });
          } else if (type === 'sales_return') {
            const netRet = Math.max(0, subTotal - totalDiscount);
            vItems.push({
              id: makeId('vi'),
              accountCode: salesRetAcc.code,
              accountTitle: salesRetAcc.title,
              description: `برگشت از فروش #${invoiceNumber}`,
              debit: netRet,
              credit: 0,
            });
            if (totalTax > 0) {
              vItems.push({
                id: makeId('vi'),
                accountCode: vatSaleAcc.code,
                accountTitle: vatSaleAcc.title,
                description: `اصلاح مالیات برگشت از فروش #${invoiceNumber}`,
                debit: totalTax,
                credit: 0,
              });
            }
            vItems.push({
              id: makeId('vi'),
              accountCode: settleAcc.code,
              accountTitle: settleAcc.title,
              contactId: contact?.id,
              tafsiliId: sourceAcc?.id || contact?.id,
              tafsiliTitle: sourceAcc?.title || contactName,
              description: `تسویه برگشت از فروش #${invoiceNumber} - ${contactName}`,
              debit: 0,
              credit: grandTotal,
            });
            if (totalCogs > 0) {
              vItems.push({
                id: makeId('vi'),
                accountCode: invAcc.code,
                accountTitle: invAcc.title,
                description: `بازگشت کالا به انبار #${invoiceNumber}`,
                debit: totalCogs,
                credit: 0,
              });
              vItems.push({
                id: makeId('vi'),
                accountCode: cogsAcc.code,
                accountTitle: cogsAcc.title,
                description: `کاهش بهای تمام‌شده برگشت فروش #${invoiceNumber}`,
                debit: 0,
                credit: totalCogs,
              });
            }
          } else {
            // purchase_return
            const netRet = Math.max(0, subTotal - totalDiscount);
            vItems.push({
              id: makeId('vi'),
              accountCode: settleAcc.code,
              accountTitle: settleAcc.title,
              contactId: contact?.id,
              tafsiliId: sourceAcc?.id || contact?.id,
              tafsiliTitle: sourceAcc?.title || contactName,
              description: `برگشت از خرید #${invoiceNumber} - ${contactName}`,
              debit: grandTotal,
              credit: 0,
            });
            vItems.push({
              id: makeId('vi'),
              accountCode: invAcc.code,
              accountTitle: invAcc.title,
              description: `خروج کالا - برگشت از خرید #${invoiceNumber}`,
              debit: 0,
              credit: netRet,
            });
            if (totalTax > 0) {
              vItems.push({
                id: makeId('vi'),
                accountCode: vatBuyAcc.code,
                accountTitle: vatBuyAcc.title,
                description: `اصلاح مالیات برگشت از خرید #${invoiceNumber}`,
                debit: 0,
                credit: totalTax,
              });
            }
          }

          const totalDr = vItems.reduce((s, x) => s + Number(x.debit || 0), 0);
          const totalCr = vItems.reduce((s, x) => s + Number(x.credit || 0), 0);
          if (totalDr !== totalCr) {
            throw Object.assign(new Error(`خطای توازن سند خودکار فاکتور (${totalDr} != ${totalCr}).`), { statusCode: 400 });
          }

          const invoice = {
            id: invoiceId,
            invoiceNumber,
            type,
            date,
            contactId,
            contactName,
            items: invoiceItems,
            totalItemsDiscount,
            totalInvoiceDiscount,
            totalTax,
            subTotal,
            grandTotal,
            paidAmount: paymentMode === 'credit' ? 0 : grandTotal,
            paymentMethod: paymentMode,
            status: paymentMode === 'credit' ? 'unpaid' : 'paid',
            settlement: {
              cashPayments:
                paymentMode === 'cash' && sourceAcc
                  ? [{ id: makeId('cp'), cashId: sourceAcc.id, cashTitle: sourceAcc.title, amount: grandTotal }]
                  : [],
              bankPayments:
                paymentMode === 'bank' && sourceAcc
                  ? [
                      {
                        id: makeId('bp'),
                        bankId: sourceAcc.id,
                        bankTitle: sourceAcc.title,
                        amount: grandTotal,
                        trackingCode: sourceAcc.type === 'pos' ? 'POS' : 'CARD2CARD',
                      },
                    ]
                  : [],
              chequePayments: [],
              creditAmount: paymentMode === 'credit' ? grandTotal : 0,
              discountAmount: totalInvoiceDiscount,
            },
            notes: String(args.notes || 'ثبت‌شده توسط هوش مصنوعی (MCP)').trim().slice(0, 350),
            voucherId,
            channel: 'standard',
            createdAt: new Date().toISOString(),
          };

          const voucher = {
            id: voucherId,
            voucherNumber,
            date,
            gregorianDate: new Date().toISOString(),
            description: `سند خودکار فاکتور #${invoiceNumber} (${type}) - ${contactName} [MCP]`,
            referenceNumber: `INV-${invoiceNumber}`,
            totalDebit: totalDr,
            totalCredit: totalCr,
            type: type === 'purchase' || type === 'purchase_return' ? 'purchase' : 'sales',
            status: 'permanent',
            isAutoGenerated: true,
            sourceType: 'invoice',
            sourceId: invoiceId,
            items: vItems,
            createdAt: new Date().toISOString(),
          };

          // Persist updated products first, then voucher and invoice
          for (const [prodId, delta] of stockDeltas.entries()) {
            const existingProd = products.find((p) => p.id === prodId);
            if (!existingProd) continue;
            const updatedProd = {
              ...existingProd,
              stockQuantity: Math.max(0, Number(existingProd.stockQuantity || 0) + delta),
            };
            await persistEntity('products', updatedProd);
          }

          await persistEntity('vouchers', voucher);
          await persistEntity('invoices', invoice);
          await appendMcpAudit(
            `ثبت فاکتور #${invoiceNumber} (MCP)`,
            `${type} | ${contactName} | ${grandTotal} ${currency} | سند #${voucherNumber}`
          );

          output = { ok: true, currency, invoice, voucherNumber };
          break;
        }

        default:
          throw Object.assign(new Error(`ابزار پیاده‌سازی نشده: ${toolName}`), { statusCode: 404 });
      }

      if (lastMutationSnap && typeof broadcastDatabaseUpdate === 'function') {
        broadcastDatabaseUpdate(lastMutationSnap.data, `mcp_${actorLabel}`, { seqId: lastMutationSnap.seqId });
      }

      await logMcpCall({
        routeSlug: `mcp:${toolName}`,
        method: 'CALL',
        statusCode: 200,
        latencyMs: Date.now() - startMs,
        actor: actorLabel,
        clientIp,
      });

      return output;
    } catch (err) {
      await logMcpCall({
        routeSlug: `mcp:${toolName}`,
        method: 'CALL',
        statusCode: err?.statusCode || 400,
        latencyMs: Date.now() - startMs,
        actor: actorLabel,
        clientIp,
        errorSummary: err?.message || 'Tool execution failed',
      });
      throw err;
    }
  }

  // ==================== Public Descriptor & OpenAPI Schema (No Secrets / No Financial Data) ====================
  app.get('/api/mcp/openapi.json', (req, res) => {
    const baseUrl = getBaseServerUrl(req);
    res.json(buildOpenApiSpec(baseUrl));
  });

  app.get('/api/mcp', (req, res) => {
    const baseUrl = getBaseServerUrl(req);
    res.json({
      protocol: 'mcp',
      protocolVersion: PROTOCOL_VERSION,
      serverInfo: {
        name: 'hesabdari-meh-mcp',
        title: 'حسابداری مِه - سرور MCP هوش مصنوعی',
        version: '1.0.0',
      },
      endpoint: `${baseUrl}/api/mcp`,
      openApiUrl: `${baseUrl}/api/mcp/openapi.json`,
      auth: 'Bearer <API_KEY> or X-API-Key: <API_KEY>',
      toolsCount: MCP_TOOLS.length,
    });
  });

  app.delete('/api/mcp', (_req, res) => {
    res.status(204).end();
  });

  // ==================== MCP Streamable HTTP JSON-RPC 2.0 Endpoint ====================
  app.post('/api/mcp', async (req, res) => {
    const auth = await authenticateMcpKey(req, 'mcp:read');
    if (!auth.ok) {
      res.status(auth.status).json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        error: { code: -32001, message: auth.error },
      });
      return;
    }

    const body = req.body;
    const handleSingleRpc = async (msg) => {
      if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || !msg.method) {
        return {
          jsonrpc: '2.0',
          id: msg?.id ?? null,
          error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
        };
      }

      const id = msg.id;
      const isNotification = id === undefined;

      try {
        switch (msg.method) {
          case 'initialize': {
            const requestedVersion = String(msg.params?.protocolVersion || PROTOCOL_VERSION);
            const negotiatedVersion = SUPPORTED_VERSIONS.has(requestedVersion) ? requestedVersion : PROTOCOL_VERSION;
            const sessionId = makeId('mcps');
            res.setHeader('Mcp-Session-Id', sessionId);
            return {
              jsonrpc: '2.0',
              id,
              result: {
                protocolVersion: negotiatedVersion,
                capabilities: {
                  tools: { listChanged: false },
                  resources: { listChanged: false },
                  prompts: { listChanged: false },
                },
                serverInfo: {
                  name: 'hesabdari-meh-mcp',
                  title: 'حسابداری مِه - سرور MCP',
                  version: '1.0.0',
                },
                instructions:
                  'این سرور MCP برای حسابداری فروشگاه پوشاک است. قبل از ثبت سند یا هزینه حتماً کد حساب‌ها را با list_accounts و حساب‌های بانکی/صندوق را با list_bank_accounts بررسی کنید. تمام اسناد حسابداری باید دقیقاً متوازن باشند.',
              },
            };
          }

          case 'notifications/initialized':
          case 'notifications/cancelled':
            return isNotification ? null : { jsonrpc: '2.0', id, result: {} };

          case 'ping':
            return { jsonrpc: '2.0', id, result: {} };

          case 'tools/list': {
            const canWrite = auth.scopes.includes('mcp:write');
            const visibleTools = MCP_TOOLS.filter((t) => t.requiredScope === 'mcp:read' || canWrite).map((t) => ({
              name: t.name,
              title: t.title,
              description: t.description,
              inputSchema: t.inputSchema,
            }));
            return { jsonrpc: '2.0', id, result: { tools: visibleTools } };
          }

          case 'tools/call': {
            const toolName = String(msg.params?.name || '').trim();
            const toolDef = MCP_TOOLS.find((t) => t.name === toolName);
            if (!toolDef) {
              return {
                jsonrpc: '2.0',
                id,
                error: { code: -32602, message: `Unknown tool: ${toolName}` },
              };
            }
            if (toolDef.requiredScope === 'mcp:write' && !auth.scopes.includes('mcp:write')) {
              return {
                jsonrpc: '2.0',
                id,
                result: {
                  isError: true,
                  content: [
                    {
                      type: 'text',
                      text: 'این کلید API فقط دسترسی خواندن (mcp:read) دارد و مجاز به ثبت اسناد (mcp:write) نیست.',
                    },
                  ],
                },
              };
            }
            const resultObj = await executeTool(toolName, msg.params?.arguments || {}, auth.keyRow.key_prefix, req.ip || '');
            return {
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: JSON.stringify(resultObj, null, 2) }],
                structuredContent: resultObj,
                isError: false,
              },
            };
          }

          case 'resources/list':
            return { jsonrpc: '2.0', id, result: { resources: [] } };

          case 'prompts/list':
            return { jsonrpc: '2.0', id, result: { prompts: MCP_PROMPTS } };

          case 'prompts/get': {
            const pName = String(msg.params?.name || '');
            if (pName === 'daily_financial_brief') {
              return {
                jsonrpc: '2.0',
                id,
                result: {
                  description: 'خلاصه امروز فروشگاه',
                  messages: [
                    {
                      role: 'user',
                      content: {
                        type: 'text',
                        text: 'با استفاده از get_financial_summary و get_debtors_creditors یک گزارش فارسی خلاصه از فروش، خرید، هزینه‌ها و وضعیت بدهکاران/بستانکاران امروز ارائه بده.',
                      },
                    },
                  ],
                },
              };
            }
            if (pName === 'record_expense_from_receipt') {
              const receiptText = String(msg.params?.arguments?.receipt_text || '').slice(0, 1500);
              return {
                jsonrpc: '2.0',
                id,
                result: {
                  description: 'ثبت هزینه از رسید',
                  messages: [
                    {
                      role: 'user',
                      content: {
                        type: 'text',
                        text: `با بررسی list_accounts و list_bank_accounts، این هزینه را با create_expense ثبت کن:\n${receiptText}`,
                      },
                    },
                  ],
                },
              };
            }
            return {
              jsonrpc: '2.0',
              id,
              error: { code: -32602, message: `Unknown prompt: ${pName}` },
            };
          }

          default:
            return {
              jsonrpc: '2.0',
              id,
              error: { code: -32601, message: `Method not found: ${msg.method}` },
            };
        }
      } catch (err) {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: err?.message || 'خطا در اجرای دستور MCP' }],
          },
        };
      }
    };

    if (Array.isArray(body)) {
      const responses = [];
      for (const item of body.slice(0, 20)) {
        const out = await handleSingleRpc(item);
        if (out) responses.push(out);
      }
      if (responses.length === 0) {
        res.status(202).end();
        return;
      }
      res.json(responses);
      return;
    }

    const out = await handleSingleRpc(body);
    if (!out) {
      res.status(202).end();
      return;
    }
    res.json(out);
  });

  // ==================== OpenAPI REST Bridge (/api/mcp/tools/:toolName) ====================
  app.post('/api/mcp/tools/:toolName', async (req, res) => {
    const toolName = String(req.params.toolName || '').trim();
    const toolDef = MCP_TOOLS.find((t) => t.name === toolName);
    if (!toolDef) {
      res.status(404).json({ ok: false, error: `Tool '${toolName}' not found.` });
      return;
    }

    const auth = await authenticateMcpKey(req, toolDef.requiredScope);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, error: auth.error });
      return;
    }

    try {
      const result = await executeTool(toolName, req.body || {}, auth.keyRow.key_prefix, req.ip || '');
      res.json({ ok: true, data: result });
    } catch (err) {
      res.status(err?.statusCode || 400).json({ ok: false, error: err?.message || 'Tool execution failed.' });
    }
  });

  // ==================== Admin Settings Routes (/api/mcp/config, /logs, /test) ====================
  app.get('/api/mcp/config', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    try {
      const baseUrl = getBaseServerUrl(req);
      const keysRes = await pgEngine.query(
        'SELECT id, name, key_prefix, scopes, rate_limit_per_min, expires_at, is_active, created_at, last_used_at, last_ip FROM api_proxy_keys ORDER BY created_at DESC'
      );
      const mcpKeys = keysRes.rows
        .filter((k) => Array.isArray(k.scopes) && (k.scopes.includes('mcp:read') || k.scopes.includes('mcp:write')))
        .map((row) => ({
          id: row.id,
          name: row.name,
          keyPrefix: row.key_prefix,
          scopes: row.scopes,
          rateLimitPerMin: Number(row.rate_limit_per_min || 60),
          expiresAt: row.expires_at || null,
          isActive: Boolean(row.is_active),
          createdAt: row.created_at,
          lastUsedAt: row.last_used_at || null,
          lastIp: row.last_ip || null,
        }));

      const logsRes = await pgEngine.query(
        `SELECT id, direction, route_slug, method, status_code, latency_ms, actor, client_ip, error_summary, created_at
         FROM api_proxy_logs
         WHERE direction = 'mcp'
         ORDER BY created_at DESC
         LIMIT 60`
      );

      res.json({
        ok: true,
        protocolVersion: PROTOCOL_VERSION,
        endpointUrl: `${baseUrl}/api/mcp`,
        openApiUrl: `${baseUrl}/api/mcp/openapi.json`,
        tools: MCP_TOOLS,
        prompts: MCP_PROMPTS,
        keys: mcpKeys,
        logs: logsRes.rows,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err?.message || 'خطا در دریافت تنظیمات سرور MCP' });
    }
  });

  app.post('/api/mcp/test', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    try {
      const toolName = String(req.body?.toolName || 'get_financial_summary').trim();
      const toolArgs = req.body?.arguments && typeof req.body.arguments === 'object' ? req.body.arguments : {};
      const toolDef = MCP_TOOLS.find((t) => t.name === toolName);
      if (!toolDef) {
        res.status(404).json({ ok: false, error: 'ابزار انتخاب‌شده یافت نشد.' });
        return;
      }
      if (toolDef.category === 'write') {
        res.status(400).json({
          ok: false,
          error: 'برای ایمنی دفاتر، از پنل تست زنده فقط ابزارهای خواندنی قابل اجرا هستند. برای ثبت واقعی از کلید MCP متصل به هوش مصنوعی استفاده کنید.',
        });
        return;
      }
      const startMs = Date.now();
      const data = await executeTool(toolName, toolArgs, `admin:${admin.username}`, req.ip || 'local');
      res.json({ ok: true, latencyMs: Date.now() - startMs, data });
    } catch (err) {
      res.status(err?.statusCode || 400).json({ ok: false, error: err?.message || 'خطا در اجرای تست MCP' });
    }
  });

  return { MCP_TOOLS, PROTOCOL_VERSION };
}

module.exports = {
  mountMcpGateway,
  MCP_TOOLS,
  PROTOCOL_VERSION,
};
