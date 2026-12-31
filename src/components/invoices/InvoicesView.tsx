import React, { useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useAuth } from '../../context/AuthContext';
import { Invoice, InvoiceType } from '../../types/accounting';
import { formatCurrency } from '../../utils/dateUtils';
import { formatInvoiceSeriesCode } from '../../utils/sequenceUtils';
import { InvoicePrintModal } from './InvoicePrintModal';
import { InvoiceModal } from './InvoiceModal';
import { ThermalReceiptPrintModal } from '../pos/ThermalReceiptPrintModal';
import { GarmentBarcodeTagPrinter, TagPrintQueueItem } from '../store/GarmentBarcodeTagPrinter';
import { PinchZoomReportWrapper } from '../common/PinchZoomReportWrapper';
import {
  Plus,
  Search,
  Printer,
  Edit2,
  Trash2,
  Barcode,
  Receipt,
  ShoppingBag,
  PackagePlus,
  Lock,
} from 'lucide-react';

interface InvoicesViewProps {
  initialFilter?: InvoiceType | 'all';
}

type InvoiceLedgerSection = 'sales' | 'purchase';

export const InvoicesView: React.FC<InvoicesViewProps> = ({ initialFilter = 'sales' }) => {
  const { invoices, deleteInvoice, settings } = useAccounting();
  const { currentUser, hasUsers, hasPermission } = useAuth();
  const canViewBuyPrice = !hasUsers || currentUser?.role === 'admin' || hasPermission('canViewBuyPrice');

  const [section, setSection] = useState<InvoiceLedgerSection>(() =>
    initialFilter === 'purchase' || initialFilter === 'purchase_return' ? 'purchase' : 'sales'
  );
  const [subFilter, setSubFilter] = useState<'main' | 'return' | 'both'>(() =>
    initialFilter === 'sales_return' || initialFilter === 'purchase_return' ? 'return' : 'main'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedInvoiceForPrint, setSelectedInvoiceForPrint] = useState<Invoice | null>(null);
  const [selectedThermalInvoice, setSelectedThermalInvoice] = useState<Invoice | null>(null);
  const [tagPrintItems, setTagPrintItems] = useState<TagPrintQueueItem[] | null>(null);
  const [selectedInvoiceForEdit, setSelectedInvoiceForEdit] = useState<Invoice | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [modalDefaultType, setModalDefaultType] = useState<InvoiceType>('sales');
  const [skipTypeSelector, setSkipTypeSelector] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const salesInvoices = invoices.filter((i) => i.type === 'sales');
  const salesReturnInvoices = invoices.filter((i) => i.type === 'sales_return');
  const purchaseInvoices = invoices.filter((i) => i.type === 'purchase');
  const purchaseReturnInvoices = invoices.filter((i) => i.type === 'purchase_return');

  const isPurchaseSection = section === 'purchase';
  const mainType: InvoiceType = isPurchaseSection ? 'purchase' : 'sales';
  const returnType: InvoiceType = isPurchaseSection ? 'purchase_return' : 'sales_return';

  // Filter strictly within the active separated list (Sales vs Purchases)
  const filteredInvoices = invoices.filter((inv) => {
    const matchSection =
      subFilter === 'main'
        ? inv.type === mainType
        : subFilter === 'return'
        ? inv.type === returnType
        : inv.type === mainType || inv.type === returnType;

    const q = searchQuery.trim();
    const seriesCode = formatInvoiceSeriesCode(inv.type, inv.invoiceNumber);
    const matchSearch =
      q === '' ||
      inv.invoiceNumber.toString().includes(q) ||
      seriesCode.includes(q) ||
      inv.contactName.includes(q) ||
      (inv.notes && inv.notes.includes(q));
    return matchSection && matchSearch;
  });

  // Calculate dedicated summary metrics per separated list
  const totalSales = salesInvoices.reduce((sum, i) => sum + i.grandTotal, 0);
  const totalSalesReturns = salesReturnInvoices.reduce((sum, i) => sum + i.grandTotal, 0);
  const netSales = Math.max(0, totalSales - totalSalesReturns);

  const totalPurchases = purchaseInvoices.reduce((sum, i) => sum + i.grandTotal, 0);
  const totalPurchaseReturns = purchaseReturnInvoices.reduce((sum, i) => sum + i.grandTotal, 0);
  const netPurchases = Math.max(0, totalPurchases - totalPurchaseReturns);

  const handleOpenCreate = (type: InvoiceType = mainType, skipSelector = true) => {
    setModalDefaultType(type);
    setSkipTypeSelector(skipSelector);
    setSelectedInvoiceForEdit(null);
    setShowCreateModal(true);
  };

  const handleDelete = (id: string) => {
    deleteInvoice(id);
    setConfirmDeleteId(null);
  };

  return (
    <div className="space-y-3 animate-in fade-in duration-150">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-[#171717] tracking-tight">
            {isPurchaseSection ? 'لیست فاکتورهای خرید (سری خ)' : 'لیست فاکتورهای فروش (سری ف)'}
          </h1>
          <p className="text-[11px] text-[#5C5C57]">
            {isPurchaseSection
              ? 'شماره‌گذاری و بایگانی مستقل فاکتورهای خرید از تامین‌کنندگان و مرجوعی خرید'
              : 'شماره‌گذاری و بایگانی مستقل فاکتورهای فروش به مشتریان و مرجوعی فروش'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isPurchaseSection ? (
            <>
              <button
                onClick={() => handleOpenCreate('sales', true)}
                id="btn-new-sales-invoice"
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-lg text-xs font-semibold transition whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>ثبت فاکتور فروش جدید</span>
              </button>
              <button
                onClick={() => handleOpenCreate('sales_return', true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-[#FEF2F2] text-[#B91C1C] border border-[#E5E5DF] rounded-lg text-xs font-semibold transition whitespace-nowrap"
              >
                <span>مرجوعی فروش</span>
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => handleOpenCreate('purchase', true)}
                id="btn-new-purchase-invoice"
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#B45309] hover:bg-[#92400E] text-white rounded-lg text-xs font-semibold transition whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>ثبت فاکتور خرید جدید</span>
              </button>
              <button
                onClick={() => handleOpenCreate('purchase_return', true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-[#FBFBF9] text-[#5C5C57] border border-[#E5E5DF] rounded-lg text-xs font-semibold transition whitespace-nowrap"
              >
                <span>مرجوعی خرید</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Primary Separated Lists Switcher: Sales List vs Purchases List */}
      <div className="grid grid-cols-2 gap-2 bg-white p-1.5 rounded-xl border border-[#E5E5DF]">
        <button
          type="button"
          onClick={() => {
            setSection('sales');
            setSubFilter('main');
          }}
          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-xs font-bold transition ${
            !isPurchaseSection
              ? 'bg-[#0F5C52] text-white shadow-xs'
              : 'bg-[#FBFBF9] text-[#5C5C57] hover:text-[#171717] hover:bg-[#F2F2EE]'
          }`}
        >
          <span className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span>لیست فاکتورهای فروش</span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-md font-mono text-[11px] tabular-nums ${
              !isPurchaseSection ? 'bg-white/20 text-white' : 'bg-white text-[#0F5C52] border border-[#E5E5DF]'
            }`}
          >
            ف ({salesInvoices.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSection('purchase');
            setSubFilter('main');
          }}
          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-xs font-bold transition ${
            isPurchaseSection
              ? 'bg-[#B45309] text-white shadow-xs'
              : 'bg-[#FBFBF9] text-[#5C5C57] hover:text-[#171717] hover:bg-[#F2F2EE]'
          }`}
        >
          <span className="flex items-center gap-2">
            <PackagePlus className="w-4 h-4 shrink-0" />
            <span>لیست فاکتورهای خرید</span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-md font-mono text-[11px] tabular-nums ${
              isPurchaseSection ? 'bg-white/20 text-white' : 'bg-white text-[#B45309] border border-[#E5E5DF]'
            }`}
          >
            خ ({purchaseInvoices.length})
          </span>
        </button>
      </div>

      {/* Dedicated KPI Strip for the Active Section */}
      {!isPurchaseSection ? (
        <div className="bg-white rounded-xl border border-[#E5E5DF] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-[#EFEFEA]">
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-[#5C5C57]">جمع کل فروش</div>
            <div className="text-sm sm:text-base font-bold text-[#15803D] font-mono tabular-nums mt-0.5">
              {formatCurrency(totalSales, settings.currency)}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-[#5C5C57]">مرجوعی از فروش</div>
            <div className="text-sm sm:text-base font-bold text-[#B91C1C] font-mono tabular-nums mt-0.5">
              {formatCurrency(totalSalesReturns, settings.currency)}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-[#5C5C57]">فروش خالص</div>
            <div className="text-sm sm:text-base font-bold text-[#0F5C52] font-mono tabular-nums mt-0.5">
              {formatCurrency(netSales, settings.currency)}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-[#5C5C57]">تعداد فاکتورهای فروش</div>
            <div className="text-sm sm:text-base font-bold text-[#171717] font-mono tabular-nums mt-0.5">
              {salesInvoices.length} فقره{' '}
              <span className="text-[11px] font-sans font-normal text-[#8A8A82]">
                ({salesReturnInvoices.length} مرجوعی)
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-[#E5E5DF] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-[#EFEFEA]">
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-[#5C5C57]">جمع کل خرید</div>
            <div className="text-sm sm:text-base font-bold text-[#B45309] font-mono tabular-nums mt-0.5">
              {canViewBuyPrice ? formatCurrency(totalPurchases, settings.currency) : 'محدود'}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-[#5C5C57]">مرجوعی از خرید</div>
            <div className="text-sm sm:text-base font-bold text-[#5C5C57] font-mono tabular-nums mt-0.5">
              {canViewBuyPrice ? formatCurrency(totalPurchaseReturns, settings.currency) : 'محدود'}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-[#5C5C57]">خرید خالص</div>
            <div className="text-sm sm:text-base font-bold text-[#171717] font-mono tabular-nums mt-0.5">
              {canViewBuyPrice ? formatCurrency(netPurchases, settings.currency) : 'محدود'}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-[#5C5C57]">تعداد فاکتورهای خرید</div>
            <div className="text-sm sm:text-base font-bold text-[#171717] font-mono tabular-nums mt-0.5">
              {purchaseInvoices.length} فقره{' '}
              <span className="text-[11px] font-sans font-normal text-[#8A8A82]">
                ({purchaseReturnInvoices.length} مرجوعی)
              </span>
            </div>
          </div>
        </div>
      )}

      {isPurchaseSection && !canViewBuyPrice && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-[11px] text-amber-900">
          <Lock className="w-3.5 h-3.5 shrink-0 text-amber-700" />
          <span>مبالغ و فی خرید فقط برای مدیر یا کاربران دارای مجوز مشاهده فی خرید نمایش داده می‌شود.</span>
        </div>
      )}

      {/* Ledger Surface: Sub-tabs, Search, and Table */}
      <div className="bg-white rounded-xl border border-[#E5E5DF] overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 sm:p-4 border-b border-[#EFEFEA]">
          {/* Sub-filter strictly within Sales OR within Purchases */}
          <div className="inline-flex items-center p-1 bg-[#EFEFEA] rounded-xl gap-0.5 overflow-x-auto max-w-full">
            {[
              {
                id: 'main' as const,
                label: isPurchaseSection ? 'فاکتورهای خرید' : 'فاکتورهای فروش',
                count: isPurchaseSection ? purchaseInvoices.length : salesInvoices.length,
              },
              {
                id: 'return' as const,
                label: isPurchaseSection ? 'مرجوعی خرید' : 'مرجوعی فروش',
                count: isPurchaseSection ? purchaseReturnInvoices.length : salesReturnInvoices.length,
              },
              {
                id: 'both' as const,
                label: isPurchaseSection ? 'همه خریدها و مرجوعی' : 'همه فروش‌ها و مرجوعی',
                count: isPurchaseSection
                  ? purchaseInvoices.length + purchaseReturnInvoices.length
                  : salesInvoices.length + salesReturnInvoices.length,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSubFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap ${
                  subFilter === tab.id
                    ? 'bg-white text-[#171717] shadow-xs'
                    : 'text-[#5C5C57] hover:text-[#171717]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] text-[#8A8A82] tabular-nums">
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[#8A8A82] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isPurchaseSection
                  ? 'جستجوی شماره خرید (مثلاً خ-1) یا تامین‌کننده...'
                  : 'جستجوی شماره فروش (مثلاً ف-1) یا مشتری...'
              }
              className="w-full pl-3 pr-9 py-2 text-xs bg-[#F7F7F5] border border-[#E5E5DF] rounded-xl outline-hidden focus:bg-white focus:border-[#0F5C52] transition"
            />
          </div>
        </div>

        {/* Invoices Table */}
        <PinchZoomReportWrapper contentMinWidth={780}>
          <table className="w-full text-right text-xs">
            <thead className="bg-[#FBFBF9] text-[#5C5C57] font-semibold border-b border-[#EFEFEA]">
              <tr>
                <th className="py-3 px-4 font-mono">
                  {isPurchaseSection ? 'شماره خرید' : 'شماره فروش'}
                </th>
                <th className="py-3 px-4">نوع</th>
                <th className="py-3 px-4">{isPurchaseSection ? 'تامین‌کننده' : 'مشتری'}</th>
                <th className="py-3 px-4">تاریخ</th>
                <th className="py-3 px-4 text-left">مبلغ کل ({settings.currency})</th>
                <th className="py-3 px-4">وضعیت تسویه</th>
                <th className="py-3 px-4 text-center">سند</th>
                <th className="py-3 px-4 text-center w-28">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFEA]">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#8A8A82]">
                    {isPurchaseSection
                      ? 'هنوز فاکتور خریدی با این مشخصات ثبت نشده است.'
                      : 'هنوز فاکتور فروشی با این مشخصات ثبت نشده است.'}
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => {
                  const typeLabel =
                    inv.type === 'sales'
                      ? 'فروش'
                      : inv.type === 'purchase'
                      ? 'خرید'
                      : inv.type === 'sales_return'
                      ? 'مرجوعی فروش'
                      : 'مرجوعی خرید';

                  const typeTone =
                    inv.type === 'sales'
                      ? 'text-[#0F5C52]'
                      : inv.type === 'purchase'
                      ? 'text-[#B45309]'
                      : inv.type === 'sales_return'
                      ? 'text-[#B91C1C]'
                      : 'text-[#5C5C57]';

                  const isPurchaseRow = inv.type === 'purchase' || inv.type === 'purchase_return';
                  const maskAmount = isPurchaseRow && !canViewBuyPrice;
                  const torobPayAmount = Number(inv.settlement.torobPayAmount) || 0;
                  const isFullyPaid = inv.settlement.creditAmount === 0 && torobPayAmount === 0;
                  const purchaseTagQueue: TagPrintQueueItem[] =
                    inv.type === 'purchase'
                      ? inv.items
                          .filter((it) => it.productId && it.quantity > 0)
                          .map((it) => ({
                            productId: it.productId,
                            quantity: Math.min(200, Math.max(1, Math.round(it.quantity))),
                          }))
                      : [];

                  return (
                    <tr key={inv.id} className="hover:bg-[#FBFBF9] transition">
                      <td className="py-3 px-4 font-mono font-bold text-[#171717] tabular-nums">
                        <div className="inline-flex items-center gap-1">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold ${
                              isPurchaseRow
                                ? 'bg-amber-50 text-[#B45309] border border-amber-200'
                                : 'bg-[#ECF5F3] text-[#0F5C52] border border-[#C6E2DC]'
                            }`}
                          >
                            {formatInvoiceSeriesCode(inv.type, inv.invoiceNumber)}
                          </span>
                        </div>
                        {inv.cashierName && (
                          <div className="text-[10px] font-sans font-medium text-[#0F5C52] mt-0.5">
                            فروشنده: {inv.cashierName}
                          </div>
                        )}
                      </td>
                      <td className={`py-3 px-4 font-semibold ${typeTone}`}>{typeLabel}</td>
                      <td className="py-3 px-4 font-medium text-[#171717]">{inv.contactName}</td>
                      <td className="py-3 px-4 font-mono text-[#5C5C57] tabular-nums">{inv.date}</td>
                      <td className="py-3 px-4 font-mono font-bold text-[#171717] text-left tabular-nums">
                        {maskAmount ? 'محدود' : formatCurrency(inv.grandTotal, settings.currency)}
                      </td>
                      <td className="py-3 px-4">
                        {maskAmount ? (
                          <span className="text-[11px] text-[#8A8A82]">محدود</span>
                        ) : isFullyPaid ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#15803D]">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#15803D]" />
                            تسویه کامل
                          </span>
                        ) : (
                          <div className="flex flex-col gap-0.5 tabular-nums">
                            {torobPayAmount > 0 && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#6D28D9]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#6D28D9]" />
                                ترب‌پی ({formatCurrency(torobPayAmount, settings.currency)})
                              </span>
                            )}
                            {inv.settlement.creditAmount > 0 && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#B45309]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#B45309]" />
                                نسیه ({formatCurrency(inv.settlement.creditAmount, settings.currency)})
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-[11px] text-[#5C5C57] tabular-nums">
                        {inv.voucherId ? `#${inv.voucherId.replace('vch-', '')}` : '—'}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {confirmDeleteId === inv.id ? (
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDelete(inv.id)}
                              className="px-2 py-1 bg-[#B91C1C] text-white rounded-md text-[10px] font-bold"
                            >
                              حذف
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 bg-[#EFEFEA] text-[#171717] rounded-md text-[10px] font-semibold"
                            >
                              لغو
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-1">
                            {purchaseTagQueue.length > 0 && (
                              <button
                                onClick={() => setTagPrintItems(purchaseTagQueue)}
                                title="چاپ اتیکت بارکد و قیمت اقلام این فاکتور خرید"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[#0F5C52] bg-[#ECF5F3] hover:bg-[#DDF0EC] rounded-lg transition text-[10px] font-bold whitespace-nowrap"
                              >
                                <Barcode className="w-3.5 h-3.5" />
                                <span>اتیکت</span>
                              </button>
                            )}
                            {(inv.type === 'sales' || inv.type === 'sales_return') && (
                              <button
                                onClick={() => setSelectedThermalInvoice(inv)}
                                title="چاپ فیش حرارتی ۸۰ میلی‌متری"
                                className="p-1.5 text-[#0F5C52] hover:bg-[#ECF5F3] rounded-lg transition"
                              >
                                <Receipt className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              onClick={() => setSelectedInvoiceForPrint(inv)}
                              title="چاپ فاکتور رسمی A4"
                              className="p-1.5 text-[#5C5C57] hover:text-[#0F5C52] hover:bg-[#ECF5F3] rounded-lg transition"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => {
                                setSelectedInvoiceForEdit(inv);
                                setShowCreateModal(true);
                              }}
                              title="ویرایش فاکتور"
                              className="p-1.5 text-[#5C5C57] hover:text-[#171717] hover:bg-[#F2F2EE] rounded-lg transition"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setConfirmDeleteId(inv.id)}
                              title="حذف فاکتور"
                              className="p-1.5 text-[#5C5C57] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </PinchZoomReportWrapper>
      </div>

      {/* Invoice Modal for Create / Edit */}
      {showCreateModal && (
        <InvoiceModal
          initialType={modalDefaultType}
          skipTypeSelector={skipTypeSelector}
          invoiceToEdit={selectedInvoiceForEdit}
          onClose={() => {
            setShowCreateModal(false);
            setSelectedInvoiceForEdit(null);
            setSkipTypeSelector(false);
          }}
          onSavedAndPrint={(inv) => {
            if (inv.type === 'purchase') {
              const items = inv.items
                .filter((it) => it.productId && it.quantity > 0)
                .map((it) => ({
                  productId: it.productId,
                  quantity: Math.min(200, Math.max(1, Math.round(it.quantity))),
                }));
              if (items.length > 0) {
                setTagPrintItems(items);
                return;
              }
            }
            setSelectedInvoiceForPrint(inv);
          }}
        />
      )}

      {/* Official Print Modal */}
      {selectedInvoiceForPrint && (
        <InvoicePrintModal
          invoice={selectedInvoiceForPrint}
          onClose={() => setSelectedInvoiceForPrint(null)}
        />
      )}

      {/* 80mm Thermal Receipt Print Modal */}
      {selectedThermalInvoice && (
        <ThermalReceiptPrintModal
          invoice={selectedThermalInvoice}
          settings={settings}
          onClose={() => setSelectedThermalInvoice(null)}
        />
      )}

      {/* Garment Barcode Tag Printer Modal (Batch from Supplier Purchase Invoice) */}
      {tagPrintItems && (
        <GarmentBarcodeTagPrinter
          initialItems={tagPrintItems}
          isModal
          onClose={() => setTagPrintItems(null)}
        />
      )}
    </div>
  );
};
