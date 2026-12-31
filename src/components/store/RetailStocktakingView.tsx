import React, { useMemo, useRef, useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import {
  formatCurrency,
  getCurrentShamsiDate,
  toPersianDigits,
} from '../../utils/dateUtils';
import { ShamsiDateInput } from '../common/ShamsiDateInput';
import { BarcodeCameraScannerModal } from '../pos/BarcodeCameraScannerModal';
import {
  findProductByScanCode,
  matchesProductQuery,
  sanitizeBarcodeValue,
} from '../../utils/productSearch';
import { isTouchDevice, playCameraScanBeep } from '../../utils/cameraUtils';
import { exportStructuredExcel } from '../../utils/reportExportUtils';
import {
  ScanLine,
  ClipboardCheck,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Search,
  Camera,
  Minus,
  Plus,
  FileSpreadsheet,
  History,
  AlertTriangle,
} from 'lucide-react';

type StatusFilter = 'all' | 'counted' | 'discrepancy' | 'uncounted';

export const RetailStocktakingView: React.FC = () => {
  const { products, productCategories, settings, performStocktaking } = useAccounting();
  const currency = settings.currency || 'تومان';

  const [scanInput, setScanInput] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [date, setDate] = useState(getCurrentShamsiDate());
  const [description, setDescription] = useState('انبارگردانی دوره‌ای فروشگاه پوشاک');
  const [countedMap, setCountedMap] = useState<Record<string, number>>({});
  const [recentScans, setRecentScans] = useState<Array<{ id: string; title: string; qty: number; time: string }>>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [confirmCommit, setConfirmCommit] = useState(false);

  const scanRef = useRef<HTMLInputElement | null>(null);
  const countedMapRef = useRef<Record<string, number>>(countedMap);
  countedMapRef.current = countedMap;

  const setProductCount = (productId: string, nextVal: number | null) => {
    setConfirmCommit(false);
    setCountedMap((prev) => {
      if (nextVal === null) {
        const copy = { ...prev };
        delete copy[productId];
        countedMapRef.current = copy;
        return copy;
      }
      const next = { ...prev, [productId]: Math.max(0, nextVal) };
      countedMapRef.current = next;
      return next;
    });
  };

  const handleScanBarcode = (rawCode: string) => {
    const clean = sanitizeBarcodeValue(rawCode);
    if (!clean) return;
    const matched = findProductByScanCode(products, clean);

    if (!matched) {
      playCameraScanBeep('error');
      setFeedback({
        type: 'error',
        text: `کالایی با بارکد، QR یا کد «${clean}» در فروشگاه ثبت نشده است.`,
      });
      return;
    }

    const nextQty = (countedMapRef.current[matched.id] ?? 0) + 1;
    setProductCount(matched.id, nextQty);
    playCameraScanBeep('success');

    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    setRecentScans((prev) => [{ id: matched.id, title: matched.title, qty: nextQty, time }, ...prev].slice(0, 6));

    setFeedback({
      type: 'success',
      text: `شمارش شد: ${matched.title} — شمارش فعلی: ${toPersianDigits(nextQty)} ${matched.unit} (سیستم: ${toPersianDigits(matched.stockQuantity)})`,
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
    countedMapRef.current = next;
    setCountedMap(next);
    setConfirmCommit(false);
    setFeedback({
      type: 'success',
      text: 'موجودی فعلی سیستم به‌عنوان پایه شمارش بارگذاری شد. اکنون فقط مغایرت‌ها را تغییر دهید.',
    });
  };

  const handleResetCounts = () => {
    countedMapRef.current = {};
    setCountedMap({});
    setRecentScans([]);
    setConfirmCommit(false);
    setFeedback(null);
    scanRef.current?.focus();
  };

  const rows = useMemo(() => {
    return products
      .filter((p) => {
        if (categoryFilter !== 'all' && p.categoryId !== categoryFilter) return false;
        return matchesProductQuery(p, search);
      })
      .map((p) => {
        const hasCounted = Object.prototype.hasOwnProperty.call(countedMap, p.id);
        const systemQty = Number(p.stockQuantity) || 0;
        const countedQty = hasCounted ? countedMap[p.id] : systemQty;
        const diffQty = hasCounted ? countedQty - systemQty : 0;
        const diffValue = diffQty * (Number(p.buyPrice) || 0);
        const status: 'uncounted' | 'matched' | 'shortage' | 'surplus' = !hasCounted
          ? 'uncounted'
          : diffQty === 0
          ? 'matched'
          : diffQty < 0
          ? 'shortage'
          : 'surplus';
        return {
          product: p,
          hasCounted,
          systemQty,
          countedQty,
          diffQty,
          diffValue,
          status,
        };
      })
      .filter((r) => {
        if (statusFilter === 'counted') return r.hasCounted;
        if (statusFilter === 'discrepancy') return r.diffQty !== 0;
        if (statusFilter === 'uncounted') return !r.hasCounted;
        return true;
      });
  }, [products, countedMap, search, categoryFilter, statusFilter]);

  const summary = useMemo(() => {
    let countedProducts = 0;
    let changedItems = 0;
    let shortageValue = 0;
    let surplusValue = 0;
    let totalScannedUnits = 0;

    products.forEach((p) => {
      if (Object.prototype.hasOwnProperty.call(countedMap, p.id)) {
        countedProducts += 1;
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
    const uncountedCount = Math.max(0, products.length - countedProducts);
    return { countedProducts, uncountedCount, changedItems, shortageValue, surplusValue, totalScannedUnits };
  }, [products, countedMap]);

  // Recent stocktaking adjustment history across all products
  const adjustmentHistory = useMemo(() => {
    const items: Array<{
      id: string;
      date: string;
      productTitle: string;
      productCode: string;
      unit: string;
      systemQty: number;
      countedQty: number;
      diffQty: number;
      valueDiff: number;
      voucherNumber?: number;
      reason: string;
    }> = [];

    products.forEach((p) => {
      (p.stockAdjustments || []).forEach((adj, idx) => {
        items.push({
          id: `${p.id}-${adj.id || idx}`,
          date: adj.date,
          productTitle: p.title,
          productCode: p.barcode || p.code,
          unit: p.unit || 'عدد',
          systemQty: adj.systemQty,
          countedQty: adj.countedQty,
          diffQty: adj.diffQty,
          valueDiff: Math.round(adj.diffQty * (adj.unitCost || p.buyPrice || 0)),
          voucherNumber: adj.voucherNumber,
          reason: adj.reason || 'انبارگردانی فروشگاه',
        });
      });
    });

    items.sort((a, b) => b.date.localeCompare(a.date));
    return items.slice(0, 20);
  }, [products]);

  const handleExportExcel = () => {
    const exportRows = rows.map((r, idx) => ({
      idx: idx + 1,
      title: r.product.title,
      code: r.product.barcode || r.product.code,
      systemQty: r.systemQty,
      countedQty: r.hasCounted ? r.countedQty : 'شمارش‌نشده',
      diffQty: r.diffQty,
      diffValue: r.diffValue,
      status:
        r.status === 'uncounted'
          ? 'شمارش‌نشده'
          : r.status === 'matched'
          ? 'مطابق'
          : r.status === 'shortage'
          ? 'کسری'
          : 'اضافی',
    }));

    void exportStructuredExcel(`گزارش-انبارگردانی-${date.replace(/\//g, '-')}.xlsx`, [
      {
        sheetName: 'انبارگردانی',
        companyName: settings.companyName,
        reportTitle: 'گزارش شمارش و مغایرت انبارگردانی فروشگاه',
        subtitle: `تاریخ: ${date} | شرح: ${description}`,
        metaPairs: [
          { label: 'کالاهای شمارش‌شده', value: `${summary.countedProducts} از ${products.length}` },
          { label: 'اقلام دارای مغایرت', value: `${summary.changedItems} کالا` },
          { label: 'ارزش کسری', value: formatCurrency(summary.shortageValue, currency) },
          { label: 'ارزش اضافی', value: formatCurrency(summary.surplusValue, currency) },
        ],
        columns: [
          { header: 'ردیف', key: 'idx', align: 'center', format: 'number', width: 7 },
          { header: 'نام لباس / کالا', key: 'title', align: 'right', width: 26 },
          { header: 'بارکد / کد', key: 'code', align: 'center', width: 18 },
          { header: 'موجودی سیستم', key: 'systemQty', align: 'center', format: 'decimal', width: 14 },
          { header: 'شمارش واقعی', key: 'countedQty', align: 'center', width: 14 },
          { header: 'اختلاف', key: 'diffQty', align: 'center', format: 'decimal', width: 11 },
          { header: `ارزش مغایرت (${currency})`, key: 'diffValue', align: 'left', format: 'number', width: 18 },
          { header: 'وضعیت', key: 'status', align: 'center', width: 14 },
        ],
        rows: exportRows,
      },
    ]);
  };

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
      setConfirmCommit(false);
      return;
    }

    const voucher = performStocktaking(
      adjustmentItems,
      date,
      description.trim() || 'انبارگردانی بارکدی فروشگاه'
    );
    setConfirmCommit(false);
    if (voucher) {
      setFeedback({
        type: 'success',
        text: `انبارگردانی با موفقیت ثبت شد، موجودی انبار بروز شد و سند تعدیل شماره ${toPersianDigits(voucher.voucherNumber)} صادر گردید.`,
      });
      countedMapRef.current = {};
      setCountedMap({});
      setRecentScans([]);
    } else {
      setFeedback({
        type: 'success',
        text: 'موجودی کالاهای شمارش‌شده با موفقیت بروز شد.',
      });
      countedMapRef.current = {};
      setCountedMap({});
      setRecentScans([]);
    }
  };

  const progressPct = products.length > 0 ? Math.round((summary.countedProducts / products.length) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Top Action & Scanner Card */}
      <div className="bg-white border border-[#E5E5DF] rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#171717] flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#0F5C52]" />
              <span>انبارگردانی بارکدی فروشگاه</span>
            </h2>
            <p className="text-xs text-[#5C5C57] mt-0.5">
              اتیکت لباس‌ها را اسکن کنید (هر اسکن +۱) یا تعداد واقعی را وارد نمایید تا فقط اقلام دارای مغایرت با سند تعدیل رسمی اصلاح شوند.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleLoadSystemAsCounted}
              className="px-3 py-2 bg-[#F7F7F5] hover:bg-[#EFEFEA] border border-[#E5E5DF] text-[#171717] rounded-xl text-xs font-semibold transition whitespace-nowrap"
            >
              بارگذاری موجودی سیستم
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3 py-2 bg-white hover:bg-[#F2F2EE] border border-[#D4D4CC] text-[#171717] rounded-xl text-xs font-semibold flex items-center gap-1 transition whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F5C52]" />
              <span>اکسل گزارش</span>
            </button>
            <button
              type="button"
              onClick={handleResetCounts}
              className="px-3 py-2 bg-white hover:bg-[#FEF2F2] border border-[#E5E5DF] text-[#5C5C57] hover:text-[#B91C1C] rounded-xl text-xs font-semibold flex items-center gap-1 transition whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>پاکسازی</span>
            </button>
            <button
              type="button"
              disabled={summary.changedItems === 0}
              onClick={() => setConfirmCommit(true)}
              className="px-4 py-2 bg-[#0F5C52] hover:bg-[#0B463E] disabled:opacity-45 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>ثبت نهایی تعدیل ({toPersianDigits(summary.changedItems)})</span>
            </button>
          </div>
        </div>

        {/* Inline Commit Confirmation Bar */}
        {confirmCommit && summary.changedItems > 0 && (
          <div className="p-3 rounded-xl bg-[#FDFBF5] border border-[#F59E0B]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div className="flex items-start gap-2 text-[#92400E] font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
              <span>
                آیا از ثبت نهایی تعدیل موجودی برای <strong>{toPersianDigits(summary.changedItems)} کالا</strong> (کسری:{' '}
                {formatCurrency(summary.shortageValue, currency)} · اضافی:{' '}
                {formatCurrency(summary.surplusValue, currency)}) و صدور خودکار سند حسابداری مطمئن هستید؟
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmCommit(false)}
                className="px-3 py-1.5 rounded-lg border border-[#D4D4CC] bg-white text-[#5C5C57] font-semibold hover:bg-[#F2F2EE]"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={handleCommitStocktaking}
                className="px-4 py-1.5 rounded-lg bg-[#0F5C52] hover:bg-[#0B463E] text-white font-bold"
              >
                تایید و صدور سند تعدیل
              </button>
            </div>
          </div>
        )}

        {/* Barcode scan bar + Shamsi date + description */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 pt-1 border-t border-[#EFEFEA]">
          <form onSubmit={handleScanSubmit} className="lg:col-span-6 flex gap-2">
            <div className="relative flex-1">
              <ScanLine className="w-4 h-4 text-[#0F5C52] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={scanRef}
                type="text"
                autoFocus={!isTouchDevice()}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-kb-enter="native"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="بارکد یا QR را اسکن کنید (+۱ به شمارش)..."
                dir="ltr"
                className="ledger-input pr-9 pl-3 py-2.5 font-mono text-xs bg-[#FBFBF9] focus:bg-white border-[#0F5C52]/40"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowCamera(true)}
              title="اسکن مستقیم با دوربین داخل برنامه"
              className="px-3 rounded-xl bg-white hover:bg-[#F2F2EE] border border-[#D4D4CC] text-[#0F5C52] transition shrink-0"
            >
              <Camera className="w-4 h-4" />
            </button>
            <button
              type="submit"
              className="px-4 bg-[#171717] hover:bg-[#2C2C2A] text-white rounded-xl text-xs font-bold whitespace-nowrap transition shrink-0"
            >
              ثبت اسکن
            </button>
          </form>

          <div className="lg:col-span-2">
            <ShamsiDateInput value={date} onChange={setDate} className="ledger-input py-2.5 text-xs text-center font-mono" />
          </div>
          <div className="lg:col-span-4">
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="شرح سند انبارگردانی"
              className="ledger-input py-2.5 text-xs"
            />
          </div>
        </div>

        {/* Live Feedback + Recent Scan Trail */}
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

        {recentScans.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 text-[11px] [scrollbar-width:none]">
            <span className="text-[#8A8A82] shrink-0 font-semibold">آخرین اسکن‌ها:</span>
            {recentScans.map((s, idx) => (
              <span
                key={`${s.id}-${s.time}-${idx}`}
                className="px-2.5 py-1 rounded-lg bg-[#F7F7F5] border border-[#E5E5DF] text-[#171717] whitespace-nowrap shrink-0 tabular-nums"
              >
                {s.title}: <strong className="text-[#0F5C52]">{toPersianDigits(s.qty)}</strong>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* KPI Summary Strip + Progress */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E5E5DF] rounded-2xl p-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[#5C5C57]">
            <span>پیشرفت شمارش</span>
            <span className="font-mono font-bold text-[#0F5C52] tabular-nums">{toPersianDigits(progressPct)}٪</span>
          </div>
          <div className="text-base font-bold text-[#171717] tabular-nums">
            {toPersianDigits(summary.countedProducts)} از {toPersianDigits(products.length)}{' '}
            <span className="text-xs font-normal text-[#8A8A82]">({toPersianDigits(summary.totalScannedUnits)} عدد)</span>
          </div>
          <div className="h-1.5 rounded-full bg-[#EFEFEA] overflow-hidden">
            <div className="h-full bg-[#0F5C52] transition-all" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
        <div className="bg-white border border-[#E5E5DF] rounded-2xl p-3.5">
          <div className="text-[11px] text-[#5C5C57]">اقلام دارای مغایرت</div>
          <div className="text-lg font-bold text-[#171717] mt-1 tabular-nums">
            {toPersianDigits(summary.changedItems)} <span className="text-xs font-normal text-[#8A8A82]">کالا</span>
          </div>
          <div className="text-[10.5px] text-[#8A8A82] mt-0.5 tabular-nums">
            {toPersianDigits(summary.uncountedCount)} کالا شمارش‌نشده
          </div>
        </div>
        <div className="bg-white border border-[#E5E5DF] rounded-2xl p-3.5">
          <div className="text-[11px] text-[#5C5C57]">ارزش کسری انبار</div>
          <div className="text-lg font-bold text-[#B91C1C] mt-1 tabular-nums">
            {formatCurrency(summary.shortageValue, currency)}
          </div>
          <div className="text-[10.5px] text-[#8A8A82] mt-0.5">کسر از سرفصل تعدیل (۶۰۴۰۱)</div>
        </div>
        <div className="bg-white border border-[#E5E5DF] rounded-2xl p-3.5">
          <div className="text-[11px] text-[#5C5C57]">ارزش اضافی انبار</div>
          <div className="text-lg font-bold text-[#0F5C52] mt-1 tabular-nums">
            {formatCurrency(summary.surplusValue, currency)}
          </div>
          <div className="text-[10.5px] text-[#8A8A82] mt-0.5">اضافه به موجودی انبار (۱۰۴۰۱)</div>
        </div>
      </div>

      {/* Comparison Table with Filter Tabs & Touch Steppers */}
      <div className="bg-white border border-[#E5E5DF] rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#EFEFEA] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 bg-[#EFEFEA] rounded-xl gap-0.5 text-xs">
              {(
                [
                  { id: 'all', label: 'همه', count: products.length },
                  { id: 'counted', label: 'شمارش‌شده', count: summary.countedProducts },
                  { id: 'discrepancy', label: 'مغایرت‌دار', count: summary.changedItems },
                  { id: 'uncounted', label: 'شمارش‌نشده', count: summary.uncountedCount },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition whitespace-nowrap flex items-center gap-1 ${
                    statusFilter === tab.id
                      ? 'bg-white text-[#171717] shadow-2xs'
                      : 'text-[#5C5C57] hover:text-[#171717]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono text-[10.5px] text-[#8A8A82] tabular-nums">
                    {toPersianDigits(tab.count)}
                  </span>
                </button>
              ))}
            </div>

            {productCategories.length > 0 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="ledger-input py-1.5 text-xs w-36"
              >
                <option value="all">همه گروه‌ها</option>
                {productCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-[#8A8A82] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="فیلتر نام لباس، بارکد یا کد..."
              className="ledger-input pr-9 pl-3 py-1.5 text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#FBFBF9] border-b border-[#EFEFEA] text-[#5C5C57]">
              <tr>
                <th className="py-2.5 px-4 font-semibold">کالا و بارکد</th>
                <th className="py-2.5 px-3 font-semibold text-center w-28">موجودی سیستم</th>
                <th className="py-2.5 px-3 font-semibold text-center w-44">شمارش واقعی</th>
                <th className="py-2.5 px-3 font-semibold text-center w-28">وضعیت</th>
                <th className="py-2.5 px-3 font-semibold text-center w-24">اختلاف</th>
                <th className="py-2.5 px-4 font-semibold text-left w-36">ارزش مغایرت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFEA] tabular-nums">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#8A8A82]">
                    کالایی مطابق این فیلتر یافت نشد.
                  </td>
                </tr>
              ) : (
                rows.map(({ product, hasCounted, systemQty, countedQty, diffQty, diffValue, status }) => (
                  <tr
                    key={product.id}
                    className={
                      status === 'shortage'
                        ? 'bg-[#FEF2F2]/40'
                        : status === 'surplus'
                        ? 'bg-[#ECF5F3]/40'
                        : 'hover:bg-[#FBFBF9]'
                    }
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-[#171717]">{product.title}</div>
                      <div className="text-[11px] text-[#8A8A82] font-mono" dir="ltr">
                        {product.barcode || product.code}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-[#5C5C57]">
                      {toPersianDigits(systemQty)} {product.unit}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => setProductCount(product.id, Math.max(0, (hasCounted ? countedQty : systemQty) - 1))}
                          className="w-7 h-7 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] flex items-center justify-center transition"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={hasCounted ? countedQty : ''}
                          placeholder={String(systemQty)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                              setProductCount(product.id, null);
                              return;
                            }
                            setProductCount(product.id, Math.max(0, Number(raw) || 0));
                          }}
                          className={`w-16 text-center py-1 px-1.5 rounded-lg border font-mono font-bold text-xs ${
                            hasCounted
                              ? 'border-[#0F5C52] bg-white text-[#171717]'
                              : 'border-[#E5E5DF] bg-[#F7F7F5] text-[#5C5C57]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setProductCount(product.id, (hasCounted ? countedQty : systemQty) + 1)}
                          className="w-7 h-7 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] flex items-center justify-center transition"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {status === 'uncounted' ? (
                        <span className="text-[11px] text-[#8A8A82]">شمارش‌نشده</span>
                      ) : status === 'matched' ? (
                        <span className="text-[11px] font-semibold text-[#16A34A]">مطابق سیستم</span>
                      ) : status === 'shortage' ? (
                        <span className="text-[11px] font-bold text-[#B91C1C]">کسری</span>
                      ) : (
                        <span className="text-[11px] font-bold text-[#0F5C52]">اضافی</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold">
                      {diffQty === 0 ? (
                        <span className="text-[#8A8A82]">۰</span>
                      ) : diffQty > 0 ? (
                        <span className="text-[#0F5C52]">+{toPersianDigits(diffQty)}</span>
                      ) : (
                        <span className="text-[#B91C1C]">{toPersianDigits(diffQty)}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-left font-mono font-semibold whitespace-nowrap">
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

      {/* Historical Stocktaking Adjustments Log */}
      {adjustmentHistory.length > 0 && (
        <div className="bg-white border border-[#E5E5DF] rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#EFEFEA] bg-[#FBFBF9] flex items-center gap-2 text-xs font-bold text-[#171717]">
            <History className="w-4 h-4 text-[#0F5C52]" />
            <span>تاریخچه اخیر تعدیل‌های انبارگردانی ({toPersianDigits(adjustmentHistory.length)} مورد آخر)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#F7F7F5] text-[#5C5C57] border-b border-[#EFEFEA]">
                <tr>
                  <th className="py-2 px-4 font-semibold">تاریخ</th>
                  <th className="py-2 px-3 font-semibold">کالا</th>
                  <th className="py-2 px-3 font-semibold text-center">قبل / واقعی</th>
                  <th className="py-2 px-3 font-semibold text-center">اختلاف</th>
                  <th className="py-2 px-3 font-semibold text-left">ارزش تعدیل</th>
                  <th className="py-2 px-4 font-semibold text-center">شماره سند</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEFEA] tabular-nums">
                {adjustmentHistory.map((adj) => (
                  <tr key={adj.id} className="hover:bg-[#FBFBF9]">
                    <td className="py-2 px-4 font-mono text-[#5C5C57]">{toPersianDigits(adj.date)}</td>
                    <td className="py-2 px-3">
                      <div className="font-semibold text-[#171717]">{adj.productTitle}</div>
                      <div className="text-[10.5px] text-[#8A8A82]">{adj.reason}</div>
                    </td>
                    <td className="py-2 px-3 text-center font-mono text-[#5C5C57]">
                      {toPersianDigits(adj.systemQty)} ← {toPersianDigits(adj.countedQty)} {adj.unit}
                    </td>
                    <td
                      className={`py-2 px-3 text-center font-mono font-bold ${
                        adj.diffQty > 0 ? 'text-[#0F5C52]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {adj.diffQty > 0 ? `+${toPersianDigits(adj.diffQty)}` : toPersianDigits(adj.diffQty)}
                    </td>
                    <td className="py-2 px-3 text-left font-mono font-semibold">
                      {formatCurrency(Math.abs(adj.valueDiff), currency)}
                    </td>
                    <td className="py-2 px-4 text-center font-mono text-[#5C5C57]">
                      {adj.voucherNumber ? `#${toPersianDigits(adj.voucherNumber)}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
