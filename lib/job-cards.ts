import type { Appointment, Database, Invoice, WorkOrder } from "./types";

function sameVehicle(left: Appointment, right: Invoice | WorkOrder) {
  return (
    left.customerId === right.customerId && left.vehicleId === right.vehicleId
  );
}

export function appointmentWorkOrder(db: Database, appointment: Appointment) {
  return db.workOrders.find(
    (order) =>
      order.id === appointment.workOrderId && sameVehicle(appointment, order),
  );
}

export function jobAppointments(db: Database, order: WorkOrder) {
  return db.appointments.filter(
    (appointment) =>
      appointment.workOrderId === order.id && sameVehicle(appointment, order),
  );
}

export function jobDocuments(db: Database, order: WorkOrder) {
  const appointments = new Set(jobAppointments(db, order).map((row) => row.id));
  return [
    ...db.invoices.filter((row) => row.workOrderId === order.id),
    // Earlier versions saved the appointment reference without the job reference.
    ...db.invoices.filter(
      (row) =>
        !row.workOrderId &&
        row.appointmentId &&
        appointments.has(row.appointmentId) &&
        row.customerId === order.customerId &&
        row.vehicleId === order.vehicleId,
    ),
  ];
}

export function appointmentDocument(
  db: Database,
  appointment: Appointment,
  kind: Invoice["kind"],
) {
  const order = appointmentWorkOrder(db, appointment);
  const fromJob =
    order && jobDocuments(db, order).find((row) => row.kind === kind);
  return (
    fromJob ??
    db.invoices.find(
      (row) =>
        row.appointmentId === appointment.id &&
        row.kind === kind &&
        sameVehicle(appointment, row),
    )
  );
}

export function appointmentInvoiceForEstimate(db: Database, estimate: Invoice) {
  const appointment = db.appointments.find(
    (row) => row.id === estimate.appointmentId && sameVehicle(row, estimate),
  );
  if (appointment) return appointmentDocument(db, appointment, "Invoice");
  const order = db.workOrders.find((row) => row.id === estimate.workOrderId);
  if (order && jobAppointments(db, order).length)
    return jobDocuments(db, order).find((row) => row.kind === "Invoice");
}

export interface JobAttachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  dataUrl: string;
  createdAt: string;
}
export interface JobEvent {
  id: string;
  date: string;
  actor: string;
  label: string;
  details: string;
  from?: string;
  to?: string;
}
export interface JobDetails {
  attachments: JobAttachment[];
  history: JobEvent[];
}
export interface PurchaseLine {
  id: string;
  partId: string;
  name: string;
  quantity: number;
  cost: number;
}
export function jobDetails(db: Database, id: string): JobDetails {
  db.replica.jobDetails ??= {};
  db.replica.jobDetails[id] ??= { attachments: [], history: [] };
  return db.replica.jobDetails[id];
}
export function recordJobChange(
  db: Database,
  order: WorkOrder,
  label: string,
  details = "",
  actor = db.settings.owner,
  transition?: { from: string; to: string },
) {
  const date = new Date().toISOString();
  order.version = (order.version || 0) + 1;
  order.updatedAt = date;
  jobDetails(db, order.id).history.unshift({
    id: crypto.randomUUID(),
    date,
    actor,
    label,
    details,
    ...transition,
  });
}
export function setJobStatus(
  db: Database,
  order: WorkOrder,
  status: string,
  actor?: string,
) {
  if (order.status === status) return;
  const from = order.status;
  order.status = status;
  const now = new Date().toISOString();
  if (status === "In progress") order.wipAt = now;
  if (["Completed", "Ready for pickup"].includes(status))
    order.completedAt = now;
  recordJobChange(db, order, "工單狀態已更新", "", actor, { from, to: status });
}
export function purchaseLines(
  record: Record<string, unknown>,
  db: Database,
): PurchaseLine[] {
  if (record.items) {
    try {
      const parsed = JSON.parse(String(record.items));
      if (Array.isArray(parsed)) return parsed;
    } catch {
      /* Older purchase orders contain one part. */
    }
  }
  if (!record.partId) return [];
  const part = db.parts.find((part) => part.id === record.partId);
  const quantity = Number(record.quantity || 0);
  return [
    {
      id: String(record.partId),
      partId: String(record.partId),
      name: part?.name || "已移除的零件",
      quantity,
      cost: quantity ? Number(record.amount || 0) / quantity : 0,
    },
  ];
}
