import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { setupServer } from "msw/node";
import { handlers } from "../mocks/handlers";
import {
  getDatabase,
  initializeDatabase,
  resetDatabase,
  saveDatabase,
} from "../mocks/database";
import { prepareDocumentSend } from "../mocks/document-send";
import { buildTemplateContext } from "../lib/template-renderer";
import { canReceivePayment, invoiceBalanceDue } from "../lib/payments";
import {
  invoiceReportRow,
  invoiceTransactionRows,
} from "../lib/reporting-details";
import { exportSourceData } from "../lib/report-export";
import { buildReport, reportOptions } from "../lib/reporting";
import { receiptPdfData } from "../lib/payment-receipts";
import type { Invoice } from "../lib/types";
import type { WorkOrder } from "../lib/types";
import type { RenderedTemplate } from "../lib/templates";
import { localDate } from "../lib/format";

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
async function createInvoice(kind = "Invoice") {
  const db = getDatabase();
  return call<Invoice>(
    "/editor/invoices",
    "POST",
    {
      kind,
      customerId: db.customers[0].id,
      vehicleId: db.vehicles[0].id,
      title: "定期保養費用",
      dueAt: localDate(),
      taxRate: 0,
      other: 0,
      items: [
        {
          id: "保養工資",
          name: "定期保養",
          type: "Labor",
          quantity: 1,
          price: 1000,
        },
      ],
    },
    201,
  );
}
const render = async (): Promise<RenderedTemplate> => ({
  html: "<p>繁中測試單據</p>",
  templateId: "default",
  templateVersion: 1,
  unresolved: [],
  generatedAt: new Date().toISOString(),
});

test("sending versions the exact snapshots, retries once, and blocks the pre-send editor", async () => {
  const original = await createInvoice("Estimate");
  const db = getDatabase();
  const body = {
    expectedVersion: original.version || 1,
    requestId: "寄送版本測試",
  };
  const result = await prepareDocumentSend(db, original.id, body, render);
  assert.ok(result.ok);
  assert.equal(
    db.invoices.find((row) => row.id === original.id)!.status,
    "Draft",
  );
  assert.equal(result.invoice.status, "Sent");
  assert.equal(result.invoice.version, 2);
  assert.equal(result.invoice.renderedSnapshot?.documentVersion, 2);
  assert.ok(result.invoice.updatedAt && result.invoice.sentAt);
  saveDatabase(result.database);
  const replay = await prepareDocumentSend(
    getDatabase(),
    original.id,
    body,
    render,
  );
  assert.ok(replay.ok);
  assert.equal(replay.replayed, true);
  assert.equal(replay.invoice?.version, 2);
  assert.equal(replay.invoice?.sendRequests?.length, 1);
  await call(
    `/editor/invoices/${original.id}`,
    "PATCH",
    { expectedVersion: 1, status: "Draft" },
    409,
  );
  const staleSend = await prepareDocumentSend(
    getDatabase(),
    original.id,
    { ...body, requestId: "舊版本重寄" },
    render,
  );
  assert.equal(staleSend.ok, false);
  if (!staleSend.ok) assert.equal(staleSend.response.status, 409);
});

test("invalid templates and failed render leave estimate status and snapshots intact", async () => {
  const invoice = await createInvoice("Estimate");
  const db = getDatabase();
  const body = {
    expectedVersion: 1,
    requestId: "無效郵件模板",
    emailTemplateId: "missing-template",
  };
  const invalid = await prepareDocumentSend(db, invoice.id, body, render);
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.response.status, 422);
  await assert.rejects(
    prepareDocumentSend(
      db,
      invoice.id,
      { expectedVersion: 1, requestId: "模擬渲染失敗" },
      async () => {
        throw new Error("渲染失敗");
      },
    ),
    /渲染失敗/,
  );
  const stored = db.invoices.find((row) => row.id === invoice.id)!;
  assert.equal(stored.status, "Draft");
  assert.equal(stored.version || 1, 1);
  assert.equal(stored.renderedSnapshot, undefined);
  assert.equal(stored.sentAt, undefined);
});

test("receivables agree across statements, reports, exports and payment eligibility", async () => {
  const normal = await createInvoice();
  const db = getDatabase();
  const statuses: Invoice["status"][] = [
    "Unpaid",
    "Voided",
    "Written Off",
    "Written off",
    "Refunded",
    "Draft",
    "Paid",
  ];
  db.invoices = statuses.map((status, index) => ({
    ...normal,
    id: `應收-${index}`,
    number: `帳單-${index}`,
    status,
    paid: status === "Paid" ? 1000 : 0,
  }));
  db.invoices.push({
    ...normal,
    id: "報價",
    number: "報價",
    kind: "Estimate",
    status: "Sent",
  });
  const expected = db.invoices.reduce(
    (sum, row) => sum + invoiceBalanceDue(row),
    0,
  );
  assert.equal(expected, 1000);
  assert.deepEqual(db.invoices.map(canReceivePayment), [
    true,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
  ]);
  const context = buildTemplateContext(db, {
    kind: "Customer",
    id: normal.customerId,
  });
  assert.equal(context.values.statement_total, expected);
  assert.deepEqual(
    context.rows.statementClass.map((row) => row["statement.Number"]),
    ["帳單-0", "帳單-6"],
  );
  assert.equal(
    db.invoices.reduce(
      (sum, row) => sum + Number(invoiceReportRow(db, row).balance),
      0,
    ),
    expected,
  );
  assert.equal(
    exportSourceData(db, "invoices", () => true).rows.reduce(
      (sum, row) => sum + Number(row.balance),
      0,
    ),
    expected,
  );
  const report = buildReport(
    db,
    reportOptions(new URLSearchParams("key=receivables&interval=ALL")),
  );
  assert.equal(
    report.summary.find((row) => row.label === "Balance due")?.value,
    expected,
  );
});

test("line snapshots drive descriptions and units while custom layout owns declined visibility", async () => {
  const original = await createInvoice();
  const db = getDatabase();
  const invoice = db.invoices.find((row) => row.id === original.id)!;
  invoice.items = [
    {
      id: "機油",
      name: "全合成機油",
      description: "五千公里保養用油",
      type: "Part",
      quantity: 4,
      price: 450,
      unit: "瓶",
    },
    {
      id: "延期品項",
      name: "延期更換濾芯",
      description: "本次暫緩",
      type: "Part",
      quantity: 1,
      price: 300,
      declined: true,
    },
    {
      id: "定位",
      name: "四輪定位",
      description: "包含前束調整",
      type: "Labor",
      quantity: 1,
      price: 1200,
      pricingMode: "Fixed",
      unit: "次",
    },
  ];
  db.replica.preferences.hideDeclined = true;
  const target = { kind: "Invoice" as const, id: invoice.id };
  const standard = buildTemplateContext(db, target);
  const custom = buildTemplateContext(db, target, true);
  assert.equal(standard.rows.partsClass.length, 1);
  assert.equal(custom.rows.partsClass.length, 2);
  assert.equal(standard.rows.partsClass[0]["part.Unit"], "瓶");
  assert.equal(
    standard.rows.partsClass[0]["part.Description"],
    "五千公里保養用油",
  );
  assert.equal(standard.rows.laborClass[0]["labor.FixedRate"], 1200);
  assert.equal(standard.rows.laborClass[0]["labor.Unit"], "次");
  assert.equal(
    invoiceTransactionRows(db, invoice)[0].description,
    "五千公里保養用油",
  );
  assert.equal(invoiceTransactionRows(db, invoice)[0].unit, "瓶");
});

test("labor guide and appointment document entry points keep line pricing and tax metadata", async () => {
  const db = getDatabase();
  const service = db.replica.records.services[0];
  Object.assign(service, {
    pricingMode: "Hourly",
    rate: 0,
    duration: 2.5,
    description: "免費複查服務",
  });
  const order = await call<WorkOrder>(
    "/labor-guides/work-order",
    "POST",
    { vehicleId: db.vehicles[0].id, serviceIds: [service.id] },
    201,
  );
  assert.equal(order.items[0].serviceId, service.id);
  assert.equal(order.items[0].price, 0);
  assert.equal(order.items[0].quantity, 2.5);
  assert.equal(order.items[0].description, "免費複查服務");
  const appointment = db.appointments[0];
  const customer = db.customers.find(
    (row) => row.id === appointment.customerId,
  )!;
  customer.taxExempt = false;
  customer.laborRate = 1800;
  db.replica.preferences.taxRate = 5;
  db.replica.preferences.useIndividualTaxRates = false;
  db.replica.preferences.laborTaxable = true;
  const invoice = await call<Invoice>(
    `/appointments/${appointment.id}/document`,
    "POST",
    { kind: "Invoice" },
    201,
  );
  assert.equal(invoice.items[0].price, 1800);
  assert.equal(invoice.items[0].taxable, true);
  assert.equal(invoice.items[0].taxRateSource, "Document");
  assert.equal(invoice.total, 1890);
  invoice.status = "Voided";
  getDatabase().invoices.find((row) => row.id === invoice.id)!.status =
    "Voided";
  await call(
    `/invoices/${invoice.id}/deposit-request`,
    "POST",
    { amount: 100 },
    422,
  );
});

test("legacy work-order and estimate creation retain independent line details", async () => {
  const db = getDatabase();
  const body = {
    customerId: db.customers[0].id,
    vehicleId: db.vehicles[0].id,
    title: "舊入口保養",
    dueAt: localDate(),
    taxRate: 5,
    items: [
      {
        id: "保養油品",
        name: "機油",
        description: "符合原廠規範",
        type: "Part",
        quantity: 2,
        price: 500,
        unit: "瓶",
        taxable: true,
        taxRateSource: "Document",
      },
    ],
  };
  const order = await call<WorkOrder>("/work-orders", "POST", body, 201);
  const estimate = await call<Invoice>("/estimates", "POST", body, 201);
  for (const document of [order, estimate]) {
    assert.equal(document.items[0].description, "符合原廠規範");
    assert.equal(document.items[0].unit, "瓶");
    assert.equal(document.items[0].taxRate, 5);
  }
  assert.equal(estimate.total, 1050);
});

test("receipt PDF and template preserve the actual charged amount and fee snapshot", async () => {
  const invoice = await createInvoice();
  await call("/preferences", "PATCH", {
    "integration.Square": true,
    primaryProcessor: "Square",
    onlineFeeType: "Fixed",
    onlineFeeValue: 100,
    onlineFeePaidByClient: true,
    onlineFeeLabel: "線上付款處理費",
  });
  await call(`/invoices/${invoice.id}/payments`, "POST", {
    amount: 700,
    method: "Online Payment",
    received: true,
    createdAt: localDate(),
    requestId: "收據實際支付驗收",
  });
  const db = getDatabase();
  const payment = db.payments.find(
    (row) => row.requestId === "收據實際支付驗收",
  )!;
  const pdf = receiptPdfData(db, payment.id);
  assert.match(pdf.subtitle, /實際支付（含費用） 800/);
  assert.match(pdf.subtitle, /線上付款處理費 100/);
  assert.equal(
    buildTemplateContext(db, { kind: "Payment", id: payment.id }).values[
      "receipt.ChargedAmount"
    ],
    800,
  );
  await call("/preferences", "PATCH", {
    onlineFeeValue: 200,
    onlineFeePaidByClient: false,
  });
  assert.equal(
    receiptPdfData(getDatabase(), payment.id).subtitle,
    pdf.subtitle,
  );
});
