import type { Database, Invoice, WorkOrder } from "./types";
import type {
  DocumentDraft,
  DocumentDraftValues,
  DocumentKind,
} from "./document-drafts";
import { dateOnly, localDate } from "./format";

export interface DocumentRecovery {
  draft: DocumentDraft;
  document: WorkOrder | Invoice | null;
  documentVersion: number | null;
}
export function valuesFromDocument(
  record: WorkOrder | Invoice,
): DocumentDraftValues {
  const fields: Record<string, string> = {};
  for (const key of [
    "title",
    "notes",
    "labels",
    "signature",
    "number",
    "poNumber",
    "invoiceDate",
    "orderDate",
    "scheduledDate",
    "createdAt",
    "wipAt",
    "completedAt",
    "paidAt",
    "technician",
    "priority",
    "status",
    "odoIn",
    "odoOut",
    "templateId",
  ] as const) {
    const value = (record as unknown as Record<string, unknown>)[key];
    if (value !== undefined) fields[key] = String(value);
  }
  fields.invoiceDate ||= dateOnly(record.createdAt);
  fields.orderDate ||= fields.invoiceDate;
  return {
    customerId: record.customerId,
    vehicleId: record.vehicleId,
    fields,
    items: structuredClone(record.items),
    taxRate: record.taxRate || 0,
    discount: record.discount || 0,
    discountRule: record.discountRule && structuredClone(record.discountRule),
    otherOverride: record.other,
    otherTax: record.otherTax,
    couponCode: record.couponCode || "",
    answers: structuredClone(record.disclosureAnswers || []),
    dueDate: record.dueAt,
    display: "Detailed",
    odoUnit: record.odoUnit,
    inspectionIds: [...(record.inspectionIds || [])],
  };
}
export function copiedDocumentValues(
  values: DocumentDraftValues,
  kind: DocumentKind,
) {
  const result = structuredClone(values);
  result.fields = {
    ...result.fields,
    number: "",
    createdAt: `${localDate()}T09:00`,
    invoiceDate: localDate(),
    orderDate: localDate(),
    paidAt: "",
    wipAt: "",
    completedAt: "",
    status:
      kind === "WorkOrder"
        ? "Scheduled"
        : kind === "Estimate"
          ? "Draft"
          : "Unpaid",
  };
  return result;
}
export function draftDocument(db: Database, draft: DocumentDraft) {
  return (
    (draft.kind === "WorkOrder" ? db.workOrders : db.invoices).find(
      (row) => row.id === (draft.documentId || draft.savedRecordId),
    ) || null
  );
}
