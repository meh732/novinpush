import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useAccounting } from '../../context/AccountingContext';
import { useAuth } from '../../context/AuthContext';
import { Invoice, InvoiceItem, MultiSettlement, Product } from '../../types/accounting';
import {
  formatCurrency,
  getCurrentShamsiDate,
  toPersianDigits,
} from '../../utils/dateUtils';
import { findProductByScanCode } from '../../utils/productSearch';
import {
  X,
  RotateCcw,
  ArrowLeftRight,
  Search,
  Barcode,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  CreditCard,
  Banknote,
  Landmark,
} from 'lucide-react';

interface PosReturnExchangeModalProps {
  initialInvoice?: Invoice | null;
  onClose: () => void;
  onCompleted: (receiptInvoice: Invoice) => void;
}

interface ReturnLineDraft {
  id: string;
  productId: string;
  productCode?: string;
  productTitle: string;
  unit: string;
  maxQty: number;
  quantity: number;
  unitPrice: number;
}

export const PosReturnExchangeModal: React.FC<PosReturnExchangeModalProps> = ({
  initialInvoice = null,
  onClose,
  onCompleted,
}) => {
  const { invoices, products, bankAccounts, contacts, settings, addInvoice } = useAccounting();
  const { currentUser } = useAuth();

  const [mode, setMode] = useState<'exchange' | 'return'>('exchange');
  const [invoiceSearch, setInvoiceSearch] = useState(
    initialInvoice ? String(initialInvoice.invoiceNumber) : ''
  );
  const [selectedOriginInvoice, setSelectedOriginInvoice] = useState<Invoice | null>(initialInvoice);
  const [returnLines, setReturnLines] = useState<ReturnLineDraft[]>(() => {
    if (!initialInvoice) return [];
    return initialInvoice.items.map((it) => ({
      id: `ret-${it.id}`,
      productId: it.productId,
      productCode: it.productCode,
      productTitle: it.productTitle,
      unit: it.unit || 'عدد',
      maxQty: it.quantity,
      quantity: 0,
      unitPrice:
        it.quantity > 0 ? Math.round(it.totalPrice / it.quantity) : Number(it.unitPrice) || 0,
    }));
  });

  // Replacement items (for exchange mode)
  const [newItems, setNewItems] = useState<ReturnLineDraft[]>([]);
  const [returnScanInput, setReturnScanInput] = useState('');
  const [exchangeScanInput, setExchangeScanInput] = useState('');
  const [settlementChannel, setSettlementChannel] = useState<'pos' | 'cash' | 'bank'>('pos');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const exchangeInputRef = useRef<HTMLInputElement | null>(null);

  const posAccount = useMemo(
    () => bankAccounts.find((b) => b.type === 'pos' && b.isActive) || bankAccounts.find((b) => b.type === 'pos'),
    [bankAccounts]
  );
  const cashAccount = useMemo(
    () => bankAccounts.find((b) => b.type === 'cash' && b.isActive) || bankAccounts.find((b) => b.type === 'cash'),
    [bankAccounts]
  );
  const bankAccount = useMemo(
    () => bankAccounts.find((b) => b.type === 'bank' && b.isActive) || bankAccounts.find((b) => b.type === 'bank'),
    [bankAccounts]
  );

  const walkInContact = useMemo(
    () =>
      contacts.find((c) => c.id === 'cnt-walkin') ||
      contacts.find((c) => c.name.includes('گذری')) ||
      contacts.find((c) => c.type === 'customer') ||
      contacts[0],
    [contacts]
  );

  const recentSalesInvoices = useMemo(() => {
    const q = invoiceSearch.trim().replace(/^INV/i, '').toLowerCase();
    return invoices
      .filter((inv) => inv.type === 'sales')
      .filter((inv) => {
        if (!q) return true;
        return (
          String(inv.invoiceNumber).includes(q) ||
          inv.contactName.toLowerCase().includes(q) ||
          (inv.cashierName || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [invoices, invoiceSearch]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSelectOriginInvoice = (inv: Invoice) => {
    setSelectedOriginInvoice(inv);
    setReturnLines(
      inv.items.map((it) => ({
        id: `ret-${it.id}`,
        productId: it.productId,
        productCode: it.productCode,
        productTitle: it.productTitle,
        unit: it.unit || 'عدد',
        maxQty: it.quantity,
        quantity: inv.items.length === 1 ? 1 : 0,
        unitPrice:
          it.quantity > 0 ? Math.round(it.totalPrice / it.quantity) : Number(it.unitPrice) || 0,
      }))
    );
    setErrorMsg(null);
  };

  const findProductByScan = (raw: string): Product | undefined => {
    return findProductByScanCode(products, raw) || undefined;
  };

  const handleAddReturnByScan = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleaned = returnScanInput.trim();
    if (!cleaned) return;

    // Check if user scanned a receipt barcode (INV1005)
    const invMatch = cleaned.match(/^INV(\d+)$/i);
    if (invMatch) {
      const foundInv = invoices.find(
        (inv) => inv.type === 'sales' && inv.invoiceNumber === Number(invMatch[1])
      );
      if (foundInv) {
        handleSelectOriginInvoice(foundInv);
        setReturnScanInput('');
        return;
      }
    }

    const foundProd = findProductByScan(cleaned);
    if (!foundProd) {
      setErrorMsg(`کالایی با بارکد یا عنوان «${cleaned}» یافت نشد.`);
      return;
    }

    setReturnLines((prev) => {
      const existing = prev.find((l) => l.productId === foundProd.id);
      if (existing) {
        return prev.map((l) =>
          l.productId === foundProd.id
            ? { ...l, quantity: Math.min(l.maxQty || 999, l.quantity + 1) }
            : l
        );
      }
      return [
        ...prev,
        {
          id: `ret-direct-${foundProd.id}-${Date.now()}`,
          productId: foundProd.id,
          productCode: foundProd.code,
          productTitle: foundProd.title,
          unit: foundProd.unit || 'عدد',
          maxQty: 99,
          quantity: 1,
          unitPrice: foundProd.salePrice,
        },
      ];
    });
    setReturnScanInput('');
  };

  const handleAddExchangeByScan = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleaned = exchangeScanInput.trim();
    if (!cleaned) return;

    const foundProd = findProductByScan(cleaned);
    if (!foundProd) {
      setErrorMsg(`کالای جایگزین با بارکد «${cleaned}» یافت نشد.`);
      return;
    }

    setNewItems((prev) => {
      const existing = prev.find((l) => l.productId === foundProd.id);
      if (existing) {
        return prev.map((l) =>
          l.productId === foundProd.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        {
          id: `exc-${foundProd.id}-${Date.now()}`,
          productId: foundProd.id,
          productCode: foundProd.code,
          productTitle: foundProd.title,
          unit: foundProd.unit || 'عدد',
          maxQty: 999,
          quantity: 1,
          unitPrice: foundProd.salePrice,
        },
      ];
    });
    setExchangeScanInput('');
  };

  const activeReturnLines = useMemo(
    () => returnLines.filter((l) => l.quantity > 0),
    [returnLines]
  );

  const returnedTotal = useMemo(
    () => activeReturnLines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0),
    [activeReturnLines]
  );

  const replacementTotal = useMemo(
    () => newItems.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0),
    [newItems]
  );

  // Positive => Customer pays difference; Negative => Shop refunds difference
  const netDifference = mode === 'exchange' ? replacementTotal - returnedTotal : -returnedTotal;

  const buildSettlementForAmount = (amount: number): MultiSettlement => {
    const absAmount = Math.max(0, Math.round(amount));
    if (absAmount === 0) {
      return {
        cashPayments: [],
        bankPayments: [],
        chequePayments: [],
        creditAmount: 0,
        discountAmount: 0,
      };
    }
    if (settlementChannel === 'cash' && cashAccount) {
      return {
        cashPayments: [{ cashId: cashAccount.id, cashTitle: cashAccount.title, amount: absAmount }],
        bankPayments: [],
        chequePayments: [],
        creditAmount: 0,
        discountAmount: 0,
      };
    }
    const targetBank =
      settlementChannel === 'pos'
        ? posAccount || bankAccount || cashAccount
        : bankAccount || posAccount || cashAccount;
    if (targetBank && targetBank.type === 'cash') {
      return {
        cashPayments: [{ cashId: targetBank.id, cashTitle: targetBank.title, amount: absAmount }],
        bankPayments: [],
        chequePayments: [],
        creditAmount: 0,
        discountAmount: 0,
      };
    }
    return {
      cashPayments: [],
      bankPayments: targetBank
        ? [
            {
              bankId: targetBank.id,
              bankTitle: targetBank.title,
              amount: absAmount,
              trackingCode: settlementChannel === 'pos' ? 'POS-EXCH' : 'TRANSFER',
            },
          ]
        : [],
      chequePayments: [],
      creditAmount: targetBank ? 0 : absAmount,
      discountAmount: 0,
    };
  };

  const handleConfirm = () => {
    setErrorMsg(null);
    if (activeReturnLines.length === 0) {
      setErrorMsg('حداقل یک کالای برگشتی را انتخاب یا اسکن کنید.');
      return;
    }
    if (mode === 'exchange' && newItems.length === 0) {
      setErrorMsg('در حالت تعویض، حداقل یک کالای جدید برای تحویل به مشتری اسکن کنید.');
      return;
    }

    const today = getCurrentShamsiDate();
    const contactId = selectedOriginInvoice?.contactId || walkInContact?.id || 'cnt-walkin';
    const contactName =
      selectedOriginInvoice?.contactName || walkInContact?.name || 'مشتری گذری (فروش نقدی فروشگاه)';
    const cashierUserId = currentUser?.id;
    const cashierName = currentUser?.fullName || 'فروشنده فروشگاه';

    const returnInvoiceItems: InvoiceItem[] = activeReturnLines.map((l) => ({
      id: `ri-${l.productId}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      productId: l.productId,
      productCode: l.productCode,
      productTitle: l.productTitle,
      unit: l.unit,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      discountPercent: 0,
      discountAmount: 0,
      taxPercent: 0,
      taxAmount: 0,
      totalPrice: l.quantity * l.unitPrice,
    }));

    if (mode === 'return') {
      const returnSettlement = buildSettlementForAmount(returnedTotal);
      const createdReturn = addInvoice({
        type: 'sales_return',
        date: today,
        contactId,
        contactName,
        items: returnInvoiceItems,
        subTotal: returnedTotal,
        totalItemsDiscount: 0,
        totalInvoiceDiscount: 0,
        totalTax: 0,
        grandTotal: returnedTotal,
        paidAmount: returnedTotal,
        paymentMethod: settlementChannel,
        status: 'paid',
        settlement: returnSettlement,
        channel: 'pos',
        cashierUserId,
        cashierName,
        relatedInvoiceId: selectedOriginInvoice?.id,
        relatedInvoiceNumber: selectedOriginInvoice?.invoiceNumber,
        notes:
          notes.trim() ||
          `مرجوعی سریع در صندوق${selectedOriginInvoice ? ` (عطف به فیش #${selectedOriginInvoice.invoiceNumber})` : ''}`,
      });
      onCompleted(createdReturn);
      return;
    }

    // Exchange Mode:
    // 1. Record Sales Return for returned garments (settled as credit/offset against the customer account, OR refund if netDifference < 0)
    const offsetAmount = Math.min(returnedTotal, replacementTotal);
    const refundAmount = Math.max(0, returnedTotal - replacementTotal);
    const extraCollectAmount = Math.max(0, replacementTotal - returnedTotal);

    const returnSettlement: MultiSettlement = {
      ...buildSettlementForAmount(refundAmount),
      creditAmount: offsetAmount,
    };

    const createdReturn = addInvoice({
      type: 'sales_return',
      date: today,
      contactId,
      contactName,
      items: returnInvoiceItems,
      subTotal: returnedTotal,
      totalItemsDiscount: 0,
      totalInvoiceDiscount: 0,
      totalTax: 0,
      grandTotal: returnedTotal,
      paidAmount: refundAmount,
      paymentMethod: refundAmount > 0 ? settlementChannel : 'exchange_offset',
      status: 'paid',
      settlement: returnSettlement,
      channel: 'pos',
      cashierUserId,
      cashierName,
      relatedInvoiceId: selectedOriginInvoice?.id,
      relatedInvoiceNumber: selectedOriginInvoice?.invoiceNumber,
      notes: `بخش برگشتی تعویض در صندوق${selectedOriginInvoice ? ` (عطف به فیش #${selectedOriginInvoice.invoiceNumber})` : ''}`,
    });

    // 2. Record Sales for replacement garments (offset by returnedTotal, collecting only extraCollectAmount)
    const newInvoiceItems: InvoiceItem[] = newItems.map((l) => ({
      id: `ni-${l.productId}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      productId: l.productId,
      productCode: l.productCode,
      productTitle: l.productTitle,
      unit: l.unit,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      discountPercent: 0,
      discountAmount: 0,
      taxPercent: 0,
      taxAmount: 0,
      totalPrice: l.quantity * l.unitPrice,
    }));

    const newSaleSettlement: MultiSettlement = {
      ...buildSettlementForAmount(extraCollectAmount),
      creditAmount: offsetAmount,
    };

    const createdReplacementSale = addInvoice({
      type: 'sales',
      date: today,
      contactId,
      contactName,
      items: newInvoiceItems,
      subTotal: replacementTotal,
      totalItemsDiscount: 0,
      totalInvoiceDiscount: 0,
      totalTax: 0,
      grandTotal: replacementTotal,
      paidAmount: extraCollectAmount,
      paymentMethod: extraCollectAmount > 0 ? settlementChannel : 'exchange_offset',
      status: 'paid',
      settlement: newSaleSettlement,
      channel: 'pos',
      cashierUserId,
      cashierName,
      relatedInvoiceId: selectedOriginInvoice?.id || createdReturn.id,
      relatedInvoiceNumber: selectedOriginInvoice?.invoiceNumber || createdReturn.invoiceNumber,
      exchangeSummary: {
        returnedTotal,
        newTotal: replacementTotal,
        netDifference,
        counterpartInvoiceId: createdReturn.id,
        counterpartInvoiceNumber: createdReturn.invoiceNumber,
      },
      notes:
        notes.trim() ||
        `تعویض پوشاک در صندوق (برگشتی #${createdReturn.invoiceNumber}${
          selectedOriginInvoice ? ` · فیش مبنا #${selectedOriginInvoice.invoiceNumber}` : ''
        })`,
    });

    onCompleted(createdReplacementSale);
  };

  const modalContent = (
    <div
      dir="rtl"
      className="fixed inset-0 z-[100] bg-neutral-950/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center pt-[max(0.75rem,env(safe-area-inset-top))] px-0 pb-0 sm:p-4 overflow-hidden"
    >
      <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#E5E5DF] shadow-2xl w-full max-w-4xl max-h-full sm:max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#E5E5DF] flex items-center justify-between gap-3 bg-[#FBFBF9]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#ECF5F3] text-[#0F5C52] flex items-center justify-center">
              {mode === 'exchange' ? (
                <ArrowLeftRight className="w-4 h-4" />
              ) : (
                <RotateCcw className="w-4 h-4" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#171717]">تعویض و مرجوعی سریع در صندوق</h3>
              <p className="text-[11px] text-[#8A8A82]">
                اصلاح آنی موجودی فروشگاه · صدور سند برگشت از فروش · محاسبه دقیق مابه‌التفاوت
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex p-1 bg-[#EFEFEA] rounded-lg gap-1">
              <button
                type="button"
                onClick={() => setMode('exchange')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition whitespace-nowrap ${
                  mode === 'exchange'
                    ? 'bg-white text-[#0F5C52] shadow-2xs'
                    : 'text-[#5C5C57] hover:text-[#171717]'
                }`}
              >
                تعویض لباس
              </button>
              <button
                type="button"
                onClick={() => setMode('return')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition whitespace-nowrap ${
                  mode === 'return'
                    ? 'bg-white text-[#B91C1C] shadow-2xs'
                    : 'text-[#5C5C57] hover:text-[#171717]'
                }`}
              >
                مرجوعی و استرداد وجه
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-[#5C5C57] hover:text-[#171717] hover:bg-[#EFEFEA] rounded-lg transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Step 1: Select original receipt OR scan garment directly */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Returned Items Column */}
            <div className="border border-[#E5E5DF] rounded-xl p-3.5 space-y-3 bg-[#FBFBF9]">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#171717]">۱. انتخاب فیش قبلی یا اسکن لباس برگشتی</h4>
                {selectedOriginInvoice && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOriginInvoice(null);
                      setReturnLines([]);
                    }}
                    className="text-[11px] text-[#B91C1C] hover:underline font-medium"
                  >
                    حذف فیش #{toPersianDigits(selectedOriginInvoice.invoiceNumber)}
                  </button>
                )}
              </div>

              {/* Scan barcode of receipt or returned garment */}
              <form onSubmit={handleAddReturnByScan} className="flex gap-1.5">
                <div className="relative flex-1">
                  <Barcode className="w-4 h-4 text-[#8A8A82] absolute right-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={returnScanInput}
                    onChange={(e) => setReturnScanInput(e.target.value)}
                    placeholder="اسکن بارکد لباس برگشتی یا بارکد فیش (INV...)..."
                    className="ledger-input pr-8"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-[#171717] hover:bg-neutral-800 text-white text-xs font-semibold whitespace-nowrap"
                >
                  افزودن
                </button>
              </form>

              {/* Quick search recent receipts */}
              {!selectedOriginInvoice && (
                <div className="space-y-1.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#8A8A82] absolute right-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={invoiceSearch}
                      onChange={(e) => setInvoiceSearch(e.target.value)}
                      placeholder="جستجو بر اساس شماره فیش یا نام مشتری..."
                      className="ledger-input pr-8 text-xs"
                    />
                  </div>
                  <div className="max-h-32 overflow-y-auto divide-y divide-[#EFEFEA] bg-white border border-[#E5E5DF] rounded-lg">
                    {recentSalesInvoices.length === 0 ? (
                      <div className="p-3 text-center text-[11px] text-[#8A8A82]">
                        فیش فروشی یافت نشد. می‌توانید مستقیم بارکد لباس برگشتی را بالا اسکن کنید.
                      </div>
                    ) : (
                      recentSalesInvoices.map((inv) => (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => handleSelectOriginInvoice(inv)}
                          className="w-full px-3 py-2 text-right hover:bg-[#ECF5F3]/60 flex items-center justify-between text-xs transition"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-[#171717] tabular-nums">
                              فیش #{toPersianDigits(inv.invoiceNumber)}
                            </span>
                            <span className="text-[#8A8A82] mx-1.5">·</span>
                            <span className="text-[#5C5C57] truncate">{inv.contactName}</span>
                          </div>
                          <div className="text-[11px] font-semibold text-[#0F5C52] tabular-nums shrink-0">
                            {formatCurrency(inv.grandTotal, settings.currency)}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Returned items list */}
              <div className="bg-white border border-[#E5E5DF] rounded-lg divide-y divide-[#EFEFEA] min-h-[120px]">
                {returnLines.length === 0 ? (
                  <div className="p-5 text-center text-xs text-[#8A8A82]">
                    فیش مبنا را انتخاب کنید یا بارکد لباس برگشتی را اسکن نمایید.
                  </div>
                ) : (
                  returnLines.map((line) => (
                    <div key={line.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-[#171717] truncate">{line.productTitle}</div>
                        <div className="text-[11px] text-[#8A8A82] tabular-nums">
                          فی: {formatCurrency(line.unitPrice, settings.currency)}
                          {selectedOriginInvoice ? ` · حداکثر ${toPersianDigits(line.maxQty)} ${line.unit}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setReturnLines((prev) =>
                              prev.map((item) =>
                                item.id === line.id
                                  ? { ...item, quantity: Math.max(0, item.quantity - 1) }
                                  : item
                              )
                            )
                          }
                          className="w-7 h-7 rounded-lg border border-[#D4D4CC] flex items-center justify-center hover:bg-[#F2F2EE]"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center font-bold tabular-nums">
                          {toPersianDigits(line.quantity)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setReturnLines((prev) =>
                              prev.map((item) =>
                                item.id === line.id
                                  ? { ...item, quantity: Math.min(item.maxQty, item.quantity + 1) }
                                  : item
                              )
                            )
                          }
                          className="w-7 h-7 rounded-lg border border-[#D4D4CC] flex items-center justify-center hover:bg-[#F2F2EE]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="flex items-center justify-between text-xs pt-1 tabular-nums">
                <span className="text-[#5C5C57] font-medium">جمع کالای برگشتی:</span>
                <span className="font-bold text-[#B91C1C]">
                  {formatCurrency(returnedTotal, settings.currency)}
                </span>
              </div>
            </div>

            {/* Replacement Items Column (Exchange mode) OR Refund Summary (Return mode) */}
            <div className="border border-[#E5E5DF] rounded-xl p-3.5 space-y-3 bg-[#FBFBF9]">
              {mode === 'exchange' ? (
                <>
                  <h4 className="text-xs font-bold text-[#171717]">۲. اسکن یا انتخاب لباس جدید (جایگزین)</h4>
                  <form onSubmit={handleAddExchangeByScan} className="flex gap-1.5">
                    <div className="relative flex-1">
                      <Barcode className="w-4 h-4 text-[#0F5C52] absolute right-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        ref={exchangeInputRef}
                        type="text"
                        value={exchangeScanInput}
                        onChange={(e) => setExchangeScanInput(e.target.value)}
                        placeholder="اسکن بارکد یا جستجوی نام لباس جایگزین..."
                        className="ledger-input pr-8"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs font-semibold whitespace-nowrap"
                    >
                      افزودن
                    </button>
                  </form>

                  <div className="bg-white border border-[#E5E5DF] rounded-lg divide-y divide-[#EFEFEA] min-h-[160px] max-h-52 overflow-y-auto">
                    {newItems.length === 0 ? (
                      <div className="p-5 text-center text-xs text-[#8A8A82]">
                        بارکد لباس جدیدی که مشتری انتخاب کرده است را اسکن کنید.
                      </div>
                    ) : (
                      newItems.map((line) => (
                        <div key={line.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-[#171717] truncate">{line.productTitle}</div>
                            <div className="text-[11px] text-[#8A8A82] tabular-nums">
                              فی: {formatCurrency(line.unitPrice, settings.currency)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setNewItems((prev) =>
                                  prev
                                    .map((it) =>
                                      it.id === line.id ? { ...it, quantity: it.quantity - 1 } : it
                                    )
                                    .filter((it) => it.quantity > 0)
                                )
                              }
                              className="w-7 h-7 rounded-lg border border-[#D4D4CC] flex items-center justify-center hover:bg-[#F2F2EE]"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-6 text-center font-bold tabular-nums">
                              {toPersianDigits(line.quantity)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setNewItems((prev) =>
                                  prev.map((it) =>
                                    it.id === line.id ? { ...it, quantity: it.quantity + 1 } : it
                                  )
                                )
                              }
                              className="w-7 h-7 rounded-lg border border-[#D4D4CC] flex items-center justify-center hover:bg-[#F2F2EE]"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setNewItems((prev) => prev.filter((it) => it.id !== line.id))}
                              className="p-1.5 text-[#8A8A82] hover:text-[#B91C1C]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1 tabular-nums">
                    <span className="text-[#5C5C57] font-medium">جمع کالای جدید:</span>
                    <span className="font-bold text-[#0F5C52]">
                      {formatCurrency(replacementTotal, settings.currency)}
                    </span>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-[#171717]">۲. نحوه استرداد وجه به مشتری</h4>
                  <p className="text-xs text-[#5C5C57] leading-relaxed">
                    پس از ثبت مرجوعی، موجودی لباس‌های انتخاب‌شده به‌طور خودکار به موجودی فروشگاه برمی‌گردد و سند حسابداری «برگشت از فروش» صادر می‌شود.
                  </p>
                </div>
              )}

              {/* Net Difference & Channel Selector */}
              <div className="pt-3 border-t border-[#E5E5DF] space-y-2.5">
                <div className="p-3 rounded-xl bg-white border border-[#E5E5DF] flex items-center justify-between tabular-nums">
                  <span className="text-xs font-semibold text-[#5C5C57]">
                    {netDifference > 0
                      ? 'مابه‌التفاوت قابل دریافت از مشتری:'
                      : netDifference < 0
                      ? 'مبلغ قابل پرداخت (استرداد) به مشتری:'
                      : 'تراز کامل (بدون پرداخت یا دریافت):'}
                  </span>
                  <span
                    className={`text-base font-extrabold ${
                      netDifference > 0
                        ? 'text-[#0F5C52]'
                        : netDifference < 0
                        ? 'text-[#B91C1C]'
                        : 'text-[#171717]'
                    }`}
                  >
                    {formatCurrency(Math.abs(netDifference), settings.currency)}
                  </span>
                </div>

                {netDifference !== 0 && (
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSettlementChannel('pos')}
                      className={`py-2 px-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                        settlementChannel === 'pos'
                          ? 'bg-[#ECF5F3] border-[#0F5C52] text-[#0F5C52]'
                          : 'bg-white border-[#D4D4CC] text-[#5C5C57]'
                      }`}
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>کارتخوان</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettlementChannel('cash')}
                      className={`py-2 px-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                        settlementChannel === 'cash'
                          ? 'bg-[#ECF5F3] border-[#0F5C52] text-[#0F5C52]'
                          : 'bg-white border-[#D4D4CC] text-[#5C5C57]'
                      }`}
                    >
                      <Banknote className="w-3.5 h-3.5" />
                      <span>نقدی صندوق</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettlementChannel('bank')}
                      className={`py-2 px-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                        settlementChannel === 'bank'
                          ? 'bg-[#ECF5F3] border-[#0F5C52] text-[#0F5C52]'
                          : 'bg-white border-[#D4D4CC] text-[#5C5C57]'
                      }`}
                    >
                      <Landmark className="w-3.5 h-3.5" />
                      <span>کارت‌به‌کارت</span>
                    </button>
                  </div>
                )}

                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="توضیحات اختیاری (مثلاً تعویض سایز یا تغییر رنگ)..."
                  className="ledger-input text-xs"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 px-3.5 sm:px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-[#E5E5DF] bg-[#FBFBF9] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 sm:px-4 py-2.5 sm:py-2 rounded-xl border border-[#D4D4CC] bg-white text-xs font-semibold text-[#5C5C57] hover:bg-[#EFEFEA] transition shrink-0"
          >
            انصراف
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="flex-1 sm:flex-none px-4 sm:px-5 py-2.5 sm:py-2 rounded-xl bg-[#0F5C52] hover:bg-[#0B463E] text-white text-xs font-bold flex items-center justify-center gap-2 transition"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {mode === 'exchange' ? 'ثبت نهایی تعویض و چاپ رسید' : 'ثبت نهایی مرجوعی و چاپ رسید'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
