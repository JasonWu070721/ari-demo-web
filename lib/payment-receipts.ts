import type { Database, Payment } from "./types";
import { netPaymentAmount, roundMoney } from "./payments";
import { translate } from "./i18n";
import type { ExportReport } from "./report-export";

export interface PaymentReceipt {
  id: string;
  version?: number;
  revisions?: {
    version: number;
    correctedAt: string;
    reason: string;
    requestId: string;
    createdAt: string;
    transactionId?: string;
    entries: PaymentReceipt["entries"];
  }[];
  number: string;
  transactionId: string;
  createdAt: string;
  currency: string;
  customerId: string;
  shop: {
    name: string;
    address: string;
    phone: string;
    email: string;
    taxId: string;
    logo: string;
  };
  customer: { name: string; address: string; email: string; phone: string };
  entries: {
    paymentId: string;
    invoiceId: string;
    invoiceNumber: string;
    vehicle: string;
    amount: number;
    method: string;
    chargedAmount: number;
    processingFee: number;
    feeLabel?: string;
    notes: string;
    checkNumber?: string;
    cardLast4?: string;
    cardBrand?: string;
  }[];
}
export function ensurePaymentReceipts(db: Database) {
  const receipts = (db.replica.paymentReceipts ??= []);
  const groups = new Map<string, Payment[]>();
  for (const payment of db.payments) {
    if (
      payment.receiptId &&
      receipts.some((row) => row.id === payment.receiptId)
    )
      continue;
    const invoice = db.invoices.find((row) => row.id === payment.invoiceId);
    if (!invoice) continue;
    const key = `${payment.transactionId || payment.id}:${invoice.customerId}`;
    groups.set(key, [...(groups.get(key) || []), payment]);
  }
  for (const payments of groups.values()) {
    const first = payments[0],
      invoice = db.invoices.find((row) => row.id === first.invoiceId)!;
    const customer = db.customers.find((row) => row.id === invoice.customerId);
    const prefix = `RCPT-${first.createdAt.slice(0, 4)}-`;
    const sequence =
      Math.max(
        0,
        ...receipts
          .filter((row) => row.number.startsWith(prefix))
          .map((row) => Number(row.number.slice(prefix.length)) || 0),
      ) + 1;
    const receipt: PaymentReceipt = {
      id: `receipt-${crypto.randomUUID()}`,
      version: 1,
      revisions: [],
      number: `${prefix}${String(sequence).padStart(5, "0")}`,
      transactionId: first.transactionId || first.id,
      createdAt: first.createdAt,
      currency: String(db.replica.preferences.currency || "TWD"),
      customerId: invoice.customerId,
      shop: {
        name: db.settings.name,
        address: db.settings.address,
        phone: db.settings.phone,
        email: db.settings.email,
        taxId: String(db.replica.preferences.taxId || ""),
        logo: String(db.replica.preferences.companyLogo || ""),
      },
      customer: {
        name: customer?.name || "示範車主",
        address: customer?.billingAddress || customer?.address || "",
        email: customer?.email || "",
        phone: customer?.phone || "",
      },
      entries: payments.map((payment) => {
        const document = db.invoices.find(
          (row) => row.id === payment.invoiceId,
        )!;
        return {
          paymentId: payment.id,
          invoiceId: document.id,
          invoiceNumber: document.number,
          vehicle:
            db.vehicles.find((row) => row.id === document.vehicleId)?.plate ||
            "",
          amount: payment.amount,
          method: payment.method,
          chargedAmount: payment.chargedAmount ?? payment.amount,
          processingFee: payment.processingFee || 0,
          feeLabel: payment.feePolicy?.label,
          notes: payment.notes || "",
          checkNumber: payment.checkNumber,
          cardLast4: payment.cardLast4,
          cardBrand: payment.cardBrand,
        };
      }),
    };
    receipts.push(receipt);
    for (const payment of payments) payment.receiptId = receipt.id;
  }
}
export function revisePaymentReceipts(
  db: Database,
  paymentIds: string[],
  reason: string,
  requestId: string,
) {
  ensurePaymentReceipts(db);
  for (const receipt of db.replica.paymentReceipts || []) {
    if (
      !receipt.entries.some((entry) => paymentIds.includes(entry.paymentId)) ||
      receipt.revisions?.some((revision) => revision.requestId === requestId)
    )
      continue;
    receipt.revisions ??= [];
    receipt.revisions.push({
      version: receipt.version || 1,
      correctedAt: new Date().toISOString(),
      reason,
      requestId,
      createdAt: receipt.createdAt,
      transactionId: receipt.transactionId,
      entries: structuredClone(receipt.entries),
    });
    receipt.version = (receipt.version || 1) + 1;
    receipt.entries = receipt.entries.map((entry) => {
      const payment = db.payments.find((row) => row.id === entry.paymentId);
      return payment
        ? {
            ...entry,
            amount: payment.amount,
            method: payment.method,
            chargedAmount: payment.chargedAmount ?? payment.amount,
            processingFee: payment.processingFee || 0,
            feeLabel: payment.feePolicy?.label,
            notes: payment.notes || "",
            checkNumber: payment.checkNumber,
            cardLast4: payment.cardLast4,
            cardBrand: payment.cardBrand,
          }
        : entry;
    });
    const dates = receipt.entries
      .map(
        (entry) =>
          db.payments.find((row) => row.id === entry.paymentId)?.createdAt,
      )
      .filter((date): date is string => Boolean(date));
    if (dates.length && new Set(dates).size === 1) receipt.createdAt = dates[0];
    const transactions = receipt.entries.map(
      (entry) =>
        db.payments.find((payment) => payment.id === entry.paymentId)
          ?.transactionId || receipt.transactionId,
    );
    receipt.transactionId = [...new Set(transactions)].join(" / ");
  }
}
export function findPaymentReceipt(db: Database, id: string) {
  return db.replica.paymentReceipts?.find(
    (row) =>
      row.id === id || row.entries.some((entry) => entry.paymentId === id),
  );
}
export function receiptContext(db: Database, id: string) {
  const receipt = findPaymentReceipt(db, id);
  if (!receipt) throw new Error("Payment receipt not found.");
  const entries = receipt.entries.map((entry) => {
    const payment = db.payments.find((row) => row.id === entry.paymentId);
    return {
      ...entry,
      status: payment ? payment.status || "Received" : "Deleted",
      refundedAmount: payment?.refundedAmount || 0,
      netAmount: payment ? netPaymentAmount(payment) : 0,
    };
  });
  const total = roundMoney(entries.reduce((sum, row) => sum + row.amount, 0)),
    net = roundMoney(entries.reduce((sum, row) => sum + row.netAmount, 0));
  return {
    type: "Payment Receipt",
    values: {
      "myDetails.compName": receipt.shop.name,
      "myDetails.address": receipt.shop.address,
      "myDetails.phone": receipt.shop.phone,
      "myDetails.email": receipt.shop.email,
      "myDetails.taxId": receipt.shop.taxId,
      "myDetails.logo": receipt.shop.logo,
      "myDetails.myCurrency": receipt.currency,
      "client.Name": receipt.customer.name,
      "client.Address": receipt.customer.address,
      "client.BillingAddress": receipt.customer.address,
      "client.Phone": receipt.customer.phone,
      "client.Email": receipt.customer.email,
      "selectedItem.Number": receipt.number,
      "selectedItem.Date": receipt.createdAt,
      "selectedItem.Total": total,
      "selectedItem.PaidAmount": net,
      "selectedItem.Status": entries.every(
        (row) => row.status === entries[0].status,
      )
        ? translate("zh-TW", entries[0].status)
        : "混合收款狀態",
      "receipt.Number": receipt.number,
      "receipt.TransactionId": receipt.transactionId,
      "receipt.Currency": receipt.currency,
      "receipt.Amount": total,
      "receipt.NetAmount": net,
      "receipt.ChargedAmount": roundMoney(
        entries.reduce((sum, row) => sum + row.chargedAmount, 0),
      ),
      "receipt.RefundedAmount": roundMoney(
        entries.reduce((sum, row) => sum + row.refundedAmount, 0),
      ),
      "receipt.FeeLabel":
        [
          ...new Set(entries.map((entry) => entry.feeLabel).filter(Boolean)),
        ].join(" / ") || "處理費",
      "receipt.Fee": roundMoney(
        entries.reduce((sum, row) => sum + row.processingFee, 0),
      ),
      "receipt.Notes": entries
        .map((row) => row.notes)
        .filter(Boolean)
        .join("\n"),
    },
    rows: {
      receiptClass: entries.map((entry) => ({
        "allocation.Invoice": entry.invoiceNumber,
        "allocation.Vehicle": entry.vehicle,
        "allocation.Amount": entry.amount,
        "allocation.Method": translate("zh-TW", entry.method),
        "allocation.Status": translate("zh-TW", entry.status),
        "allocation.NetAmount": entry.netAmount,
        "allocation.RefundedAmount": entry.refundedAmount,
      })),
    },
  };
}
export function receiptPdfData(db: Database, id: string): ExportReport {
  const receipt = findPaymentReceipt(db, id);
  if (!receipt) throw new Error("Payment receipt not found.");
  const context = receiptContext(db, id);
  return {
    title: `付款收據 ${receipt.number}`,
    subtitle: [
      `${receipt.createdAt} · ${receipt.customer.name} · ${receipt.currency} · 修訂 ${receipt.version || 1}`,
      `${context.values["receipt.FeeLabel"]} ${context.values["receipt.Fee"]}`,
      `${receipt.shop.address} · ${receipt.shop.phone}`,
      `原付款 ${context.values["receipt.Amount"]} · 實際支付（含費用） ${context.values["receipt.ChargedAmount"]}`,
      `目前實收 ${context.values["receipt.NetAmount"]} · 已退款 ${context.values["receipt.RefundedAmount"]}`,
      `交易編號 ${receipt.transactionId}`,
    ].join("\n"),
    shop: receipt.shop.name,
    fields: [
      { key: "allocation.Invoice", label: "帳單編號" },
      { key: "allocation.Vehicle", label: "車牌" },
      { key: "allocation.Method", label: "付款方式" },
      { key: "allocation.Status", label: "狀態" },
      { key: "allocation.Amount", label: "付款金額", money: true },
      { key: "allocation.NetAmount", label: "目前實收", money: true },
    ],
    rows: context.rows.receiptClass,
  };
}
