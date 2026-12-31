import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BankAccount, Contact, MultiSettlement } from '../../types/accounting';
import {
  formatCurrency,
  formatNumberWithCommas,
  parseNumberFromInput,
  toPersianDigits,
} from '../../utils/dateUtils';
import {
  X,
  CreditCard,
  Banknote,
  Landmark,
  Percent,
  Coins,
  Printer,
  CheckCircle2,
  AlertCircle,
  UserPlus,
  RotateCcw,
  Wallet,
} from 'lucide-react';

export interface PosCheckoutConfirmPayload {
  contactId: string;
  contactName: string;
  invoiceDiscount: number;
  discountMode: 'amount' | 'percent';
  discountPercentValue: number;
  paymentMethodLabel: 'pos' | 'cash' | 'bank' | 'torobpay' | 'mixed';
  settlement: MultiSettlement;
  paidAmount: number;
  autoPrint: boolean;
}

interface PosMixedCheckoutModalProps {
  currency: 'تومان' | 'ریال';
  cartItemCount: number;
  cartTotalQty: number;
  subTotal: number;
  totalItemsDiscount: number;
  taxRate: number;
  initialDiscountAmount: number;
  contacts: Contact[];
  selectedContactId: string;
  bankAccounts: BankAccount[];
  presetChannel?: 'pos' | 'cash' | 'bank' | 'torobpay' | 'mixed';
  onQuickAddContact: (name: string, mobile: string) => Contact;
  onConfirm: (payload: PosCheckoutConfirmPayload) => void;
  onClose: () => void;
}

export const PosMixedCheckoutModal: React.FC<PosMixedCheckoutModalProps> = ({
  currency,
  cartItemCount,
  cartTotalQty,
  subTotal,
  totalItemsDiscount,
  taxRate,
  initialDiscountAmount,
  contacts,
  selectedContactId,
  bankAccounts,
  presetChannel = 'mixed',
  onQuickAddContact,
  onConfirm,
  onClose,
}) => {
  const cashAccounts = useMemo(
    () => bankAccounts.filter((b) => b.type === 'cash' && b.isActive),
    [bankAccounts]
  );
  const explicitPosAccounts = useMemo(
    () => bankAccounts.filter((b) => b.type === 'pos' && b.isActive),
    [bankAccounts]
  );
  const explicitBankAccounts = useMemo(
    () => bankAccounts.filter((b) => b.type === 'bank' && b.isActive),
    [bankAccounts]
  );
  // Always keep POS and Card-to-Card available as two separate receiving channels
  // even when the store only registered bank accounts (or only POS accounts)
  const posAccounts = useMemo(
    () => (explicitPosAccounts.length > 0 ? explicitPosAccounts : explicitBankAccounts),
    [explicitPosAccounts, explicitBankAccounts]
  );
  const bankTransferAccounts = useMemo(
    () => (explicitBankAccounts.length > 0 ? explicitBankAccounts : explicitPosAccounts),
    [explicitBankAccounts, explicitPosAccounts]
  );

  // Discount state (amount vs percent)
  const netBeforeInvoiceDiscount = Math.max(0, subTotal - totalItemsDiscount);
  const [discountMode, setDiscountMode] = useState<'amount' | 'percent'>('amount');
  const [discountAmountInput, setDiscountAmountInput] = useState<number>(initialDiscountAmount);
  const [discountPercentInput, setDiscountPercentInput] = useState<number>(() =>
    netBeforeInvoiceDiscount > 0 && initialDiscountAmount > 0
      ? Number(((initialDiscountAmount / netBeforeInvoiceDiscount) * 100).toFixed(1))
      : 0
  );

  const computedInvoiceDiscount = useMemo(() => {
    if (discountMode === 'percent') {
      const clamped = Math.max(0, Math.min(100, discountPercentInput || 0));
      return Math.round((netBeforeInvoiceDiscount * clamped) / 100);
    }
    return Math.max(0, Math.min(netBeforeInvoiceDiscount, discountAmountInput || 0));
  }, [discountMode, discountPercentInput, discountAmountInput, netBeforeInvoiceDiscount]);

  const taxableBase = Math.max(0, netBeforeInvoiceDiscount - computedInvoiceDiscount);
  const totalTax = Math.round((taxableBase * taxRate) / 100);
  const grandTotal = taxableBase + totalTax;

  // Customer state
  const [contactId, setContactId] = useState(selectedContactId);
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustMobile, setNewCustMobile] = useState('');

  // Dynamic split amounts per defined account ID
  const [cashAmounts, setCashAmounts] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    if (
      (presetChannel === 'cash' || (presetChannel === 'mixed' && !posAccounts[0])) &&
      cashAccounts[0]
    ) {
      init[cashAccounts[0].id] = grandTotal;
    }
    return init;
  });
  const [posAmounts, setPosAmounts] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    if ((presetChannel === 'pos' || presetChannel === 'mixed') && posAccounts[0]) {
      init[posAccounts[0].id] = grandTotal;
    }
    return init;
  });
  const [bankAmounts, setBankAmounts] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    if (presetChannel === 'bank' && bankTransferAccounts[0]) {
      init[bankTransferAccounts[0].id] = grandTotal;
    }
    return init;
  });
  const [torobPayAmount, setTorobPayAmount] = useState<number>(() =>
    presetChannel === 'torobpay' ? grandTotal : 0
  );
  const [torobPayTrackingCode, setTorobPayTrackingCode] = useState<string>('');

  // Cash change calculator (optional helper when customer gives bigger banknote)
  const [cashTenderedInput, setCashTenderedInput] = useState<string>('');
  const [autoPrint, setAutoPrint] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);

  // Track if user has manually split payment; if single channel holds full total, auto-adjust when discount changes
  const [isSingleLocked, setIsSingleLocked] = useState<{
    group: 'cash' | 'pos' | 'bank' | 'torobpay';
    id: string;
  } | null>(() => {
    if (presetChannel === 'cash' && cashAccounts[0]) {
      return { group: 'cash', id: cashAccounts[0].id };
    }
    if ((presetChannel === 'pos' || presetChannel === 'mixed') && posAccounts[0]) {
      return { group: 'pos', id: posAccounts[0].id };
    }
    if (presetChannel === 'bank' && bankTransferAccounts[0]) {
      return { group: 'bank', id: bankTransferAccounts[0].id };
    }
    if (presetChannel === 'torobpay') {
      return { group: 'torobpay', id: 'torobpay' };
    }
    if (presetChannel === 'mixed' && cashAccounts[0]) {
      return { group: 'cash', id: cashAccounts[0].id };
    }
    return null;
  });

  useEffect(() => {
    if (!isSingleLocked) return;
    if (isSingleLocked.group === 'pos') {
      setPosAmounts({ [isSingleLocked.id]: grandTotal });
      setCashAmounts({});
      setBankAmounts({});
      setTorobPayAmount(0);
    } else if (isSingleLocked.group === 'cash') {
      setCashAmounts({ [isSingleLocked.id]: grandTotal });
      setPosAmounts({});
      setBankAmounts({});
      setTorobPayAmount(0);
    } else if (isSingleLocked.group === 'bank') {
      setBankAmounts({ [isSingleLocked.id]: grandTotal });
      setPosAmounts({});
      setCashAmounts({});
      setTorobPayAmount(0);
    } else {
      setTorobPayAmount(grandTotal);
      setPosAmounts({});
      setCashAmounts({});
      setBankAmounts({});
    }
  }, [grandTotal, isSingleLocked]);

  // Totals
  const totalCashPaid = useMemo(
    () =>
      Object.values(cashAmounts).reduce<number>(
        (s, v) => s + (Number(v) || 0),
        0
      ),
    [cashAmounts]
  );
  const totalPosPaid = useMemo(
    () =>
      Object.values(posAmounts).reduce<number>(
        (s, v) => s + (Number(v) || 0),
        0
      ),
    [posAmounts]
  );
  const totalBankPaid = useMemo(
    () =>
      Object.values(bankAmounts).reduce<number>(
        (s, v) => s + (Number(v) || 0),
        0
      ),
    [bankAmounts]
  );
  const totalEntered = totalCashPaid + totalPosPaid + totalBankPaid + torobPayAmount;
  const remainingDue = Math.max(0, grandTotal - totalEntered);
  const overpaidAmount = Math.max(0, totalEntered - grandTotal);

  const parsedTendered = parseNumberFromInput(cashTenderedInput);
  const cashChangeReturn =
    parsedTendered > totalCashPaid && totalCashPaid > 0
      ? parsedTendered - totalCashPaid
      : overpaidAmount;

  const setExactOnAccount = (group: 'cash' | 'pos' | 'bank' | 'torobpay', id: string) => {
    setIsSingleLocked({ group, id });
    setErrorMsg(null);
    if (group === 'cash') {
      setCashAmounts({ [id]: grandTotal });
      setPosAmounts({});
      setBankAmounts({});
      setTorobPayAmount(0);
    } else if (group === 'pos') {
      setPosAmounts({ [id]: grandTotal });
      setCashAmounts({});
      setBankAmounts({});
      setTorobPayAmount(0);
    } else if (group === 'bank') {
      setBankAmounts({ [id]: grandTotal });
      setCashAmounts({});
      setPosAmounts({});
      setTorobPayAmount(0);
    } else {
      setTorobPayAmount(grandTotal);
      setCashAmounts({});
      setPosAmounts({});
      setBankAmounts({});
    }
  };

  const fillRemainderOnAccount = (group: 'cash' | 'pos' | 'bank' | 'torobpay', id: string) => {
    setIsSingleLocked(null);
    setErrorMsg(null);
    if (group === 'cash') {
      const current = Number(cashAmounts[id]) || 0;
      const othersTotal = totalEntered - current;
      const next = Math.max(0, grandTotal - othersTotal);
      setCashAmounts((prev) => ({ ...prev, [id]: next }));
    } else if (group === 'pos') {
      const current = Number(posAmounts[id]) || 0;
      const othersTotal = totalEntered - current;
      const next = Math.max(0, grandTotal - othersTotal);
      setPosAmounts((prev) => ({ ...prev, [id]: next }));
    } else if (group === 'bank') {
      const current = Number(bankAmounts[id]) || 0;
      const othersTotal = totalEntered - current;
      const next = Math.max(0, grandTotal - othersTotal);
      setBankAmounts((prev) => ({ ...prev, [id]: next }));
    } else {
      const othersTotal = totalEntered - torobPayAmount;
      setTorobPayAmount(Math.max(0, grandTotal - othersTotal));
    }
  };

  const clearAllAmounts = () => {
    setIsSingleLocked(null);
    setCashAmounts({});
    setPosAmounts({});
    setBankAmounts({});
    setTorobPayAmount(0);
    setTorobPayTrackingCode('');
    setCashTenderedInput('');
    setErrorMsg(null);
  };

  const applyQuickSplit = (
    first: 'pos' | 'cash' | 'bank' | 'torobpay',
    second: 'pos' | 'cash' | 'bank' | 'torobpay'
  ) => {
    const firstAmt = Math.round(grandTotal / 2);
    const secondAmt = Math.max(0, grandTotal - firstAmt);
    setIsSingleLocked(null);
    setErrorMsg(null);
    const nextCash: Record<string, number> = {};
    const nextPos: Record<string, number> = {};
    const nextBank: Record<string, number> = {};
    let nextTorob = 0;

    const assign = (ch: 'pos' | 'cash' | 'bank' | 'torobpay', amt: number) => {
      if (ch === 'pos' && posAccounts[0]) nextPos[posAccounts[0].id] = (nextPos[posAccounts[0].id] || 0) + amt;
      else if (ch === 'cash' && cashAccounts[0]) nextCash[cashAccounts[0].id] = (nextCash[cashAccounts[0].id] || 0) + amt;
      else if (ch === 'bank' && bankTransferAccounts[0]) nextBank[bankTransferAccounts[0].id] = (nextBank[bankTransferAccounts[0].id] || 0) + amt;
      else if (ch === 'torobpay') nextTorob += amt;
    };

    assign(first, firstAmt);
    assign(second, secondAmt);
    setPosAmounts(nextPos);
    setCashAmounts(nextCash);
    setBankAmounts(nextBank);
    setTorobPayAmount(nextTorob);
  };

  const handleSubmit = () => {
    setErrorMsg(null);
    const activeContact =
      contacts.find((c) => c.id === contactId) ||
      contacts.find((c) => c.id === 'cnt-walkin') ||
      contacts[0];

    if (totalEntered > grandTotal) {
      // Allow slight overpayment only if cash covers the excess (change returned to customer)
      if (totalCashPaid < overpaidAmount) {
        setErrorMsg(
          `جمع مبالغ کارتخوان، کارت‌به‌کارت و ترب‌پی (${formatCurrency(
            totalPosPaid + totalBankPaid + torobPayAmount,
            currency
          )}) بیش از مبلغ قابل پرداخت است.`
        );
        return;
      }
    }

    const effectiveCashExcess = totalEntered > grandTotal ? totalEntered - grandTotal : 0;
    let remainingCashExcessToTrim = effectiveCashExcess;

    const finalCashPayments: MultiSettlement['cashPayments'] = [];
    cashAccounts.forEach((acc) => {
      const raw = Number(cashAmounts[acc.id]) || 0;
      if (raw <= 0) return;
      const trim = Math.min(raw, remainingCashExcessToTrim);
      remainingCashExcessToTrim -= trim;
      const netCash = raw - trim;
      if (netCash > 0) {
        finalCashPayments.push({
          cashId: acc.id,
          cashTitle: acc.title,
          amount: netCash,
        });
      }
    });

    const finalBankPayments: MultiSettlement['bankPayments'] = [];
    posAccounts.forEach((acc) => {
      const amt = Number(posAmounts[acc.id]) || 0;
      if (amt > 0) {
        finalBankPayments.push({
          bankId: acc.id,
          bankTitle: acc.title,
          amount: amt,
          trackingCode: 'POS',
        });
      }
    });
    bankTransferAccounts.forEach((acc) => {
      const amt = Number(bankAmounts[acc.id]) || 0;
      if (amt > 0) {
        finalBankPayments.push({
          bankId: acc.id,
          bankTitle: acc.title,
          amount: amt,
          trackingCode: 'CARD2CARD',
        });
      }
    });

    const actualPaid =
      finalCashPayments.reduce((s, c) => s + c.amount, 0) +
      finalBankPayments.reduce((s, b) => s + b.amount, 0);
    const finalTorobPay = Math.max(0, Number(torobPayAmount) || 0);
    const creditAmount = Math.max(0, grandTotal - actualPaid - finalTorobPay);

    // Guard: prevent accidental نسیه (unpaid debt) on the default walk-in cash customer
    const isWalkInCustomer =
      !activeContact ||
      activeContact.id === 'cnt-walkin' ||
      activeContact.name.includes('گذری') ||
      activeContact.name.includes('فروش نقدی');
    if (isWalkInCustomer && creditAmount > 0) {
      setErrorMsg(
        posAccounts.length === 0 && cashAccounts.length === 0 && bankTransferAccounts.length === 0
          ? 'هنوز هیچ صندوق نقدی، دستگاه کارتخوان یا حساب بانکی در بخش «بانک‌ها و صندوق‌ها» تعریف نشده است. لطفاً ابتدا حداقل یک روش دریافت تعریف کنید یا از ترب‌پی استفاده نمایید.'
          : `برای مشتری «${activeContact?.name || 'فروش نقدی'}» نباید مانده نسیه (${formatCurrency(
              creditAmount,
              currency
            )}) ثبت شود. لطفاً مبلغ را در کارتخوان، نقدی، کارت‌به‌کارت یا ترب‌پی وارد کنید (یا برای فروش نسیه، نام مشتری را انتخاب نمایید).`
      );
      return;
    }

    const activePosCount = posAccounts.filter((a) => (Number(posAmounts[a.id]) || 0) > 0).length;
    const activeBankCount = bankTransferAccounts.filter(
      (a) => (Number(bankAmounts[a.id]) || 0) > 0
    ).length;
    const activeCashCount = finalCashPayments.length;
    const hasTorob = finalTorobPay > 0;
    const channelsUsed =
      (activePosCount > 0 ? 1 : 0) +
      (activeBankCount > 0 ? 1 : 0) +
      (activeCashCount > 0 ? 1 : 0) +
      (hasTorob ? 1 : 0);

    let paymentMethodLabel: 'pos' | 'cash' | 'bank' | 'torobpay' | 'mixed' = 'mixed';
    if (channelsUsed === 1 && creditAmount === 0) {
      if (activePosCount === 1) paymentMethodLabel = 'pos';
      else if (activeCashCount === 1) paymentMethodLabel = 'cash';
      else if (activeBankCount === 1) paymentMethodLabel = 'bank';
      else if (hasTorob) paymentMethodLabel = 'torobpay';
    }

    onConfirm({
      contactId: activeContact?.id || 'cnt-walkin',
      contactName: activeContact?.name || 'مشتری گذری (فروش نقدی فروشگاه)',
      invoiceDiscount: computedInvoiceDiscount,
      discountMode,
      discountPercentValue: discountPercentInput,
      paymentMethodLabel,
      settlement: {
        cashPayments: finalCashPayments,
        bankPayments: finalBankPayments,
        chequePayments: [],
        torobPayAmount: finalTorobPay > 0 ? finalTorobPay : undefined,
        torobPayTrackingCode:
          finalTorobPay > 0 && torobPayTrackingCode.trim()
            ? torobPayTrackingCode.trim()
            : undefined,
        creditAmount,
        discountAmount: 0,
      },
      paidAmount: actualPaid,
      autoPrint,
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'F9') {
        e.preventDefault();
        handleSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const modalContent = (
    <div
      dir="rtl"
      className="fixed inset-0 z-[100] bg-neutral-950/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center pt-[max(0.75rem,env(safe-area-inset-top))] px-0 pb-0 sm:p-4 overflow-hidden"
    >
      <div
        role="dialog"
        aria-modal="true"
        className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#E5E5DF] shadow-2xl w-full max-w-2xl max-h-full sm:max-h-[92dvh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#E5E5DF] bg-[#FBFBF9] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#ECF5F3] text-[#0F5C52] flex items-center justify-center">
              <Coins className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#171717]">
                دریافت ترکیبی، تخفیف و چاپ فوری فیش
              </h3>
              <p className="text-[11px] text-[#8A8A82] tabular-nums">
                {toPersianDigits(cartItemCount)} قلم ({toPersianDigits(cartTotalQty)} عدد) · جمع پایه:{' '}
                {formatCurrency(netBeforeInvoiceDiscount, currency)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#5C5C57] hover:text-[#171717] hover:bg-[#EFEFEA] rounded-lg transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-4">
          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Top Highlight: Discount (Amount / Percent) + Final Payable */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
            {/* Discount Box */}
            <div className="md:col-span-7 bg-[#F7F7F5] border border-[#E5E5DF] rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#171717] flex items-center gap-1">
                  <Percent className="w-3.5 h-3.5 text-[#0F5C52]" />
                  <span>تخفیف پای فیش</span>
                </span>

                <div className="inline-flex p-0.5 bg-[#E8E8E2] rounded-lg text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountMode('amount');
                      setDiscountAmountInput(computedInvoiceDiscount);
                    }}
                    className={`px-2.5 py-1 rounded-md transition whitespace-nowrap ${
                      discountMode === 'amount'
                        ? 'bg-white text-[#171717] shadow-2xs'
                        : 'text-[#5C5C57] hover:text-[#171717]'
                    }`}
                  >
                    مبلغی ({currency})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountMode('percent');
                      if (netBeforeInvoiceDiscount > 0) {
                        setDiscountPercentInput(
                          Number(((computedInvoiceDiscount / netBeforeInvoiceDiscount) * 100).toFixed(1))
                        );
                      }
                    }}
                    className={`px-2.5 py-1 rounded-md transition whitespace-nowrap ${
                      discountMode === 'percent'
                        ? 'bg-white text-[#171717] shadow-2xs'
                        : 'text-[#5C5C57] hover:text-[#171717]'
                    }`}
                  >
                    درصدی (٪)
                  </button>
                </div>
              </div>

              {discountMode === 'amount' ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={discountAmountInput ? formatNumberWithCommas(discountAmountInput) : ''}
                    placeholder="۰"
                    onChange={(e) => setDiscountAmountInput(parseNumberFromInput(e.target.value))}
                    className="ledger-input bg-white font-mono font-bold text-left text-sm flex-1"
                  />
                  {discountAmountInput > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountAmountInput(0);
                        setDiscountPercentInput(0);
                      }}
                      className="text-[11px] font-semibold text-[#B91C1C] hover:underline whitespace-nowrap"
                    >
                      حذف
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      dir="ltr"
                      value={discountPercentInput || ''}
                      placeholder="۰"
                      onChange={(e) =>
                        setDiscountPercentInput(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                      }
                      className="ledger-input bg-white font-mono font-bold text-left text-sm w-24"
                    />
                    <span className="text-xs font-bold text-[#5C5C57]">٪</span>
                    <div className="flex flex-wrap gap-1 flex-1 justify-end">
                      {[5, 10, 15, 20, 30].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setDiscountPercentInput(pct)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold tabular-nums transition ${
                            discountPercentInput === pct
                              ? 'bg-[#0F5C52] text-white'
                              : 'bg-white border border-[#D4D4CC] text-[#5C5C57] hover:border-[#0F5C52]'
                          }`}
                        >
                          {toPersianDigits(pct)}٪
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {computedInvoiceDiscount > 0 && (
                <div className="text-[11px] font-semibold text-[#B91C1C] tabular-nums">
                  مبلغ کسر شده بابت تخفیف: -{formatCurrency(computedInvoiceDiscount, currency)}
                </div>
              )}
            </div>

            {/* Grand Total Display */}
            <div className="md:col-span-5 bg-[#ECF5F3] border border-[#C6E2DC] rounded-xl p-3 flex flex-col justify-center items-center text-center tabular-nums">
              <span className="text-[11px] font-semibold text-[#0F5C52]">
                مبلغ نهایی قابل پرداخت
              </span>
              <span className="text-2xl font-extrabold text-[#0F5C52] mt-1">
                {formatCurrency(grandTotal, currency)}
              </span>
              {totalTax > 0 && (
                <span className="text-[10.5px] text-[#0F5C52]/80 mt-0.5">
                  شامل {formatCurrency(totalTax, currency)} مالیات ({toPersianDigits(taxRate)}٪)
                </span>
              )}
            </div>
          </div>

          {/* Defined Payment Channels: POS Terminals + Cash + Optional Bank Transfer */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#171717]">
                روش دریافت (کارتخوان، نقدی، کارت‌به‌کارت، ترب‌پی یا ترکیبی)
              </span>
              <button
                type="button"
                onClick={clearAllAmounts}
                className="text-[11px] font-semibold text-[#5C5C57] hover:text-[#171717] flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>صفر کردن مبالغ</span>
              </button>
            </div>

            {/* 1-Click Combined Split Helpers */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-[#8A8A82] font-semibold">تقسیم سریع ترکیبی (۵۰/۵۰):</span>
              {posAccounts[0] && cashAccounts[0] && (
                <button
                  type="button"
                  onClick={() => applyQuickSplit('pos', 'cash')}
                  className="px-2 py-1 rounded-lg bg-[#F7F7F5] hover:bg-[#ECF5F3] hover:text-[#0F5C52] border border-[#E5E5DF] font-semibold text-[#171717] transition whitespace-nowrap"
                >
                  کارتخوان + نقدی
                </button>
              )}
              {posAccounts[0] && bankTransferAccounts[0] && (
                <button
                  type="button"
                  onClick={() => applyQuickSplit('pos', 'bank')}
                  className="px-2 py-1 rounded-lg bg-[#F7F7F5] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] border border-[#E5E5DF] font-semibold text-[#171717] transition whitespace-nowrap"
                >
                  کارتخوان + کارت‌به‌کارت
                </button>
              )}
              {posAccounts[0] && (
                <button
                  type="button"
                  onClick={() => applyQuickSplit('pos', 'torobpay')}
                  className="px-2 py-1 rounded-lg bg-[#F7F7F5] hover:bg-[#F5F3FF] hover:text-[#6D28D9] border border-[#E5E5DF] font-semibold text-[#171717] transition whitespace-nowrap"
                >
                  کارتخوان + ترب‌پی
                </button>
              )}
              {cashAccounts[0] && bankTransferAccounts[0] && (
                <button
                  type="button"
                  onClick={() => applyQuickSplit('cash', 'bank')}
                  className="px-2 py-1 rounded-lg bg-[#F7F7F5] hover:bg-amber-50 hover:text-[#B45309] border border-[#E5E5DF] font-semibold text-[#171717] transition whitespace-nowrap"
                >
                  نقدی + کارت‌به‌کارت
                </button>
              )}
              {bankTransferAccounts[0] && (
                <button
                  type="button"
                  onClick={() => applyQuickSplit('bank', 'torobpay')}
                  className="px-2 py-1 rounded-lg bg-[#F7F7F5] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] border border-[#E5E5DF] font-semibold text-[#171717] transition whitespace-nowrap"
                >
                  کارت‌به‌کارت + ترب‌پی
                </button>
              )}
            </div>

            {/* All Defined POS Terminals */}
            {posAccounts.length > 0 && (
              <div className="border border-[#E5E5DF] rounded-xl overflow-hidden divide-y divide-[#EFEFEA]">
                {posAccounts.map((acc) => {
                  const val = Number(posAmounts[acc.id]) || 0;
                  return (
                    <div
                      key={acc.id}
                      className={`p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2 transition ${
                        val > 0 ? 'bg-[#ECF5F3]/35' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                        <span className="w-7 h-7 rounded-lg bg-[#ECF5F3] text-[#0F5C52] flex items-center justify-center shrink-0">
                          <CreditCard className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#171717] truncate">
                            {explicitPosAccounts.length > 0 ? acc.title : `کارتخوان (${acc.title})`}
                          </div>
                          <div className="text-[10.5px] text-[#0F5C52] font-medium">
                            کارتخوان فروشگاه (POS)
                          </div>
                        </div>
                      </div>

                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        data-kb-enter="native"
                        value={val ? formatNumberWithCommas(val) : ''}
                        placeholder="۰"
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => {
                          setIsSingleLocked(null);
                          setPosAmounts((prev) => ({
                            ...prev,
                            [acc.id]: parseNumberFromInput(e.target.value),
                          }));
                        }}
                        className="ledger-input w-36 bg-white font-mono font-bold text-left text-xs tabular-nums"
                      />

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => fillRemainderOnAccount('pos', acc.id)}
                          className="px-2 py-1.5 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] text-[10.5px] font-semibold text-[#171717] whitespace-nowrap"
                        >
                          باقی‌مانده
                        </button>
                        <button
                          type="button"
                          onClick={() => setExactOnAccount('pos', acc.id)}
                          className="px-2 py-1.5 rounded-lg bg-[#ECF5F3] hover:bg-[#DCEEE9] text-[10.5px] font-bold text-[#0F5C52] whitespace-nowrap"
                        >
                          کل مبلغ
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* All Defined Cash Accounts */}
            {cashAccounts.length > 0 && (
              <div className="border border-[#E5E5DF] rounded-xl overflow-hidden divide-y divide-[#EFEFEA]">
                {cashAccounts.map((acc) => {
                  const val = Number(cashAmounts[acc.id]) || 0;
                  return (
                    <div
                      key={acc.id}
                      className={`p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2 transition ${
                        val > 0 ? 'bg-[#FEFCE8]/60' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                        <span className="w-7 h-7 rounded-lg bg-amber-50 text-[#B45309] flex items-center justify-center shrink-0">
                          <Banknote className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#171717] truncate">
                            {acc.title}
                          </div>
                          <div className="text-[10.5px] text-[#8A8A82]">دریافت نقدی صندوق</div>
                        </div>
                      </div>

                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        data-kb-enter="native"
                        value={val ? formatNumberWithCommas(val) : ''}
                        placeholder="۰"
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => {
                          setIsSingleLocked(null);
                          setCashAmounts((prev) => ({
                            ...prev,
                            [acc.id]: parseNumberFromInput(e.target.value),
                          }));
                        }}
                        className="ledger-input w-36 bg-white font-mono font-bold text-left text-xs tabular-nums"
                      />

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => fillRemainderOnAccount('cash', acc.id)}
                          className="px-2 py-1.5 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] text-[10.5px] font-semibold text-[#171717] whitespace-nowrap"
                        >
                          باقی‌مانده
                        </button>
                        <button
                          type="button"
                          onClick={() => setExactOnAccount('cash', acc.id)}
                          className="px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[10.5px] font-bold text-[#B45309] whitespace-nowrap"
                        >
                          کل مبلغ
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Cash Change Calculator when paying cash */}
            {totalCashPaid > 0 && (
              <div className="px-3 py-2 rounded-xl bg-[#F7F7F5] border border-[#E5E5DF] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <span className="text-[#5C5C57] font-medium">
                  اسکناس تحویلی مشتری (محاسبه پول خرد):
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={cashTenderedInput}
                    onChange={(e) =>
                      setCashTenderedInput(
                        formatNumberWithCommas(parseNumberFromInput(e.target.value))
                      )
                    }
                    placeholder={formatNumberWithCommas(totalCashPaid)}
                    className="ledger-input w-32 bg-white font-mono text-left text-xs py-1"
                  />
                  {cashChangeReturn > 0 && (
                    <span className="font-bold text-[#0F5C52] whitespace-nowrap">
                      پول خرد: {formatCurrency(cashChangeReturn, currency)}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Card-to-Card / Bank Transfer Accounts (Always visible) */}
            {bankTransferAccounts.length > 0 ? (
              <div className="border border-[#E5E5DF] rounded-xl overflow-hidden divide-y divide-[#EFEFEA]">
                {bankTransferAccounts.map((acc) => {
                  const val = Number(bankAmounts[acc.id]) || 0;
                  return (
                    <div
                      key={acc.id}
                      className={`p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2 transition ${
                        val > 0 ? 'bg-[#EFF6FF]/70' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                        <span className="w-7 h-7 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
                          <Landmark className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#171717] truncate">
                            {explicitBankAccounts.length > 0
                              ? `کارت‌به‌کارت (${acc.title})`
                              : `کارت‌به‌کارت / واریز به ${acc.title}`}
                          </div>
                          <div className="text-[10.5px] text-[#1D4ED8] font-medium">
                            کارت‌به‌کارت / واریز بانکی (جدا از کارتخوان)
                          </div>
                        </div>
                      </div>

                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        data-kb-enter="native"
                        value={val ? formatNumberWithCommas(val) : ''}
                        placeholder="۰"
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => {
                          setIsSingleLocked(null);
                          setBankAmounts((prev) => ({
                            ...prev,
                            [acc.id]: parseNumberFromInput(e.target.value),
                          }));
                        }}
                        className="ledger-input w-36 bg-white font-mono font-bold text-left text-xs tabular-nums"
                      />

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => fillRemainderOnAccount('bank', acc.id)}
                          className="px-2 py-1.5 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] text-[10.5px] font-semibold text-[#171717] whitespace-nowrap"
                        >
                          باقی‌مانده
                        </button>
                        <button
                          type="button"
                          onClick={() => setExactOnAccount('bank', acc.id)}
                          className="px-2 py-1.5 rounded-lg bg-[#EFF6FF] hover:bg-blue-100 border border-blue-200 text-[10.5px] font-bold text-[#1D4ED8] whitespace-nowrap"
                        >
                          کل مبلغ
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="px-3 py-2 rounded-xl bg-[#FBFBF9] border border-dashed border-[#D4D4CC] text-[11px] text-[#8A8A82]">
                برای ثبت دریافت کارت‌به‌کارت، حداقل یک حساب بانکی فعال در بخش «بانک‌ها و صندوق‌ها» تعریف کنید.
              </div>
            )}

            {/* Torob Pay BNPL Receivable Channel */}
            <div className="border border-[#DDD6FE] rounded-xl overflow-hidden">
              <div
                className={`p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2 transition ${
                  torobPayAmount > 0 ? 'bg-[#F5F3FF]' : 'bg-white'
                }`}
              >
                <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                  <span className="w-7 h-7 rounded-lg bg-[#F5F3FF] text-[#6D28D9] flex items-center justify-center shrink-0">
                    <Wallet className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#171717] truncate">
                      ترب‌پی (پرداخت اعتباری)
                    </div>
                    <div className="text-[10.5px] text-[#6D28D9]">
                      به بدهی ترب‌پی اضافه می‌شود (نه مشتری)
                    </div>
                  </div>
                </div>

                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  data-kb-enter="native"
                  value={torobPayAmount ? formatNumberWithCommas(torobPayAmount) : ''}
                  placeholder="۰"
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    setIsSingleLocked(null);
                    setTorobPayAmount(parseNumberFromInput(e.target.value));
                  }}
                  className="ledger-input w-36 bg-white font-mono font-bold text-left text-xs tabular-nums"
                />

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => fillRemainderOnAccount('torobpay', 'torobpay')}
                    className="px-2 py-1.5 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] text-[10.5px] font-semibold text-[#171717] whitespace-nowrap"
                  >
                    باقی‌مانده
                  </button>
                  <button
                    type="button"
                    onClick={() => setExactOnAccount('torobpay', 'torobpay')}
                    className="px-2 py-1.5 rounded-lg bg-[#F5F3FF] hover:bg-[#EDE9FE] border border-[#DDD6FE] text-[10.5px] font-bold text-[#6D28D9] whitespace-nowrap"
                  >
                    کل مبلغ
                  </button>
                </div>
              </div>

              {torobPayAmount > 0 && (
                <div className="px-3 py-2 bg-[#FAF5FF] border-t border-[#EDE9FE] flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-[11px] font-semibold text-[#5B21B6] whitespace-nowrap">
                    کد پیگیری / سفارش ترب‌پی (اختیاری):
                  </span>
                  <input
                    type="text"
                    dir="ltr"
                    value={torobPayTrackingCode}
                    onChange={(e) => setTorobPayTrackingCode(e.target.value)}
                    placeholder="مثلاً TP-849201"
                    className="ledger-input bg-white text-xs font-mono py-1 flex-1 min-w-[140px]"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Live Payment Balance Strip */}
          <div className="p-3 rounded-xl border border-[#E5E5DF] bg-[#FBFBF9] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
            <div className="flex items-center gap-3">
              <div>
                <span className="text-[#8A8A82] text-[10.5px] block">جمع دریافت‌شده</span>
                <span className="font-bold text-[#171717]">
                  {formatCurrency(totalEntered, currency)}
                </span>
              </div>
              <span className="text-[#D4D4CC]">|</span>
              <div>
                <span className="text-[#8A8A82] text-[10.5px] block">
                  {remainingDue > 0 ? 'مانده (نسیه در حساب مشتری)' : 'وضعیت تسویه'}
                </span>
                {remainingDue > 0 ? (
                  <span className="font-bold text-[#B91C1C]">
                    {formatCurrency(remainingDue, currency)}
                  </span>
                ) : (
                  <span className="font-bold text-[#0F5C52] flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>تراز کامل</span>
                  </span>
                )}
              </div>
            </div>

            {/* Compact Customer Selector */}
            <div className="flex items-center gap-1.5">
              <select
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
                className="ledger-input py-1.5 text-xs w-44 bg-white"
              >
                {contacts
                  .filter((c) => c.type === 'customer' || c.type === 'both')
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={() => setShowNewCustomer((v) => !v)}
                title="ثبت مشتری جدید"
                className="p-1.5 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#EFEFEA] text-[#0F5C52]"
              >
                <UserPlus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {showNewCustomer && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newCustName.trim()) return;
                const created = onQuickAddContact(newCustName.trim(), newCustMobile.trim());
                setContactId(created.id);
                setNewCustName('');
                setNewCustMobile('');
                setShowNewCustomer(false);
              }}
              className="p-2.5 bg-[#F7F7F5] border border-[#E5E5DF] rounded-xl flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                placeholder="نام مشتری..."
                className="ledger-input bg-white text-xs flex-1"
                autoFocus
              />
              <input
                type="text"
                value={newCustMobile}
                onChange={(e) => setNewCustMobile(e.target.value)}
                placeholder="موبایل (اختیاری)"
                className="ledger-input bg-white text-xs sm:w-40"
              />
              <button
                type="submit"
                className="px-3 py-1.5 bg-[#0F5C52] text-white rounded-lg text-xs font-bold whitespace-nowrap"
              >
                ثبت مشتری
              </button>
            </form>
          )}
        </div>

        {/* Permanently Pinned Mobile + Desktop Footer */}
        <div className="px-3.5 sm:px-4 py-3 border-t border-[#E5E5DF] bg-[#FBFBF9] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <label className="flex items-center gap-2 text-xs font-semibold text-[#171717] cursor-pointer">
            <input
              type="checkbox"
              checked={autoPrint}
              onChange={(e) => setAutoPrint(e.target.checked)}
              className="accent-[#0F5C52]"
            />
            <span>چاپ فوری روی فیش‌پرینتر حرارتی (Xprinter 80mm)</span>
          </label>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2.5 rounded-xl border border-[#D4D4CC] bg-white hover:bg-[#EFEFEA] text-xs font-semibold text-[#5C5C57] shrink-0"
            >
              انصراف
            </button>
            <button
              ref={confirmBtnRef}
              type="button"
              onClick={handleSubmit}
              className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition whitespace-nowrap"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>
                {autoPrint
                  ? 'ثبت نهایی و چاپ فوری فیش'
                  : 'ثبت نهایی فروش'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
