import type { Payment } from "./types";

export function netPaymentAmount(
  payment: Pick<Payment, "amount" | "status" | "refundedAmount">,
) {
  return ["Pending", "Voided"].includes(payment.status || "")
    ? 0
    : Math.max(0, payment.amount - (payment.refundedAmount || 0));
}
export const roundMoney = (value: number) => Math.round(value * 100) / 100;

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
