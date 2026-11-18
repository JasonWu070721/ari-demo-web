import { invoiceBalanceDue, lastPaymentDate, roundMoney } from "./payments";
import { recordInvoicePaymentChange } from "./invoice-status";
import type { Database, Payment } from "./types";

export interface PaymentFeePolicy {
  mode: "None" | "Online" | "POS";
  percent: number;
  fixed: number;
  paidByClient: boolean;
  provider: string;
  label?: string;
}

export function paymentFeePolicy(
  db: Database,
  method: Payment["method"],
  terminalId?: string,
  processor?: string,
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
      provider:
        processor || String(preferences.primaryProcessor || "Online Payment"),
      label: String(preferences.onlineFeeLabel || "線上付款處理費"),
    };
  if (method === "Card" && terminal)
    return {
      mode: "POS",
      percent:
        preferences.posFeeType === "Fixed"
          ? 0
          : preferences.posFeeType === "Percent"
            ? Number(preferences.posFeeValue || 0)
            : Number(preferences.posFeePercent || 0),
      fixed:
        preferences.posFeeType === "Percent"
          ? 0
          : preferences.posFeeType === "Fixed"
            ? Number(preferences.posFeeValue || 0)
            : Number(preferences.posFeeFixed || 0),
      paidByClient: preferences.posFeePaidByClient !== false,
      label: String(preferences.posFeeLabel || "刷卡處理費"),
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

export const onlineProcessors = [
  "Square",
  "Stripe",
  "PayPal",
  "360Payments",
  "Helcim",
];

export function activeOnlineProcessor(db: Database) {
  const provider = String(db.replica.preferences.primaryProcessor || "");
  return onlineProcessors.includes(provider) &&
    db.replica.preferences[`integration.${provider}`] === true
    ? provider
    : "";
}

export function receivePendingPayment(
  db: Database,
  payment: Payment,
  actor?: string,
) {
  if (payment.status !== "Pending") return;
  const invoice = db.invoices.find((row) => row.id === payment.invoiceId);
  if (
    !invoice ||
    !Number.isFinite(payment.amount) ||
    payment.amount <= 0 ||
    payment.amount > invoiceBalanceDue(invoice)
  )
    throw new Error(
      "Payment must be greater than zero and cannot exceed the balance due.",
    );
  validatePaymentProvider(db, payment);
  if (payment.method === "Account Credit") {
    const customer = db.customers.find((row) => row.id === invoice.customerId);
    if (!customer || (customer.credit ?? 0) < payment.amount)
      throw new Error("The customer has insufficient account credit.");
    customer.credit = roundMoney((customer.credit ?? 0) - payment.amount);
  }
  payment.status = "Received";
  payment.version = (payment.version || 1) + 1;
  invoice.paid = roundMoney(invoice.paid + payment.amount);
  invoice.paidAt = lastPaymentDate(db.payments, invoice.id);
  recordInvoicePaymentChange(invoice, actor);
}

export function boundPaymentProvider(
  payment: Pick<Payment, "feePolicy" | "provider">,
) {
  return payment.feePolicy?.provider || payment.provider || "";
}

export function validateTerminalProvider(db: Database, terminalId: string) {
  const terminal = db.replica.records.terminals.find(
    (row) => row.id === terminalId && row.status === "Connected",
  );
  if (
    !terminal ||
    !["Square", "360Payments"].includes(String(terminal.provider))
  )
    throw new Error("Select a connected POS terminal.");
  if (db.replica.preferences[`integration.${terminal.provider}`] !== true)
    throw new Error(
      "Connect the terminal’s payment provider in Settings before using POS.",
    );
  return terminal;
}

export function validatePaymentProvider(
  db: Database,
  payment: Pick<Payment, "method" | "terminalId" | "feePolicy" | "provider">,
) {
  if (payment.method === "Card" && payment.terminalId)
    validateTerminalProvider(db, payment.terminalId);
  if (payment.method === "Online Payment") {
    const provider = boundPaymentProvider(payment);
    if (!onlineProcessors.includes(provider))
      throw new Error(
        "Choose a connected processor in the pending payment editor before processing.",
      );
    if (db.replica.preferences[`integration.${provider}`] !== true)
      throw new Error(
        "Reconnect this payment’s bound processor or explicitly select another processor in the pending payment editor.",
      );
  }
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
