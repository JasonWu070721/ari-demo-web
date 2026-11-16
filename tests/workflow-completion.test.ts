import { laborServicePricing } from "../lib/business-rules";
import { packageItems } from "../lib/document-pricing";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { setupServer } from "msw/node";
import { handlers } from "../mocks/handlers";
import {
  getDatabase,
  initializeDatabase,
  resetDatabase,
} from "../mocks/database";
import { localDate, shiftDate } from "../lib/format";
import { hasAccess, type DemoSession } from "../lib/session";
import { timeActivities, timeActivityForEntry } from "../lib/time-tracking";
import { inspectionAppearance } from "../lib/inspection-settings";
import { validateContacts } from "../lib/campaigns";
import { trashExpiresAt } from "../lib/trash";
import type { DemoRecord } from "../lib/replica";
import type { Invoice, Payment } from "../lib/types";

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
async function invoice(overrides: Record<string, unknown> = {}) {
  const db = getDatabase();
  return call<Invoice>(
    "/editor/invoices",
    "POST",
    {
      kind: "Invoice",
      customerId: db.customers[0].id,
      vehicleId: db.vehicles[0].id,
      title: "煞車與輪胎安全檢查",
      dueAt: localDate(),
      taxRate: 0,
      other: 0,
      items: [
        {
          id: "new-1",
          name: "車輛安全檢查",
          type: "Labor",
          quantity: 1,
          price: 1000,
          cost: 200,
        },
      ],
      ...overrides,
    },
    201,
  );
}

test("all report date selectors accept the same UI enum", async () => {
  for (const dateBasis of [
    "Created Date",
    "Updated Date",
    "Invoice Date",
    "Paid Date",
  ])
    await call(
      `/reports?key=sales&interval=ALL&dateBasis=${encodeURIComponent(dateBasis)}`,
    );
  await call("/reports?key=sales&dateBasis=invalid", "GET", undefined, 422);
  const session: DemoSession = {
    userId: "user",
    name: "報表人員",
    role: "自訂",
    employeeId: "",
    fullAccess: false,
    permissions: ["Reports.View"],
  };
  assert.equal(hasAccess(session, "Reports", "Create"), false);
  assert.equal(
    hasAccess(
      { ...session, permissions: ["Reports.Create"] },
      "Reports",
      "Create",
    ),
    true,
  );
  assert.equal(
    hasAccess(
      { ...session, permissions: ["Reports.Export"] },
      "Reports",
      "Create",
    ),
    true,
  );
});

test("template assignment versions documents and rejects a stale editor", async () => {
  const document = await invoice();
  const body = {
    templateId: "",
    expectedVersion: document.version || 1,
    requestId: "template-assignment-1",
  };
  const changed = await call<Invoice>(
    `/templates/assignment/Invoice/${document.id}`,
    "PATCH",
    body,
  );
  assert.equal(changed.version, (document.version || 1) + 1);
  assert.ok(changed.updatedAt);
  const repeated = await call<Invoice>(
    `/templates/assignment/Invoice/${document.id}`,
    "PATCH",
    body,
  );
  assert.equal(repeated.version, changed.version);
  await call(
    `/editor/invoices/${document.id}`,
    "PATCH",
    { ...document, expectedVersion: document.version || 1 },
    409,
  );
});

test("work-order and dedicated reminders share units, notifications and workflow defaults", async () => {
  const db = getDatabase(),
    order = db.workOrders[0];
  const vehicle = db.vehicles.find((row) => row.id === order.vehicleId)!;
  const row = await call<DemoRecord>(
    "/records/reminders",
    "POST",
    {
      requestId: "job-reminder",
      workOrderId: order.id,
      vehicleId: vehicle.id,
      name: "下次煞車保養",
      serviceDate: localDate(),
      recurrenceMonths: 6,
      serviceOdometer: vehicle.mileage,
      recurrenceOdo: 5000,
      unit: "km",
      email: true,
    },
    201,
  );
  assert.equal(row.workOrderId, order.id);
  assert.equal(row.dueMileage, vehicle.mileage + 5000);
  assert.equal(row.recurrenceMonths, 6);
  assert.ok(
    getDatabase().replica.notifications?.some(
      (notification) => notification.reference === row.id,
    ),
  );
  await call(
    "/records/reminders",
    "POST",
    {
      vehicleId: vehicle.id,
      name: "舊單位",
      interval: 6,
      unit: "Months",
      dueAt: shiftDate(localDate(), 180),
    },
    422,
  );
  await call(`/reminders/${row.id}`, "PATCH", {
    name: "更新保養項目",
    expectedVersion: 1,
  });
  const current = getDatabase().replica.records.reminders.find(
    (record) => record.id === row.id,
  )!;
  assert.equal(current.version, 2);
  assert.equal(current.vehicleId, vehicle.id);
  await call(
    `/reminders/${row.id}`,
    "PATCH",
    { name: "舊畫面", expectedVersion: 1 },
    409,
  );
  const fresh = await call<DemoRecord>(
    "/reminders",
    "POST",
    { vehicleId: vehicle.id, name: "冷卻系統檢查", requestId: "reminder-job" },
    201,
  );
  db.replica.workflow!.columns.find(
    (column) => column.id === "created",
  )!.status = "預約待進廠";
  const job = await call<{ id: string; status: string }>(
    `/reminders/${fresh.id}/actions`,
    "POST",
    { action: "work-order", requestId: "reminder-order" },
  );
  assert.equal(job.status, "預約待進廠");
  assert.ok(getDatabase().replica.workflow!.order.includes(job.id));
});

test("invoice and custom time activities retain their complete identity", async () => {
  const first = await invoice(),
    second = await invoice();
  const db = getDatabase();
  const activities = timeActivities(db);
  assert.equal(
    timeActivityForEntry(activities, {
      id: "clock",
      createdAt: localDate(),
      invoiceId: first.id,
      laborItemId: "new-1",
      workOrderId: "",
    })?.id,
    `invoice:${first.id}:new-1`,
  );
  assert.equal(
    timeActivityForEntry(activities, {
      id: "clock2",
      createdAt: localDate(),
      invoiceId: second.id,
      laborItemId: "new-1",
      workOrderId: "",
    })?.id,
    `invoice:${second.id}:new-1`,
  );
  db.replica.customTimeActivities = [
    {
      id: "custom-clock",
      name: "工具整理",
      description: "工位清潔",
      employeeId: "",
      version: 1,
    },
  ];
  assert.equal(
    timeActivityForEntry(timeActivities(db), {
      id: "clock3",
      createdAt: localDate(),
      customActivityId: "custom-clock",
    })?.id,
    "custom-clock",
  );
});

test("CarMD results carry a vehicle, section, odometer and unit identity", async () => {
  const db = getDatabase(),
    first = db.vehicles[0],
    second = db.vehicles[1];
  const report = await call<{
    vehicleId: string;
    vin: string;
    odometer: number;
    unit: string;
    section: string;
  }>("/carmd/report", "POST", {
    vehicleId: first.id,
    section: "Upcoming maintenance",
    requestId: "report-a",
  });
  assert.equal(report.vehicleId, first.id);
  assert.equal(report.odometer, first.mileage);
  assert.equal(report.vin, first.vin);
  assert.equal(report.section, "Upcoming maintenance");
  assert.notEqual(report.vehicleId, second.id);
  const full = await call<{ entries: unknown[] }>("/carmd/report", "POST", {
    vehicleId: first.id,
    section: "Full maintenance",
    requestId: "report-full",
  });
  assert.equal(full.entries.length, 6);
  await call("/labor-guides/catalog?source=ProDemand", "GET", undefined, 409);
  db.replica.preferences["integration.ProDemand"] = true;
  await call("/labor-guides/catalog?source=ProDemand");
});

test("inspection appearance is validated and captured for historical documents", async () => {
  const db = getDatabase();
  const appearance = {
    font: "Verdana",
    fontSize: 16,
    headerColor: "#336699",
    checklistColor: "#ddeeff",
    disclaimerOverride: true,
    disclaimer: "本次檢查保留於示範車況紀錄。",
    showLogo: false,
    showBanner: true,
  };
  const template = await call<DemoRecord>(
    "/inspection-templates",
    "POST",
    {
      name: "進廠檢查模板",
      active: true,
      appearance,
      categories: [
        {
          id: "safety",
          name: "安全檢查",
          items: [
            { id: "brakes", name: "煞車", description: "檢查來令片厚度" },
          ],
        },
      ],
    },
    201,
  );
  const inspection = await call<DemoRecord>(
    "/inspection-workspace",
    "POST",
    {
      number: "INSP-TEST",
      customerId: db.customers[0].id,
      vehicleId: db.vehicles[0].id,
      templateId: template.id,
      date: localDate(),
      status: "Draft",
      results: [
        {
          id: "brakes",
          name: "煞車",
          category: "安全檢查",
          status: "Good",
          notes: "磨耗正常",
        },
      ],
      images: [],
    },
    201,
  );
  const snapshot = inspectionAppearance(inspection.appearanceSnapshot);
  assert.equal(snapshot.font, "Verdana");
  assert.equal(snapshot.headerColor, "#336699");
  assert.equal(snapshot.disclaimer, appearance.disclaimer);
  const original = JSON.parse(String(template.appearance));
  await call(`/inspection-templates/${template.id}`, "PATCH", {
    ...template,
    appearance: { ...original, font: "Georgia" },
    categories: JSON.parse(String(template.sections)),
    expectedVersion: template.version,
  });
  assert.equal(
    inspectionAppearance(
      getDatabase().replica.records.inspections.find(
        (row) => row.id === inspection.id,
      )?.appearanceSnapshot,
    ).font,
    "Verdana",
  );
  await call(
    "/inspection-templates",
    "POST",
    {
      name: "無效模板",
      categories: [
        {
          id: "c",
          name: "檢查",
          items: [{ id: "i", name: "項目", description: "" }],
        },
      ],
      appearance: { font: "Invalid" },
    },
    422,
  );
});

test("multiple customer emails flow into marketing without duplicating SMS contacts", () => {
  const db = getDatabase(),
    customer = db.customers[0];
  customer.email = "owner@example.com, shop@example.com";
  const campaign = {
    id: "campaign",
    createdAt: localDate(),
    type: "Email",
    contactIds: [customer.id],
  };
  const email = validateContacts(db, campaign);
  assert.deepEqual(
    email.valid.map((row) => row.address),
    ["owner@example.com", "shop@example.com"],
  );
  assert.equal(email.invalid.length, 0);
  assert.equal(
    validateContacts(db, { ...campaign, type: "SMS" }).valid.length,
    1,
  );
});

test("QuickBooks bulk sync uses selected records and module-specific edit access", async () => {
  const db = getDatabase();
  db.replica.preferences["integration.QuickBooks"] = true;
  const first = db.customers[0],
    other = db.customers[1];
  const result = await call<{ records: number; ids: string[] }>(
    "/integrations/QuickBooks/sync",
    "POST",
    { resource: "customers", ids: [first.id, first.id] },
  );
  assert.equal(result.records, 1);
  assert.deepEqual(result.ids, [first.id]);
  assert.ok((first as unknown as Record<string, unknown>).quickBooksSyncedAt);
  assert.equal(
    (other as unknown as Record<string, unknown>).quickBooksSyncedAt,
    undefined,
  );
  const role = {
    id: "role-sync",
    createdAt: localDate(),
    name: "客戶會計人員",
    permissions: ["Customers.Edit"],
  };
  db.replica.records.roles.push(role);
  db.replica.records.users.find((row) => row.id === "users-1")!.roleId =
    role.id;
  await call("/integrations/QuickBooks/sync", "POST", {
    resource: "customers",
    ids: [first.id],
  });
  await call(
    "/integrations/QuickBooks/sync",
    "POST",
    { resource: "payments", ids: [db.payments[0].id] },
    403,
  );
});

test("imports reject record 501 before mutation and recycle entries expire after 7 days", async () => {
  const db = getDatabase(),
    count = db.customers.length;
  await call(
    "/import",
    "POST",
    {
      resource: "customers",
      rows: Array.from({ length: 501 }, (_, index) => ({
        name: `示範客戶${index}`,
      })),
    },
    422,
  );
  assert.equal(db.customers.length, count);
  const deletedAt = new Date(Date.now() - 8 * 86400000).toISOString();
  db.replica.trash.push({
    id: "expired",
    resource: "customers",
    deletedAt,
    record: { ...db.customers[0] } as unknown as DemoRecord,
  });
  assert.equal(
    Date.parse(trashExpiresAt(deletedAt)) - Date.parse(deletedAt),
    7 * 86400000,
  );
  assert.equal(
    getDatabase().replica.trash.some((row) => row.id === "expired"),
    false,
  );
  await call("/trash", "DELETE");
  assert.equal(getDatabase().replica.trash.length, 0);
});

test("ordinary payment corrections update invoice balance and keep receipt revisions", async () => {
  const document = await invoice();
  const [payment] = await call<Payment[]>(
    "/payments/batch",
    "POST",
    {
      allocations: [{ invoiceId: document.id, amount: 500 }],
      method: "Check",
      checkNumber: "支票-1001",
      received: true,
      createdAt: localDate(),
      notes: "第一筆收款",
      requestId: "payment-create",
    },
    201,
  );
  const corrected = await call<Payment>(`/payments/${payment.id}`, "PATCH", {
    amount: 600,
    method: "Check",
    checkNumber: "支票-1002",
    createdAt: localDate(),
    notes: "更正支票金額",
    expectedVersion: payment.version || 1,
    requestId: "payment-correction",
  });
  assert.equal(corrected.amount, 600);
  assert.equal(corrected.checkNumber, "支票-1002");
  assert.equal(
    getDatabase().invoices.find((row) => row.id === document.id)!.paid,
    600,
  );
  const repeated = await call<Payment>(`/payments/${payment.id}`, "PATCH", {
    amount: 600,
    method: "Check",
    createdAt: localDate(),
    expectedVersion: payment.version || 1,
    requestId: "payment-correction",
  });
  assert.equal(repeated.version, corrected.version);
  await call(
    `/payments/${payment.id}`,
    "PATCH",
    {
      amount: 800,
      method: "Check",
      createdAt: localDate(),
      expectedVersion: payment.version || 1,
      requestId: "stale-correction",
    },
    409,
  );
  const receipt = getDatabase().replica.paymentReceipts?.find((row) =>
    row.entries.some((entry) => entry.paymentId === payment.id),
  );
  assert.ok(receipt?.revisions?.length);
});

test("explicit labor pricing preserves zero prices and overrides the legacy business mode", () => {
  const db = getDatabase();
  db.replica.preferences.laborRateFixed = true;
  const service = {
    id: "free-service",
    createdAt: localDate(),
    name: "免費胎壓檢查",
    pricingMode: "Hourly",
    duration: 2,
    rate: 0,
    price: 500,
  };
  assert.equal(laborServicePricing(db, service, db.customers[0].id).price, 0);
  assert.equal(
    laborServicePricing(db, service, db.customers[0].id).quantity,
    2,
  );
  db.replica.preferences.laborRateFixed = false;
  assert.equal(
    laborServicePricing(
      db,
      { ...service, pricingMode: "Fixed", price: 0 },
      db.customers[0].id,
    ).price,
    0,
  );
  assert.equal(
    laborServicePricing(
      db,
      { ...service, pricingMode: "Fixed" },
      db.customers[0].id,
    ).quantity,
    1,
  );
});

test("service import and editable canned-job rows preserve their full pricing contract", async () => {
  const db = getDatabase();
  const body = { ids: ["default-service-oil"], requestId: "default-import" };
  await call("/inventory/services/import", "POST", body, 201);
  await call("/inventory/services/import", "POST", body, 201);
  assert.equal(
    db.replica.records.services.filter(
      (row) => row.catalogId === "default-service-oil",
    ).length,
    1,
  );
  const items = [
    {
      id: "part",
      type: "Part",
      referenceId: db.parts[0].id,
      name: "機油濾芯",
      description: "更換濾芯",
      quantity: 2,
      price: 100,
      cost: 40,
    },
    {
      id: "labor",
      type: "Labor",
      referenceId: db.replica.records.services[0].id,
      name: "保養工資",
      description: "安全檢查",
      quantity: 1.5,
      price: 1200,
      cost: 600,
    },
  ];
  const job = await call<DemoRecord>(
    "/inventory/packages",
    "POST",
    {
      name: "繁中保養套裝",
      items,
      priceMode: "Calculated",
      requestId: "package-create",
    },
    201,
  );
  assert.equal(job.price, 2000);
  const fixed = await call<DemoRecord>(
    `/inventory/packages/${job.id}`,
    "PATCH",
    {
      name: job.name,
      items,
      priceMode: "Fixed",
      price: 1900,
      expectedVersion: job.version,
      requestId: "package-fixed",
    },
  );
  const lines = packageItems(db, fixed.id, db.customers[0].id);
  assert.equal(
    Math.round(
      lines.reduce((total, line) => total + line.quantity * line.price, 0) *
        100,
    ) / 100,
    1900,
  );
  assert.deepEqual(
    lines.map((line) => line.quantity),
    [2, 1.5],
  );
});
