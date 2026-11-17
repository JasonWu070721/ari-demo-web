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
  changeDocumentTax,
  changeLaborPricing,
  changeLineTax,
  documentLineTax,
  normalizeDocumentLine,
  serviceDocumentLine,
} from "../lib/document-lines";
import { packageItems } from "../lib/document-pricing";
import { normalizePackage, packageLines } from "../lib/canned-jobs";
import { localDate, orderTotal } from "../lib/format";
import type { Invoice, LineItem } from "../lib/types";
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
function line(change: Partial<LineItem> = {}): LineItem {
  return {
    id: "labor-line",
    name: "煞車保養",
    type: "Labor",
    quantity: 2,
    price: 1000,
    cost: 300,
    ...change,
  };
}
async function createInvoice(items: LineItem[], taxRate = 5) {
  const db = getDatabase();
  return call<Invoice>(
    "/editor/invoices",
    "POST",
    {
      kind: "Invoice",
      customerId: db.customers[0].id,
      vehicleId: db.vehicles[0].id,
      title: "工資與稅率回歸驗證",
      dueAt: localDate(),
      taxRate,
      other: 0,
      items,
    },
    201,
  );
}

test("document tax follows 5 to 0 to 5 and a new taxable zero-rate line stays taxable", () => {
  const db = getDatabase();
  db.replica.preferences.taxRate = 0;
  const zero = normalizeDocumentLine(
    line(documentLineTax(db, "Labor", db.customers[0].id)),
    0,
  );
  assert.equal(zero.taxable, true);
  const initial = changeDocumentTax([zero], 0, 5);
  const restored = changeDocumentTax(changeDocumentTax(initial, 5, 0), 0, 5);
  assert.equal(restored[0].taxRate, 5);
  assert.equal(restored[0].taxable, true);
  assert.equal(orderTotal(restored, { taxRate: 5 }), 2100);
});

test("legacy exemptions and explicit custom rates survive document rate changes", () => {
  const rows = [
    line({ id: "default", taxRate: 5 }),
    line({ id: "exempt", taxRate: 0 }),
    line({ id: "custom", taxRate: 7.5 }),
  ];
  const restored = changeDocumentTax(changeDocumentTax(rows, 5, 0), 0, 8);
  assert.deepEqual(
    restored.map((row) => row.taxRate),
    [8, 0, 7.5],
  );
  assert.deepEqual(
    restored.map((row) => row.taxable),
    [true, false, true],
  );
  assert.equal(orderTotal(rows, { taxRate: 5 }), 6250);
});

test("custom tax survives unchecking and rechecking Taxable", () => {
  const custom = changeLineTax(
    line(),
    { taxRateSource: "Custom", customTaxRate: 7.5 },
    5,
  );
  const exempt = changeLineTax(custom, { taxable: false }, 5);
  assert.equal(exempt.taxRate, 0);
  assert.equal(exempt.customTaxRate, 7.5);
  assert.equal(changeLineTax(exempt, { taxable: true }, 9).taxRate, 7.5);
  assert.equal(
    changeLineTax(custom, { taxRateSource: "Document" }, 9).taxRate,
    9,
  );
});

test("labor mode switches preserve zero hourly rate and the inactive fixed price", () => {
  const hourly = normalizeDocumentLine(
    line({ price: 0, pricingMode: "Hourly", fixedRate: 1500 }),
    5,
  );
  const fixed = changeLaborPricing(hourly, { pricingMode: "Fixed" });
  assert.equal(fixed.quantity, 1);
  assert.equal(fixed.price, 1500);
  const restored = changeLaborPricing(
    changeLaborPricing(fixed, { fixedRate: 0 }),
    { pricingMode: "Hourly" },
  );
  assert.equal(restored.quantity, 2);
  assert.equal(restored.price, 0);
  assert.equal(restored.fixedRate, 0);
});

test("free legacy package labor keeps its total when edited and retains descriptions", () => {
  const db = getDatabase();
  const service: DemoRecord = {
    id: "free-labor",
    createdAt: localDate(),
    name: "免費安全檢查",
    description: "檢查煞車油與輪胎胎紋",
    duration: 2,
    rate: 0,
    price: 1200,
    pricingMode: "Hourly",
  };
  db.replica.records.services.push(service);
  const record: DemoRecord = {
    id: "legacy-bundle",
    createdAt: localDate(),
    name: "交車檢查套裝",
    serviceIds: [service.id],
    partIds: [],
  };
  db.replica.records.packages.push(record);
  const before = packageItems(db, record.id, db.customers[0].id);
  const saved = normalizePackage(
    db,
    { items: packageLines(db, record) },
    record,
  );
  Object.assign(record, saved);
  const after = packageItems(db, record.id, db.customers[0].id);
  assert.equal(before[0].price, 0);
  assert.equal(orderTotal(before), orderTotal(after));
  assert.equal(after[0].description, service.description);
  assert.equal(after[0].serviceId, service.id);
  assert.equal(after[0].rate, 0);
});

test("allocated package labor synchronizes effective pricing and preserves line descriptions", () => {
  const db = getDatabase();
  const record = normalizePackage(db, {
    name: "煞車維護套裝",
    priceMode: "Fixed",
    price: 1000,
    items: [
      {
        id: "a",
        type: "Labor",
        referenceId: "",
        name: "煞車清潔",
        description: "拆裝清潔並潤滑導銷",
        quantity: 2,
        price: 800,
        cost: 300,
        pricingMode: "Hourly",
        rate: 800,
      },
      {
        id: "b",
        type: "Part",
        referenceId: "",
        name: "清潔耗材",
        description: "煞車專用清潔劑",
        quantity: 1,
        price: 400,
        cost: 100,
        unit: "瓶",
      },
    ],
  });
  db.replica.records.packages.push(record);
  const rows = packageItems(db, record.id, db.customers[0].id);
  assert.equal(orderTotal(rows), 1000);
  assert.equal(rows[0].description, "拆裝清潔並潤滑導銷");
  assert.equal(rows[1].unit, "瓶");
  assert.equal(
    changeLaborPricing(rows[0], { hours: rows[0].quantity }).price,
    rows[0].price,
  );
});

test("normal editor API retains labor metadata and tax sources on create and harmless edit", async () => {
  const row = normalizeDocumentLine(
    line({
      description: "拆裝清潔並潤滑導銷",
      serviceId: getDatabase().replica.records.services[0].id,
      unit: "工時",
      pricingMode: "Hourly",
      taxable: false,
      taxRateSource: "Custom",
      customTaxRate: 7.5,
    }),
    5,
  );
  const created = await createInvoice([row]);
  assert.equal(created.items[0].description, row.description);
  assert.equal(created.items[0].serviceId, row.serviceId);
  assert.equal(created.items[0].taxRate, 0);
  assert.equal(created.items[0].customTaxRate, 7.5);
  const saved = await call<Invoice>(`/editor/invoices/${created.id}`, "PATCH", {
    ...created,
    expectedVersion: created.version || 1,
  });
  assert.deepEqual(saved.items, created.items);
  assert.equal(saved.total, created.total);
});

test("Save to Inventory labor service can be retried and linked to the saved document", async () => {
  const body = {
    requestId: "manual-labor-catalog",
    code: "TW-LAB-001",
    name: "自訂冷氣檢查",
    description: "確認出風口溫度",
    duration: 1.5,
    rate: 0,
    price: 500,
    pricingMode: "Fixed",
    category: "Diagnostics",
  };
  const service = await call<DemoRecord>(
    "/document-catalog/services",
    "POST",
    body,
    201,
  );
  const replay = await call<DemoRecord>(
    "/document-catalog/services",
    "POST",
    body,
  );
  assert.equal(replay.id, service.id);
  const saved = await createInvoice([
    serviceDocumentLine(getDatabase(), service, getDatabase().customers[0].id),
  ]);
  assert.equal(saved.items[0].serviceId, service.id);
  assert.equal(saved.items[0].description, body.description);
  assert.equal(saved.items[0].pricingMode, "Fixed");
  assert.equal(saved.items[0].rate, 0);
  assert.equal(saved.items[0].price, 500);
});

test("invalid line source, rates and pricing metadata fail before creating an invoice", async () => {
  const before = getDatabase().invoices.length;
  const db = getDatabase();
  for (const extra of [
    { taxRateSource: "invalid" },
    { customTaxRate: 101 },
    { pricingMode: "invalid" },
    { rate: -1 },
    { description: "x".repeat(10001) },
  ]) {
    await call(
      "/editor/invoices",
      "POST",
      {
        kind: "Invoice",
        customerId: db.customers[0].id,
        vehicleId: db.vehicles[0].id,
        title: "無效明細",
        dueAt: localDate(),
        taxRate: 5,
        items: [line(extra as Partial<LineItem>)],
      },
      422,
    );
  }
  assert.equal(getDatabase().invoices.length, before);
});

test("cross-page service transfer keeps descriptions, free rates and independent taxability", async () => {
  const db = getDatabase();
  const service = await call<DemoRecord>(
    "/document-catalog/services",
    "POST",
    {
      requestId: "cross-page-service",
      code: "TW-FREE-001",
      name: "免費行前檢查",
      description: "確認胎壓與燈光",
      duration: 2,
      rate: 0,
      price: 1500,
      pricingMode: "Hourly",
      category: "Diagnostics",
    },
    201,
  );
  const values = {
    customerId: db.customers[0].id,
    vehicleId: db.vehicles[0].id,
    items: [],
    fields: { title: "跨頁服務驗證" },
    taxRate: 0,
    discount: 0,
    couponCode: "",
    answers: [],
    dueDate: localDate(),
    display: "Detailed",
  };
  const draft = await call<{ id: string; version: number }>(
    "/document-drafts",
    "POST",
    {
      id: "line-transfer",
      kind: "WorkOrder",
      values,
      returnPath: "/work-orders/",
    },
  );
  const appended = await call<{ values: { items: LineItem[] } }>(
    `/document-drafts/${draft.id}/append`,
    "POST",
    {
      vehicleId: values.vehicleId,
      serviceIds: [service.id],
      expectedVersion: draft.version,
      requestId: "append-free-labor",
    },
  );
  const row = appended.values.items[0];
  assert.equal(row.description, service.description);
  assert.equal(row.serviceId, service.id);
  assert.equal(row.price, 0);
  assert.equal(row.rate, 0);
  assert.equal(row.unit, "小時");
  assert.equal(row.taxable, true);
  assert.equal(changeDocumentTax([row], 0, 5)[0].taxRate, 5);
});

test("legacy untaxed document lines retain their amount during lazy normalization", () => {
  const legacy = line();
  const normalized = normalizeDocumentLine(legacy, 0);
  assert.equal(orderTotal([legacy]), orderTotal([normalized], { taxRate: 0 }));
  assert.equal(normalized.taxable, true);
  assert.equal(normalized.taxRateSource, "Document");
  assert.equal(normalized.taxRate, 0);
});
