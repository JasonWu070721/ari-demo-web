import { captureNotificationTemplates } from "@/lib/notifications";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { requestActor } from "./access";
import { normalizeReminder } from "@/lib/service-reminders";
import {
  deliverNotification,
  enqueueNotification,
  reconcileServiceNotifications,
} from "@/lib/notifications";
import { addActivity } from "@/lib/activity";
import { nextDocumentNumber } from "./replica-handlers";
import { localDate } from "@/lib/format";
import { workflow } from "@/lib/workflow";
import { recordJobChange } from "@/lib/job-cards";

const base = "*/api/v1/reminders";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
export const reminderHandlers = [
  http.post(base, async ({ request }) => {
    const db = getDatabase();
    const body = (await request.json()) as Record<string, unknown>;
    const existing = db.replica.records.reminders.find(
      (row) =>
        body.requestId &&
        (row.requestId === body.requestId ||
          row.operationRequestId === body.requestId),
    );
    if (existing) return HttpResponse.json(existing);
    try {
      const row = normalizeReminder(db, body);
      row.requestId = String(body.requestId || crypto.randomUUID());
      db.replica.records.reminders.unshift(row);
      const linkedOrder = db.workOrders.find(
        (order) => order.id === row.workOrderId,
      );
      if (linkedOrder)
        recordJobChange(
          db,
          linkedOrder,
          "已建立服務提醒",
          String(row.name),
          requestActor()?.name,
        );
      reconcileServiceNotifications(db, row);
      await captureNotificationTemplates(db);
      addActivity(db, {
        user: requestActor()?.name,
        action: "已新增服務提醒",
        resource: "Reminders",
        referenceId: row.id,
        details: String(row.name),
      });
      saveDatabase(db);
      return HttpResponse.json(row, { status: 201 });
    } catch (error) {
      return fail((error as Error).message);
    }
  }),
  http.patch(`${base}/:id`, async ({ params, request }) => {
    const db = getDatabase();
    const body = (await request.json()) as Record<string, unknown>;
    const current = db.replica.records.reminders.find(
      (row) => row.id === params.id,
    );
    if (!current) return fail("Record not found.", 404);
    if (Number(body.expectedVersion) !== Number(current.version || 1))
      return fail("This reminder changed. Reload before saving.", 409);
    try {
      const next = normalizeReminder(db, body, current);
      Object.assign(current, next);
      reconcileServiceNotifications(db, current);
      await captureNotificationTemplates(db);
      addActivity(db, {
        user: requestActor()?.name,
        action: "已更新服務提醒",
        resource: "Reminders",
        referenceId: current.id,
        details: String(current.name),
      });
      saveDatabase(db);
      return HttpResponse.json(current);
    } catch (error) {
      return fail((error as Error).message);
    }
  }),
  http.post(`${base}/:id/actions`, async ({ params, request }) => {
    const db = getDatabase();
    const body = (await request.json()) as {
      action: string;
      requestId: string;
      channel?: "Email" | "SMS";
    };
    const row = db.replica.records.reminders.find(
      (row) => row.id === params.id,
    );
    if (!row) return fail("Record not found.", 404);
    if (body.action === "work-order") {
      const previous = db.workOrders.find(
        (order) => order.id === row.workOrderId,
      );
      if (previous) return HttpResponse.json(previous);
      const order = {
        id: `work-order-${crypto.randomUUID()}`,
        number: nextDocumentNumber(db, "WorkOrder"),
        customerId: String(row.customerId),
        vehicleId: String(row.vehicleId),
        title: String(row.name),
        status:
          workflow(db).columns.find((column) => column.id === "created")
            ?.status ||
          workflow(db).columns[0]?.status ||
          "Scheduled",
        priority: "Normal" as const,
        technician: "",
        createdAt: localDate(),
        dueAt: String(row.dueAt),
        notes: String(row.notes || ""),
        items: [],
        version: 1,
      };
      db.workOrders.unshift(order);
      workflow(db).order.unshift(order.id);
      row.workOrderId = order.id;
      row.version = Number(row.version || 1) + 1;
      row.updatedAt = new Date().toISOString();
      recordJobChange(
        db,
        order,
        "已由服務提醒建立工單",
        String(row.name),
        requestActor()?.name,
      );
      saveDatabase(db);
      return HttpResponse.json(order);
    }
    if (body.action === "complete" || body.action === "reopen") {
      row.status = body.action === "complete" ? "Completed" : "Scheduled";
      row.completedAt =
        body.action === "complete" ? new Date().toISOString() : "";
      row.version = Number(row.version || 1) + 1;
      reconcileServiceNotifications(db, row);
    } else if (body.action === "send") {
      const customer = db.customers.find(
        (customer) => customer.id === row.customerId,
      );
      const channel = body.channel === "SMS" ? "SMS" : "Email";
      const notification = enqueueNotification(db, {
        key: `manual-service:${row.id}:${body.requestId || "default"}`,
        kind: "Service reminder",
        reference: row.id,
        customerId: String(row.customerId),
        channel,
        recipient:
          channel === "Email" ? customer?.email || "" : customer?.phone || "",
        subject: String(
          db.replica.preferences.reminderSubject || "車輛保養提醒",
        ),
        text: `${customer?.name || "您好"}，您的愛車 ${String(row.name)} 預計於 ${String(row.dueAt)} 保養。\n${String(db.replica.preferences.reminderMessage || "歡迎與我們預約。")}`,
        scheduledAt: new Date().toISOString(),
      });
      deliverNotification(db, notification);
    } else return fail("Action unavailable.");
    await captureNotificationTemplates(db);
    addActivity(db, {
      user: requestActor()?.name,
      action:
        body.action === "complete"
          ? "已完成服務提醒"
          : body.action === "reopen"
            ? "已重新開啟服務提醒"
            : "已模擬寄送保養提醒",
      resource: "Reminders",
      referenceId: row.id,
    });
    saveDatabase(db);
    return HttpResponse.json(row);
  }),
];
