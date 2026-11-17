import { procurementDraftContext } from "@/lib/document-procurement";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { requestActor } from "./access";
import { hasAccess } from "@/lib/session";
import { supplierOffers } from "@/lib/procurement";
import { normalizeAccountingDocument } from "@/lib/accounting";
import { localDate, shiftDate } from "@/lib/format";
import type { Database, Part } from "@/lib/types";

const base = "*/api/v1/procurement";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
const sources = ["Ebay", "PartsTech", "Nexpart"];
export const procurementHandlers = [
  http.get(`${base}/search`, ({ request }) => {
    const query = new URL(request.url).searchParams,
      source = query.get("source") || "Ebay";
    if (!sources.includes(source))
      return fail("Choose a valid supplier source.");
    const db = getDatabase();
    if (source !== "Ebay" && !db.replica.preferences[`integration.${source}`])
      return fail(
        "Connect this supplier in Settings before searching parts.",
        409,
      );
    const search = (query.get("q") || "").toLowerCase().trim();
    return HttpResponse.json(
      supplierOffers(db, source).filter((offer) =>
        [offer.sku, offer.name, offer.category, offer.vendor, offer.fitment]
          .join(" ")
          .toLowerCase()
          .includes(search),
      ),
    );
  }),
  http.post(`${base}/prepare-items`, async ({ request }) => {
    const db = getDatabase(),
      body = (await request.json()) as {
        items: { id: string; quantity: number; quotedCost: number }[];
      };
    if (!Array.isArray(body.items) || !body.items.length)
      return fail("Choose supplier items before checking out.");
    const offers = sources.flatMap((source) => supplierOffers(db, source));
    const selected = body.items.map((item) => ({
      item,
      offer: offers.find((offer) => offer.id === item.id),
    }));
    if (
      selected.some(
        ({ item, offer }) =>
          !offer ||
          !Number.isFinite(item.quantity) ||
          item.quantity <= 0 ||
          item.quantity > offer.available,
      ) ||
      new Set(selected.map(({ offer }) => offer?.vendorId)).size !== 1
    )
      return fail("Choose items from one vendor with valid quantities.");
    if (
      selected.some(
        ({ offer }) =>
          offer!.source !== "Ebay" &&
          !db.replica.preferences[`integration.${offer!.source}`],
      )
    )
      return fail(
        "Connect this supplier in Settings before ordering parts.",
        409,
      );
    if (selected.some(({ item, offer }) => item.quotedCost !== offer!.cost))
      return fail(
        "Supplier prices changed. Refresh the quote before ordering.",
        409,
      );
    const pending: Part[] = [];
    const items = selected.map(({ item, offer }) => {
      let part = [...db.parts, ...pending].find(
        (part) => part.sku.toLowerCase() === offer!.sku.toLowerCase(),
      );
      if (!part) {
        part = {
          id: `part-${crypto.randomUUID()}`,
          sku: offer!.sku,
          name: offer!.name,
          category: offer!.category,
          supplier: offer!.vendorId,
          stock: 0,
          minimum: 2,
          cost: offer!.cost,
          price: offer!.price,
          unit: offer!.unit,
          fitment: offer!.fitment,
          origin: "Imported",
          source: offer!.source,
          status: "Ordered",
          notes: "供應商採購備料，等待驗收入庫。",
        };
        pending.push(part);
      }
      return {
        id: crypto.randomUUID(),
        name: offer!.name,
        partId: part.id,
        quantity: item.quantity,
        cost: offer!.cost,
        taxRate: Number(db.replica.preferences.taxRate || 0),
      };
    });
    db.parts.push(...pending);
    saveDatabase(db);
    return HttpResponse.json({ vendorId: selected[0].offer!.vendorId, items });
  }),
  http.post(`${base}/orders`, async ({ request }) => {
    const db = getDatabase(),
      body = (await request.json()) as {
        requestId: string;
        items: { id: string; quantity: number; quotedCost: number }[];
        notes: string;
        workOrderId?: string;
        draftId?: string;
      };
    if (!hasAccess(requestActor(), "Accounting", "Create"))
      return fail("Your role does not allow this action.", 403);
    if (!body.requestId) return fail("A request identifier is required.");
    const prior = db.replica.procurementRequests?.find(
      (row) => row.id === body.requestId,
    );
    let context: ReturnType<typeof procurementDraftContext> | undefined;
    if (body.draftId) {
      try {
        context = procurementDraftContext(
          db,
          body.draftId,
          requestActor()!.userId,
          Boolean(prior),
        );
      } catch (error) {
        return fail((error as Error).message, 409);
      }
      const documentModule =
        context.sourceDocumentKind === "WorkOrder"
          ? "Work orders"
          : context.sourceDocumentKind === "Estimate"
            ? "Estimates"
            : "Invoices";
      if (
        !hasAccess(
          requestActor(),
          documentModule,
          context.documentId ? "Edit" : "Create",
        )
      )
        return fail("Your role does not allow this action.", 403);
      if (body.workOrderId && body.workOrderId !== context.workOrderId)
        return fail("Choose the document’s associated job card.");
    }
    if (prior) {
      const records = prior.recordIds.map((id) =>
        db.replica.records.accounting.find((row) => row.id === id),
      );
      if (
        records.some(
          (record) =>
            record &&
            String(record.sourceDraftId || "") !==
              String(context?.sourceDraftId || ""),
        )
      )
        return fail(
          "This order request belongs to another document draft.",
          409,
        );
      return records.every(Boolean)
        ? HttpResponse.json(records)
        : fail("Record not found.", 404);
    }
    if (
      !Array.isArray(body.items) ||
      !body.items.length ||
      new Set(body.items.map((item) => item.id)).size !== body.items.length
    )
      return fail("Choose supplier items before checking out.");
    const offers = sources.flatMap((source) => supplierOffers(db, source));
    const selected = body.items.map((item) => ({
      item,
      offer: offers.find((offer) => offer.id === item.id),
    }));
    if (
      selected.some(
        ({ item, offer }) =>
          !offer ||
          !Number.isFinite(item.quantity) ||
          item.quantity <= 0 ||
          item.quantity > offer.available,
      )
    )
      return fail("Choose quantities within supplier availability.");
    if (
      selected.some(
        ({ offer }) =>
          offer!.source !== "Ebay" &&
          !db.replica.preferences[`integration.${offer!.source}`],
      )
    )
      return fail(
        "Connect this supplier in Settings before ordering parts.",
        409,
      );
    if (selected.some(({ item, offer }) => item.quotedCost !== offer!.cost))
      return fail(
        "Supplier prices changed. Refresh the quote before ordering.",
        409,
      );
    const parts: Part[] = [];
    const working: Database = {
      ...db,
      parts: [...db.parts],
      replica: {
        ...db.replica,
        records: {
          ...db.replica.records,
          accounting: [...db.replica.records.accounting],
        },
      },
    };
    try {
      for (const { offer } of selected) {
        if (
          working.parts.some(
            (part) => part.sku.toLowerCase() === offer!.sku.toLowerCase(),
          )
        )
          continue;
        if (!hasAccess(requestActor(), "Inventory", "Create"))
          return fail("Your role does not allow this action.", 403);
        const part: Part = {
          id: `part-${crypto.randomUUID()}`,
          sku: offer!.sku,
          name: offer!.name,
          category: offer!.category,
          supplier: offer!.vendorId,
          stock: 0,
          minimum: 2,
          cost: offer!.cost,
          price: offer!.price,
          unit: offer!.unit,
          fitment: offer!.fitment,
          source: offer!.source,
          origin: "Imported",
          status: "Ordered",
          notes: "供應商採購建立，收到零件後驗收入庫。",
        };
        working.parts.push(part);
        parts.push(part);
      }
      const vendorIds = [
        ...new Set(selected.map(({ offer }) => offer!.vendorId)),
      ];
      const records = vendorIds.map((vendorId) => {
        const items = selected
          .filter(({ offer }) => offer!.vendorId === vendorId)
          .map(({ item, offer }) => ({
            id: crypto.randomUUID(),
            name: offer!.name,
            partId: working.parts.find(
              (part) => part.sku.toLowerCase() === offer!.sku.toLowerCase(),
            )!.id,
            quantity: item.quantity,
            cost: offer!.cost,
            taxRate: Number(db.replica.preferences.taxRate || 0),
          }));
        const record = normalizeAccountingDocument(working, {
          kind: "Purchase order",
          vendorId,
          items,
          date: localDate(),
          dueAt: shiftDate(localDate(), 14),
          status: "Draft",
          paidAmount: 0,
          notes: String(body.notes || "供應商採購訂單，請確認規格與交期。"),
          workOrderId: context?.workOrderId || body.workOrderId || "",
          requestId: `${body.requestId}:${vendorId}`,
        });
        if (context) Object.assign(record, context);
        working.replica.records.accounting.unshift(record);
        return record;
      });
      db.parts.push(...parts);
      db.replica.records.accounting.unshift(...records);
      db.replica.procurementRequests ??= [];
      db.replica.procurementRequests.push({
        id: body.requestId,
        recordIds: records.map((record) => record.id),
      });
      saveDatabase(db);
      return HttpResponse.json(records, { status: 201 });
    } catch (error) {
      return fail(
        error instanceof Error
          ? error.message
          : "Could not create purchase orders.",
      );
    }
  }),
];
