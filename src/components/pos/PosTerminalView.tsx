import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useAuth } from '../../context/AuthContext';
import { Invoice, InvoiceItem, MultiSettlement, Product } from '../../types/accounting';
import {
  formatCurrency,
  formatNumberWithCommas,
  getCurrentShamsiDate,
  parseNumberFromInput,
  toPersianDigits,
} from '../../utils/dateUtils';
import { ThermalReceiptPrintModal } from './ThermalReceiptPrintModal';
import { PosReturnExchangeModal } from './PosReturnExchangeModal';
import { PosMixedCheckoutModal, PosCheckoutConfirmPayload } from './PosMixedCheckoutModal';
import { CashRegisterClosingView } from './CashRegisterClosingView';
import { BarcodeCameraScannerModal } from './BarcodeCameraScannerModal';
import { ShamsiDateInput } from '../common/ShamsiDateInput';
import {
  TOROB_PAY_CONTACT_ID,
  TOROB_PAY_CONTACT_NAME,
  computeTorobPaySummary,
} from '../../utils/torobPayUtils';
import {
  extractScanCandidates,
  findProductByScanCode,
  matchesProductQuery,
  normalizeLookupText,
  sanitizeBarcodeValue,
} from '../../utils/productSearch';
import { isTouchDevice } from '../../utils/cameraUtils';
import {
  Barcode,
  ScanLine,
  Search,
  Plus,
  Minus,
  Trash2,
  CreditCard,
  Banknote,
  Landmark,
  Split,
  Printer,
  RotateCcw,
  Calculator,
  ShoppingBag,
  User,
  CheckCircle2,
  AlertCircle,
  Camera,
  Receipt,
  Percent,
  X,
  Wallet,
} from 'lucide-react';

interface PosCartItem {
  productId: string;
  productCode: string;
  barcode?: string;
  title: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  availableStock: number;
}

type PosSubTab = 'register' | 'today_receipts' | 'torobpay' | 'daily_closing';
type QuickPaymentMode = 'pos' | 'cash' | 'bank' | 'torobpay' | 'mixed';

function playScanBeep(ok: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? 'sine' : 'sawtooth';
    osc.frequency.value = ok ? 1050 : 280;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.08 : 0.18));
  } catch {
    // ignore audio errors
  }
}

export const PosTerminalView: React.FC = () => {
  const {
    products,
    productCategories,
    contacts,
    bankAccounts,
    invoices,
    financialTransactions,
    vouchers,
    cashRegisterClosings,
    settings,
    addInvoice,
    addContact,
    addFinancialTransaction,
  } = useAccounting();
  const { currentUser, hasPermission } = useAuth();

  const [activeSubTab, setActiveSubTab] = useState<PosSubTab>('register');
  const [scanInput, setScanInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [invoiceDiscount, setInvoiceDiscount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<QuickPaymentMode>('pos');

  // Cash change calculator & mixed settlement inputs
  const [cashTenderedInput, setCashTenderedInput] = useState('');
  const [mixedPosAmount, setMixedPosAmount] = useState<number>(0);
  const [mixedCashAmount, setMixedCashAmount] = useState<number>(0);
  const [mixedBankAmount, setMixedBankAmount] = useState<number>(0);

  // Customer selection (defaults to walk-in customer)
  const walkInContact = useMemo(
    () =>
      contacts.find((c) => c.id === 'cnt-walkin') ||
      contacts.find((c) => c.name.includes('گذری')) ||
      contacts.find((c) => c.type === 'customer') ||
      contacts[0],
    [contacts]
  );
  const [selectedContactId, setSelectedContactId] = useState<string>(walkInContact?.id || '');
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustMobile, setQuickCustMobile] = useState('');

  // Selected accounts for POS / Cash / Bank
  const posAccounts = useMemo(() => bankAccounts.filter((b) => b.type === 'pos' && b.isActive), [bankAccounts]);
  const cashAccounts = useMemo(() => bankAccounts.filter((b) => b.type === 'cash' && b.isActive), [bankAccounts]);
  const bankTransferAccounts = useMemo(() => bankAccounts.filter((b) => b.type === 'bank' && b.isActive), [bankAccounts]);

  const [selectedPosId, setSelectedPosId] = useState<string>(() => posAccounts[0]?.id || bankTransferAccounts[0]?.id || '');
  const [selectedCashId, setSelectedCashId] = useState<string>(() => cashAccounts[0]?.id || '');
  const [selectedBankId, setSelectedBankId] = useState<string>(() => bankTransferAccounts[0]?.id || '');

  // Torob Pay settlement form state
  const [torobSettleAmount, setTorobSettleAmount] = useState<string>('');
  const [torobSettleBankId, setTorobSettleBankId] = useState<string>(() => bankTransferAccounts[0]?.id || '');
  const [torobSettleDate, setTorobSettleDate] = useState<string>(() => getCurrentShamsiDate());
  const [torobSettleTracking, setTorobSettleTracking] = useState<string>('');
  const [torobSettleNote, setTorobSettleNote] = useState<string>('');
  const [torobFeedback, setTorobFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Modals & notifications
  const [checkoutPopupChannel, setCheckoutPopupChannel] = useState<
    'pos' | 'cash' | 'bank' | 'torobpay' | 'mixed' | null
  >(null);
  const [printReceiptInvoice, setPrintReceiptInvoice] = useState<Invoice | null>(null);
  const [autoPrintCurrentReceipt, setAutoPrintCurrentReceipt] = useState<boolean>(false);
  const [lastIssuedInvoice, setLastIssuedInvoice] = useState<Invoice | null>(null);
  const [returnExchangeOrigin, setReturnExchangeOrigin] = useState<Invoice | null | undefined>(undefined);
  const [isCameraScannerOpen, setIsCameraScannerOpen] = useState(false);
  const [scanNotice, setScanNotice] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [todayCashierFilter, setTodayCashierFilter] = useState<string>('all');

  const scanInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!selectedContactId && walkInContact?.id) {
      setSelectedContactId(walkInContact.id);
    }
  }, [walkInContact, selectedContactId]);

  useEffect(() => {
    if (!selectedPosId && posAccounts[0]?.id) setSelectedPosId(posAccounts[0].id);
    if (!selectedCashId && cashAccounts[0]?.id) setSelectedCashId(cashAccounts[0].id);
    if (!selectedBankId && bankTransferAccounts[0]?.id) setSelectedBankId(bankTransferAccounts[0].id);
    if (!torobSettleBankId && bankTransferAccounts[0]?.id) setTorobSettleBankId(bankTransferAccounts[0].id);
  }, [posAccounts, cashAccounts, bankTransferAccounts, selectedPosId, selectedCashId, selectedBankId, torobSettleBankId]);

  const showScanToast = useCallback((type: 'ok' | 'warn' | 'err', text: string) => {
    setScanNotice({ type, text });
    window.setTimeout(() => {
      setScanNotice((cur) => (cur?.text === text ? null : cur));
    }, 3200);
  }, []);

  const addProductToCart = useCallback(
    (product: Product) => {
      setCart((prev) => {
        const existing = prev.find((it) => it.productId === product.id);
        if (existing) {
          const nextQty = existing.quantity + 1;
          if (nextQty > product.stockQuantity) {
            showScanToast(
              'warn',
              `هشدار موجودی: موجودی ثبت‌شده «${product.title}» فقط ${toPersianDigits(product.stockQuantity)} ${product.unit} است.`
            );
          }
          return prev.map((it) =>
            it.productId === product.id ? { ...it, quantity: nextQty } : it
          );
        }
        if (product.stockQuantity <= 0) {
          showScanToast('warn', `موجودی سیستمی «${product.title}» صفر است (به سبد اضافه شد).`);
        }
        return [
          {
            productId: product.id,
            productCode: product.code,
            barcode: product.barcode,
            title: product.title,
            unit: product.unit || 'عدد',
            quantity: 1,
            unitPrice: Number(product.salePrice) || 0,
            discountAmount: 0,
            availableStock: Number(product.stockQuantity) || 0,
          },
          ...prev,
        ];
      });
      playScanBeep(true);
    },
    [showScanToast]
  );

  const handleBarcodeSubmit = (rawCode?: string) => {
    const query = sanitizeBarcodeValue(rawCode ?? scanInput);
    if (!query) return;

    // Check if cashier scanned a receipt barcode to open Return/Exchange immediately
    const receiptMatch = query.match(/^INV(\d+)$/i);
    if (receiptMatch) {
      const originInv = invoices.find(
        (inv) => inv.type === 'sales' && inv.invoiceNumber === Number(receiptMatch[1])
      );
      if (originInv) {
        setReturnExchangeOrigin(originInv);
        setScanInput('');
        playScanBeep(true);
        return;
      }
    }

    // Unified lookup: exact barcode, QR code payload, code under barcode, suffix, or unique name match
    const matchedProduct = findProductByScanCode(products, query);
    if (matchedProduct) {
      addProductToCart(matchedProduct);
      setScanInput('');
      scanInputRef.current?.focus();
      return;
    }

    // Check if this QR/barcode is sitting uncommitted in Quick Label Intake draft queue
    try {
      const rawDraft = localStorage.getItem('meh_quick_label_intake_draft_v1');
      if (rawDraft) {
        const parsed = JSON.parse(rawDraft);
        const queue: Array<{ barcode?: string; code?: string; title?: string }> = Array.isArray(parsed?.queue)
          ? parsed.queue
          : [];
        const cands = extractScanCandidates(query);
        const inDraft = queue.find((it) => {
          const b = normalizeLookupText(it.barcode || '');
          const c = normalizeLookupText(it.code || '');
          return cands.some((cand) => (b && b === cand) || (c && c === cand));
        });
        if (inDraft) {
          playScanBeep(false);
          showScanToast(
            'warn',
            `کالای «${inDraft.title || query}» هنوز در صف پیش‌نویس «اسکن سریع لیبل‌های قدیمی» است و ثبت نهایی نشده! به آن بخش بروید و دکمه «ثبت در انبار و صندوق» را بزنید.`
          );
          return;
        }
      }
    } catch {
      // ignore localStorage read error
    }

    playScanBeep(false);
    showScanToast('err', `کالایی با بارکد، QR یا کد «${query}» پیدا نشد.`);
  };

  // Filtered quick-browse catalog (when typing/scanning, search across ALL categories so nothing is hidden)
  const filteredCatalog = useMemo(() => {
    const hasQuery = scanInput.trim().length > 0;
    return products
      .filter((p) => {
        if (!hasQuery && selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
        return matchesProductQuery(p, scanInput);
      })
      .slice(0, 24);
  }, [products, selectedCategory, scanInput]);

  // Cart totals
  const subTotal = useMemo(
    () => cart.reduce((sum, it) => sum + it.quantity * it.unitPrice, 0),
    [cart]
  );
  const totalItemsDiscount = useMemo(
    () => cart.reduce((sum, it) => sum + (Number(it.discountAmount) || 0), 0),
    [cart]
  );
  const taxableBase = Math.max(0, subTotal - totalItemsDiscount - invoiceDiscount);
  const taxRate = settings.enableTax ? Number(settings.taxRate || settings.defaultTaxRate || 0) : 0;
  const totalTax = Math.round((taxableBase * taxRate) / 100);
  const grandTotal = taxableBase + totalTax;
  const totalQty = useMemo(() => cart.reduce((sum, it) => sum + it.quantity, 0), [cart]);

  const parsedCashTendered = parseNumberFromInput(cashTenderedInput);
  const changeToReturn = parsedCashTendered > grandTotal ? parsedCashTendered - grandTotal : 0;

  const mixedPaidTotal = mixedPosAmount + mixedCashAmount + mixedBankAmount;
  const mixedCreditRemainder = Math.max(0, grandTotal - mixedPaidTotal);

  const openCheckoutPopup = useCallback(
    (channel: 'pos' | 'cash' | 'bank' | 'torobpay' | 'mixed' = 'mixed') => {
      if (cart.length === 0) {
        showScanToast('err', 'سبد فروش خالی است. ابتدا بارکد یا نام لباس را وارد کنید.');
        scanInputRef.current?.focus();
        return;
      }
      setCheckoutPopupChannel(channel);
    },
    [cart.length, showScanToast]
  );

  const handleConfirmMixedCheckout = useCallback(
    (payload: PosCheckoutConfirmPayload) => {
      if (cart.length === 0) return;

      const netAfterInvoiceDiscount = Math.max(
        0,
        subTotal - totalItemsDiscount - payload.invoiceDiscount
      );
      const finalTax = Math.round((netAfterInvoiceDiscount * taxRate) / 100);
      const finalGrandTotal = netAfterInvoiceDiscount + finalTax;

      const invoiceItems: InvoiceItem[] = cart.map((item) => {
        const lineGross = item.quantity * item.unitPrice;
        const lineNetBeforeTax = Math.max(0, lineGross - item.discountAmount);
        const lineTax = Math.round((lineNetBeforeTax * taxRate) / 100);
        return {
          id: `pos-item-${item.productId}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          productId: item.productId,
          productCode: item.productCode,
          productTitle: item.title,
          unit: item.unit,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discountPercent: lineGross > 0 ? Math.round((item.discountAmount / lineGross) * 100) : 0,
          discountAmount: item.discountAmount,
          taxPercent: taxRate,
          taxAmount: lineTax,
          totalPrice: lineNetBeforeTax + lineTax,
        };
      });

      const created = addInvoice({
        type: 'sales',
        date: getCurrentShamsiDate(),
        contactId: payload.contactId,
        contactName: payload.contactName,
        items: invoiceItems,
        subTotal,
        totalItemsDiscount,
        totalInvoiceDiscount: payload.invoiceDiscount,
        totalTax: finalTax,
        grandTotal: finalGrandTotal,
        paidAmount: payload.paidAmount,
        paymentMethod: payload.paymentMethodLabel,
        status:
          payload.settlement.creditAmount > 0 || (payload.settlement.torobPayAmount || 0) > 0
            ? payload.paidAmount > 0
              ? 'partial'
              : 'unpaid'
            : 'paid',
        settlement: payload.settlement,
        channel: 'pos',
        cashierUserId: currentUser?.id,
        cashierName: currentUser?.fullName || currentUser?.username || 'فروشنده',
        notes: `فروش صندوق بارکدی (فروشنده: ${currentUser?.fullName || 'فروشنده'})${
          payload.discountMode === 'percent' && payload.discountPercentValue > 0
            ? ` · تخفیف ${toPersianDigits(payload.discountPercentValue)}٪`
            : ''
        }`,
      });

      setCheckoutPopupChannel(null);
      setLastIssuedInvoice(created);
      setCart([]);
      setInvoiceDiscount(0);
      setCashTenderedInput('');
      setMixedPosAmount(0);
      setMixedCashAmount(0);
      setMixedBankAmount(0);
      if (walkInContact?.id) setSelectedContactId(walkInContact.id);

      playScanBeep(true);
      setAutoPrintCurrentReceipt(payload.autoPrint);
      if (payload.autoPrint || settings.storePrint?.autoPrintReceiptOnPosSale !== false) {
        setPrintReceiptInvoice(created);
      } else {
        showScanToast('ok', `فیش فروش #${toPersianDigits(created.invoiceNumber)} با موفقیت ثبت شد.`);
      }
      window.setTimeout(() => scanInputRef.current?.focus(), 100);
    },
    [
      cart,
      subTotal,
      totalItemsDiscount,
      taxRate,
      addInvoice,
      currentUser,
      walkInContact,
      settings.storePrint?.autoPrintReceiptOnPosSale,
      showScanToast,
    ]
  );

  // Keep references used cleanly without stale warnings
  void (
    [
      paymentMode,
      selectedPosId,
      selectedCashId,
      selectedBankId,
      mixedPosAmount,
      mixedCashAmount,
      mixedBankAmount,
      cashTenderedInput,
      parsedCashTendered,
      changeToReturn,
      mixedPaidTotal,
      mixedCreditRemainder,
    ]
  );

  // POS keyboard shortcut: F9 opens mixed payment & discount checkout popup
  useEffect(() => {
    if (activeSubTab !== 'register') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        returnExchangeOrigin !== undefined ||
        printReceiptInvoice ||
        isCameraScannerOpen ||
        checkoutPopupChannel !== null
      ) {
        return;
      }
      if (e.key === 'F9') {
        e.preventDefault();
        openCheckoutPopup('mixed');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSubTab,
    returnExchangeOrigin,
    printReceiptInvoice,
    isCameraScannerOpen,
    checkoutPopupChannel,
    openCheckoutPopup,
  ]);

  const handleQuickAddCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCustName.trim()) return;
    const created = addContact({
      name: quickCustName.trim(),
      type: 'customer',
      phone: '',
      mobile: quickCustMobile.trim(),
      creditLimit: 0,
      initialBalance: 0,
      initialBalanceType: 'none',
    });
    setSelectedContactId(created.id);
    setQuickCustName('');
    setQuickCustMobile('');
    setShowQuickCustomer(false);
  };

  // Today's POS receipts
  const todayStr = getCurrentShamsiDate();
  const todayInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (inv.type !== 'sales' && inv.type !== 'sales_return') return false;
      if (inv.date !== todayStr) return false;
      if (todayCashierFilter !== 'all' && (inv.cashierName || 'نامشخص') !== todayCashierFilter) {
        return false;
      }
      return true;
    });
  }, [invoices, todayStr, todayCashierFilter]);

  const todayCashierNames = useMemo(() => {
    const names = new Set<string>();
    invoices.forEach((inv) => {
      if ((inv.type === 'sales' || inv.type === 'sales_return') && inv.date === todayStr) {
        names.add(inv.cashierName || 'نامشخص');
      }
    });
    return Array.from(names);
  }, [invoices, todayStr]);

  const pendingClosingsCount = useMemo(
    () => cashRegisterClosings.filter((c) => c.status === 'pending_manager').length,
    [cashRegisterClosings]
  );

  const torobPaySummary = useMemo(
    () =>
      computeTorobPaySummary({
        invoices,
        financialTransactions,
        vouchers,
      }),
    [invoices, financialTransactions, vouchers]
  );

  const handleSettleTorobPay = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseNumberFromInput(torobSettleAmount);
    if (amount <= 0) {
      setTorobFeedback({ type: 'err', text: 'مبلغ واریزی از ترب‌پی را وارد کنید.' });
      return;
    }
    const targetBank = bankTransferAccounts.find((b) => b.id === torobSettleBankId);
    if (!targetBank) {
      setTorobFeedback({
        type: 'err',
        text: 'لطفاً حساب بانکی مقصد را انتخاب کنید (در صورت نبود حساب، ابتدا در بانک‌ها و صندوق‌ها تعریف نمایید).',
      });
      return;
    }

    addFinancialTransaction({
      type: 'receipt',
      date: torobSettleDate || getCurrentShamsiDate(),
      amount,
      title: 'تسویه حساب ترب‌پی',
      description:
        torobSettleNote.trim() ||
        `دریافت واریزی تسویه فروش‌های اعتباری از ترب‌پی${
          torobSettleTracking.trim() ? ` (کد پیگیری: ${torobSettleTracking.trim()})` : ''
        }`,
      contactId: TOROB_PAY_CONTACT_ID,
      contactName: TOROB_PAY_CONTACT_NAME,
      destinationAccountId: targetBank.id,
      destinationAccountTitle: targetBank.title,
      paymentMethod: 'bank',
      trackingNumber: torobSettleTracking.trim() || undefined,
    });

    setTorobSettleAmount('');
    setTorobSettleTracking('');
    setTorobSettleNote('');
    setTorobFeedback({
      type: 'ok',
      text: `دریافت ${formatCurrency(amount, settings.currency)} از ترب‌پی به حساب «${targetBank.title}» ثبت شد و از بدهی ترب‌پی کسر گردید.`,
    });
    window.setTimeout(() => setTorobFeedback(null), 5000);
  };

  const canEditPrice = currentUser?.role === 'admin' || hasPermission('canEdit');

  return (
    <div className="space-y-3">
      {/* Top Bar: Title, Active Cashier Context, Segmented Navigation & Quick Return/Exchange */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h1 className="text-sm sm:text-lg font-bold text-[#171717] tracking-tight">
            صندوق فروش پوشاک (POS)
          </h1>
          <div className="flex items-center gap-1.5 text-[11px] text-[#5C5C57]">
            <span>فروشنده: {currentUser?.fullName || 'فروشنده'}</span>
            <span className="text-[#D4D4CC]" aria-hidden="true">·</span>
            <span className="tabular-nums">{toPersianDigits(todayStr)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-[#EFEFEA] rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setActiveSubTab('register')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                activeSubTab === 'register'
                  ? 'bg-white text-[#171717] shadow-2xs ring-1 ring-black/5'
                  : 'text-[#5C5C57] hover:text-[#171717]'
              }`}
            >
              <Barcode className={`w-3.5 h-3.5 ${activeSubTab === 'register' ? 'text-[#0F5C52]' : 'text-[#8A8A82]'}`} />
              <span>صندوق فروش بارکدی</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('today_receipts')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                activeSubTab === 'today_receipts'
                  ? 'bg-white text-[#171717] shadow-2xs ring-1 ring-black/5'
                  : 'text-[#5C5C57] hover:text-[#171717]'
              }`}
            >
              <Receipt className={`w-3.5 h-3.5 ${activeSubTab === 'today_receipts' ? 'text-[#0F5C52]' : 'text-[#8A8A82]'}`} />
              <span>فیش‌های امروز</span>
              <span className="text-[10.5px] text-[#8A8A82] tabular-nums">
                ({toPersianDigits(todayInvoices.length)})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('torobpay')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                activeSubTab === 'torobpay'
                  ? 'bg-white text-[#171717] shadow-2xs ring-1 ring-black/5'
                  : 'text-[#5C5C57] hover:text-[#171717]'
              }`}
            >
              <Wallet className={`w-3.5 h-3.5 ${activeSubTab === 'torobpay' ? 'text-[#6D28D9]' : 'text-[#8A8A82]'}`} />
              <span>ترب‌پی</span>
              {torobPaySummary.balance > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#F5F3FF] text-[#6D28D9] text-[10px] font-bold tabular-nums">
                  {formatCurrency(torobPaySummary.balance, '')}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('daily_closing')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                activeSubTab === 'daily_closing'
                  ? 'bg-white text-[#171717] shadow-2xs ring-1 ring-black/5'
                  : 'text-[#5C5C57] hover:text-[#171717]'
              }`}
            >
              <Calculator className={`w-3.5 h-3.5 ${activeSubTab === 'daily_closing' ? 'text-[#0F5C52]' : 'text-[#8A8A82]'}`} />
              <span>بستن صندوق روزانه</span>
              {pendingClosingsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-[#B45309] text-[10px] font-bold tabular-nums">
                  {toPersianDigits(pendingClosingsCount)}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setReturnExchangeOrigin(null)}
            className="h-8.5 px-3 rounded-xl border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] text-xs font-semibold text-[#171717] flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#0F5C52]" />
            <span>تعویض / مرجوعی سریع</span>
          </button>

          {lastIssuedInvoice && (
            <button
              type="button"
              onClick={() => setPrintReceiptInvoice(lastIssuedInvoice)}
              className="h-8.5 px-3 rounded-xl border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] text-xs font-semibold text-[#5C5C57] flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>فیش #{toPersianDigits(lastIssuedInvoice.invoiceNumber)}</span>
            </button>
          )}
        </div>
      </div>

      {/* SUB-TAB 1: ACTIVE BARCODE POS REGISTER */}
      {activeSubTab === 'register' && (
        <div className={`grid grid-cols-1 lg:grid-cols-12 gap-3 items-start ${cart.length > 0 ? 'pb-32 lg:pb-0' : ''}`}>
          {/* Left / Main Area (8 cols ~ 65%): Barcode Scan + Active Cart + Quick Catalog */}
          <div className="lg:col-span-8 space-y-3">
            {/* Barcode Scanner Input Bar */}
            <div className="bg-white border border-[#E5E5DF] rounded-xl p-3 space-y-2.5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleBarcodeSubmit();
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <ScanLine className="w-4 h-4 text-[#0F5C52] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={scanInputRef}
                    type="text"
                    autoFocus={!isTouchDevice()}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    data-kb-enter="native"
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    placeholder="بارکد یا QR لباس را اسکن کنید، یا نام / کد زیر بارکد را بنویسید..."
                    className="w-full bg-[#F7F7F5] focus:bg-white border border-[#D4D4CC] focus:border-[#0F5C52] rounded-xl pr-9 pl-3 py-2.5 text-sm text-[#171717] placeholder:text-[#8A8A82] outline-none transition"
                  />
                </div>

                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs font-bold whitespace-nowrap transition"
                >
                  ثبت اسکن
                </button>

                <button
                  type="button"
                  onClick={() => setIsCameraScannerOpen(true)}
                  title="اسکن بارکد با دوربین گوشی یا وب‌کم"
                  className="h-10 px-3 rounded-xl border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] text-[#262624] flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap transition"
                >
                  <Camera className="w-4 h-4 text-[#0F5C52]" />
                  <span className="hidden sm:inline">دوربین</span>
                </button>
              </form>

              {scanNotice && (
                <div
                  className={`px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-2 ${
                    scanNotice.type === 'ok'
                      ? 'bg-[#ECF5F3] text-[#0F5C52]'
                      : scanNotice.type === 'warn'
                      ? 'bg-[#FEF3C7] text-[#92400E]'
                      : 'bg-[#FEF2F2] text-[#B91C1C]'
                  }`}
                >
                  {scanNotice.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{scanNotice.text}</span>
                </div>
              )}
            </div>

            {/* Active Cart Table */}
            <div className="bg-white border border-[#E5E5DF] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#EFEFEA] flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-[#171717]">
                  <ShoppingBag className="w-4 h-4 text-[#0F5C52]" />
                  <span>سبد فروش فعلی</span>
                  <span className="text-[#8A8A82] font-normal tabular-nums">
                    · {toPersianDigits(cart.length)} ردیف ({toPersianDigits(totalQty)} عدد)
                  </span>
                </div>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCart([]);
                      setInvoiceDiscount(0);
                    }}
                    className="text-[11px] font-semibold text-[#B91C1C] hover:underline"
                  >
                    پاک کردن سبد
                  </button>
                )}
              </div>

              {cart.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-1.5">
                  <Barcode className="w-8 h-8 text-[#D4D4CC] mx-auto" />
                  <div className="text-sm font-semibold text-[#5C5C57]">
                    آماده اسکن بارکد لباس‌ها
                  </div>
                  <p className="text-xs text-[#8A8A82]">
                    بارکد روی اتیکت لباس را با دستگاه بارکدخوان اسکن کنید یا از فهرست سریع پایین انتخاب نمایید.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F7F5] text-[#5C5C57] border-b border-[#E5E5DF]">
                      <tr>
                        <th className="py-2 px-3 text-right font-semibold">نام لباس / بارکد</th>
                        <th className="py-2 px-2 text-center font-semibold w-28">تعداد</th>
                        <th className="py-2 px-2 text-left font-semibold w-28">قیمت واحد</th>
                        <th className="py-2 px-2 text-left font-semibold w-24">تخفیف سطر</th>
                        <th className="py-2 px-3 text-left font-semibold w-28">جمع</th>
                        <th className="py-2 px-2 w-9" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEFEA] tabular-nums">
                      {cart.map((item) => {
                        const lineTotal = Math.max(0, item.quantity * item.unitPrice - item.discountAmount);
                        return (
                          <tr key={item.productId} className="hover:bg-[#FBFBF9]">
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-[#171717]">{item.title}</div>
                              <div className="text-[10.5px] text-[#8A8A82] font-mono">
                                {item.barcode || item.productCode} · موجودی: {toPersianDigits(item.availableStock)} {item.unit}
                              </div>
                            </td>
                            <td className="py-2.5 px-2">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCart((prev) =>
                                      prev
                                        .map((c) =>
                                          c.productId === item.productId
                                            ? { ...c, quantity: c.quantity - 1 }
                                            : c
                                        )
                                        .filter((c) => c.quantity > 0)
                                    )
                                  }
                                  className="w-7 h-7 rounded-lg border border-[#D4D4CC] flex items-center justify-center hover:bg-[#F2F2EE]"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="w-7 text-center font-bold text-sm">
                                  {toPersianDigits(item.quantity)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCart((prev) =>
                                      prev.map((c) =>
                                        c.productId === item.productId
                                          ? { ...c, quantity: c.quantity + 1 }
                                          : c
                                      )
                                    )
                                  }
                                  className="w-7 h-7 rounded-lg border border-[#D4D4CC] flex items-center justify-center hover:bg-[#F2F2EE]"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-left">
                              {canEditPrice ? (
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  dir="ltr"
                                  value={formatNumberWithCommas(item.unitPrice)}
                                  onChange={(e) => {
                                    const val = parseNumberFromInput(e.target.value);
                                    setCart((prev) =>
                                      prev.map((c) =>
                                        c.productId === item.productId ? { ...c, unitPrice: val } : c
                                      )
                                    );
                                  }}
                                  className="w-24 text-left font-mono text-xs px-2 py-1 rounded border border-[#E5E5DF] focus:border-[#0F5C52] outline-none bg-white"
                                />
                              ) : (
                                <span className="font-semibold">{formatCurrency(item.unitPrice, '')}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-left">
                              <input
                                type="text"
                                inputMode="numeric"
                                dir="ltr"
                                value={item.discountAmount ? formatNumberWithCommas(item.discountAmount) : ''}
                                placeholder="۰"
                                onChange={(e) => {
                                  const val = parseNumberFromInput(e.target.value);
                                  setCart((prev) =>
                                    prev.map((c) =>
                                      c.productId === item.productId ? { ...c, discountAmount: val } : c
                                    )
                                  );
                                }}
                                className="w-20 text-left font-mono text-xs px-2 py-1 rounded border border-[#E5E5DF] focus:border-[#0F5C52] outline-none bg-white"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-left font-bold text-[#171717] whitespace-nowrap">
                              {formatCurrency(lineTotal, '')}
                            </td>
                            <td className="py-2.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setCart((prev) => prev.filter((c) => c.productId !== item.productId))
                                }
                                className="p-1.5 text-[#8A8A82] hover:text-[#B91C1C] rounded-lg"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Quick Clothing Catalog Grid (Click to add if barcode is missing) */}
            <div className="bg-white border border-[#E5E5DF] rounded-xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#171717]">انتخاب سریع پوشاک فروشگاه</div>
                <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                      selectedCategory === 'all'
                        ? 'bg-[#0F5C52] text-white'
                        : 'bg-[#F4F4F0] text-[#5C5C57] hover:text-[#171717]'
                    }`}
                  >
                    همه ({toPersianDigits(products.length)})
                  </button>
                  {productCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                        selectedCategory === cat.id
                          ? 'bg-[#0F5C52] text-white'
                          : 'bg-[#F4F4F0] text-[#5C5C57] hover:text-[#171717]'
                      }`}
                    >
                      {cat.title}
                    </button>
                  ))}
                </div>
              </div>

              {filteredCatalog.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#8A8A82]">
                  لباسی با این فیلتر یافت نشد.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">
                  {filteredCatalog.map((prod) => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => addProductToCart(prod)}
                      className="p-2.5 rounded-xl border border-[#E5E5DF] hover:border-[#0F5C52] hover:bg-[#ECF5F3]/35 bg-[#FBFBF9] text-right transition flex flex-col justify-between gap-1.5"
                    >
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-[#171717] line-clamp-2 leading-snug">
                          {prod.title}
                        </div>
                        <div className="text-[10px] font-mono text-[#8A8A82] truncate" dir="ltr">
                          {prod.code}{prod.barcode && prod.barcode !== prod.code ? ` · ${prod.barcode}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#EFEFEA] tabular-nums">
                        <span className="text-xs font-extrabold text-[#0F5C52]">
                          {formatCurrency(prod.salePrice, '')}
                        </span>
                        <span
                          className={`text-[10px] font-medium ${
                            prod.stockQuantity <= prod.reorderPoint ? 'text-[#B91C1C]' : 'text-[#8A8A82]'
                          }`}
                        >
                          موجودی: {toPersianDigits(prod.stockQuantity)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right / Checkout Panel (4 cols ~ 35%) */}
          <div className="lg:col-span-4 bg-white border border-[#E5E5DF] rounded-xl p-4 space-y-3.5 sticky top-14">
            {/* Customer selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="ledger-label mb-0 flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-[#8A8A82]" />
                  <span>مشتری فیش</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowQuickCustomer((v) => !v)}
                  className="text-[11px] font-semibold text-[#0F5C52] hover:underline"
                >
                  {showQuickCustomer ? 'بستن' : '+ مشتری جدید'}
                </button>
              </div>
              <select
                value={selectedContactId}
                onChange={(e) => setSelectedContactId(e.target.value)}
                className="ledger-input text-xs"
              >
                {contacts
                  .filter((c) => c.type === 'customer' || c.type === 'both')
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.mobile ? ` (${c.mobile})` : ''}
                    </option>
                  ))}
              </select>

              {showQuickCustomer && (
                <form
                  onSubmit={handleQuickAddCustomer}
                  className="p-2.5 rounded-xl bg-[#F7F7F5] border border-[#E5E5DF] space-y-2"
                >
                  <input
                    type="text"
                    value={quickCustName}
                    onChange={(e) => setQuickCustName(e.target.value)}
                    placeholder="نام مشتری..."
                    className="ledger-input text-xs bg-white"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={quickCustMobile}
                      onChange={(e) => setQuickCustMobile(e.target.value)}
                      placeholder="شماره موبایل (اختیاری)"
                      className="ledger-input text-xs bg-white flex-1"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-[#0F5C52] text-white text-xs font-semibold"
                    >
                      ثبت
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Discount Control */}
            <div className="space-y-1.5 pt-2 border-t border-[#EFEFEA]">
              <div className="flex items-center justify-between">
                <label className="ledger-label mb-0 flex items-center gap-1">
                  <Percent className="w-3.5 h-3.5 text-[#8A8A82]" />
                  <span>تخفیف پای فیش ({settings.currency})</span>
                </label>
                <div className="flex items-center gap-1">
                  {[5, 10, 15, 20].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() =>
                        setInvoiceDiscount(Math.round(((subTotal - totalItemsDiscount) * pct) / 100))
                      }
                      className="px-1.5 py-0.5 rounded bg-[#F4F4F0] hover:bg-[#ECF5F3] hover:text-[#0F5C52] text-[10.5px] font-semibold text-[#5C5C57] tabular-nums transition"
                    >
                      {toPersianDigits(pct)}٪
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="text"
                inputMode="numeric"
                dir="ltr"
                value={invoiceDiscount ? formatNumberWithCommas(invoiceDiscount) : ''}
                placeholder="۰"
                onChange={(e) => setInvoiceDiscount(parseNumberFromInput(e.target.value))}
                className="ledger-input font-mono tabular-nums text-left text-xs"
              />
            </div>

            {/* Financial Summary */}
            <div className="p-3 rounded-xl bg-[#F7F7F5] border border-[#E5E5DF] space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-[#5C5C57]">
                <span>جمع کل اقلام:</span>
                <span>{formatCurrency(subTotal, settings.currency)}</span>
              </div>
              {(totalItemsDiscount > 0 || invoiceDiscount > 0) && (
                <div className="flex justify-between text-[#B91C1C] font-medium">
                  <span>جمع تخفیف‌ها:</span>
                  <span>-{formatCurrency(totalItemsDiscount + invoiceDiscount, settings.currency)}</span>
                </div>
              )}
              {totalTax > 0 && (
                <div className="flex justify-between text-[#5C5C57]">
                  <span>مالیات ({toPersianDigits(taxRate)}٪):</span>
                  <span>{formatCurrency(totalTax, settings.currency)}</span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-2 mt-1 border-t border-[#E5E5DF]">
                <span className="font-bold text-[#171717]">مبلغ قابل پرداخت:</span>
                <span className="text-xl font-extrabold text-[#0F5C52]">
                  {formatCurrency(grandTotal, settings.currency)}
                </span>
              </div>
            </div>

            {/* Quick Checkout Triggers (Open Mixed Payment & Discount Popup) */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-[#5C5C57]">
                انتخاب نحوه پرداخت:
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={() => openCheckoutPopup('pos')}
                  className="py-2.5 px-2 rounded-xl border border-[#D4D4CC] bg-white hover:border-[#0F5C52] hover:bg-[#ECF5F3]/50 disabled:opacity-40 text-[11.5px] font-bold text-[#171717] flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                >
                  <CreditCard className="w-3.5 h-3.5 text-[#0F5C52]" />
                  <span>کارتخوان</span>
                </button>
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={() => openCheckoutPopup('cash')}
                  className="py-2.5 px-2 rounded-xl border border-[#D4D4CC] bg-white hover:border-[#B45309] hover:bg-amber-50/70 disabled:opacity-40 text-[11.5px] font-bold text-[#171717] flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                >
                  <Banknote className="w-3.5 h-3.5 text-[#B45309]" />
                  <span>نقدی</span>
                </button>
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={() => openCheckoutPopup('bank')}
                  className="py-2.5 px-2 rounded-xl border border-[#D4D4CC] bg-white hover:border-[#1D4ED8] hover:bg-[#EFF6FF] disabled:opacity-40 text-[11.5px] font-bold text-[#171717] flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                >
                  <Landmark className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>کارت‌به‌کارت</span>
                </button>
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={() => openCheckoutPopup('torobpay')}
                  className="py-2.5 px-2 rounded-xl border border-[#DDD6FE] bg-[#FAF5FF] hover:border-[#6D28D9] hover:bg-[#F3E8FF] disabled:opacity-40 text-[11.5px] font-bold text-[#5B21B6] flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                >
                  <Wallet className="w-3.5 h-3.5 text-[#6D28D9]" />
                  <span>ترب‌پی</span>
                </button>
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={() => openCheckoutPopup('mixed')}
                  className="col-span-2 py-2.5 px-2 rounded-xl border border-[#0F5C52]/40 bg-[#ECF5F3] hover:bg-[#DCEEE9] disabled:opacity-40 text-[11.5px] font-bold text-[#0F5C52] flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                >
                  <Split className="w-3.5 h-3.5 text-[#0F5C52]" />
                  <span>ترکیبی (تقسیم بین چند روش پرداخت)</span>
                </button>
              </div>
            </div>

            {/* Primary Dominant Checkout CTA */}
            <button
              type="button"
              onClick={() => openCheckoutPopup('mixed')}
              disabled={cart.length === 0}
              className="w-full py-3.5 px-4 rounded-xl bg-[#0F5C52] hover:bg-[#0B463E] disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-bold flex items-center justify-center gap-2 transition"
            >
              <Printer className="w-4 h-4" />
              <span>ثبت، تخفیف و چاپ فیش (F9)</span>
            </button>
          </div>

          {/* Mobile Sticky Bottom Checkout Bar (Sits cleanly above mobile bottom nav bar) */}
          {cart.length > 0 && (
            <div className="lg:hidden fixed inset-x-0 bottom-[calc(46px+env(safe-area-inset-bottom))] z-30 bg-white/95 backdrop-blur-xs border-t border-[#E5E5DF] px-3 py-2.5 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] flex items-center justify-between gap-3">
              <div className="min-w-0 tabular-nums">
                <div className="text-[11px] text-[#5C5C57] font-semibold">
                  {toPersianDigits(cart.length)} قلم ({toPersianDigits(totalQty)} عدد)
                </div>
                <div className="text-sm font-extrabold text-[#0F5C52] truncate">
                  {formatCurrency(grandTotal, settings.currency)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => openCheckoutPopup('mixed')}
                className="px-4 py-2.5 rounded-xl bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>تسویه و ثبت نهایی</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: TODAY'S RECEIPTS */}
      {activeSubTab === 'today_receipts' && (
        <div className="bg-white border border-[#E5E5DF] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#EFEFEA] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#171717]">فیش‌های صادرشده امروز ({toPersianDigits(todayStr)})</h2>
              <p className="text-[11px] text-[#8A8A82]">چاپ مجدد فیش ۸۰mm یا انجام تعویض و مرجوعی روی هر فیش</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={todayCashierFilter}
                onChange={(e) => setTodayCashierFilter(e.target.value)}
                className="ledger-input text-xs w-44"
              >
                <option value="all">همه فروشندگان</option>
                {todayCashierNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {todayInvoices.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#8A8A82]">
              امروز هنوز فیش فروشی ثبت نشده است.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F7F7F5] text-[#5C5C57] border-b border-[#E5E5DF]">
                  <tr>
                    <th className="py-2.5 px-3 text-right font-semibold">شماره فیش</th>
                    <th className="py-2.5 px-3 text-right font-semibold">نوع عملیات</th>
                    <th className="py-2.5 px-3 text-right font-semibold">فروشنده</th>
                    <th className="py-2.5 px-3 text-right font-semibold">مشتری</th>
                    <th className="py-2.5 px-3 text-center font-semibold">تعداد</th>
                    <th className="py-2.5 px-3 text-left font-semibold">مبلغ کل</th>
                    <th className="py-2.5 px-3 text-center font-semibold">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFEA] tabular-nums">
                  {todayInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-[#FBFBF9]">
                      <td className="py-2.5 px-3 font-bold">#{toPersianDigits(inv.invoiceNumber)}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={
                            inv.exchangeSummary
                              ? 'font-semibold text-[#0F5C52]'
                              : inv.type === 'sales_return'
                              ? 'font-semibold text-[#B91C1C]'
                              : 'text-[#171717]'
                          }
                        >
                          {inv.exchangeSummary
                            ? 'تعویض پوشاک'
                            : inv.type === 'sales_return'
                            ? 'مرجوعی فروش'
                            : 'فروش صندوق'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#5C5C57]">{inv.cashierName || '-'}</td>
                      <td className="py-2.5 px-3 text-[#5C5C57]">{inv.contactName}</td>
                      <td className="py-2.5 px-3 text-center font-medium">
                        {toPersianDigits(inv.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0))}
                      </td>
                      <td className="py-2.5 px-3 text-left font-bold">
                        {formatCurrency(inv.grandTotal, settings.currency)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPrintReceiptInvoice(inv)}
                            className="px-2.5 py-1 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] text-[11px] font-semibold flex items-center gap-1"
                          >
                            <Printer className="w-3 h-3" />
                            <span>چاپ ۸۰mm</span>
                          </button>
                          {inv.type === 'sales' && (
                            <button
                              type="button"
                              onClick={() => setReturnExchangeOrigin(inv)}
                              className="px-2.5 py-1 rounded-lg border border-[#0F5C52]/30 bg-[#ECF5F3] hover:bg-[#DFF0EC] text-[#0F5C52] text-[11px] font-semibold flex items-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>تعویض/مرجوعی</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: TOROB PAY RECEIVABLE LEDGER & SETTLEMENT */}
      {activeSubTab === 'torobpay' && (
        <div className="space-y-4">
          {torobFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                torobFeedback.type === 'ok'
                  ? 'bg-[#ECF5F3] border-[#C6E2DC] text-[#0F5C52]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              }`}
            >
              {torobFeedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{torobFeedback.text}</span>
            </div>
          )}

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
            <div className="bg-white border border-[#E5E5DF] rounded-xl p-4">
              <div className="text-xs text-[#5C5C57]">خالص فروش از طریق ترب‌پی</div>
              <div className="text-xl font-extrabold text-[#171717] mt-1">
                {formatCurrency(torobPaySummary.netSales, settings.currency)}
              </div>
              <div className="text-[11px] text-[#8A8A82] mt-1">
                {toPersianDigits(torobPaySummary.torobInvoices.length)} فیش
                {torobPaySummary.totalReturns > 0
                  ? ` (منهای ${formatCurrency(torobPaySummary.totalReturns, settings.currency)} مرجوعی)`
                  : ''}
              </div>
            </div>

            <div className="bg-white border border-[#E5E5DF] rounded-xl p-4">
              <div className="text-xs text-[#5C5C57]">جمع واریز و تسویه‌شده توسط ترب‌پی</div>
              <div className="text-xl font-extrabold text-[#0F5C52] mt-1">
                {formatCurrency(torobPaySummary.totalSettled, settings.currency)}
              </div>
              <div className="text-[11px] text-[#8A8A82] mt-1">
                {toPersianDigits(torobPaySummary.torobReceipts.length)} واریزی ثبت‌شده
              </div>
            </div>

            <div className="bg-[#F5F3FF] border border-[#DDD6FE] rounded-xl p-4">
              <div className="text-xs font-bold text-[#5B21B6]">مانده بدهی ترب‌پی به فروشگاه</div>
              <div className="text-2xl font-extrabold text-[#6D28D9] mt-1">
                {formatCurrency(torobPaySummary.balance, settings.currency)}
              </div>
              <div className="text-[11px] text-[#6D28D9]/80 mt-1">
                {torobPaySummary.balance > 0
                  ? 'ثبت‌شده در سرفصل سایر حساب‌های دریافتنی (۱۰۳۰۲)'
                  : 'تسویه کامل — ترب‌پی بدهی ندارد'}
              </div>
            </div>
          </div>

          {/* Settlement Form */}
          <form
            onSubmit={handleSettleTorobPay}
            className="bg-white border border-[#E5E5DF] rounded-xl p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#171717] flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-[#6D28D9]" />
                  <span>ثبت واریزی / تسویه از ترب‌پی</span>
                </h2>
                <p className="text-[11px] text-[#8A8A82] mt-0.5">
                  هر زمان ترب‌پی مبالغ را به حساب بانکی شما واریز کرد، اینجا ثبت کنید تا مانده بدهی به‌صورت خودکار به‌روز شود.
                </p>
              </div>
              {torobPaySummary.balance > 0 && (
                <button
                  type="button"
                  onClick={() => setTorobSettleAmount(formatNumberWithCommas(torobPaySummary.balance))}
                  className="px-3 py-1.5 rounded-lg bg-[#F5F3FF] hover:bg-[#EDE9FE] border border-[#DDD6FE] text-[#6D28D9] text-xs font-bold whitespace-nowrap"
                >
                  پر کردن کل مانده ({formatCurrency(torobPaySummary.balance, '')})
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="ledger-label">مبلغ واریزی ({settings.currency})</label>
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={torobSettleAmount}
                  onChange={(e) =>
                    setTorobSettleAmount(formatNumberWithCommas(parseNumberFromInput(e.target.value)))
                  }
                  placeholder="۰"
                  className="ledger-input font-mono font-bold text-left text-xs tabular-nums"
                />
              </div>

              <div>
                <label className="ledger-label">حساب بانکی مقصد</label>
                <select
                  value={torobSettleBankId}
                  onChange={(e) => setTorobSettleBankId(e.target.value)}
                  className="ledger-input text-xs"
                >
                  {bankTransferAccounts.length === 0 ? (
                    <option value="">حساب بانکی تعریف نشده</option>
                  ) : (
                    bankTransferAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.title}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="ledger-label">تاریخ واریز</label>
                <ShamsiDateInput value={torobSettleDate} onChange={setTorobSettleDate} />
              </div>

              <div>
                <label className="ledger-label">کد پیگیری (اختیاری)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={torobSettleTracking}
                  onChange={(e) => setTorobSettleTracking(e.target.value)}
                  placeholder="شناسه شبا / پایا / ترب‌پی"
                  className="ledger-input font-mono text-xs"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <input
                type="text"
                value={torobSettleNote}
                onChange={(e) => setTorobSettleNote(e.target.value)}
                placeholder="توضیحات اختیاری (مثلاً تسویه هفتگی ترب‌پی)"
                className="ledger-input flex-1 text-xs"
              />
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs font-bold whitespace-nowrap transition"
              >
                ثبت دریافت از ترب‌پی
              </button>
            </div>
          </form>

          {/* Tables: Torob Pay Invoices + Settlement Receipts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 bg-white border border-[#E5E5DF] rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#EFEFEA] flex items-center justify-between">
                <h3 className="text-xs font-bold text-[#171717]">
                  فیش‌های فروش با ترب‌پی ({toPersianDigits(torobPaySummary.torobInvoices.length)})
                </h3>
              </div>
              {torobPaySummary.torobInvoices.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#8A8A82]">
                  هنوز فیشی با روش پرداخت ترب‌پی ثبت نشده است.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F7F5] text-[#5C5C57] border-b border-[#E5E5DF]">
                      <tr>
                        <th className="py-2 px-3 text-right font-semibold">فیش</th>
                        <th className="py-2 px-3 text-right font-semibold">تاریخ</th>
                        <th className="py-2 px-3 text-right font-semibold">مشتری</th>
                        <th className="py-2 px-3 text-right font-semibold">کد پیگیری</th>
                        <th className="py-2 px-3 text-left font-semibold">مبلغ ترب‌پی</th>
                        <th className="py-2 px-3 text-center font-semibold">چاپ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEFEA] tabular-nums">
                      {torobPaySummary.torobInvoices.map((inv) => {
                        const isReturn = inv.type === 'sales_return';
                        return (
                          <tr key={inv.id} className="hover:bg-[#FBFBF9]">
                            <td className="py-2 px-3 font-bold">
                              #{toPersianDigits(inv.invoiceNumber)}
                              {isReturn && (
                                <span className="mr-1 text-[10px] text-[#B91C1C]">(مرجوعی)</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-[#5C5C57] font-mono">{inv.date}</td>
                            <td className="py-2 px-3 text-[#5C5C57] truncate max-w-[140px]">
                              {inv.contactName}
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-[#6D28D9]" dir="ltr">
                              {inv.settlement.torobPayTrackingCode || '—'}
                            </td>
                            <td
                              className={`py-2 px-3 text-left font-bold whitespace-nowrap ${
                                isReturn ? 'text-[#B91C1C]' : 'text-[#6D28D9]'
                              }`}
                            >
                              {isReturn ? '-' : ''}
                              {formatCurrency(inv.settlement.torobPayAmount || 0, settings.currency)}
                            </td>
                            <td className="py-2 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => setPrintReceiptInvoice(inv)}
                                className="p-1.5 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE]"
                                title="چاپ فیش ۸۰mm"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-[#E5E5DF] rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#EFEFEA] flex items-center justify-between">
                <h3 className="text-xs font-bold text-[#171717]">
                  سوابق واریزی ترب‌پی ({toPersianDigits(torobPaySummary.torobReceipts.length)})
                </h3>
              </div>
              {torobPaySummary.torobReceipts.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#8A8A82]">
                  هنوز تسویه واریزی از ترب‌پی ثبت نشده است.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F7F7F5] text-[#5C5C57] border-b border-[#E5E5DF]">
                      <tr>
                        <th className="py-2 px-3 text-right font-semibold">رسید</th>
                        <th className="py-2 px-3 text-right font-semibold">تاریخ</th>
                        <th className="py-2 px-3 text-right font-semibold">حساب بانکی</th>
                        <th className="py-2 px-3 text-left font-semibold">مبلغ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEFEA] tabular-nums">
                      {torobPaySummary.torobReceipts.map((tx) => (
                        <tr key={tx.id} className="hover:bg-[#FBFBF9]">
                          <td className="py-2 px-3 font-bold">
                            #{toPersianDigits(tx.transactionNumber)}
                          </td>
                          <td className="py-2 px-3 text-[#5C5C57] font-mono">{tx.date}</td>
                          <td className="py-2 px-3 text-[#5C5C57]">
                            <div>{tx.destinationAccountTitle || 'بانک'}</div>
                            {tx.trackingNumber && (
                              <div className="text-[10px] font-mono text-[#8A8A82]" dir="ltr">
                                {tx.trackingNumber}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-left font-bold text-[#0F5C52] whitespace-nowrap">
                            {formatCurrency(tx.amount, settings.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: DAILY CASH REGISTER CLOSING & MANAGER APPROVAL */}
      {activeSubTab === 'daily_closing' && <CashRegisterClosingView />}

      {/* Modals */}
      {checkoutPopupChannel !== null && (
        <PosMixedCheckoutModal
          currency={settings.currency}
          cartItemCount={cart.length}
          cartTotalQty={totalQty}
          subTotal={subTotal}
          totalItemsDiscount={totalItemsDiscount}
          taxRate={taxRate}
          initialDiscountAmount={invoiceDiscount}
          contacts={contacts}
          selectedContactId={selectedContactId}
          bankAccounts={bankAccounts}
          presetChannel={checkoutPopupChannel}
          onQuickAddContact={(name, mobile) =>
            addContact({
              name,
              type: 'customer',
              phone: '',
              mobile,
              creditLimit: 0,
              initialBalance: 0,
              initialBalanceType: 'none',
            })
          }
          onConfirm={handleConfirmMixedCheckout}
          onClose={() => setCheckoutPopupChannel(null)}
        />
      )}

      {printReceiptInvoice && (
        <ThermalReceiptPrintModal
          invoice={printReceiptInvoice}
          settings={settings}
          autoPrint={autoPrintCurrentReceipt}
          onClose={() => {
            setPrintReceiptInvoice(null);
            setAutoPrintCurrentReceipt(false);
          }}
        />
      )}

      {returnExchangeOrigin !== undefined && (
        <PosReturnExchangeModal
          initialInvoice={returnExchangeOrigin}
          onClose={() => setReturnExchangeOrigin(undefined)}
          onCompleted={(receiptInv) => {
            setReturnExchangeOrigin(undefined);
            setLastIssuedInvoice(receiptInv);
            setAutoPrintCurrentReceipt(true);
            setPrintReceiptInvoice(receiptInv);
          }}
        />
      )}

      {isCameraScannerOpen && (
        <BarcodeCameraScannerModal
          title="اسکن بارکد لباس با دوربین"
          subtitle="بارکد اتیکت لباس را مقابل دوربین قرار دهید"
          onScan={(code) => {
            setIsCameraScannerOpen(false);
            handleBarcodeSubmit(code);
          }}
          onClose={() => setIsCameraScannerOpen(false)}
        />
      )}
    </div>
  );
};
