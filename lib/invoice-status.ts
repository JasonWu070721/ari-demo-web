import type { Database, Invoice } from "./types";

export const invoiceStatuses = [
  "Open",
  "Sent",
  "Approved",
  "Not Paid",
  "Paid",
  "Past Due",
  "Warranty",
  "Special Order",
  "Refunded",
  "Written Off",
  "Voided",
] as const;
export const excludedInvoiceStatuses = [
  "Draft",
  "Voided",
  "Written Off",
  "Written off",
  "Refunded",
];
export function publicInvoiceStatus(invoice: Invoice) {
  if (invoice.kind === "Estimate") return invoice.status;
  return invoice.status === "Unpaid"
    ? "Not Paid"
    : invoice.status === "Overdue"
      ? "Past Due"
      : invoice.status === "Written off"
        ? "Written Off"
        : invoice.status === "Draft"
          ? "Open"
          : invoice.status;
}
export function validInvoiceStatus(
  status: string,
): status is Invoice["status"] {
  return [
    ...invoiceStatuses,
    "Draft",
    "Unpaid",
    "Overdue",
    "Written off",
  ].includes(status as never);
}
export function setInvoiceStatus(
  db: Database,
  invoice: Invoice,
  status: string,
  actor = db.settings.owner,
) {
  if (!validInvoiceStatus(status)) throw new Error("Choose a valid status.");
  if (invoice.status === status) return;
  const now = new Date().toISOString();
  invoice.statusHistory ??= [];
  invoice.statusHistory.unshift({
    id: crypto.randomUUID(),
    from: invoice.status,
    to: status,
    date: now,
    actor,
  });
  invoice.status = status;
  if (status === "Paid") invoice.paidAt = now;
  invoice.manualStatus = true;
  invoice.statusChangedAt = now;
  invoice.updatedAt = now;
  invoice.version = (invoice.version || 1) + 1;
}
export function refreshInvoicePaymentStatus(invoice: Invoice) {
  if (invoice.manualStatus) return;
  if (
    [
      "Warranty",
      "Special Order",
      "Written Off",
      "Written off",
      "Voided",
      "Refunded",
    ].includes(invoice.status)
  )
    return;
  invoice.status = invoice.paid >= invoice.total ? "Paid" : "Unpaid";
}

export function recordInvoicePaymentChange(
  invoice: Invoice,
  actor = "示範系統",
) {
  const previous = publicInvoiceStatus(invoice);
  refreshInvoicePaymentStatus(invoice);
  const next = publicInvoiceStatus(invoice);
  const now = new Date().toISOString();
  if (previous !== next) {
    invoice.statusHistory ??= [];
    invoice.statusHistory.unshift({
      id: crypto.randomUUID(),
      from: previous,
      to: next,
      date: now,
      actor,
    });
    invoice.statusChangedAt = now;
  }
  invoice.version = (invoice.version || 1) + 1;
  invoice.updatedAt = now;
}
