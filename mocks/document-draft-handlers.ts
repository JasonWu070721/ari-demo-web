import {
  documentLineTax,
  normalizeDocumentLine,
  serviceDocumentLine,
} from "@/lib/document-lines";
import {
  copiedDocumentValues,
  draftDocument,
  valuesFromDocument,
} from "@/lib/document-recovery";
import { discountAmount } from "@/lib/document-pricing";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { requestActor } from "./access";
import { hasAccess } from "@/lib/session";
import {
  appendDraftNotes,
  draftRows,
  validateDraftValues,
  type DocumentDraft,
  type DocumentDraftValues,
} from "@/lib/document-drafts";
import { defaultLaborPrice, markedPartPrice } from "@/lib/business-rules";
import { laborCatalog } from "./diagnostic-handlers";
import type { LineItem } from "@/lib/types";
const base = "*/api/v1/document-drafts";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
function allowed(draft: DocumentDraft) {
  const actor = requestActor();
  return (
    draft.userId === actor?.userId &&
    hasAccess(
      actor,
      draft.kind === "WorkOrder"
        ? "Work orders"
        : draft.kind === "Estimate"
          ? "Estimates"
          : "Invoices",
      draft.documentId ? "Edit" : "Create",
    )
  );
}
export const documentDraftHandlers = [
  http.post(base, async ({ request }) => {
    const db = getDatabase();
    const body = (await request.json()) as Omit<
      DocumentDraft,
      "userId" | "createdAt" | "updatedAt" | "version" | "status" | "requests"
    > & { values: DocumentDraftValues; expectedVersion?: number };
    if (
      !["WorkOrder", "Invoice", "Estimate"].includes(body.kind) ||
      !/^\/(?:[a-z-]+\/)?$/.test(body.returnPath || "")
    )
      return fail("Choose a valid document draft.");
    const rows = draftRows(db),
      actor = requestActor()!;
    const existing = rows.find((row) => row.id === body.id);
    const draft: DocumentDraft = existing || {
      id: body.id || crypto.randomUUID(),
      userId: actor.userId,
      kind: body.kind,
      documentId: body.documentId,
      sourceVersion:
        body.sourceVersion ??
        (body.documentId
          ? [...db.workOrders, ...db.invoices].find(
              (row) => row.id === body.documentId,
            )?.version || 1
          : undefined),
      values: body.values,
      returnPath: body.returnPath,
      version: 0,
      status: "Editing",
      requests: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    if (!allowed(draft))
      return fail("Your role does not allow this action.", 403);
    const sourceDocument = [...db.workOrders, ...db.invoices].find(
      (row) => row.id === body.documentId,
    );
    if (
      body.documentId &&
      sourceDocument &&
      !(
        body.kind === "Estimate" &&
        "kind" in sourceDocument &&
        sourceDocument.kind === "Invoice"
      ) &&
      ![...db.workOrders, ...db.invoices].some(
        (row) =>
          row.id === body.documentId &&
          (body.kind === "WorkOrder"
            ? db.workOrders.some((order) => order.id === row.id)
            : "kind" in row && row.kind === body.kind),
      )
    )
      return fail("The linked record is unavailable.");
    if (
      existing &&
      ((body.kind !== existing.kind && Boolean(existing.documentId)) ||
        body.documentId !== existing.documentId)
    )
      return fail("Choose a valid document draft.");
    if (
      existing &&
      existing.status === "Editing" &&
      existing.version === (body.expectedVersion || 0) + 1 &&
      JSON.stringify(existing.values) === JSON.stringify(body.values)
    )
      return HttpResponse.json(existing);
    if (
      existing &&
      (existing.status !== "Editing" ||
        body.expectedVersion !== existing.version)
    )
      return fail("This draft changed. Reopen it before saving.", 409);
    try {
      validateDraftValues(db, body.values);
    } catch (error) {
      return fail((error as Error).message);
    }
    if (
      !hasAccess(
        actor,
        body.kind === "WorkOrder"
          ? "Work orders"
          : body.kind === "Estimate"
            ? "Estimates"
            : "Invoices",
        body.documentId ? "Edit" : "Create",
      )
    )
      return fail("Your role does not allow this action.", 403);
    draft.kind = body.kind;
    draft.values = structuredClone(body.values);
    draft.version += 1;
    draft.updatedAt = new Date().toISOString();
    if (!existing) rows.push(draft);
    saveDatabase(db);
    return HttpResponse.json(draft);
  }),
  http.get(`${base}/:id/recovery`, ({ params }) => {
    const db = getDatabase(),
      draft = draftRows(db).find((row) => row.id === params.id);
    if (!draft) return fail("Draft not found.", 404);
    if (!allowed(draft))
      return fail("Your role does not allow this action.", 403);
    const document = draftDocument(db, draft);
    const documentModule =
      document && "kind" in document
        ? document.kind === "Estimate"
          ? "Estimates"
          : "Invoices"
        : "Work orders";
    const visibleDocument =
      document && hasAccess(requestActor(), documentModule, "View")
        ? document
        : null;
    return HttpResponse.json({
      draft,
      document: visibleDocument,
      documentVersion: visibleDocument ? visibleDocument.version || 1 : null,
    });
  }),
  http.post(`${base}/:id/recover`, async ({ params, request }) => {
    const db = getDatabase(),
      draft = draftRows(db).find((row) => row.id === params.id);
    if (!draft) return fail("Draft not found.", 404);
    if (!allowed(draft))
      return fail("Your role does not allow this action.", 403);
    const body = (await request.json()) as {
      action: "copy" | "rebase" | "reload";
      kind?: DocumentDraft["kind"];
      expectedVersion: number;
      expectedDocumentVersion?: number;
      requestId: string;
      values: DocumentDraftValues;
    };
    if (!body.requestId || !["copy", "rebase", "reload"].includes(body.action))
      return fail("Choose a recovery action.");
    const actor = requestActor()!,
      previous = db.replica.documentRecoveryRequests?.find(
        (row) =>
          row.requestId === body.requestId &&
          row.userId === actor.userId &&
          row.sourceId === draft.id &&
          row.action === body.action,
      );
    if (previous)
      return HttpResponse.json(
        draftRows(db).find((row) => row.id === previous.draftId),
      );
    if (body.expectedVersion !== draft.version)
      return fail("This draft changed. Reopen it before saving.", 409);
    const document = draftDocument(db, draft);
    if (
      body.action !== "copy" &&
      (!document || body.expectedDocumentVersion !== (document.version || 1))
    )
      return fail(
        "The original document changed again. Refresh the conflict comparison.",
        409,
      );
    const copyKind = body.kind ?? draft.kind;
    if (!["WorkOrder", "Invoice", "Estimate"].includes(copyKind))
      return fail("Choose a valid document draft.");
    const accessModule =
      copyKind === "WorkOrder"
        ? "Work orders"
        : copyKind === "Estimate"
          ? "Estimates"
          : "Invoices";
    if (body.action === "copy" && !hasAccess(actor, accessModule, "Create"))
      return fail("Your role does not allow this action.", 403);
    const values =
      body.action === "reload" ? valuesFromDocument(document!) : body.values;
    try {
      validateDraftValues(db, values);
    } catch (error) {
      return fail((error as Error).message);
    }
    const targetKind =
      document && "kind" in document ? document.kind : "WorkOrder";
    if (
      body.action !== "copy" &&
      !hasAccess(
        actor,
        targetKind === "WorkOrder"
          ? "Work orders"
          : targetKind === "Estimate"
            ? "Estimates"
            : "Invoices",
        "Edit",
      )
    )
      return fail("Your role does not allow this action.", 403);
    const createDraft = body.action === "copy" || draft.status === "Saved";
    const next = createDraft
      ? {
          ...draft,
          id: crypto.randomUUID(),
          kind: body.action === "copy" ? copyKind : targetKind,
          documentId: body.action === "copy" ? undefined : document!.id,
          sourceVersion: undefined,
          status: "Editing" as const,
          savedRecordId: undefined,
          requests: [],
          version: 1,
          createdAt: new Date().toISOString(),
        }
      : draft;
    next.values =
      body.action === "copy"
        ? copiedDocumentValues(values, copyKind)
        : structuredClone(values);
    if (body.action !== "copy") {
      next.kind = targetKind;
      next.values.fields.number ||= document!.number;
      next.sourceVersion = document!.version || 1;
      next.version += 1;
    }
    next.updatedAt = new Date().toISOString();
    if (createDraft) draftRows(db).push(next);
    (db.replica.documentRecoveryRequests ??= []).push({
      requestId: body.requestId,
      userId: actor.userId,
      sourceId: draft.id,
      action: body.action,
      draftId: next.id,
    });
    saveDatabase(db);
    return HttpResponse.json(next);
  }),
  http.get(`${base}/:id`, ({ params }) => {
    const draft = draftRows(getDatabase()).find((row) => row.id === params.id);
    if (!draft) return fail("Draft not found.", 404);
    if (!allowed(draft))
      return fail("Your role does not allow this action.", 403);
    return HttpResponse.json(draft);
  }),
  http.delete(`${base}/:id`, ({ params }) => {
    const db = getDatabase(),
      draft = draftRows(db).find((row) => row.id === params.id);
    if (!draft) return fail("Draft not found.", 404);
    if (!allowed(draft))
      return fail("Your role does not allow this action.", 403);
    db.replica.documentDrafts = draftRows(db).filter(
      (row) => row.id !== draft.id,
    );
    saveDatabase(db);
    return HttpResponse.json({ deleted: true });
  }),
  http.post(`${base}/:id/append`, async ({ params, request }) => {
    const db = getDatabase(),
      draft = draftRows(db).find((row) => row.id === params.id);
    if (!draft) return fail("Draft not found.", 404);
    if (!allowed(draft))
      return fail("Your role does not allow this action.", 403);
    const body = (await request.json()) as {
      expectedVersion: number;
      requestId: string;
      serviceIds?: string[];
      guideId?: string;
      source?: string;
      partIds?: string[];
      includeLabor?: boolean;
      notes?: string;
      inspectionId?: string;
      vehicleId: string;
    };
    if (!body.requestId) return fail("A request identifier is required.");
    if (draft.requests.includes(body.requestId))
      return HttpResponse.json(draft);
    if (draft.status !== "Editing" || draft.version !== body.expectedVersion)
      return fail("This draft changed. Reopen it before saving.", 409);
    const vehicle = db.vehicles.find(
      (row) =>
        row.id === draft.values.vehicleId &&
        row.customerId === draft.values.customerId,
    );
    if (!vehicle || body.vehicleId !== vehicle.id)
      return fail("Keep the document's selected vehicle for this transfer.");
    const items: LineItem[] = [];
    if (body.serviceIds) {
      if (
        !hasAccess(requestActor(), "Diagnosis", "Full") ||
        !Array.isArray(body.serviceIds) ||
        body.serviceIds.some(
          (id) => !db.replica.records.services.some((row) => row.id === id),
        )
      )
        return fail("Choose valid services.");
      for (const id of new Set(body.serviceIds)) {
        const service = db.replica.records.services.find(
          (row) => row.id === id,
        )!;
        items.push(
          normalizeDocumentLine(
            serviceDocumentLine(db, service, vehicle.customerId),
            draft.values.taxRate,
          ),
        );
      }
    }
    if (body.guideId) {
      if (!hasAccess(requestActor(), "Diagnosis", "Full"))
        return fail("Your role does not allow this action.", 403);
      const source = body.source || "ARI Labor Guides";
      if (!["ARI Labor Guides", "ProDemand", "Expert Support"].includes(source))
        return fail("Choose valid options.");
      if (
        source === "ProDemand" &&
        !db.replica.preferences["integration.ProDemand"]
      )
        return fail("Connect the mock ProDemand account first.", 409);
      const guide = laborCatalog(source).find((row) => row.id === body.guideId);
      if (
        !guide ||
        !Array.isArray(body.partIds) ||
        body.partIds.some((id) => !guide.parts.some((part) => part.id === id))
      )
        return fail("Select valid labor and parts.");
      if (body.includeLabor)
        items.push({
          id: crypto.randomUUID(),
          name: guide.name,
          description: guide.description,
          type: "Labor",
          pricingMode: "Hourly",
          hours: guide.hours,
          rate: defaultLaborPrice(db, vehicle.customerId),
          unit: "小時",
          quantity: guide.hours,
          price: defaultLaborPrice(db, vehicle.customerId),
          ...documentLineTax(db, "Labor", vehicle.customerId),
        });
      for (const part of guide.parts.filter((part) =>
        body.partIds!.includes(part.id),
      )) {
        const existing = db.parts.find((row) => row.sku === part.sku);
        items.push({
          id: crypto.randomUUID(),
          name: part.name,
          description: existing?.description,
          unit: existing?.unit || "件",
          type: "Part",
          partId: existing?.id,
          quantity: part.quantity,
          cost: part.cost,
          price: markedPartPrice(db, part.cost, part.price, vehicle.customerId),
          ...documentLineTax(db, "Part", vehicle.customerId),
        });
      }
    }
    if (body.notes && !hasAccess(requestActor(), "Diagnosis", "Full"))
      return fail("Your role does not allow this action.", 403);
    const inspection =
      body.inspectionId &&
      db.replica.records.inspections.find(
        (row) =>
          row.id === body.inspectionId &&
          row.vehicleId === vehicle.id &&
          row.customerId === vehicle.customerId,
      );
    if (
      body.inspectionId &&
      (!inspection || !hasAccess(requestActor(), "Inspections", "View"))
    )
      return fail("Choose an inspection for this vehicle.");
    if (!items.length && !body.notes?.trim() && !inspection)
      return fail("Select results to bring back to the document.");
    if (items.length)
      draft.values.items = [
        ...draft.values.items.filter((row) => row.name.trim() || row.partId),
        ...items.map((item) =>
          normalizeDocumentLine(item, draft.values.taxRate),
        ),
      ];
    if (draft.values.discountRule)
      draft.values.discount = discountAmount(
        draft.values.items,
        draft.values.discountRule,
      );
    if (body.notes?.trim())
      appendDraftNotes(draft, body.notes.trim().slice(0, 20000));
    if (inspection) {
      draft.values.inspectionIds = [
        ...new Set([...(draft.values.inspectionIds || []), inspection.id]),
      ];
      appendDraftNotes(
        draft,
        `檢查單 ${String(inspection.number)}\n${String(inspection.notes || "")}`,
      );
    }
    draft.requests.push(body.requestId);
    draft.version += 1;
    draft.updatedAt = new Date().toISOString();
    saveDatabase(db);
    return HttpResponse.json(draft);
  }),
];
