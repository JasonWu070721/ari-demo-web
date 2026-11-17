import { paymentEditHandlers } from "./payment-edit-handlers";
import {
  feePolicyTotal,
  onlineProcessors,
  paymentDetails,
  validatePaymentProvider,
  paymentFeePolicy,
  validateTerminalProvider,
} from "@/lib/payment-operations";
import { lastPaymentDate, canReceivePayment } from "@/lib/payments";
import { recordInvoicePaymentChange } from "@/lib/invoice-status";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { localDate } from "@/lib/format";
import { paymentMethods } from "@/lib/replica";
import { netPaymentAmount, roundMoney } from "@/lib/payments";
import { requestActor } from "./access";
import type { Payment } from "@/lib/types";

const base = "*/api/v1";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
function log(action: string) {
  const db = getDatabase();
  db.replica.records.activity.unshift({
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    user: requestActor()?.name || db.settings.owner,
    role: requestActor()?.role || "Owner",
    action,
    resource: "Payments",
    status: "Completed",
  });
}
export const paymentHandlers = [
  ...paymentEditHandlers,
  http.post(`${base}/pos/pair`, async ({ request }) => {
    const body = (await request.json()) as {
      name: string;
      provider: string;
      merchantId: string;
      terminalId: string;
      pairingCode: string;
    };
    if (
      !["Square", "360Payments"].includes(body.provider) ||
      !body.name?.trim() ||
      !body.terminalId?.trim() ||
      !body.merchantId?.trim() ||
      !/^\d{6}$/.test(body.pairingCode || "")
    )
      return fail("Enter terminal details and a six-digit pairing code.");
    const db = getDatabase();
    if (db.replica.preferences[`integration.${body.provider}`] !== true)
      return fail(
        "Connect this payment provider before pairing a terminal.",
        409,
      );
    const previous = db.replica.records.terminals.find(
      (row) =>
        row.provider === body.provider &&
        row.terminalId === body.terminalId.trim(),
    );
    const terminal = {
      id: previous?.id || crypto.randomUUID(),
      createdAt: previous?.createdAt || new Date().toISOString(),
      name: body.name.trim(),
      provider: body.provider,
      merchantId: body.merchantId.trim(),
      terminalId: body.terminalId.trim(),
      status: "Connected",
      pairedAt: new Date().toISOString(),
    };
    if (previous) Object.assign(previous, terminal);
    else db.replica.records.terminals.unshift(terminal);
    log("Mock terminal paired");
    saveDatabase(db);
    return HttpResponse.json(terminal, { status: 201 });
  }),
  http.post(`${base}/pos/:id/disconnect`, ({ params }) => {
    const db = getDatabase();
    const row = db.replica.records.terminals.find(
      (row) => row.id === params.id,
    );
    if (!row) return fail("Record not found.", 404);
    row.status = "Disconnected";
    log("Mock terminal disconnected");
    saveDatabase(db);
    return HttpResponse.json(row);
  }),
  http.post(`${base}/payments/batch`, async ({ request }) => {
    const body = (await request.json()) as {
      allocations: { invoiceId: string; amount: number }[];
      method: Payment["method"];
      received: boolean;
      createdAt: string;
      notes: string;
      requestId: string;
      terminalId?: string;
      outcome?: string;
      checkNumber?: string;
      cardLast4?: string;
      cardBrand?: string;
    };
    const db = getDatabase();
    if (!body.requestId?.trim())
      return fail("A payment request identifier is required.");
    const previous = db.payments.filter(
      (row) => row.requestId === body.requestId,
    );
    if (previous.length) return HttpResponse.json(previous);
    if (
      !Array.isArray(body.allocations) ||
      !body.allocations.length ||
      new Set(body.allocations.map((row) => row.invoiceId)).size !==
        body.allocations.length ||
      !paymentMethods.includes(body.method)
    )
      return fail("Choose invoices and a valid payment method.");
    const allocations = body.allocations.map((row) => ({
      ...row,
      invoice: db.invoices.find(
        (invoice) => invoice.id === row.invoiceId && invoice.kind === "Invoice",
      ),
    }));
    if (
      allocations.some(
        (row) =>
          !row.invoice ||
          !canReceivePayment(row.invoice) ||
          !Number.isFinite(row.amount) ||
          row.amount <= 0 ||
          Math.abs(row.amount - roundMoney(row.amount)) > 0.00001 ||
          row.amount > roundMoney(row.invoice.total - row.invoice.paid),
      )
    )
      return fail(
        "Payment must be greater than zero and cannot exceed the balance due.",
      );
    if (new Set(allocations.map((row) => row.invoice!.customerId)).size !== 1)
      return fail("Select invoices belonging to the same customer.");
    const createdAt = body.createdAt || localDate();
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(createdAt) ||
      Number.isNaN(Date.parse(createdAt)) ||
      new Date(`${createdAt}T12:00:00`).getDate() !==
        Number(createdAt.slice(-2))
    )
      return fail("Enter a valid date.");
    const total = roundMoney(
      allocations.reduce((sum, row) => sum + row.amount, 0),
    );
    const customer = db.customers.find(
      (row) => row.id === allocations[0].invoice!.customerId,
    );
    const received = body.received !== false;
    if (
      received &&
      body.method === "Account Credit" &&
      (!customer || (customer.credit || 0) < total)
    )
      return fail("The customer has insufficient account credit.");
    const terminal = db.replica.records.terminals.find(
      (row) => row.id === body.terminalId && row.status === "Connected",
    );
    if (body.terminalId && (!terminal || body.method !== "Card" || !received))
      return fail("Select a connected terminal for a received card payment.");
    if (
      body.outcome &&
      !["Success", "Declined", "Cancelled"].includes(body.outcome)
    )
      return fail("Choose valid options.");
    if (body.outcome === "Declined")
      return fail("Mock card declined. Choose another outcome and retry.");
    if (body.outcome === "Cancelled")
      return fail("Mock terminal transaction cancelled.");
    let details: ReturnType<typeof paymentDetails>;
    try {
      details = paymentDetails(body.method, body);
    } catch (error) {
      return fail((error as Error).message);
    }
    const feePolicy = paymentFeePolicy(db, body.method, terminal?.id);
    if (terminal) {
      try {
        validateTerminalProvider(db, terminal.id);
      } catch (error) {
        return fail((error as Error).message, 409);
      }
    }
    if (body.method === "Online Payment") {
      if (!onlineProcessors.includes(feePolicy.provider))
        return fail("Choose a connected processor.", 409);
      if (received) {
        try {
          validatePaymentProvider(db, {
            method: body.method,
            feePolicy,
            provider: feePolicy.provider,
          });
        } catch (error) {
          return fail((error as Error).message, 409);
        }
      }
    }
    const totalFee = feePolicyTotal(feePolicy, total);
    const transactionId = `DEMO-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    if (received && body.method === "Account Credit" && customer)
      customer.credit = roundMoney((customer.credit || 0) - total);
    let allocatedFee = 0;
    const rows = allocations.map((row, index): Payment => {
      const processingFee =
        index === allocations.length - 1
          ? roundMoney(totalFee - allocatedFee)
          : Math.min(
              roundMoney(totalFee - allocatedFee),
              roundMoney((totalFee * row.amount) / total),
            );
      allocatedFee = roundMoney(allocatedFee + processingFee);
      if (received) {
        row.invoice!.paid = roundMoney(row.invoice!.paid + row.amount);
        row.invoice!.paidAt = createdAt;
        recordInvoicePaymentChange(row.invoice!, requestActor()?.name);
      }
      return {
        id: crypto.randomUUID(),
        invoiceId: row.invoiceId,
        version: 1,
        feePolicy,
        ...details,
        amount: row.amount,
        method: body.method,
        createdAt,
        notes: String(body.notes || ""),
        status: received ? "Received" : "Pending",
        requestId: body.requestId,
        transactionId,
        terminalId: terminal?.id,
        provider: feePolicy.provider,
        chargedAmount: roundMoney(
          row.amount + (feePolicy.paidByClient ? processingFee : 0),
        ),
        settledAmount: roundMoney(
          row.amount - (feePolicy.paidByClient ? 0 : processingFee),
        ),
        processingFee,
        refundedAmount: 0,
        refunds: [],
      };
    });
    db.payments.unshift(...rows);
    if (received)
      for (const row of allocations)
        row.invoice!.paidAt = lastPaymentDate(db.payments, row.invoiceId);
    log("Batch payment recorded");
    saveDatabase(db);
    return HttpResponse.json(rows, { status: 201 });
  }),
  http.post(`${base}/payments/:id/transaction`, async ({ params, request }) => {
    const body = (await request.json()) as {
      action: string;
      amount: number;
      reason: string;
      requestId: string;
    };
    const db = getDatabase();
    const payment = db.payments.find((row) => row.id === params.id);
    if (!payment) return fail("Record not found.", 404);
    if (
      !body.requestId?.trim() ||
      !body.reason?.trim() ||
      !["Refund", "Void"].includes(body.action)
    )
      return fail("Choose an action and enter a reason.");
    if (
      payment.refunds?.some((row) => row.requestId === body.requestId) ||
      payment.voidRequestId === body.requestId
    )
      return HttpResponse.json(payment);
    if (payment.status === "Voided" || payment.status === "Refunded")
      return fail("This transaction has already been closed.");
    if (body.action === "Void" && (payment.refundedAmount || 0) > 0)
      return fail("A partially refunded transaction cannot be voided.");
    const net = netPaymentAmount(payment);
    const amount = body.action === "Void" ? net : body.amount;
    if (
      body.action === "Refund" &&
      (!Number.isFinite(amount) ||
        amount <= 0 ||
        amount > net ||
        roundMoney(amount) !== amount)
    )
      return fail("Enter a refund amount within the remaining payment.");
    const invoice = db.invoices.find((row) => row.id === payment.invoiceId);
    if (!invoice) return fail("Invoice not found.", 404);
    if (amount > invoice.paid)
      return fail(
        "The invoice balance has changed. Reload and try again.",
        409,
      );
    invoice.paid = roundMoney(Math.max(0, invoice.paid - amount));
    recordInvoicePaymentChange(invoice, requestActor()?.name);
    if (!invoice.paid) delete invoice.paidAt;
    if (payment.method === "Account Credit") {
      const customer = db.customers.find(
        (row) => row.id === invoice.customerId,
      );
      if (customer)
        customer.credit = roundMoney((customer.credit || 0) + amount);
    }
    if (body.action === "Void") {
      payment.status = "Voided";
      payment.voidRequestId = body.requestId;
      payment.voidReason = body.reason.trim();
    } else {
      payment.refundedAmount = roundMoney(
        (payment.refundedAmount || 0) + amount,
      );
      payment.status =
        payment.refundedAmount === payment.amount
          ? "Refunded"
          : "Partially refunded";
      payment.refunds ??= [];
      payment.refunds.push({
        id: crypto.randomUUID(),
        amount,
        reason: body.reason.trim(),
        createdAt: new Date().toISOString(),
        requestId: body.requestId,
      });
    }
    invoice.paidAt = lastPaymentDate(db.payments, invoice.id);
    payment.version = (payment.version || 1) + 1;
    log(body.action === "Void" ? "Payment voided" : "Payment refunded");
    saveDatabase(db);
    return HttpResponse.json(payment);
  }),
];
