import { canReceivePayment } from "@/lib/payments";
import { recordInvoicePaymentChange } from "@/lib/invoice-status";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { localDate } from "@/lib/format";
import type { DemoRecord } from "@/lib/replica";
import { roundMoney } from "@/lib/payments";

const base = "*/api/v1/financing";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
function event(record: DemoRecord, label: string) {
  let history: { date: string; label: string }[] = [];
  try {
    history = JSON.parse(String(record.history || "[]"));
  } catch {
    /* Legacy applications have no timeline. */
  }
  record.history = JSON.stringify([
    ...history,
    { date: new Date().toISOString(), label },
  ]);
}
export function financingAction(
  record: DemoRecord,
  action: string,
  requestId: string,
) {
  const db = getDatabase(),
    merchant = db.replica.merchant!;
  if (record.lastRequestId === requestId) return record;
  if (
    ["send", "submit", "approve"].includes(action) &&
    !["Approved", "Funded"].includes(String(record.status))
  ) {
    if (
      merchant.status !== "Approved" ||
      !merchant.transactionsEnabled ||
      !db.replica.preferences["integration.Wisetack"]
    )
      throw new Error(
        "Complete the mock merchant signup before sending applications.",
      );
    if (
      !Number.isFinite(Number(record.amount)) ||
      Number(record.amount) <= 0 ||
      roundMoney(Number(record.amount)) !== Number(record.amount)
    )
      throw new Error("Enter a valid amount with up to two decimal places.");
    if (
      String(record.currency) !==
      String(db.replica.preferences.currency || "TWD")
    )
      throw new Error(
        "The workspace currency changed. Create a new financing application.",
      );
  }
  if (action === "send" || action === "submit") {
    if (
      ["Pending", "Approved", "Funded", "Declined", "Cancelled"].includes(
        String(record.status),
      )
    )
      return record;
    if (
      merchant.status !== "Approved" ||
      !merchant.transactionsEnabled ||
      !db.replica.preferences["integration.Wisetack"]
    )
      throw new Error(
        "Complete the mock merchant signup before sending applications.",
      );
    if (!/^[+0-9 ()-]{8,22}$/.test(String(record.phone || "")))
      throw new Error("Enter a valid customer phone number.");
    if (
      Number(record.amount) < Number(record.minimum) ||
      Number(record.amount) > Number(record.maximum)
    )
      throw new Error("The amount is outside the financing limits.");
    if (record.kind === "Transaction") {
      const invoice = db.invoices.find((row) => row.id === record.invoiceId);
      if (
        !invoice ||
        invoice.customerId !== record.customerId ||
        !canReceivePayment(invoice) ||
        Number(record.amount) > roundMoney(invoice.total - invoice.paid)
      )
        throw new Error(
          "The invoice balance has changed. Cancel this application and create a new one.",
        );
    }
    record.transactionsEnabled = true;
    record.status = "Pending";
    record.sentAt = new Date().toISOString();
    event(record, "模擬申請已傳送至車主手機");
  } else if (action === "approve") {
    if (["Approved", "Funded"].includes(String(record.status))) return record;
    if (record.status !== "Pending")
      throw new Error("Send this application before simulating a decision.");
    if (record.kind === "Transaction") {
      const invoice = db.invoices.find(
        (row) =>
          row.id === record.invoiceId &&
          row.kind === "Invoice" &&
          row.customerId === record.customerId,
      );
      if (
        !invoice ||
        !canReceivePayment(invoice) ||
        Number(record.amount) > roundMoney(invoice.total - invoice.paid)
      )
        throw new Error(
          "The invoice balance has changed. Cancel this application and create a new one.",
        );
      const paymentId = `payment-${crypto.randomUUID()}`;
      db.payments.unshift({
        id: paymentId,
        invoiceId: invoice.id,
        amount: Number(record.amount),
        method: "Consumer Financing",
        createdAt: localDate(),
        status: "Received",
        provider: "Wisetack Demo",
        requestId: `financing-${record.id}`,
        transactionId: `DEMO-LOAN-${record.id}`,
        notes: "示範分期審核通過並入帳。",
      });
      invoice.paid = roundMoney(invoice.paid + Number(record.amount));
      recordInvoicePaymentChange(invoice);
      invoice.paidAt = localDate();
      record.paymentId = paymentId;
      record.status = "Funded";
      event(record, "模擬分期款項已入帳，發票餘額已更新");
    } else {
      record.status = "Approved";
      event(record, "示範預審通過，保留核准額度供估價參考");
    }
    record.approvedAt = new Date().toISOString();
  } else if (action === "decline") {
    if (record.status !== "Pending")
      throw new Error("Send this application before simulating a decision.");
    record.status = "Declined";
    event(record, "示範審核結果未通過");
  } else if (action === "cancel") {
    if (record.status === "Funded")
      throw new Error("Manage a funded application's payment from Payments.");
    if (record.status === "Cancelled") return record;
    record.status = "Cancelled";
    event(record, "示範申請已取消");
  } else throw new Error("Action unavailable.");
  record.lastRequestId = requestId;
  record.version = Number(record.version || 0) + 1;
  saveDatabase(db);
  return record;
}
export const financingHandlers = [
  http.post(`${base}/merchant/:action`, async ({ params, request }) => {
    const db = getDatabase(),
      merchant = db.replica.merchant!,
      action = String(params.action);
    const body = (await request.json()) as {
      expectedVersion: number;
      outcome?: string;
    };
    if (merchant.version !== body.expectedVersion)
      return fail("Merchant setup changed. Refresh before continuing.", 409);
    if (
      action === "start" &&
      ["Not started", "Declined"].includes(merchant.status)
    )
      merchant.status = "Signup initiated";
    else if (
      action === "continue" &&
      ["Signup initiated", "Merchant received"].includes(merchant.status)
    ) {
      merchant.status = "Under review";
      merchant.merchantId = "DEMO-WISETACK-TW";
    } else if (
      action === "review" &&
      merchant.status === "Under review" &&
      ["Approved", "Declined"].includes(body.outcome || "")
    ) {
      merchant.status = body.outcome!;
      merchant.transactionsEnabled = body.outcome === "Approved";
      db.replica.preferences["integration.Wisetack"] =
        merchant.transactionsEnabled;
    } else return fail("Choose the next available signup step.");
    merchant.version++;
    merchant.updatedAt = new Date().toISOString();
    saveDatabase(db);
    return HttpResponse.json(merchant);
  }),
  http.post(`${base}/applications`, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    const db = getDatabase(),
      merchant = db.replica.merchant!;
    if (typeof body.requestId !== "string" || !body.requestId)
      return fail("A request identifier is required.");
    const previous = db.replica.records.financing.find(
      (row) => row.createRequestId === body.requestId,
    );
    if (previous) return HttpResponse.json(previous);
    const customer = db.customers.find((row) => row.id === body.customerId),
      kind = body.kind;
    const amount = Number(body.amount),
      invoice = db.invoices.find((row) => row.id === body.invoiceId);
    if (
      !customer ||
      !["Transaction", "Prequalification"].includes(String(kind)) ||
      !Number.isFinite(amount) ||
      roundMoney(amount) !== amount ||
      amount < merchant.minimum ||
      amount > merchant.maximum
    )
      return fail(
        "Choose a customer and an amount within the financing limits.",
      );
    if (
      body.invoiceId &&
      (!invoice ||
        invoice.customerId !== customer.id ||
        (kind === "Transaction" &&
          (!canReceivePayment(invoice) ||
            amount > roundMoney(invoice.total - invoice.paid))))
    )
      return fail("Select a matching document with sufficient balance.");
    if (kind === "Transaction" && !invoice)
      return fail("Choose an invoice for this financing transaction.");
    const record: DemoRecord = {
      id: `financing-${crypto.randomUUID()}`,
      createdAt: new Date().toISOString(),
      customerId: customer.id,
      invoiceId: String(body.invoiceId || ""),
      workOrderId: invoice?.workOrderId || "",
      kind: String(kind),
      amount,
      minimum: merchant.minimum,
      maximum: merchant.maximum,
      currency: String(db.replica.preferences.currency || "TWD"),
      phone: String(body.phone || customer.phone),
      notes: String(body.notes || ""),
      status: "Draft",
      transactionsEnabled: merchant.transactionsEnabled,
      version: 1,
      termMonths: Number(body.termMonths || 12),
      createRequestId: body.requestId,
      history: "[]",
    };
    if (![3, 6, 12].includes(Number(record.termMonths)))
      return fail("Choose a sample repayment term.");
    event(record, "已建立示範分期申請草稿");
    db.replica.records.financing.unshift(record);
    saveDatabase(db);
    return HttpResponse.json(record, { status: 201 });
  }),
  http.patch(`${base}/applications/:id`, async ({ params, request }) => {
    const db = getDatabase(),
      record = db.replica.records.financing.find((row) => row.id === params.id);
    if (!record) return fail("Record not found.", 404);
    const body = (await request.json()) as {
      expectedVersion: number;
      amount: number;
      phone: string;
      termMonths: number;
      notes: string;
      requestId?: string;
    };
    const changes = JSON.stringify({
      amount: body.amount,
      phone: body.phone,
      termMonths: body.termMonths,
      notes: body.notes,
    });
    if (body.requestId && record.editRequestId === body.requestId)
      return record.editPayload === changes
        ? HttpResponse.json(record)
        : fail(
            "This request ID has already been used for different changes.",
            409,
          );
    if (
      record.status !== "Draft" ||
      body.expectedVersion !== Number(record.version)
    )
      return fail("Application changed. Reload before continuing.", 409);
    const invoice = db.invoices.find((row) => row.id === record.invoiceId);
    if (
      !Number.isFinite(body.amount) ||
      roundMoney(body.amount) !== body.amount ||
      body.amount < Number(record.minimum) ||
      body.amount > Number(record.maximum) ||
      ![3, 6, 12].includes(body.termMonths) ||
      (record.kind === "Transaction" &&
        (!invoice ||
          !canReceivePayment(invoice) ||
          body.amount > roundMoney(invoice.total - invoice.paid)))
    )
      return fail("Select a matching document with sufficient balance.");
    Object.assign(record, {
      amount: body.amount,
      phone: String(body.phone || ""),
      termMonths: body.termMonths,
      notes: String(body.notes || ""),
      version: Number(record.version) + 1,
      editRequestId: body.requestId || "",
      editPayload: changes,
    });
    saveDatabase(db);
    return HttpResponse.json(record);
  }),
  http.post(`${base}/applications/:id/actions`, async ({ params, request }) => {
    const record = getDatabase().replica.records.financing.find(
      (row) => row.id === params.id,
    );
    if (!record) return fail("Record not found.", 404);
    const body = (await request.json()) as {
      action: string;
      expectedVersion: number;
      requestId: string;
    };
    if (record.lastRequestId === body.requestId && body.requestId)
      return HttpResponse.json(record);
    if (!body.requestId || Number(record.version) !== body.expectedVersion)
      return fail("Application changed. Reload before continuing.", 409);
    try {
      return HttpResponse.json(
        financingAction(record, body.action, body.requestId),
      );
    } catch (e) {
      return fail(
        e instanceof Error ? e.message : "Could not update financing.",
        409,
      );
    }
  }),
];
