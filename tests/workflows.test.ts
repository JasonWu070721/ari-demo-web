import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { setupServer } from "msw/node";
import { handlers } from "../mocks/handlers";
import {
  getDatabase,
  initializeDatabase,
  resetDatabase,
} from "../mocks/database";
import { localDate, orderTotal, shiftDate } from "../lib/format";
import { discountAmount, packageItems } from "../lib/document-pricing";
import { valuesFromDocument } from "../lib/document-recovery";
import { receiptContext } from "../lib/payment-receipts";
import type { Invoice, Payment } from "../lib/types";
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
async function document(
  kind = "Invoice",
  overrides: Record<string, unknown> = {},
  expected = 201,
) {
  const db = getDatabase();
  return call<Invoice>(
    `/editor/${kind === "WorkOrder" ? "workOrders" : "invoices"}`,
    "POST",
    {
      kind,
      customerId: db.customers[0].id,
      vehicleId: db.vehicles[0].id,
      title: "繁中功能回歸驗證",
      dueAt: localDate(),
      taxRate: 0,
      other: 0,
      items: [
        {
          id: "labor-check",
          name: "行車安全檢查",
          type: "Labor",
          quantity: 1,
          price: 1000,
          cost: 300,
        },
      ],
      ...overrides,
    },
    expected,
  );
}
async function draftFor(invoice: Invoice) {
  return call<DocumentDraft>("/document-drafts", "POST", {
    id: crypto.randomUUID(),
    kind: invoice.kind,
    documentId: invoice.id,
    sourceVersion: invoice.version || 1,
    returnPath: "/invoices/",
    values: {
      ...valuesFromDocument(invoice),
      fields: {
        ...valuesFromDocument(invoice).fields,
        title: "草稿保留的維修說明",
      },
    },
  });
}
function draftBody(draft: DocumentDraft) {
  return {
    ...draft.values.fields,
    customerId: draft.values.customerId,
    vehicleId: draft.values.vehicleId,
    items: draft.values.items,
    taxRate: draft.values.taxRate,
    discount: draft.values.discount,
    discountRule: draft.values.discountRule,
    other: draft.values.otherOverride || 0,
    otherTax: draft.values.otherTax,
    couponCode: draft.values.couponCode,
    disclosureAnswers: draft.values.answers,
    inspectionIds: draft.values.inspectionIds,
    dueAt: draft.values.dueDate,
    kind: draft.kind,
    expectedVersion: draft.sourceVersion,
    draftId: draft.id,
    expectedDraftVersion: draft.version,
  };
}
async function receive(
  invoice: Invoice,
  overrides: Record<string, unknown> = {},
) {
  return call<Payment[]>(
    "/payments/batch",
    "POST",
    {
      allocations: [{ invoiceId: invoice.id, amount: 100 }],
      method: "Cash",
      received: true,
      createdAt: localDate(),
      requestId: crypto.randomUUID(),
      ...overrides,
    },
    201,
  );
}

test("batch payments preserve manual status and update revisions", async () => {
  let invoice = await document();
  invoice = await call<Invoice>(`/invoices/${invoice.id}/status`, "POST", {
    status: "Warranty",
    expectedVersion: invoice.version || 1,
    requestId: crypto.randomUUID(),
  });
  const history = invoice.statusHistory?.length;
  await receive(invoice);
  const updated = getDatabase().invoices.find((row) => row.id === invoice.id)!;
  assert.equal(updated.status, "Warranty");
  assert.equal(updated.paid, 100);
  assert.equal(updated.version, (invoice.version || 1) + 1);
  assert.equal(updated.statusHistory?.length, history);
  for (const status of ["Voided", "Written Off", "Refunded"]) {
    await call(`/invoices/${invoice.id}/status`, "POST", {
      status,
      expectedVersion: updated.version,
      requestId: crypto.randomUUID(),
    });
    const count = getDatabase().payments.length;
    await call(
      "/payments/batch",
      "POST",
      {
        allocations: [{ invoiceId: invoice.id, amount: 100 }],
        method: "Cash",
        received: true,
        requestId: crypto.randomUUID(),
      },
      422,
    );
    assert.equal(getDatabase().payments.length, count);
    assert.equal(updated.paid, 100);
  }
});
test("concurrent payments and retries keep one transaction and receipt", async () => {
  const invoice = await document();
  const body = {
    allocations: [{ invoiceId: invoice.id, amount: 800 }],
    method: "Cash",
    received: true,
    requestId: "same-payment",
  };
  const responses = await Promise.all([
    fetch("http://demo.test/api/v1/payments/batch", {
      method: "POST",
      headers: { "content-type": "application/json", "x-demo-session": token },
      body: JSON.stringify(body),
    }),
    fetch("http://demo.test/api/v1/payments/batch", {
      method: "POST",
      headers: { "content-type": "application/json", "x-demo-session": token },
      body: JSON.stringify(body),
    }),
  ]);
  assert.deepEqual(responses.map((row) => row.status).sort(), [200, 201]);
  const rows = getDatabase().payments.filter(
    (row) => row.requestId === body.requestId,
  );
  assert.equal(rows.length, 1);
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)?.paid,
    800,
  );
  assert.equal(
    getDatabase().replica.paymentReceipts?.filter((row) =>
      row.entries.some((entry) => entry.paymentId === rows[0].id),
    ).length,
    1,
  );
});
test("direct payment, pending confirmation and refunds revise the same invoice", async () => {
  const invoice = await document();
  const initialVersion = invoice.version || 1;
  await call<Invoice>(`/invoices/${invoice.id}/payments`, "POST", {
    amount: 200,
    method: "Cash",
    received: false,
    requestId: "pending",
  });
  const pending = getDatabase().payments.find(
    (row) => row.requestId === "pending",
  )!;
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)?.version,
    invoice.version,
  );
  await call(`/payments/${pending.id}/receive`, "POST", {});
  assert.equal(
    getDatabase().invoices.find((row) => row.id === invoice.id)?.version,
    initialVersion + 1,
  );
  await call(`/payments/${pending.id}/transaction`, "POST", {
    action: "Refund",
    amount: 50,
    reason: "車主調整保養項目",
    requestId: "refund-once",
  });
  const updated = getDatabase().invoices.find((row) => row.id === invoice.id)!;
  assert.equal(updated.paid, 150);
  assert.equal(updated.version, initialVersion + 2);
  await call(`/payments/${pending.id}/transaction`, "POST", {
    action: "Refund",
    amount: 50,
    reason: "車主調整保養項目",
    requestId: "refund-once",
  });
  assert.equal(updated.version, initialVersion + 2);
});
test("percentage discounts recalculate and legacy fixed discounts remain fixed", async () => {
  const invoice = await document("Invoice", {
    discountRule: { type: "Percentage", source: "Manual", value: 10 },
  });
  assert.equal(invoice.discount, 100);
  const updated = await call<Invoice>(
    `/editor/invoices/${invoice.id}`,
    "PATCH",
    {
      expectedVersion: invoice.version || 1,
      items: [{ ...invoice.items[0], quantity: 2 }],
    },
  );
  assert.equal(updated.discount, 200);
  assert.equal(updated.total, 1800);
  const legacy = await document("Invoice", { discount: 100 });
  const fixed = await call<Invoice>(`/editor/invoices/${legacy.id}`, "PATCH", {
    items: [{ ...legacy.items[0], quantity: 2 }],
  });
  assert.equal(fixed.discount, 100);
  assert.throws(() =>
    discountAmount(invoice.items, {
      type: "Percentage",
      source: "Manual",
      value: 101,
    }),
  );
  await document(
    "Invoice",
    { discountRule: { type: "Percentage", source: "Manual", value: -1 } },
    422,
  );
});
test("expired coupon snapshots support ordinary document edits", async () => {
  const coupon = getDatabase().replica.records.coupons.find(
    (row) => row.type === "Percentage",
  )!;
  const invoice = await document("Invoice", {
    couponCode: coupon.code,
    discountRule: {
      type: "Percentage",
      source: "Coupon",
      value: Number(coupon.value),
    },
  });
  coupon.active = false;
  coupon.expiresAt = shiftDate(localDate(), -1);
  const updated = await call<Invoice>(
    `/editor/invoices/${invoice.id}`,
    "PATCH",
    { notes: "保留原優惠條件，補充施工說明" },
  );
  assert.equal(updated.discount, invoice.discount);
  assert.deepEqual(updated.discountRule, invoice.discountRule);
  await document("Invoice", { couponCode: coupon.code }, 422);
});
test("package allocation matches package price and preserves cost and tax", async () => {
  const db = getDatabase(),
    bundle = db.replica.records.packages[0];
  bundle.price = 999;
  const items = packageItems(db, bundle.id, db.customers[0].id);
  assert.equal(orderTotal(items), 999);
  assert.ok(
    items.every(
      (row) => row.packageName === bundle.name && row.packagePrice === 999,
    ),
  );
  assert.ok(items.some((row) => Number(row.cost) > 0));
  const invoice = await document("Invoice", { items });
  assert.equal(orderTotal(invoice.items), 999);
  assert.equal(invoice.items[0].packageId, bundle.id);
  bundle.price = 0.01;
  assert.equal(
    orderTotal(packageItems(db, bundle.id, db.customers[0].id)),
    0.01,
  );
});
test("document settings persist dates, PO, lifecycle overrides and unique numbers", async () => {
  const created = await document("WorkOrder", {
    number: "wo-2026-8001",
    poNumber: "採購-測試-001",
    invoiceDate: "2026-01-05",
    orderDate: "2026-01-04",
    scheduledDate: "2026-01-06",
    createdAt: "2026-01-03T09:00",
  });
  const updated = await call<Record<string, unknown>>(
    `/editor/workOrders/${created.id}`,
    "PATCH",
    {
      status: "In progress",
      wipAt: "2026-01-04T10:30",
      expectedVersion: created.version,
    },
  );
  assert.equal(updated.wipAt, "2026-01-04T10:30");
  assert.equal(updated.poNumber, "採購-測試-001");
  assert.equal(updated.invoiceDate, "2026-01-05");
  const automatic = await document("WorkOrder");
  assert.notEqual(automatic.number.toLowerCase(), created.number.toLowerCase());
  await call(
    `/editor/workOrders/${created.id}`,
    "PATCH",
    { invoiceDate: "2026-02-31" },
    422,
  );
  await call(
    `/editor/workOrders/${automatic.id}`,
    "PATCH",
    { number: created.number.toUpperCase() },
    422,
  );
});
test("draft conflict rebase, replay and final commit preserve edits", async () => {
  const invoice = await document();
  let draft = await draftFor(invoice);
  const latest = await call<Invoice>(
    `/editor/invoices/${invoice.id}`,
    "PATCH",
    { title: "另一視窗最新內容", expectedVersion: invoice.version || 1 },
  );
  await call(`/editor/invoices/${invoice.id}`, "PATCH", draftBody(draft), 409);
  const body = {
    action: "rebase",
    expectedVersion: draft.version,
    expectedDocumentVersion: latest.version,
    values: draft.values,
    requestId: "rebase-once",
  };
  draft = await call<DocumentDraft>(
    `/document-drafts/${draft.id}/recover`,
    "POST",
    body,
  );
  const repeated = await call<DocumentDraft>(
    `/document-drafts/${draft.id}/recover`,
    "POST",
    body,
  );
  assert.equal(repeated.version, draft.version);
  assert.equal(draft.sourceVersion, latest.version);
  const saved = await call<Invoice>(
    `/editor/invoices/${invoice.id}`,
    "PATCH",
    draftBody(draft),
  );
  assert.equal(saved.title, "草稿保留的維修說明");
  assert.equal(
    (
      await call<Invoice>(
        `/editor/invoices/${invoice.id}`,
        "PATCH",
        draftBody(draft),
      )
    ).id,
    saved.id,
  );
});
test("stale recovery comparison rejects atomically and load latest refreshes values", async () => {
  const invoice = await document();
  const draft = await draftFor(invoice);
  const latest = await call<Invoice>(
    `/editor/invoices/${invoice.id}`,
    "PATCH",
    { title: "最新版施工內容" },
  );
  await call(
    `/document-drafts/${draft.id}/recover`,
    "POST",
    {
      action: "rebase",
      expectedVersion: draft.version,
      expectedDocumentVersion: invoice.version || 1,
      values: draft.values,
      requestId: "stale",
    },
    409,
  );
  assert.equal(
    (await call<DocumentDraft>(`/document-drafts/${draft.id}`)).version,
    draft.version,
  );
  const loaded = await call<DocumentDraft>(
    `/document-drafts/${draft.id}/recover`,
    "POST",
    {
      action: "reload",
      expectedVersion: draft.version,
      expectedDocumentVersion: latest.version,
      values: draft.values,
      requestId: "reload",
    },
  );
  assert.equal(loaded.values.fields.title, "最新版施工內容");
  assert.equal(loaded.sourceVersion, latest.version);
});
test("deleted originals can be copied and saved once", async () => {
  const invoice = await document();
  const draft = await draftFor(invoice);
  await call("/delete-records", "POST", {
    resource: "invoices",
    ids: [invoice.id],
  });
  const info = await call<{ document: unknown }>(
    `/document-drafts/${draft.id}/recovery`,
  );
  assert.equal(info.document, null);
  const body = {
    action: "copy",
    expectedVersion: draft.version,
    values: draft.values,
    requestId: "copy-once",
  };
  const copied = await call<DocumentDraft>(
    `/document-drafts/${draft.id}/recover`,
    "POST",
    body,
  );
  assert.equal(copied.documentId, undefined);
  assert.equal(copied.values.fields.number, "");
  assert.equal(
    (
      await call<DocumentDraft>(
        `/document-drafts/${draft.id}/recover`,
        "POST",
        body,
      )
    ).id,
    copied.id,
  );
  const saved = await call<Invoice>(
    "/editor/invoices",
    "POST",
    draftBody(copied),
    201,
  );
  assert.notEqual(saved.id, invoice.id);
  assert.equal(
    (await call<Invoice>("/editor/invoices", "POST", draftBody(copied))).id,
    saved.id,
  );
});
test("multi-invoice receipts retain snapshots and reflect refunds", async () => {
  const first = await document(),
    second = await document();
  const rows = await receive(first, {
    allocations: [
      { invoiceId: first.id, amount: 200 },
      { invoiceId: second.id, amount: 300 },
    ],
  });
  assert.equal(rows[0].receiptId, rows[1].receiptId);
  const receipt = getDatabase().replica.paymentReceipts!.find(
    (row) => row.id === rows[0].receiptId,
  )!;
  assert.equal(receipt.entries.length, 2);
  const oldName = receipt.customer.name;
  await call(`/editor/customers/${first.customerId}`, "PATCH", {
    name: "已更新的車主姓名",
  });
  await call("/preferences", "PATCH", { currency: "USD" });
  assert.equal(receipt.customer.name, oldName);
  assert.equal(receipt.currency, "TWD");
  await call(`/payments/${rows[0].id}/transaction`, "POST", {
    action: "Refund",
    amount: 50,
    reason: "車主退款測試",
    requestId: "receipt-refund",
  });
  const context = receiptContext(getDatabase(), receipt.id);
  assert.equal(context.values["receipt.Amount"], 500);
  assert.equal(context.values["receipt.NetAmount"], 450);
  assert.equal(context.values["receipt.RefundedAmount"], 50);
  const response = await call<{
    receipt: { id: string };
    export: { rows: unknown[] };
  }>(`/payment-receipts/${rows[0].id}`);
  assert.equal(response.receipt.id, receipt.id);
  assert.equal(response.export.rows.length, 2);
});
test("invoice authorization follows persisted kind and recovery hides restricted originals", async () => {
  const invoice = await document(),
    estimate = await document("Estimate");
  const db = getDatabase(),
    user = db.replica.records.users.find((row) => row.id === "users-2")!,
    role = db.replica.records.roles.find((row) => row.id === user.roleId)!;
  role.permissions = ["Estimates.View", "Estimates.Edit", "Estimates.Create"];
  token = (
    await call<{ token: string }>("/session/login", "POST", {
      userId: "users-2",
      pin: "5678",
    })
  ).token;
  await call(
    `/editor/invoices/${invoice.id}`,
    "PATCH",
    { kind: "Estimate", notes: "越權修改" },
    403,
  );
  const draft = await draftFor(estimate);
  const ownerToken = (
    await call<{ token: string }>("/session/login", "POST", {
      userId: "users-1",
      pin: "1234",
    })
  ).token;
  const restricted = token;
  token = ownerToken;
  await call(`/invoices/${estimate.id}/convert`, "POST", {});
  token = restricted;
  const info = await call<{ document: unknown; documentVersion: unknown }>(
    `/document-drafts/${draft.id}/recovery`,
  );
  assert.equal(info.document, null);
  assert.equal(info.documentVersion, null);
  await call(
    `/document-drafts/${draft.id}/recover`,
    "POST",
    {
      action: "reload",
      expectedVersion: draft.version,
      expectedDocumentVersion: 2,
      requestId: "denied-reload",
      values: draft.values,
    },
    403,
  );
});

test("converted estimates keep due dates and allow stale editor recovery", async () => {
  const dueAt = shiftDate(localDate(), 30);
  const estimate = await document("Estimate", { dueAt });
  const draft = await draftFor(estimate);
  const converted = await call<Invoice>(
    `/invoices/${estimate.id}/convert`,
    "POST",
    {},
  );
  assert.equal(converted.dueAt, dueAt);
  const retained = await call<DocumentDraft>("/document-drafts", "POST", {
    ...draft,
    expectedVersion: draft.version,
    values: {
      ...draft.values,
      fields: { ...draft.values.fields, notes: "轉換後仍保留的草稿" },
    },
  });
  const recovered = await call<DocumentDraft>(
    `/document-drafts/${draft.id}/recover`,
    "POST",
    {
      action: "rebase",
      expectedVersion: retained.version,
      expectedDocumentVersion: converted.version,
      requestId: "converted-estimate-rebase",
      values: retained.values,
    },
  );
  assert.equal(recovered.kind, "Invoice");
  assert.equal(recovered.values.fields.notes, "轉換後仍保留的草稿");
});

test("saved draft recovery preserves subsequent edits and the committed draft", async () => {
  const invoice = await document();
  const draft = await draftFor(invoice);
  const saved = await call<Invoice>(
    `/editor/invoices/${invoice.id}`,
    "PATCH",
    draftBody(draft),
  );
  const committedDraft = getDatabase().replica.documentDrafts!.find(
    (row) => row.id === draft.id,
  )!;
  assert.equal(committedDraft.status, "Saved");
  const values = {
    ...draft.values,
    fields: { ...draft.values.fields, notes: "重試時追加的備註" },
  };
  const body = {
    action: "rebase",
    expectedVersion: committedDraft.version,
    expectedDocumentVersion: saved.version,
    requestId: "saved-draft-rebase",
    values,
  };
  const recovered = await call<DocumentDraft>(
    `/document-drafts/${draft.id}/recover`,
    "POST",
    body,
  );
  assert.notEqual(recovered.id, draft.id);
  assert.equal(recovered.documentId, invoice.id);
  assert.equal(recovered.status, "Editing");
  assert.equal(recovered.values.fields.number, saved.number);
  assert.equal(committedDraft.status, "Saved");
  assert.equal(
    (
      await call<DocumentDraft>(
        `/document-drafts/${draft.id}/recover`,
        "POST",
        body,
      )
    ).id,
    recovered.id,
  );
  const updated = await call<Invoice>(
    `/editor/invoices/${invoice.id}`,
    "PATCH",
    draftBody(recovered),
  );
  assert.equal(updated.notes, "重試時追加的備註");
});

test("draft copies preserve other-charge tax and accept an explicit document type", async () => {
  const invoice = await document("Invoice", { other: 100, otherTax: 5 });
  const draft = await draftFor(invoice);
  assert.equal(draft.values.otherTax, 5);
  const copied = await call<DocumentDraft>(
    `/document-drafts/${draft.id}/recover`,
    "POST",
    {
      action: "copy",
      kind: "Estimate",
      expectedVersion: draft.version,
      requestId: "copy-other-tax",
      values: draft.values,
    },
  );
  assert.equal(copied.kind, "Estimate");
  const saved = await call<Invoice>(
    "/editor/invoices",
    "POST",
    draftBody(copied),
    201,
  );
  assert.equal(saved.otherTax, 5);
  assert.equal(saved.total, invoice.total);
});

test("payment deletion and restoration use only active receipt dates", async () => {
  const invoice = await document();
  const older = (
    await receive(invoice, { createdAt: shiftDate(localDate(), -5) })
  )[0];
  const newer = (await receive(invoice))[0];
  const db = getDatabase();
  const current = db.invoices.find((row) => row.id === invoice.id)!;
  await call("/delete-records", "POST", {
    resource: "payments",
    ids: [older.id],
  });
  const olderTrash = db.replica.trash.find(
    (row) => row.record.id === older.id,
  )!;
  await call(`/trash/${olderTrash.id}/restore`, "POST", {});
  assert.equal(current.paidAt, newer.createdAt);
  await call(`/payments/${newer.id}/transaction`, "POST", {
    action: "Refund",
    amount: newer.amount,
    reason: "全額退款",
    requestId: "refund-latest-date",
  });
  assert.equal(current.paidAt, older.createdAt);
  await call(`/payments/${older.id}/transaction`, "POST", {
    action: "Void",
    reason: "交易取消",
    requestId: "void-older-date",
  });
  assert.equal(current.paid, 0);
  assert.equal(current.paidAt, undefined);
  await call("/delete-records", "POST", {
    resource: "payments",
    ids: [newer.id],
  });
  const newerTrash = db.replica.trash.find(
    (row) => row.record.id === newer.id,
  )!;
  await call(`/trash/${newerTrash.id}/restore`, "POST", {});
  assert.equal(current.paidAt, undefined);
});

test("pending payments cannot be restored after their invoice was removed", async () => {
  const invoice = await document();
  const payment = (await receive(invoice, { received: false }))[0];
  await call("/delete-records", "POST", {
    resource: "payments",
    ids: [payment.id],
  });
  const trash = getDatabase().replica.trash.find(
    (row) => row.record.id === payment.id,
  )!;
  await call("/delete-records", "POST", {
    resource: "invoices",
    ids: [invoice.id],
  });
  await call(`/trash/${trash.id}/restore`, "POST", {}, 404);
  assert.ok(!getDatabase().payments.some((row) => row.id === payment.id));
});

test("receipt rendering keeps Payments permissions on public requests", async () => {
  const invoice = await document();
  const payment = (await receive(invoice))[0];
  const response = await fetch("http://demo.test/api/v1/templates/render", {
    method: "POST",
    headers: { "content-type": "application/json", "x-demo-public": "true" },
    body: JSON.stringify({
      target: { kind: "Payment", id: payment.receiptId },
    }),
  });
  assert.equal(response.status, 403);
});
