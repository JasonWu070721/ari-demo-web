"use client";
import { documentProfit } from "@/lib/document-pricing";
import dynamic from "next/dynamic";
import { RecordAssistants } from "./record-assistants";
import { hasAccess } from "@/lib/session";
import { canReceivePayment, invoiceBalanceDue } from "@/lib/payments";
import { useSession } from "./session-provider";
import { PaymentReceiptButton } from "./payment-receipt";
import { DocumentMetadata } from "./document-metadata";
import {
  CustomerHub,
  VehicleHub,
  LinkedDocumentInspections,
} from "./detail-hubs";
import { vehicleOdometerUnit } from "@/lib/odometer";
import { InventoryCostHistory } from "./inventory-cost-history";
import { NotificationCenter } from "./notification-center";
import { appointmentEnd, appointmentMinutes } from "@/lib/appointment-time";
import { appointmentReminderChoices } from "@/lib/appointment-options";
import { WorkOrderOperations } from "./work-order-operations";
import {
  appointmentDocument,
  appointmentInvoiceForEstimate,
  appointmentWorkOrder,
  jobDocuments,
} from "@/lib/job-cards";
import { workflow, columnForOrder, workOrderStatuses } from "@/lib/workflow";

import Link from "next/link";
import { InvoiceStatusControl } from "./invoice-status-control";
import { InvoiceCollectionActions } from "./invoice-collection-actions";
import { publicInvoiceStatus } from "@/lib/invoice-status";
import { DocumentOutput } from "./document-output";

import { useI18n } from "./i18n-provider";

import { useId, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CalendarDays,
  CarFront,
  Check,
  CircleAlert,
  ClipboardList,
  CreditCard,
  FileText,
  LoaderCircle,
  MapPin,
  Package,
  Phone,
  Save,
  UserRound,
  Wrench,
} from "lucide-react";
import { api } from "@/lib/api";
import { documentTax, localDate, money, orderTotal } from "@/lib/format";
import {
  type Appointment,
  type Customer,
  type DetailSelection,
  type Invoice,
  type LineItem,
  type Part,
  type Vehicle,
  type WorkOrder,
  type DocumentOptions,
} from "@/lib/types";
import { coreFields, paymentMethods, type DemoRecord } from "@/lib/replica";
import { displayField } from "@/lib/record-utils";
import { Avatar, Badge, Dialog, EmptyState, Field, TableRegion } from "./ui";
import { useWorkspace } from "./workspace-provider";

const CustomerPaymentForm = dynamic(() =>
  import("./payments").then((module) => module.PaymentForm),
);

function useAction() {
  const { reload, notify } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run<T>(
    path: string,
    method: string,
    body: unknown,
    success: string,
  ): Promise<T | undefined> {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<T>(path, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      await reload();
      notify(success);
      return result;
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, error };
}

function ActionError({ error }: { error: string }) {
  const { t } = useI18n();
  return error ? (
    <div className="form-error" role="alert">
      <CircleAlert size={16} />
      {t(error)}
    </div>
  ) : null;
}

function ServiceItems({
  items,
  options = {},
}: {
  items: LineItem[];
  options?: DocumentOptions;
}) {
  const { t } = useI18n();
  return (
    <>
      <TableRegion label={t("Parts and labor")}>
        <table className="data-table detail-items">
          <thead>
            <tr>
              <th scope="col">{t("Description")}</th>
              <th scope="col">{t("Qty")}</th>
              <th scope="col" className="number-cell">
                {t("Amount")}
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <div className="stacked-cell">
                    <strong lang="zh-Hant">{item.name}</strong>
                    {item.description && item.description !== item.name && (
                      <span lang="zh-Hant">{item.description}</span>
                    )}
                    <small>
                      {t(item.type)} · {money(item.price)}{" "}
                      {item.unit ? ` / ${item.unit}` : t("each")}
                      {item.declined ? ` · ${t("Declined by customer")}` : ""}
                    </small>
                  </div>
                </td>
                <td>{item.quantity}</td>
                <td className="number-cell amount-cell">
                  {money(item.declined ? 0 : item.price * item.quantity)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableRegion>
      <div className="detail-total">
        <span>{t("Total")}</span>
        <strong>{money(orderTotal(items, options))}</strong>
      </div>
      {Boolean(options.taxRate || options.discount || options.other) && (
        <dl className="document-adjustments">
          <div>
            <dt>{t("Subtotal")}</dt>
            <dd>{money(orderTotal(items))}</dd>
          </div>
          <div>
            <dt>{t("Discount amount")}</dt>
            <dd>−{money(options.discount ?? 0)}</dd>
          </div>
          <div>
            <dt>
              {t("Tax")} ({options.taxRate ?? 0}%)
            </dt>
            <dd>{money(documentTax(items, options))}</dd>
          </div>
          <div>
            <dt>{t("Other charges")}</dt>
            <dd>{money(options.other ?? 0)}</dd>
          </div>
        </dl>
      )}
    </>
  );
}

function RelatedCustomerVehicle({
  customerId,
  vehicleId,
}: {
  customerId: string;
  vehicleId: string;
}) {
  const { t } = useI18n();
  const { db, inspect } = useWorkspace();
  const customer = db.customers.find((c) => c.id === customerId);
  const vehicle = db.vehicles.find((v) => v.id === vehicleId);
  return (
    <div className="related-grid">
      <button
        className="related-card"
        onClick={() => inspect("customer", customerId)}
      >
        <span className="related-card-label">
          <UserRound size={14} />
          {t("Customer")}
        </span>
        <strong lang="zh-Hant">{customer?.name}</strong>
        <small>{customer?.phone}</small>
        <ArrowRight size={15} className="related-arrow" />
      </button>
      <button
        className="related-card"
        onClick={() => inspect("vehicle", vehicleId)}
      >
        <span className="related-card-label">
          <CarFront size={14} />
          {t("Vehicle")}
        </span>
        <strong>
          {vehicle?.make} {vehicle?.model}
        </strong>
        <small>
          {vehicle?.plate} · {vehicle?.mileage.toLocaleString()}{" "}
          {t(vehicleOdometerUnit(db, vehicle))}
        </small>
        <ArrowRight size={15} className="related-arrow" />
      </button>
    </div>
  );
}

function WorkOrderDetail({ order }: { order: WorkOrder }) {
  const { dateLabel, t } = useI18n();
  const { db, inspect } = useWorkspace();
  const { session } = useSession();
  const action = useAction();
  const [status, setStatus] = useState(order.status);
  const [openedStatus, setOpenedStatus] = useState(order.status);
  const invoice = jobDocuments(db, order).find((row) => row.kind === "Invoice");
  const canOpenInvoice = invoice
    ? hasAccess(session, "Invoices")
    : hasAccess(session, "Work orders", "Edit") &&
      hasAccess(session, "Invoices", "Create");
  async function invoiceAction() {
    if (invoice) return inspect("invoice", invoice.id);
    const result = await action.run<Invoice>(
      `/work-orders/${order.id}/invoice`,
      "POST",
      undefined,
      "Invoice created from this work order.",
    );
    if (result) inspect("invoice", result.id);
  }
  return (
    <>
      <div className="dialog-body">
        <div className="detail-title-row">
          <span className="detail-type">
            <Wrench size={16} />
            {t("Work order")}
          </span>
          <Badge status={order.status} />
        </div>
        <h3 className="detail-service-title" lang="zh-Hant">
          {order.title}
        </h3>
        <p className="detail-meta">
          {t("Opened")} {dateLabel(order.createdAt)}
          <span>·</span>
          {t("Due date")} {dateLabel(order.dueAt)}
        </p>
        <DocumentMetadata document={order} />
        <RelatedCustomerVehicle
          customerId={order.customerId}
          vehicleId={order.vehicleId}
        />
        <WorkOrderOperations order={order}>
          <div className="detail-section">
            <h3>{t("Job progress")}</h3>
            <div className="progress-steps">
              {workflow(db).columns.map((column, i) => (
                <div
                  key={column.id}
                  className={
                    workflow(db).columns.findIndex(
                      (column) => column.id === columnForOrder(db, order).id,
                    ) >= i
                      ? "done"
                      : ""
                  }
                >
                  <span>
                    {workflow(db).columns.findIndex(
                      (column) => column.id === columnForOrder(db, order).id,
                    ) > i ? (
                      <Check size={11} />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <small>{t(column.label)}</small>
                </div>
              ))}
            </div>
            <form
              className="status-form"
              method="post"
              action={`/api/v1/work-orders/${order.id}`}
              onSubmit={async (e) => {
                e.preventDefault();
                const saved = await action.run<WorkOrder>(
                  `/work-orders/${order.id}`,
                  "PATCH",
                  { status, expectedStatus: openedStatus },
                  "Work order status updated.",
                );
                if (saved) setOpenedStatus(saved.status);
              }}
            >
              <Field label={t("Update status")}>
                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as WorkOrder["status"])
                  }
                >
                  {workOrderStatuses(db).map((s) => (
                    <option key={s} value={s}>
                      {t(s)}
                    </option>
                  ))}
                </select>
              </Field>
              <button
                className="button"
                disabled={action.busy || status === order.status}
              >
                <Save size={15} />
                {t("Save status")}
              </button>
            </form>
            <div className="detail-facts">
              <span>
                {t("Technician")}
                <strong lang="zh-Hant">{order.technician}</strong>
              </span>
              <span>
                {t("Priority")}
                <strong>{t(order.priority)}</strong>
              </span>
            </div>
          </div>
          <div className="detail-section">
            <h3>{t("Parts & labor")}</h3>
            <ServiceItems items={order.items} options={order} />
          </div>
          <div className="detail-section">
            <h3>{t("Workshop notes")}</h3>
            <p className="detail-notes" lang="zh-Hant">
              {order.notes || t("No notes added yet.")}
            </p>
          </div>
          <ActionError error={action.error} />
        </WorkOrderOperations>
      </div>
      <div className="dialog-footer">
        <DocumentOutput
          target={{ kind: "WorkOrder", id: order.id, formType: "Job Card" }}
        />
        <DocumentOutput
          target={{ kind: "WorkOrder", id: order.id, formType: "Gate Pass" }}
          label="Gate Pass"
        />
        {canOpenInvoice && (
          <>
            <span className="muted">
              {invoice
                ? t("Invoice linked to this job")
                : t("Ready when the work is done")}
            </span>
            <button
              type="button"
              className="button primary"
              disabled={action.busy}
              onClick={invoiceAction}
            >
              {action.busy ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <FileText size={16} />
              )}
              {invoice ? t("View invoice") : t("Create invoice")}
              <ArrowRight size={15} />
            </button>
          </>
        )}
      </div>
    </>
  );
}

function InvoiceDetail({ invoice }: { invoice: Invoice }) {
  const { dateLabel, t } = useI18n();
  const { db, inspect } = useWorkspace();
  const { session } = useSession();
  const action = useAction();
  const linkedInvoice =
    invoice.kind === "Estimate"
      ? appointmentInvoiceForEstimate(db, invoice)
      : undefined;
  const canConvert =
    hasAccess(session, "Estimates", "Edit") &&
    hasAccess(session, "Invoices", "Create");
  const balance =
    invoice.kind === "Estimate" ? invoice.total : invoiceBalanceDue(invoice);
  const payments = db.payments.filter((p) => p.invoiceId === invoice.id);
  const paymentAttempt = useRef({ key: "", id: "" });
  async function pay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const amount = Number(data.get("amount"));
    const method = data.get("method");
    const key = JSON.stringify([invoice.id, invoice.paid, amount, method]);
    if (paymentAttempt.current.key !== key)
      paymentAttempt.current = { key, id: crypto.randomUUID() };
    const saved = await action.run(
      `/invoices/${invoice.id}/payments`,
      "POST",
      { amount, method, requestId: paymentAttempt.current.id },
      "Payment recorded. The invoice balance has been updated.",
    );
    if (saved) paymentAttempt.current.key = "";
  }
  return (
    <>
      <div className="dialog-body">
        <div className="print-shop-header">
          <strong lang="zh-Hant">{db.settings.name}</strong>
          <span>{db.settings.phone}</span>
          <span lang="zh-Hant">{db.settings.address}</span>
        </div>
        <div className="detail-title-row">
          <span className="detail-type">
            <FileText size={16} />
            {t(invoice.kind)}
          </span>
          <Badge
            status={
              invoice.kind === "Invoice" &&
              !invoice.manualStatus &&
              balance > 0 &&
              invoice.dueAt < localDate()
                ? "Overdue"
                : publicInvoiceStatus(invoice)
            }
          />
          <InvoiceStatusControl invoice={invoice} />
        </div>
        <h3 className="detail-service-title" lang="zh-Hant">
          {invoice.title}
        </h3>
        <p className="detail-meta">
          {t("Issued")} {dateLabel(invoice.invoiceDate || invoice.createdAt)}
          <span>·</span>
          {t("Due date")} {dateLabel(invoice.dueAt)}
        </p>
        <DocumentMetadata document={invoice} />
        <RelatedCustomerVehicle
          customerId={invoice.customerId}
          vehicleId={invoice.vehicleId}
        />
        <LinkedDocumentInspections ids={invoice.inspectionIds || []} />
        <div className="detail-section">
          <h3>{t("Service breakdown")}</h3>
          <ServiceItems items={invoice.items} options={invoice} />
          {invoice.signature && (
            <p className="document-signature">
              {t("Customer Signature")} · {invoice.signature}
            </p>
          )}
          {invoice.labels && (
            <p className="detail-meta">
              {t("Labels")} · {invoice.labels}
            </p>
          )}
        </div>
        {invoice.kind === "Invoice" && (
          <>
            <div className="invoice-balance">
              <div>
                <span>{t("Amount paid")}</span>
                <strong>{money(invoice.paid)}</strong>
              </div>
              <div>
                <span>{t("Balance due")}</span>
                <strong>{money(balance)}</strong>
              </div>
            </div>
            <InvoiceCollectionActions invoice={invoice} />
            {balance > 0 && hasAccess(session, "Payments", "Create") && (
              <div className="payment-section no-print">
                <div className="section-title-icon">
                  <CreditCard size={18} />
                  <h3>{t("Record a payment")}</h3>
                </div>
                <p>{t("Log a payment received by your workshop.")}</p>
                <form
                  method="post"
                  action={`/api/v1/invoices/${invoice.id}/payments`}
                  onSubmit={pay}
                  key={invoice.paid}
                >
                  <div className="form-grid">
                    <Field label={t("Amount (NT$) *")}>
                      <input
                        name="amount"
                        type="number"
                        min="0.01"
                        max={balance}
                        step="0.01"
                        required
                        defaultValue={balance}
                      />
                    </Field>
                    <Field label={t("Payment method")}>
                      <select name="method">
                        {paymentMethods.map((method) => (
                          <option key={method} value={method}>
                            {t(method)}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <button className="button primary" disabled={action.busy}>
                    {action.busy ? (
                      <LoaderCircle className="spin" size={16} />
                    ) : (
                      <Check size={16} />
                    )}
                    {t("Record payment")}
                  </button>
                </form>
              </div>
            )}
            {balance === 0 && invoice.paid >= invoice.total && (
              <div className="paid-message">
                <Check size={18} />
                {t("All paid. Thank you for keeping things moving.")}
              </div>
            )}
            {payments.length > 0 && (
              <div className="detail-section">
                <h3>{t("Payment history")}</h3>
                {payments.map((p) => (
                  <div className="payment-history-row" key={p.id}>
                    <span>
                      <CreditCard size={15} />
                      {t(p.method)}
                      <small>{dateLabel(p.createdAt)}</small>
                      {p.status === "Pending" && <Badge status="Pending" />}
                      <PaymentReceiptButton id={p.id} />
                    </span>
                    <strong>{money(p.amount)}</strong>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        <ActionError error={action.error} />
      </div>
      <div className="dialog-footer">
        <DocumentOutput
          target={{ kind: "Invoice", id: invoice.id, formType: invoice.kind }}
        />
        <Link
          className="button"
          href={`/client-portal/?documentId=${invoice.id}`}
        >
          {t("Client Portal")}
        </Link>
        <button
          className="button"
          disabled={action.busy}
          onClick={() =>
            action.run(
              `/invoices/${invoice.id}/send`,
              "POST",
              {
                expectedVersion: invoice.version || 1,
                requestId: crypto.randomUUID(),
              },
              "Mock message sent",
            )
          }
        >
          {t("Send mock email")}
        </button>
        {invoice.kind === "Estimate" &&
          (linkedInvoice ? hasAccess(session, "Invoices") : canConvert) && (
            <button
              type="button"
              className="button primary"
              disabled={action.busy}
              onClick={() => {
                if (linkedInvoice) return inspect("invoice", linkedInvoice.id);
                return action.run(
                  `/invoices/${invoice.id}/convert`,
                  "POST",
                  undefined,
                  "Estimate converted to an invoice.",
                );
              }}
            >
              {action.busy ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <FileText size={16} />
              )}
              {t(linkedInvoice ? "View invoice" : "Convert to invoice")}
              <ArrowRight size={15} />
            </button>
          )}
      </div>
    </>
  );
}

function ExtraCoreFields({
  resource,
  record,
}: {
  resource: "customers" | "vehicles" | "parts";
  record: DemoRecord;
}) {
  const { db } = useWorkspace();
  const { t } = useI18n();
  const extraKeys = [
    "companyName",
    "taxId",
    "billingName",
    "billingAddress",
    "city",
    "state",
    "zip",
    "labels",
    "paymentTerms",
    "taxExempt",
    "credit",
    "discount",
    "laborRate",
    "partsMarkup",
    "type",
    "trim",
    "transmission",
    "engine",
    "drivenWheels",
    "odoUnit",
    "color",
    "unit",
    "warehouse",
    "fitment",
    "barcode",
    "description",
  ];
  const fields = coreFields[resource].filter(
    (field) =>
      extraKeys.includes(field.key) &&
      record[field.key] !== undefined &&
      record[field.key] !== "",
  );
  if (!fields.length) return null;
  return (
    <dl className="record-detail-grid extra-core-fields">
      {fields.map((field) => (
        <div key={field.key}>
          <dt>{t(field.label)}</dt>
          <dd>
            {field.type === "money"
              ? money(Number(record[field.key]))
              : t(String(displayField(db, record, field)))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function CustomerDocuments({ customerId }: { customerId: string }) {
  const { db, inspect, setModal } = useWorkspace();
  const { session } = useSession();
  const { t, dateLabel } = useI18n();
  const [payInvoiceId, setPayInvoiceId] = useState("");
  const invoices = db.invoices.filter(
    (invoice) => invoice.customerId === customerId,
  );
  const profit = documentProfit;
  const totals = invoices.reduce(
    (sum, invoice) => ({
      total: sum.total + invoice.total,
      paid: sum.paid + invoice.paid,
      balance: sum.balance + invoiceBalanceDue(invoice),
      profit: sum.profit + profit(invoice),
    }),
    { total: 0, paid: 0, balance: 0, profit: 0 },
  );
  return (
    <>
      <TableRegion label="Invoices & Estimates">
        <table className="data-table customer-documents-table">
          <thead>
            <tr>
              {[
                "ID",
                "Form type",
                "Status",
                "Date",
                "Vehicle",
                "License plate",
                "Total",
                "Paid amount",
                "Balance due",
                "Profit",
                "Open",
              ].map((label) => (
                <th scope="col" key={label}>
                  {t(label)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {invoices.map((invoice) => {
              const vehicle = db.vehicles.find(
                (row) => row.id === invoice.vehicleId,
              );
              const permissionModule =
                invoice.kind === "Estimate" ? "Estimates" : "Invoices";
              return (
                <tr key={invoice.id}>
                  <th scope="row">{invoice.number}</th>
                  <td>{t(invoice.kind)}</td>
                  <td>
                    <Badge status={publicInvoiceStatus(invoice)} />
                    <InvoiceStatusControl invoice={invoice} />
                  </td>
                  <td>{dateLabel(invoice.invoiceDate || invoice.createdAt)}</td>
                  <td>
                    {vehicle
                      ? `${vehicle.year} ${vehicle.make} ${vehicle.model}`
                      : t("Not added")}
                  </td>
                  <td>{vehicle?.plate || "—"}</td>
                  <td className="number-cell">{money(invoice.total)}</td>
                  <td className="number-cell">{money(invoice.paid)}</td>
                  <td className="number-cell">
                    {money(invoiceBalanceDue(invoice))}
                  </td>
                  <td className="number-cell">{money(profit(invoice))}</td>
                  <td>
                    <div className="customer-document-actions">
                      <button
                        className="button small"
                        type="button"
                        onClick={() => inspect("invoice", invoice.id)}
                      >
                        {t("Open")}
                      </button>
                      {hasAccess(session, permissionModule, "Edit") && (
                        <button
                          className="button small"
                          type="button"
                          onClick={() =>
                            setModal({
                              type: "document",
                              kind: invoice.kind,
                              id: invoice.id,
                            })
                          }
                        >
                          {t("Edit")}
                        </button>
                      )}
                      {hasAccess(session, "Payments", "Create") &&
                        canReceivePayment(invoice) && (
                          <button
                            className="button small"
                            type="button"
                            onClick={() => setPayInvoiceId(invoice.id)}
                          >
                            {t("Record payment")}
                          </button>
                        )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={6}>
                {t("Displayed document totals")}
              </th>
              <td>{money(totals.total)}</td>
              <td>{money(totals.paid)}</td>
              <td>{money(totals.balance)}</td>
              <td>{money(totals.profit)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </TableRegion>
      {!invoices.length && (
        <p className="empty-hint">{t("No documents for this customer.")}</p>
      )}
      {payInvoiceId && (
        <CustomerPaymentForm
          initialInvoiceId={payInvoiceId}
          onClose={() => setPayInvoiceId("")}
        />
      )}
    </>
  );
}

function CustomerDetail({ customer }: { customer: Customer }) {
  const { dateLabel, t } = useI18n();
  const { db, inspect } = useWorkspace();
  const vehicles = db.vehicles.filter(
    (vehicle) => vehicle.customerId === customer.id,
  );
  const orders = db.workOrders.filter(
    (order) => order.customerId === customer.id,
  );
  const appointments = db.appointments.filter(
    (row) => row.customerId === customer.id,
  );
  const tabs = [
    "Contact Information",
    "Invoices & Estimates",
    "Vehicles",
    "Appointments",
  ];
  const [tab, setTab] = useState(tabs[0]);
  const tabId = useId();
  return (
    <div className="dialog-body customer-detail">
      <div className="record-actions">
        <DocumentOutput
          target={{ kind: "Customer", id: customer.id, formType: "Statement" }}
          label="Account statement"
        />
      </div>
      <div className="profile-detail-header">
        <Avatar name={customer.name} />
        <div>
          <h3 lang="zh-Hant">{customer.name}</h3>
          <span>
            {t("Customer since")} {dateLabel(customer.createdAt)}
          </span>
        </div>
        <Badge status={customer.tag} />
      </div>
      <div className="detail-mini-stats">
        <div>
          <strong>{vehicles.length}</strong>
          <span>{t("Vehicles")}</span>
        </div>
        <div>
          <strong>{orders.length}</strong>
          <span>{t("Work orders")}</span>
        </div>
        <div>
          <strong>
            {money(
              db.invoices
                .filter(
                  (invoice) =>
                    invoice.customerId === customer.id &&
                    invoice.kind === "Invoice" &&
                    invoice.status !== "Voided",
                )
                .reduce((sum, invoice) => sum + invoice.total, 0),
            )}
          </strong>
          <span>{t("Total billed")}</span>
        </div>
      </div>
      <CustomerHub customer={customer} />
      <div
        className="module-tabs customer-detail-tabs"
        role="tablist"
        aria-label={t("Customer details")}
      >
        {tabs.map((value, index) => (
          <button
            key={value}
            type="button"
            role="tab"
            id={`${tabId}-tab-${index}`}
            aria-controls={`${tabId}-panel-${index}`}
            aria-selected={tab === value}
            tabIndex={tab === value ? 0 : -1}
            className={tab === value ? "active" : ""}
            onClick={() => setTab(value)}
            onKeyDown={(event) => {
              const position =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? tabs.length - 1
                    : event.key === "ArrowRight"
                      ? (index + 1) % tabs.length
                      : event.key === "ArrowLeft"
                        ? (index + tabs.length - 1) % tabs.length
                        : undefined;
              if (position === undefined) return;
              event.preventDefault();
              setTab(tabs[position]);
              (
                event.currentTarget.parentElement?.children[position] as
                  HTMLButtonElement | undefined
              )?.focus();
            }}
          >
            {t(value)}
          </button>
        ))}
      </div>
      <section
        role="tabpanel"
        id={`${tabId}-panel-${tabs.indexOf(tab)}`}
        aria-labelledby={`${tabId}-tab-${tabs.indexOf(tab)}`}
        className="customer-detail-panel"
      >
        {tab === "Contact Information" && (
          <>
            <div className="contact-details">
              <span>
                <Phone size={16} />
                {customer.phone}
              </span>
              <span>
                <UserRound size={16} />
                {customer.email || t("No email added")}
              </span>
              <span lang="zh-Hant">
                <MapPin size={16} />
                {customer.address || t("No address added")}
              </span>
            </div>
            <RecordAssistants
              resource="customers"
              values={customer as unknown as DemoRecord}
              readOnly
            />
            <div className="detail-section">
              <h3>{t("Customer notes")}</h3>
              <p className="detail-notes" lang="zh-Hant">
                {customer.notes || t("No notes added yet.")}
              </p>
            </div>
            <ExtraCoreFields
              resource="customers"
              record={customer as unknown as DemoRecord}
            />
            <div className="detail-section">
              <h3>{t("Service history")}</h3>
              {orders.length ? (
                orders.map((order) => (
                  <button
                    className="related-list-row"
                    type="button"
                    key={order.id}
                    onClick={() => inspect("work-order", order.id)}
                  >
                    <span className="document-icon">
                      <Wrench size={17} />
                    </span>
                    <span>
                      <strong lang="zh-Hant">{order.title}</strong>
                      <small>
                        {order.number} · {dateLabel(order.createdAt)}
                      </small>
                    </span>
                    <Badge status={order.status} />
                  </button>
                ))
              ) : (
                <p className="muted">
                  {t("Their first service visit is still ahead.")}
                </p>
              )}
            </div>
          </>
        )}
        {tab === "Invoices & Estimates" && (
          <CustomerDocuments customerId={customer.id} />
        )}
        {tab === "Vehicles" &&
          (vehicles.length ? (
            vehicles.map((vehicle) => (
              <button
                className="related-list-row"
                type="button"
                key={vehicle.id}
                onClick={() => inspect("vehicle", vehicle.id)}
              >
                <span className="vehicle-icon">
                  <CarFront size={21} />
                </span>
                <span>
                  <strong>
                    {vehicle.make} {vehicle.model}
                  </strong>
                  <small>
                    {vehicle.year} · {vehicle.plate} ·{" "}
                    {vehicle.mileage.toLocaleString()}{" "}
                    {t(vehicleOdometerUnit(db, vehicle))}
                  </small>
                </span>
                <ArrowRight size={16} />
              </button>
            ))
          ) : (
            <p className="muted">
              {t("No vehicles added yet. Add one from the Vehicles page.")}
            </p>
          ))}
        {tab === "Appointments" && (
          <TableRegion label="Customer appointments">
            <table className="data-table">
              <thead>
                <tr>
                  {["Date", "Time", "Service", "Vehicle", "Status", "Open"].map(
                    (label) => (
                      <th key={label} scope="col">
                        {t(label)}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {appointments.map((appointment) => (
                  <tr key={appointment.id}>
                    <th scope="row">{dateLabel(appointment.date)}</th>
                    <td>{appointment.time}</td>
                    <td>{appointment.service}</td>
                    <td>
                      {db.vehicles.find(
                        (row) => row.id === appointment.vehicleId,
                      )?.plate || "—"}
                    </td>
                    <td>
                      <Badge status={appointment.status} />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="button small"
                        onClick={() => inspect("appointment", appointment.id)}
                      >
                        {t("Open")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!appointments.length && (
              <p className="empty-hint">
                {t("No appointments for this customer.")}
              </p>
            )}
          </TableRegion>
        )}
      </section>
    </div>
  );
}

function VehicleDetail({ vehicle }: { vehicle: Vehicle }) {
  const { dateLabel, t } = useI18n();
  const { db, inspect } = useWorkspace();
  const customer = db.customers.find((c) => c.id === vehicle.customerId);
  const orders = db.workOrders.filter((o) => o.vehicleId === vehicle.id);
  return (
    <div className="dialog-body">
      <div className="record-actions">
        <DocumentOutput
          target={{
            kind: "Vehicle",
            id: vehicle.id,
            formType: "Vehicle History",
          }}
          label="Vehicle History"
        />
      </div>
      <div className="vehicle-detail-hero">
        <CarFront size={70} strokeWidth={1.1} />
        <span className="license-plate">{vehicle.plate}</span>
      </div>
      <h3 className="detail-service-title">
        {vehicle.make} {vehicle.model}
      </h3>
      <ExtraCoreFields
        resource="vehicles"
        record={vehicle as unknown as DemoRecord}
      />
      <p className="detail-meta">
        {vehicle.year} {t("· Passenger vehicle")}
      </p>
      <div className="detail-facts vehicle-facts">
        <span>
          {t("Owner")}
          <button
            className="text-link"
            onClick={() => inspect("customer", vehicle.customerId)}
            lang="zh-Hant"
          >
            {customer?.name}
            <ArrowRight size={13} />
          </button>
        </span>
        <span>
          {t("Odometer")}
          <strong>
            {vehicle.mileage.toLocaleString()}{" "}
            {t(vehicleOdometerUnit(db, vehicle))}
          </strong>
        </span>
        <span>
          {t("VIN")}
          <strong className="vin-number">
            {vehicle.vin || t("Not added")}
          </strong>
        </span>
        <span>
          {t("Service visits")}
          <strong>{orders.length}</strong>
        </span>
      </div>
      <VehicleHub vehicle={vehicle} />
      <div className="detail-section">
        <h3>{t("Service history")}</h3>
        {orders.length ? (
          orders.map((o) => (
            <button
              className="related-list-row"
              key={o.id}
              onClick={() => inspect("work-order", o.id)}
            >
              <span className="document-icon">
                <ClipboardList size={18} />
              </span>
              <span>
                <strong lang="zh-Hant">{o.title}</strong>
                <small>
                  {dateLabel(o.createdAt)} · {money(orderTotal(o.items, o))}
                </small>
              </span>
              <Badge status={o.status} />
            </button>
          ))
        ) : (
          <p className="muted">{t("No service visits recorded yet.")}</p>
        )}
      </div>
      <div className="detail-section">
        <h3>{t("Vehicle notes")}</h3>
        <p className="detail-notes" lang="zh-Hant">
          {vehicle.notes || t("No notes added yet.")}
        </p>
      </div>
    </div>
  );
}

function PartDetail({ part }: { part: Part }) {
  const { t } = useI18n();
  const action = useAction();
  return (
    <div className="dialog-body">
      <div className="detail-title-row">
        <span className="detail-type">
          <Package size={17} />
          {part.sku}
        </span>
        <Badge status={part.stock <= part.minimum ? "Low stock" : "In stock"} />
      </div>
      <h3 className="detail-service-title" lang="zh-Hant">
        {part.name}
      </h3>
      <ExtraCoreFields
        resource="parts"
        record={part as unknown as DemoRecord}
      />
      <div className="detail-facts vehicle-facts">
        <span>
          {t("Category")}
          <strong>{t(part.category)}</strong>
        </span>
        <span>
          {t("Supplier")}
          <strong lang="zh-Hant">{part.supplier}</strong>
        </span>
        <span>
          {t("Unit cost")}
          <strong>{money(part.cost)}</strong>
        </span>
        <span>
          {t("Selling price")}
          <strong>{money(part.price)}</strong>
        </span>
        <span>
          {t("Current quantity")}
          <strong>{t("{count} units", { count: part.stock })}</strong>
        </span>
        <span>
          {t("Reorder threshold")}
          <strong>{t("{count} units", { count: part.minimum })}</strong>
        </span>
      </div>
      <div className="detail-section">
        <InventoryCostHistory partId={part.id} />
        <h3>{t("Adjust stock")}</h3>
        <p className="muted">
          {t("Set the new on-hand quantity after a delivery or stock count.")}
        </p>
        <form
          className="stock-form"
          method="post"
          action={`/api/v1/parts/${part.id}`}
          onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            await action.run(
              `/parts/${part.id}`,
              "PATCH",
              { stock: Number(data.get("stock")) },
              "Inventory quantity updated.",
            );
          }}
        >
          <Field label={t("Quantity on hand *")}>
            <input
              type="number"
              name="stock"
              min="0"
              step="1"
              required
              defaultValue={part.stock}
            />
          </Field>
          <button className="button primary" disabled={action.busy}>
            {action.busy ? (
              <LoaderCircle className="spin" size={16} />
            ) : (
              <Save size={16} />
            )}
            {t("Update stock")}
          </button>
        </form>
        <ActionError error={action.error} />
      </div>
    </div>
  );
}

function AppointmentDetail({ appointment }: { appointment: Appointment }) {
  const { dateLabel, t } = useI18n();
  const action = useAction();
  const { db, inspect } = useWorkspace();
  const { session } = useSession();
  const order = appointmentWorkOrder(db, appointment);
  const start = `${appointment.date}T${appointment.time}`;
  const end = appointmentEnd(appointment);
  const reminders = appointmentReminderChoices(appointment);
  const canConvert =
    appointment.status !== "Cancelled" &&
    hasAccess(session, "Appointments", "Edit");
  const canOpenOrder = order
    ? hasAccess(session, "Work orders")
    : canConvert && hasAccess(session, "Work orders", "Create");
  return (
    <>
      <div className="dialog-body">
        <div className="detail-title-row">
          <span className="detail-type">
            <CalendarDays size={17} />
            {t("Appointment")}
          </span>
          <Badge status={appointment.status} />
        </div>
        <h3 className="detail-service-title" lang="zh-Hant">
          {appointment.service}
        </h3>
        <p className="detail-meta">
          {dateLabel(appointment.date, {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
          <span>·</span>
          <time dateTime={start}>{appointment.time}</time>
        </p>
        <RelatedCustomerVehicle
          customerId={appointment.customerId}
          vehicleId={appointment.vehicleId}
        />
        <div className="detail-facts">
          <span>
            {t("Assigned technician")}
            <strong lang="zh-Hant">{appointment.technician}</strong>
          </span>
          <span>
            {t("Appointment ends")}
            <strong>
              <time dateTime={end}>
                {dateLabel(end.slice(0, 10))} · {end.slice(11)}
              </time>
            </strong>
          </span>
          <span>
            {t("Booking duration")}
            <strong>
              {t("{count} minutes", { count: appointmentMinutes(start, end) })}
            </strong>
          </span>
          <span>
            {t("Selected day-before reminders")}
            <strong>
              {[
                reminders.emailReminder && t("Email"),
                reminders.smsReminder && t("SMS"),
              ]
                .filter(Boolean)
                .join(" / ") || t("No reminders selected")}
            </strong>
          </span>
        </div>
        <div className="detail-section">
          <h3>{t("Appointment notes")}</h3>
          <p className="detail-notes" lang="zh-Hant">
            {appointment.notes || t("No notes added yet.")}
          </p>
        </div>
        <NotificationCenter reference={appointment.id} />
        {appointment.status !== "Cancelled" &&
          appointment.status !== "Completed" && (
            <div className="detail-section">
              <h3>{t("Manage appointment")}</h3>
              <div className="appointment-manage-actions">
                {appointment.status === "Unconfirmed" && (
                  <button
                    className="button primary"
                    disabled={action.busy}
                    onClick={() =>
                      action.run(
                        `/appointments/${appointment.id}`,
                        "PATCH",
                        {
                          status: "Confirmed",
                          expectedStatus: appointment.status,
                        },
                        "Appointment confirmed.",
                      )
                    }
                  >
                    {t("Confirm appointment")}
                  </button>
                )}
                {appointment.status === "Confirmed" && (
                  <button
                    className="button primary"
                    disabled={action.busy}
                    onClick={() =>
                      action.run(
                        `/appointments/${appointment.id}`,
                        "PATCH",
                        {
                          status: "Checked in",
                          expectedStatus: appointment.status,
                        },
                        "Customer checked in.",
                      )
                    }
                  >
                    <Check size={16} />
                    {t("Check in")}
                  </button>
                )}
                {appointment.status === "Checked in" && (
                  <button
                    className="button primary"
                    disabled={action.busy}
                    onClick={() =>
                      action.run(
                        `/appointments/${appointment.id}`,
                        "PATCH",
                        {
                          status: "Completed",
                          expectedStatus: appointment.status,
                        },
                        "Appointment marked as completed.",
                      )
                    }
                  >
                    <Check size={16} />
                    {t("Complete appointment")}
                  </button>
                )}
                <button
                  className="button danger-outline"
                  disabled={action.busy}
                  onClick={() =>
                    action.run(
                      `/appointments/${appointment.id}`,
                      "PATCH",
                      {
                        status: "Cancelled",
                        expectedStatus: appointment.status,
                      },
                      "Appointment cancelled.",
                    )
                  }
                >
                  {t("Cancel appointment")}
                </button>
              </div>
            </div>
          )}
        <ActionError error={action.error} />
      </div>
      <div className="dialog-footer">
        {(
          [
            {
              kind: "Estimate",
              area: "Estimates",
              create: "Create estimate",
              view: "View estimate",
            },
            {
              kind: "Invoice",
              area: "Invoices",
              create: "Create invoice",
              view: "View invoice",
            },
          ] as const
        ).map(({ kind, area, create, view }) => {
          const document = appointmentDocument(db, appointment, kind);
          const allowed = document
            ? hasAccess(session, area)
            : canConvert &&
              hasAccess(session, area, "Create") &&
              (!order || hasAccess(session, "Work orders"));
          if (!allowed) return null;
          return (
            <button
              type="button"
              key={kind}
              className="button"
              disabled={action.busy}
              onClick={async () => {
                if (document) return inspect("invoice", document.id);
                const result = await action.run<Invoice>(
                  `/appointments/${appointment.id}/document`,
                  "POST",
                  { kind },
                  "Document saved.",
                );
                if (result) inspect("invoice", result.id);
              }}
            >
              {t(document ? view : create)}
            </button>
          );
        })}
        {canOpenOrder && (
          <button
            type="button"
            className="button primary"
            disabled={action.busy}
            onClick={async () => {
              if (order) return inspect("work-order", order.id);
              const result = await action.run<WorkOrder>(
                `/appointments/${appointment.id}/work-order`,
                "POST",
                undefined,
                "Work order created from this appointment.",
              );
              if (result) inspect("work-order", result.id);
            }}
          >
            <Wrench size={16} />
            {t(order ? "View work order" : "Create work order")}
            <ArrowRight size={15} />
          </button>
        )}
      </div>
    </>
  );
}

export function DetailDialog({ selection }: { selection: DetailSelection }) {
  const { t } = useI18n();
  const { db, setModal } = useWorkspace();
  const record =
    selection.kind === "work-order"
      ? db.workOrders.find((o) => o.id === selection.id)
      : selection.kind === "invoice"
        ? db.invoices.find((o) => o.id === selection.id)
        : selection.kind === "customer"
          ? db.customers.find((o) => o.id === selection.id)
          : selection.kind === "vehicle"
            ? db.vehicles.find((o) => o.id === selection.id)
            : selection.kind === "part"
              ? db.parts.find((o) => o.id === selection.id)
              : db.appointments.find((o) => o.id === selection.id);
  const title =
    selection.kind === "work-order"
      ? (record as WorkOrder)?.number
      : selection.kind === "invoice"
        ? (record as Invoice)?.number
        : selection.kind === "customer"
          ? "Customer profile"
          : selection.kind === "vehicle"
            ? "Vehicle profile"
            : selection.kind === "part"
              ? "Inventory item"
              : "Appointment details";
  return (
    <Dialog
      title={title ?? "Record details"}
      onClose={() => setModal(null)}
      drawer
    >
      {record && (
        <div className="detail-edit-bar no-print">
          <button
            className="button small"
            onClick={() => {
              if (selection.kind === "appointment")
                setModal({ type: "appointment", id: record.id });
              else if (selection.kind === "work-order")
                setModal({
                  type: "document",
                  kind: "WorkOrder",
                  id: record.id,
                });
              else if (selection.kind === "invoice")
                setModal({
                  type: "document",
                  kind: (record as Invoice).kind,
                  id: record.id,
                });
              else
                setModal({
                  type: "edit-core",
                  resource:
                    selection.kind === "customer"
                      ? "customers"
                      : selection.kind === "vehicle"
                        ? "vehicles"
                        : "parts",
                  id: record.id,
                });
            }}
          >
            {t("Edit record")}
          </button>
        </div>
      )}
      {!record ? (
        <EmptyState
          title={t("Record not found")}
          description={t(
            "This record may have been reset. Close this panel and try again.",
          )}
        />
      ) : selection.kind === "work-order" ? (
        <WorkOrderDetail key={record.id} order={record as WorkOrder} />
      ) : selection.kind === "invoice" ? (
        <InvoiceDetail key={record.id} invoice={record as Invoice} />
      ) : selection.kind === "customer" ? (
        <CustomerDetail customer={record as Customer} />
      ) : selection.kind === "vehicle" ? (
        <VehicleDetail vehicle={record as Vehicle} />
      ) : selection.kind === "part" ? (
        <PartDetail part={record as Part} />
      ) : (
        <AppointmentDetail appointment={record as Appointment} />
      )}
    </Dialog>
  );
}
