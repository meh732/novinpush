import React, { useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useAuth } from '../../context/AuthContext';
import { Product, ProductKind } from '../../types/accounting';
import {
  formatCurrency,
  parseNumberFromInput,
  formatNumberWithCommas,
  numberToWordsPersian,
} from '../../utils/dateUtils';
import {
  RETAIL_CLOTHING_UNITS,
  generateGarmentBarcode,
  getProductDisplayUnit,
} from '../../utils/productUnits';
import { calculateProductCardex } from '../../utils/financialCalculations';
import { matchesProductQuery, sanitizeBarcodeValue } from '../../utils/productSearch';
import { ProductCardexModal } from './ProductCardexModal';
import { GarmentBarcodeTagPrinter, TagPrintQueueItem } from '../store/GarmentBarcodeTagPrinter';
import { RetailStocktakingView } from '../store/RetailStocktakingView';
import { PinchZoomReportWrapper } from '../common/PinchZoomReportWrapper';
import {
  Plus,
  Search,
  FileText,
  Edit2,
  Trash2,
  X,
  AlertTriangle,
  Tag,
  ClipboardCheck,
  CheckCircle2,
  Barcode,
  Sparkles,
  Zap,
} from 'lucide-react';

interface ProductsInventoryViewProps {
  onOpenQuickLabelIntake?: () => void;
}

export const ProductsInventoryView: React.FC<ProductsInventoryViewProps> = ({
  onOpenQuickLabelIntake,
}) => {
  const {
    products,
    productCategories,
    invoices,
    addProduct,
    updateProduct,
    deleteProduct,
    addProductCategory,
    settings,
  } = useAccounting();
  const { currentUser, hasUsers, hasPermission } = useAuth();
  const canViewBuyPrice = !hasUsers || currentUser?.role === 'admin' || hasPermission('canViewBuyPrice');

  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProductForCardex, setSelectedProductForCardex] = useState<Product | null>(null);

  // Product Add / Edit Modal
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState<Product | null>(null);

  // Category Modal
  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [newCatCode, setNewCatCode] = useState('');
  const [newCatTitle, setNewCatTitle] = useState('');

  // Barcode Tag Printer Modal
  const [tagPrintItems, setTagPrintItems] = useState<TagPrintQueueItem[] | null>(null);

  // Stocktaking (انبارگردانی) Modal State
  const [isStocktakingModalOpen, setIsStocktakingModalOpen] = useState(false);
  const [stocktakingBanner, setStocktakingBanner] = useState<string | null>(null);

  // Product Form State (Simple Apparel Model: Name + Unique Barcode, No Size/Color Matrix)
  const [code, setCode] = useState('');
  const [barcode, setBarcode] = useState('');
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [unit, setUnit] = useState('عدد');
  const [buyPrice, setBuyPrice] = useState<number>(0);
  const [salePrice, setSalePrice] = useState<number>(0);
  const [stockQuantity, setStockQuantity] = useState<number>(0);
  const [reorderPoint, setReorderPoint] = useState<number>(5);
  const [description, setDescription] = useState('');

  const handleGenerateBarcode = () => {
    const existing = products.map((p) => p.barcode).filter(Boolean) as string[];
    setBarcode(generateGarmentBarcode(existing));
  };

  const openAddProductModal = () => {
    const existingBarcodes = products.map((p) => p.barcode).filter(Boolean) as string[];
    setProductToEdit(null);
    setCode(`CL-${100 + products.length + 1}`);
    setBarcode(generateGarmentBarcode(existingBarcodes));
    setTitle('');
    setCategoryId(productCategories[0]?.id || 'default-general');
    setUnit('عدد');
    setBuyPrice(0);
    setSalePrice(0);
    setStockQuantity(0);
    setReorderPoint(5);
    setDescription('');
    setIsProductModalOpen(true);
  };

  const openStocktakingModal = () => {
    setIsStocktakingModalOpen(true);
  };

  const openEditProductModal = (p: Product) => {
    const cardex = calculateProductCardex(p, invoices);
    setProductToEdit(p);
    setCode(p.code);
    setBarcode(p.barcode || '');
    setTitle(p.title);
    setCategoryId(p.categoryId);
    setUnit(p.unit || 'عدد');
    setBuyPrice(p.buyPrice || cardex.effectiveBuyPrice || 0);
    setSalePrice(p.salePrice);
    setStockQuantity(Math.max(0, Number(p.initialStock) || 0));
    setReorderPoint(p.reorderPoint);
    setDescription(p.description || '');
    setIsProductModalOpen(true);
  };

  const handleDeleteProduct = (p: Product) => {
    deleteProduct(p.id);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    let finalCategoryId = categoryId;
    let finalCategoryTitle = productCategories.find((c) => c.id === categoryId)?.title || '';

    if (!finalCategoryId || finalCategoryId === 'default-general' || productCategories.length === 0) {
      if (productCategories.length > 0) {
        finalCategoryId = productCategories[0].id;
        finalCategoryTitle = productCategories[0].title;
      } else {
        const createdCat = addProductCategory({
          code: 'CAT-01',
          title: 'کالاهای عمومی و تجاری',
        });
        finalCategoryId = createdCat.id;
        finalCategoryTitle = createdCat.title;
      }
    }

    const existingBarcodes = products
      .filter((p) => p.id !== productToEdit?.id)
      .map((p) => p.barcode)
      .filter(Boolean) as string[];
    const finalBarcode =
      sanitizeBarcodeValue(barcode) || generateGarmentBarcode(existingBarcodes);
    const finalUnit = unit || 'عدد';

    if (productToEdit) {
      updateProduct(productToEdit.id, {
        code,
        barcode: finalBarcode,
        title: title.trim(),
        categoryId: finalCategoryId,
        categoryTitle: finalCategoryTitle,
        productKind: 'apparel' as ProductKind,
        unit: finalUnit,
        buyPrice: canViewBuyPrice ? buyPrice : productToEdit.buyPrice,
        salePrice,
        initialStock: stockQuantity,
        reorderPoint,
        description,
      });
    } else {
      addProduct({
        code,
        barcode: finalBarcode,
        title: title.trim(),
        categoryId: finalCategoryId,
        categoryTitle: finalCategoryTitle,
        productKind: 'apparel' as ProductKind,
        unit: finalUnit,
        buyPrice,
        salePrice,
        initialStock: stockQuantity,
        stockQuantity,
        reorderPoint,
        description,
      });
    }

    setIsProductModalOpen(false);
  };

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatTitle.trim()) return;

    addProductCategory({
      code: newCatCode.trim() || `CAT-${productCategories.length + 1}`,
      title: newCatTitle.trim(),
    });

    setNewCatCode('');
    setNewCatTitle('');
    setIsCatModalOpen(false);
  };

  // Filter products (supports name, QR, barcode, and under-barcode code)
  const filteredProducts = products.filter((p) => {
    const matchCat = selectedCategoryFilter === 'all' || p.categoryId === selectedCategoryFilter;
    const matchSearch = matchesProductQuery(p, searchQuery);
    return matchCat && matchSearch;
  });

  // Total inventory valuation (using effective buy price from cardex so purchase invoices are always valued)
  const totalInventoryValue = products.reduce((sum, p) => {
    const cardex = calculateProductCardex(p, invoices);
    return sum + cardex.currentStockValue;
  }, 0);
  const totalItemsCount = products.reduce((sum, p) => sum + p.stockQuantity, 0);

  return (
    <div className="space-y-3 animate-in fade-in duration-150">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-[#171717] tracking-tight">
            لیست پوشاک و موجودی فروشگاه
          </h1>
          <p className="text-[11px] text-[#5C5C57]">
            تعریف ساده پوشاک با نام و بارکد یکتا، قیمت خرید و فروش، چاپ اتیکت و انبارگردانی
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={openAddProductModal}
            id="btn-add-product"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-lg text-xs font-semibold transition whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>افزودن لباس جدید</span>
          </button>
          {onOpenQuickLabelIntake && (
            <button
              type="button"
              onClick={onOpenQuickLabelIntake}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#ECF5F3] hover:bg-[#DCEEE9] text-[#0F5C52] border border-[#C6E2DC] rounded-lg text-xs font-semibold transition whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>ثبت سریع با اسکن لیبل قدیمی</span>
            </button>
          )}
          <button
            onClick={() =>
              setTagPrintItems(
                products
                  .filter((p) => p.stockQuantity > 0)
                  .slice(0, 30)
                  .map((p) => ({ productId: p.id, quantity: 1 }))
              )
            }
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-[#FBFBF9] text-[#171717] border border-[#E5E5DF] rounded-lg text-xs font-semibold transition whitespace-nowrap"
          >
            <Barcode className="w-3.5 h-3.5 text-[#0F5C52]" />
            <span>چاپ اتیکت بارکد</span>
          </button>
          <button
            onClick={openStocktakingModal}
            id="btn-stocktaking"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-[#FBFBF9] text-[#171717] border border-[#E5E5DF] rounded-lg text-xs font-semibold transition whitespace-nowrap"
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-[#5C5C57]" />
            <span>انبارگردانی بارکدی</span>
          </button>
          <button
            onClick={() => {
              setNewCatCode(`CAT-${productCategories.length + 1}`);
              setNewCatTitle('');
              setIsCatModalOpen(true);
            }}
            id="btn-add-category"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-[#FBFBF9] text-[#171717] border border-[#E5E5DF] rounded-lg text-xs font-semibold transition whitespace-nowrap"
          >
            <Tag className="w-3.5 h-3.5 text-[#5C5C57]" />
            <span>دسته‌بندی پوشاک</span>
          </button>
        </div>
      </div>

      {stocktakingBanner && (
        <div className="p-3.5 bg-[#ECF5F3] border border-[#C6E2DC] rounded-xl flex items-center justify-between text-xs text-[#0F5C52] font-semibold">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#0F5C52] shrink-0" />
            <span>{stocktakingBanner}</span>
          </div>
          <button onClick={() => setStocktakingBanner(null)} className="text-[#0F5C52] hover:opacity-75">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Cohesive Horizontal Ledger Strip */}
      <div
        className={`bg-white rounded-xl border border-[#E5E5DF] grid grid-cols-1 ${
          canViewBuyPrice ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
        } divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[#EFEFEA]`}
      >
        {canViewBuyPrice && (
          <div className="p-4">
            <div className="text-[11px] font-medium text-[#5C5C57]">ارزش موجودی (بهای خرید)</div>
            <div className="text-base sm:text-lg font-bold text-[#171717] font-mono tabular-nums mt-1">
              {formatCurrency(totalInventoryValue, settings.currency)}
            </div>
          </div>
        )}
        <div className="p-4">
          <div className="text-[11px] font-medium text-[#5C5C57]">جمع اقلام موجود</div>
          <div className="text-base sm:text-lg font-bold text-[#171717] font-mono tabular-nums mt-1">
            {totalItemsCount} واحد{' '}
            <span className="text-xs font-sans font-normal text-[#8A8A82]">({products.length} ردیف)</span>
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] font-medium text-[#5C5C57]">زیر نقطه سفارش</div>
          <div className="text-base sm:text-lg font-bold text-[#B91C1C] font-mono tabular-nums mt-1">
            {products.filter((p) => p.stockQuantity <= p.reorderPoint).length} قلم کالا
          </div>
        </div>
      </div>

      {/* Table & Filtering */}
      <div className="bg-white rounded-xl border border-[#E5E5DF] overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 border-b border-[#EFEFEA]">
          {/* Neutral Segmented Category Tabs */}
          <div className="inline-flex items-center p-1 bg-[#EFEFEA] rounded-xl gap-0.5 overflow-x-auto max-w-full text-xs">
            <button
              onClick={() => setSelectedCategoryFilter('all')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition flex items-center gap-1.5 whitespace-nowrap ${
                selectedCategoryFilter === 'all'
                  ? 'bg-white text-[#171717] shadow-xs'
                  : 'text-[#5C5C57] hover:text-[#171717]'
              }`}
            >
              <span>همه گروه‌ها</span>
              <span className="font-mono text-[11px] text-[#8A8A82] tabular-nums">
                {products.length}
              </span>
            </button>

            {productCategories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategoryFilter(cat.id)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition flex items-center gap-1.5 whitespace-nowrap ${
                  selectedCategoryFilter === cat.id
                    ? 'bg-white text-[#171717] shadow-xs'
                    : 'text-[#5C5C57] hover:text-[#171717]'
                }`}
              >
                <span>{cat.title}</span>
                <span className="mr-1.5 text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200 text-slate-800">
                  {products.filter((p) => p.categoryId === cat.id).length}
                </span>
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجوی نام لباس، بارکد، QR یا کد زیر بارکد..."
              className="w-full pl-3 pr-9 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-hidden focus:bg-white focus:border-amber-500"
            />
          </div>
        </div>

        {/* Products Table */}
        <PinchZoomReportWrapper contentMinWidth={780}>
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
              <tr>
                <th className="py-3 px-3 font-mono w-24">کد کالا</th>
                <th className="py-3 px-3 min-w-[220px]">عنوان کالا / خدمت</th>
                <th className="py-3 px-3 w-32">گروه کالا</th>
                <th className="py-3 px-3 w-20 text-center">واحد</th>
                {canViewBuyPrice && (
                  <th className="py-3 px-3 text-left w-32">قیمت خرید ({settings.currency})</th>
                )}
                <th className="py-3 px-3 text-left w-32">قیمت فروش ({settings.currency})</th>
                <th className="py-3 px-3 text-center w-24">اول دوره</th>
                <th className="py-3 px-3 text-center w-28">موجودی فعلی انبار</th>
                <th className="py-3 px-3 text-center w-36">کاردکس و عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredProducts.map((p) => {
                const isLowStock = p.stockQuantity <= p.reorderPoint;
                const cardex = calculateProductCardex(p, invoices);

                return (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-3 font-mono font-bold text-slate-700">{p.code}</td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-slate-900">{p.title}</div>
                      {p.barcode && <div className="text-[11px] text-slate-400 font-mono">بارکد: {p.barcode}</div>}
                    </td>
                    <td className="py-3 px-3">
                      <span className="text-xs text-[#5C5C57] font-medium">
                        {p.categoryTitle}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center text-slate-700 font-semibold whitespace-nowrap">
                      {getProductDisplayUnit(p)}
                    </td>
                    {canViewBuyPrice && (
                      <td className="py-3 px-3 font-mono text-slate-700 text-left tabular-nums">
                        {formatCurrency(cardex.effectiveBuyPrice, settings.currency)}
                      </td>
                    )}
                    <td className="py-3 px-3 font-mono font-bold text-slate-900 text-left tabular-nums">
                      {formatCurrency(p.salePrice, settings.currency)}
                    </td>
                    <td className="py-3 px-3 text-center font-mono font-semibold text-slate-600 tabular-nums">
                      {cardex.initialStock > 0 ? `${cardex.initialStock} ${p.unit}` : '۰'}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-bold text-xs tabular-nums ${
                          isLowStock ? 'text-[#B91C1C]' : 'text-[#0F5C52]'
                        }`}
                      >
                        {isLowStock && <AlertTriangle className="w-3 h-3 text-[#B91C1C]" />}
                        <span>
                          {p.stockQuantity} {p.unit}
                        </span>
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() =>
                            setTagPrintItems([
                              { productId: p.id, quantity: Math.max(1, Math.min(20, Math.round(p.stockQuantity || 1))) },
                            ])
                          }
                          title="چاپ اتیکت بارکد و قیمت"
                          className="flex items-center gap-1 px-2 py-1 bg-[#ECF5F3] hover:bg-[#DCEEE9] text-[#0F5C52] rounded-lg text-xs font-semibold transition whitespace-nowrap"
                        >
                          <Barcode className="w-3.5 h-3.5" />
                          <span>اتیکت</span>
                        </button>
                        <button
                          onClick={() => setSelectedProductForCardex(p)}
                          title="مشاهده کاردکس کالا"
                          className="p-1.5 text-slate-600 hover:text-[#0F5C52] hover:bg-[#ECF5F3] rounded-lg transition"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => openEditProductModal(p)}
                          title="ویرایش کالا"
                          className="p-1.5 text-slate-500 hover:text-[#171717] hover:bg-[#EFEFEA] rounded-lg transition"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteProduct(p)}
                          title="حذف کالا"
                          className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </PinchZoomReportWrapper>
      </div>

      {/* Add / Edit Product Modal */}
      {isProductModalOpen && (
        <div className="fixed inset-0 bg-[#171717]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 overflow-hidden">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-xl max-h-[94dvh] sm:max-h-[90dvh] flex flex-col border border-[#E5E5DF] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#EFEFEA] bg-[#FBFBF9] px-4 py-3 shrink-0">
              <h3 className="font-bold text-[#171717] text-sm truncate">
                {productToEdit ? `ویرایش ${productToEdit.title}` : 'تعریف کالای جدید در انبار'}
              </h3>
              <button type="button" onClick={() => setIsProductModalOpen(false)} className="p-1 text-[#8A8A82] hover:text-[#171717] rounded-lg shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs">
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">کد کالا</label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono font-bold text-left"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">بارکد یکتای لباس (اسکن یا خودکار)</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      placeholder="626..."
                      dir="ltr"
                      className="flex-1 bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono text-left"
                    />
                    <button
                      type="button"
                      onClick={handleGenerateBarcode}
                      title="تولید بارکد یکتا"
                      className="px-2.5 bg-[#ECF5F3] hover:bg-[#DCEEE9] text-[#0F5C52] border border-[#C6E2DC] rounded-lg font-semibold flex items-center gap-1 whitespace-nowrap transition"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>تولید</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">نام لباس / پوشاک</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="مثال: تیشرت نخی یقه گرد، شلوار جین مام استایل..."
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-medium"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">گروه پوشاک</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-medium"
                    required
                  >
                    {productCategories.length === 0 ? (
                      <option value="default-general">پوشاک عمومی (ایجاد خودکار)</option>
                    ) : (
                      productCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.title}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div className={`grid grid-cols-1 ${canViewBuyPrice ? 'sm:grid-cols-2' : ''} gap-3 p-3 bg-[#FBFBF9] border border-[#E5E5DF] rounded-xl`}>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    واحد شمارش فروشگاه
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 text-center font-semibold"
                    required
                  >
                    {RETAIL_CLOTHING_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                {canViewBuyPrice && (
                  <div className="flex flex-col justify-center">
                    <div className="text-[11px] text-[#5C5C57]">حاشیه سود برآوردی فروش</div>
                    <div className="text-sm font-bold text-[#0F5C52] font-mono tabular-nums mt-0.5">
                      {buyPrice > 0 && salePrice > 0
                        ? `${Math.round(((salePrice - buyPrice) / buyPrice) * 100)}٪ (${formatCurrency(salePrice - buyPrice, settings.currency)})`
                        : 'قیمت خرید و فروش را وارد کنید'}
                    </div>
                  </div>
                )}
              </div>

              <div className={`grid ${canViewBuyPrice ? 'grid-cols-2' : 'grid-cols-1'} gap-3`}>
                {canViewBuyPrice && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">قیمت خرید ({settings.currency})</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      value={formatNumberWithCommas(buyPrice)}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setBuyPrice(parseNumberFromInput(e.target.value))}
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono font-bold text-left"
                      required
                    />
                    {buyPrice > 0 && (
                      <div className="text-[10px] text-amber-800 mt-0.5 font-medium">
                        {numberToWordsPersian(buyPrice)} {settings.currency}
                      </div>
                    )}
                  </div>
                )}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">قیمت فروش ({settings.currency})</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={formatNumberWithCommas(salePrice)}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setSalePrice(parseNumberFromInput(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono text-left font-bold"
                    required
                  />
                  {salePrice > 0 && (
                    <div className="text-[10px] text-emerald-700 mt-0.5 font-medium">
                      {numberToWordsPersian(salePrice)} {settings.currency}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">موجودی اول دوره در انبار</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={formatNumberWithCommas(stockQuantity)}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setStockQuantity(parseNumberFromInput(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono text-center font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">نقطه سفارش بحرانی (حداقل)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={formatNumberWithCommas(reorderPoint)}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setReorderPoint(parseNumberFromInput(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono text-center"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">توضیحات و مشخصات فنی</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                />
              </div>

              </div>

              <div className="shrink-0 flex justify-end gap-2 px-4 py-2.5 bg-[#FBFBF9] border-t border-[#E5E5DF] pb-safe">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="px-4 py-2 text-[#5C5C57] hover:bg-[#F2F2EE] rounded-xl font-medium"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-xl font-semibold"
                >
                  ذخیره کالا
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {isCatModalOpen && (
        <div className="fixed inset-0 bg-[#171717]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 overflow-hidden">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-md max-h-[94dvh] sm:max-h-[90dvh] flex flex-col border border-[#E5E5DF] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#EFEFEA] bg-[#FBFBF9] px-4 py-3 shrink-0">
              <h3 className="font-bold text-[#171717] text-sm">تعریف گروه جدید کالا</h3>
              <button type="button" onClick={() => setIsCatModalOpen(false)} className="p-1 text-[#8A8A82] hover:text-[#171717] rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs">
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">کد گروه کالا</label>
                <input
                  type="text"
                  value={newCatCode}
                  onChange={(e) => setNewCatCode(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-mono font-bold"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">عنوان گروه کالا</label>
                <input
                  type="text"
                  value={newCatTitle}
                  onChange={(e) => setNewCatTitle(e.target.value)}
                  placeholder="مثال: کالای دیجیتال، قطعات یدکی..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-medium"
                  required
                />
              </div>

              </div>

              <div className="shrink-0 flex justify-end gap-2 px-4 py-2.5 bg-[#FBFBF9] border-t border-[#E5E5DF] pb-safe">
                <button
                  type="button"
                  onClick={() => setIsCatModalOpen(false)}
                  className="px-4 py-2 text-[#5C5C57] hover:bg-[#F2F2EE] rounded-xl font-medium transition"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-xl font-semibold transition"
                >
                  ثبت گروه کالا
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stocktaking (انبارگردانی) Modal */}
      {isStocktakingModalOpen && (
        <div className="fixed inset-0 bg-[#171717]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-3 z-50 overflow-hidden">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-4xl max-h-[94dvh] sm:max-h-[92dvh] flex flex-col border border-[#E5E5DF] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5E5DF] flex items-center justify-between bg-[#FBFBF9] rounded-t-2xl">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#ECF5F3] border border-[#C6E2DC] text-[#0F5C52] flex items-center justify-center">
                  <ClipboardCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-[#171717] text-sm">
                    انبارگردانی، شمارش فیزیکی و صدور سند تعدیل موجودی انبار
                  </h3>
                  <span className="text-[11px] text-[#5C5C57]">
                    مقایسه موجودی سیستم با شمارش فیزیکی انبار و ثبت خودکار کسری یا اضافات در کاردکس و حسابداری
                  </span>
                </div>
              </div>
              <button
                onClick={() => setIsStocktakingModalOpen(false)}
                className="text-[#5C5C57] hover:text-[#171717] hover:bg-[#EFEFEA] rounded-lg p-1.5 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto bg-[#F7F7F5]">
              <RetailStocktakingView />
            </div>
          </div>
        </div>
      )}

      {/* Product Cardex Modal */}
      {selectedProductForCardex && (
        <ProductCardexModal
          product={selectedProductForCardex}
          onClose={() => setSelectedProductForCardex(null)}
        />
      )}

      {/* Garment Barcode Tag Printer Modal */}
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
