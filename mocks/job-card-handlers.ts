import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { requestActor } from "./access";
import { hasAccess } from "@/lib/session";
import { taskForItem } from "@/lib/workflow";
import {
  jobDetails,
  recordJobChange,
  type JobAttachment,
  type PurchaseLine,
} from "@/lib/job-cards";
import { localDate, orderTotal, shiftDate } from "@/lib/format";
import { jobDocumentBody, nextDocumentNumber } from "./replica-handlers";
import type { Invoice, Part, WorkOrder } from "@/lib/types";

const base = "*/api/v1/work-orders/:id";
const failure = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
const denied = () => failure("Your role does not allow this action.", 403);
export const jobCardHandlers = [
  http.patch(`${base}/details`, async ({ params, request }) => {
    const db = getDatabase(),
      order = db.workOrders.find((order) => order.id === params.id);
    if (!order) return failure("Work order not found.", 404);
    const body = (await request.json()) as {
      expectedVersion: number;
      warranty: string;
      notes: string;
    };
    if (body.expectedVersion !== (order.version || 1))
      return failure(
        "This job changed in another window. Reload before saving.",
        409,
      );
    if (typeof body.warranty !== "string" || typeof body.notes !== "string")
      return failure("Enter valid warranty and notes.");
    order.warranty = body.warranty.trim();
    order.notes = body.notes.trim();
    recordJobChange(
      db,
      order,
      "已更新保固與維修備註",
      "",
      requestActor()?.name,
    );
    saveDatabase(db);
    return HttpResponse.json(order);
  }),
  http.post(`${base}/attachments`, async ({ params, request }) => {
    const db = getDatabase(),
      order = db.workOrders.find((order) => order.id === params.id);
    if (!order) return failure("Work order not found.", 404);
    const body = (await request.json()) as JobAttachment & {
      requestId: string;
      expectedVersion: number;
    };
    const existing = jobDetails(db, order.id).attachments.find(
      (attachment) => attachment.id === `attachment-${body.requestId}`,
    );
    if (existing) return HttpResponse.json(existing);
    if (body.expectedVersion !== (order.version || 1))
      return failure(
        "This job changed in another window. Reload before saving.",
        409,
      );
    const match = String(body.dataUrl || "").match(
      /^data:([\w.+\/-]+);base64,([A-Za-z0-9+/]*={0,2})$/,
    );
    if (
      !body.requestId ||
      !body.name?.trim() ||
      !match ||
      !Number.isSafeInteger(body.size) ||
      body.size < 0 ||
      Math.floor((match[2].length * 3) / 4) -
        (match[2].endsWith("==") ? 2 : match[2].endsWith("=") ? 1 : 0) !==
        body.size
    )
      return failure("Choose a valid attachment file.");
    const attachment: JobAttachment = {
      id: `attachment-${body.requestId}`,
      name: body.name.trim(),
      mime: match[1],
      size: body.size,
      dataUrl: body.dataUrl,
      createdAt: new Date().toISOString(),
    };
    jobDetails(db, order.id).attachments.push(attachment);
    recordJobChange(
      db,
      order,
      "已新增附件",
      attachment.name,
      requestActor()?.name,
    );
    saveDatabase(db);
    return HttpResponse.json(attachment, { status: 201 });
  }),
  http.delete(
    `${base}/attachments/:attachmentId`,
    async ({ params, request }) => {
      const db = getDatabase(),
        order = db.workOrders.find((order) => order.id === params.id);
      if (!order) return failure("Work order not found.", 404);
      const meta = jobDetails(db, order.id),
        attachment = meta.attachments.find(
          (attachment) => attachment.id === params.attachmentId,
        );
      if (!attachment) return HttpResponse.json({ removed: true });
      const body = (await request.json()) as { expectedVersion: number };
      if (body.expectedVersion !== (order.version || 1))
        return failure(
          "This job changed in another window. Reload before saving.",
          409,
        );
      meta.attachments = meta.attachments.filter(
        (attachment) => attachment.id !== params.attachmentId,
      );
      recordJobChange(
        db,
        order,
        "已移除附件",
        attachment.name,
        requestActor()?.name,
      );
      saveDatabase(db);
      return HttpResponse.json({ removed: true });
    },
  ),
  http.post(`${base}/actions`, async ({ params, request }) => {
    const db = getDatabase(),
      order = db.workOrders.find((order) => order.id === params.id);
    if (!order) return failure("Work order not found.", 404);
    const body = (await request.json()) as {
      action: string;
      requestId: string;
      expectedVersion: number;
      vendorId: string;
      items: { id: string; quantity: number }[];
      archived: boolean;
    };
    if (!body.requestId) return failure("A request identifier is required.");
    const previous = db.replica.jobRequests?.find(
      (entry) =>
        entry.id === body.requestId &&
        entry.orderId === order.id &&
        entry.action === body.action,
    );
    if (previous) {
      const record =
        db.workOrders.find((row) => row.id === previous.resultId) ||
        db.invoices.find((row) => row.id === previous.resultId) ||
        db.replica.records.accounting.find(
          (row) => row.id === previous.resultId,
        );
      return record
        ? HttpResponse.json(record)
        : failure("Record not found.", 404);
    }
    if (body.expectedVersion !== (order.version || 1))
      return failure(
        "This job changed in another window. Reload before saving.",
        409,
      );
    let result: WorkOrder | Invoice | import("@/lib/replica").DemoRecord;
    if (body.action === "duplicate") {
      if (!hasAccess(requestActor(), "Work orders", "Create")) return denied();
      const itemIds = new Map(
        order.items.map((item) => [item.id, crypto.randomUUID()]),
      );
      const copy: WorkOrder = {
        ...structuredClone(order),
        id: `work-order-${crypto.randomUUID()}`,
        number: nextDocumentNumber(db, "WorkOrder"),
        createdAt: localDate(),
        updatedAt: new Date().toISOString(),
        status: "Scheduled",
        archived: false,
        version: 0,
        signature: "",
        sentAt: undefined,
        renderedSnapshot: undefined,
        emailSnapshot: undefined,
        wipAt: undefined,
        completedAt: undefined,
        duplicateRequestId: body.requestId,
        items: order.items.map((item) => ({
          ...item,
          id: itemIds.get(item.id)!,
        })),
        tasks:
          order.tasks &&
          order.items
            .filter((item) => item.type === "Labor")
            .map((item) => ({
              ...taskForItem(order, item),
              id: itemIds.get(item.id)!,
              name: item.name,
              employeeId: taskForItem(order, item)?.employeeId || "",
              done: false,
            })),
        taskVersion: 0,
      };
      db.workOrders.unshift(copy);
      recordJobChange(
        db,
        copy,
        "已複製工單",
        `來源工單 ${order.number}`,
        requestActor()?.name,
      );
      recordJobChange(
        db,
        order,
        "已建立工單副本",
        copy.number,
        requestActor()?.name,
      );
      result = copy;
    } else if (body.action === "archive") {
      if (typeof body.archived !== "boolean")
        return failure("Choose a valid archive state.");
      if (
        body.archived &&
        db.replica.records.timeEntries.some(
          (entry) =>
            entry.workOrderId === order.id && entry.status === "Running",
        )
      )
        return failure("Stop this job's running clocks before archiving.");
      order.archived = body.archived;
      recordJobChange(
        db,
        order,
        body.archived ? "工單已封存" : "工單已恢復",
        "",
        requestActor()?.name,
      );
      result = order;
    } else if (body.action === "estimate") {
      if (!hasAccess(requestActor(), "Estimates", "Create")) return denied();
      const estimate: Invoice = {
        id: `estimate-${crypto.randomUUID()}`,
        number: nextDocumentNumber(db, "Estimate"),
        kind: "Estimate",
        workOrderId: order.id,
        customerId: order.customerId,
        vehicleId: order.vehicleId,
        title: order.title,
        notes: order.notes,
        items: structuredClone(order.items),
        taxRate: order.taxRate,
        discount: order.discount,
        other: order.other,
        otherTax: order.otherTax,
        taxBreakdown: order.taxBreakdown,
        total: orderTotal(order.items, order),
        paid: 0,
        status: "Draft",
        createdAt: localDate(),
        updatedAt: new Date().toISOString(),
        dueAt: shiftDate(localDate(), 7),
        signatureRequired: db.replica.preferences.requireSignature === true,
        signature: "",
        labels: order.labels,
      };
      Object.assign(
        estimate,
        jobDocumentBody(db, order, "Estimate", estimate.number),
      );
      db.invoices.unshift(estimate);
      recordJobChange(
        db,
        order,
        "已建立關聯估價單",
        estimate.number,
        requestActor()?.name,
      );
      result = estimate;
    } else if (body.action === "purchase-order") {
      if (!hasAccess(requestActor(), "Accounting", "Create")) return denied();
      const vendor = db.replica.records.vendors.find(
        (vendor) => vendor.id === body.vendorId,
      );
      if (
        !vendor ||
        !Array.isArray(body.items) ||
        !body.items.length ||
        new Set(body.items.map((item) => item.id)).size !== body.items.length
      )
        return failure("Choose a vendor and purchase items.");
      const selected = body.items.map((entry) => ({
        ...entry,
        item: order.items.find(
          (item) =>
            item.id === entry.id && item.type === "Part" && !item.declined,
        ),
      }));
      if (
        selected.some(
          (entry) =>
            !entry.item ||
            !Number.isFinite(entry.quantity) ||
            entry.quantity <= 0,
        )
      )
        return failure("Enter positive purchase quantities.");
      const pending: Part[] = [];
      const lines: PurchaseLine[] = selected.map((entry) => {
        const item = entry.item!;
        let part = db.parts.find((part) => part.id === item.partId);
        if (!part) {
          part = {
            id: `part-${crypto.randomUUID()}`,
            sku: `JOB-${order.number}-${item.id.slice(0, 8)}`,
            name: item.name,
            category: "工單採購",
            supplier: String(vendor.name),
            stock: 0,
            minimum: 0,
            cost: Number(item.cost || 0),
            price: item.price,
            unit: item.unit || "個",
            status: "Ordered",
            origin: "Manual",
          };
          pending.push(part);
        }
        return {
          id: item.id,
          partId: part.id,
          name: part.name,
          quantity: entry.quantity,
          cost: Number(item.cost || part.cost),
        };
      });
      const record = {
        id: `purchase-${crypto.randomUUID()}`,
        createdAt: localDate(),
        updatedAt: new Date().toISOString(),
        number: `PO-${localDate().replaceAll("-", "")}-${String(db.replica.records.accounting.length + 1).padStart(4, "0")}`,
        kind: "Purchase order",
        vendorId: vendor.id,
        date: localDate(),
        dueAt: shiftDate(localDate(), 14),
        amount:
          Math.round(
            lines.reduce((sum, line) => sum + line.cost * line.quantity, 0) *
              100,
          ) / 100,
        tax: 0,
        status: "Ordered",
        paymentStatus: "Unpaid",
        category: "Parts",
        workOrderId: order.id,
        items: JSON.stringify(lines),
        partId: lines[0].partId,
        quantity: lines[0].quantity,
        notes: `工單 ${order.number} 的零件採購。`,
      };
      db.parts.push(...pending);
      for (const line of lines)
        order.items.find((item) => item.id === line.id)!.partId = line.partId;
      db.replica.records.accounting.unshift(record);
      recordJobChange(
        db,
        order,
        "已建立關聯採購單",
        record.number,
        requestActor()?.name,
      );
      result = record;
    } else return failure("Action unavailable.");
    db.replica.jobRequests ??= [];
    db.replica.jobRequests.push({
      id: body.requestId,
      orderId: order.id,
      action: body.action,
      resultId: result.id,
    });
    saveDatabase(db);
    return HttpResponse.json(result, { status: 201 });
  }),
];
