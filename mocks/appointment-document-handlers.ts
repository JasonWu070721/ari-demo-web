import { delay, HttpResponse } from "msw";
import { addActivity } from "@/lib/activity";
import { defaultLaborPrice } from "@/lib/business-rules";
import { documentLineTax } from "@/lib/document-lines";
import { localDate, shiftDate } from "@/lib/format";
import {
  appointmentDocument,
  appointmentWorkOrder,
  recordJobChange,
} from "@/lib/job-cards";
import { hasAccess } from "@/lib/session";
import type { Appointment, Database, Invoice, WorkOrder } from "@/lib/types";
import { workflow } from "@/lib/workflow";
import { requestActor } from "./access";
import { getDatabase, saveDatabase } from "./database";
import { mockHttp as http } from "./http";
import { createJobDocument } from "./job-card-handlers";
import { documentBody, nextDocumentNumber } from "./replica-handlers";

const base = "*/api/v1/appointments/:id";
const failure = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
const denied = () => failure("Your role does not allow this action.", 403);

function appointmentDocumentFields(
  db: Database,
  appointment: Appointment,
  kind: "WorkOrder" | Invoice["kind"],
) {
  const { customerId, vehicleId, service, notes, date } = appointment;
  const customer = db.customers.find((row) => row.id === customerId);
  const formType = kind === "WorkOrder" ? "Job Card" : kind;
  const today = localDate();
  return documentBody(
    db,
    {
      kind,
      customerId,
      vehicleId,
      title: service,
      notes,
      createdAt: today,
      scheduledDate: date,
      dueAt: kind === "WorkOrder" ? date : shiftDate(today, 7),
      taxRate: customer?.taxExempt
        ? 0
        : Number(db.replica.preferences.taxRate || 0),
      templateId: db.replica.records.templates.find(
        (row) => row.channel === "Document" && row.type === formType,
      )?.id,
      items: [
        {
          id: `item-${crypto.randomUUID()}`,
          name: service,
          description: notes,
          type: "Labor",
          quantity: 1,
          price: defaultLaborPrice(db, customerId),
          pricingMode: db.replica.preferences.laborRateFixed
            ? "Fixed"
            : "Hourly",
          ...documentLineTax(db, "Labor", customerId),
        },
      ],
    },
    undefined,
    { draft: true },
  );
}

export const appointmentDocumentHandlers = [
  http.post(`${base}/work-order`, async ({ params }) => {
    await delay(240);
    const db = getDatabase();
    const appointment = db.appointments.find((row) => row.id === params.id);
    if (!appointment) return failure("Appointment not found.", 404);
    const actor = requestActor();
    if (!hasAccess(actor, "Work orders", "Create")) return denied();
    const existing = appointmentWorkOrder(db, appointment);
    if (existing) return HttpResponse.json(existing);
    if (appointment.status === "Cancelled")
      return failure("A cancelled appointment cannot create a work order.");
    if (db.workOrders.some((row) => row.id === appointment.workOrderId))
      return failure("Choose the job’s customer and vehicle.");

    const fields = appointmentDocumentFields(db, appointment, "WorkOrder");
    const state = workflow(db);
    const checkedIn = appointment.status === "Checked in";
    const status = state.columns.find(
      (column) => column.id === (checkedIn ? "wip" : "created"),
    )?.status;
    const order: WorkOrder = {
      ...fields,
      id: `order-${crypto.randomUUID()}`,
      number: nextDocumentNumber(db, "WorkOrder"),
      status: status || (checkedIn ? "In progress" : "Scheduled"),
      technician: appointment.technician,
      priority: "Normal",
      createdAt: fields.createdAt || localDate(),
      ...(checkedIn ? { wipAt: new Date().toISOString() } : {}),
    };
    db.workOrders.unshift(order);
    db.replica.workflow = state;
    state.order.unshift(order.id);
    appointment.workOrderId = order.id;
    for (const row of db.invoices) {
      if (
        row.appointmentId !== appointment.id ||
        row.workOrderId ||
        row.customerId !== order.customerId ||
        row.vehicleId !== order.vehicleId
      )
        continue;
      row.workOrderId = order.id;
      row.version = (row.version || 1) + 1;
      row.updatedAt = new Date().toISOString();
    }
    recordJobChange(
      db,
      order,
      "由預約建立工單",
      appointment.service,
      actor?.name,
    );
    saveDatabase(db);
    return HttpResponse.json(order, { status: 201 });
  }),
  http.post(`${base}/document`, async ({ params, request }) => {
    const db = getDatabase();
    const appointment = db.appointments.find((row) => row.id === params.id);
    if (!appointment) return failure("Appointment not found.", 404);
    const body = (await request.json()) as { kind?: unknown };
    const { kind } = body;
    if (kind !== "Estimate" && kind !== "Invoice")
      return failure("Choose a valid document type.");
    const actor = requestActor();
    if (
      !hasAccess(
        actor,
        kind === "Estimate" ? "Estimates" : "Invoices",
        "Create",
      )
    )
      return denied();
    const existing = appointmentDocument(db, appointment, kind);
    if (existing) return HttpResponse.json(existing);
    if (appointment.status === "Cancelled")
      return failure("A cancelled appointment cannot create new documents.");
    const order = appointmentWorkOrder(db, appointment);
    if (order && !hasAccess(actor, "Work orders")) return denied();
    if (
      !order &&
      db.workOrders.some((row) => row.id === appointment.workOrderId)
    )
      return failure("Choose the job’s customer and vehicle.");

    let invoice: Invoice;
    if (order) {
      invoice = createJobDocument(db, order, kind, appointment.id);
    } else {
      const fields = appointmentDocumentFields(db, appointment, kind);
      invoice = {
        ...fields,
        id: `${kind.toLowerCase()}-${crypto.randomUUID()}`,
        number: nextDocumentNumber(db, kind),
        kind,
        appointmentId: appointment.id,
        status: kind === "Estimate" ? "Draft" : "Unpaid",
        paid: 0,
        createdAt: fields.createdAt || localDate(),
        updatedAt: new Date().toISOString(),
      };
      db.invoices.unshift(invoice);
    }
    addActivity(db, {
      user: actor?.name,
      role: actor?.role,
      action: "Created",
      resource: kind,
    });
    saveDatabase(db);
    return HttpResponse.json(invoice, { status: 201 });
  }),
];
