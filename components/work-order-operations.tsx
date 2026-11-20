"use client";
import { ReminderEditor } from "./service-reminders-workspace";
import { InvoiceCollectionActions } from "./invoice-collection-actions";
import { canReceivePayment } from "@/lib/payments";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useRef, useState, type ReactNode } from "react";
import {
  Archive,
  Copy,
  Download,
  FilePlus2,
  FileText,
  Paperclip,
  Plus,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { localDate, money } from "@/lib/format";
import { escapeHtml } from "@/lib/templates";
import { TemplateFrame } from "./template-preview";
import { jobAppointments, jobDocuments, purchaseLines } from "@/lib/job-cards";
import { resources, type DemoRecord, type RecordValue } from "@/lib/replica";
import type { Invoice, WorkOrder } from "@/lib/types";
import { hasAccess } from "@/lib/session";
import { useWorkspace } from "./workspace-provider";
import { useSession } from "./session-provider";
import { useI18n } from "./i18n-provider";
import { AppointmentForm } from "./appointment-form";
import { Badge, Dialog, Field, TableRegion } from "./ui";
import { RecordGrid, type GridColumn } from "./record-grid";
import { RecordForm } from "./record-form";
import { DocumentOutput } from "./document-output";
const InspectionEditor = dynamic(() =>
  import("./inspection-workspace").then((module) => module.InspectionEditor),
);
const PaymentForm = dynamic(() =>
  import("./payments").then((module) => module.PaymentForm),
);

export function WorkOrderOperations({
  order,
  children,
}: {
  order: WorkOrder;
  children: ReactNode;
}) {
  const { db, reload, notify, inspect, setModal } = useWorkspace();
  const { session } = useSession();
  const { t, dateLabel, locale } = useI18n();
  const [tab, setTab] = useState("Overview"),
    [dialog, setDialog] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [form, setForm] = useState({
    notes: order.notes,
    warranty: order.warranty || "",
    version: order.version || 1,
  });
  const [vendorId, setVendorId] = useState(
    String(db.replica.records.vendors[0]?.id || ""),
  );
  const parts = order.items.filter(
    (item) => item.type === "Part" && !item.declined,
  );
  const [quantities, setQuantities] = useState<Record<string, number>>(() =>
    Object.fromEntries(parts.map((item) => [item.id, item.quantity])),
  );
  const [purchase, setPurchase] = useState<DemoRecord>();
  const [purchasePrint, setPurchasePrint] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const actionRequests = useRef(new Map<string, string>());
  const canEdit = hasAccess(session, "Work orders", "Edit"),
    canDelete = hasAccess(session, "Work orders", "Delete");
  const meta = db.replica.jobDetails?.[order.id] || {
    attachments: [],
    history: [],
  };
  const invoices = jobDocuments(db, order);
  const appointments = jobAppointments(db, order);
  const appointmentEstimate = appointments.length
    ? invoices.find((document) => document.kind === "Estimate")
    : undefined;
  const canOpenEstimate = appointmentEstimate
    ? hasAccess(session, "Estimates")
    : canEdit && hasAccess(session, "Estimates", "Create");
  const invoice = invoices.find((invoice) => invoice.kind === "Invoice");
  const clocks = db.replica.records.timeEntries.filter(
    (entry) => entry.workOrderId === order.id,
  );
  const purchases = db.replica.records.accounting.filter(
    (entry) => entry.workOrderId === order.id,
  );
  const inspections = db.replica.records.inspections.filter(
    (inspection) =>
      inspection.workOrderId === order.id ||
      order.inspectionIds?.includes(inspection.id),
  );
  const reminders = db.replica.records.reminders.filter(
    (reminder) => reminder.workOrderId === order.id,
  );
  const payments = db.payments.filter((payment) =>
    invoices.some((invoice) => invoice.id === payment.invoiceId),
  );
  async function perform<T>(action: () => Promise<T>, message: string) {
    setBusy(true);
    setError("");
    try {
      const result = await action();
      await reload();
      notify(message);
      return result;
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not save changes.",
      );
      await reload();
    } finally {
      setBusy(false);
    }
  }
  async function jobAction(
    action: string,
    extra: Record<string, unknown> = {},
  ) {
    const key = JSON.stringify([action, extra]);
    const requestId = actionRequests.current.get(key) || crypto.randomUUID();
    actionRequests.current.set(key, requestId);
    const result = await perform<WorkOrder | Invoice | DemoRecord>(
      () =>
        api(`/work-orders/${order.id}/actions`, {
          method: "POST",
          body: JSON.stringify({
            action,
            requestId,
            expectedVersion: order.version || 1,
            ...extra,
          }),
        }),
      "Job operation completed.",
    );
    if (result) actionRequests.current.delete(key);
    return result;
  }
  async function upload(file: File) {
    const version = order.version || 1;
    await perform(async () => {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Could not read the file."));
        reader.readAsDataURL(file);
      });
      await api(`/work-orders/${order.id}/attachments`, {
        method: "POST",
        body: JSON.stringify({
          name: file.name,
          mime: file.type || "application/octet-stream",
          size: file.size,
          dataUrl,
          requestId: crypto.randomUUID(),
          expectedVersion: version,
        }),
      });
    }, "Attachment saved.");
  }
  const clockColumns: GridColumn<DemoRecord>[] = [
    {
      key: "employeeId",
      label: "Employee",
      value: (row) =>
        String(
          db.replica.records.employees.find(
            (employee) => employee.id === row.employeeId,
          )?.name || "",
        ),
    },
    {
      key: "activity",
      label: "Activity",
      value: (row) => String(row.activity ?? ""),
    },
    {
      key: "startedAt",
      label: "Start time",
      kind: "date",
      value: (row) => String(row.startedAt ?? ""),
    },
    { key: "hours", label: "Hours", value: (row) => Number(row.hours ?? "") },
    {
      key: "status",
      label: "Status",
      kind: "status",
      value: (row) => String(row.status ?? ""),
    },
  ];
  async function saveRelated(
    resource: string,
    values: Record<string, RecordValue>,
  ) {
    const requestKey = JSON.stringify([resource, values]);
    const requestId =
      actionRequests.current.get(requestKey) || crypto.randomUUID();
    actionRequests.current.set(requestKey, requestId);
    await api(
      resource === "appointments"
        ? "/editor/appointments"
        : `/records/${resource}`,
      {
        method: "POST",
        body: JSON.stringify({ ...values, workOrderId: order.id, requestId }),
      },
    );
    await reload();
    actionRequests.current.delete(requestKey);
    setDialog("");
    notify("Related record created.");
  }
  return (
    <div className="job-operations">
      <div className="job-quick-actions">
        {canOpenEstimate && (
          <button
            type="button"
            className="button small"
            disabled={busy}
            onClick={async () => {
              if (appointmentEstimate)
                return inspect("invoice", appointmentEstimate.id);
              const result = await jobAction("estimate");
              if (result) inspect("invoice", result.id);
            }}
          >
            {appointmentEstimate ? (
              <FileText size={14} />
            ) : (
              <FilePlus2 size={14} />
            )}
            {t(appointmentEstimate ? "View estimate" : "Create estimate")}
          </button>
        )}
        {hasAccess(session, "Work orders", "Create") && canEdit && (
          <button
            className="button small"
            disabled={busy}
            onClick={async () => {
              const result = await jobAction("duplicate");
              if (result) inspect("work-order", result.id);
            }}
          >
            <Copy size={14} />
            {t("Duplicate job")}
          </button>
        )}
        {canEdit && (
          <button
            className="button small"
            disabled={busy}
            onClick={() => setDialog("archive")}
          >
            <Archive size={14} />
            {t(order.archived ? "Restore archived job" : "Archive job")}
          </button>
        )}
        {canDelete && (
          <button
            className="button small danger-outline"
            onClick={() => setDialog("delete")}
          >
            <Trash2 size={14} />
            {t("Delete job")}
          </button>
        )}
      </div>
      <div className="module-tabs job-detail-tabs">
        {[
          "Overview",
          "Related records",
          "Time Logs",
          "Attachments",
          "Warranty & notes",
          "Payments",
          "Activity Log",
        ].map((value) => (
          <button
            key={value}
            className={tab === value ? "active" : ""}
            aria-pressed={tab === value}
            onClick={() => {
              setTab(value);
              setError("");
            }}
          >
            {t(value)}
            {value === "Attachments" && meta.attachments.length > 0
              ? ` (${meta.attachments.length})`
              : ""}
          </button>
        ))}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      {tab === "Overview" && children}
      {tab === "Related records" && (
        <div className="job-related">
          <div className="record-actions">
            {hasAccess(session, "Appointments", "Create") && (
              <button
                className="button small"
                onClick={() => setDialog("appointment")}
              >
                {t("Create appointment")}
              </button>
            )}
            {hasAccess(session, "Accounting", "Create") && canEdit && (
              <button
                className="button small"
                onClick={() => {
                  setQuantities(
                    Object.fromEntries(
                      parts.map((item) => [item.id, item.quantity]),
                    ),
                  );
                  setDialog("purchase");
                }}
              >
                {t("Create purchase order")}
              </button>
            )}
            {hasAccess(session, "Inspections", "Create") && (
              <button
                className="button small"
                onClick={() => setDialog("inspection")}
              >
                {t("Create inspection")}
              </button>
            )}
            {hasAccess(session, "Reminders", "Create") && (
              <button
                className="button small"
                onClick={() => setDialog("reminder")}
              >
                {t("Create service reminder")}
              </button>
            )}
          </div>
          <h3>{t("Invoices & Estimates")}</h3>
          {invoices.map((invoice) => (
            <button
              className="related-list-row"
              key={invoice.id}
              onClick={() => inspect("invoice", invoice.id)}
            >
              <span>
                <strong>{invoice.number}</strong>
                <small>
                  {t(invoice.kind)} · {money(invoice.total)}
                </small>
              </span>
              <Badge status={invoice.status} />
            </button>
          ))}
          <h3>{t("Purchase orders")}</h3>
          {purchases.map((purchase) => (
            <button
              className="related-list-row"
              key={purchase.id}
              onClick={() => setPurchase(purchase)}
            >
              <span>
                <strong>{String(purchase.number)}</strong>
                <small>
                  {String(
                    db.replica.records.vendors.find(
                      (vendor) => vendor.id === purchase.vendorId,
                    )?.name || "",
                  )}{" "}
                  · {money(Number(purchase.amount))}
                </small>
              </span>
              <Badge status={String(purchase.status)} />
            </button>
          ))}
          <h3>{t("Appointments")}</h3>
          {appointments.map((appointment) => (
            <button
              className="related-list-row"
              key={appointment.id}
              onClick={() => inspect("appointment", appointment.id)}
            >
              <span>
                <strong>{appointment.service}</strong>
                <small>
                  {dateLabel(appointment.date)} · {appointment.time}
                </small>
              </span>
              <Badge status={appointment.status} />
            </button>
          ))}
          <h3>{t("Inspections")}</h3>
          {inspections.map((inspection) => (
            <article className="job-related-record" key={inspection.id}>
              <strong>{String(inspection.number)}</strong>
              <Badge status={String(inspection.status)} />
              <DocumentOutput
                target={{
                  kind: "Inspection",
                  id: inspection.id,
                  formType: "Inspection",
                }}
              />
            </article>
          ))}
          <h3>{t("Service Reminders")}</h3>
          {reminders.map((reminder) => (
            <article className="job-related-record" key={reminder.id}>
              <strong>{String(reminder.name)}</strong>
              <span>{dateLabel(String(reminder.dueAt))}</span>
              <DocumentOutput
                target={{
                  kind: "Reminder",
                  id: reminder.id,
                  formType: "Service Reminder",
                }}
              />
            </article>
          ))}
          {!invoices.length &&
            !purchases.length &&
            !appointments.length &&
            !inspections.length &&
            !reminders.length && (
              <p className="empty-hint">
                {t("Create a related record to continue this job’s workflow.")}
              </p>
            )}
        </div>
      )}
      {tab === "Time Logs" && (
        <>
          <div className="record-actions">
            {hasAccess(session, "Time Tracking", "Create") && (
              <button className="button" onClick={() => setDialog("time")}>
                <Plus size={14} />
                {t("Add time entry")}
              </button>
            )}
          </div>
          <RecordGrid
            id={`job-time-${order.id}`}
            title="Time Logs"
            rows={clocks}
            columns={clockColumns}
            actions={
              hasAccess(session, "Time Tracking", "Edit")
                ? (row) => (
                    <button
                      className="button small"
                      disabled={busy}
                      onClick={() =>
                        void perform(
                          () =>
                            api(`/records/timeEntries/${row.id}/actions`, {
                              method: "POST",
                              body: JSON.stringify({
                                action:
                                  row.status === "Running" ? "stop" : "start",
                              }),
                            }),
                          "Time log updated.",
                        )
                      }
                    >
                      {t(
                        row.status === "Running" ? "Stop clock" : "Start clock",
                      )}
                    </button>
                  )
                : undefined
            }
          />
        </>
      )}
      {tab === "Attachments" && (
        <>
          <div
            className="attachment-drop-zone"
            onDragOver={(event) => {
              if (canEdit && !busy) event.preventDefault();
            }}
            onDrop={(event) => {
              event.preventDefault();
              const file = event.dataTransfer.files[0];
              if (file && canEdit && !busy) void upload(file);
            }}
          >
            <Paperclip size={24} />
            <p>{t("Drop a file here or choose an attachment.")}</p>
            {canEdit && (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  hidden
                  aria-label={t("Job attachment")}
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void upload(file);
                    event.target.value = "";
                  }}
                />
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => fileInput.current?.click()}
                >
                  {t("Choose attachment")}
                </button>
              </>
            )}
          </div>
          <div className="job-attachments">
            {meta.attachments.map((attachment) => (
              <article key={attachment.id}>
                <div>
                  <strong>{attachment.name}</strong>
                  <small>
                    {Math.ceil(attachment.size / 1024)} KB ·{" "}
                    {dateLabel(attachment.createdAt)}
                  </small>
                </div>
                <a
                  className="button small"
                  href={attachment.dataUrl}
                  download={attachment.name}
                >
                  <Download size={14} />
                  {t("Download")}
                </a>
                {canEdit && (
                  <button
                    className="icon-button"
                    disabled={busy}
                    aria-label={`${t("Delete")} ${attachment.name}`}
                    onClick={() =>
                      void perform(
                        () =>
                          api(
                            `/work-orders/${order.id}/attachments/${attachment.id}`,
                            {
                              method: "DELETE",
                              body: JSON.stringify({
                                expectedVersion: order.version || 1,
                              }),
                            },
                          ),
                        "Attachment removed.",
                      )
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </article>
            ))}
          </div>
        </>
      )}
      {tab === "Warranty & notes" && (
        <>
          <h3>{t("Warranty")}</h3>
          <p className="detail-notes">
            {order.warranty || t("No warranty terms added.")}
          </p>
          <h3>{t("Workshop notes")}</h3>
          <p className="detail-notes">
            {order.notes || t("No notes added yet.")}
          </p>
          {canEdit && (
            <button
              className="button"
              onClick={() => {
                setForm({
                  notes: order.notes,
                  warranty: order.warranty || "",
                  version: order.version || 1,
                });
                setDialog("notes");
              }}
            >
              {t("Edit warranty and notes")}
            </button>
          )}
        </>
      )}
      {tab === "Payments" && (
        <>
          {invoice && <InvoiceCollectionActions invoice={invoice} />}
          <div className="record-actions">
            {invoice &&
              hasAccess(session, "Payments", "Create") &&
              canReceivePayment(invoice) && (
                <button
                  className="button primary"
                  onClick={() => setDialog("payment")}
                >
                  {t("New payment")}
                </button>
              )}
            {invoice && (
              <button
                className="button"
                onClick={() => inspect("invoice", invoice.id)}
              >
                {t("View invoice")}
              </button>
            )}
          </div>
          {!invoice && (
            <p className="empty-hint">
              {t("Create an invoice from this job to record payments.")}
            </p>
          )}
          {payments.map((payment) => (
            <article className="job-related-record" key={payment.id}>
              <strong>
                {money(payment.amount - (payment.refundedAmount || 0))}
              </strong>
              <span>
                {t(payment.method)} · {dateLabel(payment.createdAt)}
              </span>
              <Badge status={payment.status || "Received"} />
            </article>
          ))}
        </>
      )}
      {tab === "Activity Log" && (
        <div className="job-timeline">
          {meta.history.map((event) => (
            <article key={event.id}>
              <strong>{event.label}</strong>
              <p>{event.details}</p>
              {event.from && (
                <p>
                  {t(event.from)} → {t(event.to || "")}
                </p>
              )}
              <small>
                {event.actor} ·{" "}
                {dateLabel(event.date, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </small>
            </article>
          ))}
        </div>
      )}
      {dialog === "notes" && (
        <Dialog title="Warranty & notes" onClose={() => setDialog("")}>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const result = await perform(
                () =>
                  api(`/work-orders/${order.id}/details`, {
                    method: "PATCH",
                    body: JSON.stringify({
                      notes: form.notes,
                      warranty: form.warranty,
                      expectedVersion: form.version,
                    }),
                  }),
                "Warranty and notes saved.",
              );
              if (result) setDialog("");
            }}
          >
            <div className="dialog-body">
              <Field label={t("Warranty")}>
                <textarea
                  value={form.warranty}
                  onChange={(event) =>
                    setForm({ ...form, warranty: event.target.value })
                  }
                  rows={4}
                />
              </Field>
              <Field label={t("Workshop notes")}>
                <textarea
                  value={form.notes}
                  onChange={(event) =>
                    setForm({ ...form, notes: event.target.value })
                  }
                  rows={5}
                />
              </Field>
              {error && (
                <p className="form-error" role="alert">
                  {t(error)}
                </p>
              )}
            </div>
            <div className="dialog-footer">
              <button
                className="button"
                type="button"
                onClick={() => setDialog("")}
              >
                {t("Cancel")}
              </button>
              <button className="button primary" disabled={busy}>
                {t("Save changes")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {["archive", "delete"].includes(dialog) && (
        <Dialog
          title={
            dialog === "delete"
              ? "Delete job"
              : order.archived
                ? "Restore archived job"
                : "Archive job"
          }
          onClose={() => setDialog("")}
        >
          <div className="dialog-body">
            <p>
              {order.number} · {order.title}
            </p>
            <p>
              {t(
                dialog === "delete"
                  ? "The job will be moved to Recycle Bin."
                  : order.archived
                    ? "Restore this job to active lists?"
                    : "Archive this job and keep its related documents?",
              )}
            </p>
            {error && (
              <p className="form-error" role="alert">
                {t(error)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            <button className="button" onClick={() => setDialog("")}>
              {t("Cancel")}
            </button>
            <button
              className={`button ${dialog === "delete" ? "danger" : "primary"}`}
              disabled={busy}
              onClick={async () => {
                const result =
                  dialog === "delete"
                    ? await perform(
                        () =>
                          api("/delete-records", {
                            method: "POST",
                            body: JSON.stringify({
                              resource: "workOrders",
                              ids: [order.id],
                            }),
                          }),
                        "Job moved to Recycle Bin.",
                      )
                    : await jobAction("archive", { archived: !order.archived });
                if (result) setModal(null);
              }}
            >
              {t("Confirm")}
            </button>
          </div>
        </Dialog>
      )}
      {dialog === "purchase" && (
        <Dialog
          title="Create purchase order"
          wide
          onClose={() => setDialog("")}
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const result = await jobAction("purchase-order", {
                vendorId,
                items: Object.entries(quantities).map(([id, quantity]) => ({
                  id,
                  quantity,
                })),
              });
              if (result) {
                setPurchase(result as DemoRecord);
                setDialog("");
              }
            }}
          >
            <div className="dialog-body">
              <Field label={t("Vendor")}>
                <select
                  required
                  value={vendorId}
                  onChange={(event) => setVendorId(event.target.value)}
                >
                  {db.replica.records.vendors.map((vendor) => (
                    <option key={vendor.id} value={vendor.id}>
                      {String(vendor.name)}
                    </option>
                  ))}
                </select>
              </Field>
              {parts.map((part) => (
                <div className="job-purchase-line" key={part.id}>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={part.id in quantities}
                      onChange={(event) => {
                        const next = { ...quantities };
                        if (event.target.checked) next[part.id] = part.quantity;
                        else delete next[part.id];
                        setQuantities(next);
                      }}
                    />
                    {part.name}
                  </label>
                  {part.id in quantities && (
                    <Field label={t("Quantity")}>
                      <input
                        type="number"
                        required
                        min="0"
                        step="any"
                        value={quantities[part.id]}
                        onChange={(event) =>
                          setQuantities({
                            ...quantities,
                            [part.id]: Number(event.target.value),
                          })
                        }
                      />
                    </Field>
                  )}
                  <strong>
                    {money(Number(part.cost || 0) * (quantities[part.id] || 0))}
                  </strong>
                </div>
              ))}
              {!parts.length && (
                <p>
                  {t("Add parts to this job before creating a purchase order.")}
                </p>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {t(error)}
                </p>
              )}
            </div>
            <div className="dialog-footer">
              <button
                className="button"
                type="button"
                onClick={() => setDialog("")}
              >
                {t("Cancel")}
              </button>
              <button
                className="button primary"
                disabled={busy || !Object.keys(quantities).length}
              >
                {t("Create purchase order")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {purchase && (
        <Dialog
          title="Purchase order"
          wide
          onClose={() => setPurchase(undefined)}
        >
          <div className="dialog-body">
            <h3>{String(purchase.number)}</h3>
            <Badge
              status={String(
                db.replica.records.accounting.find(
                  (row) => row.id === purchase.id,
                )?.status || purchase.status,
              )}
            />
            <p>
              {String(
                db.replica.records.vendors.find(
                  (vendor) => vendor.id === purchase.vendorId,
                )?.name || "",
              )}
            </p>
            <TableRegion label="Purchase order items">
              <table className="data-table">
                <thead>
                  <tr>
                    {["Part", "Quantity", "Unit cost", "Amount"].map(
                      (label) => (
                        <th key={label} scope="col">
                          {t(label)}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {purchaseLines(purchase, db).map((line) => (
                    <tr key={line.id}>
                      <td>{line.name}</td>
                      <td>{line.quantity}</td>
                      <td>{money(line.cost)}</td>
                      <td>{money(line.cost * line.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableRegion>
            <p>
              {t("Total")} {money(Number(purchase.amount))}
            </p>
            {error && (
              <p className="form-error" role="alert">
                {t(error)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            <button className="button" onClick={() => setPurchasePrint(true)}>
              {t("Print")}
            </button>
            {hasAccess(session, "Accounting", "Edit") &&
              db.replica.records.accounting.find(
                (row) => row.id === purchase.id,
              )?.status !== "Received" && (
                <button
                  className="button primary"
                  disabled={busy}
                  onClick={async () => {
                    const result = await perform<DemoRecord>(
                      () =>
                        api(`/records/accounting/${purchase.id}/actions`, {
                          method: "POST",
                          body: JSON.stringify({ action: "receive" }),
                        }),
                      "Purchase received into stock.",
                    );
                    if (result) setPurchase(result);
                  }}
                >
                  {t("Receive stock")}
                </button>
              )}
            <Link
              className="button"
              href={`/accounting/?document=${purchase.id}`}
              onClick={() => setModal(null)}
            >
              {t("Open accounting")}
            </Link>
          </div>
        </Dialog>
      )}
      {purchase && purchasePrint && (
        <Dialog
          title="Purchase order"
          wide
          onClose={() => setPurchasePrint(false)}
        >
          <div className="dialog-body">
            <TemplateFrame
              title="Purchase order"
              controls
              html={`
<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="utf-8">
    <title>${escapeHtml(purchase.number)}</title>
    <style>
      body { font-family: Arial, sans-serif; padding: 32px; color: #243b30; }
      h1 { font-size: 24px; }
      table { width: 100%; border-collapse: collapse; margin: 24px 0; }
      th, td { padding: 12px; text-align: left; border-bottom: 1px solid #ddd; }
      p { line-height: 1.8; }
      @page { size: A4; margin: 15mm; }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(db.settings.name)}</h1>
    <h2>${escapeHtml(t("Purchase order"))} ${escapeHtml(purchase.number)}</h2>
    <p>
      ${escapeHtml(db.replica.records.vendors.find((vendor) => vendor.id === purchase.vendorId)?.name)}<br>
      ${escapeHtml(t("Work order"))} ${escapeHtml(order.number)}<br>
      ${escapeHtml(t("Date"))} ${escapeHtml(purchase.date)}
    </p>
    <table>
      <thead>
        <tr>${["Part", "Quantity", "Unit cost", "Amount"].map((label) => `<th>${escapeHtml(t(label))}</th>`).join("")}</tr>
      </thead>
      <tbody>
        ${purchaseLines(purchase, db)
          .map(
            (line) => `
          <tr>
            <td>${escapeHtml(line.name)}</td>
            <td>${line.quantity}</td>
            <td>${escapeHtml(money(line.cost))}</td>
            <td>${escapeHtml(money(line.cost * line.quantity))}</td>
          </tr>
        `,
          )
          .join("")}
      </tbody>
    </table>
    <p>${escapeHtml(t("Total"))} ${escapeHtml(money(Number(purchase.amount)))}</p>
    <p>${escapeHtml(purchase.notes)}</p>
  </body>
</html>`}
            />
          </div>
        </Dialog>
      )}
      {dialog === "time" && (
        <RecordForm
          title="Add time entry"
          fields={resources.timeEntries.fields.filter(
            (field) => field.key !== "workOrderId",
          )}
          initial={{
            workOrderId: order.id,
            employeeId:
              db.replica.records.employees.find((employee) =>
                order.technician.split("、").includes(String(employee.name)),
              )?.id || "",
            activity:
              order.items.find((item) => item.type === "Labor")?.name ||
              order.title,
            status: "Running",
            startedAt: `${localDate()}T${new Date().toTimeString().slice(0, 5)}`,
          }}
          onClose={() => setDialog("")}
          onSave={(values) => saveRelated("timeEntries", values)}
        />
      )}
      {dialog === "appointment" && (
        <AppointmentForm
          title="Create appointment"
          initial={{
            workOrderId: order.id,
            customerId: order.customerId,
            vehicleId: order.vehicleId,
            service: order.title,
            technician: order.technician,
            status: "Unconfirmed",
            date: localDate(),
          }}
          onClose={() => setDialog("")}
          onSave={(values) => saveRelated("appointments", values)}
        />
      )}
      {dialog === "reminder" && (
        <ReminderEditor
          initialVehicleId={order.vehicleId}
          initialWorkOrderId={order.id}
          initialName={order.title}
          onClose={() => setDialog("")}
        />
      )}
      {dialog === "inspection" && (
        <InspectionEditor initialOrder={order} onClose={() => setDialog("")} />
      )}
      {dialog === "payment" && invoice && (
        <PaymentForm
          initialInvoiceId={invoice.id}
          onClose={() => setDialog("")}
        />
      )}
    </div>
  );
}
