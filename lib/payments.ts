import { excludedInvoiceStatuses } from "./invoice-status";
import type { Invoice, Payment } from "./types";

export const quickPaymentMethods: Payment["method"][] = [
  "Account Credit",
  "Cash",
  "Check",
  "Card",
  "PayPal",
  "Wire Transfer",
  "Phone Transfer",
  "Other",
];

export const legacyDepositNote = "模擬訂金請求，等待確認收款。";

export function isDepositRequest(payment: Payment) {
  return (
    payment.method === "Deposit" &&
    Boolean(
      payment.depositRequest ||
      // The earlier request handler saved this note without a transaction ID.
      (!payment.transactionId &&
        !payment.requestId &&
        payment.notes === legacyDepositNote),
    )
  );
}

export function pendingDepositRequest(payments: Payment[], invoiceId: string) {
  return payments.find(
    (row) =>
      row.invoiceId === invoiceId &&
      row.status === "Pending" &&
      isDepositRequest(row),
  );
}

export function netPaymentAmount(
  payment: Pick<Payment, "amount" | "status" | "refundedAmount">,
) {
  return ["Pending", "Voided", "Refunded"].includes(payment.status || "")
    ? 0
    : Math.max(0, payment.amount - (payment.refundedAmount || 0));
}
export const roundMoney = (value: number) => Math.round(value * 100) / 100;

export function lastPaymentDate(payments: Payment[], invoiceId: string) {
  return payments
    .filter(
      (payment) =>
        payment.invoiceId === invoiceId && netPaymentAmount(payment) > 0,
    )
    .map((payment) => payment.createdAt)
    .sort()
    .at(-1);
}

export function onlinePaymentFee(
  preferences: Record<string, unknown>,
  amount: number,
) {
  const value = Number(preferences.onlineFeeValue || 0);
  const processingFee = roundMoney(
    preferences.onlineFeeType === "Fixed" ? value : (amount * value) / 100,
  );
  const customerFee =
    preferences.onlineFeePaidByClient === true ? processingFee : 0;
  return {
    processingFee,
    customerFee,
    chargedAmount: roundMoney(amount + customerFee),
    settledAmount: roundMoney(amount + customerFee - processingFee),
  };
}

export function canReceivePayment(invoice: Invoice) {
  return invoiceBalanceDue(invoice) > 0;
}

export function invoiceBalanceDue(
  invoice: Pick<Invoice, "kind" | "status" | "total" | "paid">,
) {
  if (
    invoice.kind !== "Invoice" ||
    excludedInvoiceStatuses.includes(invoice.status)
  )
    return 0;
  return roundMoney(Math.max(0, invoice.total - invoice.paid));
}
