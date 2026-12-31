import React, { useState } from 'react';
import {
  AlertTriangle,
  Download,
  Loader2,
  ShieldAlert,
  Trash2,
  X,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';

export type WipeMode = 'full_wipe' | 'transactions_only';

interface WipeCounts {
  invoices: number;
  vouchers: number;
  expenses: number;
  cheques: number;
  products: number;
  contacts: number;
  bankAccounts: number;
  cashClosings: number;
  warehouseReceipts: number;
}

interface TwoStepDataWipeModalProps {
  counts: WipeCounts;
  onDownloadSafetyBackup: () => Promise<void>;
  onConfirmWipe: (mode: WipeMode) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

const REQUIRED_PHRASE = 'خام سازی';

function normalizePhrase(input: string): string {
  return input
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const TwoStepDataWipeModal: React.FC<TwoStepDataWipeModalProps> = ({
  counts,
  onDownloadSafetyBackup,
  onConfirmWipe,
  onClose,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [mode, setMode] = useState<WipeMode>('full_wipe');
  const [backupDownloaded, setBackupDownloaded] = useState(false);
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');
  const [understoodChecked, setUnderstoodChecked] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const normalizedInput = normalizePhrase(confirmInput);
  const phraseMatches = normalizedInput === REQUIRED_PHRASE || normalizedInput.toUpperCase() === 'RESET';

  const handleDownloadBackup = async () => {
    setDownloadingBackup(true);
    setErrorMsg(null);
    try {
      await onDownloadSafetyBackup();
      setBackupDownloaded(true);
    } catch {
      setErrorMsg('خطا در دانلود فایل پشتیبان ایمنی. لطفاً دوباره تلاش کنید.');
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleExecuteWipe = async () => {
    if (!phraseMatches || !understoodChecked) return;
    setExecuting(true);
    setErrorMsg(null);
    try {
      const res = await onConfirmWipe(mode);
      if (!res.ok) {
        setErrorMsg(res.error || 'خام‌سازی با خطا مواجه شد.');
        return;
      }
      onClose();
    } catch {
      setErrorMsg('خطای ارتباط با سرور هنگام خام‌سازی اطلاعات.');
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 overflow-y-auto">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-xl w-full max-w-lg border border-[#FECACA] overflow-hidden text-xs">
        {/* Header */}
        <div className="px-5 py-4 bg-[#FEF2F2] border-b border-[#FECACA] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white border border-[#FECACA] text-[#B91C1C] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#991B1B]">
                خام‌سازی اطلاعات سامانه (مرحله {step === 1 ? '۱ از ۲' : '۲ از ۲'})
              </h3>
              <p className="text-[11px] text-[#B91C1C]/90 mt-0.5">
                {step === 1
                  ? 'محدوده پاکسازی را انتخاب کنید و یک بکاپ ایمنی بگیرید'
                  : 'تایید نهایی با نوشتن عبارت امنیتی'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={executing}
            onClick={onClose}
            className="p-1.5 text-[#991B1B] hover:bg-[#FEE2E2] rounded-lg transition"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="grid grid-cols-2 border-b border-[#EFEFEA] bg-[#FBFBF9] text-[11px] font-semibold">
          <div className={`py-2 text-center border-b-2 ${step === 1 ? 'border-[#B91C1C] text-[#991B1B]' : 'border-transparent text-[#5C5C57]'}`}>
            ۱. انتخاب محدوده و بکاپ
          </div>
          <div className={`py-2 text-center border-b-2 ${step === 2 ? 'border-[#B91C1C] text-[#991B1B]' : 'border-transparent text-[#8A8A82]'}`}>
            ۲. تایید نهایی غیرقابل برگشت
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {errorMsg && (
            <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] rounded-xl font-semibold">
              {errorMsg}
            </div>
          )}

          {step === 1 ? (
            <>
              <div className="space-y-2">
                <label className="font-bold text-[#171717] text-[11px] block">
                  کدام اطلاعات خام‌سازی شوند؟
                </label>

                <button
                  type="button"
                  onClick={() => setMode('full_wipe')}
                  className={`w-full p-3 rounded-xl border text-right transition space-y-1 ${
                    mode === 'full_wipe'
                      ? 'bg-[#FEF2F2] border-[#B91C1C] text-[#991B1B]'
                      : 'bg-white border-[#E5E5DF] text-[#171717] hover:bg-[#FBFBF9]'
                  }`}
                >
                  <div className="font-bold text-xs">خام‌سازی کامل (شروع ۱۰۰٪ از صفر)</div>
                  <p className="text-[11px] opacity-85 leading-relaxed">
                    تمام فاکتورها، اسناد، هزینه‌ها، چک‌ها، بستن صندوق‌ها، رسیدهای انبار، کالاها، اشخاص و بانک‌ها پاک می‌شوند. فقط کدینگ استاندارد حساب‌ها، کاربران و آرشیو پشتیبان سرور باقی می‌ماند.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMode('transactions_only')}
                  className={`w-full p-3 rounded-xl border text-right transition space-y-1 ${
                    mode === 'transactions_only'
                      ? 'bg-[#FFFBEB] border-[#D97706] text-[#92400E]'
                      : 'bg-white border-[#E5E5DF] text-[#171717] hover:bg-[#FBFBF9]'
                  }`}
                >
                  <div className="font-bold text-xs">فقط پاکسازی تراکنش‌ها (حفظ کالاها و اشخاص)</div>
                  <p className="text-[11px] opacity-85 leading-relaxed">
                    فاکتورها، اسناد، هزینه‌ها، چک‌ها و گزارش‌های بستن صندوق حذف و موجودی کالاها صفر می‌شود؛ اما تعریف کالاها، بارکدها، دسته‌بندی‌ها، اشخاص و حساب‌های بانکی حفظ می‌شوند.
                  </p>
                </button>
              </div>

              {/* Counts summary */}
              <div className="bg-[#FBFBF9] border border-[#EFEFEA] rounded-xl p-3 space-y-2">
                <div className="text-[11px] font-bold text-[#5C5C57]">
                  آمار رکوردهایی که اکنون در سامانه هستند:
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                  <div>فاکتور: <strong>{counts.invoices}</strong></div>
                  <div>سند دوبل: <strong>{counts.vouchers}</strong></div>
                  <div>هزینه: <strong>{counts.expenses}</strong></div>
                  <div>چک: <strong>{counts.cheques}</strong></div>
                  <div>بستن صندوق: <strong>{counts.cashClosings}</strong></div>
                  <div>رسید انبار: <strong>{counts.warehouseReceipts}</strong></div>
                  <div className={mode === 'full_wipe' ? 'text-[#B91C1C]' : 'text-[#0F5C52]'}>
                    کالا: <strong>{counts.products}</strong>
                  </div>
                  <div className={mode === 'full_wipe' ? 'text-[#B91C1C]' : 'text-[#0F5C52]'}>
                    اشخاص: <strong>{counts.contacts}</strong>
                  </div>
                  <div className={mode === 'full_wipe' ? 'text-[#B91C1C]' : 'text-[#0F5C52]'}>
                    بانک/صندوق: <strong>{counts.bankAccounts}</strong>
                  </div>
                </div>
              </div>

              {/* Recommended safety SQL backup */}
              <div className="p-3 bg-[#ECF5F3] border border-[#C6E2DC] rounded-xl flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-[#0F5C52] font-semibold text-[11px]">
                  {backupDownloaded ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {backupDownloaded
                      ? 'فایل پشتیبان ایمنی (.sql) دانلود شد.'
                      : 'پیشنهاد می‌شود قبل از خام‌سازی، بکاپ کامل SQL دانلود کنید.'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={downloadingBackup}
                  onClick={() => void handleDownloadBackup()}
                  className="px-3 py-1.5 bg-[#0F5C52] hover:bg-[#0B463E] disabled:opacity-60 text-white rounded-lg font-semibold text-[11px] flex items-center gap-1.5 whitespace-nowrap"
                >
                  {downloadingBackup ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>دانلود بکاپ SQL</span>
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3.5">
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-xl flex items-start gap-2.5 text-[#991B1B]">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#B91C1C]" />
                <div className="space-y-1 leading-relaxed">
                  <div className="font-bold text-xs">
                    تایید مرحله دوم: {mode === 'full_wipe' ? 'خام‌سازی کامل سامانه' : 'پاکسازی تمام تراکنش‌ها'}
                  </div>
                  <p className="text-[11px]">
                    پس از تایید، اطلاعات انتخاب‌شده هم روی این مرورگر و هم روی سرور مرکزی PostgreSQL پاک می‌شوند. قبل از اجرا، یک اسنپ‌شات ایمنی خودکار در آرشیو ذخیره خواهد شد.
                  </p>
                </div>
              </div>

              <label className="flex items-start gap-2 p-2.5 bg-[#FBFBF9] border border-[#E5E5DF] rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={understoodChecked}
                  onChange={(e) => setUnderstoodChecked(e.target.checked)}
                  className="accent-[#B91C1C] mt-0.5"
                />
                <span className="text-[11px] font-semibold text-[#171717] leading-relaxed">
                  تایید می‌کنم که قصد {mode === 'full_wipe' ? 'خام‌سازی کامل دیتابیس' : 'پاکسازی کامل اسناد و فاکتورها'} را دارم و از نتیجه آگاه هستم.
                </span>
              </label>

              <div>
                <label className="block font-bold text-[#171717] text-[11px] mb-1.5">
                  برای فعال شدن دکمه اجرا، عبارت <span className="text-[#B91C1C] font-bold">«خام سازی»</span> (یا <code dir="ltr" className="font-mono text-[#B91C1C]">RESET</code>) را تایپ کنید:
                </label>
                <input
                  type="text"
                  autoFocus
                  value={confirmInput}
                  onChange={(e) => setConfirmInput(e.target.value)}
                  placeholder="خام سازی"
                  className="w-full px-3 py-2.5 bg-white border border-[#E5E5DF] focus:border-[#B91C1C] rounded-xl text-center font-bold text-sm outline-none"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#FBFBF9] border-t border-[#EFEFEA] flex items-center justify-between gap-2">
          {step === 1 ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-white hover:bg-[#F2F2EE] border border-[#E5E5DF] text-[#5C5C57] rounded-xl font-semibold"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-4 py-2 bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-xl font-semibold flex items-center gap-1.5"
              >
                <span>ادامه به مرحله تایید نهایی</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={executing}
                onClick={() => setStep(1)}
                className="px-3.5 py-2 bg-white hover:bg-[#F2F2EE] border border-[#E5E5DF] text-[#5C5C57] rounded-xl font-semibold flex items-center gap-1"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>بازگشت به مرحله ۱</span>
              </button>
              <button
                type="button"
                disabled={!phraseMatches || !understoodChecked || executing}
                onClick={() => void handleExecuteWipe()}
                className="px-4 py-2 bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-bold flex items-center gap-1.5"
              >
                {executing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                <span>{executing ? 'در حال خام‌سازی...' : 'تایید نهایی و خام‌سازی'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
