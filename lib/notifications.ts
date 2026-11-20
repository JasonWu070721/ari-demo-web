import { validEmailAddresses } from "./email-addresses";
import { appointmentReminderChoices } from "./appointment-options";
import type { Appointment, Database } from "./types";
import type { DemoRecord } from "./replica";
import { localDate, shiftDate } from "./format";
import { addActivity } from "./activity";

export type NotificationKind =
  | "Booking confirmation"
  | "Appointment reminder"
  | "Service reminder"
  | "Review request";
export interface DemoNotification {
  id: string;
  key: string;
  kind: NotificationKind;
  reference: string;
  customerId: string;
  channel: "Email" | "SMS";
  recipient: string;
  subject: string;
  text: string;
  html?: string;
  status: "Queued" | "Sent" | "Failed" | "Cancelled";
  scheduledAt: string;
  createdAt: string;
  sentAt?: string;
  attempts: number;
  error?: string;
  version: number;
}
export function notificationRows(db: Database) {
  return (db.replica.notifications ??= []);
}
export function enqueueNotification(
  db: Database,
  input: Omit<
    DemoNotification,
    "id" | "createdAt" | "attempts" | "status" | "version"
  >,
) {
  const rows = notificationRows(db);
  const previous = rows.find((row) => row.key === input.key);
  if (previous) {
    const changed = Object.entries(input).some(
      ([key, value]) => previous[key as keyof DemoNotification] !== value,
    );
    if (
      previous.status === "Cancelled" ||
      (["Queued", "Failed"].includes(previous.status) && changed)
    )
      Object.assign(previous, input, {
        status: "Queued",
        error: "",
        html: input.html,
        version: previous.version + 1,
      });
    return previous;
  }
  const row: DemoNotification = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    attempts: 0,
    status: "Queued",
    version: 1,
  };
  rows.unshift(row);
  return row;
}
export function deliverNotification(
  db: Database,
  row: DemoNotification,
  options: { fail?: boolean; at?: string } = {},
) {
  if (row.status === "Sent" || row.status === "Cancelled") return row;
  row.attempts += 1;
  row.version += 1;
  const valid =
    row.channel === "Email"
      ? validEmailAddresses(row.recipient)
      : row.recipient.replace(/\D/g, "").length >= 8;
  row.error = !valid
    ? "The recipient is missing or invalid."
    : options.fail
      ? "Simulated delivery failure. Retry the notification."
      : "";
  row.status = row.error ? "Failed" : "Sent";
  if (!row.error) row.sentAt = options.at || new Date().toISOString();
  addActivity(db, {
    scope: "System",
    user: "系統通知",
    action: row.error ? "模擬通知傳送失敗" : "已模擬傳送通知",
    resource: row.kind,
    referenceId: row.reference,
    details: `${row.channel} · ${row.recipient}`,
    status: row.status,
  });
  return row;
}
export function reconcileAppointmentNotifications(
  db: Database,
  appointment: Appointment,
) {
  const p = db.replica.preferences;
  const customer = db.customers.find(
    (row) => row.id === appointment.customerId,
  );
  const cancelled = ["Cancelled", "Completed"].includes(appointment.status);
  const schedule = `${appointment.date}T${appointment.time}:${appointment.service}:${appointment.duration}`;
  const revision = `${schedule}:${appointment.status}`;
  const channels = ["Email", "SMS"] as const;
  const choices = appointmentReminderChoices(appointment);
  const wanted = new Set<string>();
  for (const channel of channels) {
    const recipient =
      channel === "Email"
        ? (appointment.contactEmail ?? customer?.email ?? "")
        : (appointment.contactPhone ?? customer?.phone ?? "");
    if (
      !cancelled &&
      appointment.date >= localDate() &&
      p[
        channel === "Email"
          ? "bookingConfirmationEmail"
          : "bookingConfirmationSMS"
      ] === true
    ) {
      const key = `confirmation:${appointment.id}:${revision}:${channel}`;
      wanted.add(key);
      const row = enqueueNotification(db, {
        key,
        kind: "Booking confirmation",
        reference: appointment.id,
        customerId: appointment.customerId,
        channel,
        recipient,
        subject: `預約確認 · ${appointment.service}`,
        text: `${customer?.name || "您好"}，您的預約${appointment.status === "Unconfirmed" ? "正在等待店家確認" : "已確認"}。\n${appointment.date} ${appointment.time} · ${appointment.service}\n${db.settings.name}`,
        scheduledAt:
          notificationRows(db).find((row) => row.key === key)?.scheduledAt ||
          new Date().toISOString(),
      });
      if (row.status === "Queued") deliverNotification(db, row);
    }
    if (
      !cancelled &&
      appointment.date >= localDate() &&
      choices[channel === "Email" ? "emailReminder" : "smsReminder"] &&
      p[channel === "Email" ? "emailReminders" : "smsReminders"] === true
    ) {
      const key = `appointment:${appointment.id}:${schedule}:${channel}`;
      wanted.add(key);
      enqueueNotification(db, {
        key,
        kind: "Appointment reminder",
        reference: appointment.id,
        customerId: appointment.customerId,
        channel,
        recipient,
        subject: `明日預約提醒 · ${appointment.service}`,
        text: `${customer?.name || "您好"}，提醒您於 ${appointment.date} ${appointment.time} 至 ${db.settings.name} 進行 ${appointment.service}。`,
        scheduledAt: new Date(
          `${shiftDate(appointment.date, -1)}T09:00:00`,
        ).toISOString(),
      });
    }
  }
  for (const row of notificationRows(db))
    if (
      row.reference === appointment.id &&
      ["Queued", "Failed"].includes(row.status) &&
      !wanted.has(row.key)
    ) {
      row.status = "Cancelled";
      row.version += 1;
    }
}
export function reconcileServiceNotifications(
  db: Database,
  reminder: DemoRecord,
) {
  const customer = db.customers.find((row) => row.id === reminder.customerId);
  const wanted = new Set<string>();
  for (const channel of ["Email", "SMS"] as const) {
    if (
      reminder.status === "Completed" ||
      reminder.notify === false ||
      reminder[channel === "Email" ? "email" : "sms"] === false ||
      db.replica.preferences[
        channel === "Email" ? "emailReminders" : "smsReminders"
      ] !== true ||
      !reminder.dueAt
    )
      continue;
    const key = `service:${reminder.id}:${reminder.dueAt}:${channel}`;
    wanted.add(key);
    const leadDays = Number(reminder.notificationDays ?? 7);
    const row = enqueueNotification(db, {
      key,
      kind: "Service reminder",
      reference: reminder.id,
      customerId: String(reminder.customerId),
      channel,
      recipient:
        channel === "Email" ? customer?.email || "" : customer?.phone || "",
      subject: String(db.replica.preferences.reminderSubject || "車輛保養提醒"),
      text: `${customer?.name || "您好"}，${String(db.replica.preferences.reminderMessage || "您的愛車即將到達保養日期，歡迎預約。 ")}\n${String(reminder.name)} · ${String(reminder.dueAt)} · ${Number(reminder.dueMileage || 0)} ${String(reminder.unit || "Km")}`,
      scheduledAt: new Date(
        `${shiftDate(String(reminder.dueAt), -leadDays)}T09:00:00`,
      ).toISOString(),
    });
    if (row.status === "Queued") {
      row.recipient =
        channel === "Email" ? customer?.email || "" : customer?.phone || "";
    }
  }
  for (const row of notificationRows(db))
    if (
      row.reference === reminder.id &&
      ["Queued", "Failed"].includes(row.status) &&
      !wanted.has(row.key)
    ) {
      row.status = "Cancelled";
      row.version += 1;
    }
}
export function reconcileNotifications(db: Database) {
  for (const row of notificationRows(db)) {
    const removed =
      row.kind === "Service reminder"
        ? !db.replica.records.reminders.some(
            (record) => record.id === row.reference,
          )
        : ["Appointment reminder", "Booking confirmation"].includes(row.kind) &&
          !db.appointments.some((record) => record.id === row.reference);
    if (removed && ["Queued", "Failed"].includes(row.status)) {
      row.status = "Cancelled";
      row.version += 1;
    }
  }
  for (const row of db.appointments) reconcileAppointmentNotifications(db, row);
  for (const row of db.replica.records.reminders)
    reconcileServiceNotifications(db, row);
}
export function processNotifications(
  db: Database,
  asOf = new Date().toISOString(),
) {
  reconcileNotifications(db);
  const due = notificationRows(db).filter(
    (row) => row.status === "Queued" && row.scheduledAt <= asOf,
  );
  due.forEach((row) => deliverNotification(db, row, { at: asOf }));
  return { processed: due.length, date: localDate(new Date(asOf)) };
}
export async function captureNotificationTemplates(db: Database) {
  if (typeof window === "undefined") return;
  const pending = notificationRows(db).filter(
    (row) =>
      !row.html &&
      row.channel === "Email" &&
      row.status !== "Cancelled" &&
      row.kind !== "Review request",
  );
  if (!pending.length) return;
  const { renderTemplate } = await import("./template-renderer");
  for (const row of pending) {
    const kind = row.kind === "Service reminder" ? "Reminder" : "Appointment";
    const exists =
      kind === "Reminder"
        ? db.replica.records.reminders.some((item) => item.id === row.reference)
        : db.appointments.some((item) => item.id === row.reference);
    if (!exists) continue;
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
  }
}
export function enqueueReviewInvitation(
  db: Database,
  options: {
    id: string;
    kind: "Invoice" | "Estimate" | "Inspection";
    channel: "Email" | "SMS";
    requestId: string;
    origin: string;
  },
) {
  const document =
    options.kind === "Inspection"
      ? db.replica.records.inspections.find((row) => row.id === options.id)
      : db.invoices.find(
          (row) => row.id === options.id && row.kind === options.kind,
        );
  if (
    !document ||
    db.replica.preferences[`reviewShow${options.kind}`] === false
  )
    return;
  const customer = db.customers.find((row) => row.id === document.customerId);
  const link = `${options.origin}/client-portal/?${options.kind === "Inspection" ? "inspectionId" : "documentId"}=${encodeURIComponent(document.id)}`;
  const row = enqueueNotification(db, {
    key: `review:${options.requestId}`,
    kind: "Review request",
    reference: document.id,
    customerId: String(document.customerId),
    channel: options.channel,
    recipient:
      options.channel === "Email"
        ? customer?.email || ""
        : customer?.phone || "",
    subject: String(
      db.replica.preferences.reviewHeadline || "分享您的維修體驗",
    ),
    text: `${customer?.name || "您好"}，${String(db.replica.preferences.reviewMessage || "感謝您選擇我們，歡迎留下您的意見。 ")}\n${String(document.number)}\n${link}`,
    scheduledAt: new Date().toISOString(),
  });
  if (row.status === "Queued") deliverNotification(db, row);
  return row;
}
