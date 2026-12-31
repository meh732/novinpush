import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useAuth } from '../../context/AuthContext';
import {
  Invoice,
  InvoiceItem,
  MultiSettlement,
  Product,
  ProductKind,
} from '../../types/accounting';
import {
  formatCurrency,
  formatNumberWithCommas,
  getCurrentShamsiDate,
  parseNumberFromInput,
  toPersianDigits,
} from '../../utils/dateUtils';
import {
  extractScanCandidates,
  findProductByScanCode,
  normalizeLookupText,
  sanitizeBarcodeValue,
} from '../../utils/productSearch';
import { BarcodeCameraScannerModal } from '../pos/BarcodeCameraScannerModal';
import { InvoiceModal } from '../invoices/InvoiceModal';
import { isTouchDevice } from '../../utils/cameraUtils';
import {
  ScanLine,
  Camera,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  UserPlus,
  Zap,
  FileCheck2,
  PackagePlus,
  RotateCcw,
  Percent,
  Layers,
  Edit2,
} from 'lucide-react';

interface IntakeQueueItem {
  id: string;
  barcode: string;
  code: string;
  title: string;
  categoryId: string;
  categoryTitle: string;
  quantity: number;
  buyPrice: number;
  salePrice: number;
  existingProductId?: string;
}

interface CompletedIntakeRecord {
  invoiceId: string;
  invoiceNumber: number;
  supplierName: string;
  itemCount: number;
  totalQty: number;
  grandTotal: number;
  timeLabel: string;
}

const DRAFT_STORAGE_KEY = 'meh_quick_label_intake_draft_v1';

function playIntakeBeep(ok: boolean) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? 'sine' : 'sawtooth';
    osc.frequency.value = ok ? 980 : 260;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.08 : 0.18));
  } catch {
    // ignore audio errors
  }
}

function deriveShortUnderCode(scanned: string, existingCodes: Set<string>): string {
  const clean = normalizeLookupText(scanned).replace(/[^a-z0-9\-_]/g, '').toUpperCase();
  if (!clean) {
    let idx = existingCodes.size + 101;
    while (existingCodes.has(`CL-${idx}`)) idx += 1;
    return `CL-${idx}`;
  }
  // If label is already short (<= 10 chars), keep exact code under barcode
  if (clean.length <= 10 && !existingCodes.has(clean)) {
    return clean;
  }
  // Otherwise use last 6 characters as compact under-barcode code if unique
  const suffix6 = clean.slice(-6);
  if (suffix6.length >= 4 && !existingCodes.has(suffix6)) {
    return suffix6;
  }
  if (!existingCodes.has(clean)) {
    return clean;
  }
  let n = 1;
  while (existingCodes.has(`${suffix6}-${n}`)) n += 1;
  return `${suffix6}-${n}`;
}

export const QuickLabelIntakeView: React.FC = () => {
  const {
    products,
    productCategories,
    contacts,
    bankAccounts,
    invoices,
    settings,
    addProduct,
    updateProduct,
    addProductCategory,
    addContact,
    addInvoice,
    deleteInvoice,
  } = useAccounting();
  const { currentUser } = useAuth();
  const currency = settings.currency || 'تومان';

  // Supplier list (suppliers & 'both' first, then others so user always finds their buyer/supplier)
  const supplierOptions = useMemo(() => {
    const preferred = contacts.filter((c) => c.type === 'supplier' || c.type === 'both');
    const others = contacts.filter((c) => c.type !== 'supplier' && c.type !== 'both');
    return [...preferred, ...others];
  }, [contacts]);

  // Persistent Draft State
  const [queue, setQueue] = useState<IntakeQueueItem[]>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.queue)) return parsed.queue;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.selectedSupplierId) return parsed.selectedSupplierId;
      }
    } catch {
      // ignore
    }
    return '';
  });

  const [defaultCategoryId, setDefaultCategoryId] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.defaultCategoryId) return parsed.defaultCategoryId;
      }
    } catch {
      // ignore
    }
    return productCategories[0]?.id || '';
  });

  const [invoiceDate, setInvoiceDate] = useState(getCurrentShamsiDate());
  const [settlementMode, setSettlementMode] = useState<'credit' | 'cash' | 'bank'>('credit');
  // Default to instant mode so every added old QR/barcode immediately enters warehouse stock & becomes sellable in POS.
  // If user already has an uncommitted draft queue from a previous batch session, keep batch mode visible so they can commit it.
  const [instantInvoiceMode, setInstantInvoiceMode] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.queue) && parsed.queue.length > 0) return false;
      }
    } catch {
      // ignore
    }
    return true;
  });
  const [autoMarkupPercent, setAutoMarkupPercent] = useState<number>(0);
  const [keepPricesForNext, setKeepPricesForNext] = useState(false);

  // Quick Add Supplier inline state
  const [showAddSupplier, setShowAddSupplier] = useState(false);
  const [newSupplierName, setNewSupplierName] = useState('');
  const [newSupplierPhone, setNewSupplierPhone] = useState('');

  // Active Scan / Entry Form State
  const [barcodeInput, setBarcodeInput] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [qtyInput, setQtyInput] = useState<string>('1');
  const [buyPriceInput, setBuyPriceInput] = useState<number>(0);
  const [salePriceInput, setSalePriceInput] = useState<number>(0);
  const [matchedExistingProduct, setMatchedExistingProduct] = useState<Product | null>(null);
  const [highlightedQueueId, setHighlightedQueueId] = useState<string | null>(null);

  // Feedback, Camera & Session History
  const [showCamera, setShowCamera] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [sessionHistory, setSessionHistory] = useState<CompletedIntakeRecord[]>([]);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [confirmDeleteInvoiceId, setConfirmDeleteInvoiceId] = useState<string | null>(null);

  // Focus refs for zero-mouse keyboard flow
  const barcodeRef = useRef<HTMLInputElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const qtyRef = useRef<HTMLInputElement | null>(null);
  const buyPriceRef = useRef<HTMLInputElement | null>(null);
  const salePriceRef = useRef<HTMLInputElement | null>(null);

  // Sync defaults when contacts/categories load
  useEffect(() => {
    if (!selectedSupplierId && supplierOptions[0]?.id) {
      setSelectedSupplierId(supplierOptions[0].id);
    }
  }, [selectedSupplierId, supplierOptions]);

  useEffect(() => {
    if (!defaultCategoryId && productCategories[0]?.id) {
      setDefaultCategoryId(productCategories[0].id);
    }
  }, [defaultCategoryId, productCategories]);

  // Persist draft queue to localStorage so nothing is ever lost during 1-day store setup
  useEffect(() => {
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          queue,
          selectedSupplierId,
          defaultCategoryId,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [queue, selectedSupplierId, defaultCategoryId]);

  const showToast = useCallback((type: 'ok' | 'warn' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  const resolveCategory = useCallback(() => {
    const found = productCategories.find((c) => c.id === defaultCategoryId) || productCategories[0];
    if (found) return { id: found.id, title: found.title };
    const created = addProductCategory({
      code: 'CAT-01',
      title: 'پوشاک عمومی',
    });
    setDefaultCategoryId(created.id);
    return { id: created.id, title: created.title };
  }, [productCategories, defaultCategoryId, addProductCategory]);

  const resolveSupplier = useCallback(() => {
    const found = contacts.find((c) => c.id === selectedSupplierId) || supplierOptions[0];
    if (found) return found;
    const created = addContact({
      name: 'تامین‌کننده موجودی اولیه فروشگاه',
      type: 'supplier',
      phone: '',
      mobile: '',
      creditLimit: 0,
      initialBalance: 0,
      initialBalanceType: 'none',
    });
    setSelectedSupplierId(created.id);
    return created;
  }, [contacts, selectedSupplierId, supplierOptions, addContact]);

  const buildPurchaseSettlement = useCallback(
    (grandTotal: number): { settlement: MultiSettlement; paidAmount: number; status: 'paid' | 'unpaid' } => {
      if (settlementMode === 'cash') {
        const cashAcc = bankAccounts.find((b) => b.type === 'cash' && b.isActive) || bankAccounts.find((b) => b.type === 'cash');
        if (cashAcc) {
          return {
            settlement: {
              cashPayments: [{ cashId: cashAcc.id, cashTitle: cashAcc.title, amount: grandTotal }],
              bankPayments: [],
              chequePayments: [],
              creditAmount: 0,
              discountAmount: 0,
            },
            paidAmount: grandTotal,
            status: 'paid',
          };
        }
      }
      if (settlementMode === 'bank') {
        const bankAcc =
          bankAccounts.find((b) => b.type === 'bank' && b.isActive) ||
          bankAccounts.find((b) => b.type === 'pos' && b.isActive) ||
          bankAccounts[0];
        if (bankAcc && bankAcc.type !== 'cash') {
          return {
            settlement: {
              cashPayments: [],
              bankPayments: [{ bankId: bankAcc.id, bankTitle: bankAcc.title, amount: grandTotal, trackingCode: 'INTAKE' }],
              chequePayments: [],
              creditAmount: 0,
              discountAmount: 0,
            },
            paidAmount: grandTotal,
            status: 'paid',
          };
        }
      }
      // Default: Credit purchase (increases supplier payable balance)
      return {
        settlement: {
          cashPayments: [],
          bankPayments: [],
          chequePayments: [],
          creditAmount: grandTotal,
          discountAmount: 0,
        },
        paidAmount: 0,
        status: 'unpaid',
      };
    },
    [settlementMode, bankAccounts]
  );

  // Commits an array of intake items: defines/updates products & posts 1 consolidated purchase invoice
  const commitItemsToInventoryAndPurchase = useCallback(
    (itemsToCommit: IntakeQueueItem[]): Invoice | null => {
      if (itemsToCommit.length === 0) return null;

      const supplier = resolveSupplier();
      const catFallback = resolveCategory();
      const existingCodes = new Set<string>(products.map((p) => p.code.toUpperCase()));
      const newlyCreatedByBarcode = new Map<string, Product>();
      const newlyCreatedByCode = new Map<string, Product>();

      const invoiceItems: InvoiceItem[] = itemsToCommit.map((entry) => {
        const cleanEntryBarcode = sanitizeBarcodeValue(entry.barcode);
        const normBarcode = normalizeLookupText(cleanEntryBarcode);
        const normCode = normalizeLookupText(entry.code);

        let targetProduct: Product | undefined = entry.existingProductId
          ? products.find((p) => p.id === entry.existingProductId)
          : (normBarcode && newlyCreatedByBarcode.get(normBarcode)) ||
            (normCode && newlyCreatedByCode.get(normCode)) ||
            findProductByScanCode(products, cleanEntryBarcode) ||
            undefined;

        if (!targetProduct) {
          const finalCode =
            sanitizeBarcodeValue(entry.code) || deriveShortUnderCode(cleanEntryBarcode, existingCodes);
          existingCodes.add(finalCode.toUpperCase());
          // Create product with 0 stock because addInvoice('purchase') immediately increments stockQuantity by entry.quantity!
          targetProduct = addProduct({
            code: finalCode,
            barcode: cleanEntryBarcode,
            title: entry.title.trim(),
            categoryId: entry.categoryId || catFallback.id,
            categoryTitle: entry.categoryTitle || catFallback.title,
            productKind: 'apparel' as ProductKind,
            unit: 'عدد',
            buyPrice: entry.buyPrice,
            salePrice: entry.salePrice,
            initialStock: 0,
            stockQuantity: 0,
            reorderPoint: 3,
            description: `ثبت سریع با اسکن لیبل قدیمی (${supplier.name})`,
          });
          if (normBarcode) newlyCreatedByBarcode.set(normBarcode, targetProduct);
          newlyCreatedByCode.set(normalizeLookupText(finalCode), targetProduct);
        } else {
          // Keep existing product updated with latest barcode/prices
          updateProduct(targetProduct.id, {
            title: entry.title.trim() || targetProduct.title,
            barcode: cleanEntryBarcode || targetProduct.barcode,
            buyPrice: entry.buyPrice > 0 ? entry.buyPrice : targetProduct.buyPrice,
            salePrice: entry.salePrice > 0 ? entry.salePrice : targetProduct.salePrice,
          });
        }

        const lineTotal = entry.quantity * entry.buyPrice;
        return {
          id: `intake-inv-${targetProduct.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          productId: targetProduct.id,
          productCode: targetProduct.code,
          productTitle: entry.title.trim() || targetProduct.title,
          unit: targetProduct.unit || 'عدد',
          quantity: entry.quantity,
          unitPrice: entry.buyPrice,
          discountPercent: 0,
          discountAmount: 0,
          taxPercent: 0,
          taxAmount: 0,
          totalPrice: lineTotal,
        };
      });

      const subTotal = invoiceItems.reduce((s, it) => s + it.totalPrice, 0);
      const totalQty = invoiceItems.reduce((s, it) => s + it.quantity, 0);
      const { settlement, paidAmount, status } = buildPurchaseSettlement(subTotal);

      const createdInvoice = addInvoice({
        type: 'purchase',
        date: invoiceDate.trim() || getCurrentShamsiDate(),
        contactId: supplier.id,
        contactName: supplier.name,
        items: invoiceItems,
        subTotal,
        totalItemsDiscount: 0,
        totalInvoiceDiscount: 0,
        totalTax: 0,
        grandTotal: subTotal,
        paidAmount,
        paymentMethod: settlementMode,
        status,
        settlement,
        cashierUserId: currentUser?.id,
        cashierName: currentUser?.fullName || 'مدیر فروشگاه',
        notes: `ثبت خودکار از اسکن سریع لیبل‌های قدیمی (${itemsToCommit.length} مدل · ${totalQty} عدد)`,
      });

      const now = new Date();
      const timeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      setSessionHistory((prev) => [
        {
          invoiceId: createdInvoice.id,
          invoiceNumber: createdInvoice.invoiceNumber,
          supplierName: supplier.name,
          itemCount: itemsToCommit.length,
          totalQty,
          grandTotal: subTotal,
          timeLabel,
        },
        ...prev,
      ]);

      return createdInvoice;
    },
    [
      resolveSupplier,
      resolveCategory,
      products,
      addProduct,
      updateProduct,
      buildPurchaseSettlement,
      addInvoice,
      invoiceDate,
      settlementMode,
      currentUser,
    ]
  );

  // Handle scanning an old barcode/QR label
  const handleProcessScannedLabel = useCallback(
    (rawScanned: string) => {
      const trimmed = sanitizeBarcodeValue(rawScanned);
      if (!trimmed) return;

      const candidates = extractScanCandidates(trimmed);
      const primaryCode = candidates[0] ? trimmed : trimmed;

      // 1. Check if already in active batch queue -> Instant +1 quantity!
      const inQueueIdx = queue.findIndex((item) => {
        const qBarcode = normalizeLookupText(item.barcode);
        const qCode = normalizeLookupText(item.code);
        return candidates.some((c) => c === qBarcode || c === qCode);
      });

      if (inQueueIdx >= 0) {
        const target = queue[inQueueIdx];
        setQueue((prev) =>
          prev.map((it, idx) =>
            idx === inQueueIdx ? { ...it, quantity: it.quantity + 1 } : it
          )
        );
        setHighlightedQueueId(target.id);
        setTimeout(() => setHighlightedQueueId(null), 1200);
        playIntakeBeep(true);
        showToast(
          'ok',
          `تکرار اسکن «${target.title}»: تعداد به ${toPersianDigits(target.quantity + 1)} عدد افزایش یافت.`
        );
        setBarcodeInput('');
        barcodeRef.current?.focus();
        return;
      }

      // 2. Check if product already exists in store catalog -> Pre-fill and jump directly to Quantity!
      const existing = findProductByScanCode(products, trimmed);
      if (existing) {
        setMatchedExistingProduct(existing);
        setBarcodeInput(existing.barcode || trimmed);
        setCodeInput(existing.code);
        setTitleInput(existing.title);
        setQtyInput('1');
        setBuyPriceInput(existing.buyPrice || 0);
        setSalePriceInput(existing.salePrice || 0);
        playIntakeBeep(true);
        showToast(
          'warn',
          `لیبل متعلق به «${existing.title}» است. تعداد را بزنید و Enter را فشار دهید.`
        );
        setTimeout(() => {
          qtyRef.current?.focus();
          qtyRef.current?.select();
        }, 30);
        return;
      }

      // 3. Brand new old label -> prepare code and jump straight to Garment Name!
      const existingCodes = new Set([
        ...products.map((p) => p.code.toUpperCase()),
        ...queue.map((q) => q.code.toUpperCase()),
      ]);
      const suggestedCode = deriveShortUnderCode(primaryCode, existingCodes);

      setMatchedExistingProduct(null);
      setBarcodeInput(trimmed);
      setCodeInput(suggestedCode);
      setTitleInput('');
      setQtyInput('1');
      if (!keepPricesForNext) {
        setBuyPriceInput(0);
        setSalePriceInput(0);
      }
      playIntakeBeep(true);
      setTimeout(() => {
        titleRef.current?.focus();
        titleRef.current?.select();
      }, 30);
    },
    [queue, products, keepPricesForNext, showToast]
  );

  const handleBuyPriceChange = (val: number) => {
    setBuyPriceInput(val);
    if (autoMarkupPercent > 0 && val > 0) {
      const computedSale = Math.round((val * (100 + autoMarkupPercent)) / 100 / 1000) * 1000;
      setSalePriceInput(computedSale);
    }
  };

  const resetEntryForm = useCallback(
    (preservePrices: boolean) => {
      setBarcodeInput('');
      setCodeInput('');
      setTitleInput('');
      setQtyInput('1');
      setMatchedExistingProduct(null);
      if (!preservePrices) {
        setBuyPriceInput(0);
        setSalePriceInput(0);
      }
      setTimeout(() => {
        barcodeRef.current?.focus();
      }, 25);
    },
    []
  );

  const handleAddEntryToQueueOrCommit = useCallback(
    (e?: React.FormEvent) => {
      if (e) e.preventDefault();

      const cleanBarcode = sanitizeBarcodeValue(barcodeInput);
      const cleanTitle = titleInput.trim();
      const parsedQty = Math.max(1, parseNumberFromInput(qtyInput) || 1);
      const parsedBuy = Math.max(0, buyPriceInput);
      const parsedSale = Math.max(0, salePriceInput);

      if (!cleanBarcode) {
        playIntakeBeep(false);
        showToast('err', 'ابتدا بارکد یا QR لیبل قدیمی را اسکن یا وارد کنید.');
        barcodeRef.current?.focus();
        return;
      }
      if (!cleanTitle) {
        playIntakeBeep(false);
        showToast('err', 'نام لباس را وارد کنید.');
        titleRef.current?.focus();
        return;
      }

      const cat = resolveCategory();
      const existingCodes = new Set([
        ...products.map((p) => p.code.toUpperCase()),
        ...queue.map((q) => q.code.toUpperCase()),
      ]);
      const finalCode = codeInput.trim() || deriveShortUnderCode(cleanBarcode, existingCodes);

      const newEntry: IntakeQueueItem = {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        barcode: cleanBarcode,
        code: finalCode,
        title: cleanTitle,
        categoryId: matchedExistingProduct?.categoryId || cat.id,
        categoryTitle: matchedExistingProduct?.categoryTitle || cat.title,
        quantity: parsedQty,
        buyPrice: parsedBuy,
        salePrice: parsedSale,
        existingProductId: matchedExistingProduct?.id,
      };

      if (instantInvoiceMode) {
        const created = commitItemsToInventoryAndPurchase([newEntry]);
        if (created) {
          playIntakeBeep(true);
          showToast(
            'ok',
            `کالای «${cleanTitle}» (${toPersianDigits(parsedQty)} عدد) با بارکد «${cleanBarcode}» وارد موجودی انبار شد، فاکتور خرید #${toPersianDigits(
              created.invoiceNumber
            )} ثبت گردید و الان در صندوق قابل فروش است.`
          );
        }
        resetEntryForm(keepPricesForNext);
        return;
      }

      setQueue((prev) => [newEntry, ...prev]);
      setHighlightedQueueId(newEntry.id);
      setTimeout(() => setHighlightedQueueId(null), 1000);
      playIntakeBeep(true);
      showToast(
        'ok',
        `«${cleanTitle}» (${toPersianDigits(parsedQty)} عدد) به لیست پارت اضافه شد — لیبل بعدی را اسکن کنید.`
      );
      resetEntryForm(keepPricesForNext);
    },
    [
      barcodeInput,
      titleInput,
      qtyInput,
      buyPriceInput,
      salePriceInput,
      codeInput,
      matchedExistingProduct,
      resolveCategory,
      products,
      queue,
      instantInvoiceMode,
      commitItemsToInventoryAndPurchase,
      keepPricesForNext,
      resetEntryForm,
      showToast,
    ]
  );

  const handleCommitBatchPurchaseInvoice = useCallback(() => {
    if (queue.length === 0) {
      showToast('warn', 'لیست پارت خالی است. ابتدا چند لیبل اسکن و ثبت کنید.');
      barcodeRef.current?.focus();
      return;
    }
    const created = commitItemsToInventoryAndPurchase(queue);
    if (created) {
      const count = queue.length;
      const totalPieces = queue.reduce((s, it) => s + it.quantity, 0);
      setQueue([]);
      playIntakeBeep(true);
      showToast(
        'ok',
        `${toPersianDigits(count)} مدل (${toPersianDigits(totalPieces)} عدد) در انبار تعریف شد و فاکتور خرید خودکار #${toPersianDigits(
          created.invoiceNumber
        )} با سند حسابداری ثبت گردید.`
      );
      barcodeRef.current?.focus();
    }
  }, [queue, commitItemsToInventoryAndPurchase, showToast]);

  // F9 shortcut to finalize batch purchase invoice
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9' && queue.length > 0 && !showCamera) {
        e.preventDefault();
        handleCommitBatchPurchaseInvoice();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [queue.length, showCamera, handleCommitBatchPurchaseInvoice]);

  const handleQuickAddSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSupplierName.trim()) return;
    const created = addContact({
      name: newSupplierName.trim(),
      type: 'supplier',
      phone: '',
      mobile: newSupplierPhone.trim(),
      creditLimit: 0,
      initialBalance: 0,
      initialBalanceType: 'none',
    });
    setSelectedSupplierId(created.id);
    setNewSupplierName('');
    setNewSupplierPhone('');
    setShowAddSupplier(false);
    showToast('ok', `تامین‌کننده / خریدار «${created.name}» ثبت و انتخاب شد.`);
    barcodeRef.current?.focus();
  };

  // Batch Totals
  const batchStats = useMemo(() => {
    const totalPieces = queue.reduce((s, it) => s + it.quantity, 0);
    const totalBuyValue = queue.reduce((s, it) => s + it.quantity * it.buyPrice, 0);
    const totalSaleValue = queue.reduce((s, it) => s + it.quantity * it.salePrice, 0);
    const expectedProfit = totalSaleValue - totalBuyValue;
    return { totalPieces, totalBuyValue, totalSaleValue, expectedProfit };
  }, [queue]);

  const activeSupplier = contacts.find((c) => c.id === selectedSupplierId);

  return (
    <div className="space-y-4">
      {/* Top Session Setup Bar: Supplier, Category, Markup & Mode */}
      <div className="bg-white border border-[#E5E5DF] rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#171717] flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#0F5C52]" />
              <span>راه‌اندازی سریع با اسکن لیبل‌های قدیمی و ثبت خودکار فاکتور خرید</span>
            </h2>
            <p className="text-xs text-[#5C5C57] mt-0.5">
              لیبل قدیمی را اسکن کنید، نام و تعداد و قیمت را با Enter وارد کنید تا کالا با همان بارکد تعریف و فاکتور خریدش خودکار ثبت شود.
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-[#EFEFEA] rounded-xl gap-1 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setInstantInvoiceMode(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                instantInvoiceMode
                  ? 'bg-white text-[#0F5C52] shadow-2xs ring-1 ring-black/5'
                  : 'text-[#5C5C57] hover:text-[#171717]'
              }`}
            >
              ثبت آنی در انبار و صندوق (پیشنهادی)
            </button>
            <button
              type="button"
              onClick={() => setInstantInvoiceMode(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                !instantInvoiceMode
                  ? 'bg-white text-[#171717] shadow-2xs ring-1 ring-black/5'
                  : 'text-[#5C5C57] hover:text-[#171717]'
              }`}
            >
              صف پارت (چند لیبل با یک فاکتور خرید)
            </button>
          </div>
        </div>

        {queue.length > 0 && (
          <div className="p-3 rounded-xl bg-[#FEF3C7] border border-[#F59E0B]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div className="flex items-start gap-2 text-[#92400E] font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
              <span>
                {toPersianDigits(queue.length)} کالا ({toPersianDigits(batchStats.totalPieces)} عدد) هنوز در صف پیش‌نویس است و به انبار و صندوق فروش اضافه نشده!
              </span>
            </div>
            <button
              type="button"
              onClick={handleCommitBatchPurchaseInvoice}
              className="px-3.5 py-2 rounded-lg bg-[#0F5C52] hover:bg-[#0B463E] text-white font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>همین الان به انبار و صندوق اضافه کن</span>
            </button>
          </div>
        )}

        {/* Sticky Session Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-2 border-t border-[#EFEFEA]">
          {/* Supplier / Buyer Name */}
          <div className="lg:col-span-4 space-y-1">
            <div className="flex items-center justify-between">
              <label className="ledger-label mb-0">نام خریدار / تامین‌کننده (فاکتور خرید)</label>
              <button
                type="button"
                onClick={() => setShowAddSupplier((v) => !v)}
                className="text-[11px] font-semibold text-[#0F5C52] hover:underline flex items-center gap-0.5"
              >
                <UserPlus className="w-3 h-3" />
                <span>{showAddSupplier ? 'بستن' : '+ طرف حساب جدید'}</span>
              </button>
            </div>
            <select
              value={selectedSupplierId}
              onChange={(e) => setSelectedSupplierId(e.target.value)}
              className="ledger-input py-2 text-xs font-semibold"
            >
              {supplierOptions.length === 0 ? (
                <option value="">تامین‌کننده موجودی اولیه (ایجاد خودکار)</option>
              ) : (
                supplierOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.mobile ? ` (${c.mobile})` : ''}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Default Apparel Category */}
          <div className="lg:col-span-2 space-y-1">
            <label className="ledger-label mb-0">گروه پوشاک پیش‌فرض</label>
            <select
              value={defaultCategoryId}
              onChange={(e) => setDefaultCategoryId(e.target.value)}
              className="ledger-input py-2 text-xs"
            >
              {productCategories.length === 0 ? (
                <option value="">پوشاک عمومی</option>
              ) : (
                productCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.title}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Purchase Settlement */}
          <div className="lg:col-span-2 space-y-1">
            <label className="ledger-label mb-0">تسویه فاکتور خرید</label>
            <select
              value={settlementMode}
              onChange={(e) => setSettlementMode(e.target.value as 'credit' | 'cash' | 'bank')}
              className="ledger-input py-2 text-xs"
            >
              <option value="credit">نسیه (بستانکار طرف حساب)</option>
              <option value="cash">نقدی از صندوق</option>
              <option value="bank">واریز از حساب بانکی</option>
            </select>
          </div>

          {/* Invoice Date */}
          <div className="lg:col-span-2 space-y-1">
            <label className="ledger-label mb-0">تاریخ فاکتور خرید</label>
            <input
              type="text"
              dir="ltr"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="ledger-input py-2 text-xs text-center font-mono"
            />
          </div>

          {/* Auto Markup Helper */}
          <div className="lg:col-span-2 space-y-1">
            <label className="ledger-label mb-0 flex items-center gap-1">
              <Percent className="w-3 h-3 text-[#8A8A82]" />
              <span>محاسبه خودکار فروش</span>
            </label>
            <select
              value={autoMarkupPercent}
              onChange={(e) => setAutoMarkupPercent(Number(e.target.value))}
              className="ledger-input py-2 text-xs"
            >
              <option value={0}>دستی (بدون درصد)</option>
              <option value={25}>+۲۵٪ روی قیمت خرید</option>
              <option value={30}>+۳۰٪ روی قیمت خرید</option>
              <option value={40}>+۴۰٪ روی قیمت خرید</option>
              <option value={50}>+۵۰٪ روی قیمت خرید</option>
              <option value={60}>+۶۰٪ روی قیمت خرید</option>
            </select>
          </div>
        </div>

        {/* Inline Quick-Add Supplier Form */}
        {showAddSupplier && (
          <form
            onSubmit={handleQuickAddSupplier}
            className="p-3 bg-[#F7F7F5] border border-[#E5E5DF] rounded-xl flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <input
              type="text"
              value={newSupplierName}
              onChange={(e) => setNewSupplierName(e.target.value)}
              placeholder="نام تامین‌کننده / تولیدی / خریدار..."
              className="ledger-input bg-white py-2 text-xs flex-1"
              autoFocus
            />
            <input
              type="text"
              value={newSupplierPhone}
              onChange={(e) => setNewSupplierPhone(e.target.value)}
              placeholder="شماره تماس (اختیاری)"
              className="ledger-input bg-white py-2 text-xs sm:w-44"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-xl text-xs font-bold whitespace-nowrap transition"
            >
              ثبت و انتخاب
            </button>
          </form>
        )}
      </div>

      {/* Ultra-Fast Keyboard-First Scanner Entry Card */}
      <div className="bg-white border-2 border-[#0F5C52]/25 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#ECF5F3] text-[#0F5C52] flex items-center justify-center">
              <ScanLine className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs sm:text-sm font-bold text-[#171717]">
              فرم اسکن سریع لیبل (فقط با بارکدخوان و کلید Enter)
            </span>
            {matchedExistingProduct && (
              <span className="text-[11px] font-semibold text-[#0F5C52] bg-[#ECF5F3] px-2 py-0.5 rounded-md">
                کالای موجود شناسایی شد: {matchedExistingProduct.title}
              </span>
            )}
          </div>

          <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#5C5C57] cursor-pointer">
            <input
              type="checkbox"
              checked={keepPricesForNext}
              onChange={(e) => setKeepPricesForNext(e.target.checked)}
              className="accent-[#0F5C52]"
            />
            <span>نگه‌داشتن قیمت خرید/فروش برای اسکن بعدی (مناسب رگال هم‌قیمت)</span>
          </label>
        </div>

        <form onSubmit={handleAddEntryToQueueOrCommit} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            {/* 1. Barcode / QR Scan Box */}
            <div className="md:col-span-3 space-y-1">
              <label className="ledger-label mb-0 text-[#0F5C52]">۱. اسکن بارکد / QR لیبل قدیمی *</label>
              <div className="flex gap-1.5">
                <input
                  ref={barcodeRef}
                  type="text"
                  autoFocus={!isTouchDevice()}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  data-kb-enter="native"
                  dir="ltr"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleProcessScannedLabel(barcodeInput);
                    }
                  }}
                  placeholder="اسکن کنید + Enter..."
                  className="ledger-input py-2.5 font-mono font-bold text-xs text-left border-[#0F5C52]/50 bg-[#FBFBF9] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowCamera(true)}
                  title="اسکن با دوربین گوشی یا وب‌کم"
                  className="px-2.5 rounded-xl border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] text-[#0F5C52] transition shrink-0"
                >
                  <Camera className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 2. Garment Title */}
            <div className="md:col-span-3 space-y-1">
              <label className="ledger-label mb-0">۲. نام لباس / کالا *</label>
              <input
                ref={titleRef}
                type="text"
                data-kb-enter="native"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    qtyRef.current?.focus();
                    qtyRef.current?.select();
                  }
                }}
                placeholder="مثال: شلوار جین مام‌فیت مشکی..."
                className="ledger-input py-2.5 text-xs font-semibold"
              />
            </div>

            {/* Under-barcode code */}
            <div className="md:col-span-1 space-y-1">
              <label className="ledger-label mb-0">کد زیر بارکد</label>
              <input
                type="text"
                dir="ltr"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="خودکار"
                className="ledger-input py-2.5 font-mono text-xs text-center"
              />
            </div>

            {/* 3. Quantity */}
            <div className="md:col-span-1 space-y-1">
              <label className="ledger-label mb-0">۳. تعداد *</label>
              <input
                ref={qtyRef}
                type="text"
                inputMode="numeric"
                dir="ltr"
                data-kb-enter="native"
                value={qtyInput}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setQtyInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    buyPriceRef.current?.focus();
                    buyPriceRef.current?.select();
                  }
                }}
                className="ledger-input py-2.5 font-mono font-bold text-xs text-center"
              />
            </div>

            {/* 4. Buy Price */}
            <div className="md:col-span-2 space-y-1">
              <label className="ledger-label mb-0">۴. قیمت خرید ({currency}) *</label>
              <input
                ref={buyPriceRef}
                type="text"
                inputMode="numeric"
                dir="ltr"
                data-kb-enter="native"
                value={buyPriceInput ? formatNumberWithCommas(buyPriceInput) : ''}
                placeholder="۰"
                onFocus={(e) => e.target.select()}
                onChange={(e) => handleBuyPriceChange(parseNumberFromInput(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    salePriceRef.current?.focus();
                    salePriceRef.current?.select();
                  }
                }}
                className="ledger-input py-2.5 font-mono font-bold text-xs text-left"
              />
            </div>

            {/* 5. Sale Price */}
            <div className="md:col-span-2 space-y-1">
              <label className="ledger-label mb-0">۵. قیمت فروش ({currency}) *</label>
              <div className="flex gap-1.5">
                <input
                  ref={salePriceRef}
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  data-kb-enter="native"
                  value={salePriceInput ? formatNumberWithCommas(salePriceInput) : ''}
                  placeholder="۰"
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setSalePriceInput(parseNumberFromInput(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddEntryToQueueOrCommit();
                    }
                  }}
                  className="ledger-input py-2.5 font-mono font-bold text-xs text-left flex-1"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2.5 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-xl text-xs font-bold flex items-center gap-1 whitespace-nowrap transition shrink-0"
                >
                  <PackagePlus className="w-4 h-4" />
                  <span>{instantInvoiceMode ? 'ثبت آنی' : 'افزودن'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8A8A82]">
            <span>
              نکته سرعتی: اگر از یک لباس چند عدد با لیبل یکسان دارید، می‌توانید یا عدد «تعداد» را بزنید یا همان لیبل را چند بار پشت سر هم اسکن کنید تا خودکار +۱ شود.
            </span>
            {barcodeInput && (
              <button
                type="button"
                onClick={() => resetEntryForm(false)}
                className="text-[#5C5C57] hover:text-[#171717] font-semibold flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>پاک کردن فرم فعلی</span>
              </button>
            )}
          </div>
        </form>

        {notice && (
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              notice.type === 'ok'
                ? 'bg-[#ECF5F3] border-[#C6E2DC] text-[#0F5C52]'
                : notice.type === 'warn'
                ? 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
            }`}
          >
            {notice.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}
      </div>

      {/* Active Batch Queue Table (for Batch Mode) */}
      {!instantInvoiceMode && (
        <div className="bg-white border border-[#E5E5DF] rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#EFEFEA] bg-[#FBFBF9] flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <Layers className="w-4 h-4 text-[#0F5C52]" />
              <span className="text-xs sm:text-sm font-bold text-[#171717]">
                صف پارت آماده صدور فاکتور خرید
              </span>
              <span className="text-xs text-[#5C5C57] tabular-nums">
                ({toPersianDigits(queue.length)} مدل · {toPersianDigits(batchStats.totalPieces)} عدد · تامین‌کننده:{' '}
                <strong className="text-[#171717]">{activeSupplier?.name || 'خودکار'}</strong>)
              </span>
            </div>

            <div className="flex items-center gap-2">
              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={() => setQueue([])}
                  className="px-3 py-1.5 rounded-xl border border-[#E5E5DF] text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] transition whitespace-nowrap"
                >
                  پاک کردن لیست
                </button>
              )}
              <button
                type="button"
                disabled={queue.length === 0}
                onClick={handleCommitBatchPurchaseInvoice}
                className="px-4 py-2 rounded-xl bg-[#0F5C52] hover:bg-[#0B463E] disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
              >
                <FileCheck2 className="w-4 h-4" />
                <span>ثبت کالاها و صدور خودکار فاکتور خرید (F9)</span>
              </button>
            </div>
          </div>

          {queue.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-1.5">
              <ScanLine className="w-8 h-8 text-[#D4D4CC] mx-auto" />
              <div className="text-sm font-semibold text-[#5C5C57]">
                آماده اسکن اولین لیبل قدیمی فروشگاه
              </div>
              <p className="text-xs text-[#8A8A82]">
                اقلام این لیست به‌صورت خودکار در مرورگر ذخیره می‌شوند تا حتی با بستن صفحه هیچ اطلاعاتی از بین نرود.
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-[#F7F7F5] text-[#5C5C57] border-b border-[#EFEFEA]">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold w-10 text-center">#</th>
                      <th className="py-2.5 px-3 font-semibold">بارکد و کد زیر بارکد</th>
                      <th className="py-2.5 px-3 font-semibold">نام لباس</th>
                      <th className="py-2.5 px-3 font-semibold text-center w-32">تعداد</th>
                      <th className="py-2.5 px-3 font-semibold text-left w-32">قیمت خرید</th>
                      <th className="py-2.5 px-3 font-semibold text-left w-32">قیمت فروش</th>
                      <th className="py-2.5 px-3 font-semibold text-left w-32">جمع خرید</th>
                      <th className="py-2.5 px-2 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEFEA] tabular-nums">
                    {queue.map((item, idx) => {
                      const isHighlighted = item.id === highlightedQueueId;
                      return (
                        <tr
                          key={item.id}
                          className={`transition-colors ${
                            isHighlighted ? 'bg-[#ECF5F3]' : 'hover:bg-[#FBFBF9]'
                          }`}
                        >
                          <td className="py-2.5 px-3 text-center text-[#8A8A82] font-mono">
                            {toPersianDigits(queue.length - idx)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-mono font-bold text-[#171717]" dir="ltr">
                              {item.barcode}
                            </div>
                            <div className="text-[10.5px] text-[#8A8A82] font-mono">
                              کد زیر بارکد: {item.code}
                              {item.existingProductId ? ' · کالای موجود' : ' · تعریف جدید'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              value={item.title}
                              onChange={(e) =>
                                setQueue((prev) =>
                                  prev.map((q) =>
                                    q.id === item.id ? { ...q, title: e.target.value } : q
                                  )
                                )
                              }
                              className="w-full min-w-[160px] bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-[#0F5C52] rounded-lg px-2 py-1 font-semibold text-[#171717] outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setQueue((prev) =>
                                    prev
                                      .map((q) =>
                                        q.id === item.id ? { ...q, quantity: q.quantity - 1 } : q
                                      )
                                      .filter((q) => q.quantity > 0)
                                  )
                                }
                                className="w-7 h-7 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] flex items-center justify-center"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                min={1}
                                value={item.quantity}
                                onChange={(e) => {
                                  const next = Math.max(1, Number(e.target.value) || 1);
                                  setQueue((prev) =>
                                    prev.map((q) =>
                                      q.id === item.id ? { ...q, quantity: next } : q
                                    )
                                  );
                                }}
                                className="w-14 text-center py-1 rounded-lg border border-[#E5E5DF] bg-white font-mono font-bold text-xs"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setQueue((prev) =>
                                    prev.map((q) =>
                                      q.id === item.id ? { ...q, quantity: q.quantity + 1 } : q
                                    )
                                  )
                                }
                                className="w-7 h-7 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] flex items-center justify-center"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-left">
                            <input
                              type="text"
                              inputMode="numeric"
                              dir="ltr"
                              value={formatNumberWithCommas(item.buyPrice)}
                              onChange={(e) => {
                                const val = parseNumberFromInput(e.target.value);
                                setQueue((prev) =>
                                  prev.map((q) =>
                                    q.id === item.id ? { ...q, buyPrice: val } : q
                                  )
                                );
                              }}
                              className="w-28 text-left font-mono text-xs px-2 py-1 rounded-lg border border-[#E5E5DF] bg-white focus:border-[#0F5C52] outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-left">
                            <input
                              type="text"
                              inputMode="numeric"
                              dir="ltr"
                              value={formatNumberWithCommas(item.salePrice)}
                              onChange={(e) => {
                                const val = parseNumberFromInput(e.target.value);
                                setQueue((prev) =>
                                  prev.map((q) =>
                                    q.id === item.id ? { ...q, salePrice: val } : q
                                  )
                                );
                              }}
                              className="w-28 text-left font-mono text-xs font-bold text-[#0F5C52] px-2 py-1 rounded-lg border border-[#E5E5DF] bg-white focus:border-[#0F5C52] outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-left font-mono font-bold text-[#171717] whitespace-nowrap">
                            {formatCurrency(item.quantity * item.buyPrice, '')}
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setQueue((prev) => prev.filter((q) => q.id !== item.id))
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

              {/* Totals Strip */}
              <div className="px-4 py-3 bg-[#FBFBF9] border-t border-[#EFEFEA] grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
                <div>
                  <span className="text-[#8A8A82] block text-[11px]">جمع تعداد این پارت</span>
                  <span className="font-bold text-[#171717] text-sm">
                    {toPersianDigits(batchStats.totalPieces)} عدد ({toPersianDigits(queue.length)} مدل)
                  </span>
                </div>
                <div>
                  <span className="text-[#8A8A82] block text-[11px]">جمع کل فاکتور خرید</span>
                  <span className="font-bold text-[#171717] text-sm">
                    {formatCurrency(batchStats.totalBuyValue, currency)}
                  </span>
                </div>
                <div>
                  <span className="text-[#8A8A82] block text-[11px]">ارزش فروش کل این پارت</span>
                  <span className="font-bold text-[#0F5C52] text-sm">
                    {formatCurrency(batchStats.totalSaleValue, currency)}
                  </span>
                </div>
                <div>
                  <span className="text-[#8A8A82] block text-[11px]">سود ناخالص برآوردی</span>
                  <span className="font-bold text-[#0F5C52] text-sm">
                    {formatCurrency(batchStats.expectedProfit, currency)}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Session Completed Purchase Invoices Log */}
      {sessionHistory.length > 0 && (
        <div className="bg-white border border-[#E5E5DF] rounded-2xl p-4 space-y-2.5">
          <div className="text-xs font-bold text-[#171717] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#0F5C52]" />
            <span>فاکتورهای خرید ثبت‌شده در این جلسه ({toPersianDigits(sessionHistory.length)})</span>
          </div>
          <div className="divide-y divide-[#EFEFEA] border border-[#EFEFEA] rounded-xl text-xs tabular-nums">
            {sessionHistory.map((rec) => {
              const liveInv = invoices.find((i) => i.id === rec.invoiceId);
              return (
                <div
                  key={rec.invoiceId}
                  className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-[#0F5C52]">
                      فاکتور خرید #{toPersianDigits(liveInv?.invoiceNumber ?? rec.invoiceNumber)}
                    </span>
                    <span className="text-[#8A8A82]">·</span>
                    <span className="font-semibold text-[#171717]">
                      {liveInv?.contactName || rec.supplierName}
                    </span>
                    <span className="text-[#8A8A82]">·</span>
                    <span className="text-[#5C5C57]">
                      {toPersianDigits(liveInv?.items.length ?? rec.itemCount)} مدل ({toPersianDigits(rec.totalQty)} عدد)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#171717]">
                      {formatCurrency(liveInv?.grandTotal ?? rec.grandTotal, currency)}
                    </span>
                    <span className="text-[11px] text-[#8A8A82] font-mono">{rec.timeLabel}</span>
                    {confirmDeleteInvoiceId === rec.invoiceId ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (deleteInvoice(rec.invoiceId)) {
                              setSessionHistory((prev) =>
                                prev.filter((item) => item.invoiceId !== rec.invoiceId)
                              );
                              setNotice({
                                type: 'ok',
                                text: `فاکتور خرید #${toPersianDigits(rec.invoiceNumber)} حذف و موجودی اصلاح شد.`,
                              });
                            }
                            setConfirmDeleteInvoiceId(null);
                          }}
                          className="px-2 py-1 bg-[#B91C1C] text-white rounded-md text-[10px] font-bold"
                        >
                          حذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteInvoiceId(null)}
                          className="px-2 py-1 bg-[#EFEFEA] text-[#171717] rounded-md text-[10px] font-semibold"
                        >
                          لغو
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        {liveInv && (
                          <button
                            type="button"
                            onClick={() => setEditingInvoice(liveInv)}
                            title="ویرایش فاکتور خرید"
                            className="p-1.5 text-[#5C5C57] hover:text-[#171717] hover:bg-[#F2F2EE] rounded-lg transition"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteInvoiceId(rec.invoiceId)}
                          title="حذف فاکتور خرید"
                          className="p-1.5 text-[#8A8A82] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showCamera && (
        <BarcodeCameraScannerModal
          title="اسکن لیبل قدیمی با دوربین"
          subtitle="بارکد یا کد QR روی اتیکت قدیمی لباس را مقابل دوربین بگیرید"
          onScan={(code) => {
            setShowCamera(false);
            handleProcessScannedLabel(code);
          }}
          onClose={() => setShowCamera(false)}
        />
      )}
      {editingInvoice && (
        <InvoiceModal
          initialType={editingInvoice.type}
          skipTypeSelector
          invoiceToEdit={editingInvoice}
          onClose={() => setEditingInvoice(null)}
        />
      )}
    </div>
  );
};
