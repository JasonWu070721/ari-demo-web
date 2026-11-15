import { captureNotificationTemplates } from "@/lib/notifications";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import {
  deliverNotification,
  notificationRows,
  processNotifications,
} from "@/lib/notifications";
import { renderTemplate } from "@/lib/template-renderer";

const base = "*/api/v1/notifications";
export const notificationHandlers = [
  http.post(`${base}/process`, async ({ request }) => {
    const body = (await request.json()) as { asOf?: string };
    if (body.asOf && !Number.isFinite(Date.parse(body.asOf)))
      return HttpResponse.json(
        { message: "Choose a valid date." },
        { status: 422 },
      );
    const db = getDatabase();
    const result = processNotifications(db, body.asOf);
    await captureNotificationTemplates(db);
    saveDatabase(db);
    return HttpResponse.json(result);
  }),
  http.post(`${base}/:id/preview`, async ({ params }) => {
    const db = getDatabase();
    const row = notificationRows(db).find((row) => row.id === params.id);
    if (!row)
      return HttpResponse.json(
        { message: "Record not found." },
        { status: 404 },
      );
    if (
      row.channel === "Email" &&
      !row.html &&
      typeof window !== "undefined" &&
      row.kind !== "Review request"
    ) {
      const kind = row.kind === "Service reminder" ? "Reminder" : "Appointment";
      const formType =
        kind === "Reminder" ? "Service Reminder" : "Appointment Confirmation";
      const template = db.replica.records.templates.find(
        (item) => item.channel === "Email" && item.type === formType,
      );
      row.html = (
        await renderTemplate(db, {
          kind,
          id: row.reference,
          formType,
          channel: "Email",
          templateId: template?.id,
        })
      ).html;
      saveDatabase(db);
    }
    return HttpResponse.json(row);
  }),
  http.post(`${base}/:id/deliver`, async ({ params, request }) => {
    const body = (await request.json()) as {
      expectedVersion: number;
      recipient?: string;
      fail?: boolean;
    };
    const db = getDatabase();
    const row = notificationRows(db).find((row) => row.id === params.id);
    if (!row)
      return HttpResponse.json(
        { message: "Record not found." },
        { status: 404 },
      );
    if (row.status === "Sent") return HttpResponse.json(row);
    if (row.status === "Cancelled")
      return HttpResponse.json(
        { message: "This notification was cancelled." },
        { status: 409 },
      );
    if (body.expectedVersion !== row.version)
      return HttpResponse.json(
        { message: "This notification changed. Reload before retrying." },
        { status: 409 },
      );
    if (body.recipient !== undefined)
      row.recipient = String(body.recipient).trim();
    await captureNotificationTemplates(db);
    deliverNotification(db, row, { fail: body.fail === true });
    saveDatabase(db);
    return HttpResponse.json(row);
  }),
];
