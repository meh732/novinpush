import React, { useEffect, useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { GarmentBarcodeTagPrinter } from '../store/GarmentBarcodeTagPrinter';
import { QuickLabelIntakeView } from '../store/QuickLabelIntakeView';
import { RetailStocktakingView } from '../store/RetailStocktakingView';
import { RetailProductCardexView } from '../store/RetailProductCardexView';
import { ThermalReceiptDesignerView } from '../pos/ThermalReceiptDesignerView';
import { Tag, ClipboardCheck, FileSpreadsheet, Zap, Receipt } from 'lucide-react';

export type WarehouseHubTab = 'intake' | 'tags' | 'receipt_designer' | 'stocktaking' | 'cardex';

interface WarehousesAndDispatchHubProps {
  initialTab?: WarehouseHubTab;
  initialTabNonce?: number;
}

export const WarehousesAndDispatchHub: React.FC<WarehousesAndDispatchHubProps> = ({
  initialTab,
  initialTabNonce,
}) => {
  const { products } = useAccounting();
  const [activeTab, setActiveTab] = useState<WarehouseHubTab>(initialTab || 'intake');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab, initialTabNonce]);

  const missingBarcodeCount = products.filter((p) => !p.barcode || !p.barcode.trim()).length;

  const tabs: {
    id: WarehouseHubTab;
    label: string;
    shortLabel: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }[] = [
    {
      id: 'intake',
      label: 'ثبت سریع لیبل قدیمی',
      shortLabel: 'لیبل قدیمی',
      icon: Zap,
    },
    {
      id: 'tags',
      label: 'چاپ اتیکت بارکد (۳ تایی)',
      shortLabel: 'اتیکت ۳تایی',
      icon: Tag,
      badge: missingBarcodeCount > 0 ? missingBarcodeCount : undefined,
    },
    {
      id: 'receipt_designer',
      label: 'طراحی فیش پرینتر',
      shortLabel: 'طراحی فیش',
      icon: Receipt,
    },
    {
      id: 'stocktaking',
      label: 'انبارگردانی بارکدی',
      shortLabel: 'انبارگردانی',
      icon: ClipboardCheck,
    },
    {
      id: 'cardex',
      label: 'کاردکس پوشاک',
      shortLabel: 'کاردکس',
      icon: FileSpreadsheet,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex items-baseline gap-2.5 flex-wrap">
          <h1 className="text-base sm:text-lg font-bold text-[#171717] tracking-tight">
            اتیکت، لیبل قدیمی و انبار فروشگاه
          </h1>
          <span className="text-xs text-[#8A8A82] hidden xl:inline">
            اسکن لیبل قدیمی و فاکتور خرید خودکار · چاپ رول ۳تایی · طراحی فیش پرینتر
          </span>
        </div>

        <div className="w-full lg:w-auto overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="inline-flex items-center p-1 bg-[#EFEFEA] rounded-xl gap-1 min-w-max">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-[#171717] shadow-2xs ring-1 ring-black/5'
                      : 'text-[#5C5C57] hover:text-[#171717]'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive ? 'text-[#0F5C52]' : 'text-[#8A8A82]'
                    }`}
                  />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  {typeof tab.badge === 'number' && (
                    <span className="font-mono text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded bg-amber-100 text-[#B45309]">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {activeTab === 'intake' && <QuickLabelIntakeView />}
      {activeTab === 'tags' && <GarmentBarcodeTagPrinter />}
      {activeTab === 'receipt_designer' && <ThermalReceiptDesignerView />}
      {activeTab === 'stocktaking' && <RetailStocktakingView />}
      {activeTab === 'cardex' && <RetailProductCardexView />}
    </div>
  );
};
