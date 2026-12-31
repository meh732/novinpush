import React, { useMemo, useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, toPersianDigits } from '../../utils/dateUtils';
import { calculateProductCardex } from '../../utils/financialCalculations';
import { matchesProductQuery } from '../../utils/productSearch';
import { ProductCardexModal } from '../products/ProductCardexModal';
import {
  FileSpreadsheet,
  Search,
  Printer,
  AlertTriangle,
  Package,
  Lock,
} from 'lucide-react';

type MovementFilter = 'all' | 'in' | 'out' | 'adjustment';

export const RetailProductCardexView: React.FC = () => {
  const { products, invoices, settings } = useAccounting();
  const { currentUser, hasUsers, hasPermission } = useAuth();
  const canViewBuyPrice = !hasUsers || currentUser?.role === 'admin' || hasPermission('canViewBuyPrice');
  const currency = settings.currency || 'تومان';
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || '');
  const [search, setSearch] = useState('');
  const [movementFilter, setMovementFilter] = useState<MovementFilter>('all');
  const [showPrintModal, setShowPrintModal] = useState(false);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => matchesProductQuery(p, search));
  }, [products, search]);

  const activeProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || filteredProducts[0] || null,
    [products, filteredProducts, selectedProductId]
  );

  // Powered by the exact accounting Cardex engine (includes initialStock, invoices, returns, stockAdjustments, weighted average cost & running balance)
  const cardex = useMemo(() => {
    if (!activeProduct) return null;
    return calculateProductCardex(activeProduct, invoices);
  }, [activeProduct, invoices]);

  const visibleRows = useMemo(() => {
    if (!cardex) return [];
    return cardex.rows.filter((r) => {
      if (movementFilter === 'in') return r.inQuantity > 0 && !r.id.startsWith('adj-');
      if (movementFilter === 'out') return r.outQuantity > 0 && !r.id.startsWith('adj-');
      if (movementFilter === 'adjustment') return r.id.startsWith('adj-');
      return true;
    });
  }, [cardex, movementFilter]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Sidebar: Searchable Product Selector */}
      <div className="lg:col-span-4 bg-white border border-[#E5E5DF] rounded-2xl p-3.5 space-y-3">
        <div className="flex items-center justify-between text-xs font-bold text-[#171717]">
          <span className="flex items-center gap-1.5">
            <Package className="w-4 h-4 text-[#0F5C52]" />
            <span>کالاهای فروشگاه</span>
          </span>
          <span className="text-[11px] font-normal text-[#8A8A82] tabular-nums">
            {toPersianDigits(filteredProducts.length)} مورد
          </span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#8A8A82] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو با نام، بارکد یا کد زیر بارکد..."
            className="ledger-input pr-9 pl-3 py-2 text-xs"
          />
        </div>

        <div className="max-h-[520px] overflow-y-auto divide-y divide-[#EFEFEA] border border-[#EFEFEA] rounded-xl">
          {filteredProducts.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#8A8A82]">
              کالایی با این جستجو یافت نشد.
            </div>
          ) : (
            filteredProducts.map((p) => {
              const selected = activeProduct?.id === p.id;
              const isLowStock = p.stockQuantity <= (p.reorderPoint || 0);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedProductId(p.id);
                    setMovementFilter('all');
                  }}
                  className={`w-full text-right p-3 transition flex items-center justify-between gap-2 ${
                    selected ? 'bg-[#ECF5F3]' : 'hover:bg-[#FBFBF9]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#171717] truncate flex items-center gap-1.5">
                      <span className="truncate">{p.title}</span>
                      {isLowStock && (
                        <AlertTriangle className="w-3 h-3 text-[#D97706] shrink-0" />
                      )}
                    </div>
                    <div className="text-[10.5px] text-[#8A8A82] font-mono mt-0.5 truncate" dir="ltr">
                      {p.barcode || p.code}
                    </div>
                  </div>
                  <div className="text-left shrink-0 tabular-nums">
                    <div
                      className={`text-xs font-mono font-bold ${
                        p.stockQuantity <= 0
                          ? 'text-[#B91C1C]'
                          : isLowStock
                          ? 'text-[#D97706]'
                          : 'text-[#0F5C52]'
                      }`}
                    >
                      {toPersianDigits(p.stockQuantity)} {p.unit}
                    </div>
                    <div className="text-[10px] text-[#8A8A82]">
                      {formatCurrency(p.salePrice, '')}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Workspace: Detailed Cardex & Running Balance */}
      <div className="lg:col-span-8 bg-white border border-[#E5E5DF] rounded-2xl overflow-hidden flex flex-col">
        {activeProduct && cardex ? (
          <>
            {/* Header */}
            <div className="p-4 border-b border-[#EFEFEA] bg-[#FBFBF9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-[#171717] flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-[#0F5C52] shrink-0" />
                  <span className="truncate">کاردکس کامل: {activeProduct.title}</span>
                </h3>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#5C5C57] mt-1 tabular-nums">
                  <span>
                    بارکد: <strong className="font-mono text-[#171717]">{activeProduct.barcode || '—'}</strong>
                  </span>
                  <span>
                    کد: <strong className="font-mono text-[#171717]">{activeProduct.code}</strong>
                  </span>
                  {canViewBuyPrice && (
                    <span>
                      خرید میانگین: <strong>{formatCurrency(cardex.effectiveBuyPrice || activeProduct.buyPrice, currency)}</strong>
                    </span>
                  )}
                  <span>
                    قیمت فروش: <strong className="text-[#0F5C52]">{formatCurrency(activeProduct.salePrice, currency)}</strong>
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowPrintModal(true)}
                className="px-3.5 py-2 rounded-xl border border-[#D4D4CC] bg-white hover:bg-[#F2F2EE] text-xs font-bold text-[#171717] flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
              >
                <Printer className="w-3.5 h-3.5 text-[#0F5C52]" />
                <span>چاپ / اکسل / PDF</span>
              </button>
            </div>

            {!canViewBuyPrice && (
              <div className="mx-4 mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <Lock className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                <span>فی خرید و ارزش ریالی موجودی فقط برای مدیر یا کاربران مجاز نمایش داده می‌شود.</span>
              </div>
            )}

            {/* 4-Card KPI Strip */}
            <div className="p-4 pb-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums border-b border-[#EFEFEA]">
              <div className="p-3 rounded-xl bg-[#F7F7F5] border border-[#E5E5DF]">
                <div className="text-[10.5px] text-[#5C5C57]">اول دوره</div>
                <div className="text-sm sm:text-base font-bold text-[#171717] mt-0.5">
                  {toPersianDigits(cardex.initialStock)} {activeProduct.unit}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#ECF5F3] border border-[#C6E2DC]">
                <div className="text-[10.5px] text-[#0F5C52]">وارده طی دوره</div>
                <div className="text-sm sm:text-base font-bold text-[#0F5C52] mt-0.5">
                  +{toPersianDigits(cardex.periodInQty)} {activeProduct.unit}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA]">
                <div className="text-[10.5px] text-[#B91C1C]">صادره طی دوره</div>
                <div className="text-sm sm:text-base font-bold text-[#B91C1C] mt-0.5">
                  -{toPersianDigits(cardex.totalOutQty)} {activeProduct.unit}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white border-2 border-[#0F5C52]/30">
                <div className="text-[10.5px] text-[#0F5C52] font-semibold">
                  {canViewBuyPrice ? 'مانده و ارزش فعلی' : 'مانده فعلی انبار'}
                </div>
                <div className="text-sm sm:text-base font-extrabold text-[#171717] mt-0.5">
                  {toPersianDigits(cardex.currentStock)} {activeProduct.unit}
                </div>
                {canViewBuyPrice && (
                  <div className="text-[10px] text-[#5C5C57] mt-0.5">
                    {formatCurrency(cardex.currentStockValue, currency)}
                  </div>
                )}
              </div>
            </div>

            {/* Filter Pills */}
            <div className="px-4 py-2.5 border-b border-[#EFEFEA] flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center p-1 bg-[#EFEFEA] rounded-xl gap-0.5 text-xs">
                {(
                  [
                    { id: 'all', label: 'همه گردش‌ها' },
                    { id: 'in', label: 'خرید و ورود' },
                    { id: 'out', label: 'فروش و خروج' },
                    { id: 'adjustment', label: 'انبارگردانی' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMovementFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition whitespace-nowrap ${
                      movementFilter === tab.id
                        ? 'bg-white text-[#171717] shadow-2xs'
                        : 'text-[#5C5C57] hover:text-[#171717]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-[#8A8A82] tabular-nums">
                {toPersianDigits(visibleRows.length)} ردیف گردش
              </span>
            </div>

            {/* Ledger Table with Running Balance */}
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#FBFBF9] border-b border-[#EFEFEA] text-[#5C5C57]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold w-24">تاریخ</th>
                    <th className="py-2.5 px-3 font-semibold">رویداد و شماره مدرک</th>
                    <th className="py-2.5 px-3 font-semibold">طرف حساب / توضیح</th>
                    <th className="py-2.5 px-2.5 font-semibold text-center w-16">ورود</th>
                    <th className="py-2.5 px-2.5 font-semibold text-center w-16">خروج</th>
                    <th className="py-2.5 px-2.5 font-semibold text-left w-24">
                      {canViewBuyPrice ? 'فی' : 'فی فروش'}
                    </th>
                    <th className="py-2.5 px-2.5 font-semibold text-center w-16">مانده</th>
                    {canViewBuyPrice && (
                      <th className="py-2.5 px-3 font-semibold text-left w-28">ارزش مانده</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFEA] tabular-nums">
                  {visibleRows.length === 0 ? (
                    <tr>
                      <td colSpan={canViewBuyPrice ? 8 : 7} className="py-12 text-center text-[#8A8A82]">
                        گردشی مطابق این فیلتر برای این کالا ثبت نشده است.
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((row) => {
                      const isCostRow =
                        row.id === 'init-stock' ||
                        row.id.startsWith('inv-pur-') ||
                        row.id.startsWith('inv-ret-pur-') ||
                        row.id.startsWith('adj-');
                      const unitPrice = row.inQuantity > 0 ? row.inUnitPrice : row.outUnitPrice;
                      const showPrice = canViewBuyPrice || !isCostRow;
                      return (
                        <tr
                          key={row.id}
                          className={
                            row.id === 'init-stock'
                              ? 'bg-[#F7F7F5] font-semibold'
                              : row.id.startsWith('adj-')
                              ? 'bg-[#FDFBF5]'
                              : 'hover:bg-[#FBFBF9]'
                          }
                        >
                          <td className="py-2.5 px-3 font-mono text-[#5C5C57] whitespace-nowrap">
                            {toPersianDigits(row.date)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-[#171717]">{row.documentType}</div>
                            <div className="text-[10.5px] text-[#8A8A82] font-mono">
                              #{toPersianDigits(String(row.documentNumber))}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-[#5C5C57]">
                            <div>{row.contactName || '—'}</div>
                            {row.notes && row.notes !== row.contactName && (
                              <div className="text-[10px] text-[#8A8A82] mt-0.5">{row.notes}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-center font-mono font-bold text-[#0F5C52]">
                            {row.inQuantity > 0 ? `+${toPersianDigits(row.inQuantity)}` : '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-center font-mono font-bold text-[#B91C1C]">
                            {row.outQuantity > 0 ? `-${toPersianDigits(row.outQuantity)}` : '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-left font-mono text-[#5C5C57] whitespace-nowrap">
                            {showPrice ? (unitPrice > 0 ? formatCurrency(unitPrice, '') : '—') : 'محدود'}
                          </td>
                          <td
                            className={`py-2.5 px-2.5 text-center font-mono font-extrabold ${
                              row.remainingQuantity < 0 ? 'text-[#B91C1C]' : 'text-[#171717]'
                            }`}
                          >
                            {toPersianDigits(row.remainingQuantity)}
                          </td>
                          {canViewBuyPrice && (
                            <td className="py-2.5 px-3 text-left font-mono font-semibold text-[#171717] whitespace-nowrap">
                              {formatCurrency(row.remainingValue, '')}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="p-12 text-center text-xs text-[#8A8A82]">
            کالایی برای نمایش کاردکس موجود نیست. ابتدا یک لباس تعریف کنید یا لیبل قدیمی اسکن نمایید.
          </div>
        )}
      </div>

      {showPrintModal && activeProduct && (
        <ProductCardexModal product={activeProduct} onClose={() => setShowPrintModal(false)} />
      )}
    </div>
  );
};
