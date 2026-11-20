import {
  appointmentEnd,
  occupiedIntervals,
  peakOccupancy,
  readAppointmentSchedule,
} from "@/lib/appointment-time";
import { readDocumentItems } from "./editor-helpers";
import {
  appointmentReminderChoices,
  readAppointmentOptions,
} from "@/lib/appointment-options";
import { normalizeReminder } from "@/lib/service-reminders";
import { reconcileServiceNotifications } from "@/lib/notifications";
import { validEmailAddresses } from "@/lib/email-addresses";
import { receivePendingPayment } from "@/lib/payment-operations";
import { documentSettings } from "@/lib/document-settings";
import { discountAmount, type DiscountRule } from "@/lib/document-pricing";
import {
  documentDraftCommit,
  finishDocumentDraft,
} from "./document-draft-commit";
import { normalizeOdometerUnit } from "@/lib/odometer";
import { enqueueReviewInvitation } from "@/lib/notifications";
import { captureNotificationTemplates } from "@/lib/notifications";
import { addActivity } from "@/lib/activity";
import {
  reconcileAppointmentNotifications,
  reconcileNotifications,
} from "@/lib/notifications";
import { normalizeTimeEntry } from "@/lib/time-tracking";
import {
  validInvoiceStatus,
  refreshInvoicePaymentStatus,
  recordInvoicePaymentChange,
} from "@/lib/invoice-status";
import {
  recordPurchaseCosts,
  deactivatePurchaseCosts,
  recordManualInventoryCost,
} from "@/lib/inventory-costs";
import { applyStockMovements as adjustInventory } from "@/lib/stock";
import {
  applyAccountingAction,
  normalizeAccountingDocument,
  visibleAccounting,
} from "@/lib/accounting";
import { hasAccess } from "@/lib/session";
import { applyLegacyBookingPreferences } from "@/lib/booking";
import { saveCampaign, sendCampaign } from "./campaign-handlers";
import { financingAction } from "./financing-handlers";
import { validateContacts } from "@/lib/campaigns";
import { isWorkOrderStatus, workOrderStatuses } from "@/lib/workflow";
import {
  invoiceBalanceDue,
  lastPaymentDate,
  netPaymentAmount,
  pendingDepositRequest,
  roundMoney,
} from "@/lib/payments";
import { delay, HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import {
  readRules,
  defaultItemTax,
  validateBusinessPreferences,
  type LaborRate,
  type DisclosureAnswer,
  type DisclosureField,
} from "@/lib/business-rules";
import { localDate, orderTotal, shiftDate } from "@/lib/format";
import {
  appointmentFields,
  coreFields,
  resources,
  type DemoRecord,
  type RecordField,
  type RecordValue,
  type ResourceKey,
} from "@/lib/replica";
import { isResource, referenceOptions } from "@/lib/record-utils";
import {
  type Database,
  type Invoice,
  type LineItem,
  type WorkOrder,
} from "@/lib/types";
import { getDatabase, saveDatabase } from "./database";
import { inspectionResults, legacyInspectionNames } from "@/lib/inspections";
import { asTemplate, textToHtml } from "@/lib/templates";
import { renderTemplate } from "@/lib/template-renderer";
import { prepareDocumentSend } from "./document-send";
import { serviceDocumentLine } from "@/lib/document-lines";
import { workflow } from "@/lib/workflow";
import { preferencePanels } from "@/lib/settings";

import { snapshotTaxBreakdown } from "@/lib/tax-breakdown";
import { purchaseLines, recordJobChange, setJobStatus } from "@/lib/job-cards";
import { safetyRole } from "@/lib/session";
import { requestActor } from "./access";

const base = "*/api/v1";
const failure = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
const newId = (resource: string) => `${resource}-${crypto.randomUUID()}`;
const cleanText = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
const validDate = (value: unknown) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(`${value}T12:00:00`).getDate() === Number(value.slice(-2));

function recordLog(db: Database, action: string, resource: string) {
  addActivity(db, {
    user: requestActor()?.name,
    role: requestActor()?.role,
    action,
    resource,
  });
}

function receiptMovements(record: Record<string, unknown>, sign: number) {
  return record.status === "Received"
    ? purchaseLines(record, getDatabase()).map((line) => ({
        partId: line.partId,
        quantity: sign * line.quantity,
      }))
    : [];
}

export function readFields(
  db: Database,
  fields: RecordField[],
  body: Record<string, unknown>,
  current: Partial<DemoRecord> = {},
) {
  const data: Record<string, RecordValue> = {};
  for (const field of fields) {
    const value =
      body[field.key] ??
      current[field.key] ??
      field.default ??
      (field.type === "checkbox" ? false : "");
    if (field.required && (value === "" || value === null))
      throw new Error("Complete all required fields.");
    if (field.type === "number" || field.type === "money") {
      const amount = value === "" ? 0 : Number(value);
      if (
        !Number.isFinite(amount) ||
        amount < (field.min ?? 0) ||
        (field.max !== undefined && amount > field.max)
      )
        throw new Error("Enter a valid non-negative number.");
      data[field.key] = amount;
    } else if (field.type === "checkbox") {
      data[field.key] = value === true;
    } else if (field.type === "multi") {
      if (!Array.isArray(value) && value !== "")
        throw new Error("Choose valid options.");
      const values = Array.isArray(value) ? value : [];
      const allowed = field.reference
        ? referenceOptions(db, field.reference).map((v) => v.value)
        : (field.options ?? []);
      if (values.some((v) => typeof v !== "string" || !allowed.includes(v)))
        throw new Error("Choose valid options.");
      data[field.key] = values as string[];
    } else {
      const text = cleanText(value);
      if (field.required && !text)
        throw new Error("Complete all required fields.");
      if (text && field.options && !field.options.includes(text))
        throw new Error("Choose valid options.");
      if (
        text &&
        field.reference &&
        !referenceOptions(db, field.reference).some((v) => v.value === text)
      )
        throw new Error("The linked record is unavailable.");
      if (text && field.type === "date" && !validDate(text))
        throw new Error("Enter a valid date.");
      if (
        text &&
        field.type === "datetime-local" &&
        Number.isNaN(Date.parse(text))
      )
        throw new Error("Enter a valid date.");
      if (
        text &&
        field.type === "email" &&
        (!validEmailAddresses(text) || (!field.multiple && text.includes(",")))
      )
        throw new Error("Enter a valid email address.");
      data[field.key] = text;
    }
  }
  if (
    data.customerId &&
    data.vehicleId &&
    !db.vehicles.some(
      (v) => v.id === data.vehicleId && v.customerId === data.customerId,
    )
  )
    throw new Error("Choose a vehicle that belongs to the selected customer.");
  return data;
}

function referencesExist(db: Database, resource: string, id: string) {
  if (
    resource === "parts" &&
    db.replica.records.packages.some(
      (r) => Array.isArray(r.partIds) && r.partIds.includes(id),
    )
  )
    return true;
  if (
    resource === "services" &&
    db.replica.records.packages.some(
      (r) => Array.isArray(r.serviceIds) && r.serviceIds.includes(id),
    )
  )
    return true;
  const references: Record<string, string> = {
    customers: "customerId",
    vehicles: "vehicleId",
    vendors: "vendorId",
    employees: "employeeId",
    roles: "roleId",
    parts: "partId",
    inspectionTemplates: "templateId",
    templates: "templateId",
    invoices: "invoiceId",
    payments: "paymentId",
    workOrders: "workOrderId",
    chats: "chatId",
  };
  if (resource === "templates" || resource === "inspectionTemplates")
    return false;
  const key = references[resource];
  if (!key) return false;
  const coreRows = [
    ...db.vehicles,
    ...db.workOrders,
    ...db.invoices,
    ...db.appointments,
    ...db.payments,
  ] as unknown as Record<string, unknown>[];
  const rows = [...coreRows, ...Object.values(db.replica.records).flat()];
  return (
    rows.some(
      (row) =>
        row.id !== id &&
        (row[key] === id || (resource === "invoices" && row.documentId === id)),
    ) ||
    (resource === "parts" &&
      [...db.workOrders, ...db.invoices].some((row) =>
        row.items.some((item) => item.partId === id),
      ))
  );
}

const coreKeys = [
  "customers",
  "vehicles",
  "parts",
  "workOrders",
  "invoices",
  "appointments",
  "payments",
] as const;
type CoreKey = (typeof coreKeys)[number];
function isCore(value: string): value is CoreKey {
  return coreKeys.includes(value as CoreKey);
}

function readItems(value: unknown, documentTaxRate: number): LineItem[] {
  return readDocumentItems(value, documentTaxRate);
}

export function documentBody(
  db: Database,
  body: Record<string, unknown>,
  current?: WorkOrder | Invoice,
  mode: { draft?: boolean; couponSource?: WorkOrder } = {},
) {
  const customerId = cleanText(body.customerId ?? current?.customerId);
  const vehicleId = cleanText(body.vehicleId ?? current?.vehicleId);
  if (
    !db.customers.some((c) => c.id === customerId) ||
    !db.vehicles.some((v) => v.id === vehicleId && v.customerId === customerId)
  )
    throw new Error("Choose a vehicle that belongs to the selected customer.");
  const inspectionIds = body.inspectionIds ?? current?.inspectionIds ?? [];
  if (
    !Array.isArray(inspectionIds) ||
    inspectionIds.some(
      (id) =>
        !db.replica.records.inspections.some(
          (row) =>
            row.id === id &&
            row.vehicleId === vehicleId &&
            row.customerId === customerId,
        ),
    )
  )
    throw new Error("Choose an inspection for this vehicle.");
  const metadata = documentSettings(db, body, current);
  const title = cleanText(body.title ?? current?.title);
  const dueAt = body.dueAt ?? current?.dueAt;
  if (!title || !validDate(dueAt))
    throw new Error("A title and valid due date are required.");
  const items = readItems(
    body.items ?? current?.items,
    Number(body.taxRate ?? current?.taxRate ?? 0),
  );
  if (!current && db.replica.preferences.useIndividualTaxRates === true) {
    const rawItems = (body.items as LineItem[] | undefined) || [];
    for (const [index, item] of items.entries()) {
      if (
        rawItems[index]?.taxRate === undefined &&
        rawItems[index]?.taxRateSource === undefined
      ) {
        item.taxRate =
          item.taxable === false
            ? 0
            : defaultItemTax(db, item.type, customerId);
        item.taxRateSource = "Custom";
        item.customTaxRate = item.taxRate;
      }
    }
  }
  if (
    (!current || current.customerId !== customerId) &&
    db.customers.find((customer) => customer.id === customerId)?.taxExempt
  )
    for (const item of items) {
      if (item.taxableSource === "Manual") item.manualTaxable ??= item.taxable;
      item.taxable = false;
      item.taxRate = 0;
    }
  for (const item of items)
    if (item.partId && !db.parts.some((part) => part.id === item.partId))
      throw new Error("The linked record is unavailable.");
  const options = Object.fromEntries(
    ["taxRate", "discount", "other", "otherTax", "odoIn", "odoOut"].map(
      (key) => [
        key,
        Number(
          body[key] ??
            (current as unknown as Record<string, unknown>)?.[key] ??
            (key === "odoIn"
              ? db.vehicles.find((row) => row.id === vehicleId)?.mileage || 0
              : 0),
        ),
      ],
    ),
  );
  if (
    Object.values(options).some((v) => !Number.isFinite(v) || v < 0) ||
    options.taxRate > 100
  )
    throw new Error("Enter a valid non-negative number.");
  const formType = current
    ? "kind" in current
      ? current.kind
      : "Job Card"
    : body.kind === "WorkOrder"
      ? "Job Card"
      : body.kind === "Estimate"
        ? "Estimate"
        : "Invoice";
  const templateId = cleanText(body.templateId ?? current?.templateId);
  if (
    templateId &&
    templateId !== current?.templateId &&
    !db.replica.records.templates.some(
      (row) =>
        row.id === templateId &&
        row.channel === "Document" &&
        row.type === formType,
    )
  )
    throw new Error("Choose a valid document template.");
  const definitions =
    current?.disclosureAnswers ??
    (formType === "Job Card"
      ? []
      : readRules<DisclosureField>(
          db.replica.preferences.disclosureFields,
        ).filter(
          (field) => field.showOn === "Both" || field.showOn === formType,
        ));
  const answers = Array.isArray(body.disclosureAnswers)
    ? (body.disclosureAnswers as DisclosureAnswer[])
    : current?.disclosureAnswers || [];
  const disclosureAnswers = definitions.map((field) => ({
    id: field.id,
    label: field.label,
    type: field.type,
    required: field.required,
    value:
      answers.find((answer) => answer.id === field.id)?.value ??
      (field.type === "Checkbox" ? false : ""),
  }));
  if (
    !mode.draft &&
    disclosureAnswers.some(
      (field) =>
        field.required &&
        (field.type === "Checkbox"
          ? field.value !== true
          : !String(field.value).trim()),
    )
  )
    throw new Error("Complete the required disclosure fields.");
  const signature = cleanText(body.signature ?? current?.signature);
  const signatureRequired =
    current?.signatureRequired ??
    (formType !== "Job Card" &&
      db.replica.preferences.requireSignature === true);
  if (!mode.draft && signatureRequired && !signature)
    throw new Error("A customer signature is required.");
  const couponCode = cleanText(body.couponCode ?? current?.couponCode);
  const coupon = db.replica.records.coupons.find(
    (row) => row.code === couponCode,
  );
  const retainingCoupon = Boolean(
    (current && couponCode === current.couponCode) ||
    (mode.couponSource && couponCode === mode.couponSource.couponCode),
  );
  if (
    couponCode &&
    !retainingCoupon &&
    (!coupon ||
      !coupon.active ||
      (coupon.expiresAt && String(coupon.expiresAt) < localDate()) ||
      (Number(coupon.maxUsage) > 0 &&
        Number(coupon.used || 0) >= Number(coupon.maxUsage)))
  )
    throw new Error(
      "This coupon is unavailable or has reached its usage limit.",
    );

  const discountRule: DiscountRule =
    body.discountRule === undefined
      ? body.discount !== undefined
        ? { type: "Fixed", source: "Manual", value: options.discount }
        : current?.discountRule || {
            type: "Fixed",
            source: "Manual",
            value: options.discount,
          }
      : (body.discountRule as DiscountRule);
  const resolvedRule =
    coupon &&
    body.discountRule === undefined &&
    (!current || couponCode !== current.couponCode)
      ? {
          type:
            coupon.type === "Percentage"
              ? ("Percentage" as const)
              : ("Fixed" as const),
          source: "Coupon" as const,
          value: Number(coupon.value),
        }
      : discountRule;
  options.discount = discountAmount(items, resolvedRule);
  const total = orderTotal(items, options);
  if (current && "paid" in current && total < current.paid)
    throw new Error(
      "The total cannot be lower than payments already received.",
    );
  return {
    title,
    ...metadata,
    inspectionIds: [...new Set(inspectionIds as string[])],
    customerId,
    vehicleId,
    dueAt: String(dueAt),
    items,
    ...options,
    discountRule: resolvedRule,
    notes: cleanText(body.notes ?? current?.notes),
    labels: cleanText(body.labels ?? current?.labels),
    signature,
    signatureRequired,
    disclosureAnswers,
    couponCode,
    policySnapshot: current?.policySnapshot ?? {
      disclaimer: String(db.replica.preferences.disclosure || ""),
      estimateDisclaimer: String(
        db.replica.preferences.estimateDisclaimer ||
          db.replica.preferences.disclosure ||
          "",
      ),
      paymentDetails: String(db.replica.preferences.paymentDetails || ""),
    },
    templateId: cleanText(body.templateId ?? current?.templateId),
    templateSnapshot: (() => {
      const template = db.replica.records.templates.find(
        (row) => row.id === (body.templateId ?? current?.templateId),
      );
      return template ? asTemplate(template) : current?.templateSnapshot;
    })(),
    archived:
      body.archived === true ||
      (body.archived === undefined && current?.archived === true),
    total,
    taxBreakdown: snapshotTaxBreakdown(db, items, options),
  };
}

export function jobDocumentBody(
  db: Database,
  order: WorkOrder,
  kind: "Invoice" | "Estimate",
) {
  return documentBody(
    db,
    {
      ...order,
      kind,
      number: "",
      templateId:
        db.replica.records.templates.find(
          (row) => row.channel === "Document" && row.type === kind,
        )?.id || "",
      createdAt: localDate(),
      invoiceDate: localDate(),
      orderDate: localDate(),
      wipAt: "",
      completedAt: "",
      paidAt: "",
      dueAt: shiftDate(localDate(), 7),
      signature: kind === "Estimate" ? "" : order.signature || "",
      archived: false,
    },
    undefined,
    { draft: true, couponSource: order },
  );
}

export function nextDocumentNumber(db: Database, kind: string) {
  const prefix =
    kind === "WorkOrder"
      ? "WO"
      : String(
          db.replica.preferences[
            kind === "Estimate" ? "estimatePrefix" : "invoicePrefix"
          ] || (kind === "Estimate" ? "EST" : "INV"),
        );
  const numbers = [...db.invoices, ...db.workOrders]
    .filter((v) =>
      v.number.toLocaleLowerCase().startsWith(`${prefix}-`.toLocaleLowerCase()),
    )
    .map((v) => Number(v.number.split("-").at(-1)) || 0);
  const value =
    Math.max(
      1000,
      ...numbers,
      kind === "Invoice"
        ? Number(db.replica.preferences.nextInvoiceNumber) - 1
        : 0,
    ) + 1;
  if (kind === "Invoice") db.replica.preferences.nextInvoiceNumber = value + 1;
  return `${prefix}-${new Date().getFullYear()}-${String(value).padStart(4, "0")}`;
}

export const replicaHandlers = [
  http.post(`${base}/payments/:id/receive`, ({ params }) => {
    const db = getDatabase();
    const payment = db.payments.find((p) => p.id === params.id);
    if (!payment) return failure("Record not found.", 404);
    if (payment.status !== "Pending") return HttpResponse.json(payment);
    try {
      receivePendingPayment(db, payment, requestActor()?.name);
    } catch (error) {
      return failure((error as Error).message);
    }
    recordLog(db, "Payment recorded.", "Payments");
    saveDatabase(db);
    return HttpResponse.json(payment);
  }),
  http.post(
    `${base}/invoices/:id/deposit-request`,
    async ({ params, request }) => {
      const db = getDatabase();
      const invoice = db.invoices.find(
        (i) => i.id === params.id && i.kind === "Invoice",
      );
      if (!invoice) return failure("Invoice not found.", 404);
      const body = (await request.json()) as Record<string, unknown> | null;
      if (
        !body ||
        typeof body.amount !== "number" ||
        (body.description !== undefined &&
          typeof body.description !== "string") ||
        (body.requestId !== undefined && typeof body.requestId !== "string")
      )
        return failure("Complete all required fields.");
      const description = body.description?.trim() || "";
      const requestId = body.requestId?.trim() || "";
      const previous =
        requestId &&
        db.payments.find(
          (row) => row.invoiceId === invoice.id && row.requestId === requestId,
        );
      if (previous) {
        if (
          previous.depositRequest &&
          previous.depositRequest.amount === body.amount &&
          previous.depositRequest.description === description
        )
          return HttpResponse.json(previous);
        return failure(
          "This request identifier was already used for different details.",
          409,
        );
      }
      if (
        !Number.isFinite(body.amount) ||
        body.amount <= 0 ||
        body.amount !== roundMoney(body.amount) ||
        body.amount > invoiceBalanceDue(invoice)
      )
        return failure(
          "Payment must be greater than zero and cannot exceed the balance due.",
        );
      const existing = pendingDepositRequest(db.payments, invoice.id);
      if (existing) {
        if (
          !requestId &&
          existing.amount === body.amount &&
          (existing.depositRequest?.description ?? "") === description
        )
          return HttpResponse.json(existing);
        return failure(
          "This invoice already has a pending deposit request.",
          409,
        );
      }
      const requestedAt = localDate();
      const payment = {
        id: newId("payment"),
        invoiceId: invoice.id,
        amount: body.amount,
        method: "Deposit" as const,
        status: "Pending" as const,
        version: 1,
        createdAt: requestedAt,
        requestId: requestId || undefined,
        depositRequest: { amount: body.amount, description, requestedAt },
        notes: description || "維修訂金",
      };
      db.payments.unshift(payment);
      recordLog(db, "已建立訂金請求", "Payments");
      saveDatabase(db);
      return HttpResponse.json(payment, { status: 201 });
    },
  ),
  http.post(`${base}/invoices/:id/send`, async ({ params, request }) => {
    const body = await request.json().catch(() => ({}));
    const result = await prepareDocumentSend(
      getDatabase(),
      String(params.id),
      body,
      renderTemplate,
    );
    if (!result.ok) return result.response;
    const { database: db, invoice } = result;
    if (!result.replayed) {
      if (db.replica.preferences.reviewRequests) {
        (invoice as unknown as Record<string, unknown>).reviewRequestedAt =
          invoice.sentAt;
        enqueueReviewInvitation(db, {
          id: invoice.id,
          kind: invoice.kind,
          channel: "Email",
          requestId: `automatic:${invoice.kind}:${invoice.id}`,
          origin: new URL(request.url).origin,
        });
      }
      recordLog(db, "Mock message sent", invoice.kind);
      saveDatabase(db);
    }
    return HttpResponse.json({
      sent: true,
      version: invoice.version,
      sentAt: invoice.sentAt,
      replayed: result.replayed,
    });
  }),
  http.get(`${base}/records/:resource`, async ({ params }) => {
    const resource = String(params.resource);
    if (!isResource(resource)) return failure("Module not found.", 404);
    const rows = getDatabase().replica.records[resource];
    return HttpResponse.json(
      resource === "accounting"
        ? visibleAccounting(rows, requestActor())
        : rows,
    );
  }),
  http.post(`${base}/records/:resource`, async ({ params, request }) => {
    await delay(150);
    const resource = String(params.resource);
    if (!isResource(resource) || resource === "activity")
      return failure("Module not found.", 404);
    const db = getDatabase();
    try {
      const body = (await request.json()) as Record<string, unknown>;
      if (
        body.requestId &&
        (body.workOrderId ||
          resource === "timeEntries" ||
          resource === "reminders" ||
          resource === "accounting")
      ) {
        const existing = db.replica.records[resource].find(
          (row) =>
            (row.operationRequestId === body.requestId ||
              row.requestId === body.requestId) &&
            (!body.workOrderId || row.workOrderId === body.workOrderId),
        );
        if (existing) {
          if (
            resource === "accounting" &&
            existing.confidential &&
            !hasAccess(requestActor(), "Accounting", "Delete")
          )
            return failure("Your role does not allow this action.", 403);
          return HttpResponse.json(existing);
        }
      }
      if (resource === "campaigns")
        return HttpResponse.json(saveCampaign(body), { status: 201 });
      if (body.workOrderId) {
        const linked = db.workOrders.find(
          (order) => order.id === body.workOrderId,
        );
        if (
          !linked ||
          (body.customerId && linked.customerId !== body.customerId) ||
          (body.vehicleId && linked.vehicleId !== body.vehicleId)
        )
          return failure("Choose the job’s customer and vehicle.");
      }
      const data =
        resource === "reminders"
          ? normalizeReminder(db, body)
          : readFields(db, resources[resource].fields as RecordField[], body);
      if (
        resource === "users" &&
        (!String(data.pin).trim() ||
          (!db.replica.records.users.some(
            (user) =>
              user.active &&
              db.replica.records.roles.find((role) => role.id === user.roleId)
                ?.systemRole === "Owner",
          ) &&
            !(
              data.active &&
              db.replica.records.roles.find((role) => role.id === data.roleId)
                ?.systemRole === "Owner"
            )))
      )
        return failure("Create an active Owner user first.");
      if (
        resource === "users" &&
        db.replica.records.users.some(
          (row) =>
            String(row.username).toLowerCase() ===
            String(data.username).toLowerCase(),
        )
      )
        return failure("A user with this username already exists.");
      if (resource === "timeEntries")
        Object.assign(data, normalizeTimeEntry(data));
      if (
        resource === "timeEntries" &&
        data.status === "Running" &&
        db.replica.records.timeEntries.some(
          (r) => r.employeeId === data.employeeId && r.status === "Running",
        )
      )
        return failure("This employee already has a running clock.");
      if (resource === "accounting") {
        if (
          body.confidential &&
          !hasAccess(requestActor(), "Accounting", "Delete")
        )
          return failure("Your role does not allow this action.", 403);
        Object.assign(data, normalizeAccountingDocument(db, body));
        if (data.status === "Paid") data.paymentStatus = "Paid";
        if (
          data.status === "Received" &&
          !adjustInventory(db, receiptMovements(data, 1))
        )
          return failure(
            "The inventory adjustment is invalid or would make stock negative.",
          );
      }
      const record: DemoRecord = {
        ...data,
        ...(body.requestId &&
        (body.workOrderId ||
          resource === "timeEntries" ||
          resource === "reminders" ||
          resource === "accounting")
          ? { operationRequestId: String(body.requestId) }
          : {}),
        id: newId(resource),
        createdAt: new Date().toISOString(),
      };
      if (resource === "templates") {
        Object.assign(record, asTemplate(record));
        db.replica.templateHistory ??= [];
        db.replica.templateHistory.unshift({
          ...asTemplate(record),
          templateId: record.id,
          revisionId: crypto.randomUUID(),
          savedAt: new Date().toISOString(),
        });
      }
      if (resource === "accounting") recordPurchaseCosts(db, record);
      db.replica.records[resource].unshift(record);
      if (resource === "reminders") {
        reconcileServiceNotifications(db, record);
        await captureNotificationTemplates(db);
      }
      const linkedOrder = db.workOrders.find(
        (order) => order.id === data.workOrderId,
      );
      if (linkedOrder)
        recordJobChange(
          db,
          linkedOrder,
          resource === "reminders" ? "已建立服務提醒" : "已新增工單紀錄",
          String(data.name || data.activity || ""),
          requestActor()?.name,
        );
      recordLog(db, "Created", resources[resource].title);
      saveDatabase(db);
      return HttpResponse.json(record, { status: 201 });
    } catch (error) {
      return failure(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.patch(`${base}/records/:resource/:id`, async ({ params, request }) => {
    await delay(150);
    const resource = String(params.resource);
    if (!isResource(resource) || resource === "activity")
      return failure("Module not found.", 404);
    const db = getDatabase();
    const record = db.replica.records[resource].find((r) => r.id === params.id);
    if (!record) return failure("Record not found.", 404);
    try {
      const body = (await request.json()) as Record<string, unknown>;
      if (
        resource === "timeEntries" &&
        body.expectedVersion !== undefined &&
        body.expectedVersion !== Number(record.version || 1)
      )
        return failure(
          "This record has changed. Reopen it to load the latest version.",
          409,
        );
      if (resource === "reminders") {
        if (
          body.expectedVersion !== undefined &&
          Number(body.expectedVersion) !== Number(record.version || 1)
        )
          return failure("This reminder changed. Reload before saving.", 409);
        Object.assign(record, normalizeReminder(db, body, record));
        reconcileServiceNotifications(db, record);
        await captureNotificationTemplates(db);
        recordLog(db, "Updated", resources[resource].title);
        saveDatabase(db);
        return HttpResponse.json(record);
      }
      if (resource === "campaigns")
        return HttpResponse.json(
          saveCampaign(
            {
              ...body,
              expectedVersion: body.expectedVersion ?? record.version,
            },
            record,
          ),
        );
      const data = readFields(
        db,
        resources[resource].fields as RecordField[],
        body,
        record,
      );
      if (resource === "roles" && safetyRole(record))
        return failure("Owner and Admin are protected full-access roles.");
      if (resource === "users") {
        if (
          db.replica.records.users.some(
            (row) =>
              row.id !== record.id &&
              String(row.username).toLowerCase() ===
                String(data.username).toLowerCase(),
          )
        )
          return failure("A user with this username already exists.");
        const owner =
          db.replica.records.roles.find((row) => row.id === record.roleId)
            ?.systemRole === "Owner";
        if (!String(data.pin).trim()) return failure("A PIN is required.");
        if (owner && data.roleId !== record.roleId)
          return failure("The Owner role cannot be changed.");
        if (
          owner &&
          !data.active &&
          !db.replica.records.users.some(
            (row) =>
              row.id !== record.id &&
              row.active &&
              db.replica.records.roles.find((role) => role.id === row.roleId)
                ?.systemRole === "Owner",
          )
        )
          return failure("Keep at least one active Owner user.");
      }
      const previousTemplate =
        resource === "templates" ? asTemplate(record) : undefined;
      if (previousTemplate) {
        data.version = previousTemplate.version + 1;
        data.updatedAt = new Date().toISOString();
        if (Object.hasOwn(body, "body")) {
          data.html = textToHtml(String(data.body));
          data.design = "";
        }
      }
      if (resource === "timeEntries")
        Object.assign(data, normalizeTimeEntry(data, record));
      if (
        resource === "timeEntries" &&
        data.status === "Running" &&
        db.replica.records.timeEntries.some(
          (r) =>
            r.id !== record.id &&
            r.employeeId === data.employeeId &&
            r.status === "Running",
        )
      )
        return failure("This employee already has a running clock.");
      if (resource === "accounting") {
        if (
          (record.confidential || body.confidential) &&
          !hasAccess(requestActor(), "Accounting", "Delete")
        )
          return failure("Your role does not allow this action.", 403);
        Object.assign(data, normalizeAccountingDocument(db, body, record));
        if (data.status === "Paid") data.paymentStatus = "Paid";
        if (
          !adjustInventory(db, [
            ...receiptMovements(record, -1),
            ...receiptMovements(data, 1),
          ])
        )
          return failure(
            "The inventory adjustment is invalid or would make stock negative.",
          );
      }
      if (resource === "accounting")
        recordPurchaseCosts(db, data as DemoRecord, record);
      if (resource === "inspections") {
        data.version = Number(record.version || 0) + 1;
        const results = inspectionResults(record).map((row) => {
          const key = Object.entries(legacyInspectionNames).find(
            ([key, name]) =>
              (row.id === key || row.name === name) && Object.hasOwn(body, key),
          )?.[0];
          return key ? { ...row, status: String(data[key]) } : row;
        });
        data.results = JSON.stringify(results);
      }
      if (resource === "inspectionTemplates")
        data.version = Number(record.version || 0) + 1;
      Object.assign(record, data);
      if (previousTemplate) {
        db.replica.templateHistory ??= [];
        if (
          !db.replica.templateHistory.some(
            (entry) =>
              entry.templateId === record.id &&
              entry.version === previousTemplate.version,
          )
        )
          db.replica.templateHistory.push({
            ...previousTemplate,
            templateId: record.id,
            revisionId: crypto.randomUUID(),
            savedAt: previousTemplate.updatedAt,
          });
        db.replica.templateHistory.unshift({
          ...asTemplate(record),
          templateId: record.id,
          revisionId: crypto.randomUUID(),
          savedAt: new Date().toISOString(),
        });
      }
      recordLog(db, "Updated", resources[resource].title);
      saveDatabase(db);
      return HttpResponse.json(record);
    } catch (error) {
      return failure(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.post(
    `${base}/records/:resource/:id/actions`,
    async ({ params, request }) => {
      await delay(180);
      const resource = String(params.resource);
      if (!isResource(resource)) return failure("Module not found.", 404);
      const db = getDatabase();
      const record = db.replica.records[resource].find(
        (r) => r.id === params.id,
      );
      if (!record) return failure("Record not found.", 404);
      const { action } = (await request.json()) as { action: string };
      if (resource === "campaigns" && action === "send") {
        try {
          record.validation = JSON.stringify(validateContacts(db, record));
          return HttpResponse.json(
            sendCampaign(
              record,
              Number(record.version),
              `legacy-send-${record.id}-${record.version}`,
            ),
          );
        } catch (error) {
          return failure(
            error instanceof Error ? error.message : "Could not send campaign.",
          );
        }
      }
      if (resource === "financing" && ["submit", "approve"].includes(action)) {
        try {
          return HttpResponse.json(
            financingAction(record, action, `legacy-${action}-${record.id}`),
          );
        } catch (error) {
          return failure(
            error instanceof Error
              ? error.message
              : "Could not update financing.",
          );
        }
      }
      const allowed: Partial<Record<ResourceKey, string[]>> = {
        accounting: ["pay", "receive", "review", "send"],
        inspections: ["complete", "send"],
        reminders: ["send", "complete", "sms"],
        campaigns: ["send"],
        timeEntries: ["start", "stop"],
        financing: ["submit", "approve"],
        leads: ["convert"],
        reviews: ["request"],
      };
      if (!allowed[resource]?.includes(action))
        return failure("Action unavailable.");
      if (resource === "accounting") {
        if (
          record.confidential &&
          !hasAccess(requestActor(), "Accounting", "Delete")
        )
          return failure("Your role does not allow this action.", 403);
        try {
          applyAccountingAction(db, record, String(action));
        } catch (error) {
          return failure(
            error instanceof Error ? error.message : "Could not save changes.",
          );
        }
      }
      if (action === "complete") record.status = "Completed";
      if (action === "sms") {
        record.smsSentAt = new Date().toISOString();
        record.status = "Sent";
      }
      if (action === "send") {
        if (record.status === "Sent" && record.emailSnapshot)
          return HttpResponse.json(record);
        if (resource === "inspections" || resource === "reminders") {
          const type =
            resource === "inspections" ? "Inspection" : "Service Reminder";
          const template = db.replica.records.templates.find(
            (row) => row.channel === "Email" && row.type === type,
          );
          const rendered = await renderTemplate(db, {
            kind: resource === "inspections" ? "Inspection" : "Reminder",
            id: record.id,
            templateId: template?.id || "",
            channel: "Email",
            formType: type,
          });
          record.emailSnapshot = JSON.stringify(rendered);
        }
        record.status = "Sent";
        record.sentAt = localDate();
        if (
          resource === "inspections" &&
          db.replica.preferences.reviewRequests
        ) {
          record.reviewRequestedAt = record.sentAt;
          enqueueReviewInvitation(db, {
            id: record.id,
            kind: "Inspection",
            channel: "Email",
            requestId: `automatic:Inspection:${record.id}`,
            origin: new URL(request.url).origin,
          });
        }
        if (resource === "campaigns") {
          const contacts = db.customers.filter(
            (c) =>
              record.audience === "All customers" || record.audience === c.tag,
          ).length;
          record.contacts = contacts;
          record.sent = contacts;
        }
      }
      if (action === "start") {
        if (
          db.replica.records.timeEntries.some(
            (r) => r.employeeId === record.employeeId && r.status === "Running",
          )
        )
          return failure("This employee already has a running clock.");
        const clock = {
          ...record,
          id: newId("timeEntries"),
          version: 1,
          operationRequestId: "",
          createdAt: new Date().toISOString(),
          startedAt: new Date().toISOString(),
          endedAt: "",
          hours: 0,
          status: "Running",
        };
        db.replica.records.timeEntries.unshift(clock);
        recordLog(db, "Started clock", "Time Tracking");
        saveDatabase(db);
        return HttpResponse.json(clock);
      }
      if (action === "stop" && record.status === "Running") {
        record.endedAt = new Date().toISOString();
        record.hours = Math.max(
          0,
          Math.round(
            (Date.now() - Date.parse(String(record.startedAt))) / 36000,
          ) / 100,
        );
        record.status = "Stopped";
        record.version = Number(record.version || 1) + 1;
        record.updatedAt = record.endedAt;
      }
      if (action === "submit") record.status = "Pending";
      if (action === "approve") {
        record.status = "Approved";
        record.transactionsEnabled = true;
      }
      if (action === "request") record.requestedAt = localDate();
      if (action === "convert" && record.status !== "Converted") {
        const existingCustomer = db.customers.find(
          (row) =>
            row.id === record.customerId ||
            (String(record.phone).replace(/\D/g, "") &&
              row.phone.replace(/\D/g, "") ===
                String(record.phone).replace(/\D/g, "")),
        );
        const customerId = existingCustomer?.id || newId("customer");
        if (
          !existingCustomer &&
          !hasAccess(requestActor(), "Customers", "Create")
        )
          return failure("Your role does not allow this action.", 403);
        if (!existingCustomer)
          db.customers.unshift({
            id: customerId,
            name: String(record.name),
            phone: String(record.phone),
            email: String(record.email ?? ""),
            address: "",
            notes: String(record.notes ?? ""),
            tag: "New",
            createdAt: localDate(),
            source: String(record.source ?? "Online booking"),
          });
        record.customerId = customerId;
        record.status = "Converted";
      }
      if (resource === "reminders") {
        record.version = Number(record.version || 1) + 1;
        record.updatedAt = new Date().toISOString();
        reconcileServiceNotifications(db, record);
        await captureNotificationTemplates(db);
      }
      const linkedOrder = db.workOrders.find(
        (order) => order.id === record.workOrderId,
      );
      if (linkedOrder)
        recordJobChange(
          db,
          linkedOrder,
          action === "start"
            ? "已開始工時計時"
            : action === "stop"
              ? "已停止工時計時"
              : "關聯紀錄已更新",
          String(record.activity || record.number || record.name || ""),
          requestActor()?.name,
        );
      recordLog(
        db,
        action === "send" || action === "request"
          ? "Mock message sent"
          : action,
        resources[resource].title,
      );
      saveDatabase(db);
      return HttpResponse.json(record);
    },
  ),
  http.post(`${base}/editor/:resource`, async ({ params, request }) => {
    await delay(180);
    const resource = String(params.resource);
    const db = getDatabase();
    try {
      const body = (await request.json()) as Record<string, unknown>;
      const requestId =
        typeof body.requestId === "string" ? body.requestId.trim() : "";
      if (resource === "appointments") {
        if (requestId) {
          const existing = db.appointments.find(
            (row) =>
              row.operationRequestId === requestId &&
              (!body.workOrderId || row.workOrderId === body.workOrderId),
          );
          if (existing) return HttpResponse.json(existing);
        }
        const data = readFields(db, appointmentFields, body);
        const schedule = readAppointmentSchedule(body);
        if (
          data.workOrderId &&
          !db.workOrders.some(
            (order) =>
              order.id === data.workOrderId &&
              order.customerId === data.customerId &&
              order.vehicleId === data.vehicleId,
          )
        )
          return failure("Choose the job’s customer and vehicle.");
        const record = {
          ...data,
          ...schedule,
          ...readAppointmentOptions(body, db.replica.preferences),
          ...(requestId && { operationRequestId: requestId }),
          id: newId("appointment"),
          createdAt: localDate(),
        };
        db.appointments.unshift(
          record as unknown as Database["appointments"][number],
        );
        reconcileAppointmentNotifications(
          db,
          record as unknown as Database["appointments"][number],
        );
        const linkedOrder = db.workOrders.find(
          (order) => order.id === data.workOrderId,
        );
        if (linkedOrder)
          recordJobChange(
            db,
            linkedOrder,
            "已建立關聯預約",
            String(data.service),
            requestActor()?.name,
          );
        await captureNotificationTemplates(db);
        recordLog(db, "Created", "Appointments");
        saveDatabase(db);
        return HttpResponse.json(record, { status: 201 });
      }
      if (resource === "workOrders" || resource === "invoices") {
        const kind =
          resource === "workOrders"
            ? "WorkOrder"
            : body.kind === "Estimate"
              ? "Estimate"
              : "Invoice";
        const commit = documentDraftCommit(db, body, kind);
        if (commit.response) return commit.response;
        const data = documentBody(db, body);
        if (
          kind === "WorkOrder" &&
          body.status &&
          !isWorkOrderStatus(db, body.status)
        )
          return failure("Choose a valid status.");
        if (
          kind === "Estimate" &&
          body.status &&
          !["Draft", "Sent", "Approved"].includes(String(body.status))
        )
          return failure("Choose a valid status.");
        const baseRecord = {
          ...data,
          id: newId(resource),
          number: data.number || nextDocumentNumber(db, kind),
          createdAt: data.createdAt || localDate(),
        };
        if (resource === "workOrders") {
          const record: WorkOrder = {
            ...baseRecord,
            status: (body.status as WorkOrder["status"]) || "Scheduled",
            technician: cleanText(body.technician),
            priority: body.priority === "High" ? "High" : "Normal",
          };
          db.workOrders.unshift(record);
          recordJobChange(db, record, "已建立工單", "", requestActor()?.name);
          if (data.couponCode) {
            const coupon = db.replica.records.coupons.find(
              (row) => row.code === data.couponCode,
            )!;
            coupon.used = Number(coupon.used || 0) + 1;
          }
          finishDocumentDraft(db, commit.draft, record);
          recordLog(db, "Created", "Job Cards");
          saveDatabase(db);
          return HttpResponse.json(record, { status: 201 });
        }
        const invoice: Invoice = {
          ...baseRecord,
          kind,
          status:
            kind === "Estimate" ? String(body.status || "Draft") : "Unpaid",
          paid: 0,
        } as Invoice;
        db.invoices.unshift(invoice);
        if (data.couponCode) {
          const coupon = db.replica.records.coupons.find(
            (row) => row.code === data.couponCode,
          )!;
          coupon.used = Number(coupon.used || 0) + 1;
        }
        finishDocumentDraft(db, commit.draft, invoice);
        recordLog(db, "Created", kind);
        saveDatabase(db);
        return HttpResponse.json(invoice, { status: 201 });
      }
      if (!(resource in coreFields)) return failure("Module not found.", 404);
      const intakeRequest =
        requestId && (resource === "customers" || resource === "vehicles");
      if (intakeRequest) {
        const existing = db[resource].find(
          (row) => row.operationRequestId === requestId,
        );
        if (existing) {
          if (
            "customerId" in existing &&
            existing.customerId !== body.customerId
          )
            return failure("This vehicle belongs to another customer.", 409);
          return HttpResponse.json(existing);
        }
      }
      const fields = coreFields[resource as keyof typeof coreFields];
      const data = readFields(
        db,
        fields,
        resource === "vehicles"
          ? {
              ...body,
              odoUnit: normalizeOdometerUnit(
                body.odoUnit,
                normalizeOdometerUnit(db.replica.preferences.odoUnit),
              ),
            }
          : body,
      );
      if (
        resource === "vehicles" &&
        db.vehicles.some(
          (v) => v.plate.toLowerCase() === String(data.plate).toLowerCase(),
        )
      )
        return failure("A vehicle with this plate already exists.");
      if (
        resource === "parts" &&
        db.parts.some(
          (p) => p.sku.toLowerCase() === String(data.sku).toLowerCase(),
        )
      )
        return failure("An item with this SKU already exists.");
      const record = {
        ...data,
        id: newId(resource),
        createdAt: localDate(),
        ...(intakeRequest && { operationRequestId: requestId }),
      };
      (
        db[resource as "customers" | "vehicles" | "parts"] as unknown as Record<
          string,
          unknown
        >[]
      ).unshift(record);
      recordLog(db, "Created", resource);
      saveDatabase(db);
      return HttpResponse.json(record, { status: 201 });
    } catch (error) {
      return failure(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.patch(`${base}/editor/:resource/:id`, async ({ params, request }) => {
    await delay(160);
    const resource = String(params.resource);
    const db = getDatabase();
    if (!isCore(resource) || resource === "payments")
      return failure("Module not found.", 404);
    const current = db[resource].find((r) => r.id === params.id);
    if (!current) return failure("Record not found.", 404);
    try {
      const body = (await request.json()) as Record<string, unknown>;
      const commit = documentDraftCommit(
        db,
        body,
        resource === "workOrders"
          ? "WorkOrder"
          : (current as Invoice).kind === "Estimate"
            ? "Estimate"
            : "Invoice",
        current.id,
      );
      if (body.draftId && commit.response) return commit.response;
      if (
        (resource === "workOrders" || resource === "invoices") &&
        body.expectedVersion !== undefined &&
        Number(body.expectedVersion) !== ((current as WorkOrder).version || 1)
      )
        return failure(
          "This job changed in another window. Reload before saving.",
          409,
        );
      if (
        resource === "workOrders" &&
        body.archived === true &&
        db.replica.records.timeEntries.some(
          (entry) =>
            entry.workOrderId === current.id && entry.status === "Running",
        )
      )
        return failure("Stop this job's running clocks before archiving.");
      const archiveChanged =
        body.archived !== undefined &&
        body.archived !== (current as WorkOrder).archived;
      if (resource === "appointments") {
        const appointment = current as Database["appointments"][number];
        const reminders = appointmentReminderChoices(appointment);
        if (
          (body.expectedWorkOrderId !== undefined &&
            body.expectedWorkOrderId !== (appointment.workOrderId || "")) ||
          (body.expectedCustomerId !== undefined &&
            body.expectedCustomerId !== appointment.customerId) ||
          (body.expectedVehicleId !== undefined &&
            body.expectedVehicleId !== appointment.vehicleId) ||
          (body.expectedStatus !== undefined &&
            body.expectedStatus !== appointment.status) ||
          (body.expectedEmailReminder !== undefined &&
            body.expectedEmailReminder !== reminders.emailReminder) ||
          (body.expectedSmsReminder !== undefined &&
            body.expectedSmsReminder !== reminders.smsReminder)
        )
          return failure(
            "This appointment changed. Reopen it before saving.",
            409,
          );
        if (
          (body.expectedStart !== undefined &&
            body.expectedStart !== `${appointment.date}T${appointment.time}`) ||
          (body.expectedEnd !== undefined &&
            body.expectedEnd !== appointmentEnd(appointment))
        )
          return failure(
            "This appointment was rescheduled. Reopen it before saving.",
            409,
          );
        const data = readFields(
          db,
          appointmentFields,
          body,
          current as unknown as DemoRecord,
        );
        const schedule = readAppointmentSchedule(body, appointment);
        if (
          data.workOrderId &&
          !db.workOrders.some(
            (order) =>
              order.id === data.workOrderId &&
              order.customerId === data.customerId &&
              order.vehicleId === data.vehicleId,
          )
        )
          return failure("Choose the job’s customer and vehicle.");
        const options = readAppointmentOptions(
          body,
          db.replica.preferences,
          appointment,
        );
        if (data.customerId !== appointment.customerId) {
          delete appointment.contactPhone;
          delete appointment.contactEmail;
        }
        Object.assign(appointment, data, schedule, options, {
          updatedAt: new Date().toISOString(),
        });
        reconcileAppointmentNotifications(
          db,
          current as Database["appointments"][number],
        );
        await captureNotificationTemplates(db);
        recordLog(db, "Updated", "Appointments");
        saveDatabase(db);
        return HttpResponse.json(current);
      }
      if (resource === "workOrders" || resource === "invoices") {
        const data = documentBody(db, body, current as WorkOrder | Invoice);
        if (
          body.status &&
          !(resource === "workOrders"
            ? workOrderStatuses(db).includes(body.status as never)
            : validInvoiceStatus(String(body.status)))
        )
          return failure("Choose a valid status.");
        const oldCode = (current as WorkOrder | Invoice).couponCode;
        if (data.couponCode !== oldCode) {
          const previous = db.replica.records.coupons.find(
            (row) => row.code === oldCode,
          );
          if (previous)
            previous.used = Math.max(0, Number(previous.used || 0) - 1);
          const coupon = db.replica.records.coupons.find(
            (row) => row.code === data.couponCode,
          );
          if (coupon) coupon.used = Number(coupon.used || 0) + 1;
        }
        if (resource === "invoices" && "paid" in current) {
          const invoice = current as Invoice;
          Object.assign(current, data, { version: (invoice.version || 1) + 1 });
          if (invoice.kind === "Invoice") refreshInvoicePaymentStatus(invoice);
          else
            invoice.status = String(
              body.status ?? invoice.status,
            ) as Invoice["status"];
        } else {
          Object.assign(current, data, {
            technician: cleanText(
              body.technician ?? (current as WorkOrder).technician,
            ),
            priority:
              (body.priority ?? (current as WorkOrder).priority) === "High"
                ? "High"
                : "Normal",
          });
          const order = current as WorkOrder;
          if (body.status && order.status !== body.status)
            setJobStatus(db, order, String(body.status), requestActor()?.name);
          else
            recordJobChange(
              db,
              order,
              archiveChanged
                ? body.archived
                  ? "工單已封存"
                  : "工單已恢復"
                : "工單內容已更新",
              "",
              requestActor()?.name,
            );
        }
        for (const key of ["wipAt", "completedAt"] as const) {
          if (resource === "workOrders" && body[key] !== undefined)
            (current as WorkOrder)[key] = String(body[key]);
        }
        (current as WorkOrder | Invoice).updatedAt = new Date().toISOString();
        finishDocumentDraft(db, commit.draft, current as WorkOrder | Invoice);
      } else {
        const fields = coreFields[resource as keyof typeof coreFields];
        const data = readFields(
          db,
          fields,
          body,
          current as unknown as DemoRecord,
        );
        if (
          resource === "vehicles" &&
          db.vehicles.some(
            (v) =>
              v.id !== current.id &&
              v.plate.toLowerCase() === String(data.plate).toLowerCase(),
          )
        )
          return failure("A vehicle with this plate already exists.");
        if (
          resource === "parts" &&
          db.parts.some(
            (p) =>
              p.id !== current.id &&
              p.sku.toLowerCase() === String(data.sku).toLowerCase(),
          )
        )
          return failure("An item with this SKU already exists.");
        if (
          resource === "vehicles" &&
          data.customerId !==
            (current as Database["vehicles"][number]).customerId &&
          [...db.workOrders, ...db.invoices, ...db.appointments].some(
            (r) => r.vehicleId === current.id,
          )
        )
          return failure(
            "Keep the existing owner for a vehicle with service history.",
          );
        if (resource === "parts")
          recordManualInventoryCost(
            db,
            current.id,
            (current as Database["parts"][number]).cost,
            Number(data.cost),
          );
        Object.assign(current, data, { updatedAt: new Date().toISOString() });
      }
      recordLog(db, "Updated", resource);
      saveDatabase(db);
      return HttpResponse.json(current);
    } catch (error) {
      return failure(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.post(`${base}/delete-records`, async ({ request }) => {
    await delay(120);
    const { resource, ids } = (await request.json()) as {
      resource: string;
      ids: string[];
    };
    const db = getDatabase();
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.some((id) => typeof id !== "string")
    )
      return failure("Select records first.");
    if (resource === "activity" || (!isCore(resource) && !isResource(resource)))
      return failure("Action unavailable.");
    const rows = (isCore(resource)
      ? db[resource]
      : db.replica.records[resource as ResourceKey]) as unknown as Record<
      string,
      unknown
    >[];
    const selected = rows.filter((r) => ids.includes(String(r.id)));
    if (
      resource === "roles" &&
      selected.some((row) => safetyRole(row as DemoRecord))
    )
      return failure("Owner and Admin are protected full-access roles.");
    if (
      resource === "users" &&
      !db.replica.records.users.some(
        (row) =>
          !ids.includes(row.id) &&
          row.active &&
          db.replica.records.roles.find((role) => role.id === row.roleId)
            ?.systemRole === "Owner",
      )
    )
      return failure("Keep at least one active Owner user.");
    if (selected.length !== new Set(ids).size)
      return failure("Record not found.", 404);
    if (
      selected.some(
        (r) =>
          referencesExist(db, resource, String(r.id)) ||
          Number(r.paid ?? 0) > 0,
      )
    )
      return failure(
        "This record has linked history. Remove its references before deleting it.",
      );
    if (
      resource === "accounting" &&
      !adjustInventory(
        db,
        selected.flatMap((record) => receiptMovements(record, -1)),
      )
    )
      return failure(
        "The inventory adjustment is invalid or would make stock negative.",
      );
    if (resource === "accounting")
      for (const record of selected)
        deactivatePurchaseCosts(db, String(record.id));
    if (resource === "templates")
      for (const record of [...db.invoices, ...db.workOrders]) {
        const template = selected.find((row) => row.id === record.templateId);
        if (template)
          record.templateSnapshot = asTemplate(
            template as unknown as DemoRecord,
          );
      }
    db.replica.trash.unshift(
      ...selected.map((record) => ({
        id: newId("trash"),
        resource,
        record: structuredClone(record),
        deletedAt: new Date().toISOString(),
      })),
    );
    if (resource === "payments") {
      for (const payment of selected) {
        const invoice = db.invoices.find((i) => i.id === payment.invoiceId);
        if (invoice && payment.status !== "Pending") {
          invoice.paid = Math.max(
            0,
            Math.round(
              (invoice.paid -
                netPaymentAmount(
                  payment as unknown as import("@/lib/types").Payment,
                )) *
                100,
            ) / 100,
          );
          recordInvoicePaymentChange(invoice, requestActor()?.name);
          invoice.paidAt = lastPaymentDate(
            db.payments.filter((payment) => !ids.includes(payment.id)),
            invoice.id,
          );
          const customer = db.customers.find(
            (c) => c.id === invoice.customerId,
          );
          if (payment.method === "Account Credit" && customer)
            customer.credit =
              (customer.credit ?? 0) +
              netPaymentAmount(
                payment as unknown as import("@/lib/types").Payment,
              );
        }
      }
    }
    for (let index = rows.length - 1; index >= 0; index--)
      if (ids.includes(String(rows[index].id))) rows.splice(index, 1);
    reconcileNotifications(db);
    recordLog(db, "Deleted", resource);
    saveDatabase(db);
    return HttpResponse.json({ deleted: selected.length });
  }),
  http.patch(`${base}/preferences`, async ({ request }) => {
    const body = (await request.json()) as Record<string, unknown>;
    const db = getDatabase();
    const entries = Object.entries(body);
    if (
      entries.some(
        ([, value]) =>
          !["string", "number", "boolean"].includes(typeof value) &&
          !(Array.isArray(value) && value.every((v) => typeof v === "string")),
      )
    )
      return failure("Choose valid options.");
    try {
      validateBusinessPreferences(body);
      for (const panel of Object.values(preferencePanels)) {
        if (panel.fields.some((field) => Object.hasOwn(body, field.key)))
          readFields(db, panel.fields, body, db.replica.preferences);
      }
    } catch (e) {
      return failure(e instanceof Error ? e.message : "Choose valid options.");
    }
    if (
      ["posFeePercent", "posFeeFixed"].some(
        (key) =>
          body[key] !== undefined &&
          (typeof body[key] !== "number" ||
            !Number.isFinite(body[key]) ||
            Number(body[key]) < 0),
      )
    )
      return failure("Enter a valid non-negative number.");
    if (body.posFeePercent !== undefined && Number(body.posFeePercent) > 100)
      return failure("Enter a percentage between 0 and 100.");
    if (
      body.posFeePaidByClient !== undefined &&
      typeof body.posFeePaidByClient !== "boolean"
    )
      return failure("Choose valid options.");
    if (
      body.posFeeLabel !== undefined &&
      (typeof body.posFeeLabel !== "string" ||
        !body.posFeeLabel.trim() ||
        body.posFeeLabel.length > 80)
    )
      return failure("Enter a fee label of up to 80 characters.");
    if (
      body.posFeeType !== undefined &&
      !["Fixed", "Percent"].includes(String(body.posFeeType))
    )
      return failure("Choose a valid fee type.");
    if (
      body.posFeeValue !== undefined &&
      (typeof body.posFeeValue !== "number" ||
        !Number.isFinite(body.posFeeValue) ||
        body.posFeeValue < 0)
    )
      return failure("Enter a valid non-negative number.");
    if (
      (body.posFeeType ?? db.replica.preferences.posFeeType) === "Percent" &&
      Number(body.posFeeValue ?? db.replica.preferences.posFeeValue ?? 0) > 100
    )
      return failure("Enter a percentage between 0 and 100.");
    if (body.taxRate !== undefined && Number(body.taxRate) > 100)
      return failure("Enter a tax rate between 0 and 100.");
    for (const key of ["workingFrom", "workingTo", "lunchFrom", "lunchTo"])
      if (body[key] && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(body[key])))
        return failure("Use a time in HH:MM format.");
    if (
      (body.workingFrom || body.workingTo) &&
      String(body.workingFrom ?? db.replica.preferences.workingFrom) >=
        String(body.workingTo ?? db.replica.preferences.workingTo)
    )
      return failure("Closing time must be after opening time.");
    try {
      applyLegacyBookingPreferences(db, body);
    } catch (error) {
      return failure(
        error instanceof Error
          ? error.message
          : "Choose valid booking settings.",
      );
    }
    for (const [key, value] of entries)
      db.replica.preferences[key] = value as RecordValue;
    if (Object.hasOwn(body, "taxRate"))
      db.replica.preferences.useIndividualTaxRates = false;
    if (
      Object.hasOwn(body, "laborRates") ||
      Object.hasOwn(body, "defaultLaborRate")
    ) {
      const rate = readRules<LaborRate>(db.replica.preferences.laborRates).find(
        (row) => row.id === db.replica.preferences.defaultLaborRate,
      );
      if (rate) db.settings.laborRate = rate.rate;
    }
    reconcileNotifications(db);
    await captureNotificationTemplates(db);
    recordLog(db, "Updated", "Settings");
    saveDatabase(db);
    return HttpResponse.json(db.replica.preferences);
  }),
  http.post(`${base}/email/test`, async ({ request }) => {
    await delay(200);
    const body = (await request.json()) as Record<string, unknown>;
    if (
      !cleanText(body.smtpHost) ||
      !cleanText(body.smtpEmail) ||
      !Number.isFinite(Number(body.smtpPort))
    )
      return failure("Complete all required fields.");
    const db = getDatabase();
    Object.assign(db.replica.preferences, body, {
      smtpConnected: true,
      smtpVerifiedAt: new Date().toISOString(),
    });
    recordLog(db, "Mock email test", "Email Setup");
    saveDatabase(db);
    return HttpResponse.json({ verified: true });
  }),
  http.post(
    `${base}/integrations/:provider/sync`,
    async ({ params, request }) => {
      const db = getDatabase();
      const provider = String(params.provider);
      if (!db.replica.preferences[`integration.${provider}`])
        return failure("Connect the mock account first.");
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      let ids: string[] = [];
      let resource = "";
      let count =
        db.customers.length +
        db.parts.length +
        db.replica.records.services.length +
        db.invoices.filter((row) => row.kind === "Invoice").length;
      if (provider === "QuickBooks" && body.resource) {
        resource = String(body.resource);
        if (
          !["customers", "payments"].includes(resource) ||
          !Array.isArray(body.ids) ||
          !body.ids.length
        )
          return failure("Choose records to synchronize.");
        const accessModule =
          resource === "customers" ? "Customers" : "Payments";
        if (!hasAccess(requestActor(), accessModule, "Edit"))
          return failure("Your role does not allow this action.", 403);
        const records = resource === "customers" ? db.customers : db.payments;
        ids = [...new Set(body.ids.map(String))];
        if (ids.some((id) => !records.some((row) => row.id === id)))
          return failure("Record not found.", 404);
        count = ids.length;
        const syncedAt = new Date().toISOString();
        for (const row of records.filter((row) => ids.includes(row.id)))
          Object.assign(row, { quickBooksSyncedAt: syncedAt });
      }
      db.replica.preferences[`sync.${provider}`] = new Date().toISOString();
      addActivity(db, {
        user: requestActor()?.name,
        action: "已模擬同步會計資料",
        resource: resource || provider,
        details: `${provider} · ${count} 筆`,
      });
      saveDatabase(db);
      return HttpResponse.json({ records: count, resource, ids });
    },
  ),
  http.post(`${base}/import`, async ({ request }) => {
    await delay(250);
    const { resource, rows } = (await request.json()) as {
      resource: string;
      rows: Record<string, unknown>[];
    };
    if (
      !["customers", "vehicles", "parts", "vendors"].includes(resource) ||
      !Array.isArray(rows) ||
      !rows.length
    )
      return failure("Choose a supported import source and records.");
    if (rows.length > 500)
      return failure("Import up to 500 records at a time.");
    const db = getDatabase();
    const fields =
      resource === "vendors"
        ? resources.vendors.fields
        : coreFields[resource as keyof typeof coreFields];
    try {
      const records = rows.map((row, index) => {
        const normalized = { ...row };
        if (resource === "vehicles")
          normalized.odoUnit = normalizeOdometerUnit(
            row.odoUnit,
            normalizeOdometerUnit(db.replica.preferences.odoUnit),
          );
        for (const field of fields as RecordField[])
          if (field.type === "checkbox")
            normalized[field.key] =
              row[field.key] === "true" || row[field.key] === "1";
        try {
          return {
            ...readFields(db, fields as RecordField[], normalized),
            id: newId(resource),
            createdAt: localDate(),
            imported: true,
            ...(resource === "parts"
              ? { origin: "Imported", source: "CSV" }
              : {}),
          };
        } catch (e) {
          throw new Error(
            `Row ${index + 2}: ${e instanceof Error ? e.message : "Invalid data."}`,
          );
        }
      });
      const target = (resource === "vendors"
        ? db.replica.records.vendors
        : db[
            resource as "customers" | "vehicles" | "parts"
          ]) as unknown as Record<string, unknown>[];
      const unique =
        resource === "vehicles" ? "plate" : resource === "parts" ? "sku" : "";
      if (unique) {
        const identifiers = (
          [...target, ...records] as Record<string, unknown>[]
        ).map((row) => String(row[unique]).toLowerCase());
        if (new Set(identifiers).size !== identifiers.length)
          return failure("The import contains a duplicate plate or SKU.");
      }
      target.unshift(...records);
      recordLog(db, "Imported", resource);
      saveDatabase(db);
      return HttpResponse.json({ imported: records.length });
    } catch (e) {
      return failure(e instanceof Error ? e.message : "Invalid CSV.");
    }
  }),
  http.post(`${base}/trash/:id/restore`, async ({ params }) => {
    const db = getDatabase();
    const entry = db.replica.trash.find((r) => r.id === params.id);
    if (!entry) return failure("Record not found.", 404);
    const rows = (isCore(entry.resource)
      ? db[entry.resource]
      : db.replica.records[entry.resource as ResourceKey]) as unknown as Record<
      string,
      unknown
    >[];
    if (
      rows.some(
        (r) =>
          r.id === entry.record.id ||
          (entry.resource === "parts" && r.sku === entry.record.sku) ||
          (entry.resource === "vehicles" && r.plate === entry.record.plate),
      )
    )
      return failure("A record with this identifier already exists.");
    if (
      entry.resource === "timeEntries" &&
      entry.record.status === "Running" &&
      db.replica.records.timeEntries.some(
        (clock) =>
          clock.employeeId === entry.record.employeeId &&
          clock.status === "Running",
      )
    )
      return failure("This employee already has a running clock.");
    if (
      entry.resource === "payments" &&
      !db.invoices.some((invoice) => invoice.id === entry.record.invoiceId)
    )
      return failure("Invoice not found.", 404);
    if (entry.resource === "payments" && entry.record.status !== "Pending") {
      const invoice = db.invoices.find((i) => i.id === entry.record.invoiceId);
      const amount = netPaymentAmount(
        entry.record as unknown as import("@/lib/types").Payment,
      );
      if (!invoice || amount > invoice.total - invoice.paid)
        return failure(
          "Payment must be greater than zero and cannot exceed the balance due.",
        );
      const customer = db.customers.find((c) => c.id === invoice.customerId);
      if (
        entry.record.method === "Account Credit" &&
        (!customer || (customer.credit ?? 0) < amount)
      )
        return failure("The customer has insufficient account credit.");
      if (entry.record.method === "Account Credit" && customer)
        customer.credit = (customer.credit ?? 0) - amount;
      invoice.paid = Math.round((invoice.paid + amount) * 100) / 100;
      recordInvoicePaymentChange(invoice, requestActor()?.name);
      invoice.paidAt = lastPaymentDate(
        [
          ...db.payments,
          entry.record as unknown as import("@/lib/types").Payment,
        ],
        invoice.id,
      );
    }
    if (
      entry.resource === "accounting" &&
      !adjustInventory(db, receiptMovements(entry.record, 1))
    )
      return failure(
        "The inventory adjustment is invalid or would make stock negative.",
      );
    if (entry.resource === "accounting")
      recordPurchaseCosts(db, entry.record as DemoRecord);
    rows.unshift(entry.record);
    db.replica.trash = db.replica.trash.filter((r) => r.id !== entry.id);
    recordLog(db, "Restored", entry.resource);
    reconcileNotifications(db);
    saveDatabase(db);
    return HttpResponse.json({ restored: true });
  }),
  http.delete(`${base}/trash`, () => {
    const db = getDatabase();
    const deleted = db.replica.trash.length;
    db.replica.trash = [];
    recordLog(db, "Empty trash", "Settings");
    saveDatabase(db);
    return HttpResponse.json({ deleted });
  }),
  http.delete(`${base}/trash/:id`, async ({ params }) => {
    const db = getDatabase();
    db.replica.trash = db.replica.trash.filter((r) => r.id !== params.id);
    saveDatabase(db);
    return HttpResponse.json({ deleted: true });
  }),
  http.post(`${base}/diagnostics/lookup`, async ({ request }) => {
    await delay(320);
    const { vehicleId, code } = (await request.json()) as {
      vehicleId: string;
      code: string;
    };
    const db = getDatabase();
    if (!db.vehicles.some((v) => v.id === vehicleId))
      return failure("Choose an existing vehicle.");
    const codes: Record<string, [string, string]> = {
      P0300: [
        "引擎隨機或多缸失火",
        "檢查火星塞、點火線圈、進氣漏氣與燃油供應。",
      ],
      P0420: [
        "觸媒系統效率低於標準",
        "檢查排氣洩漏、含氧感知器訊號與觸媒狀態。",
      ],
      P0171: [
        "燃油修正過稀（第一缸列）",
        "檢查空氣流量計、進氣管路及燃油壓力。",
      ],
      P0128: [
        "冷卻液溫度低於節溫器調節溫度",
        "檢查節溫器、水溫感知器與冷卻液液位。",
      ],
      P0562: ["系統電壓過低", "檢查電瓶、發電機輸出與接地線。"],
    };
    const normalized = cleanText(code).toUpperCase();
    if (!/^P\d{4}$/.test(normalized))
      return failure("Enter a DTC such as P0300.");
    const result = codes[normalized] ?? [
      "此故障碼需要進一步檢查",
      "依車型維修資料檢查線路、感知器與相關系統。",
    ];
    const record: DemoRecord = {
      id: newId("diagnostics"),
      createdAt: new Date().toISOString(),
      vehicleId,
      code: normalized,
      description: result[0],
      recommendation: result[1],
      severity: "Attention",
    };
    db.replica.records.diagnostics.unshift(record);
    recordLog(db, "Mock diagnosis", "Diagnose");
    saveDatabase(db);
    return HttpResponse.json(record);
  }),
  http.get(`${base}/obd/live`, async () => {
    await delay(120);
    const tick = Math.floor(Date.now() / 2000) % 8;
    return HttpResponse.json({
      connected: true,
      device: "ELM327-DEMO",
      rpm: 780 + tick * 12,
      coolant: 88 + (tick % 3),
      voltage: 14.1 + (tick % 3) / 10,
      speed: 0,
      intake: 29 + tick,
      throttle: 8 + tick / 2,
      codes: getDatabase().replica.preferences.obdCleared
        ? []
        : ["P0300", "P0420"],
    });
  }),
  http.post(`${base}/obd/clear`, () => {
    const db = getDatabase();
    db.replica.preferences.obdCleared = true;
    recordLog(db, "Cleared mock DTCs", "OBD Scanner");
    saveDatabase(db);
    return HttpResponse.json({ cleared: true });
  }),
  http.get(`${base}/vehicle-info/:id`, ({ params }) => {
    const vehicle = getDatabase().vehicles.find((v) => v.id === params.id);
    if (!vehicle) return failure("Choose an existing vehicle.");
    return HttpResponse.json({
      vin: vehicle.vin,
      engine: vehicle.engine || "2.0L 汽油引擎（示範資料）",
      maintenance: [
        "每 10,000 公里或六個月更換機油與濾芯。",
        "每 20,000 公里檢查煞車與輪胎。",
        "依車況檢查變速箱油與冷卻液。",
      ],
      recalls: ["示範召回紀錄：安全帶預縮器檢查，狀態待確認。"],
      tsb: [
        "示範技術通報：冷車怠速震動檢查程序。",
        "示範技術通報：電瓶健康狀態確認流程。",
      ],
      warranty: "示範保固：基本保固三年或十萬公里，以先到者為準。",
    });
  }),
  http.post(`${base}/labor-guides/assist`, async ({ request }) => {
    await delay(350);
    const { question, vehicleId } = (await request.json()) as {
      question: string;
      vehicleId: string;
    };
    if (
      !cleanText(question) ||
      !getDatabase().vehicles.some((v) => v.id === vehicleId)
    )
      return failure("Choose a vehicle and describe the issue.");
    return HttpResponse.json({
      answer:
        "示範診斷建議\n1. 確認電瓶電壓與充電電壓。\n2. 讀取故障碼並記錄發生條件。\n3. 檢查相關保險絲、接地與線路接頭。\n4. 量測電源與訊號後，依結果安排後續檢修。\n預估基本檢測工時 0.5 小時。",
    });
  }),
  http.post(`${base}/labor-guides/work-order`, async ({ request }) => {
    const db = getDatabase();
    const { vehicleId, serviceIds } = (await request.json()) as {
      vehicleId: string;
      serviceIds: string[];
    };
    const vehicle = db.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle || !Array.isArray(serviceIds) || !serviceIds.length)
      return failure("Choose a vehicle and at least one service.");
    const services = db.replica.records.services.filter((s) =>
      serviceIds.includes(s.id),
    );
    if (services.length !== new Set(serviceIds).size)
      return failure("The linked record is unavailable.");
    const record: WorkOrder = {
      id: newId("order"),
      number: nextDocumentNumber(db, "WorkOrder"),
      customerId: vehicle.customerId,
      vehicleId,
      title: services.map((s) => s.name).join("、"),
      notes: "由工時指南建立。",
      status:
        workflow(db).columns.find((column) => column.id === "created")
          ?.status || "Scheduled",
      technician: "",
      priority: "Normal",
      createdAt: localDate(),
      dueAt: localDate(),
      taxRate: Number(db.replica.preferences.taxRate || 0),
      items: services.map((service) =>
        serviceDocumentLine(db, service, vehicle.customerId, newId("item")),
      ),
    };
    db.workOrders.unshift(record);
    recordLog(db, "Created", "Job Cards");
    saveDatabase(db);
    return HttpResponse.json(record, { status: 201 });
  }),
  http.post(`${base}/booking`, async ({ request }) => {
    await delay(240);
    const db = getDatabase();
    const preferences = db.replica.preferences;
    const body = (await request.json()) as Record<string, unknown>;
    if (!preferences.bookingEnabled)
      return failure("Online booking is currently disabled.");
    const service = db.replica.records.services.find(
      (s) => s.id === body.serviceId,
    );
    if (
      !service ||
      !cleanText(body.name) ||
      (preferences.bookingRequiredPhone && !cleanText(body.phone)) ||
      !validDate(body.date) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.time))
    )
      return failure("Complete all required fields.");
    const date = String(body.date);
    const time = String(body.time);
    const weekday = new Date(`${date}T12:00:00`).getDay();
    const duration = Math.max(15, Number(service.duration) * 60);
    const minutes = (value: string) =>
      Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
    const start = minutes(time);
    const end = start + duration;
    const bookingTime = Date.parse(`${date}T${time}:00`);
    if (bookingTime < Date.now() + Number(preferences.advanceHours) * 3600000)
      return failure("Choose a time after the required advance notice.");
    if (
      (weekday === 0 && !preferences.sunday) ||
      (weekday === 6 && !preferences.saturday) ||
      String(preferences.daysOff).split(/\s+/).includes(date)
    )
      return failure("The shop is closed on this date.");
    if (
      start < minutes(String(preferences.workingFrom)) ||
      end > minutes(String(preferences.workingTo)) ||
      (start < minutes(String(preferences.lunchTo)) &&
        end > minutes(String(preferences.lunchFrom)))
    )
      return failure(
        "Choose a time within working hours and outside the lunch break.",
      );
    if (
      peakOccupancy(occupiedIntervals(db.appointments, date), start, end) >=
      Number(preferences.maxAppointments)
    )
      return failure("This time slot is full. Choose another time.");
    if (
      preferences.bookingRequiredVehicle &&
      (!cleanText(body.make) ||
        !cleanText(body.model) ||
        !cleanText(body.plate))
    )
      return failure("Complete all required fields.");
    const plate = cleanText(body.plate).toUpperCase();
    const existingVehicle = plate
      ? db.vehicles.find((v) => v.plate.toUpperCase() === plate)
      : undefined;
    const existingCustomer = db.customers.find(
      (c) =>
        c.phone &&
        c.phone.replaceAll(/\D/g, "") ===
          cleanText(body.phone).replaceAll(/\D/g, ""),
    );
    if (
      existingVehicle &&
      (!existingCustomer || existingVehicle.customerId !== existingCustomer.id)
    )
      return failure(
        "This vehicle is already linked to another customer. Contact the shop to book.",
      );
    const customerId = existingCustomer?.id ?? newId("customer");
    const vehicleId = existingVehicle?.id ?? newId("vehicle");
    if (!existingCustomer)
      db.customers.unshift({
        id: customerId,
        name: cleanText(body.name),
        phone: cleanText(body.phone),
        email: cleanText(body.email),
        address: "",
        notes: cleanText(body.notes),
        tag: "New",
        createdAt: localDate(),
        source: "Online booking",
      });
    if (!existingVehicle)
      db.vehicles.unshift({
        id: vehicleId,
        customerId,
        make: cleanText(body.make) || "待確認",
        model: cleanText(body.model) || "待確認",
        plate: plate || `DEMO-${db.vehicles.length + 1}`,
        year: new Date().getFullYear(),
        mileage: 0,
        odoUnit: normalizeOdometerUnit(db.replica.preferences.odoUnit),
        vin: "",
        notes: "線上預約建立，車輛資料待進廠確認。",
      });
    const appointment = {
      id: newId("appointment"),
      customerId,
      vehicleId,
      service: String(service.name),
      ...readAppointmentSchedule({ date, time, duration }),
      technician: "",
      ...readAppointmentOptions(
        { confirmed: preferences.bookingAutoConfirm === true },
        preferences,
      ),
      source: "Online" as const,
      notes: cleanText(body.notes),
    };
    db.appointments.push(appointment);
    db.replica.records.leads.unshift({
      id: newId("lead"),
      createdAt: new Date().toISOString(),
      name: cleanText(body.name),
      phone: cleanText(body.phone),
      email: cleanText(body.email),
      vehicle: `${body.make ?? ""} ${body.model ?? ""}`,
      appointmentAt: `${date}T${time}`,
      source: "Online booking",
      status: "New",
      notes: cleanText(body.notes),
      customerId,
    });
    recordLog(db, "Mock online booking", "Appointments");
    reconcileAppointmentNotifications(db, appointment);
    await captureNotificationTemplates(db);
    saveDatabase(db);
    return HttpResponse.json(appointment, { status: 201 });
  }),
];
