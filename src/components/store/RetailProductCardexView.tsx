import React, { useMemo, useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { formatCurrency } from '../../utils/dateUtils';
import { FileSpreadsheet, Search } from 'lucide-react';
import { matchesProductQuery } from '../../utils/productSearch';

export const RetailProductCardexView: React.FC = () => {
  const { products, invoices, settings } = useAccounting();
  const currency = settings.currency || 'تومان';
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || '');
  const [search, setSearch] = useState('');

  const filteredProducts = useMemo(() => {
    return products.filter((p) => matchesProductQuery(p, search));
  }, [products, search]);

  const activeProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || filteredProducts[0] || null,
    [products, filteredProducts, selectedProductId]
  );

  const movements = useMemo(() => {
    if (!activeProduct) return [];
    const list: Array<{
      id: string;
      date: string;
      docLabel: string;
      contactName: string;
      cashierName?: string;
      inQty: number;
      outQty: number;
      unitPrice: number;
      totalAmount: number;
    }> = [];

    invoices.forEach((inv) => {
      inv.items.forEach((item, idx) => {
        if (item.productId !== activeProduct.id) return;
        const isIn = inv.type === 'purchase' || inv.type === 'sales_return';
        const typeLabel =
          inv.type === 'purchase'
            ? `فاکتور خرید #${inv.invoiceNumber}`
            : inv.type === 'sales_return'
            ? `مرجوعی فروش #${inv.invoiceNumber}`
            : inv.type === 'purchase_return'
            ? `برگشت از خرید #${inv.invoiceNumber}`
            : inv.channel === 'pos'
            ? `فروش صندوق #${inv.invoiceNumber}`
            : `فاکتور فروش #${inv.invoiceNumber}`;
        list.push({
          id: `${inv.id}-${idx}`,
          date: inv.date,
          docLabel: typeLabel,
          contactName: inv.contactName,
          cashierName: inv.cashierName,
          inQty: isIn ? item.quantity : 0,
          outQty: isIn ? 0 : item.quantity,
          unitPrice: item.unitPrice,
          totalAmount: item.total,
        });
      });
    });

    list.sort((a, b) => a.date.localeCompare(b.date));
    return list;
  }, [activeProduct, invoices]);

  const totalIn = movements.reduce((s, m) => s + m.inQty, 0);
  const totalOut = movements.reduce((s, m) => s + m.outQty, 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-4 bg-white border border-[#E5E5DF] rounded-2xl p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#8A8A82] absolute right-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="انتخاب لباس یا جستجوی بارکد..."
            className="ledger-input pr-9 pl-3 py-2 text-xs"
          />
        </div>
        <div className="max-h-[460px] overflow-y-auto divide-y divide-[#EFEFEA] border border-[#EFEFEA] rounded-xl">
          {filteredProducts.map((p) => {
            const selected = activeProduct?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedProductId(p.id)}
                className={`w-full text-right p-3 transition flex items-center justify-between gap-2 ${
                  selected ? 'bg-[#ECF5F3]' : 'hover:bg-[#FBFBF9]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#171717] truncate">{p.title}</div>
                  <div className="text-[11px] text-[#8A8A82] font-mono" dir="ltr">
                    {p.barcode || p.code}
                  </div>
                </div>
                <div className="text-xs font-mono font-bold text-[#0F5C52] tabular-nums shrink-0">
                  {p.stockQuantity} {p.unit}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-8 bg-white border border-[#E5E5DF] rounded-2xl overflow-hidden flex flex-col">
        {activeProduct ? (
          <>
            <div className="p-4 border-b border-[#EFEFEA] flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#FBFBF9]">
              <div>
                <h3 className="text-sm font-bold text-[#171717] flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-[#0F5C52]" />
                  <span>کاردکس گردش: {activeProduct.title}</span>
                </h3>
                <p className="text-[11px] text-[#5C5C57] mt-0.5 tabular-nums">
                  بارکد: <span className="font-mono">{activeProduct.barcode || '—'}</span> · خرید:{' '}
                  {formatCurrency(activeProduct.buyPrice, currency)} · فروش:{' '}
                  {formatCurrency(activeProduct.salePrice, currency)}
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs tabular-nums">
                <span className="text-[#0F5C52] font-semibold">ورود: {totalIn}</span>
                <span className="text-[#B91C1C] font-semibold">خروج: {totalOut}</span>
                <span className="font-bold text-[#171717]">
                  موجودی فعلی: {activeProduct.stockQuantity} {activeProduct.unit}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#FBFBF9] border-b border-[#EFEFEA] text-[#5C5C57]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">تاریخ</th>
                    <th className="py-2.5 px-3 font-semibold">شرح سند</th>
                    <th className="py-2.5 px-3 font-semibold">طرف حساب / فروشنده</th>
                    <th className="py-2.5 px-3 font-semibold text-center">ورود</th>
                    <th className="py-2.5 px-3 font-semibold text-center">خروج</th>
                    <th className="py-2.5 px-4 font-semibold text-left">مبلغ کل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFEA]">
                  {movements.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-[#8A8A82]">
                        هنوز گردش خرید یا فروشی برای این کالا ثبت نشده است.
                      </td>
                    </tr>
                  ) : (
                    movements.map((m) => (
                      <tr key={m.id} className="hover:bg-[#FBFBF9]">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-[#5C5C57]">
                          {m.date}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#171717]">{m.docLabel}</td>
                        <td className="py-2.5 px-3 text-[#5C5C57]">
                          {m.contactName}
                          {m.cashierName ? ` · ${m.cashierName}` : ''}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-[#0F5C52] tabular-nums">
                          {m.inQty > 0 ? `+${m.inQty}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-[#B91C1C] tabular-nums">
                          {m.outQty > 0 ? `-${m.outQty}` : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-left font-mono tabular-nums text-[#171717]">
                          {formatCurrency(m.totalAmount, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="p-10 text-center text-xs text-[#8A8A82]">
            کالایی برای نمایش کاردکس موجود نیست.
          </div>
        )}
      </div>
    </div>
  );
};
