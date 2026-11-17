import { excludedInvoiceStatuses } from "./invoice-status";
import type { Invoice, Payment } from "./types";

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
