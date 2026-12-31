import React, { useMemo, useRef, useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { formatCurrency, getCurrentShamsiDate } from '../../utils/dateUtils';
import {
  ScanLine,
  ClipboardCheck,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Search,
  Camera,
} from 'lucide-react';
import { BarcodeCameraScannerModal } from '../pos/BarcodeCameraScannerModal';
import { findProductByScanCode, matchesProductQuery } from '../../utils/productSearch';

const playScanBeep = (ok: boolean) => {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? 'sine' : 'sawtooth';
    osc.frequency.value = ok ? 920 : 280;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.08 : 0.2));
  } catch {
    // Ignore audio errors
  }
};

export const RetailStocktakingView: React.FC = () => {
  const { products, settings, performStocktaking } = useAccounting();
  const currency = settings.currency || 'تومان';

  const [scanInput, setScanInput] = useState('');
  const [search, setSearch] = useState('');
  const [date, setDate] = useState(getCurrentShamsiDate());
  const [description, setDescription] = useState('انبارگردانی دوره‌ای فروشگاه پوشاک');
  const [countedMap, setCountedMap] = useState<Record<string, number>>({});
  const [onlyDiscrepancies, setOnlyDiscrepancies] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const scanRef = useRef<HTMLInputElement | null>(null);

  const handleScanBarcode = (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return;
    const matched = findProductByScanCode(products, clean);

    if (!matched) {
      playScanBeep(false);
      setFeedback({
        type: 'error',
        text: `کالایی با بارکد یا کد «${clean}» در فروشگاه ثبت نشده است.`,
      });
      return;
    }

    playScanBeep(true);
    setCountedMap((prev) => ({
      ...prev,
      [matched.id]: (prev[matched.id] ?? 0) + 1,
    }));
    setFeedback({
      type: 'success',
      text: `شمارش شد: ${matched.title} (شمارش فعلی: ${(countedMap[matched.id] ?? 0) + 1} ${matched.unit})`,
    });
  };

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanInput.trim()) return;
    handleScanBarcode(scanInput);
    setScanInput('');
    scanRef.current?.focus();
  };

  const handleLoadSystemAsCounted = () => {
    const next: Record<string, number> = {};
    products.forEach((p) => {
      next[p.id] = Number(p.stockQuantity) || 0;
    });
    setCountedMap(next);
    setFeedback({
      type: 'success',
      text: 'موجودی سیستمی به‌عنوان پایه شمارش بارگذاری شد. اکنون مغایرت‌ها را اصلاح کنید.',
    });
  };

  const handleResetCounts = () => {
    setCountedMap({});
    setFeedback(null);
    scanRef.current?.focus();
  };

  const rows = useMemo(() => {
    return products
      .filter((p) => matchesProductQuery(p, search))
      .map((p) => {
        const hasCounted = Object.prototype.hasOwnProperty.call(countedMap, p.id);
        const countedQty = hasCounted ? countedMap[p.id] : p.stockQuantity;
        const systemQty = Number(p.stockQuantity) || 0;
        const diffQty = countedQty - systemQty;
        const diffValue = diffQty * (Number(p.buyPrice) || 0);
        return {
          product: p,
          hasCounted,
          systemQty,
          countedQty,
          diffQty,
          diffValue,
        };
      })
      .filter((r) => (!onlyDiscrepancies ? true : r.diffQty !== 0));
  }, [products, countedMap, search, onlyDiscrepancies]);

  const summary = useMemo(() => {
    let changedItems = 0;
    let shortageValue = 0;
    let surplusValue = 0;
    let totalScannedUnits = 0;

    products.forEach((p) => {
      if (Object.prototype.hasOwnProperty.call(countedMap, p.id)) {
        totalScannedUnits += countedMap[p.id];
        const diff = countedMap[p.id] - (Number(p.stockQuantity) || 0);
        if (diff !== 0) {
          changedItems += 1;
          const val = diff * (Number(p.buyPrice) || 0);
          if (val < 0) shortageValue += Math.abs(val);
          else surplusValue += val;
        }
      }
    });
    return { changedItems, shortageValue, surplusValue, totalScannedUnits };
  }, [products, countedMap]);

  const handleCommitStocktaking = () => {
    const adjustmentItems = products
      .filter((p) => Object.prototype.hasOwnProperty.call(countedMap, p.id))
      .map((p) => ({
        productId: p.id,
        countedQty: Math.max(0, Number(countedMap[p.id]) || 0),
        reason: description.trim() || 'انبارگردانی بارکدی فروشگاه',
      }))
      .filter((item) => {
        const prod = products.find((p) => p.id === item.productId);
        return prod && item.countedQty !== (Number(prod.stockQuantity) || 0);
      });

    if (adjustmentItems.length === 0) {
      setFeedback({
        type: 'error',
        text: 'مغایرتی برای ثبت سند تعدیل انبارگردانی وجود ندارد.',
      });
      return;
    }

    const voucher = performStocktaking(
      adjustmentItems,
      date,
      description.trim() || 'انبارگردانی بارکدی فروشگاه'
    );
    if (voucher) {
      setFeedback({
        type: 'success',
        text: `انبارگردانی با موفقیت ثبت شد و سند تعدیل شماره ${voucher.voucherNumber} صادر گردید.`,
      });
      setCountedMap({});
    } else {
      setFeedback({
        type: 'error',
        text: 'سند تعدیل صادر نشد. مقادیر شمارش‌شده را بررسی کنید.',
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Scanner & Controls Header */}
      <div className="bg-white border border-[#E5E5DF] rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#171717] flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#0F5C52]" />
              <span>انبارگردانی بارکدی فروشگاه</span>
            </h2>
            <p className="text-xs text-[#5C5C57] mt-0.5">
              اتیکت لباس‌ها را با بارکدخوان اسکن کنید یا تعداد واقعی را وارد نمایید تا سند تعدیل کسری/اضافی به‌صورت خودکار صادر شود.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadSystemAsCounted}
              className="px-3 py-2 bg-[#F7F7F5] hover:bg-[#EFEFEA] border border-[#E5E5DF] text-[#171717] rounded-xl text-xs font-semibold transition whitespace-nowrap"
            >
              بارگذاری موجودی سیستم
            </button>
            <button
              type="button"
              onClick={handleResetCounts}
              className="px-3 py-2 bg-[#F7F7F5] hover:bg-[#EFEFEA] border border-[#E5E5DF] text-[#5C5C57] rounded-xl text-xs font-semibold flex items-center gap-1 transition whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>پاکسازی شمارش</span>
            </button>
            <button
              type="button"
              disabled={summary.changedItems === 0}
              onClick={handleCommitStocktaking}
              className="px-4 py-2 bg-[#0F5C52] hover:bg-[#0B463E] disabled:opacity-45 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>ثبت نهایی انبارگردانی و سند تعدیل ({summary.changedItems})</span>
            </button>
          </div>
        </div>

        {/* Barcode scan bar + date/desc */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
          <form onSubmit={handleScanSubmit} className="lg:col-span-6 flex gap-2">
            <div className="relative flex-1">
              <ScanLine className="w-4 h-4 text-[#0F5C52] absolute right-3 top-2.5" />
              <input
                ref={scanRef}
                type="text"
                autoFocus
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="بارکد اتیکت لباس را اسکن کنید (هر اسکن +۱ عدد به شمارش اضافه می‌کند)..."
                dir="ltr"
                className="ledger-input pr-9 pl-3 py-2 font-mono text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowCamera(true)}
              title="اسکن با دوربین"
              className="px-3 py-2 bg-[#F7F7F5] hover:bg-[#EFEFEA] border border-[#E5E5DF] text-[#171717] rounded-xl transition"
            >
              <Camera className="w-4 h-4" />
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-[#171717] hover:bg-[#2C2C2A] text-white rounded-xl text-xs font-semibold whitespace-nowrap transition"
            >
              ثبت اسکن
            </button>
          </form>

          <div className="lg:col-span-2">
            <input
              type="text"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              placeholder="تاریخ انبارگردانی"
              dir="ltr"
              className="ledger-input py-2 text-xs text-center font-mono"
            />
          </div>
          <div className="lg:col-span-4">
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="شرح سند انبارگردانی"
              className="ledger-input py-2 text-xs"
            />
          </div>
        </div>

        {feedback && (
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-[#ECF5F3] border-[#C6E2DC] text-[#0F5C52]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E5E5DF] rounded-2xl p-3.5">
          <div className="text-[11px] text-[#5C5C57]">اقلام شمارش‌شده</div>
          <div className="text-lg font-bold text-[#171717] mt-1 tabular-nums">
            {Object.keys(countedMap).length} <span className="text-xs font-normal text-[#8A8A82]">کالا ({summary.totalScannedUnits} عدد)</span>
          </div>
        </div>
        <div className="bg-white border border-[#E5E5DF] rounded-2xl p-3.5">
          <div className="text-[11px] text-[#5C5C57]">کالاهای دارای مغایرت</div>
          <div className="text-lg font-bold text-[#171717] mt-1 tabular-nums">
            {summary.changedItems} <span className="text-xs font-normal text-[#8A8A82]">کالا</span>
          </div>
        </div>
        <div className="bg-white border border-[#E5E5DF] rounded-2xl p-3.5">
          <div className="text-[11px] text-[#5C5C57]">ارزش ریالی کسری انبار</div>
          <div className="text-lg font-bold text-[#B91C1C] mt-1 tabular-nums">
            {formatCurrency(summary.shortageValue, currency)}
          </div>
        </div>
        <div className="bg-white border border-[#E5E5DF] rounded-2xl p-3.5">
          <div className="text-[11px] text-[#5C5C57]">ارزش ریالی اضافی انبار</div>
          <div className="text-lg font-bold text-[#0F5C52] mt-1 tabular-nums">
            {formatCurrency(summary.surplusValue, currency)}
          </div>
        </div>
      </div>

      {/* Comparison Table */}
      <div className="bg-white border border-[#E5E5DF] rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#EFEFEA] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#8A8A82] absolute right-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="فیلتر نام لباس یا بارکد..."
              className="ledger-input pr-9 pl-3 py-1.5 text-xs"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[#5C5C57] cursor-pointer">
            <input
              type="checkbox"
              checked={onlyDiscrepancies}
              onChange={(e) => setOnlyDiscrepancies(e.target.checked)}
              className="accent-[#0F5C52]"
            />
            <span>فقط نمایش کالاهای دارای مغایرت</span>
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#FBFBF9] border-b border-[#EFEFEA] text-[#5C5C57]">
              <tr>
                <th className="py-2.5 px-4 font-semibold">کالا و بارکد</th>
                <th className="py-2.5 px-3 font-semibold text-center">موجودی سیستم</th>
                <th className="py-2.5 px-3 font-semibold text-center">شمارش واقعی</th>
                <th className="py-2.5 px-3 font-semibold text-center">اختلاف تعدادی</th>
                <th className="py-2.5 px-4 font-semibold text-left">ارزش مغایرت (بهای تمام‌شده)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFEA]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#8A8A82]">
                    کالایی با این فیلتر یافت نشد.
                  </td>
                </tr>
              ) : (
                rows.map(({ product, hasCounted, systemQty, countedQty, diffQty, diffValue }) => (
                  <tr
                    key={product.id}
                    className={diffQty !== 0 ? 'bg-[#FFFDF7]' : 'hover:bg-[#FBFBF9]'}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-[#171717]">{product.title}</div>
                      <div className="text-[11px] text-[#8A8A82] font-mono" dir="ltr">
                        {product.barcode || product.code}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[#5C5C57]">
                      {systemQty} {product.unit}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="number"
                        min={0}
                        value={hasCounted ? countedQty : ''}
                        placeholder={String(systemQty)}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setCountedMap((prev) => {
                              const copy = { ...prev };
                              delete copy[product.id];
                              return copy;
                            });
                            return;
                          }
                          setCountedMap((prev) => ({
                            ...prev,
                            [product.id]: Math.max(0, Number(raw) || 0),
                          }));
                        }}
                        className={`w-24 text-center py-1 px-2 rounded-lg border font-mono font-bold tabular-nums text-xs ${
                          hasCounted
                            ? 'border-[#0F5C52] bg-[#ECF5F3]/50 text-[#171717]'
                            : 'border-[#E5E5DF] bg-white text-[#5C5C57]'
                        }`}
                      />
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums">
                      {diffQty === 0 ? (
                        <span className="text-[#8A8A82]">۰</span>
                      ) : diffQty > 0 ? (
                        <span className="text-[#0F5C52]">+{diffQty}</span>
                      ) : (
                        <span className="text-[#B91C1C]">{diffQty}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-left font-mono font-semibold tabular-nums">
                      {diffValue === 0 ? (
                        <span className="text-[#8A8A82]">—</span>
                      ) : (
                        <span className={diffValue > 0 ? 'text-[#0F5C52]' : 'text-[#B91C1C]'}>
                          {diffValue > 0 ? '+' : ''}
                          {formatCurrency(diffValue, currency)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showCamera && (
        <BarcodeCameraScannerModal
          title="اسکن بارکد انبارگردانی"
          subtitle="هر بارکد اسکن‌شده یک عدد به شمارش آن لباس اضافه می‌کند"
          onScan={(code) => handleScanBarcode(code)}
          onClose={() => setShowCamera(false)}
        />
      )}
    </div>
  );
};
