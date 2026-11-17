import type { DocumentDraft, DocumentKind } from "./document-drafts";
import type { Database, Invoice, WorkOrder } from "./types";

export function procurementDraftContext(
  db: Database,
  draftId: string,
  userId: string,
  allowSaved = false,
) {
  const draft = db.replica.documentDrafts?.find((row) => row.id === draftId);
  if (
    !draft ||
    draft.userId !== userId ||
    (draft.status !== "Editing" && !(allowSaved && draft.status === "Saved"))
  )
    throw new Error("Open an editable document draft before ordering parts.");
  const { customerId, vehicleId } = draft.values;
  if (
    !db.vehicles.some(
      (vehicle) =>
        vehicle.id === vehicleId && vehicle.customerId === customerId,
    )
  )
    throw new Error(
      "Choose the document’s customer and vehicle before ordering parts.",
    );
  const document = draft.documentId
    ? [...db.workOrders, ...db.invoices].find(
        (row) => row.id === draft.documentId,
      )
    : undefined;
  if (draft.documentId && !document)
    throw new Error("The linked record is unavailable.");
  return {
    sourceDraftId: draft.id,
    sourceDocumentKind: draft.kind,
    documentId: draft.documentId || "",
    customerId,
    vehicleId,
    workOrderId: document
      ? "kind" in document
        ? document.workOrderId || ""
        : document.id
      : "",
  };
}

/** Validate pending purchase links before the document commit mutates shared data. */
export function validateDraftPurchases(db: Database, draft?: DocumentDraft) {
  if (!draft) return;
  const documentId = draft.documentId || draft.savedRecordId || "";
  if (
    db.replica.records.accounting.some(
      (row) =>
        row.sourceDraftId === draft.id &&
        row.documentId &&
        row.documentId !== documentId,
    )
  )
    throw new Error(
      "A purchase order is already linked to another document. Reopen this draft.",
    );
}

/** The commit preflight has validated ownership and all links before this final step. */
export function bindDraftPurchases(
  db: Database,
  draft: DocumentDraft | undefined,
  record: WorkOrder | Invoice,
) {
  if (!draft) return;
  const kind: DocumentKind = "kind" in record ? record.kind : "WorkOrder";
  const workOrderId = "kind" in record ? record.workOrderId || "" : record.id;
  for (const purchase of db.replica.records.accounting.filter(
    (row) => row.sourceDraftId === draft.id,
  )) {
    if (
      purchase.documentId === record.id &&
      purchase.sourceDocumentKind === kind &&
      purchase.workOrderId === workOrderId &&
      purchase.customerId === record.customerId &&
      purchase.vehicleId === record.vehicleId
    )
      continue;
    Object.assign(purchase, {
      documentId: record.id,
      sourceDocumentKind: kind,
      workOrderId,
      customerId: record.customerId,
      vehicleId: record.vehicleId,
      version: Number(purchase.version || 1) + 1,
      updatedAt: new Date().toISOString(),
    });
  }
}
