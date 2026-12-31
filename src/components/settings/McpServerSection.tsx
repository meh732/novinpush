import React, { useCallback, useEffect, useState } from 'react';
import {
  Sparkles,
  KeyRound,
  Wrench,
  ScrollText,
  Copy,
  Check,
  RefreshCw,
  Plus,
  Trash2,
  Ban,
  Play,
  Loader2,
  CheckCircle2,
  AlertCircle,
  X,
  Link2,
  ShieldCheck,
} from 'lucide-react';
import { getApiUrl } from '../../utils/apiConfig';
import { getAuthHeaders } from '../../utils/authSessionStore';

interface McpToolDef {
  name: string;
  title: string;
  requiredScope: string;
  category: 'read' | 'write';
  description: string;
  inputSchema?: Record<string, unknown>;
}

interface McpKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  rateLimitPerMin: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
  lastUsedAt: string | null;
  lastIp: string | null;
}

interface McpLogItem {
  id: string;
  route_slug: string;
  method: string;
  status_code: number;
  latency_ms: number;
  actor: string;
  client_ip: string;
  error_summary: string;
  created_at: string;
}

interface McpConfigPayload {
  ok: boolean;
  protocolVersion: string;
  endpointUrl: string;
  openApiUrl: string;
  tools: McpToolDef[];
  keys: McpKeyItem[];
  logs: McpLogItem[];
}

type McpTab = 'connect' | 'keys' | 'tools' | 'logs';

export const McpServerSection: React.FC = () => {
  const [activeTab, setActiveTab] = useState<McpTab>('connect');
  const [loading, setLoading] = useState(false);
  const [config, setConfig] = useState<McpConfigPayload | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Key creation state
  const [showKeyForm, setShowKeyForm] = useState(false);
  const [keyName, setKeyName] = useState('Gemini Custom App');
  const [allowWrite, setAllowWrite] = useState(true);
  const [rateLimit, setRateLimit] = useState(60);
  const [expiresDays, setExpiresDays] = useState(90);
  const [creatingKey, setCreatingKey] = useState(false);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [confirmDeleteKeyId, setConfirmDeleteKeyId] = useState<string | null>(null);

  // Clipboard state
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Live tool test state
  const [testToolName, setTestToolName] = useState('get_financial_summary');
  const [testRunning, setTestRunning] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; latencyMs?: number; text: string } | null>(null);

  const notify = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(getApiUrl('/api/mcp/config'), {
        headers: getAuthHeaders(),
        cache: 'no-store',
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        notify('error', d.error || 'خطا در دریافت تنظیمات سرور MCP.');
        return;
      }
      const data = await res.json();
      if (data.ok) setConfig(data);
    } catch {
      notify('error', 'خطای ارتباط با سرور هنگام بارگذاری تنظیمات MCP.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      notify('error', 'امکان کپی خودکار در این مرورگر نیست. متن را دستی انتخاب کنید.');
    }
  };

  const handleCreateMcpKey = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanName = keyName.trim() || 'Gemini Custom App';
    setCreatingKey(true);
    try {
      const scopes = allowWrite ? ['mcp:read', 'mcp:write'] : ['mcp:read'];
      const res = await fetch(getApiUrl('/api/proxy/keys'), {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          name: cleanName,
          scopes,
          rateLimitPerMin: Number(rateLimit) || 60,
          expiresInDays: Number(expiresDays) || 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        notify('error', data.error || 'خطا در صدور کلید دسترسی MCP.');
        return;
      }
      setNewlyCreatedKey(data.apiKey);
      setShowKeyForm(false);
      notify('success', 'کلید اختصاصی MCP ساخته شد. همین الان آن را کپی کنید.');
      void loadConfig();
    } catch {
      notify('error', 'خطای ارتباط با سرور.');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeKey = async (id: string) => {
    try {
      const res = await fetch(getApiUrl(`/api/proxy/keys/${encodeURIComponent(id)}/revoke`), {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        notify('error', data.error || 'خطا در ابطال کلید.');
        return;
      }
      notify('success', 'کلید MCP باطل شد.');
      void loadConfig();
    } catch {
      notify('error', 'خطای ارتباط با سرور.');
    }
  };

  const handleDeleteKey = async (id: string) => {
    try {
      const res = await fetch(getApiUrl(`/api/proxy/keys/${encodeURIComponent(id)}`), {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        notify('error', data.error || 'خطا در حذف کلید.');
        return;
      }
      setConfirmDeleteKeyId(null);
      notify('success', 'کلید MCP حذف شد.');
      void loadConfig();
    } catch {
      notify('error', 'خطای ارتباط با سرور.');
    }
  };

  const handleRunReadTest = async (toolNameOverride?: string) => {
    const tName = toolNameOverride || testToolName;
    setTestToolName(tName);
    setTestRunning(true);
    setTestResult(null);
    try {
      const res = await fetch(getApiUrl('/api/mcp/test'), {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ toolName: tName, arguments: {} }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setTestResult({ ok: false, text: data.error || 'خطا در اجرای تست ابزار.' });
        return;
      }
      setTestResult({
        ok: true,
        latencyMs: data.latencyMs,
        text: JSON.stringify(data.data, null, 2).slice(0, 3500),
      });
      void loadConfig();
    } catch {
      setTestResult({ ok: false, text: 'خطای ارتباط با سرور.' });
    } finally {
      setTestRunning(false);
    }
  };

  const originFallback = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const endpointUrl = config?.endpointUrl || `${originFallback}/api/mcp`;
  const openApiUrl = config?.openApiUrl || `${originFallback}/api/mcp/openapi.json`;
  const displayKeyPlaceholder = newlyCreatedKey || 'YOUR_MCP_API_KEY';

  const geminiCliConfig = JSON.stringify(
    {
      mcpServers: {
        'hesabdari-meh': {
          url: endpointUrl,
          headers: {
            Authorization: `Bearer ${displayKeyPlaceholder}`,
          },
        },
      },
    },
    null,
    2
  );

  const curlSnippet = `curl -X POST "${endpointUrl}" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${displayKeyPlaceholder}" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`;

  const systemPromptHint = `شما دستیار حسابداری فروشگاه پوشاک هستید و به ابزارهای MCP سامانه «حسابداری مِه» متصل هستید.
قواعد مهم:
۱) قبل از صدور سند حسابداری یا ثبت هزینه، حتماً با list_accounts کد حساب دقیق و با list_bank_accounts حساب بانکی/صندوق را بخوانید.
۲) جمع بدهکار و بستانکار در create_journal_voucher باید دقیقاً برابر باشد.
۳) قبل از ثبت نهایی فاکتور یا سند مبالغ بزرگ، خلاصه ردیف‌ها و مبلغ را کوتاه تایید کنید.`;

  const tools = config?.tools || [];
  const readTools = tools.filter((t) => t.category === 'read');
  const writeTools = tools.filter((t) => t.category === 'write');
  const keys = config?.keys || [];
  const logs = config?.logs || [];

  const tabs: Array<{ id: McpTab; label: string; icon: React.ReactNode }> = [
    { id: 'connect', label: 'اتصال به Gemini و MCP', icon: <Link2 className="w-3.5 h-3.5" /> },
    { id: 'keys', label: `کلیدهای MCP (${keys.length})`, icon: <KeyRound className="w-3.5 h-3.5" /> },
    { id: 'tools', label: `ابزارها (${tools.length})`, icon: <Wrench className="w-3.5 h-3.5" /> },
    { id: 'logs', label: `تاریخچه AI (${logs.length})`, icon: <ScrollText className="w-3.5 h-3.5" /> },
  ];

  return (
    <section className="bg-white rounded-xl border border-[#E5E5DF] p-3.5 sm:p-4 space-y-3 text-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EFEFEA] pb-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#ECF5F3] text-[#0F5C52] border border-[#C6E2DC] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-bold text-[#171717] text-sm">
                سرور MCP و اتصال هوش مصنوعی (Gemini Custom App)
              </h3>
              {config?.protocolVersion && (
                <span className="font-mono text-[10px] text-[#0F5C52] bg-[#ECF5F3] border border-[#C6E2DC] px-1.5 py-0.5 rounded-md">
                  MCP {config.protocolVersion}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#5C5C57] mt-0.5 leading-relaxed">
              با این بخش می‌توانید اپ اختصاصی جمینای یا کلاینت‌های MCP را به نرم‌افزار متصل کنید تا گزارش بخواند و اسناد حسابداری، هزینه‌ها و فاکتورها را خودکار و متوازن ثبت کند.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadConfig()}
          disabled={loading}
          className="self-start sm:self-center flex items-center gap-1.5 px-3 py-1.5 bg-[#FBFBF9] hover:bg-[#F2F2EE] border border-[#E5E5DF] rounded-lg font-semibold text-[#171717] text-[11px] transition shrink-0 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#0F5C52] ${loading ? 'animate-spin' : ''}`} />
          <span>بروزرسانی</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-2.5 rounded-xl text-[11px] font-semibold flex items-center gap-2 border ${
            feedback.type === 'success'
              ? 'bg-[#ECF5F3] text-[#0F5C52] border-[#C6E2DC]'
              : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span className="min-w-0 break-words">{feedback.text}</span>
        </div>
      )}

      {/* One-time Created MCP Key Banner */}
      {newlyCreatedKey && (
        <div className="p-3 bg-[#FFFBEB] border border-[#FCD34D] rounded-xl space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-[#92400E] text-xs">
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>کلید اختصاصی MCP ساخته شد (فقط همین یک‌بار نمایش داده می‌شود)</span>
            </div>
            <button
              type="button"
              onClick={() => setNewlyCreatedKey(null)}
              className="text-[#92400E] hover:text-[#78350F] p-0.5"
              aria-label="بستن"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <code
              dir="ltr"
              className="flex-1 bg-white border border-[#FDE68A] rounded-lg px-2.5 py-2 font-mono text-[11px] text-[#171717] break-all select-all"
            >
              {newlyCreatedKey}
            </code>
            <button
              type="button"
              onClick={() => void copyText('new-mcp-key', newlyCreatedKey)}
              className="flex items-center justify-center gap-1.5 px-3 py-2 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-lg font-semibold text-[11px] shrink-0 whitespace-nowrap"
            >
              {copiedId === 'new-mcp-key' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === 'new-mcp-key' ? 'کپی شد' : 'کپی کلید'}</span>
            </button>
          </div>
          <p className="text-[10.5px] text-[#92400E]">
            کانفیگ‌های پایین به صورت موقت با همین کلید پر شده‌اند. این کلید روی سرور به شکل هش SHA-256 ذخیره می‌شود و هر زمان بخواهید از تب «کلیدهای MCP» قابل ابطال است.
          </p>
        </div>
      )}

      {/* Tabs */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 bg-[#F7F7F5] p-1 rounded-xl border border-[#EFEFEA]">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg font-semibold text-[11px] transition whitespace-nowrap ${
                active
                  ? 'bg-white text-[#0F5C52] border border-[#E5E5DF] shadow-2xs'
                  : 'text-[#5C5C57] hover:text-[#171717]'
              }`}
            >
              {tab.icon}
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Connect Guide */}
      {activeTab === 'connect' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div className="p-3 bg-[#FBFBF9] border border-[#E5E5DF] rounded-xl space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#171717] text-[11px]">آدرس سرور MCP (Streamable HTTP)</span>
                <button
                  type="button"
                  onClick={() => void copyText('mcp-url', endpointUrl)}
                  className="flex items-center gap-1 px-2 py-1 bg-white hover:bg-[#F2F2EE] border border-[#E5E5DF] rounded-md text-[10px] font-semibold text-[#0F5C52] whitespace-nowrap"
                >
                  {copiedId === 'mcp-url' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedId === 'mcp-url' ? 'کپی شد' : 'کپی'}</span>
                </button>
              </div>
              <code dir="ltr" className="block font-mono text-[10.5px] text-[#0F5C52] break-all text-left bg-white border border-[#EFEFEA] rounded-lg px-2.5 py-1.5">
                {endpointUrl}
              </code>
              <p className="text-[10px] text-[#5C5C57]">
                مناسب برای Gemini CLI، Antigravity، Cursor، Claude Desktop و n8n.
              </p>
            </div>

            <div className="p-3 bg-[#FBFBF9] border border-[#E5E5DF] rounded-xl space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#171717] text-[11px]">آدرس OpenAPI 3.1 (اپ اختصاصی جمینای)</span>
                <button
                  type="button"
                  onClick={() => void copyText('openapi-url', openApiUrl)}
                  className="flex items-center gap-1 px-2 py-1 bg-white hover:bg-[#F2F2EE] border border-[#E5E5DF] rounded-md text-[10px] font-semibold text-[#0F5C52] whitespace-nowrap"
                >
                  {copiedId === 'openapi-url' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedId === 'openapi-url' ? 'کپی شد' : 'کپی'}</span>
                </button>
              </div>
              <code dir="ltr" className="block font-mono text-[10.5px] text-[#171717] break-all text-left bg-white border border-[#EFEFEA] rounded-lg px-2.5 py-1.5">
                {openApiUrl}
              </code>
              <p className="text-[10px] text-[#5C5C57]">
                در بخش Actions / Connectors اپ سفارشی جمینای آدرس بالا و کلید Bearer را وارد کنید.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-[#ECF5F3]/60 border border-[#C6E2DC] rounded-xl">
            <div className="flex items-center gap-2 text-[#0F5C52] text-[11px] font-semibold">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>ساخت سریع کلید اتصال جمینای با دسترسی خواندن و ثبت خودکار اسناد</span>
            </div>
            <button
              type="button"
              disabled={creatingKey}
              onClick={() => {
                setKeyName('Gemini Custom App');
                setAllowWrite(true);
                void handleCreateMcpKey();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0F5C52] hover:bg-[#0B463E] disabled:opacity-60 text-white rounded-lg font-semibold text-[11px] whitespace-nowrap"
            >
              {creatingKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>ساخت کلید اختصاصی جمینای</span>
            </button>
          </div>

          {/* Gemini CLI / MCP JSON Snippet */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#171717] text-[11px]">
                فایل تنظیمات کلاینت MCP (مثل <code dir="ltr" className="font-mono">~/.gemini/settings.json</code>)
              </span>
              <button
                type="button"
                onClick={() => void copyText('json-cfg', geminiCliConfig)}
                className="flex items-center gap-1 px-2.5 py-1 bg-[#FBFBF9] hover:bg-[#F2F2EE] border border-[#E5E5DF] rounded-md text-[10px] font-semibold text-[#171717] whitespace-nowrap"
              >
                {copiedId === 'json-cfg' ? <Check className="w-3 h-3 text-[#0F5C52]" /> : <Copy className="w-3 h-3 text-[#0F5C52]" />}
                <span>{copiedId === 'json-cfg' ? 'کپی شد' : 'کپی JSON'}</span>
              </button>
            </div>
            <pre dir="ltr" className="p-3 bg-[#171717] text-[#F7F7F5] rounded-xl font-mono text-[10.5px] overflow-x-auto text-left leading-relaxed">
              {geminiCliConfig}
            </pre>
          </div>

          {/* System Prompt for Custom Gem / Gemini App */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#171717] text-[11px]">دستورالعمل پیشنهادی (System Prompt) برای اپ سفارشی جمینای</span>
              <button
                type="button"
                onClick={() => void copyText('sys-prompt', systemPromptHint)}
                className="flex items-center gap-1 px-2.5 py-1 bg-[#FBFBF9] hover:bg-[#F2F2EE] border border-[#E5E5DF] rounded-md text-[10px] font-semibold text-[#171717] whitespace-nowrap"
              >
                {copiedId === 'sys-prompt' ? <Check className="w-3 h-3 text-[#0F5C52]" /> : <Copy className="w-3 h-3 text-[#0F5C52]" />}
                <span>{copiedId === 'sys-prompt' ? 'کپی شد' : 'کپی متن'}</span>
              </button>
            </div>
            <pre className="p-3 bg-[#FBFBF9] border border-[#E5E5DF] text-[#171717] rounded-xl text-[11px] whitespace-pre-wrap leading-relaxed">
              {systemPromptHint}
            </pre>
          </div>

          {/* cURL Quick Test */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#171717] text-[11px]">دستور تست سریع اتصال (cURL)</span>
              <button
                type="button"
                onClick={() => void copyText('curl-cfg', curlSnippet)}
                className="flex items-center gap-1 px-2.5 py-1 bg-[#FBFBF9] hover:bg-[#F2F2EE] border border-[#E5E5DF] rounded-md text-[10px] font-semibold text-[#171717] whitespace-nowrap"
              >
                {copiedId === 'curl-cfg' ? <Check className="w-3 h-3 text-[#0F5C52]" /> : <Copy className="w-3 h-3 text-[#0F5C52]" />}
                <span>{copiedId === 'curl-cfg' ? 'کپی شد' : 'کپی دستور'}</span>
              </button>
            </div>
            <pre dir="ltr" className="p-2.5 bg-[#FBFBF9] border border-[#E5E5DF] text-[#171717] rounded-xl font-mono text-[10px] overflow-x-auto text-left">
              {curlSnippet}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 2: MCP Keys */}
      {activeTab === 'keys' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-[11px] text-[#5C5C57]">
              می‌توانید برای هر ابزار هوش مصنوعی کلید جداگانه (فقط خواندن یا خواندن + ثبت خودکار اسناد) بسازید و هر لحظه باطل کنید.
            </p>
            <button
              type="button"
              onClick={() => setShowKeyForm((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-lg font-semibold text-[11px] shrink-0 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>صدور کلید MCP جدید</span>
            </button>
          </div>

          {showKeyForm && (
            <form onSubmit={handleCreateMcpKey} className="p-3.5 bg-[#FBFBF9] border border-[#E5E5DF] rounded-xl space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="ledger-label">نام اتصال هوش مصنوعی</label>
                  <input
                    type="text"
                    required
                    value={keyName}
                    onChange={(e) => setKeyName(e.target.value)}
                    placeholder="مثال: Gemini Custom App"
                    className="ledger-input"
                  />
                </div>
                <div>
                  <label className="ledger-label">سقف درخواست در دقیقه</label>
                  <input
                    type="number"
                    min={5}
                    max={600}
                    value={rateLimit}
                    onChange={(e) => setRateLimit(Number(e.target.value))}
                    className="ledger-input font-mono text-left"
                  />
                </div>
                <div>
                  <label className="ledger-label">مدت اعتبار (روز، ۰ = دائم)</label>
                  <input
                    type="number"
                    min={0}
                    max={3650}
                    value={expiresDays}
                    onChange={(e) => setExpiresDays(Number(e.target.value))}
                    className="ledger-input font-mono text-left"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAllowWrite(false)}
                  className={`p-2.5 rounded-xl border text-right transition ${
                    !allowWrite ? 'bg-[#ECF5F3] border-[#0F5C52] text-[#0F5C52]' : 'bg-white border-[#E5E5DF] text-[#5C5C57]'
                  }`}
                >
                  <div className="font-bold text-[11px]">فقط خواندن گزارش‌ها (mcp:read)</div>
                  <div className="text-[10px] mt-0.5 opacity-80">ایمن برای گزارش‌گیری و پاسخ‌گویی بدون تغییر اسناد</div>
                </button>
                <button
                  type="button"
                  onClick={() => setAllowWrite(true)}
                  className={`p-2.5 rounded-xl border text-right transition ${
                    allowWrite ? 'bg-[#ECF5F3] border-[#0F5C52] text-[#0F5C52]' : 'bg-white border-[#E5E5DF] text-[#5C5C57]'
                  }`}
                >
                  <div className="font-bold text-[11px]">خواندن و ثبت خودکار اسناد (mcp:read + mcp:write)</div>
                  <div className="text-[10px] mt-0.5 opacity-80">ثبت سند حسابداری متوازن، هزینه، کالا، شخص و فاکتور</div>
                </button>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowKeyForm(false)}
                  className="px-3.5 py-2 bg-white border border-[#E5E5DF] rounded-lg font-semibold text-[#5C5C57]"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={creatingKey}
                  className="px-4 py-2 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-lg font-semibold"
                >
                  {creatingKey ? 'در حال صدور...' : 'صدور کلید MCP'}
                </button>
              </div>
            </form>
          )}

          {keys.length === 0 ? (
            <div className="p-4 bg-[#FBFBF9] border border-dashed border-[#E5E5DF] rounded-xl text-center text-[#8A8A82] text-[11px]">
              هنوز کلید MCP صادر نشده است. از تب اول یا دکمه بالا کلید بسازید.
            </div>
          ) : (
            <div className="space-y-2">
              {keys.map((k) => {
                const canWrite = k.scopes.includes('mcp:write');
                const expired = Boolean(k.expiresAt && new Date(k.expiresAt).getTime() < Date.now());
                return (
                  <div
                    key={k.id}
                    className="p-3 bg-[#FBFBF9] border border-[#E5E5DF] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#171717] text-xs">{k.name}</span>
                        <code dir="ltr" className="font-mono text-[10.5px] text-[#5C5C57]">
                          {k.keyPrefix}
                        </code>
                        <span
                          className={`text-[10px] font-semibold ${
                            !k.isActive || expired ? 'text-[#B91C1C]' : 'text-[#15803D]'
                          }`}
                        >
                          {!k.isActive ? '• باطل‌شده' : expired ? '• منقضی‌شده' : '• فعال'}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-[#5C5C57]">
                        سطح دسترسی: {canWrite ? 'خواندن و ثبت خودکار اسناد' : 'فقط خواندن گزارش‌ها'}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-[#8A8A82] font-mono tabular-nums">
                        <span>{k.rateLimitPerMin} req/min</span>
                        <span>{k.expiresAt ? `انقضا: ${new Date(k.expiresAt).toLocaleDateString('fa-IR')}` : 'بدون انقضا'}</span>
                        {k.lastIp && <span>آخرین IP: {k.lastIp}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {k.isActive && (
                        <button
                          type="button"
                          onClick={() => void handleRevokeKey(k.id)}
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-[#FFFBEB] text-[#B45309] border border-[#E5E5DF] rounded-lg font-semibold text-[10.5px] whitespace-nowrap"
                        >
                          <Ban className="w-3 h-3" />
                          <span>ابطال</span>
                        </button>
                      )}
                      {confirmDeleteKeyId === k.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteKey(k.id)}
                            className="px-2 py-1 bg-[#B91C1C] text-white rounded-md text-[10px] font-semibold"
                          >
                            حذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKeyId(null)}
                            className="px-2 py-1 bg-white border border-[#E5E5DF] rounded-md text-[10px]"
                          >
                            لغو
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKeyId(k.id)}
                          className="p-1.5 bg-white hover:bg-[#FEF2F2] border border-[#E5E5DF] rounded-lg text-[#B91C1C]"
                          aria-label="حذف کلید"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Tools Catalog + Live Read Test */}
      {activeTab === 'tools' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="space-y-2">
              <div className="font-bold text-[#171717] text-[11px] flex items-center justify-between">
                <span>ابزارهای خواندن و گزارش ({readTools.length})</span>
                <span className="font-mono text-[10px] text-[#0F5C52]">mcp:read</span>
              </div>
              <div className="space-y-1.5">
                {readTools.map((t) => (
                  <div key={t.name} className="p-2.5 bg-[#FBFBF9] border border-[#E5E5DF] rounded-xl flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#171717] text-[11px]">{t.title}</span>
                        <code dir="ltr" className="font-mono text-[10px] text-[#0F5C52]">{t.name}</code>
                      </div>
                      <p className="text-[10.5px] text-[#5C5C57] mt-0.5 leading-relaxed">{t.description}</p>
                    </div>
                    <button
                      type="button"
                      disabled={testRunning}
                      onClick={() => void handleRunReadTest(t.name)}
                      className="flex items-center gap-1 px-2 py-1 bg-white hover:bg-[#ECF5F3] text-[#0F5C52] border border-[#E5E5DF] rounded-md text-[10px] font-semibold shrink-0 whitespace-nowrap"
                    >
                      <Play className="w-3 h-3" />
                      <span>تست</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-bold text-[#171717] text-[11px] flex items-center justify-between">
                <span>ابزارهای ثبت خودکار اسناد ({writeTools.length})</span>
                <span className="font-mono text-[10px] text-[#B45309]">mcp:write</span>
              </div>
              <div className="space-y-1.5">
                {writeTools.map((t) => (
                  <div key={t.name} className="p-2.5 bg-[#FBFBF9] border border-[#E5E5DF] rounded-xl">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-[#171717] text-[11px]">{t.title}</span>
                      <code dir="ltr" className="font-mono text-[10px] text-[#B45309]">{t.name}</code>
                    </div>
                    <p className="text-[10.5px] text-[#5C5C57] mt-0.5 leading-relaxed">{t.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {testResult && (
            <div className="p-3 bg-white border border-[#0F5C52]/30 rounded-xl space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono">
                <span className={testResult.ok ? 'text-[#15803D] font-bold' : 'text-[#B91C1C] font-bold'}>
                  {testToolName} • {testResult.ok ? 'OK' : 'ERROR'}
                  {testResult.latencyMs !== undefined ? ` • ${testResult.latencyMs}ms` : ''}
                </span>
                <button type="button" onClick={() => setTestResult(null)} className="text-[#8A8A82]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <pre dir="ltr" className="text-[10.5px] font-mono text-[#171717] whitespace-pre-wrap break-all max-h-56 overflow-y-auto text-left bg-[#FBFBF9] p-2.5 rounded-lg border border-[#EFEFEA]">
                {testResult.text}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: AI Execution Logs */}
      {activeTab === 'logs' && (
        <div className="space-y-2">
          {logs.length === 0 ? (
            <div className="p-4 bg-[#FBFBF9] border border-dashed border-[#E5E5DF] rounded-xl text-center text-[#8A8A82] text-[11px]">
              هنوز هیچ درخواستی از هوش مصنوعی (MCP) ثبت نشده است.
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto space-y-1.5">
              {logs.map((lg) => {
                const okStatus = lg.status_code >= 200 && lg.status_code < 300;
                return (
                  <div
                    key={lg.id}
                    className="p-2.5 bg-[#FBFBF9] border border-[#EFEFEA] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11px]"
                  >
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      <span className={`font-mono font-bold text-[10px] ${okStatus ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                        {lg.status_code}
                      </span>
                      <code dir="ltr" className="font-mono text-[10.5px] text-[#0F5C52] font-semibold">
                        {lg.route_slug}
                      </code>
                      <span className="text-[10px] text-[#5C5C57] font-mono">{lg.actor}</span>
                      {lg.error_summary && (
                        <span className="text-[10px] text-[#B91C1C] break-words">{lg.error_summary}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 text-[10px] text-[#8A8A82] font-mono tabular-nums shrink-0">
                      <span>{lg.latency_ms}ms</span>
                      <span>{new Date(lg.created_at).toLocaleString('fa-IR')}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
