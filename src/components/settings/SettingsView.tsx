import React, { useState, useEffect } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import {
  Settings,
  Building2,
  Coins,
  FileCheck2,
  Download,
  Upload,
  RefreshCw,
  Save,
  CheckCircle2,
  ShieldCheck,
  History,
  HardDrive,
  Calendar,
  Lock,
  Plus,
  Percent,
  ToggleLeft,
  ToggleRight,
  Check,
  Layers,
  Send,
  Bot,
  MessageSquare,
  Clock,
  Radio,
  Loader2,
  AlertCircle,
  Database,
  Server,
  FolderOpen,
  Network,
  Trash2,
  Users,
  X,
  Tag,
  Wand2,
  Receipt,
  Type,
} from 'lucide-react';
import { BackupManagerModal } from '../backup/BackupManagerModal';
import { YearEndClosingModal } from '../yearEnd/YearEndClosingModal';
import { ApiProxySecuritySection } from './ApiProxySecuritySection';
import { McpServerSection } from './McpServerSection';
import { TwoStepDataWipeModal } from './TwoStepDataWipeModal';
import { UsersAndAuditView } from '../users/UsersAndAuditView';
import { useAuth } from '../../context/AuthContext';
import type { ElectronServerStatus } from '../../vite-env';
import type { AppFontKey, BotGroupChannel } from '../../types/accounting';
import { APP_FONT_OPTIONS, applyAppFont, getAppFontOption } from '../../utils/appFonts';
import { getNumeralDisplayMode, setNumeralDisplayMode, type NumeralDisplayMode } from '../../utils/dateUtils';
import { joinAdminSlots, splitAdminSlots } from '../../utils/botBackupService';
import { downloadWindowsPostekAutoSetupBat } from '../../utils/postekAutoSetup';
import { downloadWindowsXp80AutoSetupBat } from '../../utils/xp80AutoSetup';
import { getApiUrl } from '../../utils/apiConfig';
import { getAuthHeaders } from '../../utils/authSessionStore';
import {
  GARMENT_TAG_LAYOUT_SPECS,
  TagLayoutMode,
  computeTagRollWidthMm,
  getDefaultTagTypography,
  resolveTagPrintSettings,
} from '../../utils/garmentTagPresets';
import {
  getDefaultReceiptLayout,
  resolveReceiptLayoutSettings,
} from '../../utils/receiptPrintDefaults';

type SettingsTabKey =
  | 'general'
  | 'receipt_print'
  | 'label_print'
  | 'users'
  | 'bots'
  | 'database'
  | 'security_ai';

export const SettingsView: React.FC = () => {
  const { currentUser, hasUsers, canAccessSection, hasPermission } = useAuth();
  const isAdmin = !hasUsers || currentUser?.role === 'admin';
  const canEditGeneralSettings = canAccessSection('settings');
  const canManageUsersTab =
    !hasUsers || isAdmin || hasPermission('canManageUsers') || canAccessSection('users_audit');
  const canManageBackup =
    !hasUsers || isAdmin || hasPermission('canManageBackupAndYearEnd');

  const settingsTabs: {
    key: SettingsTabKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }[] = [
    { key: 'general', label: 'عمومی و مالیات', icon: Building2, visible: canEditGeneralSettings },
    { key: 'receipt_print', label: 'چاپ فیش (XP-80)', icon: Receipt, visible: canEditGeneralSettings },
    { key: 'label_print', label: 'چاپ لیبل (POSTEK)', icon: Tag, visible: canEditGeneralSettings },
    { key: 'users', label: 'کاربران و دسترسی', icon: Users, visible: canManageUsersTab },
    { key: 'bots', label: 'ربات تلگرام و بله', icon: Bot, visible: canEditGeneralSettings },
    { key: 'database', label: 'دیتابیس و بکاپ', icon: Database, visible: canEditGeneralSettings },
    { key: 'security_ai', label: 'امنیت و MCP', icon: ShieldCheck, visible: isAdmin && hasUsers },
  ];

  const visibleTabs = settingsTabs.filter((t) => t.visible);
  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsTabKey>(() => {
    if (canEditGeneralSettings) return 'general';
    if (canManageUsersTab) return 'users';
    return 'general';
  });

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.key === activeSettingsTab)) {
      setActiveSettingsTab(visibleTabs[0].key);
    }
  }, [activeSettingsTab, visibleTabs]);

  const isFormTab =
    activeSettingsTab === 'general' ||
    activeSettingsTab === 'receipt_print' ||
    activeSettingsTab === 'label_print' ||
    activeSettingsTab === 'bots';
  const {
    settings,
    updateSettings,
    exportDatabaseSQL,
    importDatabaseSQL,
    clearAllDataToZero,
    autoBackupSnapshots,
    financialYears,
    createNewFinancialYear,
    switchFinancialYear,
    triggerBotBackupNow,
    dbEngineInfo,
    botBackupLogs,
    syncMutations,
    refreshServerDiagnostics,
    invoices,
    vouchers,
    expenses,
    cheques,
    products,
    contacts,
    bankAccounts,
    cashRegisterClosings,
    warehouseReceipts,
  } = useAccounting();

  const [companyName, setCompanyName] = useState(settings.companyName || 'حسابداری مِه');
  const [tagline, setTagline] = useState(settings.tagline || 'سامانه یکپارچه و استاندارد مالی و بازرگانی');
  const [financialYear, setFinancialYear] = useState(settings.financialYear || '1403');
  const [currency, setCurrency] = useState(settings.currency);
  const [enableTax, setEnableTax] = useState(settings.enableTax !== false);
  const [autoGenerateVouchers, setAutoGenerateVouchers] = useState(settings.autoGenerateVouchers);
  const [taxRate, setTaxRate] = useState(settings.taxRate || settings.defaultTaxRate || 10);
  const [nationalCode, setNationalCode] = useState(settings.nationalCode || '');
  const [economicCode, setEconomicCode] = useState(settings.economicCode || '');
  const [phone, setPhone] = useState(settings.phone || '');
  const [postalCode, setPostalCode] = useState(settings.postalCode || '');
  const [address, setAddress] = useState(settings.address || '');
  const [invoiceFooterNote, setInvoiceFooterNote] = useState(
    settings.invoiceFooterNote || 'کلیه اجناس فروخته شده طبق شرایط گارانتی معتبر شرکت می‌باشد. از اعتماد شما سپاسگزاریم.'
  );
  const [appFontFamily, setAppFontFamily] = useState<AppFontKey>(
    getAppFontOption(settings.appFontFamily).key
  );
  const [numeralDisplayMode, setNumeralDisplayModeState] = useState<NumeralDisplayMode>(
    settings.numeralDisplayMode || getNumeralDisplayMode()
  );

  // Dedicated XP-80 Thermal Receipt Printer Settings (completely separate from POSTEK label settings)
  const [receiptHeaderTitle, setReceiptHeaderTitle] = useState(
    settings.storePrint?.receiptHeaderTitle || settings.storePrint?.storeTitle || settings.companyName || 'فروشگاه پوشاک مِه'
  );
  const [receiptPhone, setReceiptPhone] = useState(
    settings.storePrint?.receiptPhone || settings.storePrint?.storePhone || settings.phone || ''
  );
  const [receiptAddress, setReceiptAddress] = useState(
    settings.storePrint?.receiptAddress || settings.storePrint?.storeAddress || settings.address || ''
  );
  const [receiptPaperWidthMm, setReceiptPaperWidthMm] = useState<80 | 58>(
    settings.storePrint?.receiptPaperWidthMm === 58 ? 58 : 80
  );
  const [storeReceiptFooter, setStoreReceiptFooter] = useState(
    settings.storePrint?.receiptFooterMessage ||
      'تعویض کالا تا ۷ روز با همراه داشتن فیش و اتیکت امکان‌پذیر است. از خرید شما سپاسگزاریم.'
  );
  const [autoOpenReceiptPrint, setAutoOpenReceiptPrint] = useState(
    settings.storePrint?.autoOpenReceiptPrint ?? true
  );
  const [showCashierOnReceipt, setShowCashierOnReceipt] = useState(
    settings.storePrint?.showCashierOnReceipt ?? true
  );
  const [showBarcodeOnReceipt, setShowBarcodeOnReceipt] = useState(
    settings.storePrint?.showBarcodeOnReceipt ?? false
  );
  const initialReceiptLayout = resolveReceiptLayoutSettings(settings.storePrint);
  const [receiptTopSpaceMm, setReceiptTopSpaceMm] = useState<number>(initialReceiptLayout.topSpaceMm);
  const [receiptBottomFeedMm, setReceiptBottomFeedMm] = useState<number>(initialReceiptLayout.bottomFeedMm);
  const [receiptContentWidthMm, setReceiptContentWidthMm] = useState<number>(initialReceiptLayout.contentWidthMm);
  const [receiptPaddingXMm, setReceiptPaddingXMm] = useState<number>(initialReceiptLayout.paddingXMm);
  const [receiptOffsetXMm, setReceiptOffsetXMm] = useState<number>(initialReceiptLayout.offsetXMm);
  const [receiptBaseFontPt, setReceiptBaseFontPt] = useState<number>(initialReceiptLayout.baseFontPt);
  const [receiptTitleFontPt, setReceiptTitleFontPt] = useState<number>(initialReceiptLayout.titleFontPt);
  const [receiptLineHeight, setReceiptLineHeight] = useState<number>(initialReceiptLayout.lineHeight);
  // Dedicated POSTEK Label Printer Settings (completely separate from XP-80 receipt settings)
  const [storePrintTitle, setStorePrintTitle] = useState(
    settings.storePrint?.storeTitle || settings.companyName || 'فروشگاه پوشاک مِه'
  );
  // Garment Barcode Label Roll Dimensions (POSTEK 3-across defaults)
  const initialTagSettings = resolveTagPrintSettings(settings.storePrint);
  const [tagPresetMode, setTagPresetMode] = useState<TagLayoutMode>(initialTagSettings.presetMode);
  const [tagColsPerRow, setTagColsPerRow] = useState<number>(initialTagSettings.colsPerRow);
  const [tagWidthMm, setTagWidthMm] = useState<number>(initialTagSettings.labelWidthMm);
  const [tagHeightMm, setTagHeightMm] = useState<number>(initialTagSettings.labelHeightMm);
  const [tagGapXMm, setTagGapXMm] = useState<number>(initialTagSettings.gapXMm);
  const [tagGapYMm, setTagGapYMm] = useState<number>(initialTagSettings.gapYMm);
  const [tagMarginXMm, setTagMarginXMm] = useState<number>(initialTagSettings.marginXMm);
  const [tagOffsetXMm, setTagOffsetXMm] = useState<number>(initialTagSettings.offsetXMm);
  const [tagOffsetYMm, setTagOffsetYMm] = useState<number>(initialTagSettings.offsetYMm);
  const [tagShowStoreName, setTagShowStoreName] = useState<boolean>(initialTagSettings.showStoreName);
  const [tagShowTitle, setTagShowTitle] = useState<boolean>(initialTagSettings.showTitle);
  const [tagShowPrice, setTagShowPrice] = useState<boolean>(initialTagSettings.showPrice);
  const [tagShowCode, setTagShowCode] = useState<boolean>(initialTagSettings.showCode);
  const [tagShowProductCode, setTagShowProductCode] = useState<boolean>(
    initialTagSettings.showProductCode
  );
  const [tagStoreFontPt, setTagStoreFontPt] = useState<number>(initialTagSettings.storeFontPt);
  const [tagTitleFontPt, setTagTitleFontPt] = useState<number>(initialTagSettings.titleFontPt);
  const [tagCodeFontPt, setTagCodeFontPt] = useState<number>(initialTagSettings.codeFontPt);
  const [tagPriceFontPt, setTagPriceFontPt] = useState<number>(initialTagSettings.priceFontPt);
  const [tagBarcodeHeightMm, setTagBarcodeHeightMm] = useState<number>(initialTagSettings.barcodeHeightMm);
  const [tagPaddingXMm, setTagPaddingXMm] = useState<number>(initialTagSettings.paddingXMm);
  const [tagPaddingYMm, setTagPaddingYMm] = useState<number>(initialTagSettings.paddingYMm);
  const [tagLineGapMm, setTagLineGapMm] = useState<number>(initialTagSettings.lineGapMm);
  const [continueInvoiceNumberAcrossYears, setContinueInvoiceNumberAcrossYears] = useState(
    settings.numbering?.continueInvoiceNumberAcrossYears ?? false
  );
  const [continueChequeBackNumberAcrossYears, setContinueChequeBackNumberAcrossYears] = useState(
    settings.numbering?.continueChequeBackNumberAcrossYears ?? false
  );

  // Bot Backup & Warehouse/Customer Dispatch State
  const [botEnabled, setBotEnabled] = useState(settings.botBackup?.enabled || false);
  const [botIntervalHours, setBotIntervalHours] = useState(settings.botBackup?.intervalHours || 6);
  const [telegramEnabled, setTelegramEnabled] = useState(settings.botBackup?.telegramEnabled || false);
  const [telegramBotToken, setTelegramBotToken] = useState(settings.botBackup?.telegramBotToken || '');
  const [telegramAdminSlots, setTelegramAdminSlots] = useState<[string, string, string]>(() =>
    splitAdminSlots(settings.botBackup?.telegramAdminChatIds)
  );
  const [telegramAdminNames, setTelegramAdminNames] = useState<[string, string, string]>(() => [
    settings.botBackup?.telegramAdminNames?.[0] || '',
    settings.botBackup?.telegramAdminNames?.[1] || '',
    settings.botBackup?.telegramAdminNames?.[2] || '',
  ]);
  const [telegramWarehouseChatIds, setTelegramWarehouseChatIds] = useState(settings.botBackup?.telegramWarehouseChatIds || '');
  const [baleEnabled, setBaleEnabled] = useState(settings.botBackup?.baleEnabled || false);
  const [baleBotToken, setBaleBotToken] = useState(settings.botBackup?.baleBotToken || '');
  const [baleAdminSlots, setBaleAdminSlots] = useState<[string, string, string]>(() =>
    splitAdminSlots(settings.botBackup?.baleAdminChatIds)
  );
  const [baleAdminNames, setBaleAdminNames] = useState<[string, string, string]>(() => [
    settings.botBackup?.baleAdminNames?.[0] || '',
    settings.botBackup?.baleAdminNames?.[1] || '',
    settings.botBackup?.baleAdminNames?.[2] || '',
  ]);
  const [baleWarehouseChatIds, setBaleWarehouseChatIds] = useState(settings.botBackup?.baleWarehouseChatIds || '');
  const [autoSendBijakToWarehouseBot, setAutoSendBijakToWarehouseBot] = useState(
    settings.botBackup?.autoSendBijakToWarehouseBot ?? true
  );
  const [autoSendFinalizedExitToFactoryBot, setAutoSendFinalizedExitToFactoryBot] = useState(
    settings.botBackup?.autoSendFinalizedExitToFactoryBot ?? true
  );
  const [autoSendInvoiceToCustomerBot, setAutoSendInvoiceToCustomerBot] = useState(
    settings.botBackup?.autoSendInvoiceToCustomerBot ?? true
  );
  const [warehouseGroups, setWarehouseGroups] = useState<BotGroupChannel[]>(
    () => settings.botBackup?.warehouseGroups || []
  );
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupPlatform, setNewGroupPlatform] = useState<'telegram' | 'bale'>('telegram');
  const [newGroupChatId, setNewGroupChatId] = useState('');
  const [newGroupDispatchOrder, setNewGroupDispatchOrder] = useState(true);
  const [newGroupFinalizedExit, setNewGroupFinalizedExit] = useState(true);
  const [telegramReportManagerChatIds, setTelegramReportManagerChatIds] = useState(
    settings.botBackup?.telegramReportManagerChatIds || ''
  );
  const [baleReportManagerChatIds, setBaleReportManagerChatIds] = useState(
    settings.botBackup?.baleReportManagerChatIds || ''
  );
  const [interactiveBotEnabled, setInteractiveBotEnabled] = useState(
    settings.botBackup?.interactiveBotEnabled ?? false
  );
  const [allowCustomerInvoiceLookup, setAllowCustomerInvoiceLookup] = useState(
    settings.botBackup?.allowCustomerInvoiceLookup ?? true
  );
  const [requireCustomerMobileVerification, setRequireCustomerMobileVerification] = useState(
    settings.botBackup?.requireCustomerMobileVerification ?? true
  );
  const [isSendingBotTest, setIsSendingBotTest] = useState(false);
  const [botTestResults, setBotTestResults] = useState<Array<{ platform: string; targetChatId: string; groupName?: string; success: boolean; message?: string }> | null>(null);
  const [platformTesting, setPlatformTesting] = useState<{ telegram: boolean; bale: boolean }>({
    telegram: false,
    bale: false,
  });
  const [platformTestStatus, setPlatformTestStatus] = useState<{
    telegram?: { ok: boolean; text: string };
    bale?: { ok: boolean; text: string };
  }>({});

  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isYearEndModalOpen, setIsYearEndModalOpen] = useState(false);
  const [newYearInput, setNewYearInput] = useState('');
  const [showAddYear, setShowAddYear] = useState(false);
  const [electronStatus, setElectronStatus] = useState<ElectronServerStatus | null>(null);
  const [remoteUrlInput, setRemoteUrlInput] = useState('');
  const [electronPortInput, setElectronPortInput] = useState('3000');
  const [electronFeedback, setElectronFeedback] = useState<string | null>(null);

  useEffect(() => {
    refreshServerDiagnostics();
    if (window.electronAPI?.isElectron) {
      window.electronAPI.getServerStatus().then((st) => {
        setElectronStatus(st);
        setElectronPortInput(String(st.port || 3000));
        if (st.remoteUrl) setRemoteUrlInput(st.remoteUrl);
      }).catch(() => {});
    }
  }, []);

  // Sync local form state when central server settings are loaded or updated
  useEffect(() => {
    setCompanyName(settings.companyName || 'حسابداری مِه');
    setTagline(settings.tagline || 'سامانه یکپارچه و استاندارد مالی و بازرگانی');
    setFinancialYear(settings.financialYear || '1403');
    setCurrency(settings.currency);
    setEnableTax(settings.enableTax !== false);
    setAutoGenerateVouchers(settings.autoGenerateVouchers);
    setTaxRate(settings.taxRate ?? settings.defaultTaxRate ?? 10);
    setNationalCode(settings.nationalCode || '');
    setEconomicCode(settings.economicCode || '');
    setPhone(settings.phone || '');
    setPostalCode(settings.postalCode || '');
    setAddress(settings.address || '');
    setInvoiceFooterNote(
      settings.invoiceFooterNote || 'کلیه اجناس فروخته شده طبق شرایط گارانتی معتبر شرکت می‌باشد. از اعتماد شما سپاسگزاریم.'
    );
    setBotEnabled(settings.botBackup?.enabled || false);
    setBotIntervalHours(settings.botBackup?.intervalHours || 6);
    setTelegramEnabled(settings.botBackup?.telegramEnabled || false);
    setTelegramBotToken(settings.botBackup?.telegramBotToken || '');
    setTelegramAdminSlots(splitAdminSlots(settings.botBackup?.telegramAdminChatIds));
    setTelegramAdminNames([
      settings.botBackup?.telegramAdminNames?.[0] || '',
      settings.botBackup?.telegramAdminNames?.[1] || '',
      settings.botBackup?.telegramAdminNames?.[2] || '',
    ]);
    setTelegramWarehouseChatIds(settings.botBackup?.telegramWarehouseChatIds || '');
    setBaleEnabled(settings.botBackup?.baleEnabled || false);
    setBaleBotToken(settings.botBackup?.baleBotToken || '');
    setBaleAdminSlots(splitAdminSlots(settings.botBackup?.baleAdminChatIds));
    setBaleAdminNames([
      settings.botBackup?.baleAdminNames?.[0] || '',
      settings.botBackup?.baleAdminNames?.[1] || '',
      settings.botBackup?.baleAdminNames?.[2] || '',
    ]);
    setBaleWarehouseChatIds(settings.botBackup?.baleWarehouseChatIds || '');
    setAutoSendBijakToWarehouseBot(settings.botBackup?.autoSendBijakToWarehouseBot ?? true);
    setAutoSendFinalizedExitToFactoryBot(settings.botBackup?.autoSendFinalizedExitToFactoryBot ?? true);
    setAutoSendInvoiceToCustomerBot(settings.botBackup?.autoSendInvoiceToCustomerBot ?? true);
    setWarehouseGroups(settings.botBackup?.warehouseGroups || []);
    setTelegramReportManagerChatIds(settings.botBackup?.telegramReportManagerChatIds || '');
    setBaleReportManagerChatIds(settings.botBackup?.baleReportManagerChatIds || '');
    setInteractiveBotEnabled(settings.botBackup?.interactiveBotEnabled ?? false);
    setAllowCustomerInvoiceLookup(settings.botBackup?.allowCustomerInvoiceLookup ?? true);
    setRequireCustomerMobileVerification(settings.botBackup?.requireCustomerMobileVerification ?? true);
    setReceiptHeaderTitle(
      settings.storePrint?.receiptHeaderTitle || settings.storePrint?.storeTitle || settings.companyName || 'فروشگاه پوشاک مِه'
    );
    setReceiptPhone(
      settings.storePrint?.receiptPhone || settings.storePrint?.storePhone || settings.phone || ''
    );
    setReceiptAddress(
      settings.storePrint?.receiptAddress || settings.storePrint?.storeAddress || settings.address || ''
    );
    setReceiptPaperWidthMm(settings.storePrint?.receiptPaperWidthMm === 58 ? 58 : 80);
    setStoreReceiptFooter(
      settings.storePrint?.receiptFooterMessage ||
        'تعویض کالا تا ۷ روز با همراه داشتن فیش و اتیکت امکان‌پذیر است. از خرید شما سپاسگزاریم.'
    );
    setAutoOpenReceiptPrint(settings.storePrint?.autoOpenReceiptPrint ?? true);
    setShowCashierOnReceipt(settings.storePrint?.showCashierOnReceipt ?? true);
    setShowBarcodeOnReceipt(settings.storePrint?.showBarcodeOnReceipt ?? false);
    const resolvedReceipt = resolveReceiptLayoutSettings(settings.storePrint);
    setReceiptTopSpaceMm(resolvedReceipt.topSpaceMm);
    setReceiptBottomFeedMm(resolvedReceipt.bottomFeedMm);
    setReceiptContentWidthMm(resolvedReceipt.contentWidthMm);
    setReceiptPaddingXMm(resolvedReceipt.paddingXMm);
    setReceiptOffsetXMm(resolvedReceipt.offsetXMm);
    setReceiptBaseFontPt(resolvedReceipt.baseFontPt);
    setReceiptTitleFontPt(resolvedReceipt.titleFontPt);
    setReceiptLineHeight(resolvedReceipt.lineHeight);
    setStorePrintTitle(settings.storePrint?.storeTitle || settings.companyName || 'فروشگاه پوشاک مِه');
    const resolvedTags = resolveTagPrintSettings(settings.storePrint);
    setTagPresetMode(resolvedTags.presetMode);
    setTagColsPerRow(resolvedTags.colsPerRow);
    setTagWidthMm(resolvedTags.labelWidthMm);
    setTagHeightMm(resolvedTags.labelHeightMm);
    setTagGapXMm(resolvedTags.gapXMm);
    setTagGapYMm(resolvedTags.gapYMm);
    setTagMarginXMm(resolvedTags.marginXMm);
    setTagOffsetXMm(resolvedTags.offsetXMm);
    setTagOffsetYMm(resolvedTags.offsetYMm);
    setTagShowStoreName(resolvedTags.showStoreName);
    setTagShowTitle(resolvedTags.showTitle);
    setTagShowPrice(resolvedTags.showPrice);
    setTagShowCode(resolvedTags.showCode);
    setTagStoreFontPt(resolvedTags.storeFontPt);
    setTagTitleFontPt(resolvedTags.titleFontPt);
    setTagCodeFontPt(resolvedTags.codeFontPt);
    setTagPriceFontPt(resolvedTags.priceFontPt);
    setTagBarcodeHeightMm(resolvedTags.barcodeHeightMm);
    setTagPaddingXMm(resolvedTags.paddingXMm);
    setTagPaddingYMm(resolvedTags.paddingYMm);
    setTagLineGapMm(resolvedTags.lineGapMm);
    setContinueInvoiceNumberAcrossYears(
      settings.numbering?.continueInvoiceNumberAcrossYears ?? false
    );
    setContinueChequeBackNumberAcrossYears(
      settings.numbering?.continueChequeBackNumberAcrossYears ?? false
    );
    setAppFontFamily(getAppFontOption(settings.appFontFamily).key);
    setNumeralDisplayModeState(settings.numeralDisplayMode || getNumeralDisplayMode());
  }, [settings]);

  const buildBotBackupPayload = () => ({
    ...(settings.botBackup || {}),
    enabled: botEnabled,
    intervalHours: Number(botIntervalHours) || 6,
    telegramEnabled,
    telegramBotToken,
    telegramAdminChatIds: joinAdminSlots(telegramAdminSlots),
    telegramAdminNames: [
      telegramAdminNames[0].trim(),
      telegramAdminNames[1].trim(),
      telegramAdminNames[2].trim(),
    ] as [string, string, string],
    telegramWarehouseChatIds,
    baleEnabled,
    baleBotToken,
    baleAdminChatIds: joinAdminSlots(baleAdminSlots),
    baleAdminNames: [
      baleAdminNames[0].trim(),
      baleAdminNames[1].trim(),
      baleAdminNames[2].trim(),
    ] as [string, string, string],
    baleWarehouseChatIds,
    warehouseGroups,
    autoSendBijakToWarehouseBot,
    autoSendFinalizedExitToFactoryBot,
    autoSendInvoiceToCustomerBot,
    telegramReportManagerChatIds,
    baleReportManagerChatIds,
    interactiveBotEnabled,
    allowCustomerInvoiceLookup,
    requireCustomerMobileVerification,
    lastSentTimestamp: settings.botBackup?.lastSentTimestamp,
  });

  const handleAddWarehouseGroup = () => {
    const cleanName = newGroupName.trim();
    const cleanId = newGroupChatId.trim();
    if (!cleanName || !cleanId) return;
    if (!newGroupDispatchOrder && !newGroupFinalizedExit) return;
    setWarehouseGroups((prev) => [
      ...prev,
      {
        id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        platform: newGroupPlatform,
        chatId: cleanId,
        receiveDispatchOrder: newGroupDispatchOrder,
        receiveFinalizedExit: newGroupFinalizedExit,
        enabled: true,
      },
    ]);
    setNewGroupName('');
    setNewGroupChatId('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      companyName,
      tagline,
      financialYear,
      currency,
      enableTax,
      autoGenerateVouchers,
      taxRate: enableTax ? taxRate : 0,
      defaultTaxRate: taxRate,
      nationalCode,
      economicCode,
      phone,
      postalCode,
      address,
      invoiceFooterNote,
      appFontFamily,
      numeralDisplayMode,
      warehouseWorkflow: {
        requireReceiptBeforePurchase: false,
        exemptYarnFromReceipt: true,
        autoPrintLabelOnScale: false,
        allowSalesWithoutDispatch: true,
      },
      storePrint: {
        ...(settings.storePrint || {}),
        // Dedicated XP-80 Thermal Receipt fields
        receiptHeaderTitle: receiptHeaderTitle.trim() || companyName,
        receiptPhone: receiptPhone.trim() || phone,
        receiptAddress: receiptAddress.trim() || address,
        receiptPaperWidthMm,
        receiptFooterMessage: storeReceiptFooter.trim(),
        autoOpenReceiptPrint,
        showCashierOnReceipt,
        showBarcodeOnReceipt,
        receiptTopSpaceMm: Math.max(-50, Math.min(50, Number(receiptTopSpaceMm) || 0)),
        receiptBottomFeedMm: Math.max(0, Math.min(60, Number(receiptBottomFeedMm) || 0)),
        receiptContentWidthMm: Math.max(40, Math.min(receiptPaperWidthMm === 58 ? 56 : 78, Number(receiptContentWidthMm) || 68)),
        receiptPaddingXMm: Math.max(0, Math.min(10, Number(receiptPaddingXMm) || 0)),
        receiptOffsetXMm: Math.max(-12, Math.min(12, Number(receiptOffsetXMm) || 0)),
        receiptBaseFontPt: Math.max(6, Math.min(15, Number(receiptBaseFontPt) || 8.2)),
        receiptTitleFontPt: Math.max(7, Math.min(20, Number(receiptTitleFontPt) || 10.5)),
        receiptLineHeight: Math.max(1, Math.min(1.8, Number(receiptLineHeight) || 1.25)),
        // Dedicated POSTEK Barcode Label fields
        storeTitle: storePrintTitle.trim() || companyName,
        tagPresetMode,
        tagColsPerRow: Math.max(1, Math.min(4, Math.round(tagColsPerRow) || 3)),
        tagWidthMm: Math.max(18, Math.min(120, Number(tagWidthMm) || 32)),
        tagHeightMm: Math.max(12, Math.min(100, Number(tagHeightMm) || 20)),
        tagGapXMm: Math.max(0, Math.min(20, Number(tagGapXMm) || 0)),
        tagGapYMm: Math.max(0, Math.min(20, Number(tagGapYMm) || 0)),
        tagMarginXMm: Math.max(0, Math.min(20, Number(tagMarginXMm) || 0)),
        tagOffsetXMm: Math.max(-15, Math.min(15, Number(tagOffsetXMm) || 0)),
        tagOffsetYMm: Math.max(-15, Math.min(15, Number(tagOffsetYMm) || 0)),
        tagShowStoreName,
        tagShowTitle,
        tagShowPrice,
        tagShowCode,
        tagShowProductCode,
        tagStoreFontPt: Math.max(3.5, Math.min(16, Number(tagStoreFontPt) || 5)),
        tagTitleFontPt: Math.max(3.5, Math.min(18, Number(tagTitleFontPt) || 5.5)),
        tagCodeFontPt: Math.max(3.5, Math.min(14, Number(tagCodeFontPt) || 5)),
        tagPriceFontPt: Math.max(4, Math.min(18, Number(tagPriceFontPt) || 6)),
        tagBarcodeHeightMm: Math.max(3, Math.min(25, Number(tagBarcodeHeightMm) || 6)),
        tagPaddingXMm: Math.max(0, Math.min(10, Number(tagPaddingXMm) || 0)),
        tagPaddingYMm: Math.max(0, Math.min(8, Number(tagPaddingYMm) || 0)),
        tagLineGapMm: Math.max(0, Math.min(4, Number(tagLineGapMm) || 0)),
      },
      numbering: {
        continueInvoiceNumberAcrossYears,
        continueChequeBackNumberAcrossYears,
      },
      botBackup: buildBotBackupPayload(),
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleSendBotTestNow = async () => {
    setIsSendingBotTest(true);
    setBotTestResults(null);
    try {
      const freshConfig = buildBotBackupPayload();
      // Save latest settings AND pass freshConfig directly so there is zero React state race condition
      updateSettings({
        botBackup: freshConfig,
      });

      const res = await triggerBotBackupNow(freshConfig);
      setBotTestResults(res);
    } catch (err: any) {
      setBotTestResults([
        {
          platform: 'bale',
          targetChatId: '-',
          success: false,
          message: err?.message || 'خطا در ارسال پشتیبان به ربات',
        },
      ]);
    } finally {
      setIsSendingBotTest(false);
    }
  };

  const handleTestBotPlatform = async (platform: 'telegram' | 'bale') => {
    setPlatformTesting((prev) => ({ ...prev, [platform]: true }));
    setPlatformTestStatus((prev) => ({ ...prev, [platform]: undefined }));
    const rawToken = platform === 'bale' ? baleBotToken : telegramBotToken;
    const firstChatId =
      platform === 'bale'
        ? baleAdminSlots.find((s) => s.trim()) || ''
        : telegramAdminSlots.find((s) => s.trim()) || '';

    try {
      const res = await fetch(getApiUrl('/api/bot/test-connection'), {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          platform,
          botToken: rawToken,
          chatId: firstChatId.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setPlatformTestStatus((prev) => ({
          ...prev,
          [platform]: {
            ok: true,
            text: data.description || `اتصال به ربات ${platform === 'bale' ? 'بله' : 'تلگرام'} با موفقیت برقرار شد.`,
          },
        }));
      } else {
        setPlatformTestStatus((prev) => ({
          ...prev,
          [platform]: {
            ok: false,
            text: data?.description || 'خطا در ارتباط با سرور پیام‌رسان.',
          },
        }));
      }
    } catch (err: any) {
      setPlatformTestStatus((prev) => ({
        ...prev,
        [platform]: {
          ok: false,
          text: err?.message || 'خطای شبکه در ارتباط با سرور برنامه.',
        },
      }));
    } finally {
      setPlatformTesting((prev) => ({ ...prev, [platform]: false }));
    }
  };

  const handleAddNewYear = () => {
    if (!newYearInput.trim()) return;
    createNewFinancialYear(newYearInput.trim());
    setNewYearInput('');
    setShowAddYear(false);
  };

  const [sqlFeedback, setSqlFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.sql')) {
      setSqlFeedback({ type: 'error', text: 'فقط فایل پشتیبان PostgreSQL با پسوند .sql مجاز است.' });
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = async (evt) => {
      const content = evt.target?.result as string;
      if (content) {
        const res = await importDatabaseSQL(content);
        if (res.ok) {
          setSqlFeedback({ type: 'success', text: 'پایگاه‌داده PostgreSQL با موفقیت از فایل .sql بازیابی شد.' });
        } else {
          setSqlFeedback({ type: 'error', text: res.error || 'فرمت فایل پشتیبان SQL نامعتبر است.' });
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-3 animate-in fade-in duration-150">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[#171717] tracking-tight">
            تنظیمات عمومی، مالیات، سال مالی و پشتیبان‌گیری
          </h2>
          <p className="text-[11px] text-[#5C5C57]">
            پیکربندی هویت تجاری، مالیات بر ارزش افزوده، ربات‌های تلگرام و بله و مدیریت سال‌های مالی
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {canManageBackup && (
            <>
              <button
                type="button"
                onClick={() => setIsYearEndModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-[#F7F7F5] text-[#171717] border border-[#E5E5DF] rounded-lg text-xs font-semibold transition whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5 text-[#5C5C57]" />
                <span>بستن سال مالی</span>
              </button>
              <button
                type="button"
                onClick={() => setIsBackupModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-[#F7F7F5] text-[#171717] border border-[#E5E5DF] rounded-lg text-xs font-semibold transition whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#0F5C52]" />
                <span>آرشیو بکاپ‌ها ({autoBackupSnapshots.length})</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Categorized Settings Navigation Bar */}
      <div className="bg-white border border-[#E5E5DF] rounded-xl p-1.5 overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSettingsTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveSettingsTab(tab.key)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                  isActive
                    ? 'bg-[#0F5C52] text-white'
                    : 'text-[#5C5C57] hover:text-[#171717] hover:bg-[#F2F2EE]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB: USERS & PERMISSIONS */}
      {activeSettingsTab === 'users' && <UsersAndAuditView embeddedInSettings />}

      {/* FORM TABS: GENERAL / PRINTING / BOTS */}
      {isFormTab && (
        <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-[#E5E5DF] p-3.5 sm:p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between border-b border-[#EFEFEA] pb-3">
            <div className="font-bold text-[#171717] text-sm flex items-center gap-2">
              {activeSettingsTab === 'general' && <Building2 className="w-4 h-4 text-[#0F5C52]" />}
              {activeSettingsTab === 'receipt_print' && <Receipt className="w-4 h-4 text-[#0F5C52]" />}
              {activeSettingsTab === 'label_print' && <Tag className="w-4 h-4 text-[#0F5C52]" />}
              {activeSettingsTab === 'bots' && <Bot className="w-4 h-4 text-[#0F5C52]" />}
              <span>
                {activeSettingsTab === 'general'
                  ? 'مشخصات شرکت، مالیات و شماره‌گذاری اسناد'
                  : activeSettingsTab === 'receipt_print'
                  ? 'تنظیمات مستقل فیش‌پرینتر حرارتی (Xprinter XP-80 / XP-58)'
                  : activeSettingsTab === 'label_print'
                  ? 'تنظیمات مستقل لیبل‌زن بارکد (POSTEK C168/200s)'
                  : 'تنظیمات ربات‌های تلگرام و بله'}
              </span>
            </div>
            {savedSuccess && (
              <span className="flex items-center gap-1 text-[#0F5C52] font-semibold text-xs animate-in fade-in">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>تنظیمات ذخیره شد</span>
              </span>
            )}
          </div>

          {activeSettingsTab === 'general' && (
            <div className="space-y-4">

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="ledger-label">نام شرکت / فروشگاه (چاپ در سربرگ)</label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="مثال: فروشگاه بازرگانی آفتاب"
                className="ledger-input font-semibold"
                required
              />
            </div>
            <div>
              <label className="ledger-label">شعار یا عنوان فرعی سربرگ فاکتور</label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="مثال: پخش عمده و خرده..."
                className="ledger-input"
              />
            </div>
            <div>
              <label className="ledger-label">سال مالی فعال فعلی</label>
              {financialYears.length === 0 ? (
                <div className="flex items-center gap-2 py-1.5">
                  <span className="text-[#B91C1C] font-semibold text-xs">تعریف نشده</span>
                  <button
                    type="button"
                    onClick={() => setShowAddYear(true)}
                    className="px-2.5 py-1 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-lg text-[11px] font-semibold"
                  >
                    + تعریف سال مالی
                  </button>
                </div>
              ) : (
                <select
                  value={financialYear}
                  onChange={(e) => setFinancialYear(e.target.value)}
                  className="ledger-input font-mono font-semibold"
                >
                  {financialYears.map((fy) => (
                    <option key={fy.year} value={fy.year}>
                      {fy.title} {fy.isClosed ? '(بسته شده)' : '(فعال)'}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Tax Settings Section */}
          <div className="p-4 bg-[#FBFBF9] rounded-xl border border-[#EFEFEA] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Percent className="w-4 h-4 text-[#0F5C52] shrink-0" />
                <div>
                  <div className="font-bold text-[#171717] text-xs">تنظیمات مالیات بر ارزش افزوده (VAT)</div>
                  <div className="text-[11px] text-[#5C5C57] mt-0.5">
                    تعیین فعال یا غیرفعال بودن پیش‌فرض مالیات بر ارزش افزوده هنگام ثبت فاکتورهای جدید
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setEnableTax(!enableTax)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold text-xs transition shrink-0 ${
                  enableTax
                    ? 'bg-[#0F5C52] text-white'
                    : 'bg-[#EFEFEA] text-[#5C5C57] hover:bg-[#E5E5DF]'
                }`}
              >
                {enableTax ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>فعال ({taxRate}٪)</span>
                  </>
                ) : (
                  <span>غیرفعال (۰٪)</span>
                )}
              </button>
            </div>

            {enableTax && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#EFEFEA]">
                <div>
                  <label className="ledger-label">درصد پیش‌فرض مالیات و عوارض (%)</label>
                  <input
                    type="number"
                    value={taxRate}
                    min={0}
                    max={100}
                    onChange={(e) => setTaxRate(parseFloat(e.target.value) || 0)}
                    className="ledger-input font-mono font-bold text-left"
                  />
                </div>
                <div className="flex flex-col justify-center text-[11px] text-[#5C5C57]">
                  <span>هنگام افزودن هر ردیف کالا به فاکتور خرید یا فروش، این درصد به صورت خودکار محاسبه خواهد شد.</span>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="ledger-label">واحد پول کل نرم‌افزار</label>
              <div className="grid grid-cols-2 gap-1 bg-[#EFEFEA] p-1 rounded-xl">
                {(['تومان', 'ریال'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => {
                      setCurrency(unit);
                      updateSettings({ currency: unit });
                    }}
                    className={`py-1.5 rounded-lg font-semibold text-xs transition ${
                      currency === unit
                        ? 'bg-white text-[#171717] shadow-2xs'
                        : 'text-[#5C5C57] hover:text-[#171717]'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-[#5C5C57] mt-1">
                تبدیل خودکار کل اسناد، فاکتورها و فی کالاها (ریال ← تومان: حذف یک صفر / تومان ← ریال: افزودن یک صفر)
              </p>
            </div>
            <div>
              <label className="ledger-label">نمایش اعداد (تایپ هر دو آزاد)</label>
              <div className="grid grid-cols-2 gap-1 bg-[#EFEFEA] p-1 rounded-xl">
                {(
                  [
                    { id: 'persian', label: 'فارسی (۱۲۳)' },
                    { id: 'english', label: 'انگلیسی (123)' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setNumeralDisplayModeState(opt.id);
                      setNumeralDisplayMode(opt.id);
                      updateSettings({ numeralDisplayMode: opt.id });
                    }}
                    className={`py-1.5 rounded-lg font-semibold text-xs transition ${
                      numeralDisplayMode === opt.id
                        ? 'bg-white text-[#171717] shadow-2xs'
                        : 'text-[#5C5C57] hover:text-[#171717]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-[#5C5C57] mt-1">
                در تمام فیلدها می‌توانید عدد را انگلیسی یا فارسی تایپ کنید؛ این گزینه نحوه نمایش و چاپ را تعیین می‌کند.
              </p>
            </div>
            <div>
              <label className="ledger-label">شناسه ملی / کد ملی</label>
              <input
                type="text"
                value={nationalCode}
                onChange={(e) => setNationalCode(e.target.value)}
                placeholder="10103284920"
                className="ledger-input font-mono text-left"
              />
            </div>
            <div>
              <label className="ledger-label">کد اقتصادی</label>
              <input
                type="text"
                value={economicCode}
                onChange={(e) => setEconomicCode(e.target.value)}
                placeholder="411111111111"
                className="ledger-input font-mono text-left"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="ledger-label">تلفن‌های تماس فروشگاه</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="02188888888"
                className="ledger-input font-mono text-left"
              />
            </div>
            <div>
              <label className="ledger-label">کد پستی</label>
              <input
                type="text"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                placeholder="1599999999"
                className="ledger-input font-mono text-left"
              />
            </div>
            <div>
              <label className="ledger-label">آدرس رسمی شرکت / سربرگ فاکتورها</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="تهران، خیابان ولیعصر..."
                className="ledger-input"
              />
            </div>
          </div>

          <div>
            <label className="ledger-label">
              متن و شرایط ثابت پایین فاکتورهای چاپی
            </label>
            <input
              type="text"
              value={invoiceFooterNote}
              onChange={(e) => setInvoiceFooterNote(e.target.value)}
              placeholder="مثال: کلیه کالاها دارای ضمانت سلامت فیزیکی می‌باشند."
              className="ledger-input"
            />
          </div>

          {/* App-wide Persian Font Picker */}
          <div className="p-4 bg-[#FBFBF9] rounded-xl border border-[#EFEFEA] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Type className="w-4 h-4 text-[#0F5C52] shrink-0" />
                <div>
                  <div className="font-bold text-[#171717] text-xs">فونت فارسی کل برنامه، فیش‌ها و گزارش‌ها</div>
                  <div className="text-[11px] text-[#5C5C57] mt-0.5">
                    با انتخاب هر فونت، ظاهر تمام صفحات، فاکتورها، فیش پرینتر و گزارش‌های PDF بلافاصله تغییر می‌کند.
                  </div>
                </div>
              </div>
              <span className="text-[11px] font-bold text-[#0F5C52] bg-[#ECF5F3] border border-[#C6E2DC] px-2.5 py-1 rounded-lg">
                فونت فعال: {getAppFontOption(appFontFamily).label}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {APP_FONT_OPTIONS.map((fontOpt) => {
                const isSelected = appFontFamily === fontOpt.key;
                return (
                  <button
                    key={fontOpt.key}
                    type="button"
                    onClick={() => {
                      setAppFontFamily(fontOpt.key);
                      applyAppFont(fontOpt.key);
                      updateSettings({ appFontFamily: fontOpt.key });
                    }}
                    style={{ fontFamily: fontOpt.cssStack }}
                    className={`text-right p-3 rounded-xl border transition flex flex-col justify-between gap-2 ${
                      isSelected
                        ? 'bg-[#ECF5F3] border-[#0F5C52] ring-1 ring-[#0F5C52]/25 shadow-2xs'
                        : 'bg-white border-[#E5E5DF] hover:border-[#0F5C52]/50 hover:bg-[#F7F9F8]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-[#171717]">{fontOpt.label}</span>
                          <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-[#F2F2EE] text-[#5C5C57]">
                            {fontOpt.badge}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-[#5C5C57] mt-0.5">{fontOpt.subtitle}</div>
                      </div>
                      {isSelected && (
                        <span className="w-5 h-5 rounded-full bg-[#0F5C52] text-white flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div className="pt-2 border-t border-[#EFEFEA] text-[12px] font-semibold text-[#262624] truncate">
                      {fontOpt.sampleText}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Automation Checkbox */}
          <div className="p-3.5 bg-[#FBFBF9] rounded-xl border border-[#EFEFEA]">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={autoGenerateVouchers}
                onChange={(e) => setAutoGenerateVouchers(e.target.checked)}
                className="mt-0.5 accent-[#0F5C52]"
              />
              <div>
                <div className="font-semibold text-[#171717]">صدور خودکار اسناد حسابداری دوبل</div>
                <div className="text-[#5C5C57] text-[11px] mt-0.5">
                  با فعال بودن این گزینه، هنگام ثبت فاکتورهای فروش، خرید، مرجوعی، تسویه‌ها و تراکنش‌های جاری شرکا، سند دوبل متناظر بلافاصله صادر می‌گردد.
                </div>
              </div>
            </label>
          </div>
            </div>
          )}

          {/* TAB: DEDICATED RECEIPT PRINTER (XP-80 / XP-58) */}
          {activeSettingsTab === 'receipt_print' && (
          <div className="p-4 bg-[#FBFBF9] rounded-xl border border-[#E5E5DF] space-y-3">
            <div className="font-bold text-[#171717] text-xs flex items-center gap-2">
              <Receipt className="w-4 h-4 shrink-0 text-[#0F5C52]" />
              <span>تنظیمات اختصاصی فیش فروش صندوق (کاملاً مجزا از پرینتر لیبل)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#171717] mb-1">
                  نام فروشگاه در سربرگ فیش
                </label>
                <input
                  type="text"
                  value={receiptHeaderTitle}
                  onChange={(e) => setReceiptHeaderTitle(e.target.value)}
                  className="ledger-input py-1.5 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#171717] mb-1">
                  تلفن فروشگاه روی فیش
                </label>
                <input
                  type="text"
                  value={receiptPhone}
                  onChange={(e) => setReceiptPhone(e.target.value)}
                  dir="ltr"
                  className="ledger-input py-1.5 text-xs bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#171717] mb-1">
                  عرض رول فیش‌پرینتر
                </label>
                <select
                  value={receiptPaperWidthMm}
                  onChange={(e) => setReceiptPaperWidthMm(Number(e.target.value) === 58 ? 58 : 80)}
                  className="ledger-input py-1.5 text-xs bg-white font-semibold"
                >
                  <option value={80}>۸۰ میلی‌متر (XP-80)</option>
                  <option value={58}>۵۸ میلی‌متر (XP-58)</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-[#171717] mb-1">
                  آدرس فروشگاه روی فیش حرارتی
                </label>
                <input
                  type="text"
                  value={receiptAddress}
                  onChange={(e) => setReceiptAddress(e.target.value)}
                  className="ledger-input py-1.5 text-xs bg-white"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-[#171717] mb-1">
                  متن شرایط تعویض و پیام پایین فیش
                </label>
                <input
                  type="text"
                  value={storeReceiptFooter}
                  onChange={(e) => setStoreReceiptFooter(e.target.value)}
                  className="ledger-input py-1.5 text-xs bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="flex items-start gap-2 cursor-pointer bg-white p-2.5 rounded-lg border border-[#E5E5DF]">
                <input
                  type="checkbox"
                  checked={autoOpenReceiptPrint}
                  onChange={(e) => setAutoOpenReceiptPrint(e.target.checked)}
                  className="mt-0.5 accent-[#0F5C52]"
                />
                <span className="text-[11px] font-semibold text-[#171717]">
                  باز شدن خودکار چاپ فیش پس از تسویه در صندوق
                </span>
              </label>

              <label className="flex items-start gap-2 cursor-pointer bg-white p-2.5 rounded-lg border border-[#E5E5DF]">
                <input
                  type="checkbox"
                  checked={showCashierOnReceipt}
                  onChange={(e) => setShowCashierOnReceipt(e.target.checked)}
                  className="mt-0.5 accent-[#0F5C52]"
                />
                <span className="text-[11px] font-semibold text-[#171717]">
                  چاپ نام فروشنده / صندوقدار روی فیش مشتری
                </span>
              </label>

              <label className="flex items-start gap-2 cursor-pointer bg-white p-2.5 rounded-lg border border-[#E5E5DF]">
                <input
                  type="checkbox"
                  checked={showBarcodeOnReceipt}
                  onChange={(e) => setShowBarcodeOnReceipt(e.target.checked)}
                  className="mt-0.5 accent-[#0F5C52]"
                />
                <span className="text-[11px] font-semibold text-[#171717]">
                  چاپ بارکد زیر فیش (پیش‌فرض خاموش)
                </span>
              </label>
            </div>

            {/* Manual Top/Bottom Blank Space, Content Width, Offset & Typography Controls for XP-80/XP-58 */}
            <div className="pt-2.5 border-t border-[#E5E5DF] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#171717] text-[11px]">
                  تنظیم دستی فضای خالی بالا/پایین، عرض چاپ، جابجایی افقی و سایز فونت فیش
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptTopSpaceMm(0);
                      setReceiptBottomFeedMm(0);
                    }}
                    className="px-2 py-1 bg-[#ECF5F3] hover:bg-[#DCEEE9] text-[#0F5C52] border border-[#C6E2DC] rounded-lg text-[11px] font-bold transition"
                  >
                    کاتر خودکار (۰ و ۰)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptTopSpaceMm(0);
                      setReceiptBottomFeedMm(35);
                    }}
                    className="px-2 py-1 bg-white hover:bg-[#F7F7F5] text-[#171717] border border-[#E5E5DF] rounded-lg text-[11px] font-semibold transition"
                  >
                    برش دستی (پایین ۳۵mm)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const def = getDefaultReceiptLayout(receiptPaperWidthMm, 'sm');
                      setReceiptTopSpaceMm(def.topSpaceMm);
                      setReceiptBottomFeedMm(def.bottomFeedMm);
                      setReceiptContentWidthMm(def.contentWidthMm);
                      setReceiptPaddingXMm(def.paddingXMm);
                      setReceiptOffsetXMm(def.offsetXMm);
                      setReceiptBaseFontPt(def.baseFontPt);
                      setReceiptTitleFontPt(def.titleFontPt);
                      setReceiptLineHeight(def.lineHeight);
                    }}
                    className="px-2 py-1 bg-white hover:bg-[#F7F7F5] text-[#5C5C57] border border-[#E5E5DF] rounded-lg text-[11px] font-semibold transition"
                  >
                    بازنشانی پیش‌فرض
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-[11px] tabular-nums">
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">فاصله بالا (mm)</label>
                  <div className="flex items-center gap-0.5" dir="ltr">
                    <button
                      type="button"
                      onClick={() => setReceiptTopSpaceMm((v) => Math.max(-50, v - 1))}
                      className="w-6 h-8 shrink-0 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#EFEFEA] font-bold text-xs text-[#171717]"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      step="1"
                      min={-50}
                      max={50}
                      dir="ltr"
                      value={receiptTopSpaceMm}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isFinite(n)) {
                          setReceiptTopSpaceMm(Math.max(-50, Math.min(50, n)));
                        }
                      }}
                      className="ledger-input py-1.5 px-1 text-xs bg-white text-center font-mono font-bold min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() => setReceiptTopSpaceMm((v) => Math.min(50, v + 1))}
                      className="w-6 h-8 shrink-0 rounded-lg border border-[#D4D4CC] bg-white hover:bg-[#EFEFEA] font-bold text-xs text-[#171717]"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">خالی پایین (mm)</label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={60}
                    dir="ltr"
                    value={receiptBottomFeedMm}
                    onChange={(e) => setReceiptBottomFeedMm(Math.max(0, Math.min(60, Number(e.target.value) || 0)))}
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">عرض محتوا (mm)</label>
                  <input
                    type="number"
                    step="1"
                    min={40}
                    max={receiptPaperWidthMm === 58 ? 56 : 78}
                    dir="ltr"
                    value={receiptContentWidthMm}
                    onChange={(e) =>
                      setReceiptContentWidthMm(
                        Math.max(40, Math.min(receiptPaperWidthMm === 58 ? 56 : 78, Number(e.target.value) || 68))
                      )
                    }
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">حاشیه چپ/راست</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={10}
                    dir="ltr"
                    value={receiptPaddingXMm}
                    onChange={(e) => setReceiptPaddingXMm(Math.max(0, Math.min(10, Number(e.target.value) || 0)))}
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">جابجایی X (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={-12}
                    max={12}
                    dir="ltr"
                    value={receiptOffsetXMm}
                    onChange={(e) => setReceiptOffsetXMm(Math.max(-12, Math.min(12, Number(e.target.value) || 0)))}
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">فونت عنوان (pt)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={7}
                    max={20}
                    dir="ltr"
                    value={receiptTitleFontPt}
                    onChange={(e) => setReceiptTitleFontPt(Math.max(7, Math.min(20, Number(e.target.value) || 10.5)))}
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">فونت متن (pt)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={6}
                    max={15}
                    dir="ltr"
                    value={receiptBaseFontPt}
                    onChange={(e) => setReceiptBaseFontPt(Math.max(6, Math.min(15, Number(e.target.value) || 8.2)))}
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">فاصله خطوط</label>
                  <input
                    type="number"
                    step="0.05"
                    min={1}
                    max={1.8}
                    dir="ltr"
                    value={receiptLineHeight}
                    onChange={(e) => setReceiptLineHeight(Math.max(1, Math.min(1.8, Number(e.target.value) || 1.25)))}
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-white border border-[#E5E5DF]">
              <p className="text-[11px] text-[#5C5C57] leading-relaxed">
                این اسکریپت <strong className="text-[#171717]">فقط</strong> مخصوص فیش‌پرینتر <strong className="text-[#171717]">XP-{receiptPaperWidthMm}</strong> است و هیچ کاری به پرینتر لیبل POSTEK ندارد (رفع صف گیرکرده، خروج از Offline و باز کردن تنظیم تیغه کاتر).
              </p>
              <button
                type="button"
                onClick={() => downloadWindowsXp80AutoSetupBat({ paperWidthMm: receiptPaperWidthMm })}
                className="px-3.5 py-2 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>تنظیم خودکار XP-{receiptPaperWidthMm} (مجزا)</span>
              </button>
            </div>
          </div>
          )}

          {/* TAB: DEDICATED BARCODE LABEL PRINTER (POSTEK) */}
          {activeSettingsTab === 'label_print' && (
          <div className="p-4 bg-[#ECF5F3]/50 rounded-xl border border-[#C6E2DC] space-y-3">
            <div className="font-bold text-[#0F5C52] text-xs flex items-center gap-2">
              <Tag className="w-4 h-4 shrink-0" />
              <span>تنظیمات اختصاصی چاپ لیبل بارکد (کاملاً مجزا از فیش‌پرینتر XP-80)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2 border-b border-[#D6E8E4]">
              <div>
                <label className="block text-[11px] font-semibold text-[#171717] mb-1">
                  نام فروشگاه فقط روی برچسب / اتیکت بارکد
                </label>
                <input
                  type="text"
                  value={storePrintTitle}
                  onChange={(e) => setStorePrintTitle(e.target.value)}
                  className="ledger-input py-1.5 text-xs bg-white"
                />
              </div>
              <div className="flex items-end">
                <span className="text-[11px] text-[#5C5C57] pb-2">
                  تغییر این نام هیچ تاثیری روی سربرگ فیش حرارتی فروش ندارد.
                </span>
              </div>
            </div>

            {/* Automatic Barcode Label Roll Calibration (POSTEK 3-across / A4) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-[#171717] text-xs flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#0F5C52]" />
                  <span>ابعاد خودکار چاپ لیبل بارکد (رول ۳ تایی POSTEK / A4)</span>
                </div>
                <span className="text-[11px] font-mono font-bold text-[#0F5C52] bg-[#ECF5F3] border border-[#C6E2DC] px-2.5 py-0.5 rounded-lg tabular-nums" dir="ltr">
                  {GARMENT_TAG_LAYOUT_SPECS[tagPresetMode]?.isA4
                    ? 'A4 Portrait'
                    : `${computeTagRollWidthMm(tagColsPerRow, tagWidthMm, tagGapXMm, tagMarginXMm)}mm × ${Number((tagHeightMm + Math.max(0, tagGapYMm)).toFixed(1))}mm`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#171717] mb-1">
                    الگوی آماده پرینتر و رول لیبل
                  </label>
                  <select
                    value={tagPresetMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as TagLayoutMode;
                      const preset = GARMENT_TAG_LAYOUT_SPECS[nextMode];
                      setTagPresetMode(nextMode);
                      if (preset) {
                        setTagColsPerRow(preset.cols);
                        setTagWidthMm(preset.widthMm);
                        setTagHeightMm(preset.heightMm);
                        setTagGapXMm(preset.gapXMm);
                        setTagGapYMm(preset.gapYMm);
                        setTagMarginXMm(preset.marginXMm);
                        const typo = getDefaultTagTypography(preset.heightMm);
                        setTagStoreFontPt(typo.storeFontPt);
                        setTagTitleFontPt(typo.titleFontPt);
                        setTagCodeFontPt(typo.codeFontPt);
                        setTagPriceFontPt(typo.priceFontPt);
                        setTagBarcodeHeightMm(typo.barcodeHeightMm);
                        setTagPaddingXMm(typo.paddingXMm);
                        setTagPaddingYMm(typo.paddingYMm);
                        setTagLineGapMm(typo.lineGapMm);
                      }
                    }}
                    className="ledger-input py-1.5 text-xs bg-white font-semibold"
                  >
                    {(Object.keys(GARMENT_TAG_LAYOUT_SPECS) as TagLayoutMode[]).map((key) => (
                      <option key={key} value={key}>
                        {GARMENT_TAG_LAYOUT_SPECS[key].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap items-end gap-3 pb-1">
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#171717] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tagShowStoreName}
                      onChange={(e) => setTagShowStoreName(e.target.checked)}
                      className="accent-[#0F5C52]"
                    />
                    <span>نام فروشگاه</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#171717] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tagShowTitle}
                      onChange={(e) => setTagShowTitle(e.target.checked)}
                      className="accent-[#0F5C52]"
                    />
                    <span>نام کالا</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#171717] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tagShowCode}
                      onChange={(e) => setTagShowCode(e.target.checked)}
                      className="accent-[#0F5C52]"
                    />
                    <span>کد زیر بارکد</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#171717] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tagShowPrice}
                      onChange={(e) => setTagShowPrice(e.target.checked)}
                      className="accent-[#0F5C52]"
                    />
                    <span>قیمت فروش</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#171717] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tagShowProductCode}
                      onChange={(e) => setTagShowProductCode(e.target.checked)}
                      className="accent-[#0F5C52]"
                    />
                    <span>کد کالا (CL)</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-[11px] tabular-nums">
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">تعداد در ردیف</label>
                  <select
                    value={tagColsPerRow}
                    onChange={(e) => setTagColsPerRow(Number(e.target.value))}
                    className="ledger-input py-1.5 text-xs bg-white font-bold"
                  >
                    <option value={3}>۳ تایی</option>
                    <option value={2}>۲ تایی</option>
                    <option value={1}>تکی</option>
                    <option value={4}>۴ تایی</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">عرض (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={18}
                    max={120}
                    dir="ltr"
                    value={tagWidthMm}
                    onChange={(e) => setTagWidthMm(Math.max(18, Number(e.target.value) || 32))}
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">ارتفاع (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={12}
                    max={100}
                    dir="ltr"
                    value={tagHeightMm}
                    onChange={(e) => setTagHeightMm(Math.max(12, Number(e.target.value) || 20))}
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">فاصله افقی</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={20}
                    dir="ltr"
                    value={tagGapXMm}
                    onChange={(e) => setTagGapXMm(Math.max(0, Number(e.target.value) || 0))}
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">فاصله عمودی</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={20}
                    dir="ltr"
                    value={tagGapYMm}
                    onChange={(e) => setTagGapYMm(Math.max(0, Number(e.target.value) || 0))}
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">حاشیه کنار</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={20}
                    dir="ltr"
                    value={tagMarginXMm}
                    onChange={(e) => setTagMarginXMm(Math.max(0, Number(e.target.value) || 0))}
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">جابجایی X</label>
                  <input
                    type="number"
                    step="0.5"
                    min={-15}
                    max={15}
                    dir="ltr"
                    value={tagOffsetXMm}
                    onChange={(e) => setTagOffsetXMm(Math.max(-15, Math.min(15, Number(e.target.value) || 0)))}
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#5C5C57] mb-1">جابجایی Y</label>
                  <input
                    type="number"
                    step="0.5"
                    min={-15}
                    max={15}
                    dir="ltr"
                    value={tagOffsetYMm}
                    onChange={(e) => setTagOffsetYMm(Math.max(-15, Math.min(15, Number(e.target.value) || 0)))}
                    className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                  />
                </div>
              </div>

              {/* Manual Typography, Barcode Height & Inner Spacing Controls */}
              <div className="pt-2.5 border-t border-[#D6E8E4] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#171717] text-[11px]">
                    تنظیم دستی فونت‌ها، ارتفاع بارکد و فاصله داخلی لیبل
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const typo = getDefaultTagTypography(tagHeightMm);
                      setTagStoreFontPt(typo.storeFontPt);
                      setTagTitleFontPt(typo.titleFontPt);
                      setTagCodeFontPt(typo.codeFontPt);
                      setTagPriceFontPt(typo.priceFontPt);
                      setTagBarcodeHeightMm(typo.barcodeHeightMm);
                      setTagPaddingXMm(typo.paddingXMm);
                      setTagPaddingYMm(typo.paddingYMm);
                      setTagLineGapMm(typo.lineGapMm);
                      setTagOffsetXMm(0);
                      setTagOffsetYMm(0);
                    }}
                    className="px-2.5 py-1 bg-white hover:bg-[#F7F7F5] text-[#5C5C57] border border-[#D6E8E4] rounded-lg text-[11px] font-semibold transition"
                  >
                    بازنشانی پیش‌فرض فونت‌ها
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-[11px] tabular-nums">
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-1">فونت فروشگاه (pt)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={3.5}
                      max={16}
                      dir="ltr"
                      value={tagStoreFontPt}
                      onChange={(e) => setTagStoreFontPt(Math.max(3.5, Math.min(16, Number(e.target.value) || 5)))}
                      className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-1">فونت کالا (pt)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={3.5}
                      max={18}
                      dir="ltr"
                      value={tagTitleFontPt}
                      onChange={(e) => setTagTitleFontPt(Math.max(3.5, Math.min(18, Number(e.target.value) || 5.5)))}
                      className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-1">ارتفاع بارکد (mm)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={3}
                      max={25}
                      dir="ltr"
                      value={tagBarcodeHeightMm}
                      onChange={(e) => setTagBarcodeHeightMm(Math.max(3, Math.min(25, Number(e.target.value) || 6)))}
                      className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-1">فونت کد (pt)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={3.5}
                      max={14}
                      dir="ltr"
                      value={tagCodeFontPt}
                      onChange={(e) => setTagCodeFontPt(Math.max(3.5, Math.min(14, Number(e.target.value) || 5)))}
                      className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-1">فونت مبلغ (pt)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={4}
                      max={18}
                      dir="ltr"
                      value={tagPriceFontPt}
                      onChange={(e) => setTagPriceFontPt(Math.max(4, Math.min(18, Number(e.target.value) || 6)))}
                      className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-1">حاشیه چپ/راست</label>
                    <input
                      type="number"
                      step="0.2"
                      min={0}
                      max={10}
                      dir="ltr"
                      value={tagPaddingXMm}
                      onChange={(e) => setTagPaddingXMm(Math.max(0, Math.min(10, Number(e.target.value) || 0)))}
                      className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-1">حاشیه بالا/پایین</label>
                    <input
                      type="number"
                      step="0.2"
                      min={0}
                      max={8}
                      dir="ltr"
                      value={tagPaddingYMm}
                      onChange={(e) => setTagPaddingYMm(Math.max(0, Math.min(8, Number(e.target.value) || 0)))}
                      className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5C5C57] mb-1">فاصله خطوط</label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={4}
                      dir="ltr"
                      value={tagLineGapMm}
                      onChange={(e) => setTagLineGapMm(Math.max(0, Math.min(4, Number(e.target.value) || 0)))}
                      className="ledger-input py-1.5 text-xs bg-white text-center font-mono font-bold"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-white border border-[#C6E2DC]">
                <p className="text-[11px] text-[#5C5C57] leading-relaxed">
                  این اسکریپت <strong className="text-[#171717]">فقط</strong> مخصوص لیبل‌زن <strong className="text-[#171717]">POSTEK</strong> است و هیچ کاری به فیش‌پرینتر XP-80 ندارد. اگر پرینتر روشن و USB وصل است اما از لیست ویندوز حذف شده، به‌صورت خودکار USB را اسکن و صف پرینتر را بازیابی می‌کند و ابعاد <strong className="text-[#171717]" dir="ltr">{computeTagRollWidthMm(tagColsPerRow, tagWidthMm, tagGapXMm, tagMarginXMm)}×{Number((tagHeightMm + Math.max(0, tagGapYMm)).toFixed(1))}mm</strong> را روی آن تنظیم می‌کند:
                </p>
                <button
                  type="button"
                  onClick={() =>
                    downloadWindowsPostekAutoSetupBat({
                      widthMm: GARMENT_TAG_LAYOUT_SPECS[tagPresetMode]?.isA4
                        ? 210
                        : computeTagRollWidthMm(tagColsPerRow, tagWidthMm, tagGapXMm, tagMarginXMm),
                      heightMm: GARMENT_TAG_LAYOUT_SPECS[tagPresetMode]?.isA4
                        ? 297
                        : Number((tagHeightMm + Math.max(0, tagGapYMm)).toFixed(1)),
                      printerHint: 'POSTEK',
                    })
                  }
                  className="px-3.5 py-2 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>بازیابی و تنظیم خودکار POSTEK (مجزا)</span>
                </button>
              </div>
            </div>
          </div>
          )}

          {/* Standard Fiscal-Year Document Numbering Settings */}
          {activeSettingsTab === 'general' && (
          <div className="p-4 bg-[#FBFBF9] rounded-xl border border-[#E5E5DF] space-y-3">
            <div className="font-bold text-[#171717] text-xs flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 shrink-0 text-[#0F5C52]" />
              <span>شماره‌گذاری استاندارد اسناد و سال مالی</span>
            </div>
            <p className="text-[11px] text-[#5C5C57] leading-relaxed">
              طبق استاندارد حسابداری، شماره‌گذاری کلیه اسناد شامل <strong>فیش‌های فروش صندوق</strong>، <strong>فاکتورهای خرید و فروش</strong>، <strong>سند حسابداری</strong>، <strong>رسید دریافت و پرداخت</strong>، <strong>هزینه‌ها</strong> و <strong>پشت‌نمره چک‌ها</strong> از عدد <strong>۱</strong> آغاز می‌شود و در ابتدای هر سال مالی جدید به‌صورت خودکار تنظیم می‌گردد.
            </p>

            <label className="flex items-start gap-2.5 cursor-pointer bg-white p-3 rounded-lg border border-[#E5E5DF]">
              <input
                type="checkbox"
                checked={continueInvoiceNumberAcrossYears}
                onChange={(e) => setContinueInvoiceNumberAcrossYears(e.target.checked)}
                className="mt-0.5 accent-[#0F5C52]"
              />
              <div>
                <div className="font-semibold text-[#171717]">
                  ادامه شماره‌گذاری فاکتورها (فروش و خرید) از سال مالی قبل
                </div>
                <div className="text-[#5C5C57] text-[11px] mt-0.5">
                  در صورت فعال‌سازی، شماره فاکتورهای سال جدید به‌جای شروع مجدد از ۱، از آخرین شماره سال مالی قبل ادامه می‌یابد.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer bg-white p-3 rounded-lg border border-[#E5E5DF]">
              <input
                type="checkbox"
                checked={continueChequeBackNumberAcrossYears}
                onChange={(e) => setContinueChequeBackNumberAcrossYears(e.target.checked)}
                className="mt-0.5 accent-[#0F5C52]"
              />
              <div>
                <div className="font-semibold text-[#171717]">
                  ادامه شماره‌گذاری پشت‌نمره چک‌ها از سال مالی قبل
                </div>
                <div className="text-[#5C5C57] text-[11px] mt-0.5">
                  در صورت فعال‌سازی، پشت‌نمره چک‌های ثبت‌شده در سال مالی جدید از آخرین شماره سال قبل ادامه می‌یابد.
                </div>
              </div>
            </label>
          </div>
          )}

          {/* Telegram & Bale Bot Configuration */}
          {activeSettingsTab === 'bots' && (
          <div className="p-4 bg-[#FBFBF9] rounded-xl border border-[#E5E5DF] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFEFEA] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 bg-[#ECF5F3] text-[#0F5C52] rounded-lg flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-[#171717] text-xs">
                    ربات‌های تلگرام و بله (بیجک انبار، فاکتور مشتری و بکاپ خودکار)
                  </div>
                  <div className="text-[11px] text-[#5C5C57] mt-0.5">
                    ارسال بیجک بدون فی به گروه انبار، ارسال فاکتور نهایی برای مشتری و بکاپ ساعتی
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setBotEnabled(!botEnabled)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold text-xs transition shrink-0 ${
                  botEnabled
                    ? 'bg-[#0F5C52] text-white'
                    : 'bg-[#EFEFEA] text-[#5C5C57] hover:bg-[#E5E5DF]'
                }`}
              >
                {botEnabled ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>بکاپ ساعتی فعال</span>
                  </>
                ) : (
                  <span>بکاپ ساعتی غیرفعال</span>
                )}
              </button>
            </div>

            <div className="space-y-4">
              {botEnabled && (
                <div className="p-3 bg-white rounded-xl border border-[#E5E5DF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#0F5C52]" />
                    <div>
                      <div className="font-semibold text-[#171717] text-xs">بازه زمانی ارسال خودکار فایل پشتیبان</div>
                      <div className="text-[11px] text-[#5C5C57]">هر چند ساعت یکبار نسخه پشتیبان به ادمین‌ها ارسال شود؟</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={botIntervalHours}
                      onChange={(e) => setBotIntervalHours(Number(e.target.value))}
                      className="ledger-input py-1.5 text-xs w-auto"
                    >
                      <option value={1}>هر ۱ ساعت یکبار</option>
                      <option value={2}>هر ۲ ساعت یکبار</option>
                      <option value={4}>هر ۴ ساعت یکبار</option>
                      <option value={6}>هر ۶ ساعت یکبار (پیشنهادی)</option>
                      <option value={12}>هر ۱۲ ساعت یکبار</option>
                      <option value={24}>هر ۲۴ ساعت یکبار (روزانه)</option>
                    </select>

                    <button
                      type="button"
                      onClick={handleSendBotTestNow}
                      disabled={isSendingBotTest}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0F5C52] hover:bg-[#0B463E] disabled:opacity-50 text-white rounded-lg font-semibold text-xs transition shrink-0"
                    >
                      {isSendingBotTest ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>در حال ارسال...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>ارسال تستی بکاپ</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Workflow Automation Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex items-start gap-2.5 p-3 bg-white rounded-xl border border-[#E5E5DF] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSendBijakToWarehouseBot}
                    onChange={(e) => setAutoSendBijakToWarehouseBot(e.target.checked)}
                    className="mt-0.5 accent-[#0F5C52]"
                  />
                  <div>
                    <div className="font-semibold text-[#171717] text-xs">ارسال خودکار دستور خروج (عکس بدون فی)</div>
                    <div className="text-[11px] text-[#5C5C57] mt-0.5">
                      بلافاصله پس از ثبت حواله خروج، تصویر و کپشن کامل بدون فی به گروه‌های مجاز ارسال شود.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-3 bg-white rounded-xl border border-[#E5E5DF] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSendFinalizedExitToFactoryBot}
                    onChange={(e) => setAutoSendFinalizedExitToFactoryBot(e.target.checked)}
                    className="mt-0.5 accent-[#0F5C52]"
                  />
                  <div>
                    <div className="font-semibold text-[#171717] text-xs">ارسال خودکار خروج نهایی با بارکد (بدون فی)</div>
                    <div className="text-[11px] text-[#5C5C57] mt-0.5">
                      پس از نهایی‌سازی وزن با بارکد، عکس و کپشن کامل وزن‌ها بدون فی به گروه خروج از کارخانه ارسال شود.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-3 bg-white rounded-xl border border-[#E5E5DF] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSendInvoiceToCustomerBot}
                    onChange={(e) => setAutoSendInvoiceToCustomerBot(e.target.checked)}
                    className="mt-0.5 accent-[#0F5C52]"
                  />
                  <div>
                    <div className="font-semibold text-[#171717] text-xs">ارسال خودکار PDF فاکتور به مشتری</div>
                    <div className="text-[11px] text-[#5C5C57] mt-0.5">
                      پس از تایید وزن و صدور فاکتور، فایل PDF رسمی فاکتور برای شناسه تلگرام/بله مشتری ارسال شود.
                    </div>
                  </div>
                </label>
              </div>

              {/* Test Results Banner */}
              {botTestResults && (
                <div className="p-3.5 bg-white border border-[#E5E5DF] rounded-xl text-xs space-y-1.5">
                  <div className="font-bold text-[#171717] border-b border-[#EFEFEA] pb-1.5 flex items-center justify-between">
                    <span>گزارش آخرین ارسال:</span>
                    <button
                      type="button"
                      onClick={() => setBotTestResults(null)}
                      className="text-[#8A8A82] hover:text-[#171717] text-[10px]"
                    >
                      بستن
                    </button>
                  </div>
                  {botTestResults.length === 0 ? (
                    <div className="text-[#B45309] text-[11px]">هیچ کانال تلگرام یا بله‌ای فعال/تنظیم نشده است.</div>
                  ) : (
                    botTestResults.map((r, i) => (
                      <div key={i} className="flex items-center justify-between text-[11px]">
                        <span className="flex items-center gap-1.5 text-[#171717]">
                          <span className={r.success ? 'text-[#15803D] font-bold' : 'text-[#B91C1C] font-bold'}>
                            {r.success ? '✓' : '✗'}
                          </span>
                          <span>
                            {r.platform === 'telegram' ? 'ربات تلگرام' : 'ربات بله'}
                            {r.groupName ? ` · ${r.groupName}` : ''} (چت: {r.targetChatId})
                          </span>
                        </span>
                        <span className={r.success ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                          {r.message}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Telegram Bot Config */}
                <div className="p-4 bg-white rounded-xl border border-[#E5E5DF] space-y-3">
                  <div className="flex items-center justify-between border-b border-[#EFEFEA] pb-2.5">
                    <span className="font-bold text-[#171717] text-xs">تنظیمات ربات تلگرام</span>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={telegramEnabled}
                        onChange={(e) => setTelegramEnabled(e.target.checked)}
                        className="accent-[#0F5C52]"
                      />
                      <span className="text-[11px] font-semibold text-[#5C5C57]">فعال‌سازی</span>
                    </label>
                  </div>

                  <div className="space-y-2.5">
                    <div>
                      <label className="ledger-label">توکن ربات تلگرام (Bot Token)</label>
                      <input
                        type="password"
                        value={telegramBotToken}
                        onChange={(e) => setTelegramBotToken(e.target.value)}
                        placeholder="مثال: 123456789:AAHk..."
                        disabled={!telegramEnabled}
                        className="ledger-input disabled:bg-[#F7F7F5] font-mono text-left text-xs"
                      />
                      <div className="text-[10px] text-[#8A8A82] mt-1">
                        از طریق @BotFather در تلگرام ساخته می‌شود.
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="ledger-label mb-0">ادمین‌های دریافت بکاپ خودکار (حداکثر ۳ نفر)</label>
                        <span className="text-[10px] font-semibold text-[#0F5C52] bg-[#ECF5F3] px-2 py-0.5 rounded-md tabular-nums whitespace-nowrap">
                          {telegramAdminSlots.filter((s) => s.trim()).length} از ۳
                        </span>
                      </div>
                      {[0, 1, 2].map((idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                          <span className="col-span-1 text-[11px] font-bold text-[#8A8A82] text-center tabular-nums">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            value={telegramAdminNames[idx]}
                            onChange={(e) => {
                              const next: [string, string, string] = [...telegramAdminNames] as [string, string, string];
                              next[idx] = e.target.value;
                              setTelegramAdminNames(next);
                            }}
                            placeholder={idx === 0 ? 'نام (مثلاً مدیر)' : idx === 1 ? 'نام (مثلاً حسابدار)' : 'نام ادمین ۳'}
                            disabled={!telegramEnabled}
                            className="col-span-4 ledger-input disabled:bg-[#F7F7F5] text-xs py-1.5"
                          />
                          <div className="col-span-7 relative">
                            <input
                              type="text"
                              dir="ltr"
                              autoComplete="off"
                              value={telegramAdminSlots[idx]}
                              onChange={(e) => {
                                const next: [string, string, string] = [...telegramAdminSlots] as [string, string, string];
                                next[idx] = e.target.value;
                                setTelegramAdminSlots(next);
                              }}
                              placeholder="Chat ID عددی"
                              disabled={!telegramEnabled}
                              className="ledger-input disabled:bg-[#F7F7F5] font-mono text-left text-xs py-1.5 pl-7"
                            />
                            {telegramEnabled && (telegramAdminSlots[idx] || telegramAdminNames[idx]) && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextIds: [string, string, string] = [...telegramAdminSlots] as [string, string, string];
                                  const nextNames: [string, string, string] = [...telegramAdminNames] as [string, string, string];
                                  nextIds[idx] = '';
                                  nextNames[idx] = '';
                                  setTelegramAdminSlots(nextIds);
                                  setTelegramAdminNames(nextNames);
                                }}
                                title="پاک کردن این ادمین"
                                className="absolute left-1.5 top-1/2 -translate-y-1/2 p-0.5 text-[#8A8A82] hover:text-[#B91C1C] transition"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div>
                      <label className="ledger-label">شناسه گروه انبار تلگرام (جهت بیجک بدون فی)</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={telegramWarehouseChatIds}
                        onChange={(e) => setTelegramWarehouseChatIds(e.target.value)}
                        placeholder="مثال: -1001234567890"
                        disabled={!telegramEnabled}
                        className="ledger-input disabled:bg-[#F7F7F5] font-mono text-left text-xs"
                      />
                    </div>

                    <div className="pt-2 border-t border-[#EFEFEA] flex flex-col gap-1.5">
                      <button
                        type="button"
                        disabled={!telegramEnabled || platformTesting.telegram}
                        onClick={() => void handleTestBotPlatform('telegram')}
                        className="w-full py-2 px-3 rounded-lg bg-[#ECF5F3] hover:bg-[#DCEEE9] disabled:opacity-50 border border-[#C6E2DC] text-[#0F5C52] text-[11px] font-bold flex items-center justify-center gap-1.5 transition"
                      >
                        {platformTesting.telegram ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Radio className="w-3.5 h-3.5" />
                        )}
                        <span>تست اتصال و ارسال پیام تستی تلگرام</span>
                      </button>
                      {platformTestStatus.telegram && (
                        <div
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium ${
                            platformTestStatus.telegram.ok
                              ? 'bg-[#ECF5F3] text-[#0F5C52]'
                              : 'bg-[#FEF2F2] text-[#B91C1C]'
                          }`}
                        >
                          {platformTestStatus.telegram.text}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bale Bot Config */}
                <div className="p-4 bg-white rounded-xl border border-[#E5E5DF] space-y-3">
                  <div className="flex items-center justify-between border-b border-[#EFEFEA] pb-2.5">
                    <span className="font-bold text-[#171717] text-xs">تنظیمات ربات بله (Bale)</span>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={baleEnabled}
                        onChange={(e) => setBaleEnabled(e.target.checked)}
                        className="accent-[#0F5C52]"
                      />
                      <span className="text-[11px] font-semibold text-[#5C5C57]">فعال‌سازی</span>
                    </label>
                  </div>

                  <div className="space-y-2.5">
                    <div>
                      <label className="ledger-label">توکن ربات بله (Bale Bot Token)</label>
                      <input
                        type="password"
                        value={baleBotToken}
                        onChange={(e) => setBaleBotToken(e.target.value)}
                        placeholder="مثال: 123456789:abcdef..."
                        disabled={!baleEnabled}
                        className="ledger-input disabled:bg-[#F7F7F5] font-mono text-left text-xs"
                      />
                      <div className="text-[10px] text-[#8A8A82] mt-1">
                        از طریق بازوی @BotFather در پیام‌رسان بله دریافت می‌شود.
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="ledger-label mb-0">ادمین‌های دریافت بکاپ خودکار بله (حداکثر ۳ نفر)</label>
                        <span className="text-[10px] font-semibold text-[#0F5C52] bg-[#ECF5F3] px-2 py-0.5 rounded-md tabular-nums whitespace-nowrap">
                          {baleAdminSlots.filter((s) => s.trim()).length} از ۳
                        </span>
                      </div>
                      {[0, 1, 2].map((idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                          <span className="col-span-1 text-[11px] font-bold text-[#8A8A82] text-center tabular-nums">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            value={baleAdminNames[idx]}
                            onChange={(e) => {
                              const next: [string, string, string] = [...baleAdminNames] as [string, string, string];
                              next[idx] = e.target.value;
                              setBaleAdminNames(next);
                            }}
                            placeholder={idx === 0 ? 'نام (مثلاً مدیر)' : idx === 1 ? 'نام (مثلاً حسابدار)' : 'نام ادمین ۳'}
                            disabled={!baleEnabled}
                            className="col-span-4 ledger-input disabled:bg-[#F7F7F5] text-xs py-1.5"
                          />
                          <div className="col-span-7 relative">
                            <input
                              type="text"
                              dir="ltr"
                              autoComplete="off"
                              value={baleAdminSlots[idx]}
                              onChange={(e) => {
                                const next: [string, string, string] = [...baleAdminSlots] as [string, string, string];
                                next[idx] = e.target.value;
                                setBaleAdminSlots(next);
                              }}
                              placeholder="Chat ID عددی"
                              disabled={!baleEnabled}
                              className="ledger-input disabled:bg-[#F7F7F5] font-mono text-left text-xs py-1.5 pl-7"
                            />
                            {baleEnabled && (baleAdminSlots[idx] || baleAdminNames[idx]) && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextIds: [string, string, string] = [...baleAdminSlots] as [string, string, string];
                                  const nextNames: [string, string, string] = [...baleAdminNames] as [string, string, string];
                                  nextIds[idx] = '';
                                  nextNames[idx] = '';
                                  setBaleAdminSlots(nextIds);
                                  setBaleAdminNames(nextNames);
                                }}
                                title="پاک کردن این ادمین"
                                className="absolute left-1.5 top-1/2 -translate-y-1/2 p-0.5 text-[#8A8A82] hover:text-[#B91C1C] transition"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div>
                      <label className="ledger-label">شناسه گروه انبار بله (پیش‌فرض/قدیمی)</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={baleWarehouseChatIds}
                        onChange={(e) => setBaleWarehouseChatIds(e.target.value)}
                        placeholder="مثال: 123456789"
                        disabled={!baleEnabled}
                        className="ledger-input disabled:bg-[#F7F7F5] font-mono text-left text-xs"
                      />
                    </div>

                    <div className="pt-2 border-t border-[#EFEFEA] flex flex-col gap-1.5">
                      <button
                        type="button"
                        disabled={!baleEnabled || platformTesting.bale}
                        onClick={() => void handleTestBotPlatform('bale')}
                        className="w-full py-2 px-3 rounded-lg bg-[#ECF5F3] hover:bg-[#DCEEE9] disabled:opacity-50 border border-[#C6E2DC] text-[#0F5C52] text-[11px] font-bold flex items-center justify-center gap-1.5 transition"
                      >
                        {platformTesting.bale ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Radio className="w-3.5 h-3.5" />
                        )}
                        <span>تست اتصال و ارسال پیام تستی بله</span>
                      </button>
                      {platformTestStatus.bale && (
                        <div
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium ${
                            platformTestStatus.bale.ok
                              ? 'bg-[#ECF5F3] text-[#0F5C52]'
                              : 'bg-[#FEF2F2] text-[#B91C1C]'
                          }`}
                        >
                          {platformTestStatus.bale.text}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Multi-Group Warehouse & Factory Exit Channels */}
              <div className="p-4 bg-white rounded-xl border border-[#E5E5DF] space-y-3">
                <div className="flex items-center justify-between border-b border-[#EFEFEA] pb-2">
                  <div>
                    <div className="font-bold text-[#171717] text-xs flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-[#0F5C52]" />
                      <span>گروه‌های انبار و خروج از کارخانه ({warehouseGroups.length} گروه)</span>
                    </div>
                    <div className="text-[11px] text-[#5C5C57] mt-0.5">
                      می‌توانید چندین گروه تعریف کنید و مشخص کنید هر گروه «دستور خروج اولیه (عکس بدون فی)» یا «وزن خروجی نهایی با بارکد (عکس بدون فی)» را دریافت کند.
                    </div>
                  </div>
                </div>

                {/* Add Group Row */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end bg-[#FBFBF9] border border-[#EFEFEA] rounded-xl p-3">
                  <div className="md:col-span-3">
                    <label className="ledger-label">نام گروه</label>
                    <input
                      type="text"
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      placeholder="مثلاً: گروه خروج از کارخانه"
                      className="ledger-input text-xs"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="ledger-label">پیام‌رسان</label>
                    <select
                      value={newGroupPlatform}
                      onChange={(e) => setNewGroupPlatform(e.target.value as 'telegram' | 'bale')}
                      className="ledger-input text-xs"
                    >
                      <option value="telegram">تلگرام</option>
                      <option value="bale">بله</option>
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <label className="ledger-label">شناسه عددی گروه</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={newGroupChatId}
                      onChange={(e) => setNewGroupChatId(e.target.value)}
                      placeholder="-1001234567890"
                      className="ledger-input font-mono text-left text-xs"
                    />
                  </div>
                  <div className="md:col-span-3 flex flex-col gap-1.5 text-[11px] text-[#171717]">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newGroupDispatchOrder}
                        onChange={(e) => setNewGroupDispatchOrder(e.target.checked)}
                        className="accent-[#0F5C52]"
                      />
                      <span>دستور خروج (بدون فی)</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newGroupFinalizedExit}
                        onChange={(e) => setNewGroupFinalizedExit(e.target.checked)}
                        className="accent-[#0F5C52]"
                      />
                      <span>خروج نهایی با بارکد (بدون فی)</span>
                    </label>
                  </div>
                  <div className="md:col-span-1">
                    <button
                      type="button"
                      onClick={handleAddWarehouseGroup}
                      className="w-full py-2 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {warehouseGroups.length === 0 ? (
                  <div className="text-[11px] text-[#8A8A82] p-2.5 bg-[#FBFBF9] border border-dashed border-[#E5E5DF] rounded-lg">
                    هنوز گروهی ثبت نشده است. در صورت خالی بودن، از شناسه‌های قدیمی گروه انبار بالا استفاده می‌شود.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {warehouseGroups.map((grp) => (
                      <div
                        key={grp.id}
                        className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 p-2.5 bg-[#FBFBF9] border border-[#E5E5DF] rounded-lg text-xs"
                      >
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <input
                            type="checkbox"
                            checked={grp.enabled}
                            onChange={(e) =>
                              setWarehouseGroups((prev) =>
                                prev.map((g) => (g.id === grp.id ? { ...g, enabled: e.target.checked } : g))
                              )
                            }
                            className="accent-[#0F5C52]"
                          />
                          <span className="font-bold text-[#171717]">{grp.name}</span>
                          <span className="px-2 py-0.5 bg-white border border-[#E5E5DF] rounded text-[10px] font-semibold text-[#5C5C57]">
                            {grp.platform === 'telegram' ? 'تلگرام' : 'بله'}
                          </span>
                          <span dir="ltr" className="font-mono text-[11px] text-[#5C5C57]">
                            {grp.chatId}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 flex-wrap text-[11px]">
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={grp.receiveDispatchOrder}
                              onChange={(e) =>
                                setWarehouseGroups((prev) =>
                                  prev.map((g) =>
                                    g.id === grp.id ? { ...g, receiveDispatchOrder: e.target.checked } : g
                                  )
                                )
                              }
                              className="accent-[#0F5C52]"
                            />
                            <span>دستور خروج</span>
                          </label>
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={grp.receiveFinalizedExit}
                              onChange={(e) =>
                                setWarehouseGroups((prev) =>
                                  prev.map((g) =>
                                    g.id === grp.id ? { ...g, receiveFinalizedExit: e.target.checked } : g
                                  )
                                )
                              }
                              className="accent-[#0F5C52]"
                            />
                            <span>خروج نهایی بارکد</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setWarehouseGroups((prev) => prev.filter((g) => g.id !== grp.id))}
                            title="حذف گروه"
                            className="p-1 text-[#8A8A82] hover:text-[#B91C1C] transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Authorized Report Managers & Role-Based Interactive Bot Menu */}
              <div className="p-4 bg-white rounded-xl border border-[#E5E5DF] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EFEFEA] pb-2.5">
                  <div>
                    <div className="font-bold text-[#171717] text-xs flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#0F5C52]" />
                      <span>ربات تعاملی هوشمند با منوی مبتنی بر سطح دسترسی (RBAC)</span>
                    </div>
                    <div className="text-[11px] text-[#5C5C57] mt-0.5">
                      منوی ربات برای هر کاربر به‌صورت خودکار مطابق دسترسی او نمایش داده می‌شود: ادمین (کامل)، کاربر سامانه (بر اساس بخش‌ها و مجوزها در مدیریت کاربران)، مشتری (فقط فاکتورها و مانده حساب خودش).
                    </div>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer shrink-0 bg-[#ECF5F3] border border-[#C6E2DC] px-3 py-1.5 rounded-lg">
                    <input
                      type="checkbox"
                      checked={interactiveBotEnabled}
                      onChange={(e) => setInteractiveBotEnabled(e.target.checked)}
                      className="accent-[#0F5C52]"
                    />
                    <span className="text-xs font-bold text-[#0F5C52]">فعال‌سازی پاسخ‌گویی ربات</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="ledger-label">شناسه مدیران مجاز دریافت PDF بدهکاران/بستانکاران (تلگرام)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={telegramReportManagerChatIds}
                      onChange={(e) => setTelegramReportManagerChatIds(e.target.value)}
                      placeholder="با کاما جدا کنید: 123456789, 987654321"
                      className="ledger-input font-mono text-left text-xs"
                    />
                  </div>
                  <div>
                    <label className="ledger-label">شناسه مدیران مجاز دریافت PDF بدهکاران/بستانکاران (بله)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={baleReportManagerChatIds}
                      onChange={(e) => setBaleReportManagerChatIds(e.target.value)}
                      placeholder="با کاما جدا کنید: 123456789, 987654321"
                      className="ledger-input font-mono text-left text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-start gap-2.5 p-2.5 bg-[#FBFBF9] border border-[#E5E5DF] rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowCustomerInvoiceLookup}
                      onChange={(e) => setAllowCustomerInvoiceLookup(e.target.checked)}
                      className="mt-0.5 accent-[#0F5C52]"
                    />
                    <div>
                      <div className="font-semibold text-[#171717] text-xs">اجازه دریافت فاکتور با کد تفصیلی برای مشتریان</div>
                      <div className="text-[11px] text-[#5C5C57]">مشتری با ارسال دستور /factor کد_تفصیلی ۴_رقم_موبایل فاکتور خود را دریافت کند.</div>
                    </div>
                  </label>
                  <label className="flex items-start gap-2.5 p-2.5 bg-[#FBFBF9] border border-[#E5E5DF] rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requireCustomerMobileVerification}
                      onChange={(e) => setRequireCustomerMobileVerification(e.target.checked)}
                      className="mt-0.5 accent-[#0F5C52]"
                    />
                    <div>
                      <div className="font-semibold text-[#171717] text-xs">الزام تایید ۴ رقم آخر موبایل (امنیتی)</div>
                      <div className="text-[11px] text-[#5C5C57]">پیشنهاد می‌شود برای جلوگیری از دسترسی غیرمجاز به فاکتور مشتریان همیشه فعال بماند.</div>
                    </div>
                  </label>
                </div>

                <div className="p-2.5 bg-[#F4F9F8] border border-[#C6E2DC] rounded-lg text-[11px] text-[#0B463E] space-y-1">
                  <div className="font-bold">راهنمای منوها و دستورات ربات:</div>
                  <div>• <strong>ادمین و کاربران سامانه:</strong> شناسه تلگرام/بله هر کاربر را در بخش «کاربران و عملکرد» ثبت کنید تا دقیقاً منوی مطابق مجوزهای همان کاربر نمایش داده شود.</div>
                  <div>• <strong>مشتریان متصل‌شده:</strong> دکمه‌های اختصاصی «فاکتورهای من»، «مانده حساب من» و «آخرین فاکتور (PDF)» را می‌بینند و به هیچ گزارش دیگری دسترسی ندارند.</div>
                  <div>• <strong>دستورات سریع:</strong> <span dir="ltr" className="font-mono">/start</span> • <span dir="ltr" className="font-mono">/debtors</span> • <span dir="ltr" className="font-mono">/creditors</span> • <span dir="ltr" className="font-mono">/report</span> • <span dir="ltr" className="font-mono">/factor 1001 4567</span></div>
                </div>
              </div>
            </div>

            {/* PostgreSQL-backed Bot Dispatch History */}
            <div className="pt-3 border-t border-[#EFEFEA] space-y-2">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-[#171717] text-[11px] flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-[#0F5C52]" />
                  <span>تاریخچه ارسال‌های ربات ({botBackupLogs.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => refreshServerDiagnostics()}
                  className="text-[10px] px-2 py-1 bg-white border border-[#E5E5DF] rounded-lg hover:bg-[#F7F7F5] font-semibold text-[#5C5C57] flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>بروزرسانی</span>
                </button>
              </div>

              {botBackupLogs.length === 0 ? (
                <div className="p-2.5 bg-white border border-dashed border-[#E5E5DF] rounded-lg text-[11px] text-[#8A8A82]">
                  هنوز گزارشی از ارسال ربات ثبت نشده است.
                </div>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {botBackupLogs.slice(0, 8).map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white border border-[#EFEFEA] rounded-lg text-[11px]"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span
                          className={`font-semibold text-[10px] ${
                            log.status === 'success' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {log.status === 'success' ? 'موفق' : 'ناموفق'}
                        </span>
                        <span className="font-semibold text-[#171717]">
                          {log.platform === 'bale' ? 'بله' : 'تلگرام'}
                        </span>
                        <span className="font-mono text-[#8A8A82]">{log.target_chat_id}</span>
                        <span className="text-[#5C5C57] truncate">{log.message}</span>
                      </div>
                      <div className="font-mono text-[10px] text-[#8A8A82] shrink-0">
                        v{log.db_version} • {log.file_size_kb}KB
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          )}

          <div className="flex justify-end pt-2 border-t border-[#EFEFEA]">
            <button
              type="submit"
              className="flex items-center gap-1.5 px-5 py-2.5 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-xl font-semibold transition"
            >
              <Save className="w-4 h-4" />
              <span>ذخیره تغییرات تنظیمات</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB: DATABASE, FINANCIAL YEARS, BACKUP & WIPE */}
      {activeSettingsTab === 'database' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
          {/* Database Engine Card */}
          <div className="bg-white rounded-2xl border border-[#E5E5DF] p-4 space-y-3">
            <div className="font-bold text-[#171717] text-xs flex items-center justify-between border-b border-[#EFEFEA] pb-2.5">
              <div className="flex items-center gap-1.5">
                <Database className="w-4 h-4 text-[#0F5C52]" />
                <span>پایگاه‌داده متمرکز PostgreSQL</span>
              </div>
              <span className="text-[10px] px-2 py-0.5 bg-[#F2F2EE] text-[#5C5C57] rounded-md font-mono font-semibold">
                v{dbEngineInfo.version} • #{dbEngineInfo.seqId}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2.5 bg-[#FBFBF9] rounded-xl border border-[#EFEFEA]">
                <span className="text-[#8A8A82] block text-[10px]">حالت موتور</span>
                <span className="font-semibold text-[#171717] mt-0.5 block">
                  {dbEngineInfo.dbEngine === 'postgresql-external' ? 'سرور PostgreSQL مجزا' : 'PostgreSQL داخلی'}
                </span>
              </div>
              <div className="p-2.5 bg-[#FBFBF9] rounded-xl border border-[#EFEFEA]">
                <span className="text-[#8A8A82] block text-[10px]">کلاینت‌های متصل</span>
                <span className="font-mono font-bold text-[#0F5C52] mt-0.5 block tabular-nums">
                  {dbEngineInfo.connectedClients || 1} دستگاه آنلاین
                </span>
              </div>
            </div>

            {dbEngineInfo.lanUrls && dbEngineInfo.lanUrls.length > 0 && (
              <div className="p-2.5 bg-[#ECF5F3]/70 border border-[#C6E2DC] rounded-xl space-y-1">
                <div className="text-[10px] font-semibold text-[#0F5C52] flex items-center gap-1">
                  <Network className="w-3 h-3" />
                  <span>لینک شبکه اشتراک دیتابیس شرکت:</span>
                </div>
                {dbEngineInfo.lanUrls.map((url) => (
                  <div key={url} dir="ltr" className="font-mono text-[11px] text-[#171717] font-semibold truncate">
                    {url}
                  </div>
                ))}
              </div>
            )}

            {/* Electron Server/Client Mode Controls */}
            {electronStatus && (
              <div className="p-3 bg-[#FBFBF9] border border-[#E5E5DF] rounded-xl space-y-2">
                <div className="font-semibold text-[#171717] text-[11px] flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Server className="w-3.5 h-3.5 text-[#0F5C52]" />
                    <span>تنظیمات سرور شبکه</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#5C5C57]">
                    {electronStatus.mode === 'server' ? 'حالت سرور' : 'حالت کلاینت'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    value={electronPortInput}
                    onChange={(e) => setElectronPortInput(e.target.value)}
                    className="w-20 bg-white border border-[#E5E5DF] rounded-lg px-2 py-1 font-mono text-center text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.electronAPI) return;
                      try {
                        const st = await window.electronAPI.setServerPort(Number(electronPortInput) || 3000);
                        setElectronStatus(st);
                        setElectronFeedback(`پورت سرور روی ${st.port} تنظیم شد.`);
                      } catch (e: any) {
                        setElectronFeedback(e?.message || 'خطا در تغییر پورت');
                      }
                    }}
                    className="px-2.5 py-1 bg-[#0F5C52] text-white rounded-lg font-semibold text-[10px]"
                  >
                    ذخیره پورت
                  </button>
                  <button
                    type="button"
                    onClick={() => window.electronAPI?.openDataDirectory()}
                    className="px-2 py-1 bg-white border border-[#E5E5DF] rounded-lg text-[#5C5C57] font-semibold text-[10px] flex items-center gap-1"
                  >
                    <FolderOpen className="w-3 h-3 text-[#B45309]" />
                    <span>پوشه دیتابیس</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    dir="ltr"
                    value={remoteUrlInput}
                    onChange={(e) => setRemoteUrlInput(e.target.value)}
                    placeholder="http://192.168.1.50:3000"
                    className="flex-1 bg-white border border-[#E5E5DF] rounded-lg px-2 py-1 font-mono text-[10px]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.electronAPI || !remoteUrlInput.trim()) return;
                      const st = await window.electronAPI.connectRemoteServer(remoteUrlInput.trim());
                      setElectronStatus(st);
                      setElectronFeedback(`اتصال به سرور ${remoteUrlInput.trim()} برقرار شد.`);
                    }}
                    className="px-2 py-1 bg-[#171717] text-white rounded-lg font-semibold text-[10px]"
                  >
                    اتصال کلاینت
                  </button>
                </div>

                {electronStatus.mode === 'client' && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.electronAPI) return;
                      const st = await window.electronAPI.switchMode('server', '');
                      setElectronStatus(st);
                      setElectronFeedback('سرور محلی PostgreSQL فعال شد.');
                    }}
                    className="w-full py-1.5 bg-[#0F5C52] text-white rounded-lg font-semibold text-[10px]"
                  >
                    بازگشت به حالت سرور محلی PostgreSQL
                  </button>
                )}

                {electronFeedback && (
                  <div className="text-[10px] font-semibold text-[#0F5C52]">{electronFeedback}</div>
                )}
              </div>
            )}

            {/* Recent Chronological Sync Mutations */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold text-[#5C5C57]">
                <span>آخرین تغییرات همگام‌سازی:</span>
                <button
                  type="button"
                  onClick={() => refreshServerDiagnostics()}
                  className="text-[#0F5C52] hover:underline"
                >
                  بروزرسانی
                </button>
              </div>
              {syncMutations.length === 0 ? (
                <div className="text-[10px] text-[#8A8A82]">در انتظار ثبت اولین تراکنش همگام‌سازی...</div>
              ) : (
                <div className="max-h-28 overflow-y-auto space-y-1">
                  {syncMutations.slice(0, 5).map((m) => (
                    <div
                      key={m.seq_id}
                      className="flex items-center justify-between bg-[#FBFBF9] border border-[#EFEFEA] px-2 py-1 rounded text-[10px] font-mono"
                    >
                      <span className="text-[#5C5C57] truncate">
                        #{m.seq_id} • v{m.version} • {m.operation}
                      </span>
                      <span className="text-[#8A8A82] shrink-0">{m.client_id.slice(0, 12)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Financial Years Card */}
          <div className="bg-white rounded-2xl border border-[#E5E5DF] p-4 space-y-3">
            <div className="font-bold text-[#171717] text-xs flex items-center justify-between border-b border-[#EFEFEA] pb-2.5">
              <div className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#0F5C52]" />
                <span>مدیریت سال‌های مالی</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddYear(!showAddYear)}
                className="text-[11px] text-[#0F5C52] hover:underline font-semibold flex items-center gap-0.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>سال جدید</span>
              </button>
            </div>

            {showAddYear && (
              <div className="p-2.5 bg-[#FBFBF9] rounded-xl border border-[#EFEFEA] space-y-2">
                <label className="ledger-label text-[11px]">شماره سال مالی جدید (مثلاً ۱۴۰۴)</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newYearInput}
                    onChange={(e) => setNewYearInput(e.target.value)}
                    placeholder="1404"
                    className="ledger-input py-1.5 font-mono text-center"
                  />
                  <button
                    type="button"
                    onClick={handleAddNewYear}
                    className="px-3 py-1.5 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-lg font-semibold"
                  >
                    ثبت
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {financialYears.length === 0 ? (
                <div className="p-3 text-center text-[#8A8A82] bg-[#FBFBF9] rounded-xl text-xs">
                  هیچ سال مالی تعریف نشده است.
                </div>
              ) : (
                financialYears.map((fy) => {
                  const isActive = fy.year === settings.financialYear;
                  return (
                    <div
                      key={fy.year}
                      className={`flex items-center justify-between p-2.5 rounded-xl border ${
                        isActive
                          ? 'bg-[#ECF5F3] border-[#C6E2DC] text-[#0F5C52] font-semibold'
                          : 'bg-[#FBFBF9] border-[#EFEFEA] text-[#5C5C57]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs">{fy.year}</span>
                        <span className="text-[11px] truncate">{fy.title}</span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {fy.isClosed ? (
                          <span className="text-[10px] text-[#8A8A82] font-medium">بسته شده</span>
                        ) : (
                          <span className="text-[10px] text-[#15803D] font-semibold">فعال</span>
                        )}

                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => switchFinancialYear(fy.year)}
                            className="text-[10px] text-[#0F5C52] hover:underline font-semibold px-1"
                          >
                            انتخاب
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsYearEndModalOpen(true)}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-3 bg-[#FBFBF9] hover:bg-[#ECF5F3] text-[#171717] hover:text-[#0F5C52] border border-[#E5E5DF] rounded-xl font-semibold transition"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>عملیات بستن سال مالی</span>
            </button>
          </div>

          {/* Backup & Database Maintenance (PostgreSQL SQL ONLY) */}
          <div className="bg-white rounded-2xl border border-[#E5E5DF] p-4 space-y-3">
            <div className="font-bold text-[#171717] text-xs flex items-center justify-between border-b border-[#EFEFEA] pb-2.5">
              <div className="flex items-center gap-1.5">
                <Database className="w-4 h-4 text-[#0F5C52]" />
                <span>پشتیبان‌گیری اختصاصی PostgreSQL</span>
              </div>
              <span className="text-[10px] text-[#0F5C52] font-semibold font-mono">
                SQL Dump (.sql)
              </span>
            </div>

            <p className="text-[#5C5C57] text-[11px] leading-relaxed">
              پشتیبان‌گیری و بازیابی سامانه به‌صورت انحصاری در قالب استاندارد <strong className="font-mono text-[#171717]">PostgreSQL (.sql)</strong> انجام می‌شود و قابل اجرا در pgAdmin و psql نیز هست.
            </p>

            {sqlFeedback && (
              <div
                className={`p-2.5 rounded-xl text-[11px] font-semibold flex items-center gap-2 border ${
                  sqlFeedback.type === 'success'
                    ? 'bg-[#ECF5F3] text-[#0F5C52] border-[#C6E2DC]'
                    : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                }`}
              >
                {sqlFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{sqlFeedback.text}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsBackupModalOpen(true)}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 bg-[#0F5C52] hover:bg-[#0B463E] text-white rounded-xl font-semibold transition"
            >
              <History className="w-4 h-4" />
              <span>مدیریت آرشیو و بازیابی SQL ({autoBackupSnapshots.length})</span>
            </button>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => void exportDatabaseSQL()}
                className="flex items-center justify-center gap-1.5 py-2 px-2.5 bg-white hover:bg-[#F7F7F5] text-[#171717] border border-[#E5E5DF] rounded-xl font-semibold transition text-[11px]"
              >
                <Download className="w-3.5 h-3.5 text-[#0F5C52]" />
                <span>دانلود SQL پستگرس</span>
              </button>

              <label className="flex items-center justify-center gap-1.5 py-2 px-2.5 bg-white hover:bg-[#F7F7F5] text-[#171717] border border-[#E5E5DF] rounded-xl font-semibold cursor-pointer transition text-[11px]">
                <Upload className="w-3.5 h-3.5 text-[#5C5C57]" />
                <span>بازیابی فایل .sql</span>
                <input type="file" accept=".sql" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#FECACA] p-4 space-y-2.5">
            <div className="font-bold text-[#B91C1C] text-xs flex items-center gap-1.5 border-b border-[#FEE2E2] pb-2">
              <Trash2 className="w-4 h-4 text-[#B91C1C]" />
              <span>خام‌سازی اطلاعات سامانه</span>
            </div>
            <p className="text-[#5C5C57] text-[11px] leading-relaxed">
              پاکسازی کامل دیتا برای شروع از صفر (یا فقط حذف اسناد و فاکتورها با حفظ کالاها و اشخاص). این عملیات دارای <strong className="text-[#991B1B]">تایید دو مرحله‌ای</strong> است و قبل از اجرا اسنپ‌شات ایمنی ذخیره می‌شود.
            </p>
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="w-full py-2 px-3 bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-xl font-semibold transition flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>شروع خام‌سازی با تایید دو مرحله‌ای</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB: SECURITY, MCP & API PROXY (ADMIN ONLY) */}
      {activeSettingsTab === 'security_ai' && isAdmin && hasUsers && (
        <div className="space-y-3">
          <McpServerSection />
          <ApiProxySecuritySection />
        </div>
      )}

      {/* Two-Step Raw Data Wipe Confirmation Modal */}
      {confirmResetOpen && (
        <TwoStepDataWipeModal
          counts={{
            invoices: invoices.length,
            vouchers: vouchers.length,
            expenses: expenses.length,
            cheques: cheques.length,
            products: products.length,
            contacts: contacts.length,
            bankAccounts: bankAccounts.length,
            cashClosings: cashRegisterClosings.length,
            warehouseReceipts: warehouseReceipts.length,
          }}
          onDownloadSafetyBackup={exportDatabaseSQL}
          onConfirmWipe={async (mode) => {
            const res = await clearAllDataToZero(mode);
            if (res.ok) {
              setSqlFeedback({
                type: 'success',
                text:
                  mode === 'transactions_only'
                    ? 'تمام فاکتورها، اسناد، هزینه‌ها، چک‌ها و بستن صندوق‌ها پاکسازی شد و کالاها/اشخاص حفظ شدند.'
                    : 'پایگاه‌داده با موفقیت به صورت کامل خام‌سازی شد و آماده شروع از صفر است.',
              });
            }
            return res;
          }}
          onClose={() => setConfirmResetOpen(false)}
        />
      )}

      {/* Backup Modal */}
      {isBackupModalOpen && (
        <BackupManagerModal onClose={() => setIsBackupModalOpen(false)} />
      )}

      {/* Year-End Closing Modal */}
      {isYearEndModalOpen && (
        <YearEndClosingModal onClose={() => setIsYearEndModalOpen(false)} />
      )}
    </div>
  );
};


