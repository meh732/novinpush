import {
  BankAccount,
  CashRegisterClosing,
  ChequeRecord,
  Contact,
  DispatchOrder,
  Expense,
  FinancialTransaction,
  FinancialYearInfo,
  Invoice,
  JournalVoucher,
  PaymentApprovalRequest,
  Product,
} from '../types/accounting';

function scaleNum(value: number | undefined, factor: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.round(value * factor);
}

function scaleOptionalNum(value: number | undefined, factor: number): number | undefined {
  if (value === undefined || value === null || typeof value !== 'number' || !Number.isFinite(value)) {
    return value;
  }
  return Math.round(value * factor);
}

export function scaleProductsForCurrency(products: Product[], factor: number): Product[] {
  return products.map((p) => ({
    ...p,
    buyPrice: scaleNum(p.buyPrice, factor),
    salePrice: scaleNum(p.salePrice, factor),
    stockAdjustments: Array.isArray(p.stockAdjustments)
      ? p.stockAdjustments.map((adj) => ({
          ...adj,
          unitPrice: scaleOptionalNum(adj.unitPrice, factor),
          unitCost: scaleOptionalNum(adj.unitCost, factor),
        }))
      : p.stockAdjustments,
  }));
}

export function scaleVoucherBalanced(voucher: JournalVoucher, factor: number): JournalVoucher {
  const scaledItems = (voucher.items || []).map((item) => ({
    ...item,
    debit: scaleNum(item.debit, factor),
    credit: scaleNum(item.credit, factor),
  }));

  let totalDebit = scaledItems.reduce((sum, it) => sum + it.debit, 0);
  let totalCredit = scaledItems.reduce((sum, it) => sum + it.credit, 0);
  const diff = totalDebit - totalCredit;

  // Keep every double-entry voucher strictly balanced if dividing by 10 produced a 1-unit rounding drift
  if (diff !== 0 && scaledItems.length > 0) {
    if (diff > 0) {
      let targetIdx = -1;
      for (let i = 0; i < scaledItems.length; i++) {
        if (scaledItems[i].credit > 0 && (targetIdx === -1 || scaledItems[i].credit > scaledItems[targetIdx].credit)) {
          targetIdx = i;
        }
      }
      if (targetIdx >= 0) {
        scaledItems[targetIdx] = {
          ...scaledItems[targetIdx],
          credit: scaledItems[targetIdx].credit + diff,
        };
      }
    } else {
      const absDiff = Math.abs(diff);
      let targetIdx = -1;
      for (let i = 0; i < scaledItems.length; i++) {
        if (scaledItems[i].debit > 0 && (targetIdx === -1 || scaledItems[i].debit > scaledItems[targetIdx].debit)) {
          targetIdx = i;
        }
      }
      if (targetIdx >= 0) {
        scaledItems[targetIdx] = {
          ...scaledItems[targetIdx],
          debit: scaledItems[targetIdx].debit + absDiff,
        };
      }
    }
    totalDebit = scaledItems.reduce((sum, it) => sum + it.debit, 0);
    totalCredit = scaledItems.reduce((sum, it) => sum + it.credit, 0);
  }

  return {
    ...voucher,
    items: scaledItems,
    totalDebit,
    totalCredit,
  };
}

export function scaleVouchersForCurrency(vouchers: JournalVoucher[], factor: number): JournalVoucher[] {
  return vouchers.map((v) => scaleVoucherBalanced(v, factor));
}

export function scaleInvoicesForCurrency(invoices: Invoice[], factor: number): Invoice[] {
  return invoices.map((inv) => ({
    ...inv,
    items: (inv.items || []).map((item) => ({
      ...item,
      unitPrice: scaleNum(item.unitPrice, factor),
      discountAmount: scaleNum(item.discountAmount, factor),
      taxAmount: scaleNum(item.taxAmount, factor),
      totalPrice: scaleNum(item.totalPrice, factor),
    })),
    totalItemsDiscount: scaleNum(inv.totalItemsDiscount, factor),
    totalInvoiceDiscount: scaleNum(inv.totalInvoiceDiscount, factor),
    totalTax: scaleNum(inv.totalTax, factor),
    subTotal: scaleNum(inv.subTotal, factor),
    grandTotal: scaleNum(inv.grandTotal, factor),
    paidAmount: scaleOptionalNum(inv.paidAmount, factor),
    settlement: inv.settlement
      ? {
          ...inv.settlement,
          cashPayments: (inv.settlement.cashPayments || []).map((c) => ({
            ...c,
            amount: scaleNum(c.amount, factor),
          })),
          bankPayments: (inv.settlement.bankPayments || []).map((b) => ({
            ...b,
            amount: scaleNum(b.amount, factor),
          })),
          chequePayments: (inv.settlement.chequePayments || []).map((ch) => ({
            ...ch,
            amount: scaleNum(ch.amount, factor),
          })),
          torobPayAmount: scaleOptionalNum(inv.settlement.torobPayAmount, factor),
          creditAmount: scaleNum(inv.settlement.creditAmount, factor),
          discountAmount: scaleNum(inv.settlement.discountAmount, factor),
        }
      : inv.settlement,
    exchangeSummary: inv.exchangeSummary
      ? {
          ...inv.exchangeSummary,
          returnedTotal: scaleNum(inv.exchangeSummary.returnedTotal, factor),
          newTotal: scaleNum(inv.exchangeSummary.newTotal, factor),
          netDifference: scaleNum(inv.exchangeSummary.netDifference, factor),
        }
      : inv.exchangeSummary,
  }));
}

export function scaleContactsForCurrency(contacts: Contact[], factor: number): Contact[] {
  return contacts.map((c) => ({
    ...c,
    creditLimit: scaleNum(c.creditLimit, factor),
    initialBalance: scaleNum(c.initialBalance, factor),
  }));
}

export function scaleBankAccountsForCurrency(banks: BankAccount[], factor: number): BankAccount[] {
  return banks.map((b) => ({
    ...b,
    initialBalance: scaleNum(b.initialBalance, factor),
  }));
}

export function scaleExpensesForCurrency(expenses: Expense[], factor: number): Expense[] {
  return expenses.map((e) => ({
    ...e,
    amount: scaleNum(e.amount, factor),
  }));
}

export function scaleChequesForCurrency(cheques: ChequeRecord[], factor: number): ChequeRecord[] {
  return cheques.map((ch) => ({
    ...ch,
    amount: scaleNum(ch.amount, factor),
  }));
}

export function scaleFinancialTransactionsForCurrency(
  transactions: FinancialTransaction[],
  factor: number
): FinancialTransaction[] {
  return transactions.map((t) => ({
    ...t,
    amount: scaleNum(t.amount, factor),
  }));
}

export function scalePaymentApprovalsForCurrency(
  approvals: PaymentApprovalRequest[],
  factor: number
): PaymentApprovalRequest[] {
  return approvals.map((a) => ({
    ...a,
    amount: scaleNum(a.amount, factor),
  }));
}

export function scaleCashRegisterClosingsForCurrency(
  closings: CashRegisterClosing[],
  factor: number
): CashRegisterClosing[] {
  return closings.map((c) => ({
    ...c,
    grossSales: scaleNum(c.grossSales, factor),
    totalDiscounts: scaleNum(c.totalDiscounts, factor),
    totalReturns: scaleNum(c.totalReturns, factor),
    netSales: scaleNum(c.netSales, factor),
    expectedCash: scaleNum(c.expectedCash, factor),
    expectedPos: scaleNum(c.expectedPos, factor),
    expectedBankTransfer: scaleNum(c.expectedBankTransfer, factor),
    expectedTorobPay: scaleOptionalNum(c.expectedTorobPay, factor),
    expectedCredit: scaleNum(c.expectedCredit, factor),
    countedCash: scaleNum(c.countedCash, factor),
    countedPos: scaleNum(c.countedPos, factor),
    countedBankTransfer: scaleNum(c.countedBankTransfer, factor),
    cashVariance: scaleNum(c.cashVariance, factor),
    posVariance: scaleNum(c.posVariance, factor),
  }));
}

export function scaleDispatchOrdersForCurrency(
  orders: DispatchOrder[],
  factor: number
): DispatchOrder[] {
  return orders.map((o) => ({
    ...o,
    lines: (o.lines || []).map((line) => ({
      ...line,
      unitPrice: scaleNum(line.unitPrice, factor),
    })),
  }));
}

export function scaleFinancialYearsForCurrency(
  years: FinancialYearInfo[],
  factor: number
): FinancialYearInfo[] {
  return years.map((fy) => ({
    ...fy,
    closingSummary: fy.closingSummary
      ? {
          ...fy.closingSummary,
          netProfit: scaleNum(fy.closingSummary.netProfit, factor),
          totalAssets: scaleNum(fy.closingSummary.totalAssets, factor),
          totalLiabilities: scaleNum(fy.closingSummary.totalLiabilities, factor),
          totalEquity: scaleNum(fy.closingSummary.totalEquity, factor),
        }
      : fy.closingSummary,
    archiveSnapshot: fy.archiveSnapshot
      ? {
          ...fy.archiveSnapshot,
          vouchers: scaleVouchersForCurrency(fy.archiveSnapshot.vouchers || [], factor),
          invoices: scaleInvoicesForCurrency(fy.archiveSnapshot.invoices || [], factor),
          expenses: scaleExpensesForCurrency(fy.archiveSnapshot.expenses || [], factor),
          cheques: scaleChequesForCurrency(fy.archiveSnapshot.cheques || [], factor),
          financialTransactions: scaleFinancialTransactionsForCurrency(
            fy.archiveSnapshot.financialTransactions || [],
            factor
          ),
        }
      : fy.archiveSnapshot,
  }));
}
