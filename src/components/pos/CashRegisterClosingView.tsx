import React, { useMemo, useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useAuth } from '../../context/AuthContext';
import { CashRegisterClosing, Invoice } from '../../types/accounting';
import {
  formatCurrency,
  formatNumberWithCommas,
  getCurrentShamsiDate,
  parseNumberFromInput,
  toPersianDigits,
} from '../../utils/dateUtils';
import { ShamsiDateInput } from '../common/ShamsiDateInput';
import { ThermalReceiptPrintModal } from './ThermalReceiptPrintModal';
import {
  Calculator,
  CheckCircle2,
  XCircle,
  Clock,
  Printer,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  AlertTriangle,
  ShieldCheck,
  UserCheck,
  FileText,
} from 'lucide-react';

export const CashRegisterClosingView: React.FC = () => {
  const {
    invoices,
    bankAccounts,
    cashRegisterClosings,
    submitCashRegisterClosing,
    approveCashRegisterClosing,
    rejectCashRegisterClosing,
    refreshCashRegisterClosings,
    settings,
  } = useAccounting();
  const { currentUser, hasPermission } = useAuth();

  const isManager =
    currentUser?.role === 'admin' || hasPermission('canApprovePayments');

  const [closingDate, setClosingDate] = useState<string>(getCurrentShamsiDate());
  const [shiftLabel, setShiftLabel] = useState<string>('بستن پایان روز');
  const [countedCashInput, setCountedCashInput] = useState<string>('');
  const [countedPosInput, setCountedPosInput] = useState<string>('');
  const [countedBankInput, setCountedBankInput] = useState<string>('');
  const [cashierNotes, setCashierNotes] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Manager cartable filters & review state
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending_manager' | 'approved' | 'rejected'>(
    isManager ? 'pending_manager' : 'all'
  );
  const [expandedClosingId, setExpandedClosingId] = useState<string | null>(null);
  const [managerNotesById, setManagerNotesById] = useState<Record<string, string>>({});
  const [postVarianceVoucherById, setPostVarianceVoucherById] = useState<Record<string, boolean>>({});
  const [printClosing, setPrintClosing] = useState<CashRegisterClosing | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5000);
  };

  // IDs of bank accounts by type so we accurately split POS vs Bank Transfer vs Cash
  const posAccountIds = useMemo(
    () => new Set(bankAccounts.filter((b) => b.type === 'pos').map((b) => b.id)),
    [bankAccounts]
  );

  // Invoices already included in a pending or approved closing (so they aren't double-counted)
  const closedInvoiceIds = useMemo(() => {
    const set = new Set<string>();
    cashRegisterClosings.forEach((c) => {
      if (c.status === 'pending_manager' || c.status === 'approved') {
        (c.invoiceIds || []).forEach((id) => set.add(id));
      }
    });
    return set;
  }, [cashRegisterClosings]);

  // Current cashier's unclosed POS & retail sales/returns for the selected date
  const myShiftInvoices = useMemo(() => {
    const myId = currentUser?.id;
    const myName = currentUser?.fullName;
    return invoices.filter((inv) => {
      if (inv.type !== 'sales' && inv.type !== 'sales_return') return false;
      if (inv.date !== closingDate) return false;
      if (closedInvoiceIds.has(inv.id)) return false;
      // Match current logged-in cashier; if legacy invoice without cashierUserId and current user is admin, include it
      if (inv.cashierUserId) {
        return inv.cashierUserId === myId;
      }
      if (inv.cashierName && myName) {
        return inv.cashierName === myName;
      }
      return currentUser?.role === 'admin';
    });
  }, [invoices, closingDate, closedInvoiceIds, currentUser]);

  // System calculated shift summary
  const shiftSummary = useMemo(() => {
    let salesCount = 0;
    let returnCount = 0;
    let exchangeCount = 0;
    let grossSales = 0;
    let totalDiscounts = 0;
    let totalReturns = 0;
    let expectedCash = 0;
    let expectedPos = 0;
    let expectedBankTransfer = 0;
    let expectedTorobPay = 0;
    let expectedCredit = 0;
    const posTotalsMap = new Map<string, number>();
    const bankTotalsMap = new Map<string, number>();

    myShiftInvoices.forEach((inv) => {
      const sign = inv.type === 'sales_return' ? -1 : 1;
      const cashAmt = (inv.settlement?.cashPayments || []).reduce(
        (s, p) => s + (Number(p.amount) || 0),
        0
      );
      let posAmt = 0;
      let bankAmt = 0;
      (inv.settlement?.bankPayments || []).forEach((p) => {
        const amt = Number(p.amount) || 0;
        const tracking = (p.trackingCode || '').trim().toUpperCase();
        const isExplicitCard2Card = tracking === 'CARD2CARD';
        const isPos =
          !isExplicitCard2Card &&
          (tracking === 'POS' ||
            posAccountIds.has(p.bankId) ||
            (p.bankTitle || '').includes('کارتخوان') ||
            (p.bankTitle || '').toUpperCase().includes('POS'));
        const label = (p.bankTitle || '').trim() || (isPos ? 'کارتخوان' : 'کارت‌به‌کارت');
        if (isPos) {
          posAmt += amt;
          posTotalsMap.set(label, (posTotalsMap.get(label) || 0) + sign * amt);
        } else {
          bankAmt += amt;
          bankTotalsMap.set(label, (bankTotalsMap.get(label) || 0) + sign * amt);
        }
      });
      const torobAmt = Number(inv.settlement?.torobPayAmount) || 0;
      const creditAmt = Number(inv.settlement?.creditAmount) || 0;

      if (inv.type === 'sales') {
        salesCount += 1;
        if (inv.exchangeSummary) exchangeCount += 1;
        grossSales += Number(inv.subTotal) || 0;
        totalDiscounts +=
          (Number(inv.totalItemsDiscount) || 0) + (Number(inv.totalInvoiceDiscount) || 0);
        expectedCash += cashAmt;
        expectedPos += posAmt;
        expectedBankTransfer += bankAmt;
        expectedTorobPay += torobAmt;
        // Exclude pure exchange offset credits from store customer credit
        if (!inv.exchangeSummary) {
          expectedCredit += creditAmt;
        }
      } else if (inv.type === 'sales_return') {
        returnCount += 1;
        totalReturns += Number(inv.grandTotal) || 0;
        expectedCash -= cashAmt;
        expectedPos -= posAmt;
        expectedBankTransfer -= bankAmt;
        expectedTorobPay -= torobAmt;
      }
    });

    const netSales = Math.max(0, grossSales - totalDiscounts - totalReturns);
    const posBreakdown = Array.from(posTotalsMap.entries())
      .map(([title, amount]) => ({ title, amount }))
      .filter((x) => x.amount !== 0);
    const bankBreakdown = Array.from(bankTotalsMap.entries())
      .map(([title, amount]) => ({ title, amount }))
      .filter((x) => x.amount !== 0);

    return {
      salesCount,
      returnCount,
      exchangeCount,
      grossSales,
      totalDiscounts,
      totalReturns,
      netSales,
      expectedCash,
      expectedPos,
      expectedBankTransfer,
      expectedTorobPay,
      expectedCredit,
      posBreakdown,
      bankBreakdown,
      invoiceIds: myShiftInvoices.map((i) => i.id),
    };
  }, [myShiftInvoices, posAccountIds]);

  const parsedCountedCash =
    countedCashInput.trim() === ''
      ? shiftSummary.expectedCash
      : parseNumberFromInput(countedCashInput);
  const parsedCountedPos =
    countedPosInput.trim() === ''
      ? shiftSummary.expectedPos
      : parseNumberFromInput(countedPosInput);
  const parsedCountedBank =
    countedBankInput.trim() === ''
      ? shiftSummary.expectedBankTransfer
      : parseNumberFromInput(countedBankInput);

  const liveCashVariance = Math.round(parsedCountedCash - shiftSummary.expectedCash);
  const livePosVariance = Math.round(parsedCountedPos - shiftSummary.expectedPos);
  const liveBankVariance = Math.round(parsedCountedBank - shiftSummary.expectedBankTransfer);

  const handleSubmitClosing = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (
      shiftSummary.invoiceIds.length === 0 &&
      parsedCountedCash === 0 &&
      parsedCountedPos === 0 &&
      parsedCountedBank === 0
    ) {
      showFeedback('error', 'فیش فروش یا مبلغی برای بستن صندوق در این تاریخ ثبت نشده است.');
      return;
    }

    const { posBreakdown: _pb, bankBreakdown: _bb, ...closingTotals } = shiftSummary;
    const created = submitCashRegisterClosing({
      date: closingDate,
      shiftLabel,
      cashierUserId: currentUser.id,
      cashierName: currentUser.fullName || currentUser.username,
      ...closingTotals,
      countedCash: parsedCountedCash,
      countedPos: parsedCountedPos,
      countedBankTransfer: parsedCountedBank,
      cashierNotes,
    });

    setCountedCashInput('');
    setCountedPosInput('');
    setCountedBankInput('');
    setCashierNotes('');
    showFeedback(
      'success',
      `گزارش بستن صندوق #${toPersianDigits(created.closingNumber)} با موفقیت ثبت و به کارتابل تایید نهایی مدیر ارسال شد.`
    );
  };

  const visibleClosings = useMemo(() => {
    return cashRegisterClosings.filter((c) => {
      if (!isManager && currentUser && c.cashierUserId !== currentUser.id) {
        return false;
      }
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      return true;
    });
  }, [cashRegisterClosings, isManager, currentUser, statusFilter]);

  const pendingCount = useMemo(
    () => cashRegisterClosings.filter((c) => c.status === 'pending_manager').length,
    [cashRegisterClosings]
  );

  const invoiceMap = useMemo(() => {
    const map = new Map<string, Invoice>();
    invoices.forEach((inv) => map.set(inv.id, inv));
    return map;
  }, [invoices]);

  const handleApprove = (closing: CashRegisterClosing) => {
    const notes = managerNotesById[closing.id] || '';
    const postVoucher = postVarianceVoucherById[closing.id] !== false;
    const res = approveCashRegisterClosing(closing.id, {
      reviewedBy: currentUser?.fullName || 'مدیر فروشگاه',
      managerNotes: notes,
      postVarianceVoucher: postVoucher,
    });
    showFeedback(res.success ? 'success' : 'error', res.message);
  };

  const handleReject = (closing: CashRegisterClosing) => {
    const notes = managerNotesById[closing.id] || 'مغایرت شمارش نیاز به بررسی مجدد دارد.';
    const res = rejectCashRegisterClosing(
      closing.id,
      notes,
      currentUser?.fullName || 'مدیر فروشگاه'
    );
    showFeedback(res.success ? 'success' : 'error', res.message);
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-[#ECF5F3] border-[#0F5C52]/25 text-[#0F5C52]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Section 1: Cashier Daily Register Closing Form */}
      <div className="bg-white border border-[#E5E5DF] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#EFEFEA] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#171717] flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#0F5C52]" />
              <span>ثبت بستن صندوق روزانه ({currentUser?.fullName || 'فروشنده'})</span>
            </h2>
            <p className="text-[11px] text-[#8A8A82] mt-0.5">
              جمع فروش‌های ثبت‌شده شما در تاریخ انتخابی محاسبه شده و پس از تطبیق با موجودی واقعی کشو برای تایید نهایی مدیر ارسال می‌شود.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-36">
              <ShamsiDateInput value={closingDate} onChange={setClosingDate} />
            </div>
            <select
              value={shiftLabel}
              onChange={(e) => setShiftLabel(e.target.value)}
              className="ledger-input w-36 text-xs"
            >
              <option value="بستن پایان روز">بستن پایان روز</option>
              <option value="شیفت صبح">شیفت صبح</option>
              <option value="شیفت عصر">شیفت عصر</option>
            </select>
          </div>
        </div>

        <form onSubmit={handleSubmitClosing} className="p-4 space-y-4">
          {/* System calculated KPI strip — POS, Card-to-Card & Torob Pay clearly separated */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 tabular-nums">
            <div className="p-3 rounded-xl bg-[#F7F7F5] border border-[#E5E5DF]">
              <div className="text-[11px] text-[#5C5C57]">خالص فروش شیفت</div>
              <div className="text-base font-extrabold text-[#171717] mt-1">
                {formatCurrency(shiftSummary.netSales, settings.currency)}
              </div>
              <div className="text-[10.5px] text-[#8A8A82] mt-0.5">
                {toPersianDigits(shiftSummary.salesCount)} فروش · {toPersianDigits(shiftSummary.returnCount)} مرجوعی
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#ECF5F3] border border-[#C6E2DC]">
              <div className="text-[11px] font-semibold text-[#0F5C52]">جمع کارتخوان (POS)</div>
              <div className="text-base font-extrabold text-[#0F5C52] mt-1">
                {formatCurrency(shiftSummary.expectedPos, settings.currency)}
              </div>
              <div className="text-[10.5px] text-[#0F5C52]/80 mt-0.5">جدا از کارت‌به‌کارت</div>
            </div>

            <div className="p-3 rounded-xl bg-[#F7F7F5] border border-[#E5E5DF]">
              <div className="text-[11px] text-[#5C5C57]">جمع کارت‌به‌کارت</div>
              <div className="text-base font-extrabold text-[#1D4ED8] mt-1">
                {formatCurrency(shiftSummary.expectedBankTransfer, settings.currency)}
              </div>
              <div className="text-[10.5px] text-[#8A8A82] mt-0.5">واریز بانکی مستقیم</div>
            </div>

            <div className="p-3 rounded-xl bg-[#F5F3FF] border border-[#DDD6FE]">
              <div className="text-[11px] font-semibold text-[#6D28D9]">فروش ترب‌پی</div>
              <div className="text-base font-extrabold text-[#6D28D9] mt-1">
                {formatCurrency(shiftSummary.expectedTorobPay, settings.currency)}
              </div>
              <div className="text-[10.5px] text-[#6D28D9]/80 mt-0.5">بدهی ترب‌پی</div>
            </div>

            <div className="p-3 rounded-xl bg-[#F7F7F5] border border-[#E5E5DF]">
              <div className="text-[11px] text-[#5C5C57]">وجه نقد سیستمی کشو</div>
              <div className="text-base font-extrabold text-[#171717] mt-1">
                {formatCurrency(shiftSummary.expectedCash, settings.currency)}
              </div>
              <div className="text-[10.5px] text-[#8A8A82] mt-0.5">نقد فروش منهای استرداد نقد</div>
            </div>

            <div className="p-3 rounded-xl bg-[#F7F7F5] border border-[#E5E5DF]">
              <div className="text-[11px] text-[#5C5C57]">نسیه (مانده مشتری)</div>
              <div className="text-base font-extrabold text-[#171717] mt-1">
                {formatCurrency(shiftSummary.expectedCredit, settings.currency)}
              </div>
              <div className="text-[10.5px] text-[#8A8A82] mt-0.5">تسویه‌نشده در شیفت</div>
            </div>
          </div>

          {(shiftSummary.posBreakdown.length > 0 || shiftSummary.bankBreakdown.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-3 py-2 rounded-lg bg-[#FBFBF9] border border-[#EFEFEA] text-[11px] text-[#5C5C57] tabular-nums">
              {shiftSummary.posBreakdown.map((item) => (
                <span key={`pos-${item.title}`}>
                  {item.title}:{' '}
                  <strong className="text-[#0F5C52]">{formatCurrency(item.amount, settings.currency)}</strong>
                </span>
              ))}
              {shiftSummary.bankBreakdown.map((item) => (
                <span key={`bank-${item.title}`}>
                  کارت‌به‌کارت ({item.title}):{' '}
                  <strong className="text-[#1D4ED8]">{formatCurrency(item.amount, settings.currency)}</strong>
                </span>
              ))}
            </div>
          )}

          {/* Counted inputs */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="ledger-label">مبلغ نقدی شمارش‌شده در کشو ({settings.currency})</label>
              <input
                type="text"
                inputMode="numeric"
                value={countedCashInput}
                onChange={(e) => setCountedCashInput(formatNumberWithCommas(parseNumberFromInput(e.target.value)))}
                placeholder={formatNumberWithCommas(shiftSummary.expectedCash)}
                className="ledger-input font-mono tabular-nums text-left"
                dir="ltr"
              />
              <div className="mt-1 text-[11px] tabular-nums">
                {liveCashVariance === 0 ? (
                  <span className="text-[#16A34A] font-semibold">تراز کامل با سیستم</span>
                ) : liveCashVariance < 0 ? (
                  <span className="text-[#DC2626] font-semibold">
                    کسری صندوق: {formatCurrency(Math.abs(liveCashVariance), settings.currency)}
                  </span>
                ) : (
                  <span className="text-[#D97706] font-semibold">
                    اضافی صندوق: +{formatCurrency(liveCashVariance, settings.currency)}
                  </span>
                )}
              </div>
            </div>

            <div>
              <label className="ledger-label">جمع گزارش دستگاه کارتخوان ({settings.currency})</label>
              <input
                type="text"
                inputMode="numeric"
                value={countedPosInput}
                onChange={(e) => setCountedPosInput(formatNumberWithCommas(parseNumberFromInput(e.target.value)))}
                placeholder={formatNumberWithCommas(shiftSummary.expectedPos)}
                className="ledger-input font-mono tabular-nums text-left"
                dir="ltr"
              />
              <div className="mt-1 text-[11px] tabular-nums">
                {livePosVariance === 0 ? (
                  <span className="text-[#16A34A] font-semibold">مطابق ته‌برگ کارتخوان</span>
                ) : (
                  <span className="text-[#D97706] font-semibold">
                    اختلاف کارتخوان: {livePosVariance > 0 ? '+' : ''}
                    {formatCurrency(livePosVariance, settings.currency)}
                  </span>
                )}
              </div>
            </div>

            <div>
              <label className="ledger-label">جمع واریزی‌های کارت‌به‌کارت ({settings.currency})</label>
              <input
                type="text"
                inputMode="numeric"
                value={countedBankInput}
                onChange={(e) => setCountedBankInput(formatNumberWithCommas(parseNumberFromInput(e.target.value)))}
                placeholder={formatNumberWithCommas(shiftSummary.expectedBankTransfer)}
                className="ledger-input font-mono tabular-nums text-left"
                dir="ltr"
              />
              <div className="mt-1 text-[11px] tabular-nums">
                {liveBankVariance === 0 ? (
                  <span className="text-[#16A34A] font-semibold">تراز کامل با واریزی‌های ثبت‌شده</span>
                ) : (
                  <span className="text-[#D97706] font-semibold">
                    اختلاف کارت‌به‌کارت: {liveBankVariance > 0 ? '+' : ''}
                    {formatCurrency(liveBankVariance, settings.currency)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <input
              type="text"
              value={cashierNotes}
              onChange={(e) => setCashierNotes(e.target.value)}
              placeholder="توضیحات فروشنده برای مدیر (علت مغایرت، هزینه‌های خرد پرداختی از کشو و ...)"
              className="ledger-input flex-1 text-xs"
            />
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs font-bold flex items-center justify-center gap-2 transition whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>بستن صندوق و ارسال جهت تایید مدیر</span>
            </button>
          </div>
        </form>
      </div>

      {/* Section 2: Cash Register Closing History & Manager Final Approval Cartable */}
      <div className="bg-white border border-[#E5E5DF] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#EFEFEA] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#0F5C52]" />
            <h3 className="text-sm font-bold text-[#171717]">
              {isManager ? 'کارتابل بررسی و تایید نهایی بستن صندوق‌ها' : 'سوابق بستن صندوق شما'}
            </h3>
            {isManager && pendingCount > 0 && (
              <span className="text-xs font-bold text-[#D97706] tabular-nums">
                · {toPersianDigits(pendingCount)} مورد منتظر تایید
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex p-1 bg-[#EFEFEA] rounded-lg gap-1 text-xs">
              {(
                [
                  { id: 'pending_manager', label: 'منتظر تایید' },
                  { id: 'approved', label: 'تاییدشده' },
                  { id: 'rejected', label: 'ردشده' },
                  { id: 'all', label: 'همه' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-white text-[#171717] shadow-2xs'
                      : 'text-[#5C5C57] hover:text-[#171717]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={async () => {
                setIsRefreshing(true);
                await refreshCashRegisterClosings();
                setIsRefreshing(false);
              }}
              className="p-2 rounded-lg border border-[#E5E5DF] text-[#5C5C57] hover:text-[#171717] hover:bg-[#F2F2EE] transition"
              title="بروزرسانی لیست از سرور"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="divide-y divide-[#EFEFEA]">
          {visibleClosings.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#8A8A82]">
              گزارشی در این وضعیت ثبت نشده است.
            </div>
          ) : (
            visibleClosings.map((closing) => {
              const isExpanded = expandedClosingId === closing.id;
              const linkedInvoices = (closing.invoiceIds || [])
                .map((id) => invoiceMap.get(id))
                .filter((x): x is Invoice => Boolean(x));

              return (
                <div key={closing.id} className="p-4 space-y-3 hover:bg-[#FBFBF9]/60 transition">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-extrabold text-[#171717] tabular-nums">
                          صندوق #{toPersianDigits(closing.closingNumber)}
                        </span>
                        <span className="text-[#D4D4CC]">·</span>
                        <span className="font-semibold text-[#171717]">{closing.cashierName}</span>
                        <span className="text-[#D4D4CC]">·</span>
                        <span className="text-[#5C5C57] tabular-nums">
                          {toPersianDigits(closing.date)} ({closing.shiftLabel})
                        </span>
                        <span className="text-[#D4D4CC]">·</span>
                        <span
                          className={`font-bold flex items-center gap-1 ${
                            closing.status === 'approved'
                              ? 'text-[#16A34A]'
                              : closing.status === 'rejected'
                              ? 'text-[#DC2626]'
                              : 'text-[#D97706]'
                          }`}
                        >
                          {closing.status === 'approved' ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" /> تایید نهایی شد
                            </>
                          ) : closing.status === 'rejected' ? (
                            <>
                              <XCircle className="w-3.5 h-3.5" /> برگشت جهت بررسی
                            </>
                          ) : (
                            <>
                              <Clock className="w-3.5 h-3.5" /> در انتظار تایید مدیر
                            </>
                          )}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-[#5C5C57] tabular-nums">
                        <span>
                          خالص فروش:{' '}
                          <strong className="text-[#171717]">
                            {formatCurrency(closing.netSales, settings.currency)}
                          </strong>
                        </span>
                        <span>
                          نقد شمارش‌شده:{' '}
                          <strong className="text-[#171717]">
                            {formatCurrency(closing.countedCash, settings.currency)}
                          </strong>
                        </span>
                        <span>
                          کارتخوان (POS):{' '}
                          <strong className="text-[#0F5C52]">
                            {formatCurrency(closing.countedPos, settings.currency)}
                          </strong>
                        </span>
                        <span>
                          کارت‌به‌کارت:{' '}
                          <strong className="text-[#1D4ED8]">
                            {formatCurrency(closing.countedBankTransfer, settings.currency)}
                          </strong>
                        </span>
                        {(closing.expectedTorobPay || 0) !== 0 && (
                          <span>
                            ترب‌پی:{' '}
                            <strong className="text-[#6D28D9]">
                              {formatCurrency(closing.expectedTorobPay || 0, settings.currency)}
                            </strong>
                          </span>
                        )}
                        {closing.expectedCredit > 0 && (
                          <span>
                            نسیه:{' '}
                            <strong className="text-[#171717]">
                              {formatCurrency(closing.expectedCredit, settings.currency)}
                            </strong>
                          </span>
                        )}
                        <span>
                          اختلاف نقدی:{' '}
                          <strong
                            className={
                              closing.cashVariance === 0
                                ? 'text-[#16A34A]'
                                : closing.cashVariance < 0
                                ? 'text-[#DC2626]'
                                : 'text-[#D97706]'
                            }
                          >
                            {closing.cashVariance === 0
                              ? 'تراز کامل'
                              : `${closing.cashVariance > 0 ? '+' : ''}${formatCurrency(
                                  closing.cashVariance,
                                  settings.currency
                                )}`}
                          </strong>
                        </span>
                      </div>

                      {closing.cashierNotes && (
                        <div className="text-[11px] text-[#5C5C57]">
                          یادداشت فروشنده: {closing.cashierNotes}
                        </div>
                      )}
                      {closing.reviewedBy && (
                        <div className="text-[11px] text-[#5C5C57]">
                          بررسی مدیر ({closing.reviewedBy} · {closing.reviewedAt}):{' '}
                          {closing.managerNotes || 'تایید شد'}
                          {closing.adjustmentVoucherNumber
                            ? ` · سند تعدیل #${toPersianDigits(closing.adjustmentVoucherNumber)}`
                            : ''}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPrintClosing(closing)}
                        className="px-2.5 py-1.5 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] text-xs font-semibold text-[#262624] flex items-center gap-1 transition"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>چاپ Z-Report</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setExpandedClosingId(isExpanded ? null : closing.id)}
                        className="px-2.5 py-1.5 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] text-xs font-semibold text-[#262624] flex items-center gap-1 transition"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>جزئیات ({toPersianDigits(closing.invoiceIds.length)} فیش)</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expanded Review Panel + Manager Approval Controls */}
                  {isExpanded && (
                    <div className="pt-3 border-t border-[#EFEFEA] space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs tabular-nums bg-[#F7F7F5] p-3 rounded-xl border border-[#E5E5DF]">
                        <div>
                          <div className="text-[#8A8A82]">مقایسه وجه نقد</div>
                          <div className="font-semibold text-[#171717] mt-0.5">
                            سیستم: {formatCurrency(closing.expectedCash, settings.currency)}
                          </div>
                          <div className="font-semibold text-[#171717]">
                            شمارش: {formatCurrency(closing.countedCash, settings.currency)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#8A8A82]">مقایسه کارتخوان (POS)</div>
                          <div className="font-semibold text-[#0F5C52] mt-0.5">
                            سیستم: {formatCurrency(closing.expectedPos, settings.currency)}
                          </div>
                          <div className="font-semibold text-[#0F5C52]">
                            ته‌برگ: {formatCurrency(closing.countedPos, settings.currency)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#8A8A82]">مقایسه کارت‌به‌کارت</div>
                          <div className="font-semibold text-[#1D4ED8] mt-0.5">
                            سیستم: {formatCurrency(closing.expectedBankTransfer, settings.currency)}
                          </div>
                          <div className="font-semibold text-[#1D4ED8]">
                            تاییدشده: {formatCurrency(closing.countedBankTransfer, settings.currency)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#8A8A82]">فروش، مرجوعی و نسیه</div>
                          <div className="font-semibold text-[#171717] mt-0.5">
                            ناخالص: {formatCurrency(closing.grossSales, settings.currency)}
                          </div>
                          <div className="text-[#5C5C57]">
                            تخفیف: {formatCurrency(closing.totalDiscounts, '')} · مرجوعی:{' '}
                            {formatCurrency(closing.totalReturns, '')}
                          </div>
                          {(closing.expectedTorobPay || 0) !== 0 && (
                            <div className="text-[#6D28D9] font-semibold">
                              ترب‌پی: {formatCurrency(closing.expectedTorobPay || 0, settings.currency)}
                            </div>
                          )}
                          <div className="text-[#5C5C57]">
                            نسیه: {formatCurrency(closing.expectedCredit, settings.currency)}
                          </div>
                        </div>
                      </div>

                      {linkedInvoices.length > 0 && (
                        <div className="overflow-x-auto border border-[#E5E5DF] rounded-xl">
                          <table className="w-full text-xs">
                            <thead className="bg-[#F7F7F5] text-[#5C5C57] border-b border-[#E5E5DF]">
                              <tr>
                                <th className="py-2 px-3 text-right font-semibold">شماره فیش</th>
                                <th className="py-2 px-3 text-right font-semibold">نوع</th>
                                <th className="py-2 px-3 text-right font-semibold">مشتری</th>
                                <th className="py-2 px-3 text-center font-semibold">تعداد قلم</th>
                                <th className="py-2 px-3 text-left font-semibold">مبلغ کل</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#EFEFEA] tabular-nums">
                              {linkedInvoices.map((inv) => (
                                <tr key={inv.id} className="bg-white">
                                  <td className="py-2 px-3 font-bold">
                                    #{toPersianDigits(inv.invoiceNumber)}
                                  </td>
                                  <td className="py-2 px-3">
                                    {inv.exchangeSummary
                                      ? 'تعویض'
                                      : inv.type === 'sales_return'
                                      ? 'مرجوعی'
                                      : 'فروش'}
                                  </td>
                                  <td className="py-2 px-3 text-[#5C5C57]">{inv.contactName}</td>
                                  <td className="py-2 px-3 text-center">
                                    {toPersianDigits(
                                      inv.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0)
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-left font-bold">
                                    {formatCurrency(inv.grandTotal, settings.currency)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {isManager && closing.status === 'pending_manager' && (
                        <div className="p-3 rounded-xl bg-[#FDFBF5] border border-[#FDE68A] space-y-2.5">
                          <div className="text-xs font-bold text-[#92400E]">
                            تایید نهایی صندوق توسط مدیر فروشگاه
                          </div>
                          <input
                            type="text"
                            value={managerNotesById[closing.id] || ''}
                            onChange={(e) =>
                              setManagerNotesById((prev) => ({
                                ...prev,
                                [closing.id]: e.target.value,
                              }))
                            }
                            placeholder="یادداشت مدیر هنگام تایید یا علت بازگشت جهت بررسی مجدد..."
                            className="ledger-input text-xs bg-white"
                          />
                          {closing.cashVariance !== 0 && (
                            <label className="flex items-center gap-2 text-xs text-[#262624] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={postVarianceVoucherById[closing.id] !== false}
                                onChange={(e) =>
                                  setPostVarianceVoucherById((prev) => ({
                                    ...prev,
                                    [closing.id]: e.target.checked,
                                  }))
                                }
                                className="rounded accent-[#0F5C52]"
                              />
                              <span>
                                ثبت خودکار سند حسابداری تعدیل{' '}
                                {closing.cashVariance < 0 ? 'کسری' : 'اضافی'} صندوق (سرفصل ۶۰۴۰۲)
                              </span>
                            </label>
                          )}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleApprove(closing)}
                              className="px-4 py-2 rounded-lg bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs font-bold flex items-center gap-1.5 transition"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>تایید نهایی صندوق</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReject(closing)}
                              className="px-4 py-2 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#B91C1C] text-xs font-bold flex items-center gap-1.5 transition"
                            >
                              <XCircle className="w-4 h-4" />
                              <span>برگشت به فروشنده جهت بررسی مجدد</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {printClosing && (
        <ThermalReceiptPrintModal
          closingReport={printClosing}
          settings={settings}
          onClose={() => setPrintClosing(null)}
        />
      )}
    </div>
  );
};
