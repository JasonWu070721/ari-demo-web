import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { setupServer } from "msw/node";
import { handlers } from "../mocks/handlers";
import {
  initializeDatabase,
  resetDatabase,
  getDatabase,
} from "../mocks/database";
import { localDate, shiftDate, orderTotal } from "../lib/format";
import {
  appointmentDayInterval,
  appointmentEnd,
  readAppointmentSchedule,
} from "../lib/appointment-time";
import {
  appointmentCalendarState,
  calendarAppointments,
} from "../lib/appointment-list";
import { appointmentReminderChoices } from "../lib/appointment-options";
import { bookingConfiguration } from "../lib/booking";
import {
  changeLineCustomer,
  changeLineTax,
  documentLineTax,
  inheritLineTaxSource,
  serviceDocumentLine,
} from "../lib/document-lines";
import { documentProfit } from "../lib/document-pricing";
import { invoiceBalanceDue } from "../lib/payments";
import { buildReport, reportOptions } from "../lib/reporting";
import { exportSourceData } from "../lib/report-export";
import { buildTemplateContext } from "../lib/template-renderer";
import { dateTimeInput } from "../lib/document-settings";
import { valuesFromDocument } from "../lib/document-recovery";
import { translate, defaultLocale } from "../lib/i18n";
import { receiptContext, findPaymentReceipt } from "../lib/payment-receipts";
import type {
  Appointment,
  Customer,
  Vehicle,
  Invoice,
  WorkOrder,
  LineItem,
  Payment,
} from "../lib/types";
import type { DemoRecord } from "../lib/replica";
import type { DocumentDraft } from "../lib/document-drafts";

const server = setupServer(...handlers);
const keepAlive = setInterval(() => {}, 1000);
let token = "";
before(async () => {
  server.listen({ onUnhandledFrame: "error" });
  await initializeDatabase();
});
after(() => {
  server.close();
  clearInterval(keepAlive);
});
beforeEach(async () => {
  resetDatabase();
  token = (
    await call<{ token: string }>("/session/login", "POST", {
      userId: "users-1",
      pin: "1234",
    })
  ).token;
});
async function call<T = Record<string, unknown>>(
  path: string,
  method = "GET",
  body?: unknown,
  expected = 200,
): Promise<T> {
  const response = await fetch(`http://demo.test/api/v1${path}`, {
    method,
    headers: { "content-type": "application/json", "x-demo-session": token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  assert.equal(
    response.status,
    expected,
    `${method} ${path} ${JSON.stringify(data)}`,
  );
  return data as T;
}
async function document<T = Invoice>(
  kind = "Invoice",
  overrides: Record<string, unknown> = {},
) {
  const db = getDatabase();
  return call<T>(
    `/editor/${kind === "WorkOrder" ? "workOrders" : "invoices"}`,
    "POST",
    {
      kind,
      customerId: db.customers[0].id,
      vehicleId: db.vehicles[0].id,
      title: "跨模組流程驗證",
      dueAt: localDate(),
      taxRate: 0,
      other: 0,
      items: [
        {
          id: "labor",
          name: "底盤檢查",
          type: "Labor",
          quantity: 1,
          price: 1000,
          cost: 100,
        },
      ],
      ...overrides,
    },
    201,
  );
}

async function appointment() {
  const db = getDatabase();
  const vehicle = db.vehicles[0];
  return call<Appointment>(
    "/editor/appointments",
    "POST",
    {
      customerId: vehicle.customerId,
      vehicleId: vehicle.id,
      service: "煞車系統檢查",
      notes: "煞車時有異音，請先檢查來令片。",
      technician: "陳大偉",
      date: shiftDate(localDate(), 2),
      time: "10:00",
      duration: 60,
      status: "Confirmed",
    },
    201,
  );
}

test("phone intake retries reuse one customer, one owned vehicle, one appointment and one SMS", async () => {
  await call("/preferences", "PATCH", {
    emailReminders: true,
    smsReminders: true,
    bookingConfirmationEmail: false,
    bookingConfirmationSMS: false,
  });
  const customerInput = {
    name: "許若棠",
    phone: "0900006123",
    requestId: crypto.randomUUID(),
  };
  const customer = await call<Customer>(
    "/editor/customers",
    "POST",
    customerInput,
    201,
  );
  assert.equal(
    (await call<Customer>("/editor/customers", "POST", customerInput)).id,
    customer.id,
  );
  const vehicleInput = {
    customerId: customer.id,
    plate: "示範-六一二",
    make: "示範汽車",
    model: "旅行車",
    year: 2023,
    requestId: crypto.randomUUID(),
  };
  const vehicle = await call<Vehicle>(
    "/editor/vehicles",
    "POST",
    vehicleInput,
    201,
  );
  assert.equal(
    (await call<Vehicle>("/editor/vehicles", "POST", vehicleInput)).id,
    vehicle.id,
  );
  const other = getDatabase().vehicles.find(
    (row) => row.customerId !== customer.id,
  )!;
  await call(
    "/editor/vehicles",
    "POST",
    { ...vehicleInput, customerId: other.customerId },
    409,
  );
  await call(
    "/editor/vehicles",
    "POST",
    { ...vehicleInput, requestId: crypto.randomUUID() },
    422,
  );
  const thursday = shiftDate(
    localDate(),
    14 + ((11 - new Date().getDay()) % 7),
  );
  const booking = {
    customerId: customer.id,
    vehicleId: vehicle.id,
    service: "煞車異音檢查",
    date: thursday,
    time: "10:00",
    duration: 60,
    emailReminder: false,
    smsReminder: true,
    requestId: crypto.randomUUID(),
  };
  await call(
    "/editor/appointments",
    "POST",
    { ...booking, vehicleId: other.id },
    422,
  );
  const saved = await call<Appointment>(
    "/editor/appointments",
    "POST",
    booking,
    201,
  );
  assert.equal(
    (await call<Appointment>("/editor/appointments", "POST", booking)).id,
    saved.id,
  );
  const db = getDatabase();
  assert.equal(
    db.customers.filter(
      (row) => row.operationRequestId === customerInput.requestId,
    ).length,
    1,
  );
  assert.equal(
    db.vehicles.filter((row) => row.customerId === customer.id).length,
    1,
  );
  assert.equal(
    db.appointments.filter((row) => row.customerId === customer.id).length,
    1,
  );
  const notifications = db.replica.notifications!.filter(
    (row) => row.reference === saved.id,
  );
  assert.deepEqual(
    notifications.map((row) => [
      row.kind,
      row.channel,
      row.recipient,
      row.status,
      row.scheduledAt,
    ]),
    [
      [
        "Appointment reminder",
        "SMS",
        customer.phone,
        "Queued",
        new Date(shiftDate(thursday, -1) + "T09:00:00").toISOString(),
      ],
    ],
  );
  const job = await call<WorkOrder>(
    `/appointments/${saved.id}/work-order`,
    "POST",
    {},
    201,
  );
  const replay = await call<Appointment>("/editor/appointments", "POST", booking);
  assert.deepEqual([replay.id, replay.workOrderId], [saved.id, job.id]);
  await call(
    `/editor/appointments/${saved.id}`,
    "PATCH",
    { expectedWorkOrderId: "", notes: "舊表單的留言" },
    409,
  );
});

test("a reassigned appointment uses its new owner's contact and a stale form cannot switch it back", async () => {
  await call("/preferences", "PATCH", { smsReminders: true });
  const saved = await appointment();
  const db = getDatabase();
  const stored = db.appointments.find((row) => row.id === saved.id)!;
  stored.contactPhone = "0900006555";
  const vehicle = db.vehicles.find(
    (row) => row.customerId !== saved.customerId,
  )!;
  const customer = db.customers.find((row) => row.id === vehicle.customerId)!;
  const previous = {
    expectedCustomerId: saved.customerId,
    expectedVehicleId: saved.vehicleId,
  };
  const path = "/editor/appointments/" + saved.id;
  const retained = await call<Appointment>(path, "PATCH", {
    ...previous,
    notes: "車主到店前請聯絡。",
  });
  assert.equal(retained.contactPhone, "0900006555");
  const revised = await call<Appointment>(path, "PATCH", {
    ...previous,
    customerId: customer.id,
    vehicleId: vehicle.id,
    smsReminder: true,
  });
  assert.equal(revised.contactPhone, undefined);
  await call(
    path,
    "PATCH",
    { ...previous, customerId: saved.customerId, vehicleId: saved.vehicleId },
    409,
  );
  const sms = db.replica.notifications!.filter(
    (row) =>
      row.reference === saved.id &&
      row.kind === "Appointment reminder" &&
      row.channel === "SMS" &&
      row.status === "Queued",
  );
  assert.deepEqual(
    sms.map((row) => [row.customerId, row.recipient]),
    [[customer.id, customer.phone]],
  );
});

test("an SMS-only Tuesday appointment moves its reminder to Wednesday and withdraws it on cancellation", async () => {
  await call("/preferences", "PATCH", {
    emailReminders: true,
    smsReminders: true,
  });
  const vehicle = getDatabase().vehicles[0];
  const tuesday = shiftDate(localDate(), 14 + ((9 - new Date().getDay()) % 7));
  const thursday = shiftDate(tuesday, 2);
  const row = await call<Appointment>(
    "/editor/appointments",
    "POST",
    {
      customerId: vehicle.customerId,
      vehicleId: vehicle.id,
      service: "冬季冷車啟動檢查",
      date: tuesday,
      time: "10:00",
      duration: 60,
      status: "Unconfirmed",
      confirmed: true,
      emailReminder: false,
      smsReminder: true,
    },
    201,
  );
  assert.equal(row.confirmed, false);
  assert.equal(
    appointmentCalendarState({ ...row, confirmed: true }),
    "offlineUnconfirmed",
  );
  const reminders = () =>
    getDatabase().replica.notifications!.filter(
      (item) =>
        item.reference === row.id && item.kind === "Appointment reminder",
    );
  const queued = () => reminders().filter((item) => item.status === "Queued");
  const due = (date: string) =>
    new Date(shiftDate(date, -1) + "T09:00:00").toISOString();
  assert.deepEqual(
    queued().map((item) => [item.channel, item.scheduledAt]),
    [["SMS", due(tuesday)]],
  );
  const firstId = queued()[0].id;
  const statusPath = "/appointments/" + row.id;
  const editPath = "/editor/appointments/" + row.id;
  const confirmed = await call<Appointment>(statusPath, "PATCH", {
    status: "Confirmed",
  });
  assert.equal(confirmed.confirmed, true);
  assert.equal(appointmentCalendarState(confirmed), "offlineConfirmed");
  assert.equal(queued()[0].id, firstId);
  await call(editPath, "PATCH", {
    date: thursday,
    expectedStatus: "Confirmed",
  });
  await call(editPath, "PATCH", { date: thursday });
  assert.deepEqual(
    queued().map((item) => [item.channel, item.scheduledAt]),
    [["SMS", due(thursday)]],
  );
  assert.equal(
    reminders().find((item) => item.id === firstId)?.status,
    "Cancelled",
  );
  assert.equal(reminders().length, 2);
  const cancelled = await call<Appointment>(statusPath, "PATCH", {
    status: "Cancelled",
  });
  assert.equal(cancelled.confirmed, false);
  assert.equal(appointmentCalendarState(cancelled), "offlineCancelled");
  await call(
    editPath,
    "PATCH",
    { status: "Confirmed", expectedStatus: "Confirmed" },
    409,
  );
  await call("/notifications/process", "POST", { asOf: due(thursday) });
  assert.deepEqual(
    reminders().map((item) => [item.channel, item.status, item.attempts]),
    [
      ["SMS", "Cancelled", 0],
      ["SMS", "Cancelled", 0],
    ],
  );
  await call("/notifications/" + firstId + "/deliver", "POST", {}, 409);
});

test("shop settings gate independent channel choices and legacy opt-outs survive partial edits", async () => {
  const db = getDatabase();
  const legacy = await appointment();
  const record = db.appointments.find((item) => item.id === legacy.id)!;
  delete record.emailReminder;
  delete record.smsReminder;
  record.reminder = false;
  const path = "/editor/appointments/" + record.id;
  assert.deepEqual(appointmentReminderChoices(record), {
    emailReminder: false,
    smsReminder: false,
  });
  await call("/preferences", "PATCH", {
    emailReminders: true,
    smsReminders: false,
  });
  const reminders = () =>
    getDatabase().replica.notifications!.filter(
      (item) =>
        item.reference === record.id && item.kind === "Appointment reminder",
    );
  const queued = () =>
    reminders()
      .filter((item) => item.status === "Queued")
      .map((item) => item.channel);
  const sms = await call<Appointment>(path, "PATCH", { smsReminder: true });
  assert.deepEqual(appointmentReminderChoices(sms), {
    emailReminder: false,
    smsReminder: true,
  });
  assert.deepEqual(queued(), []);
  await call("/preferences", "PATCH", { smsReminders: true });
  assert.deepEqual(queued(), ["SMS"]);
  await call(path, "PATCH", { emailReminder: true });
  assert.deepEqual(queued().sort(), ["Email", "SMS"]);
  await call(
    path,
    "PATCH",
    { smsReminder: false, expectedEmailReminder: false },
    409,
  );
  await call(path, "PATCH", { smsReminder: "false" }, 422);
  await call(path, "PATCH", { smsReminder: false });
  assert.deepEqual(queued(), ["Email"]);
  const email = reminders().find((item) => item.channel === "Email")!;
  await call("/notifications/" + email.id + "/deliver", "POST", {
    expectedVersion: email.version,
  });
  await call(path, "PATCH", { reminder: false });
  assert.deepEqual(queued(), []);
  assert.equal(
    reminders().find((item) => item.id === email.id)?.status,
    "Sent",
  );
  const checkedIn = await call<Appointment>(path, "PATCH", {
    status: "Checked in",
    confirmed: false,
  });
  assert.equal(checkedIn.confirmed, true);
  assert.equal(
    (await call<Appointment>(path, "PATCH", { confirmed: false })).status,
    "Checked in",
  );
});

test("an overnight shop appointment releases its exact last slot after rescheduling", async () => {
  const db = getDatabase();
  const vehicle = db.vehicles[0];
  const config = bookingConfiguration(db);
  await call("/booking/settings", "PATCH", {
    expectedVersion: config.version,
    configuration: { ...config, capacity: 1, slotMinutes: 30 },
  });
  const monday = shiftDate(localDate(), 28 + ((8 - new Date().getDay()) % 7));
  const tuesday = shiftDate(monday, 1);
  const row = await call<Appointment>(
    "/editor/appointments",
    "POST",
    {
      customerId: vehicle.customerId,
      vehicleId: vehicle.id,
      service: "變速箱跨日檢修",
      date: monday,
      time: "15:30",
      endDate: tuesday,
      endTime: "10:00",
      duration: 15,
      status: "Confirmed",
      reminder: true,
    },
    201,
  );
  assert.equal(row.duration, 1110);
  const calendar = () =>
    calendarAppointments(
      getDatabase().appointments.filter((a) => a.id === row.id),
      monday,
      tuesday,
      config,
    );
  const lastDay = () => calendar().find((a) => a.date === tuesday)!;
  assert.equal(
    lastDay().duration,
    600 -
      Number(lastDay().time.slice(0, 2)) * 60 -
      Number(lastDay().time.slice(3)),
  );
  const availability = async (date: string) =>
    (
      await call<{ slots: { time: string }[] }>(
        `/booking/availability?date=${date}&serviceId=services-1`,
      )
    ).slots.map((slot) => slot.time);
  assert.ok(!(await availability(tuesday)).includes("09:30"));
  assert.ok((await availability(tuesday)).includes("10:00"));
  assert.ok(!(await availability(monday)).includes("15:00"));
  const editPath = "/editor/appointments/" + row.id;
  const expected = {
    expectedStart: monday + "T15:30",
    expectedEnd: tuesday + "T10:00",
  };
  const revised = await call<Appointment>(editPath, "PATCH", {
    ...expected,
    endDate: tuesday,
    endTime: "11:00",
  });
  assert.equal(revised.duration, 1170);
  await call(editPath, "PATCH", { ...expected, endTime: "10:30" }, 409);
  await call(editPath, "PATCH", { endDate: monday, endTime: "15:29" }, 422);
  assert.equal(
    lastDay().duration,
    660 -
      Number(lastDay().time.slice(0, 2)) * 60 -
      Number(lastDay().time.slice(3)),
  );
  assert.ok(!(await availability(tuesday)).includes("10:00"));
  assert.ok((await availability(tuesday)).includes("11:00"));
  const request = {
    requestId: crypto.randomUUID(),
    name: "黃雅婷",
    phone: "0912000817",
    make: "示範汽車",
    model: "旅行車",
    plate: "測試八一七",
    date: tuesday,
    time: "10:00",
    serviceIds: ["services-1"],
  };
  await call("/booking", "POST", request, 409);
  assert.ok(!getDatabase().customers.some((customer) => customer.phone === request.phone));
  const nextBooking = { ...request, time: "11:00" };
  const accepted = await call<Appointment>("/booking", "POST", nextBooking, 201);
  assert.equal(accepted.endTime, "12:00");
  assert.equal((await call<Appointment>("/booking", "POST", nextBooking)).id, accepted.id);
  assert.equal(
    getDatabase().appointments.filter((a) => a.id === row.id).length,
    1,
  );
  await call("/appointments/" + row.id, "PATCH", { status: "Cancelled" });
  assert.ok((await availability(tuesday)).includes("10:00"));
});

test("legacy duration, midnight and calendar display preserve appointment boundaries", async () => {
  const db = getDatabase();
  const config = bookingConfiguration(db);
  const old = {
    ...db.appointments[0],
    date: "2026-12-07",
    time: "15:30",
    endDate: "2026-12-08",
    endTime: undefined,
    duration: 60,
  };
  assert.equal(appointmentEnd(old), "2026-12-08T16:30");
  assert.deepEqual(appointmentDayInterval(old, "2026-12-08"), {
    start: 0,
    end: 990,
  });
  const canonical = readAppointmentSchedule({}, old);
  assert.equal(canonical.duration, 1500);
  assert.equal(appointmentEnd(canonical), appointmentEnd(old));
  const midnight = {
    ...old,
    ...readAppointmentSchedule({ date: old.date, time: "23:30", duration: 30 }),
  };
  assert.equal(appointmentEnd(midnight), "2026-12-08T00:00");
  assert.equal(appointmentDayInterval(midnight, "2026-12-08"), undefined);
  const days = calendarAppointments([midnight], old.date, old.endDate, config);
  assert.deepEqual(
    days.map((a) => [a.date, a.time, a.duration]),
    [[old.date, "23:30", 30]],
  );
  assert.equal(
    calendarAppointments([old], old.date, old.endDate, {
      ...config,
      multiDayDisplay: false,
    }).length,
    1,
  );
  assert.throws(() =>
    readAppointmentSchedule({
      date: "2026-02-30",
      time: "12:00",
      duration: 30,
    }),
  );
  assert.throws(() =>
    readAppointmentSchedule({
      date: old.date,
      time: "12:00",
      endTime: "12:00",
    }),
  );
  const vehicle = db.vehicles[0];
  const direct = await call<Appointment>(
    "/appointments",
    "POST",
    {
      customerId: vehicle.customerId,
      vehicleId: vehicle.id,
      service: "夜間檢修",
      date: old.date,
      time: "23:30",
      endDate: old.endDate,
      endTime: "01:00",
    },
    201,
  );
  assert.equal(direct.duration, 90);
  assert.equal(direct.endTime, "01:00");
});

test("appointment and job card share the same invoice and preserve the job's terms", async () => {
  const booking = await appointment();
  const job = await call<WorkOrder>(
    `/appointments/${booking.id}/work-order`,
    "POST",
    {},
    201,
  );
  assert.equal(job.scheduledDate, booking.date);
  assert.equal(job.technician, booking.technician);
  const edited = await call<WorkOrder>(
    `/editor/workOrders/${job.id}`,
    "PATCH",
    {
      expectedVersion: job.version,
      notes: "已確認來令片磨耗。",
      items: [
        {
          id: "labor",
          name: "前煞車來令片更換",
          type: "Labor",
          quantity: 2,
          price: 1500,
        },
      ],
      taxRate: 0,
    },
  );
  const invoice = await call<Invoice>(
    `/appointments/${booking.id}/document`,
    "POST",
    { kind: "Invoice" },
    201,
  );
  const [fromJob, fromAppointment] = await Promise.all([
    call<Invoice>(`/work-orders/${job.id}/invoice`, "POST", {}),
    call<Invoice>(`/appointments/${booking.id}/document`, "POST", {
      kind: "Invoice",
    }),
  ]);
  assert.equal(invoice.id, fromJob.id);
  assert.equal(invoice.id, fromAppointment.id);
  assert.equal(invoice.appointmentId, booking.id);
  assert.equal(invoice.workOrderId, job.id);
  assert.equal(invoice.items[0].name, edited.items[0].name);
  assert.equal(invoice.notes, edited.notes);
  assert.equal(invoice.total, 3000);
  assert.equal(invoice.templateSnapshot?.type, "Invoice");
});

test("job creation links pre-existing appointment documents without changing their amounts", async () => {
  const booking = await appointment();
  const estimate = await call<Invoice>(
    `/appointments/${booking.id}/document`,
    "POST",
    { kind: "Estimate" },
    201,
  );
  const invoice = await call<Invoice>(
    `/appointments/${booking.id}/document`,
    "POST",
    { kind: "Invoice" },
    201,
  );
  const job = await call<WorkOrder>(
    `/appointments/${booking.id}/work-order`,
    "POST",
    {},
    201,
  );
  const estimatesBefore = getDatabase().invoices.length;
  const fromJob = await call<Invoice>(
    `/work-orders/${job.id}/actions`,
    "POST",
    {
      action: "estimate",
      requestId: "開啟原預約報價單",
      expectedVersion: job.version,
    },
  );
  assert.equal(fromJob.id, estimate.id);
  assert.equal(fromJob.total, estimate.total);
  assert.equal(fromJob.workOrderId, job.id);
  assert.equal(
    (await call<Invoice>(`/work-orders/${job.id}/invoice`, "POST", {})).id,
    invoice.id,
  );
  await call(`/invoices/${estimate.id}/convert`, "POST", {}, 422);
  assert.equal(getDatabase().invoices.length, estimatesBefore);
  assert.equal(
    getDatabase().invoices.find((row) => row.id === estimate.id)?.kind,
    "Estimate",
  );
});

test("legacy appointment invoices are reused and cancellation blocks new documents", async () => {
  const booking = await appointment();
  const estimate = await call<Invoice>(
    `/appointments/${booking.id}/document`,
    "POST",
    { kind: "Estimate" },
    201,
  );
  const job = await call<WorkOrder>(
    `/appointments/${booking.id}/work-order`,
    "POST",
    {},
    201,
  );
  const saved = getDatabase().invoices.find((row) => row.id === estimate.id)!;
  delete saved.workOrderId; // Exports from before appointment and job links were joined.
  const converted = await call<Invoice>(
    `/invoices/${estimate.id}/convert`,
    "POST",
  );
  assert.equal(converted.appointmentId, booking.id);
  assert.equal(converted.templateSnapshot?.type, "Invoice");
  assert.equal(
    (await call<Invoice>(`/work-orders/${job.id}/invoice`, "POST", {})).id,
    estimate.id,
  );
  await call(`/appointments/${booking.id}`, "PATCH", { status: "Cancelled" });
  assert.equal(
    (
      await call<Invoice>(`/appointments/${booking.id}/document`, "POST", {
        kind: "Invoice",
      })
    ).id,
    estimate.id,
  );
  await call(
    `/appointments/${booking.id}/document`,
    "POST",
    { kind: "Estimate" },
    422,
  );
});

test("new job converts to independently numbered, typed documents and replays safely", async () => {
  const jobTemplate = getDatabase().replica.records.templates.find(
    (row) => row.type === "Job Card" && row.channel === "Document",
  )!;
  const job = await document<WorkOrder>("WorkOrder", {
    templateId: jobTemplate.id,
    createdAt: "2020-01-01T01:02:03.456Z",
    completedAt: "2020-01-02T01:00:00Z",
    signature: "林建宏已確認",
  });
  const invoice = await call<Invoice>(
    `/work-orders/${job.id}/invoice`,
    "POST",
    {},
    201,
  );
  assert.notEqual(invoice.number, job.number);
  assert.equal(invoice.workOrderId, job.id);
  assert.equal(invoice.templateSnapshot?.type, "Invoice");
  assert.equal(invoice.paid, 0);
  assert.equal(invoice.signature, job.signature);
  assert.equal(invoice.paidAt, "");
  assert.equal(invoice.invoiceDate, localDate());
  assert.notEqual(invoice.createdAt, job.createdAt);
  const replay = await call<Invoice>(
    `/work-orders/${job.id}/invoice`,
    "POST",
    {},
  );
  assert.equal(replay.id, invoice.id);
  const action = {
    action: "estimate",
    expectedVersion:
      getDatabase().workOrders.find((row) => row.id === job.id)!.version || 1,
    requestId: "估價轉單重試",
  };
  const estimate = await call<Invoice>(
    `/work-orders/${job.id}/actions`,
    "POST",
    action,
    201,
  );
  const estimateReplay = await call<Invoice>(
    `/work-orders/${job.id}/actions`,
    "POST",
    action,
  );
  assert.equal(estimate.kind, "Estimate");
  assert.equal(estimate.signature, "");
  assert.equal(estimate.templateSnapshot?.type, "Estimate");
  assert.equal(estimateReplay.id, estimate.id);
  assert.equal(
    getDatabase().invoices.filter((row) => row.workOrderId === job.id).length,
    2,
  );
});

test("customer tax defaults restore after exemption while manual and legacy exemptions persist", async () => {
  const db = getDatabase();
  const [exempt, regular] = db.customers;
  exempt.taxExempt = true;
  regular.taxExempt = false;
  db.replica.preferences.taxRate = 5;
  for (const individual of [false, true]) {
    db.replica.preferences.useIndividualTaxRates = individual;
    const line: LineItem = {
      id: "part",
      name: "機油濾芯",
      type: "Part",
      quantity: 1,
      price: 1000,
      ...documentLineTax(db, "Part", exempt.id),
    };
    const changed = changeLineCustomer(db, line, regular.id, 5);
    assert.equal(changed.taxable, true);
    assert.equal(changed.taxRate, 5);
    const manual = changeLineTax(changed, { taxable: false }, 5);
    assert.equal(changeLineCustomer(db, manual, exempt.id, 0).taxable, false);
    assert.equal(changeLineCustomer(db, manual, regular.id, 5).taxable, false);
    const legacy = {
      ...line,
      taxableSource: undefined,
      taxable: false,
      taxRate: 0,
    };
    assert.equal(changeLineCustomer(db, legacy, regular.id, 5).taxable, false);
    const invoice = await document("Invoice", {
      customerId: regular.id,
      vehicleId: db.vehicles.find((row) => row.customerId === regular.id)!.id,
      taxRate: 5,
      items: [changed],
    });
    assert.equal(invoice.total, 1050);
    assert.equal(invoice.items[0].taxableSource, "Default");
    regular.taxExempt = true;
    const preserved = await call<Invoice>(
      `/editor/invoices/${invoice.id}`,
      "PATCH",
      {
        notes: "客戶預設變更後僅修改備註",
        expectedVersion: invoice.version || 1,
      },
    );
    assert.equal(preserved.total, 1050);
    regular.taxExempt = false;
    const inheritedLegacy = inheritLineTaxSource(db, legacy, exempt.id);
    assert.equal(
      changeLineCustomer(db, inheritedLegacy, regular.id, 5).taxRate,
      5,
    );
    const custom = changeLineTax(
      changed,
      { taxable: true, taxRateSource: "Custom", customTaxRate: 7.5 },
      5,
    );
    const exemptCustom = changeLineCustomer(db, custom, exempt.id, 0);
    assert.equal(exemptCustom.taxRate, 0);
    assert.equal(
      changeLineCustomer(db, exemptCustom, regular.id, 5).taxRate,
      7.5,
    );
  }
});

test("receivables and line profit exclude inactive states and declined items", async () => {
  const invoice = await document("Invoice", {
    items: [
      {
        id: "accepted",
        name: "工資",
        type: "Labor",
        quantity: 1,
        price: 1000,
        cost: 100,
      },
      {
        id: "declined",
        name: "車主婉拒零件",
        type: "Part",
        quantity: 1,
        price: 500,
        cost: 100,
        declined: true,
      },
    ],
  });
  assert.equal(invoiceBalanceDue(invoice), 1000);
  assert.equal(documentProfit(invoice), 900);
  for (const status of ["Voided", "Written Off", "Refunded"] as const) {
    assert.equal(invoiceBalanceDue({ ...invoice, status }), 0);
  }
});

test("same-name labor retains individual assignments and remaining activities after completion and duplication", async () => {
  const items = ["left", "right"].map((id, i) => ({
    id,
    name: "輪胎安裝工資",
    description: i ? "右前輪" : "左前輪",
    type: "Labor",
    quantity: 1,
    price: 500,
  }));
  const job = await document<WorkOrder>("WorkOrder", { items });
  const tasks = items.map((item, i) => ({
    id: item.id,
    name: item.name,
    employeeId: `employees-${i + 1}`,
    done: false,
  }));
  const assigned = await call<WorkOrder>(
    `/workflow/orders/${job.id}/tasks`,
    "PATCH",
    { expectedVersion: job.taskVersion || 0, tasks },
  );
  const overview = await call<{
    activities: {
      workOrderId: string;
      laborItemId: string;
      employeeId: string;
    }[];
  }>("/time-tracking/overview");
  assert.deepEqual(
    overview.activities
      .filter((row) => row.workOrderId === job.id)
      .map((row) => row.employeeId),
    ["employees-1", "employees-2"],
  );
  await call(`/workflow/orders/${job.id}/tasks`, "PATCH", {
    expectedVersion: assigned.taskVersion,
    tasks: tasks.map((task, i) => ({ ...task, done: i === 0 })),
  });
  const done = await call<typeof overview>("/time-tracking/overview");
  assert.deepEqual(
    done.activities
      .filter((row) => row.workOrderId === job.id)
      .map((row) => row.laborItemId),
    ["right"],
  );
  const report = buildReport(
    getDatabase(),
    reportOptions(
      new URLSearchParams({
        key: "employees",
        tab: "Work assigned",
        interval: "ALL",
      }),
    ),
  );
  assert.deepEqual(
    report.rows
      .filter((row) => row.workOrderId === job.id)
      .map((row) => row.employeeId),
    ["employees-1", "employees-2"],
  );
  const copy = await call<WorkOrder>(
    `/work-orders/${job.id}/actions`,
    "POST",
    {
      action: "duplicate",
      requestId: "複製分派工單",
      expectedVersion:
        getDatabase().workOrders.find((row) => row.id === job.id)!.version || 1,
    },
    201,
  );
  assert.deepEqual(
    copy.tasks?.map((row) => row.id),
    copy.items.map((row) => row.id),
  );
  assert.deepEqual(
    copy.tasks?.map((row) => row.employeeId),
    ["employees-1", "employees-2"],
  );
  assert.ok(copy.tasks?.every((row) => !row.done));
  const activityId = `job:${copy.id}:${copy.items[1].id}`;
  await call(
    `/time-tracking/activities/${encodeURIComponent(activityId)}`,
    "PATCH",
    { employeeId: "", expectedVersion: copy.taskVersion || 0 },
  );
  const afterUnassign = getDatabase().workOrders.find(
    (row) => row.id === copy.id,
  )!;
  assert.deepEqual(
    afterUnassign.tasks?.map((row) => row.employeeId),
    ["employees-1", ""],
  );
  afterUnassign.tasks = tasks.map((task) => ({
    ...task,
    id: crypto.randomUUID(),
  }));
  afterUnassign.technician = "陳大偉、李明哲";
  const legacy = await call<typeof overview>("/time-tracking/overview");
  assert.deepEqual(
    legacy.activities
      .filter((row) => row.workOrderId === copy.id)
      .map((row) => row.employeeId),
    ["", ""],
  );
  await call(
    `/time-tracking/activities/${encodeURIComponent(activityId)}`,
    "PATCH",
    {
      employeeId: "employees-2",
      expectedVersion: afterUnassign.taskVersion || 0,
    },
  );
  const repaired = await call<typeof overview>("/time-tracking/overview");
  assert.deepEqual(
    repaired.activities
      .filter((row) => row.workOrderId === copy.id)
      .map((row) => row.employeeId),
    ["", "employees-2"],
  );
});

test("fixed labor hours stay separate from billing quantity in activities, reports, and templates", async () => {
  const line = serviceDocumentLine(
    getDatabase(),
    {
      id: "fixed",
      name: "變速箱拆裝",
      createdAt: localDate(),
      duration: 2,
      pricingMode: "Fixed",
      rate: 1200,
      price: 3000,
    },
    getDatabase().customers[0].id,
  );
  const job = await document<WorkOrder>("WorkOrder", { items: [line] });
  const overview = await call<{
    activities: { workOrderId: string; budgetHours: number }[];
  }>("/time-tracking/overview");
  assert.equal(
    overview.activities.find((row) => row.workOrderId === job.id)?.budgetHours,
    2,
  );
  const context = buildTemplateContext(getDatabase(), {
    kind: "WorkOrder",
    id: job.id,
  });
  assert.equal(context.rows.laborClass[0]["labor.Hours"], 2);
  assert.equal(context.rows.laborClass[0]["labor.Rate"], 1200);
  assert.equal(context.rows.laborClass[0]["labor.Quantity"], 1);
  assert.equal(context.rows.laborClass[0]["labor.Total"], 3000);
});

test("reminder edits refresh queued schedule, text and rendered email without replaying sent messages", async () => {
  await call("/preferences", "PATCH", {
    emailReminders: true,
    smsReminders: false,
  });
  const reminder = await call<DemoRecord>(
    "/reminders",
    "POST",
    {
      name: "保養提醒甲",
      vehicleId: getDatabase().vehicles[0].id,
      serviceDate: localDate(),
      dueAt: shiftDate(localDate(), 60),
      notificationDays: 7,
      email: true,
      sms: false,
      requestId: "提醒驗證",
    },
    201,
  );
  const queued = () =>
    getDatabase().replica.notifications!.find(
      (row) => row.reference === reminder.id && row.channel === "Email",
    )!;
  const before = structuredClone(queued());
  queued().html = "舊通知快照";
  let changed = await call<DemoRecord>(`/reminders/${reminder.id}`, "PATCH", {
    name: "保養提醒乙",
    notificationDays: 14,
    expectedVersion: reminder.version,
  });
  assert.notEqual(queued().scheduledAt, before.scheduledAt);
  assert.ok(queued().text.includes("保養提醒乙"));
  assert.equal(queued().html, undefined);
  const { reconcileServiceNotifications } =
    await import("../lib/notifications");
  const stableVersion = queued().version;
  reconcileServiceNotifications(getDatabase(), changed);
  assert.equal(queued().version, stableVersion);
  queued().status = "Failed";
  changed = await call<DemoRecord>(`/reminders/${reminder.id}`, "PATCH", {
    name: "保養提醒丙",
    expectedVersion: changed.version,
  });
  assert.equal(queued().status, "Queued");
  queued().status = "Sent";
  const sent = structuredClone(queued());
  await call(`/reminders/${reminder.id}`, "PATCH", {
    name: "已送出後修訂",
    notificationDays: 3,
    expectedVersion: changed.version,
  });
  assert.equal(queued().text, sent.text);
  assert.equal(queued().scheduledAt, sent.scheduledAt);
  assert.equal(
    getDatabase().replica.notifications!.filter(
      (row) => row.reference === reminder.id && row.channel === "Email",
    ).length,
    1,
  );
});

test("job conversion retains its previously consumed coupon snapshot", async () => {
  const coupon: DemoRecord = {
    id: "single-use",
    createdAt: localDate(),
    name: "首次保養優惠",
    code: "ONCE",
    type: "Percentage",
    value: 10,
    active: true,
    maxUsage: 1,
    used: 0,
  };
  getDatabase().replica.records.coupons.push(coupon);
  const job = await document<WorkOrder>("WorkOrder", {
    couponCode: coupon.code,
  });
  assert.equal(coupon.used, 1);
  coupon.active = false;
  const invoice = await call<Invoice>(
    `/work-orders/${job.id}/invoice`,
    "POST",
    {},
    201,
  );
  const estimate = await call<Invoice>(
    `/work-orders/${job.id}/actions`,
    "POST",
    {
      action: "estimate",
      requestId: "優惠快照轉單",
      expectedVersion:
        getDatabase().workOrders.find((row) => row.id === job.id)!.version || 1,
    },
    201,
  );
  assert.equal(invoice.total, orderTotal(job.items, job));
  assert.equal(estimate.discount, 100);
  assert.equal(coupon.used, 1);
});

test("unchanged failed booking confirmations retain their attempt count", async () => {
  const { reconcileAppointmentNotifications } =
    await import("../lib/notifications");
  const db = getDatabase();
  db.replica.preferences.bookingConfirmationEmail = true;
  db.replica.preferences.bookingConfirmationSMS = false;
  const appointment = {
    ...db.appointments[0],
    id: "failed-confirmation",
    date: shiftDate(localDate(), 20),
    status: "Unconfirmed" as const,
    contactEmail: "invalid-recipient",
  };
  db.appointments.push(appointment);
  reconcileAppointmentNotifications(db, appointment);
  const initial = structuredClone(
    db.replica.notifications!.find(
      (row) =>
        row.reference === appointment.id && row.kind === "Booking confirmation",
    )!,
  );
  assert.equal(initial.status, "Failed");
  await new Promise((resolve) => setTimeout(resolve, 10));
  reconcileAppointmentNotifications(db, appointment);
  const after = db.replica.notifications!.find((row) => row.id === initial.id)!;
  assert.equal(after.attempts, initial.attempts);
  assert.equal(after.version, initial.version);
});

test("separate POS charges retain each transaction and fee on a combined receipt", async () => {
  await call("/preferences", "PATCH", {
    "integration.Square": true,
    posFeeType: "Fixed",
    posFeeValue: 30,
    posFeePaidByClient: true,
  });
  const terminal = await call<DemoRecord>(
    "/pos/pair",
    "POST",
    {
      name: "批次收款終端",
      provider: "Square",
      merchantId: "示範商店",
      terminalId: "批次櫃台",
      pairingCode: "123456",
    },
    201,
  );
  const invoices = [await document(), await document()];
  const payments = await call<Payment[]>(
    "/payments/batch",
    "POST",
    {
      allocations: invoices.map((invoice) => ({
        invoiceId: invoice.id,
        amount: 500,
      })),
      method: "Card",
      received: false,
      createdAt: localDate(),
      requestId: "分次刷卡批次",
      notes: "分別刷卡驗證",
    },
    201,
  );
  const charged: Payment[] = [];
  for (const payment of payments) {
    const result = await call<{ payment: Payment }>(
      `/payments/${payment.id}/actions`,
      "POST",
      {
        action: "process-pos",
        terminalId: terminal.id,
        expectedVersion: payment.version || 1,
        requestId: `刷卡-${payment.id}`,
        outcome: "Success",
      },
    );
    charged.push(result.payment);
  }
  const context = receiptContext(getDatabase(), payments[0].id);
  for (const payment of charged)
    assert.ok(
      String(context.values["receipt.TransactionId"]).includes(
        payment.transactionId!,
      ),
    );
  assert.equal(context.values["receipt.Fee"], 60);
  assert.equal(context.values["receipt.ChargedAmount"], 1060);
});

test("purchase document references block deleting the linked invoice", async () => {
  const invoice = await document();
  const draft = await call<DocumentDraft>("/document-drafts", "POST", {
    id: crypto.randomUUID(),
    kind: "Invoice",
    documentId: invoice.id,
    sourceVersion: invoice.version || 1,
    values: valuesFromDocument(invoice),
    returnPath: "/invoices/",
  });
  const offers = await call<DemoRecord[]>("/procurement/search?source=Ebay");
  const [po] = await call<DemoRecord[]>(
    "/procurement/orders",
    "POST",
    {
      draftId: draft.id,
      requestId: "採購關聯驗證",
      items: [{ id: offers[0].id, quantity: 1, quotedCost: offers[0].cost }],
    },
    201,
  );
  assert.equal(po.documentId, invoice.id);
  await call(
    "/delete-records",
    "POST",
    { resource: "invoices", ids: [invoice.id] },
    422,
  );
  assert.ok(getDatabase().invoices.some((row) => row.id === invoice.id));
});

test("financing validates current invoice state before creation and sending, and keeps funded payment history", async () => {
  let merchant = getDatabase().replica.merchant!;
  for (const action of ["start", "continue", "review"])
    merchant = await call<typeof merchant>(
      `/financing/merchant/${action}`,
      "POST",
      { expectedVersion: merchant.version, outcome: "Approved" },
    );
  const invoice = await document("Invoice", {
    items: [
      {
        id: "labor",
        name: "引擎維修",
        type: "Labor",
        quantity: 1,
        price: 10000,
      },
    ],
  });
  const create = {
    kind: "Transaction",
    customerId: invoice.customerId,
    invoiceId: invoice.id,
    amount: 5000,
    phone: "0912345678",
    termMonths: 12,
    requestId: "分期驗證",
  };
  let loan = await call<DemoRecord>(
    "/financing/applications",
    "POST",
    create,
    201,
  );
  loan = await call<DemoRecord>(
    `/financing/applications/${loan.id}/actions`,
    "POST",
    { action: "send", expectedVersion: loan.version, requestId: "送出分期" },
  );
  loan = await call<DemoRecord>(
    `/financing/applications/${loan.id}/actions`,
    "POST",
    { action: "approve", expectedVersion: loan.version, requestId: "核准分期" },
  );
  await call(
    "/delete-records",
    "POST",
    { resource: "payments", ids: [loan.paymentId] },
    422,
  );
  assert.ok(getDatabase().payments.some((row) => row.id === loan.paymentId));
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)?.paid,
    5000,
  );
  const next = await document("Invoice", {
    items: [
      {
        id: "labor",
        name: "待確認維修",
        type: "Labor",
        quantity: 1,
        price: 10000,
      },
    ],
  });
  const pending = await call<DemoRecord>(
    "/financing/applications",
    "POST",
    { ...create, invoiceId: next.id, requestId: "待送出草稿" },
    201,
  );
  await call(`/invoices/${next.id}/status`, "POST", {
    status: "Voided",
    expectedVersion: next.version || 1,
    requestId: "作廢帳單",
  });
  await call(
    `/financing/applications/${pending.id}/actions`,
    "POST",
    {
      action: "send",
      expectedVersion: pending.version,
      requestId: "作廢後送出",
    },
    409,
  );
  await call(
    "/financing/applications",
    "POST",
    { ...create, invoiceId: next.id, requestId: "作廢後新增" },
    422,
  );
  assert.equal(
    getDatabase().replica.records.financing.find((row) => row.id === pending.id)
      ?.status,
    "Draft",
  );
});

test("pending card POS supports outcomes, provider guards, receipt fees and idempotent completion", async () => {
  await call("/preferences", "PATCH", {
    "integration.Square": true,
    posFeeType: "Fixed",
    posFeeValue: 30,
    posFeePaidByClient: true,
  });
  const terminal = await call<DemoRecord>(
    "/pos/pair",
    "POST",
    {
      name: "櫃台刷卡機",
      provider: "Square",
      merchantId: "示範商店",
      terminalId: "櫃台一號",
      pairingCode: "123456",
    },
    201,
  );
  const invoice = await document();
  await call(`/invoices/${invoice.id}/payments`, "POST", {
    method: "Card",
    amount: 500,
    received: false,
    requestId: "待刷卡付款",
  });
  const payment = getDatabase().payments.find(
    (row) => row.requestId === "待刷卡付款",
  )!;
  const action = {
    action: "process-pos",
    terminalId: terminal.id,
    expectedVersion: payment.version || 1,
    requestId: "刷卡成功",
    outcome: "Success",
  };
  for (const outcome of ["Declined", "Cancelled"]) {
    await call(
      `/payments/${payment.id}/actions`,
      "POST",
      { ...action, outcome, requestId: outcome },
      422,
    );
    assert.equal(
      getDatabase().payments.find((row) => row.id === payment.id)?.status,
      "Pending",
    );
  }
  await call("/preferences", "PATCH", { "integration.Square": false });
  await call(`/payments/${payment.id}/actions`, "POST", action, 409);
  await call("/preferences", "PATCH", { "integration.Square": true });
  const result = await call<{ payment: Payment }>(
    `/payments/${payment.id}/actions`,
    "POST",
    action,
  );
  assert.equal(result.payment.status, "Received");
  assert.equal(result.payment.provider, "Square");
  assert.equal(result.payment.processingFee, 30);
  assert.equal(result.payment.chargedAmount, 530);
  const receipt = receiptContext(getDatabase(), payment.id);
  assert.equal(receipt.values["receipt.Fee"], 30);
  assert.equal(
    findPaymentReceipt(getDatabase(), payment.id)?.transactionId,
    result.payment.transactionId,
  );
  await call(`/payments/${payment.id}/actions`, "POST", action);
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)?.paid,
    500,
  );
});

test("team comments save once, validate input and sessions include role and platform", async () => {
  assert.equal(defaultLocale, "zh-TW");
  assert.equal(translate("zh-TW", "Save"), "儲存");
  assert.equal(translate("en", "Save"), "Save");
  await call(
    "/activity/comments",
    "POST",
    { text: "   ", requestId: "空白留言" },
    422,
  );
  const body = {
    text: "  下午先完成煞車檢查，確認零件後通知車主。  ",
    requestId: "團隊交接留言",
  };
  const comment = await call<DemoRecord>(
    "/activity/comments",
    "POST",
    body,
    201,
  );
  const replay = await call<DemoRecord>("/activity/comments", "POST", body);
  assert.equal(comment.id, replay.id);
  assert.equal(comment.details, body.text.trim());
  assert.equal(comment.user, "林志明");
  assert.equal(
    getDatabase().replica.records.activity.filter(
      (row) => row.id === comment.id,
    ).length,
    1,
  );
  const sessions =
    await call<{ role: string; activityOn: string; current: boolean }[]>(
      "/activity/sessions",
    );
  assert.ok(sessions.find((row) => row.current)?.role);
  assert.equal(sessions.find((row) => row.current)?.activityOn, "Web");
});

test("lead conversion requires customer creation permission for a new customer", async () => {
  const db = getDatabase();
  const user = db.replica.records.users.find((row) => row.id === "users-2")!;
  const role = db.replica.records.roles.find((row) => row.id === user.roleId)!;
  role.permissions = [
    "Appointments.View",
    "Appointments.Edit",
    "Customers.View",
  ];
  db.replica.records.leads.unshift({
    id: "restricted-lead",
    createdAt: localDate(),
    name: "新車主許先生",
    phone: "0988998877",
    email: "",
    status: "New",
  });
  token = (
    await call<{ token: string }>("/session/login", "POST", {
      userId: user.id,
      pin: user.pin,
    })
  ).token;
  const before = getDatabase().customers.length;
  await call(
    "/records/leads/restricted-lead/actions",
    "POST",
    { action: "convert" },
    403,
  );
  assert.equal(getDatabase().customers.length, before);
  await call(
    "/activity/comments",
    "POST",
    { text: "權限驗證", requestId: "無權限留言" },
    403,
  );
});

test("document timestamps and zero-odometer placeholders retain stored precision", async () => {
  const precise = "2026-11-17T01:02:59.456Z";
  const invoice = await document("Invoice", { createdAt: precise, odoIn: 0 });
  const saved = await call<Invoice>(`/editor/invoices/${invoice.id}`, "PATCH", {
    notes: "僅修改備註",
    createdAt: dateTimeInput(invoice.createdAt),
    expectedVersion: invoice.version || 1,
  });
  assert.equal(saved.createdAt, precise);
  const context = buildTemplateContext(getDatabase(), {
    kind: "Invoice",
    id: invoice.id,
  });
  assert.equal(context.values["selectedItem.OdoIn"], 0);
});

test("sales exports match report status exclusions and retain status for auditing", async () => {
  const valid = await document("Invoice", {
    items: [
      {
        id: "valid-part",
        name: "有效零件",
        type: "Part",
        quantity: 1,
        price: 1000,
      },
    ],
  });
  const voided = await document("Invoice", {
    items: [
      {
        id: "voided-part",
        name: "作廢零件",
        type: "Part",
        quantity: 1,
        price: 700,
      },
    ],
  });
  await call(`/invoices/${voided.id}/status`, "POST", {
    status: "Voided",
    expectedVersion: voided.version || 1,
    requestId: "匯出作廢驗證",
  });
  const db = getDatabase();
  db.invoices = db.invoices.filter((row) =>
    [valid.id, voided.id].includes(row.id),
  );
  const data = exportSourceData(db, "partsSold", () => true);
  const report = buildReport(
    db,
    reportOptions(new URLSearchParams({ key: "parts", interval: "ALL" })),
  );
  assert.equal(
    data.rows.reduce((sum, row) => sum + Number(row.total), 0),
    1000,
  );
  assert.equal(
    report.summary.find((row) => row.label === "Sales")?.value,
    1000,
  );
  assert.ok(data.fields.some((field) => field.key === "status"));
});

test("accounting and financing draft edits replay safely and reject stale versions", async () => {
  const expense = getDatabase().replica.records.accounting.find(
    (row) => row.kind === "Expense",
  )!;
  const editExpense = {
    notes: "更新採購對帳備註",
    expectedVersion: Number(expense.version || 1),
    requestId: "會計備註修正",
  };
  const savedExpense = await call<DemoRecord>(
    `/accounting/documents/${expense.id}`,
    "PATCH",
    editExpense,
  );
  const replayExpense = await call<DemoRecord>(
    `/accounting/documents/${expense.id}`,
    "PATCH",
    editExpense,
  );
  assert.equal(replayExpense.version, savedExpense.version);
  await call(
    `/accounting/documents/${expense.id}`,
    "PATCH",
    { ...editExpense, notes: "舊分頁備註", requestId: "舊會計分頁" },
    409,
  );

  const invoice = await document("Invoice", {
    items: [
      {
        id: "labor",
        name: "分期估價維修",
        type: "Labor",
        quantity: 1,
        price: 10000,
      },
    ],
  });
  const loan = await call<DemoRecord>(
    "/financing/applications",
    "POST",
    {
      kind: "Transaction",
      customerId: invoice.customerId,
      invoiceId: invoice.id,
      amount: 5000,
      phone: "0912345678",
      termMonths: 12,
      requestId: "分期編輯草稿",
    },
    201,
  );
  const editLoan = {
    amount: 6000,
    phone: "0912345678",
    termMonths: 6,
    notes: "調整分期方案",
    expectedVersion: loan.version,
    requestId: "分期草稿修正",
  };
  const savedLoan = await call<DemoRecord>(
    `/financing/applications/${loan.id}`,
    "PATCH",
    editLoan,
  );
  const replayLoan = await call<DemoRecord>(
    `/financing/applications/${loan.id}`,
    "PATCH",
    editLoan,
  );
  assert.equal(replayLoan.version, savedLoan.version);
  await call(
    `/financing/applications/${loan.id}`,
    "PATCH",
    { ...editLoan, amount: 4000, requestId: "舊分期分頁" },
    409,
  );
  assert.equal(
    getDatabase().replica.records.financing.find((row) => row.id === loan.id)
      ?.amount,
    6000,
  );
});
