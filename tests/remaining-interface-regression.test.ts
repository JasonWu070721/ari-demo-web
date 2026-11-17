import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { setupServer } from "msw/node";
import { handlers } from "../mocks/handlers";
import {
  getDatabase,
  initializeDatabase,
  resetDatabase,
} from "../mocks/database";
import {
  appointmentCalendarState,
  appointmentFromQr,
} from "../lib/appointment-list";
import { dateBounds } from "../lib/date-ranges";
import { localDate, shiftDate } from "../lib/format";
import { inspectionAppearance } from "../lib/inspection-settings";
import {
  dashboardDrilldown,
  matchesDateFilter,
  readDateFilter,
} from "../lib/workspace-navigation";
import type { DemoRecord } from "../lib/replica";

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

test("dashboard accounting and report links preserve widget kind and period", async () => {
  for (const interval of ["This Month", "Last Month", "Last 90 Days", "ALL"]) {
    for (const widget of ["purchases", "expenses"] as const) {
      const url = new URL(
        dashboardDrilldown(widget, interval),
        "https://demo.test",
      );
      assert.equal(url.pathname, "/accounting/");
      assert.equal(
        url.searchParams.get("tab"),
        widget === "purchases" ? "Purchases" : "Expenses",
      );
      assert.equal(readDateFilter(url.searchParams).interval, interval);
    }
    const url = new URL(
      dashboardDrilldown("profit", interval),
      "https://demo.test",
    );
    assert.equal(url.searchParams.get("report"), "profit");
    assert.equal(readDateFilter(url.searchParams).interval, interval);
    await call(`/reports?key=profit&${url.searchParams}`);
  }
  assert.equal(
    readDateFilter(new URLSearchParams("interval=invalid"), "This Month")
      .interval,
    "This Month",
  );
  assert.deepEqual(
    readDateFilter(
      new URLSearchParams("interval=Custom&from=2026-02-30&to=2026-03-01"),
    ),
    {
      interval: "Custom",
      from: "",
      to: "2026-03-01",
    },
  );
});

test("appointment list periods and simulated QR scans include cancelled appointments", () => {
  const appointment = getDatabase().appointments[0];
  const today = localDate();
  const nextThirty = { interval: "Next 30 Days", from: "", to: "" };
  assert.equal(matchesDateFilter(today, nextThirty), true);
  assert.equal(matchesDateFilter(shiftDate(today, 29), nextThirty), true);
  assert.equal(matchesDateFilter(shiftDate(today, 30), nextThirty), false);
  assert.equal(matchesDateFilter(shiftDate(today, -1), nextThirty), false);
  const url = new URL(
    dashboardDrilldown("appointments", "Next 30 Days"),
    "https://demo.test",
  );
  assert.equal(url.searchParams.get("mode"), "list");
  assert.equal(readDateFilter(url.searchParams).interval, "Next 30 Days");
  assert.deepEqual(dateBounds("Today", "", ""), [today, today]);
  assert.equal(
    appointmentFromQr([appointment], `ari:appointment:${appointment.id}`)?.id,
    appointment.id,
  );
  assert.equal(
    appointmentFromQr(
      [appointment],
      `https://demo.test/appointments/?appointmentId=${appointment.id}`,
    )?.id,
    appointment.id,
  );
  assert.equal(appointmentFromQr([appointment], "missing"), undefined);
  assert.equal(
    appointmentCalendarState({
      ...appointment,
      source: "Online",
      status: "Cancelled",
    }),
    "onlineCancelled",
  );
  assert.equal(
    appointmentCalendarState({
      ...appointment,
      source: "Offline",
      status: "Cancelled",
    }),
    "offlineCancelled",
  );
});

test("payment details display can be disabled without deleting the saved text", async () => {
  await call("/preferences", "PATCH", {
    paymentDetails: "示範銀行帳戶 012-3456789",
    showPaymentDetails: false,
  });
  assert.equal(getDatabase().replica.preferences.showPaymentDetails, false);
  assert.equal(
    getDatabase().replica.preferences.paymentDetails,
    "示範銀行帳戶 012-3456789",
  );
  await call("/preferences", "PATCH", { showPaymentDetails: true });
  assert.equal(
    getDatabase().replica.preferences.paymentDetails,
    "示範銀行帳戶 012-3456789",
  );
});

test("inspection colors and dimensions are validated and captured in snapshots", async () => {
  const db = getDatabase();
  const appearance = {
    textColor: "#112233",
    bannerColor: "#ddeeff",
    logoSize: 140,
    companyFontSize: 36,
  };
  const categories = [
    {
      id: "safety",
      name: "安全檢查",
      items: [
        { id: "brakes", name: "煞車檢查", description: "確認來令片厚度" },
      ],
    },
  ];
  const template = await call<DemoRecord>(
    "/inspection-templates",
    "POST",
    {
      name: "完整外觀檢查模板",
      active: true,
      categories,
      appearance,
    },
    201,
  );
  const inspection = await call<DemoRecord>(
    "/inspection-workspace",
    "POST",
    {
      number: "INSP-APPEARANCE",
      customerId: db.customers[0].id,
      vehicleId: db.vehicles[0].id,
      templateId: template.id,
      date: localDate(),
      status: "Draft",
      images: [],
      results: [
        {
          id: "brakes",
          category: "安全檢查",
          name: "煞車檢查",
          status: "Good",
          notes: "狀況正常",
        },
      ],
    },
    201,
  );
  const snapshot = inspectionAppearance(inspection.appearanceSnapshot);
  for (const [key, value] of Object.entries(appearance))
    assert.equal(snapshot[key as keyof typeof appearance], value);
  const original = JSON.parse(String(template.appearance));
  await call(`/inspection-templates/${template.id}`, "PATCH", {
    ...template,
    expectedVersion: template.version,
    categories,
    appearance: { ...original, textColor: "#998877", logoSize: 60 },
  });
  assert.equal(
    inspectionAppearance(
      getDatabase().replica.records.inspections.find(
        (row) => row.id === inspection.id,
      )?.appearanceSnapshot,
    ).logoSize,
    140,
  );
  for (const invalid of [
    { textColor: "red" },
    { bannerColor: "bad" },
    { logoSize: 500 },
    { companyFontSize: 0 },
  ])
    await call(
      "/inspection-templates",
      "POST",
      { name: "無效外觀模板", categories, appearance: invalid },
      422,
    );
  assert.equal(
    inspectionAppearance(undefined, { inspectionLogoSize: 130 }).logoSize,
    130,
  );
});
