import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { requestActor } from "./access";
import { hasAccess } from "@/lib/session";
import {
  accountingAttachments,
  accountingLines,
  accountingMovements,
  applyAccountingAction,
  normalizeAccountingDocument,
} from "@/lib/accounting";
import { recordPurchaseCosts } from "@/lib/inventory-costs";
import { addActivity } from "@/lib/activity";
import { applyStockMovements } from "@/lib/stock";
import { recordJobChange } from "@/lib/job-cards";
import { escapeHtml } from "@/lib/templates";
import { money } from "@/lib/format";

const base = "*/api/v1/accounting";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
export const accountingHandlers = [
  http.post(`${base}/documents`, async ({ request }) => {
    const db = getDatabase(),
      body = (await request.json()) as Record<string, unknown>;
    if (body.requestId) {
      const existing = db.replica.records.accounting.find(
        (row) => row.operationRequestId === body.requestId,
      );
      if (existing) {
        if (
          existing.confidential &&
          !hasAccess(requestActor(), "Accounting", "Delete")
        )
          return fail("Your role does not allow this action.", 403);
        return HttpResponse.json(existing);
      }
    }
    if (body.confidential && !hasAccess(requestActor(), "Accounting", "Delete"))
      return fail("Your role does not allow this action.", 403);
    try {
      const record = normalizeAccountingDocument(db, body);
      if (!applyStockMovements(db, accountingMovements(db, record, 1)))
        throw new Error(
          "The inventory adjustment is invalid or would make stock negative.",
        );
      recordPurchaseCosts(db, record);
      db.replica.records.accounting.unshift(record);
      const order = db.workOrders.find(
        (order) => order.id === record.workOrderId,
      );
      if (order)
        recordJobChange(
          db,
          order,
          "已建立會計與採購紀錄",
          String(record.number),
          requestActor()?.name,
        );
      saveDatabase(db);
      return HttpResponse.json(record, { status: 201 });
    } catch (error) {
      return fail(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.patch(`${base}/documents/:id`, async ({ params, request }) => {
    const db = getDatabase(),
      record = db.replica.records.accounting.find(
        (row) => row.id === params.id,
      );
    if (!record) return fail("Record not found.", 404);
    const body = (await request.json()) as Record<string, unknown>;
    const changes = JSON.stringify(
      Object.fromEntries(
        Object.entries(body).filter(
          ([key]) => !["requestId", "expectedVersion"].includes(key),
        ),
      ),
    );
    if (
      (record.confidential || body.confidential) &&
      !hasAccess(requestActor(), "Accounting", "Delete")
    )
      return fail("Your role does not allow this action.", 403);
    if (body.requestId && record.editRequestId === body.requestId)
      return record.editPayload === changes
        ? HttpResponse.json(record)
        : fail(
            "This request ID has already been used for different changes.",
            409,
          );
    if (body.expectedVersion !== Number(record.version || 1))
      return fail(
        "This record has changed. Reopen it to load the latest version.",
        409,
      );
    try {
      const next = normalizeAccountingDocument(db, body, record);
      if (
        !applyStockMovements(db, [
          ...accountingMovements(db, record, -1),
          ...accountingMovements(db, next, 1),
        ])
      )
        throw new Error(
          "The inventory adjustment is invalid or would make stock negative.",
        );
      recordPurchaseCosts(db, next, record);
      Object.assign(record, next);
      record.editRequestId = String(body.requestId || "");
      record.editPayload = changes;
      const order = db.workOrders.find(
        (order) => order.id === record.workOrderId,
      );
      if (order)
        recordJobChange(
          db,
          order,
          "已更新會計與採購紀錄",
          String(record.number),
          requestActor()?.name,
        );
      saveDatabase(db);
      return HttpResponse.json(record);
    } catch (error) {
      return fail(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.post(`${base}/:id/actions`, async ({ params, request }) => {
    const db = getDatabase(),
      record = db.replica.records.accounting.find(
        (row) => row.id === params.id,
      );
    if (!record) return fail("Record not found.", 404);
    if (
      record.confidential &&
      !hasAccess(requestActor(), "Accounting", "Delete")
    )
      return fail("Your role does not allow this action.", 403);
    const body = (await request.json()) as {
      action: string;
      expectedVersion: number;
      requestId: string;
    };
    const requests = String(record.actionRequests || "").split("|");
    if (body.requestId && requests.includes(body.requestId))
      return HttpResponse.json(record);
    if (body.expectedVersion !== Number(record.version || 1))
      return fail(
        "This record has changed. Reopen it to load the latest version.",
        409,
      );
    try {
      applyAccountingAction(db, record, body.action);
      if (body.requestId)
        record.actionRequests = [
          ...requests.filter(Boolean),
          body.requestId,
        ].join("|");
      const order = db.workOrders.find(
        (order) => order.id === record.workOrderId,
      );
      if (order)
        recordJobChange(
          db,
          order,
          body.action === "receive"
            ? "採購已驗收入庫"
            : body.action === "send"
              ? "採購單已模擬寄送"
              : "會計紀錄已更新",
          String(record.number),
          requestActor()?.name,
        );
      saveDatabase(db);
      return HttpResponse.json(record);
    } catch (error) {
      return fail(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.post(`${base}/:id/finalize`, async ({ params, request }) => {
    const db = getDatabase();
    const record = db.replica.records.accounting.find(
      (row) => row.id === params.id,
    );
    if (!record) return fail("Record not found.", 404);
    if (
      record.confidential &&
      !hasAccess(requestActor(), "Accounting", "Delete")
    )
      return fail("Your role does not allow this action.", 403);
    const body = (await request.json()) as Record<string, unknown>;
    if (body.requestId && record.receiptRequestId === body.requestId)
      return HttpResponse.json(record);
    if (record.status !== "Receiving")
      return fail("Start receiving before finalizing this purchase.", 409);
    if (body.expectedVersion !== Number(record.version || 1))
      return fail(
        "This record has changed. Reopen it to load the latest version.",
        409,
      );
    try {
      const receivingItems = body.items;
      if (
        !Array.isArray(receivingItems) ||
        receivingItems.some(
          (line) =>
            !line ||
            typeof line !== "object" ||
            !Number.isFinite(Number(line.quantity)) ||
            Number(line.quantity) < 0,
        )
      )
        throw new Error("Enter valid received quantities.");
      const receivedItems = receivingItems.filter(
        (line) => Number(line.quantity) > 0,
      );
      if (!receivedItems.length)
        throw new Error("Receive at least one item before finalizing.");
      const next = normalizeAccountingDocument(
        db,
        { ...body, items: receivedItems, kind: "Purchase", status: "Received" },
        record,
      );
      const prices = Array.isArray(body.salePrices)
        ? (body.salePrices as { partId: string; price: number }[])
        : [];
      if (
        prices.some(
          (row) =>
            !receivedItems.some((line) => line.partId === row.partId) ||
            !db.parts.some((part) => part.id === row.partId) ||
            !Number.isFinite(row.price) ||
            row.price < 0,
        )
      )
        throw new Error("Enter valid sale prices.");
      if (!applyStockMovements(db, accountingMovements(db, next, 1)))
        throw new Error(
          "The inventory adjustment is invalid or would make stock negative.",
        );
      recordPurchaseCosts(db, next);
      for (const price of prices)
        db.parts.find((part) => part.id === price.partId)!.price = price.price;
      Object.assign(record, next, {
        orderedItems: record.orderedItems || record.items,
        receivedAt: new Date().toISOString(),
        receiptRequestId: String(body.requestId || ""),
      });
      addActivity(db, {
        action: "採購驗收與成本已確認",
        resource: "Accounting",
        user: requestActor()?.name,
        role: requestActor()?.role,
        referenceId: record.id,
        referenceKind: "accounting",
        details: String(record.number),
      });
      const order = db.workOrders.find(
        (order) => order.id === record.workOrderId,
      );
      if (order)
        recordJobChange(
          db,
          order,
          "採購驗收與庫存成本已更新",
          String(record.number),
          requestActor()?.name,
        );
      saveDatabase(db);
      return HttpResponse.json(record);
    } catch (error) {
      return fail(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.post(`${base}/extract`, async ({ request }) => {
    const body = (await request.json()) as { name: string; dataUrl: string };
    if (
      !body.name ||
      !/^data:[\w.+\/-]+;base64,[\w+/=]*$/.test(String(body.dataUrl))
    )
      return fail("Choose a receipt image or file.");
    return HttpResponse.json({
      vendorId: getDatabase().replica.records.vendors[0]?.id || "",
      invoiceNumber: "DEMO-RECEIPT-2026",
      notes: `由 ${body.name} 模擬辨識，請確認各項金額。`,
      items: [
        {
          id: crypto.randomUUID(),
          name: "車間清潔與耗材",
          partId: "",
          quantity: 2,
          cost: 350,
          taxRate: 5,
        },
        {
          id: crypto.randomUUID(),
          name: "工具保養用品",
          partId: "",
          quantity: 1,
          cost: 480,
          taxRate: 5,
        },
      ],
    });
  }),
  http.get(`${base}/:id/preview`, ({ params, request }) => {
    const db = getDatabase(),
      record = db.replica.records.accounting.find(
        (row) => row.id === params.id,
      );
    if (!record) return fail("Record not found.", 404);
    if (
      record.confidential &&
      !hasAccess(requestActor(), "Accounting", "Delete")
    )
      return fail("Your role does not allow this action.", 403);
    const english = new URL(request.url).searchParams.get("locale") === "en";
    const labels = english
      ? ["Item", "Quantity", "Unit cost", "Tax", "Total"]
      : ["項目", "數量", "單價", "稅額", "總額"];
    const vendor = db.replica.records.vendors.find(
      (vendor) => vendor.id === record.vendorId,
    );
    const rows = accountingLines(record, db)
      .map(
        (line) =>
          `<tr><td>${escapeHtml(line.name)}</td><td>${line.quantity}</td><td>${escapeHtml(money(line.cost))}</td><td>${escapeHtml(money((line.cost * line.quantity * line.taxRate) / 100))}</td><td>${escapeHtml(money(line.cost * line.quantity))}</td></tr>`,
      )
      .join("");
    const html = `<!doctype html><html lang="${english ? "en" : "zh-Hant"}"><meta charset="utf-8"><title>${escapeHtml(record.number)}</title><style>body{font-family:Arial,sans-serif;padding:30px;color:#263b2d}table{width:100%;border-collapse:collapse;margin:24px 0}th,td{padding:12px;border-bottom:1px solid #ddd;text-align:left}p{white-space:pre-wrap;line-height:1.8}@page{size:A4;margin:15mm}</style><h1>${escapeHtml(db.settings.name)}</h1><h2>${escapeHtml(record.number)}</h2><p>${escapeHtml(vendor?.name)}\n${escapeHtml(record.date)}\n${escapeHtml(record.poNumber)} ${escapeHtml(record.invoiceNumber)}</p><table><thead><tr>${labels.map((label) => `<th>${label}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table><p>${labels[3]} ${escapeHtml(money(Number(record.tax || 0)))}\n${labels[4]} ${escapeHtml(money(Number(record.amount || 0) + Number(record.tax || 0)))}</p><p>${escapeHtml(record.notes)}</p><p>${accountingAttachments(
      record,
    )
      .map((file) => escapeHtml(file.name))
      .join(" · ")}</p></html>`;
    return HttpResponse.json({ html });
  }),
];
