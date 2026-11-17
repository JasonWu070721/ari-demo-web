import {
  bindDraftPurchases,
  validateDraftPurchases,
} from "@/lib/document-procurement";
import { HttpResponse } from "msw";
import {
  draftRows,
  type DocumentDraft,
  type DocumentKind,
} from "@/lib/document-drafts";
import type { Database, Invoice, WorkOrder } from "@/lib/types";
import { requestActor } from "./access";

export function documentDraftCommit(
  db: Database,
  body: Record<string, unknown>,
  kind: DocumentKind,
  documentId?: string,
) {
  if (!body.draftId) return {};
  const draft = draftRows(db).find((row) => row.id === body.draftId);
  if (
    !draft ||
    draft.userId !== requestActor()?.userId ||
    draft.kind !== kind ||
    draft.documentId !== documentId
  )
    return {
      response: HttpResponse.json(
        { message: "Choose a valid document draft." },
        { status: 403 },
      ),
    };
  if (draft.status === "Saved") {
    const record = [...db.workOrders, ...db.invoices].find(
      (row) => row.id === draft.savedRecordId,
    );
    return {
      response: record
        ? HttpResponse.json(record)
        : HttpResponse.json(
            { message: "The linked record is unavailable." },
            { status: 404 },
          ),
    };
  }
  if (
    draft.version !== body.expectedDraftVersion ||
    (draft.documentId && draft.sourceVersion !== body.expectedVersion)
  )
    return {
      response: HttpResponse.json(
        { message: "This draft changed. Reopen it before saving." },
        { status: 409 },
      ),
    };
  try {
    validateDraftPurchases(db, draft);
  } catch (error) {
    return {
      response: HttpResponse.json(
        { message: (error as Error).message },
        { status: 409 },
      ),
    };
  }
  return { draft };
}
export function finishDocumentDraft(
  db: Database,
  draft: DocumentDraft | undefined,
  record: WorkOrder | Invoice,
) {
  if (!draft) return;
  bindDraftPurchases(db, draft, record);
  draft.status = "Saved";
  draft.savedRecordId = record.id;
  draft.version += 1;
  draft.updatedAt = new Date().toISOString();
}
