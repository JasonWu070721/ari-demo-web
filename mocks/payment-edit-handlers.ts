import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { requestActor } from "./access";
import { addActivity } from "@/lib/activity";
import { recordInvoicePaymentChange } from "@/lib/invoice-status";
import {
  canReceivePayment,
  lastPaymentDate,
  netPaymentAmount,
  roundMoney,
} from "@/lib/payments";
import {
  boundPaymentProvider,
  onlineProcessors,
  paymentDetails,
  validatePaymentProvider,
  validateTerminalProvider,
  paymentFeePolicy,
  repricePaymentFees,
  validPaymentDate,
} from "@/lib/payment-operations";
import { revisePaymentReceipts } from "@/lib/payment-receipts";
import { paymentMethods } from "@/lib/replica";
import type { Database, Payment } from "@/lib/types";

const base = "*/api/v1/payments";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
function log(db: Database, payment: Payment, action: string) {
  addActivity(db, {
    action,
    resource: "Payments",
    user: requestActor()?.name,
    role: requestActor()?.role,
    referenceId: payment.id,
    referenceKind: "Payment",
    details: `${db.invoices.find((row) => row.id === payment.invoiceId)?.number || ""} · ${payment.amount}`,
  });
}

export const paymentEditHandlers = [
  http.patch(`${base}/:id`, async ({ params, request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    const current = getDatabase().payments.find((row) => row.id === params.id);
    if (!current) return fail("Record not found.", 404);
    const requestId = String(body.requestId || "").trim();
    if (!requestId) return fail("A payment request identifier is required.");
    if (current.editRequests?.includes(requestId))
      return HttpResponse.json(current);
    if (body.expectedVersion !== (current.version || 1))
      return fail("This payment changed. Reopen it before saving.", 409);
    const db = structuredClone(getDatabase());
    const payment = db.payments.find((row) => row.id === current.id)!;
    const invoice = db.invoices.find(
      (row) => row.id === payment.invoiceId && row.kind === "Invoice",
    );
    if (!invoice) return fail("Invoice not found.", 404);
    const amount = Number(body.amount);
    const method = body.method as Payment["method"];
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      roundMoney(amount) !== amount ||
      amount < (payment.refundedAmount || 0)
    )
      return fail(
        "Enter a payment amount greater than zero and at least the refunded amount.",
      );
    if (!paymentMethods.includes(method) || !validPaymentDate(body.createdAt))
      return fail("Choose a valid payment method and date.");
    if (method === "Consumer Financing" && payment.method !== method)
      return fail(
        "Create consumer financing payments from an approved application.",
      );
    const closed =
      ["Refunded", "Voided"].includes(payment.status || "") ||
      payment.method === "Consumer Financing";
    if (closed && (amount !== payment.amount || method !== payment.method))
      return fail(
        "Only date, notes and reference details can be edited for a closed or financed payment.",
      );
    if ((payment.refundedAmount || 0) > 0 && method !== payment.method)
      return fail("Keep the original payment method after a refund.");
    const terminalId =
      method === "Card"
        ? String(body.terminalId ?? payment.terminalId ?? "")
        : "";
    const terminalChanged = terminalId !== (payment.terminalId || "");
    const processor =
      method === "Online Payment"
        ? String(
            body.processor ??
              (payment.method === method
                ? boundPaymentProvider(payment)
                : db.replica.preferences.primaryProcessor || ""),
          )
        : "";
    const reassigned =
      method === "Online Payment" &&
      payment.method === method &&
      processor !== boundPaymentProvider(payment);
    if (reassigned && payment.status !== "Pending")
      return fail("Only pending online payments can change their processor.");
    if (
      method === "Online Payment" &&
      (method !== payment.method || reassigned) &&
      (!onlineProcessors.includes(processor) ||
        db.replica.preferences[`integration.${processor}`] !== true)
    )
      return fail("Choose a connected processor.");
    const financialChange =
      amount !== payment.amount ||
      method !== payment.method ||
      terminalChanged ||
      reassigned;
    if ((closed || (payment.refundedAmount || 0) > 0) && terminalChanged)
      return fail(
        "Keep the original terminal after a refund or closed payment.",
      );
    if (
      terminalId &&
      (payment.status === "Pending" ||
        !db.replica.records.terminals.some(
          (row) => row.id === terminalId && row.status === "Connected",
        )) &&
      terminalChanged
    )
      return fail("Select a connected terminal for a received card payment.");
    let details: ReturnType<typeof paymentDetails>;
    try {
      details = paymentDetails(method, body);
    } catch (error) {
      return fail((error as Error).message);
    }
    if (method === "Card" && terminalId && financialChange) {
      try {
        validateTerminalProvider(db, terminalId);
      } catch (error) {
        return fail((error as Error).message, 409);
      }
    }
    const oldNet = netPaymentAmount(payment);
    const nextStatus =
      payment.status === "Partially refunded" &&
      amount === payment.refundedAmount
        ? ("Refunded" as const)
        : payment.status;
    const nextPayment = {
      ...payment,
      ...details,
      amount,
      method,
      status: nextStatus,
      createdAt: body.createdAt,
      notes: String(body.notes || "").trim(),
      terminalId: terminalId || undefined,
    };
    const nextNet = netPaymentAmount(nextPayment);
    const delta = roundMoney(nextNet - oldNet);
    if (
      delta > 0 &&
      (!canReceivePayment(invoice) ||
        delta > roundMoney(invoice.total - invoice.paid))
    )
      return fail(
        "Payment must be greater than zero and cannot exceed the balance due.",
      );
    if (roundMoney(invoice.paid + delta) < 0)
      return fail(
        "The invoice balance has changed. Reload and try again.",
        409,
      );
    const customer = db.customers.find((row) => row.id === invoice.customerId);
    const creditDelta =
      (payment.method === "Account Credit" ? oldNet : 0) -
      (method === "Account Credit" ? nextNet : 0);
    if (
      creditDelta &&
      (!customer || roundMoney((customer.credit || 0) + creditDelta) < 0)
    )
      return fail("The customer has insufficient account credit.");
    if (creditDelta && customer)
      customer.credit = roundMoney((customer.credit || 0) + creditDelta);
    Object.assign(payment, nextPayment);
    // Legacy rows retain their recorded fee until their payment method changes.
    if (method !== current.method || terminalChanged || reassigned) {
      payment.feePolicy = paymentFeePolicy(db, method, terminalId, processor);
      payment.provider = payment.feePolicy.provider;
    }
    let changed = financialChange
      ? repricePaymentFees(db, payment.transactionId || payment.id)
      : [];
    if (financialChange && !payment.feePolicy) {
      const fee = payment.processingFee || 0;
      const paidByClient =
        roundMoney((current.chargedAmount ?? current.amount) - current.amount) >
        0;
      payment.chargedAmount = roundMoney(amount + (paidByClient ? fee : 0));
      payment.settledAmount = roundMoney(payment.chargedAmount - fee);
    }
    changed = [...new Set([...changed, payment.id])];
    for (const id of changed) {
      const row = db.payments.find((entry) => entry.id === id)!;
      row.version = (row.version || 1) + 1;
    }
    payment.editRequests = [...(payment.editRequests || []), requestId];
    if (delta || (oldNet > 0 && body.createdAt !== current.createdAt)) {
      invoice.paid = roundMoney(invoice.paid + delta);
      invoice.paidAt = lastPaymentDate(db.payments, invoice.id);
      recordInvoicePaymentChange(invoice, requestActor()?.name);
    }
    revisePaymentReceipts(db, changed, "Payment details corrected", requestId);
    log(db, payment, "已修正示範付款與收據");
    saveDatabase(db);
    return HttpResponse.json(payment);
  }),
  http.post(`${base}/:id/actions`, async ({ params, request }) => {
    const body = (await request.json()) as {
      action: string;
      expectedVersion: number;
      requestId: string;
      outcome?: string;
      terminalId?: string;
    };
    const original = getDatabase().payments.find((row) => row.id === params.id);
    if (!original) return fail("Record not found.", 404);
    if (
      !body.requestId?.trim() ||
      ![
        "check-status",
        "process-online",
        "process-pos",
        "quickbooks",
        "sms",
      ].includes(body.action)
    )
      return fail("Choose an action and provide a request identifier.");
    if (original.actionRequests?.includes(body.requestId))
      return HttpResponse.json({
        payment: original,
        message: "This mock action was already completed.",
      });
    if (body.expectedVersion !== (original.version || 1))
      return fail("This payment changed. Reopen it before saving.", 409);
    const db = structuredClone(getDatabase());
    const payment = db.payments.find((row) => row.id === original.id)!;
    const invoice = db.invoices.find(
      (row) => row.id === payment.invoiceId && row.kind === "Invoice",
    );
    if (!invoice) return fail("Invoice not found.", 404);
    const now = new Date().toISOString();
    let message = "Mock transaction status checked.";
    if (body.action === "check-status") payment.statusCheckedAt = now;
    if (body.action === "quickbooks") {
      if (db.replica.preferences["integration.QuickBooks"] !== true)
        return fail("Connect QuickBooks in Settings before syncing.", 409);
      payment.quickBooksSyncedAt = now;
      message = "Payment synced to mock QuickBooks.";
    }
    if (body.action === "sms") {
      const customer = db.customers.find(
        (row) => row.id === invoice.customerId,
      );
      if (!customer || !/^[+0-9 ()-]{8,22}$/.test(customer.phone))
        return fail("Enter a valid customer phone number.");
      payment.smsSentAt = now;
      message = "Mock payment SMS saved.";
    }
    if (["process-online", "process-pos"].includes(body.action)) {
      const pos = body.action === "process-pos";
      if (
        payment.status !== "Pending" ||
        payment.method !== (pos ? "Card" : "Online Payment")
      )
        return fail(
          pos
            ? "Choose a pending card payment to process."
            : "Choose a pending online payment to process.",
        );
      try {
        if (pos) validateTerminalProvider(db, body.terminalId || "");
        else validatePaymentProvider(db, payment);
      } catch (error) {
        return fail((error as Error).message, 409);
      }
      if (
        body.outcome &&
        !["Success", "Declined", "Cancelled"].includes(body.outcome)
      )
        return fail("Choose valid options.");
      if (body.outcome === "Declined")
        return fail("Mock card declined. Choose another outcome and retry.");
      if (body.outcome === "Cancelled")
        return fail("Mock terminal transaction cancelled.");
      if (
        !canReceivePayment(invoice) ||
        payment.amount > roundMoney(invoice.total - invoice.paid)
      )
        return fail(
          "Payment must be greater than zero and cannot exceed the balance due.",
        );
      if (pos) {
        payment.terminalId = body.terminalId;
        payment.feePolicy = paymentFeePolicy(db, "Card", body.terminalId);
        payment.transactionId = `DEMO-POS-${crypto.randomUUID()}`;
        repricePaymentFees(db, payment.transactionId);
      }
      payment.status = "Received";
      invoice.paid = roundMoney(invoice.paid + payment.amount);
      invoice.paidAt = lastPaymentDate(db.payments, invoice.id);
      recordInvoicePaymentChange(invoice, requestActor()?.name);
      message = pos
        ? "Mock POS payment processed."
        : "Mock online payment processed.";
      revisePaymentReceipts(db, [payment.id], message, body.requestId);
    }
    payment.version = (payment.version || 1) + 1;
    payment.actionRequests = [
      ...(payment.actionRequests || []),
      body.requestId,
    ];
    log(
      db,
      payment,
      body.action === "sms"
        ? "已儲存示範付款簡訊"
        : body.action === "quickbooks"
          ? "已模擬同步付款至 QuickBooks"
          : body.action === "process-online"
            ? "已模擬處理線上付款"
            : body.action === "process-pos"
              ? "已模擬完成終端刷卡"
              : "已查詢示範交易狀態",
    );
    saveDatabase(db);
    return HttpResponse.json({
      payment,
      message,
      transactionStatus: payment.status || "Received",
    });
  }),
];
