import { validateLineMetadata } from "./document-lines";
import { discountAmount } from "./document-pricing";
import type { Database, LineItem } from "./types";
import type { DisclosureAnswer } from "./business-rules";
export type DocumentKind = "WorkOrder" | "Invoice" | "Estimate";
export interface DocumentDraftValues {
  customerId: string;
  vehicleId: string;
  items: LineItem[];
  fields: Record<string, string>;
  taxRate: number;
  discount: number;
  discountRule?: import("./document-pricing").DiscountRule;
  otherOverride?: number;
  otherTax?: number;
  couponCode: string;
  answers: DisclosureAnswer[];
  dueDate: string;
  display: string;
  inspectionIds?: string[];
  odoUnit?: import("./odometer").OdometerUnit;
}
export interface DocumentDraft {
  id: string;
  userId: string;
  kind: DocumentKind;
  documentId?: string;
  sourceVersion?: number;
  values: DocumentDraftValues;
  returnPath: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  status: "Editing" | "Saved";
  savedRecordId?: string;
  requests: string[];
}
export function draftRows(db: Database) {
  return (db.replica.documentDrafts ??= []);
}
export function validateDraftValues(db: Database, values: DocumentDraftValues) {
  if (
    !values ||
    !Array.isArray(values.items) ||
    !values.fields ||
    typeof values.fields !== "object" ||
    Array.isArray(values.fields) ||
    Object.values(values.fields).some((value) => typeof value !== "string") ||
    values.items.length > 200 ||
    values.items.some(
      (item) =>
        !item ||
        typeof item.id !== "string" ||
        typeof item.name !== "string" ||
        !["Part", "Labor"].includes(item.type) ||
        !Number.isFinite(item.quantity) ||
        !Number.isFinite(item.price) ||
        item.quantity < 0 ||
        item.price < 0,
    ) ||
    ![values.taxRate, values.discount].every(
      (value) => Number.isFinite(value) && value >= 0,
    ) ||
    (values.otherOverride !== undefined &&
      (!Number.isFinite(values.otherOverride) || values.otherOverride < 0)) ||
    (values.otherTax !== undefined &&
      (!Number.isFinite(values.otherTax) || values.otherTax < 0)) ||
    (values.inspectionIds !== undefined &&
      (!Array.isArray(values.inspectionIds) ||
        values.inspectionIds.some((id) => typeof id !== "string"))) ||
    !Array.isArray(values.answers)
  )
    throw new Error("The document draft is invalid.");
  for (const item of values.items) validateLineMetadata(item);
  if (values.odoUnit && !["km", "Miles", "Hours"].includes(values.odoUnit))
    throw new Error("Choose a valid odometer unit.");
  if (values.discountRule) discountAmount(values.items, values.discountRule);
  if (
    values.customerId &&
    !db.customers.some((row) => row.id === values.customerId)
  )
    throw new Error("The selected customer is unavailable.");
  if (
    values.vehicleId &&
    !db.vehicles.some(
      (row) =>
        row.id === values.vehicleId && row.customerId === values.customerId,
    )
  )
    throw new Error("Choose a vehicle that belongs to the selected customer.");
}
export function appendDraftNotes(draft: DocumentDraft, text: string) {
  draft.values.fields.notes = [draft.values.fields.notes, text]
    .filter(Boolean)
    .join("\n\n");
}
