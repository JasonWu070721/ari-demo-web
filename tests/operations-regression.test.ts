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
import { localDate } from "../lib/format";
import { paymentFeePolicy, feePolicyTotal } from "../lib/payment-operations";
import { timeInputValue } from "../lib/time-tracking";
import { valuesFromDocument } from "../lib/document-recovery";
import type { DocumentDraft, DocumentKind } from "../lib/document-drafts";
import type { DemoRecord } from "../lib/replica";
import type { Invoice, Payment, WorkOrder } from "../lib/types";
import type { SupplierOffer } from "../lib/procurement";
import type { PaymentReceipt } from "../lib/payment-receipts";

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
async function document(kind: DocumentKind = "Invoice") {
  const db = getDatabase();
  return call<Invoice | WorkOrder>(
    `/editor/${kind === "WorkOrder" ? "workOrders" : "invoices"}`,
    "POST",
    {
      kind,
      customerId: db.customers[0].id,
      vehicleId: db.vehicles[0].id,
      title: "行車安全檢查",
      dueAt: localDate(),
      taxRate: 0,
      items: [
        {
          id: crypto.randomUUID(),
          name: "煞車與底盤檢查",
          type: "Labor",
          quantity: 1,
          price: 3000,
          cost: 500,
        },
      ],
    },
    201,
  );
}
async function payment(
  invoice: Invoice | WorkOrder,
  overrides: Record<string, unknown> = {},
) {
  return (
    await call<Payment[]>(
      "/payments/batch",
      "POST",
      {
        allocations: [{ invoiceId: invoice.id, amount: 600 }],
        method: "Cash",
        received: true,
        createdAt: localDate(),
        requestId: crypto.randomUUID(),
        ...overrides,
      },
      201,
    )
  )[0];
}
async function terminal() {
  return call<DemoRecord>(
    "/pos/pair",
    "POST",
    {
      name: "櫃台刷卡機",
      provider: "Square",
      merchantId: "DEMO-MERCHANT",
      terminalId: "DEMO-TERMINAL",
      pairingCode: "123456",
    },
    201,
  );
}
async function preferences(values: Record<string, unknown>) {
  await call("/preferences", "PATCH", values);
}

async function payPortalDeposit(
  invoice: Invoice | WorkOrder,
  body: object,
  expected = 200,
) {
  const response = await fetch(
    `http://demo.test/api/v1/client-portal/${invoice.id}/pay-deposit`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-demo-public": "true" },
      body: JSON.stringify({ customerId: invoice.customerId, ...body }),
    },
  );
  assert.equal(
    response.status,
    expected,
    JSON.stringify(await response.json()),
  );
}

test("a deposit request is paid once through the digital invoice and updates its original receipt", async () => {
  const invoice = await document();
  const path = `/invoices/${invoice.id}/deposit-request`;
  const body = {
    amount: 375.45,
    description: "訂購煞車材料",
    requestId: crypto.randomUUID(),
  };
  const manual = await payment(invoice, { method: "Deposit", received: false });
  const requested = await call<Payment>(path, "POST", body, 201);
  assert.notEqual(requested.id, manual.id);
  assert.equal(requested.notes, body.description);
  assert.equal(requested.status, "Pending");
  assert.equal((await call<Payment>(path, "POST", body)).id, requested.id);
  await call(path, "POST", { ...body, description: "輪胎訂金" }, 409);
  await call(path, "POST", { ...body, requestId: crypto.randomUUID() }, 409);
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)?.paid,
    0,
  );
  const pay = {
    paymentId: requested.id,
    expectedVersion: 1,
    chargedAmount: 394.22,
  };
  await payPortalDeposit(invoice, pay, 409);
  await preferences({
    "integration.Stripe": true,
    primaryProcessor: "Stripe",
    onlineFeeType: "Percent",
    onlineFeeValue: 5,
    onlineFeePaidByClient: true,
  });
  await payPortalDeposit(invoice, { ...pay, customerId: "其他車主" }, 404);
  await payPortalDeposit(invoice, { ...pay, paymentId: manual.id }, 404);
  await payPortalDeposit(invoice, { ...pay, expectedVersion: 2 }, 409);
  await payPortalDeposit(invoice, { ...pay, chargedAmount: 375.45 }, 409);
  await preferences({ hidePayNow: true });
  await payPortalDeposit(invoice, pay, 409);
  await preferences({ hidePayNow: false });
  await Promise.all([
    payPortalDeposit(invoice, pay),
    payPortalDeposit(invoice, pay),
  ]);
  const db = getDatabase();
  const saved = db.payments.find((row) => row.id === requested.id)!;
  assert.equal(
    db.payments.filter((row) => row.invoiceId === invoice.id).length,
    2,
  );
  assert.equal(
    db.payments.find((row) => row.id === manual.id)?.status,
    "Pending",
  );
  assert.equal(db.invoices.find((row) => row.id === invoice.id)?.paid, 375.45);
  assert.equal(saved.status, "Received");
  assert.equal(saved.receiptId, requested.receiptId);
  assert.equal(saved.provider, "Stripe");
  assert.equal(saved.processingFee, 18.77);
  assert.equal(saved.chargedAmount, 394.22);
  const receipt = (
    await call<{ receipt: PaymentReceipt }>(`/payment-receipts/${saved.id}`)
  ).receipt;
  assert.equal(receipt.entries[0].notes, body.description);
  assert.equal(receipt.entries[0].chargedAmount, 394.22);
  assert.equal(receipt.revisions?.length, 1);
  assert.equal((await call<Payment>(path, "POST", body)).id, requested.id);
  await call(`/payments/${saved.id}/transaction`, "POST", {
    action: "Refund",
    amount: saved.amount,
    reason: "取消材料訂購",
    requestId: crypto.randomUUID(),
  });
  await payPortalDeposit(invoice, pay, 409);
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)?.paid,
    0,
  );
});

test("legacy deposit requests stay payable and respect changes to the invoice balance", async () => {
  const invoice = await document();
  const db = getDatabase();
  const legacy: Payment = {
    id: crypto.randomUUID(),
    invoiceId: invoice.id,
    amount: 2500,
    method: "Deposit",
    status: "Pending",
    createdAt: "2026-01-04",
    notes: "模擬訂金請求，等待確認收款。",
  };
  db.payments.unshift(legacy);
  saveDatabase(db);
  await preferences({
    "integration.Square": true,
    primaryProcessor: "Square",
    onlineFeeValue: 0,
  });
  const pay = { paymentId: legacy.id, expectedVersion: 1, chargedAmount: 2500 };
  const other = await payment(invoice, {
    allocations: [{ invoiceId: invoice.id, amount: 700 }],
  });
  await payPortalDeposit(invoice, pay, 409);
  assert.equal(
    getDatabase().payments.find((row) => row.id === legacy.id)?.status,
    "Pending",
  );
  await call(`/payments/${other.id}/transaction`, "POST", {
    action: "Void",
    reason: "更正收款",
    requestId: crypto.randomUUID(),
  });
  await payPortalDeposit(invoice, pay);
  const saved = getDatabase().payments.find((row) => row.id === legacy.id)!;
  assert.equal(saved.depositRequest?.requestedAt, "2026-01-04");
  assert.equal(saved.createdAt, localDate());
  assert.equal(saved.receiptId, legacy.receiptId);
  assert.equal(saved.feePolicy?.provider, "Square");
});

test("quick settlement records the displayed balance in cents and preserves the payment permission boundary", async () => {
  const invoice = await document();
  const db = getDatabase();
  const row = db.invoices.find((row) => row.id === invoice.id)!;
  db.customers.find((customer) => customer.id === row.customerId)!.credit = 0;
  row.total = 100.1;
  const path = `/invoices/${row.id}/payments`;
  const request = {
    amount: 100.1,
    method: "Cash",
    fullBalance: true,
    requestId: crypto.randomUUID(),
  };
  const role = {
    id: "收款櫃台",
    name: "收款櫃台",
    createdAt: localDate(),
    permissions: ["Invoices.View", "Invoices.Edit"],
  };
  db.replica.records.roles.push(role);
  db.replica.records.users.find((user) => user.id === "users-1")!.roleId =
    role.id;
  await call(path, "POST", request, 403);
  await call(`/invoices/${row.id}/deposit-request`, "POST", { amount: 1 }, 403);
  role.permissions = ["Invoices.View", "Payments.View", "Payments.Create"];
  await call(path, "POST", { ...request, method: "Online Payment" }, 422);
  await call(
    path,
    "POST",
    { ...request, method: "Account Credit", amount: 100.1 },
    422,
  );
  await call(path, "POST", {
    amount: 99.8,
    method: "Cash",
    requestId: crypto.randomUUID(),
  });
  await call(path, "POST", request, 409);
  const tail = { ...request, amount: 0.3, method: "Check" };
  const [first, replay] = await Promise.all([
    call<Invoice>(path, "POST", tail),
    call<Invoice>(path, "POST", tail),
  ]);
  assert.equal(first.paid, 100.1);
  assert.equal(first.status, "Paid");
  assert.equal(first.version, replay.version);
  const entries = getDatabase().payments.filter(
    (p) => p.invoiceId === invoice.id,
  );
  assert.equal(entries.length, 2);
  assert.equal(entries.find((p) => p.method === "Check")?.amount, 0.3);
  assert.ok(entries.every((p) => p.receiptId));
  await call(path, "POST", { ...tail, method: "Cash" }, 409);
  await call(path, "POST", { ...tail, requestId: crypto.randomUUID() }, 409);
});

test("pending online payments require their bound processor and retain the original fee snapshot", async () => {
  await preferences({
    "integration.Stripe": true,
    primaryProcessor: "Stripe",
    onlineFeeType: "Fixed",
    onlineFeeValue: 60,
    onlineFeePaidByClient: true,
  });
  const invoice = await document();
  const pending = await payment(invoice, {
    method: "Online Payment",
    received: false,
  });
  await preferences({
    "integration.Stripe": false,
    "integration.Square": true,
    primaryProcessor: "Square",
    onlineFeeValue: 100,
  });
  const action = {
    action: "process-online",
    expectedVersion: pending.version,
    requestId: "bound-process",
  };
  await call(`/payments/${pending.id}/actions`, "POST", action, 409);
  await call(`/payments/${pending.id}/receive`, "POST", {}, 422);
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)!.paid,
    0,
  );
  assert.equal(
    getDatabase().payments.find((row) => row.id === pending.id)!.status,
    "Pending",
  );
  await preferences({ "integration.Stripe": true });
  const processed = await call<{ payment: Payment }>(
    `/payments/${pending.id}/actions`,
    "POST",
    action,
  );
  assert.equal(processed.payment.provider, "Stripe");
  assert.equal(processed.payment.processingFee, 60);
  assert.equal(processed.payment.chargedAmount, 660);
  await preferences({ "integration.Stripe": false });
  await call(`/payments/${pending.id}/actions`, "POST", action);
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)!.paid,
    600,
  );
});

test("a pending online payment can explicitly select a connected replacement processor", async () => {
  await preferences({
    "integration.Stripe": true,
    primaryProcessor: "Stripe",
    onlineFeeType: "Fixed",
    onlineFeeValue: 60,
    onlineFeePaidByClient: true,
  });
  const invoice = await document();
  const pending = await payment(invoice, {
    method: "Online Payment",
    received: false,
  });
  await preferences({
    "integration.Stripe": false,
    "integration.Square": true,
    primaryProcessor: "Square",
    onlineFeeValue: 100,
  });
  const body = {
    amount: pending.amount,
    method: pending.method,
    createdAt: pending.createdAt,
    processor: "Square",
    notes: "改由已連線的服務商處理",
    expectedVersion: pending.version,
    requestId: "explicit-reassign",
  };
  const edited = await call<Payment>(`/payments/${pending.id}`, "PATCH", body);
  assert.equal(edited.provider, "Square");
  assert.equal(edited.feePolicy!.provider, "Square");
  assert.equal(edited.processingFee, 100);
  assert.equal(edited.chargedAmount, 700);
  const receipt = (
    await call<{ receipt: PaymentReceipt }>(`/payment-receipts/${edited.id}`)
  ).receipt;
  assert.equal(receipt.entries[0].processingFee, 100);
  assert.equal(receipt.revisions![0].entries[0].processingFee, 60);
  await call(`/payments/${pending.id}`, "PATCH", body);
  await call(`/payments/${pending.id}/actions`, "POST", {
    action: "process-online",
    expectedVersion: edited.version,
    requestId: "new-processor-process",
  });
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)!.paid,
    600,
  );
});

test("POS pairing, creation, financial edits and pending confirmation require the terminal provider", async () => {
  await preferences({ "integration.Square": false });
  await call(
    "/pos/pair",
    "POST",
    {
      name: "櫃台刷卡機",
      provider: "Square",
      merchantId: "DEMO-MERCHANT",
      terminalId: "DEMO-TERMINAL",
      pairingCode: "123456",
    },
    409,
  );
  await preferences({ "integration.Square": true });
  const device = await terminal();
  const invoice = await document();
  const card = await payment(invoice, {
    method: "Card",
    terminalId: device.id,
  });
  await preferences({ "integration.Square": false });
  const count = getDatabase().payments.length;
  await call(
    "/payments/batch",
    "POST",
    {
      allocations: [{ invoiceId: invoice.id, amount: 100 }],
      method: "Card",
      received: true,
      terminalId: device.id,
      createdAt: localDate(),
      requestId: "disconnected-create",
    },
    409,
  );
  assert.equal(getDatabase().payments.length, count);
  await call(
    `/payments/${card.id}`,
    "PATCH",
    {
      amount: 700,
      method: "Card",
      terminalId: device.id,
      createdAt: card.createdAt,
      expectedVersion: card.version,
      requestId: "disconnected-edit",
    },
    409,
  );
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)!.paid,
    600,
  );
  const db = getDatabase();
  const pending: Payment = {
    ...card,
    id: "legacy-pending-pos",
    receiptId: undefined,
    amount: 100,
    status: "Pending",
    version: 1,
    requestId: "legacy-pos",
  };
  db.payments.push(pending);
  saveDatabase(db);
  await call(`/payments/${pending.id}/receive`, "POST", {}, 422);
  assert.equal(
    getDatabase().payments.find((row) => row.id === pending.id)!.status,
    "Pending",
  );
  await preferences({ "integration.Square": true });
  await call(`/payments/${pending.id}/receive`, "POST", {});
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)!.paid,
    700,
  );
});

test("POS fee payer, label, fixed or percentage policy and legacy combined fees are preserved", async () => {
  await preferences({
    "integration.Square": true,
    posFeePercent: 2,
    posFeeFixed: 10,
  });
  const device = await terminal();
  const legacy = paymentFeePolicy(getDatabase(), "Card", device.id);
  assert.equal(feePolicyTotal(legacy, 600), 22);
  assert.equal(legacy.paidByClient, true);
  await preferences({
    posFeeType: "Percent",
    posFeeValue: 2,
    posFeePaidByClient: false,
    posFeeLabel: "刷卡服務費",
    posFeePercent: 2,
    posFeeFixed: 0,
  });
  const invoice = await document();
  const card = await payment(invoice, {
    method: "Card",
    terminalId: device.id,
  });
  assert.equal(card.processingFee, 12);
  assert.equal(card.chargedAmount, 600);
  assert.equal(card.settledAmount, 588);
  assert.equal(card.feePolicy!.label, "刷卡服務費");
  await preferences({
    posFeeType: "Fixed",
    posFeeValue: 30,
    posFeePaidByClient: true,
    posFeeLabel: "刷卡處理費",
    posFeePercent: 0,
    posFeeFixed: 30,
  });
  const fixed = await payment(invoice, {
    amount: 600,
    method: "Card",
    terminalId: device.id,
  });
  assert.equal(fixed.processingFee, 30);
  assert.equal(fixed.chargedAmount, 630);
  const corrected = await call<Payment>(`/payments/${card.id}`, "PATCH", {
    amount: 700,
    method: "Card",
    terminalId: device.id,
    createdAt: card.createdAt,
    expectedVersion: card.version,
    requestId: "preserve-policy",
  });
  assert.equal(corrected.processingFee, 14);
  assert.equal(corrected.chargedAmount, 700);
  assert.equal(corrected.settledAmount, 686);
  assert.equal(corrected.feePolicy!.label, "刷卡服務費");
  const receipt = (
    await call<{ receipt: PaymentReceipt }>(`/payment-receipts/${corrected.id}`)
  ).receipt;
  assert.equal(receipt.entries[0].feeLabel, "刷卡服務費");
});

async function newDraft(kind: DocumentKind, source?: Invoice | WorkOrder) {
  const db = getDatabase();
  const values = source
    ? valuesFromDocument(source)
    : {
        customerId: db.customers[0].id,
        vehicleId: db.vehicles[0].id,
        items: [],
        fields: { title: "採購流程回歸", notes: "繁中備料" },
        taxRate: 0,
        discount: 0,
        otherOverride: 0,
        otherTax: 0,
        couponCode: "",
        answers: [],
        dueDate: localDate(),
        display: "Detailed",
      };
  return call<DocumentDraft>("/document-drafts", "POST", {
    id: crypto.randomUUID(),
    kind,
    documentId: source?.id,
    sourceVersion: source?.version,
    returnPath:
      kind === "WorkOrder"
        ? "/work-orders/"
        : kind === "Estimate"
          ? "/estimates/"
          : "/invoices/",
    values,
  });
}
async function supplierOrder(
  draft: DocumentDraft,
  requestId = crypto.randomUUID(),
) {
  const offer = (
    await call<SupplierOffer[]>("/procurement/search?source=Ebay")
  )[0];
  const body = {
    draftId: draft.id,
    requestId,
    items: [{ id: offer.id, quantity: 1, quotedCost: offer.cost }],
    notes: "維修備料",
  };
  const records = await call<DemoRecord[]>(
    "/procurement/orders",
    "POST",
    body,
    201,
  );
  return { records, body };
}
function commitBody(draft: DocumentDraft) {
  return {
    ...draft.values.fields,
    kind: draft.kind,
    customerId: draft.values.customerId,
    vehicleId: draft.values.vehicleId,
    items: draft.values.items,
    dueAt: draft.values.dueDate,
    taxRate: 0,
    draftId: draft.id,
    expectedDraftVersion: draft.version,
    expectedVersion: draft.sourceVersion,
  };
}
for (const kind of ["WorkOrder", "Invoice", "Estimate"] as const) {
  test(`${kind} binds purchase orders created from an unsaved draft and retries without duplicating`, async () => {
    const draft = await newDraft(kind);
    const { records, body } = await supplierOrder(draft);
    assert.equal(records[0].documentId, "");
    assert.equal(records[0].sourceDraftId, draft.id);
    const line = JSON.parse(String(records[0].items))[0];
    const updated = await call<DocumentDraft>("/document-drafts", "POST", {
      ...draft,
      expectedVersion: draft.version,
      values: {
        ...draft.values,
        items: [
          {
            id: `purchase-${records[0].id}-${line.id}`,
            type: "Part",
            partId: line.partId,
            name: line.name,
            quantity: line.quantity,
            price: 500,
            cost: line.cost,
          },
        ],
      },
    });
    const resource = kind === "WorkOrder" ? "workOrders" : "invoices";
    const saved = await call<Invoice | WorkOrder>(
      `/editor/${resource}`,
      "POST",
      commitBody(updated),
      201,
    );
    const linked = getDatabase().replica.records.accounting.find(
      (row) => row.id === records[0].id,
    )!;
    assert.equal(linked.documentId, saved.id);
    assert.equal(linked.sourceDocumentKind, kind);
    assert.equal(linked.vehicleId, saved.vehicleId);
    assert.equal(linked.workOrderId, kind === "WorkOrder" ? saved.id : "");
    const version = linked.version;
    await call(`/editor/${resource}`, "POST", commitBody(updated));
    await call("/procurement/orders", "POST", body);
    assert.equal(
      getDatabase().replica.records.accounting.filter(
        (row) => row.sourceDraftId === draft.id,
      ).length,
      1,
    );
    assert.equal(
      getDatabase().replica.records.accounting.find(
        (row) => row.id === linked.id,
      )!.version,
      version,
    );
  });
}

test("purchase requests cannot be replayed for another draft and commit preflight is atomic", async () => {
  const draft = await newDraft("WorkOrder");
  const { records, body } = await supplierOrder(draft);
  const another = await newDraft("WorkOrder");
  await call(
    "/procurement/orders",
    "POST",
    { ...body, draftId: another.id },
    409,
  );
  const db = getDatabase();
  const purchase = db.replica.records.accounting.find(
    (row) => row.id === records[0].id,
  )!;
  purchase.documentId = "another-document";
  saveDatabase(db);
  const count = db.workOrders.length;
  const request = {
    ...commitBody(draft),
    items: [
      {
        id: "manual-labor",
        name: "煞車檢查",
        type: "Labor",
        quantity: 1,
        price: 1000,
      },
    ],
  };
  await call("/editor/workOrders", "POST", request, 409);
  assert.equal(getDatabase().workOrders.length, count);
  assert.equal(
    getDatabase().replica.documentDrafts!.find((row) => row.id === draft.id)!
      .status,
    "Editing",
  );
});

test("timesheet note-only edits preserve precise timestamps and duration", async () => {
  const employee = getDatabase().replica.records.employees.find(
    (row) => row.active,
  )!;
  const sheet = await call<DemoRecord>(
    "/records/timeEntries",
    "POST",
    {
      employeeId: employee.id,
      activity: "煞車與底盤檢查",
      startedAt: "2026-11-17T01:00:59.321Z",
      endedAt: "2026-11-17T02:00:01.987Z",
      status: "Stopped",
      notes: "原始備註",
    },
    201,
  );
  assert.equal(sheet.hours, 0.98);
  const updated = await call<DemoRecord>(
    `/records/timeEntries/${sheet.id}`,
    "PATCH",
    {
      ...sheet,
      startedAt: timeInputValue(String(sheet.startedAt)),
      endedAt: timeInputValue(String(sheet.endedAt)),
      notes: "僅修正備註",
      expectedVersion: sheet.version,
    },
  );
  assert.equal(updated.startedAt, sheet.startedAt);
  assert.equal(updated.endedAt, sheet.endedAt);
  assert.equal(updated.hours, sheet.hours);
  const adjusted = await call<DemoRecord>(
    `/records/timeEntries/${sheet.id}`,
    "PATCH",
    {
      ...updated,
      endedAt: timeInputValue("2026-11-17T02:30:59.321Z"),
      expectedVersion: updated.version,
    },
  );
  assert.equal(adjusted.hours, 1.5);
});

test("the single-invoice payment entry binds pending online fees and rejects disconnected received payments", async () => {
  await preferences({
    "integration.Stripe": true,
    primaryProcessor: "Stripe",
    onlineFeeType: "Fixed",
    onlineFeeValue: 60,
    onlineFeePaidByClient: false,
  });
  const invoice = await document();
  const pendingInvoice = await call<Invoice>(
    `/invoices/${invoice.id}/payments`,
    "POST",
    {
      amount: 500,
      method: "Online Payment",
      received: false,
      createdAt: localDate(),
      notes: "等待車主付款",
      requestId: "single-pending",
    },
  );
  assert.equal(pendingInvoice.paid, 0);
  const pending = getDatabase().payments.find(
    (row) => row.requestId === "single-pending",
  )!;
  assert.equal(pending.version, 1);
  assert.equal(pending.provider, "Stripe");
  assert.equal(pending.feePolicy!.fixed, 60);
  assert.equal(pending.processingFee, 60);
  assert.equal(pending.chargedAmount, 500);
  assert.equal(pending.settledAmount, 440);
  await preferences({ "integration.Stripe": false });
  const count = getDatabase().payments.length;
  const version = getDatabase().invoices.find(
    (row) => row.id === invoice.id,
  )!.version;
  await call(
    `/invoices/${invoice.id}/payments`,
    "POST",
    { amount: 200, method: "Online Payment", requestId: "single-disconnected" },
    409,
  );
  await call(`/payments/${pending.id}/receive`, "POST", {}, 422);
  assert.equal(getDatabase().payments.length, count);
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)!.version,
    version,
  );
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)!.paid,
    0,
  );
  await preferences({ "integration.Stripe": true, onlineFeeValue: 100 });
  await call(`/payments/${pending.id}/receive`, "POST", {});
  assert.equal(
    getDatabase().payments.find((row) => row.id === pending.id)!.processingFee,
    60,
  );
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)!.paid,
    500,
  );
  await call(`/invoices/${invoice.id}/payments`, "POST", {
    amount: 500,
    method: "Online Payment",
    received: false,
    requestId: "single-pending",
  });
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)!.paid,
    500,
  );
});

test("the single-invoice POS entry applies the saved fee policy and rejects disconnected terminals", async () => {
  await preferences({
    "integration.Square": true,
    posFeeType: "Fixed",
    posFeeValue: 30,
    posFeePaidByClient: true,
    posFeeLabel: "刷卡處理費",
  });
  const device = await terminal();
  const invoice = await document();
  const result = await call<Invoice>(
    `/invoices/${invoice.id}/payments`,
    "POST",
    {
      amount: 400,
      method: "Card",
      terminalId: device.id,
      cardLast4: "1234",
      cardBrand: "Visa",
      requestId: "single-pos",
    },
  );
  assert.equal(result.paid, 400);
  const saved = getDatabase().payments.find(
    (row) => row.requestId === "single-pos",
  )!;
  assert.equal(saved.cardLast4, "1234");
  assert.equal(saved.feePolicy!.label, "刷卡處理費");
  assert.equal(saved.chargedAmount, 430);
  await preferences({ "integration.Square": false });
  await call(
    `/invoices/${invoice.id}/payments`,
    "POST",
    {
      amount: 400,
      method: "Card",
      terminalId: device.id,
      requestId: "single-pos-disconnected",
    },
    409,
  );
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)!.paid,
    400,
  );
});

test("running timesheet note edits retain the running state and empty time out", async () => {
  const employee = getDatabase().replica.records.employees.find(
    (row) => row.active,
  )!;
  const running = await call<DemoRecord>(
    "/time-tracking/clock-in",
    "POST",
    {
      employeeId: employee.id,
      activity: "煞車與底盤檢查",
      requestId: "running-note",
    },
    201,
  );
  const saved = await call<DemoRecord>(
    `/records/timeEntries/${running.id}`,
    "PATCH",
    {
      ...running,
      startedAt: timeInputValue(String(running.startedAt)),
      endedAt: "",
      notes: "計時中的維修備註",
      expectedVersion: running.version,
    },
  );
  assert.equal(saved.startedAt, running.startedAt);
  assert.equal(saved.endedAt, "");
  assert.equal(saved.status, "Running");
  assert.equal(saved.hours, running.hours);
});
