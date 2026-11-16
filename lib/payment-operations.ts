import { roundMoney } from "./payments";
import type { Database, Payment } from "./types";

export interface PaymentFeePolicy {
  mode: "None" | "Online" | "POS";
  percent: number;
  fixed: number;
  paidByClient: boolean;
  provider: string;
}

export function paymentFeePolicy(
  db: Database,
  method: Payment["method"],
  terminalId?: string,
): PaymentFeePolicy {
  const preferences = db.replica.preferences;
  const terminal = db.replica.records.terminals.find(
    (row) => row.id === terminalId && row.status === "Connected",
  );
  if (method === "Online Payment")
    return {
      mode: "Online",
      percent:
        preferences.onlineFeeType === "Fixed"
          ? 0
          : Number(preferences.onlineFeeValue || 0),
      fixed:
        preferences.onlineFeeType === "Fixed"
          ? Number(preferences.onlineFeeValue || 0)
          : 0,
      paidByClient: preferences.onlineFeePaidByClient === true,
      provider: String(preferences.primaryProcessor || "Online Payment"),
    };
  if (method === "Card" && terminal)
    return {
      mode: "POS",
      percent: Number(preferences.posFeePercent || 0),
      fixed: Number(preferences.posFeeFixed || 0),
      paidByClient: true,
      provider: String(terminal.provider),
    };
  return {
    mode: "None",
    percent: 0,
    fixed: 0,
    paidByClient: false,
    provider: "Manual",
  };
}

export function feePolicyTotal(policy: PaymentFeePolicy, amount: number) {
  return roundMoney((amount * policy.percent) / 100 + policy.fixed);
}

/** An allocation edit reprices its original transaction using the recorded fee policy. */
export function repricePaymentFees(db: Database, transactionId: string) {
  const groups = new Map<string, Payment[]>();
  for (const payment of db.payments.filter(
    (row) => (row.transactionId || row.id) === transactionId,
  )) {
    if (!payment.feePolicy) continue;
    const key = `${JSON.stringify(payment.feePolicy)}:${payment.terminalId || ""}`;
    groups.set(key, [...(groups.get(key) || []), payment]);
  }
  const changed: string[] = [];
  for (const payments of groups.values()) {
    const policy = payments[0].feePolicy!;
    const amount = roundMoney(
      payments.reduce((sum, row) => sum + row.amount, 0),
    );
    const fee = feePolicyTotal(policy, amount);
    let allocated = 0;
    payments.forEach((payment, index) => {
      const processingFee =
        index === payments.length - 1
          ? roundMoney(fee - allocated)
          : Math.min(
              roundMoney(fee - allocated),
              roundMoney((fee * payment.amount) / amount),
            );
      allocated = roundMoney(allocated + processingFee);
      const chargedAmount = roundMoney(
        payment.amount + (policy.paidByClient ? processingFee : 0),
      );
      const settledAmount = roundMoney(chargedAmount - processingFee);
      if (
        payment.processingFee !== processingFee ||
        payment.chargedAmount !== chargedAmount ||
        payment.settledAmount !== settledAmount
      )
        changed.push(payment.id);
      Object.assign(payment, {
        processingFee,
        chargedAmount,
        settledAmount,
        provider: policy.provider,
      });
    });
  }
  return changed;
}

export function paymentDetails(
  method: Payment["method"],
  body: Record<string, unknown>,
) {
  const checkNumber = String(body.checkNumber || "").trim();
  const cardLast4 = String(body.cardLast4 || "").trim();
  const cardBrand = String(body.cardBrand || "").trim();
  if (method === "Check" && checkNumber.length > 40)
    throw new Error("Enter a check number of up to 40 characters.");
  if (method === "Card" && cardLast4 && !/^\d{4}$/.test(cardLast4))
    throw new Error("Enter the last four card digits.");
  if (
    method === "Card" &&
    cardBrand &&
    ![
      "Visa",
      "Mastercard",
      "JCB",
      "American Express",
      "UnionPay",
      "Other",
    ].includes(cardBrand)
  )
    throw new Error("Choose a valid card brand.");
  return {
    checkNumber: method === "Check" ? checkNumber : undefined,
    cardLast4: method === "Card" ? cardLast4 : undefined,
    cardBrand: method === "Card" ? cardBrand : undefined,
  };
}

export function validPaymentDate(date: unknown): date is string {
  return (
    typeof date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(Date.parse(date)) &&
    new Date(`${date}T12:00:00`).getDate() === Number(date.slice(-2))
  );
}
