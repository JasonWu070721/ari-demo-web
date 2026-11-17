import {
  feePolicyTotal,
  onlineProcessors,
  paymentDetails,
  paymentFeePolicy,
  validPaymentDate,
  validatePaymentProvider,
} from "@/lib/payment-operations";
import { roundMoney } from "@/lib/payments";
import { crmAssistHandlers } from "./crm-assist-handlers";
import { documentCatalogHandlers } from "./document-catalog-handlers";
import { lastPaymentDate, canReceivePayment } from "@/lib/payments";
import { receiptHandlers } from "./receipt-handlers";
import { detailHubHandlers } from "./detail-hub-handlers";
import { documentDraftHandlers } from "./document-draft-handlers";
import { normalizeOdometerUnit } from "@/lib/odometer";
import { captureNotificationTemplates } from "@/lib/notifications";
import { engagementHandlers } from "./engagement-handlers";
import { reminderHandlers } from "./reminder-handlers";
import { notificationHandlers } from "./notification-handlers";
import { reconcileAppointmentNotifications } from "@/lib/notifications";
import { recordInvoicePaymentChange } from "@/lib/invoice-status";
import { invoiceStatusHandlers } from "./invoice-status-handlers";
import { timeTrackingHandlers } from "./time-tracking-handlers";
import { procurementHandlers } from "./procurement-handlers";
import { accountingHandlers } from "./accounting-handlers";
import { accountingView } from "@/lib/accounting";
import { requestActor } from "./access";
import { bookingHandlers } from "./booking-handlers";
import { reportHandlers } from "./report-handlers";
import { jobCardHandlers } from "./job-card-handlers";
import { recordJobChange, setJobStatus } from "@/lib/job-cards";
import { readDocumentItems } from "./editor-helpers";
import { snapshotTaxBreakdown } from "@/lib/tax-breakdown";
import { workspaceSettingsHandlers } from "./workspace-settings-handlers";
import { campaignHandlers } from "./campaign-handlers";
import { financingHandlers } from "./financing-handlers";
import { inventoryHandlers } from "./inventory-handlers";
import { workflowHandlers } from "./workflow-handlers";
import { isWorkOrderStatus } from "@/lib/workflow";
import { delay, HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { localDate, orderTotal, shiftDate } from "@/lib/format";
import {
  type Appointment,
  type Customer,
  type Invoice,
  type LineItem,
  type Part,
  type Payment,
  type Vehicle,
  type WorkOrder,
} from "@/lib/types";
import {
  getStorageMode,
  getDatabase,
  resetDatabase,
  saveDatabase,
} from "./database";
import {
  documentBody,
  nextDocumentNumber,
  replicaHandlers,
} from "./replica-handlers";
import { readRules, type LaborRate } from "@/lib/business-rules";
import { paymentMethods } from "@/lib/replica";

import { portalHandlers } from "./portal-handlers";
import { integrationHandlers } from "./integration-handlers";
import { inspectionHandlers } from "./inspection-handlers";
import { templateHandlers } from "./template-handlers";

import { diagnosticHandlers } from "./diagnostic-handlers";
import { settingsHandlers } from "./settings-handlers";
import { paymentHandlers } from "./payment-handlers";
import { sessionHandlers } from "./session-handlers";

const base = "*/api/v1";
const invalid = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
const positive = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;
const nonnegative = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
const validDate = (value: unknown) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value));
const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

function validRelation(customerId: unknown, vehicleId: unknown) {
  const db = getDatabase();
  return (
    db.customers.some((c) => c.id === customerId) &&
    db.vehicles.some((v) => v.id === vehicleId && v.customerId === customerId)
  );
}

function readItems(value: unknown, taxRate = 0): LineItem[] | null {
  try {
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) return null;
    return readDocumentItems(value, taxRate);
  } catch {
    return null;
  }
}

export const handlers = [
  ...crmAssistHandlers,
  ...documentCatalogHandlers,
  ...receiptHandlers,
  ...documentDraftHandlers,
  ...detailHubHandlers,
  ...invoiceStatusHandlers,
  ...notificationHandlers,
  ...reminderHandlers,
  ...engagementHandlers,
  ...timeTrackingHandlers,
  ...procurementHandlers,
  ...accountingHandlers,
  ...bookingHandlers,
  ...reportHandlers,
  ...jobCardHandlers,
  ...workspaceSettingsHandlers,
  ...sessionHandlers,
  ...inventoryHandlers,
  ...campaignHandlers,
  ...financingHandlers,
  ...workflowHandlers,
  ...diagnosticHandlers,
  ...paymentHandlers,
  ...settingsHandlers,
  ...templateHandlers,
  ...inspectionHandlers,
  ...integrationHandlers,
  ...portalHandlers,
  ...replicaHandlers,
  http.get(`${base}/workspace`, async () => {
    await delay(180);
    return HttpResponse.json({
      ...accountingView(getDatabase(), requestActor()),
      storageMode: getStorageMode(),
    });
  }),
  ...(
    [
      "customers",
      "vehicles",
      "workOrders",
      "invoices",
      "appointments",
      "parts",
      "payments",
    ] as const
  ).map((resource) =>
    http.get(
      `${base}/${resource === "workOrders" ? "work-orders" : resource}`,
      async () => {
        await delay(120);
        return HttpResponse.json(getDatabase()[resource]);
      },
    ),
  ),
  http.post(`${base}/customers`, async ({ request }) => {
    await delay(240);
    const body = (await request.json()) as Record<string, unknown>;
    if (!text(body.name) || !text(body.phone))
      return invalid("Customer name and phone are required.");
    const customer: Customer = {
      id: id("customer"),
      name: text(body.name),
      phone: text(body.phone),
      email: text(body.email),
      address: text(body.address),
      notes: text(body.notes),
      tag: "New",
      createdAt: localDate(),
    };
    const db = getDatabase();
    db.customers.unshift(customer);
    saveDatabase(db);
    return HttpResponse.json(customer, { status: 201 });
  }),
  http.post(`${base}/vehicles`, async ({ request }) => {
    await delay(240);
    const body = (await request.json()) as Record<string, unknown>;
    const db = getDatabase();
    if (!db.customers.some((c) => c.id === body.customerId))
      return invalid("Choose an existing customer.");
    if (
      !text(body.make) ||
      !text(body.model) ||
      !text(body.plate) ||
      !positive(body.year) ||
      !nonnegative(body.mileage)
    )
      return invalid(
        "Make, model, plate, year and a valid mileage are required.",
      );
    if (
      db.vehicles.some(
        (v) => v.plate.toLowerCase() === text(body.plate).toLowerCase(),
      )
    )
      return invalid("A vehicle with this plate already exists.");
    const vehicle: Vehicle = {
      id: id("vehicle"),
      customerId: text(body.customerId),
      make: text(body.make),
      model: text(body.model),
      plate: text(body.plate).toUpperCase(),
      year: Number(body.year),
      mileage: Number(body.mileage),
      odoUnit: normalizeOdometerUnit(
        body.odoUnit,
        normalizeOdometerUnit(db.replica.preferences.odoUnit),
      ),
      vin: text(body.vin),
      notes: text(body.notes),
    };
    db.vehicles.unshift(vehicle);
    saveDatabase(db);
    return HttpResponse.json(vehicle, { status: 201 });
  }),
  http.post(`${base}/work-orders`, async ({ request }) => {
    await delay(240);
    const body = (await request.json()) as Record<string, unknown>;
    const items = readItems(body.items, Number(body.taxRate ?? 0));
    if (!validRelation(body.customerId, body.vehicleId))
      return invalid("Choose a vehicle that belongs to the selected customer.");
    if (!text(body.title) || !items || !validDate(body.dueAt))
      return invalid(
        "Service title, due date and valid line items are required.",
      );
    const db = getDatabase();
    const order: WorkOrder = {
      id: id("order"),
      number: nextDocumentNumber(db, "WorkOrder"),
      customerId: text(body.customerId),
      vehicleId: text(body.vehicleId),
      title: text(body.title),
      notes: text(body.notes),
      status: "Scheduled",
      technician: text(body.technician) || "陳大偉",
      priority: body.priority === "High" ? "High" : "Normal",
      createdAt: localDate(),
      dueAt: text(body.dueAt),
      items,
      taxRate: Number(body.taxRate ?? 0),
      taxBreakdown: snapshotTaxBreakdown(db, items, {
        taxRate: Number(body.taxRate ?? 0),
      }),
    };
    db.workOrders.unshift(order);
    recordJobChange(db, order, "已建立工單");
    saveDatabase(db);
    return HttpResponse.json(order, { status: 201 });
  }),
  http.patch(`${base}/work-orders/:id`, async ({ params, request }) => {
    await delay(200);
    const body = (await request.json()) as Record<string, unknown>;
    const db = getDatabase();
    const order = db.workOrders.find((o) => o.id === params.id);
    if (!order) return invalid("Work order not found.", 404);
    if (!isWorkOrderStatus(db, body.status))
      return invalid("Choose a valid work order status.");
    if (
      body.expectedVersion !== undefined &&
      Number(body.expectedVersion) !== (order.version || 1)
    )
      return invalid(
        "This job changed in another window. Reload before saving.",
        409,
      );
    if (
      body.expectedStatus !== undefined &&
      body.expectedStatus !== order.status
    )
      return invalid(
        "This job changed in another window. Reload before saving.",
        409,
      );
    setJobStatus(db, order, body.status as WorkOrder["status"]);
    saveDatabase(db);
    return HttpResponse.json(order);
  }),
  http.post(`${base}/work-orders/:id/invoice`, async ({ params }) => {
    await delay(240);
    const db = getDatabase();
    const order = db.workOrders.find((o) => o.id === params.id);
    if (!order) return invalid("Work order not found.", 404);
    const existing = db.invoices.find(
      (i) => i.workOrderId === order.id && i.kind === "Invoice",
    );
    if (existing) return HttpResponse.json(existing);
    const invoice: Invoice = {
      id: id("invoice"),
      number: nextDocumentNumber(db, "Invoice"),
      kind: "Invoice",
      workOrderId: order.id,
      customerId: order.customerId,
      vehicleId: order.vehicleId,
      title: order.title,
      status: "Unpaid",
      total: orderTotal(order.items, order),
      taxRate: order.taxRate,
      discount: order.discount,
      other: order.other,
      otherTax: order.otherTax,
      policySnapshot: order.policySnapshot,
      disclosureAnswers: order.disclosureAnswers,
      signatureRequired: order.signatureRequired,
      couponCode: order.couponCode,
      signature: order.signature,
      labels: order.labels,
      templateId:
        db.replica.records.templates.find(
          (row) => row.channel === "Document" && row.type === "Invoice",
        )?.id || "",
      notes: order.notes,
      paid: 0,
      createdAt: localDate(),
      dueAt: shiftDate(localDate(), 7),
      items: structuredClone(order.items),
    };
    Object.assign(
      invoice,
      documentBody(db, { ...order, kind: "Invoice" }, undefined, {
        draft: true,
      }),
    );
    invoice.updatedAt = new Date().toISOString();
    db.invoices.unshift(invoice);
    recordJobChange(db, order, "已建立關聯發票", invoice.number);
    saveDatabase(db);
    return HttpResponse.json(invoice, { status: 201 });
  }),
  http.post(`${base}/estimates`, async ({ request }) => {
    await delay(240);
    const body = (await request.json()) as Record<string, unknown>;
    const items = readItems(body.items, Number(body.taxRate ?? 0));
    if (
      !validRelation(body.customerId, body.vehicleId) ||
      !items ||
      !text(body.title)
    )
      return invalid(
        "Customer, vehicle, title and valid line items are required.",
      );
    const db = getDatabase();
    const estimate: Invoice = {
      id: id("estimate"),
      number: nextDocumentNumber(db, "Estimate"),
      kind: "Estimate",
      customerId: text(body.customerId),
      vehicleId: text(body.vehicleId),
      title: text(body.title),
      status: "Draft",
      total: orderTotal(items, { taxRate: Number(body.taxRate ?? 0) }),
      taxRate: Number(body.taxRate ?? 0),
      taxBreakdown: snapshotTaxBreakdown(db, items, {
        taxRate: Number(body.taxRate ?? 0),
      }),
      paid: 0,
      createdAt: localDate(),
      dueAt: shiftDate(localDate(), 14),
      items,
    };
    db.invoices.unshift(estimate);
    saveDatabase(db);
    return HttpResponse.json(estimate, { status: 201 });
  }),
  http.post(`${base}/invoices/:id/convert`, async ({ params }) => {
    await delay(240);
    const db = getDatabase();
    const estimate = db.invoices.find((i) => i.id === params.id);
    if (
      estimate?.kind === "Invoice" &&
      db.replica.estimateConversions?.some(
        (row) => row.invoiceId === estimate.id,
      )
    )
      return HttpResponse.json(estimate);
    if (!estimate || estimate.kind !== "Estimate")
      return invalid("Estimate not found.", 404);
    db.replica.estimateConversions ??= [];
    db.replica.estimateConversions.push({
      id: estimate.id,
      number: estimate.number,
      createdAt: estimate.createdAt,
      convertedAt: new Date().toISOString(),
      invoiceId: estimate.id,
    });
    estimate.updatedAt = new Date().toISOString();
    estimate.version = (estimate.version || 1) + 1;
    estimate.kind = "Invoice";
    estimate.status = "Unpaid";
    estimate.number = nextDocumentNumber(db, "Invoice");
    estimate.dueAt ||= shiftDate(localDate(), 7);
    saveDatabase(db);
    return HttpResponse.json(estimate);
  }),
  http.post(`${base}/invoices/:id/payments`, async ({ params, request }) => {
    await delay(240);
    const body = (await request.json()) as Record<string, unknown>;
    const db = getDatabase();
    const invoice = db.invoices.find(
      (i) => i.id === params.id && i.kind === "Invoice",
    );
    if (!invoice) return invalid("Invoice not found.", 404);
    if (
      body.requestId &&
      db.payments.some(
        (p) => p.requestId === body.requestId && p.invoiceId === invoice.id,
      )
    )
      return HttpResponse.json(invoice);
    if (
      !positive(body.amount) ||
      roundMoney(body.amount) !== body.amount ||
      body.amount > invoice.total - invoice.paid
    )
      return invalid(
        "Payment must be greater than zero and cannot exceed the balance due.",
      );
    if (
      !paymentMethods.includes(body.method as (typeof paymentMethods)[number])
    )
      return invalid("Choose a valid payment method.");
    if (!canReceivePayment(invoice))
      return invalid("This invoice status does not allow new payments.");
    const payDate = body.createdAt ? String(body.createdAt) : localDate();
    if (!validPaymentDate(payDate)) return invalid("Enter a valid date.");
    const customer = db.customers.find((c) => c.id === invoice.customerId);
    const received = body.received !== false;
    if (
      request.headers.get("x-demo-public") === "true" &&
      (db.replica.preferences.hidePayNow ||
        !db.replica.preferences.primaryProcessor ||
        !db.replica.preferences[
          `integration.${db.replica.preferences.primaryProcessor}`
        ])
    )
      return invalid("Online payment is unavailable. Contact the shop.");
    const method = body.method as Payment["method"];
    const terminalId = String(body.terminalId || "");
    if (terminalId && (method !== "Card" || !received))
      return invalid(
        "Select a connected terminal for a received card payment.",
      );
    const feePolicy = paymentFeePolicy(db, method, terminalId);
    let details: ReturnType<typeof paymentDetails>;
    try {
      details = paymentDetails(method, body);
      if (
        method === "Online Payment" &&
        !onlineProcessors.includes(feePolicy.provider)
      )
        throw new Error("Choose a connected processor.");
      if (received)
        validatePaymentProvider(db, {
          method,
          terminalId,
          feePolicy,
          provider: feePolicy.provider,
        });
    } catch (error) {
      return invalid((error as Error).message, 409);
    }
    if (
      body.outcome &&
      !["Success", "Declined", "Cancelled"].includes(String(body.outcome))
    )
      return invalid("Choose valid options.");
    if (body.outcome === "Declined")
      return invalid("Mock card declined. Choose another outcome and retry.");
    if (body.outcome === "Cancelled")
      return invalid("Mock terminal transaction cancelled.");
    const processingFee = feePolicyTotal(feePolicy, body.amount);
    if (
      received &&
      method === "Account Credit" &&
      (!customer || (customer.credit ?? 0) < body.amount)
    )
      return invalid("The customer has insufficient account credit.");
    const payment: Payment = {
      id: id("payment"),
      invoiceId: invoice.id,
      version: 1,
      amount: body.amount,
      method,
      createdAt: payDate,
      notes: text(body.notes),
      terminalId: terminalId || undefined,
      provider: feePolicy.provider,
      feePolicy,
      ...details,
      processingFee,
      chargedAmount: roundMoney(
        body.amount + (feePolicy.paidByClient ? processingFee : 0),
      ),
      settledAmount: roundMoney(
        body.amount - (feePolicy.paidByClient ? 0 : processingFee),
      ),
      status: received ? "Received" : "Pending",
      requestId: text(body.requestId),
      transactionId: `DEMO-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      refundedAmount: 0,
      refunds: [],
    };
    if (received && method === "Account Credit" && customer)
      customer.credit = roundMoney((customer.credit ?? 0) - body.amount);
    if (received) {
      invoice.paid = roundMoney(invoice.paid + body.amount);
      invoice.paidAt = payDate;
      recordInvoicePaymentChange(invoice, requestActor()?.name);
    }
    db.payments.unshift(payment);
    if (received) invoice.paidAt = lastPaymentDate(db.payments, invoice.id);
    db.replica.records.activity.unshift({
      id: id("activity"),
      createdAt: new Date().toISOString(),
      user: db.settings.owner,
      role: "Owner",
      action: "Payment recorded.",
      resource: "Payments",
      status: "Completed",
    });
    saveDatabase(db);
    return HttpResponse.json(invoice);
  }),
  http.post(`${base}/appointments`, async ({ request }) => {
    await delay(240);
    const body = (await request.json()) as Record<string, unknown>;
    if (!validRelation(body.customerId, body.vehicleId))
      return invalid("Choose a vehicle that belongs to the selected customer.");
    if (
      !validDate(body.date) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(text(body.time)) ||
      !text(body.service) ||
      !positive(body.duration)
    )
      return invalid("A service, valid date, time and duration are required.");
    const db = getDatabase();
    const appointment: Appointment = {
      id: id("appointment"),
      customerId: text(body.customerId),
      vehicleId: text(body.vehicleId),
      service: text(body.service),
      date: text(body.date),
      time: text(body.time),
      duration: Number(body.duration),
      technician: text(body.technician),
      notes: text(body.notes),
      status: "Confirmed",
    };
    db.appointments.push(appointment);
    saveDatabase(db);
    return HttpResponse.json(appointment, { status: 201 });
  }),
  http.post(`${base}/appointments/:id/work-order`, async ({ params }) => {
    await delay(240);
    const db = getDatabase();
    const appointment = db.appointments.find((a) => a.id === params.id);
    if (!appointment) return invalid("Appointment not found.", 404);
    if (appointment.status === "Cancelled")
      return invalid("A cancelled appointment cannot create a work order.");
    const existing = db.workOrders.find(
      (o) => o.id === appointment.workOrderId,
    );
    if (existing) return HttpResponse.json(existing);
    const order: WorkOrder = {
      id: id("order"),
      number: nextDocumentNumber(db, "WorkOrder"),
      customerId: appointment.customerId,
      vehicleId: appointment.vehicleId,
      title: appointment.service,
      notes: appointment.notes,
      status: appointment.status === "Checked in" ? "In progress" : "Scheduled",
      technician: appointment.technician,
      priority: "Normal",
      createdAt: localDate(),
      dueAt: appointment.date,
      items: [
        {
          id: id("item"),
          name: appointment.service,
          type: "Labor",
          quantity: 1,
          price: db.settings.laborRate,
        },
      ],
    };
    db.workOrders.unshift(order);
    appointment.workOrderId = order.id;
    saveDatabase(db);
    return HttpResponse.json(order, { status: 201 });
  }),
  http.patch(`${base}/appointments/:id`, async ({ params, request }) => {
    await delay(200);
    const body = (await request.json()) as Record<string, unknown>;
    const db = getDatabase();
    const appointment = db.appointments.find((a) => a.id === params.id);
    if (!appointment) return invalid("Appointment not found.", 404);
    if (
      ![
        "Unconfirmed",
        "Confirmed",
        "Checked in",
        "Completed",
        "Cancelled",
      ].includes(String(body.status))
    )
      return invalid("Choose a valid appointment status.");
    appointment.status = body.status as Appointment["status"];
    appointment.confirmed = !["Unconfirmed", "Cancelled"].includes(
      appointment.status,
    );
    reconcileAppointmentNotifications(db, appointment);
    await captureNotificationTemplates(db);
    saveDatabase(db);
    return HttpResponse.json(appointment);
  }),
  http.post(`${base}/parts`, async ({ request }) => {
    await delay(240);
    const body = (await request.json()) as Record<string, unknown>;
    if (
      !text(body.name) ||
      !text(body.sku) ||
      !nonnegative(body.stock) ||
      !Number.isInteger(body.stock) ||
      !nonnegative(body.cost) ||
      !nonnegative(body.price) ||
      !nonnegative(body.minimum)
    )
      return invalid(
        "Part name, SKU, whole-number stock and valid prices are required.",
      );
    const db = getDatabase();
    if (db.parts.some((p) => p.sku === text(body.sku)))
      return invalid("This SKU already exists.");
    const part: Part = {
      id: id("part"),
      name: text(body.name),
      sku: text(body.sku),
      category: text(body.category),
      supplier: text(body.supplier),
      stock: Number(body.stock),
      minimum: Number(body.minimum),
      cost: Number(body.cost),
      price: Number(body.price),
    };
    db.parts.unshift(part);
    saveDatabase(db);
    return HttpResponse.json(part, { status: 201 });
  }),
  http.patch(`${base}/parts/:id`, async ({ params, request }) => {
    await delay(200);
    const body = (await request.json()) as Record<string, unknown>;
    if (!nonnegative(body.stock) || !Number.isInteger(body.stock))
      return invalid("Stock must be a non-negative whole number.");
    const db = getDatabase();
    const part = db.parts.find((p) => p.id === params.id);
    if (!part) return invalid("Part not found.", 404);
    part.stock = Number(body.stock);
    saveDatabase(db);
    return HttpResponse.json(part);
  }),
  http.patch(`${base}/settings`, async ({ request }) => {
    await delay(240);
    const body = (await request.json()) as Record<string, unknown>;
    if (!text(body.name) || !text(body.owner) || !nonnegative(body.laborRate))
      return invalid("Shop name, owner and a valid labor rate are required.");
    const db = getDatabase();
    db.settings = {
      name: text(body.name),
      owner: text(body.owner),
      email: text(body.email),
      phone: text(body.phone),
      address: text(body.address),
      laborRate: Number(body.laborRate),
    };
    if (db.replica.booking) {
      db.replica.booking.contacts = db.replica.booking.contacts.map(
        (contact) =>
          ["phone", "email", "address"].includes(contact.id)
            ? {
                ...contact,
                value: String(
                  db.settings[contact.id as "phone" | "email" | "address"],
                ),
              }
            : contact,
      );
      db.replica.booking.version += 1;
    }
    const rates = readRules<LaborRate>(db.replica.preferences.laborRates);
    const selected = rates.find(
      (row) => row.id === db.replica.preferences.defaultLaborRate,
    );
    if (selected) {
      selected.rate = db.settings.laborRate;
      db.replica.preferences.laborRates = JSON.stringify(rates);
    }
    saveDatabase(db);
    return HttpResponse.json(db.settings);
  }),
  http.post(`${base}/reset`, async () => {
    await delay(200);
    return HttpResponse.json(resetDatabase());
  }),
];
