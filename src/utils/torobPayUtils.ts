import type { FinancialTransaction, Invoice, JournalVoucher } from '../types/accounting';

export const TOROB_PAY_CONTACT_ID = 'cnt-torobpay';
export const TOROB_PAY_CONTACT_NAME = 'ترب‌پی (تسویه اعتباری)';
export const TOROB_PAY_ACCOUNT_CODE = '10302';
export const TOROB_PAY_ACCOUNT_TITLE = 'سایر حساب‌های دریافتنی';

export function isTorobPayTransaction(tx: FinancialTransaction): boolean {
  if (tx.contactId === TOROB_PAY_CONTACT_ID) return true;
  const name = (tx.contactName || '').trim();
  const title = (tx.title || '').trim();
  return name.includes('ترب‌پی') || name.includes('ترب پی') || title.includes('ترب‌پی') || title.includes('ترب پی');
}

export interface TorobPaySummary {
  totalSales: number;
  totalReturns: number;
  netSales: number;
  totalSettled: number;
  manualAdjustment: number;
  balance: number;
  rawBalance: number;
  torobInvoices: Invoice[];
  torobReceipts: FinancialTransaction[];
}

export function computeTorobPaySummary(params: {
  invoices: Invoice[];
  financialTransactions: FinancialTransaction[];
  vouchers: JournalVoucher[];
}): TorobPaySummary {
  const { invoices, financialTransactions, vouchers } = params;

  const torobInvoices: Invoice[] = [];
  let totalSales = 0;
  let totalReturns = 0;

  invoices.forEach((inv) => {
    const amt = Number(inv.settlement?.torobPayAmount) || 0;
    if (amt <= 0) return;
    if (inv.type === 'sales') {
      totalSales += amt;
      torobInvoices.push(inv);
    } else if (inv.type === 'sales_return') {
      totalReturns += amt;
      torobInvoices.push(inv);
    }
  });

  torobInvoices.sort((a, b) => {
    const dateCmp = (b.date || '').localeCompare(a.date || '');
    if (dateCmp !== 0) return dateCmp;
    return (b.invoiceNumber || 0) - (a.invoiceNumber || 0);
  });

  const torobReceipts = financialTransactions
    .filter((tx) => tx.type === 'receipt' && isTorobPayTransaction(tx))
    .sort((a, b) => {
      const dateCmp = (b.date || '').localeCompare(a.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.transactionNumber || 0) - (a.transactionNumber || 0);
    });

  const totalSettled = torobReceipts.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

  // Include manual journal voucher adjustments directly posted to 10302 for Torob Pay
  let manualAdjustment = 0;
  vouchers.forEach((v) => {
    if (v.sourceType === 'invoice' || v.sourceType === 'receipt' || v.type === 'closing' || v.type === 'opening') {
      return;
    }
    (v.items || []).forEach((it) => {
      const matchesTorob =
        it.accountCode === TOROB_PAY_ACCOUNT_CODE &&
        (it.tafsiliId === TOROB_PAY_CONTACT_ID ||
          it.contactId === TOROB_PAY_CONTACT_ID ||
          (it.tafsiliTitle || '').includes('ترب‌پی') ||
          (it.tafsiliTitle || '').includes('ترب پی'));
      if (matchesTorob) {
        manualAdjustment += (Number(it.debit) || 0) - (Number(it.credit) || 0);
      }
    });
  });

  const netSales = Math.max(0, totalSales - totalReturns);
  const rawBalance = Math.round(totalSales - totalReturns - totalSettled + manualAdjustment);
  const balance = Math.max(0, rawBalance);

  return {
    totalSales,
    totalReturns,
    netSales,
    totalSettled,
    manualAdjustment,
    balance,
    rawBalance,
    torobInvoices,
    torobReceipts,
  };
}
