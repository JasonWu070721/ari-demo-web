"use client";

/* eslint-disable @next/next/no-img-element -- Editor previews display browser-local image data URLs. */

import { VendorTransactions } from "./vendor-transactions";
import { useSession } from "./session-provider";
import Link from "next/link";
import { asTemplate, parseEmailDesign } from "@/lib/templates";
import { DocumentPreview } from "./template-preview";
import { ServiceSticker } from "./service-sticker";
import { DocumentOutput } from "./document-output";
import { useState } from "react";
import {
  Check,
  Play,
  Plus,
  Printer,
  Send,
  Square,
  Truck,
  UserPlus,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  resources,
  type DemoRecord,
  type RecordField,
  type ResourceDefinition,
  type ResourceKey,
} from "@/lib/replica";
import { displayField } from "@/lib/record-utils";
import { localDate, money } from "@/lib/format";
import { RecordGrid, type GridColumn } from "./record-grid";
import { RecordForm } from "./record-form";
import { useI18n } from "./i18n-provider";
import { useWorkspace } from "./workspace-provider";
import { Badge, Dialog, PageHeading } from "./ui";

const actions: Partial<
  Record<ResourceKey, { key: string; label: string; icon: typeof Check }[]>
> = {
  accounting: [
    { key: "receive", label: "Receive stock", icon: Truck },
    { key: "pay", label: "Mark as paid", icon: Check },
  ],
  inspections: [
    { key: "complete", label: "Complete inspection", icon: Check },
    { key: "send", label: "Send inspection", icon: Send },
  ],
  reminders: [
    { key: "send", label: "Send reminder", icon: Send },
    { key: "complete", label: "Mark complete", icon: Check },
  ],
  campaigns: [{ key: "send", label: "Send campaign", icon: Send }],
  timeEntries: [
    { key: "start", label: "Start clock", icon: Play },
    { key: "stop", label: "Stop clock", icon: Square },
  ],
  financing: [
    { key: "submit", label: "Submit application", icon: Send },
    { key: "approve", label: "Simulate approval", icon: Check },
  ],
  leads: [{ key: "convert", label: "Convert to customer", icon: UserPlus }],
  reviews: [{ key: "request", label: "Request review", icon: Send }],
};

export function TemplatePreview({ record }: { record: DemoRecord }) {
  const template = asTemplate(record);
  return (
    <DocumentPreview
      draft={{
        ...template,
        design: parseEmailDesign(template.design) ?? undefined,
      }}
      selectable
    />
  );
}

export function Conversation({ record }: { record: DemoRecord }) {
  const { db, reload, notify } = useWorkspace();
  const { t, dateLabel } = useI18n();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="conversation">
      <div className="chat-messages">
        {db.replica.records.messages
          .filter((m) => m.chatId === record.id)
          .slice()
          .reverse()
          .map((m) => (
            <article
              key={m.id}
              className={m.sender === "Shop" ? "from-shop" : "from-customer"}
            >
              <small>
                {t(String(m.sender))} · {dateLabel(String(m.createdAt))}
              </small>
              <p>{String(m.message)}</p>
            </article>
          ))}
      </div>
      <form
        action="/api/v1/records/messages"
        method="post"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api("/records/messages", {
              method: "POST",
              body: JSON.stringify({
                chatId: record.id,
                sender: "Shop",
                message,
              }),
            });
            await reload();
            setMessage("");
            notify("Mock message sent");
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Could not save changes.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field">
          <span>{t("Reply")}</span>
          <textarea
            name="message"
            rows={3}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <button
          type="submit"
          className="button primary"
          disabled={busy || record.status === "Closed"}
        >
          <Send size={15} />
          {t("Send reply")}
        </button>
      </form>
    </div>
  );
}

export function ResourcePage({
  resource,
  embedded = false,
  channel,
}: {
  resource: ResourceKey;
  embedded?: boolean;
  channel?: "Document" | "Email";
}) {
  const { db, reload, notify, inspect } = useWorkspace();
  const { t } = useI18n();
  const { session } = useSession();
  const ownTime =
    resource === "timeEntries" &&
    !session?.fullAccess &&
    !session?.permissions.includes("Time Tracking.All") &&
    session?.permissions.includes("Time Tracking.Self");
  const definition: ResourceDefinition = resources[resource];
  const title = channel === "Email" ? "Email Templates" : definition.title;
  const rows = db.replica.records[resource].filter(
    (row) =>
      (!channel || (row.channel || "Document") === channel) &&
      (resource !== "timeEntries" ||
        session?.fullAccess ||
        session?.permissions.includes("Time Tracking.All") ||
        !session?.permissions.includes("Time Tracking.Self") ||
        row.employeeId === session.employeeId),
  );
  const [mode, setMode] = useState<{
    type: "create" | "edit" | "detail";
    id?: string;
  } | null>(null);
  const [tab, setTab] = useState("All");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = rows.find((r) => r.id === mode?.id);
  const columns: GridColumn<DemoRecord>[] = definition.fields
    .filter((f) => !f.hidden && f.type !== "image")
    .map((field) => ({
      key: field.key,
      label: field.label,
      value: (row) =>
        resource === "reviews" && field.key === "invoiceId"
          ? String(row.documentNumber || displayField(db, row, field))
          : displayField(db, row, field),
      kind:
        field.type === "money"
          ? "money"
          : field.type === "date"
            ? "date"
            : field.key === "status"
              ? "status"
              : undefined,
    }));
  columns.push({
    key: "createdAt",
    label: "Date created",
    value: (row) => row.createdAt,
    kind: "date",
  });
  if (resource === "reminders")
    columns.push({
      key: "timeLeft",
      label: "Days left",
      value: (row) =>
        Math.round(
          (Date.parse(String(row.dueAt)) - Date.parse(localDate())) / 86400000,
        ),
    });
  const tabs =
    resource === "accounting"
      ? ["All", "Expense", "Purchase", "Purchase order", "Income"]
      : resource === "timeEntries"
        ? ["All", "Running", "Stopped"]
        : [];
  const filtered = rows.filter(
    (row) =>
      tab === "All" ||
      (resource === "accounting" ? row.kind : row.status) === tab,
  );
  async function act(row: DemoRecord, action: string) {
    setBusy(true);
    setError("");
    try {
      await api(`/records/${resource}/${row.id}/actions`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      await reload();
      notify("Simulation completed.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  function actionButtons(row: DemoRecord) {
    return actions[resource]
      ?.filter((action) => {
        if (resource === "timeEntries")
          return action.key === (row.status === "Running" ? "stop" : "start");
        if (resource === "accounting")
          return action.key === "receive"
            ? row.kind === "Purchase order" && row.status !== "Received"
            : String(row.paymentStatus ?? row.status) !== "Paid";
        if (action.key === "send") return row.status !== "Sent";
        if (action.key === "convert") return row.status !== "Converted";
        return true;
      })
      .map((action) => (
        <button
          key={action.key}
          className="button small"
          disabled={busy}
          onClick={() => void act(row, action.key)}
        >
          <action.icon size={13} />
          {t(action.label)}
        </button>
      ));
  }
  const dateField = definition.fields.find((f) => f.type === "date");
  return (
    <div className={embedded ? "embedded-resource" : "page-enter"}>
      <PageHeading title={title} description="">
        {resource === "inspections" && (
          <Link className="button" href="/settings/?panel=inspectionTemplates">
            {t("Inspection templates")}
          </Link>
        )}
        {resource === "reminders" && (
          <Link className="button" href="/settings/?panel=reminders">
            {t("Reminder settings")}
          </Link>
        )}
        {resource === "reviews" && (
          <Link className="button" href="/settings/?panel=reviews">
            {t("Review settings")}
          </Link>
        )}
        {resource === "leads" && (
          <Link className="button" href="/settings/?panel=booking">
            {t("Booking settings")}
          </Link>
        )}
        {resource !== "activity" && (
          <button
            className="button primary"
            onClick={() => setMode({ type: "create" })}
          >
            <Plus size={16} />
            {ownTime
              ? t("Clock in")
              : t("New {name}", { name: t(definition.singular) })}
          </button>
        )}
      </PageHeading>
      {resource === "accounting" && (
        <div className="metric-strip">
          <div>
            <small>{t("Expenses")}</small>
            <strong>
              {money(
                rows
                  .filter((r) => r.kind === "Expense")
                  .reduce((s, r) => s + Number(r.amount), 0),
              )}
            </strong>
          </div>
          <div>
            <small>{t("Purchases")}</small>
            <strong>
              {money(
                rows
                  .filter((r) => r.kind === "Purchase")
                  .reduce((s, r) => s + Number(r.amount), 0),
              )}
            </strong>
          </div>
          <div>
            <small>{t("Accounts payable")}</small>
            <strong>
              {money(
                rows
                  .filter(
                    (r) =>
                      (r.paymentStatus ?? r.status) === "Unpaid" &&
                      r.kind !== "Purchase order",
                  )
                  .reduce(
                    (s, r) => s + Number(r.amount) + Number(r.tax || 0),
                    0,
                  ),
              )}
            </strong>
          </div>
        </div>
      )}
      {resource === "timeEntries" && (
        <div className="metric-strip">
          <div>
            <small>{t("Running clocks")}</small>
            <strong>{rows.filter((r) => r.status === "Running").length}</strong>
          </div>
          <div>
            <small>{t("Recorded hours")}</small>
            <strong>
              {rows.reduce((s, r) => s + Number(r.hours || 0), 0).toFixed(2)}
            </strong>
          </div>
          <div>
            <small>{t("Employees")}</small>
            <strong>{ownTime ? 1 : db.replica.records.employees.length}</strong>
          </div>
        </div>
      )}
      {tabs.length > 0 && (
        <div className="module-tabs">
          {tabs.map((value) => (
            <button
              key={value}
              className={tab === value ? "active" : ""}
              onClick={() => setTab(value)}
            >
              {t(value)}
            </button>
          ))}
        </div>
      )}
      {error && !mode && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      {resource === "roles" && (
        <p className="empty-hint">
          {t("Owner and Admin are protected full-access roles.")}
        </p>
      )}
      {resource === "users" && (
        <p className="empty-hint">
          {t(
            "Select a user and enter their PIN after opening the workspace. Keep an active Owner profile.",
          )}
        </p>
      )}
      <RecordGrid
        key={resource}
        id={resource}
        title={definition.title}
        rows={filtered}
        columns={columns}
        initialColumns={definition.columns}
        dateValue={(row) =>
          String(dateField ? row[dateField.key] : row.createdAt)
        }
        onOpen={(row) => {
          setError("");
          setMode({ type: "detail", id: row.id });
        }}
        onEdit={
          resource === "activity" || ownTime
            ? undefined
            : (row) => setMode({ type: "edit", id: row.id })
        }
        deleteResource={
          resource === "activity" || ownTime ? undefined : resource
        }
        actions={actionButtons}
      />
      {resource !== "activity" && !embedded && (
        <button
          className="floating-add"
          aria-label={t("New {name}", { name: t(definition.singular) })}
          onClick={() => setMode({ type: "create" })}
        >
          <Plus size={24} />
        </button>
      )}
      {mode && mode.type !== "detail" && (
        <RecordForm
          key={`${mode.type}-${mode.id}`}
          title={
            mode.type === "edit"
              ? t("Edit {name}", { name: t(definition.singular) })
              : t("New {name}", { name: t(definition.singular) })
          }
          fields={(definition.fields as RecordField[]).map((field) => ({
            ...field,
            hidden: field.hidden || Boolean(ownTime && field.key === "status"),
            disabled:
              Boolean(ownTime && field.key === "employeeId") ||
              (resource === "users" &&
                field.key === "roleId" &&
                db.replica.records.roles.find(
                  (row) => row.id === current?.roleId,
                )?.systemRole === "Owner"),
          }))}
          initial={
            current ??
            (ownTime
              ? {
                  employeeId: session?.employeeId || "",
                  status: "Running",
                  startedAt: `${localDate()}T${new Date().toTimeString().slice(0, 5)}`,
                }
              : channel
                ? { channel }
                : undefined)
          }
          onClose={() => setMode(null)}
          onSave={async (values) => {
            await api(
              `/records/${resource}${mode.type === "edit" ? `/${mode.id}` : ""}`,
              {
                method: mode.type === "edit" ? "PATCH" : "POST",
                body: JSON.stringify(values),
              },
            );
            await reload();
            setMode(null);
            notify("Changes saved.");
          }}
        />
      )}
      {mode?.type === "detail" && current && (
        <Dialog
          title={String(current.name ?? current.number ?? definition.singular)}
          wide
          onClose={() => setMode(null)}
        >
          <div className="dialog-body replica-preview">
            <div className="record-detail-top">
              <span className="record-reference">{t(definition.title)}</span>
              {current.status && <Badge status={String(current.status)} />}
            </div>
            {resource === "templates" ? (
              <TemplatePreview record={current} />
            ) : resource === "chats" ? (
              <Conversation record={current} />
            ) : (
              <dl className="record-detail-grid">
                {definition.fields
                  .filter((f) => !f.hidden)
                  .map((field) => (
                    <div
                      key={field.key}
                      className={field.type === "textarea" ? "full-width" : ""}
                    >
                      <dt>{t(field.label)}</dt>
                      <dd>
                        {field.key === "status" ||
                        (resource === "inspections" &&
                          [
                            "Good",
                            "Attention",
                            "Urgent",
                            "Not checked",
                          ].includes(String(current[field.key]))) ? (
                          <Badge status={String(current[field.key])} />
                        ) : field.type === "image" && current[field.key] ? (
                          <img
                            className="inspection-attachment"
                            src={String(current[field.key])}
                            alt={t(field.label)}
                          />
                        ) : field.type === "money" ? (
                          money(Number(current[field.key] ?? 0))
                        ) : (
                          t(String(displayField(db, current, field))) || "—"
                        )}
                      </dd>
                    </div>
                  ))}
              </dl>
            )}
            <div className="related-record-links">
              {current.customerId && (
                <button
                  className="button"
                  onClick={() => {
                    setMode(null);
                    inspect("customer", String(current.customerId));
                  }}
                >
                  {t("Open customer")}
                </button>
              )}
              {current.vehicleId && (
                <button
                  className="button"
                  onClick={() => {
                    setMode(null);
                    inspect("vehicle", String(current.vehicleId));
                  }}
                >
                  {t("Open vehicle")}
                </button>
              )}
              {current.workOrderId && (
                <button
                  className="button"
                  onClick={() => {
                    setMode(null);
                    inspect("work-order", String(current.workOrderId));
                  }}
                >
                  {t("Open work order")}
                </button>
              )}
            </div>
            {resource === "vendors" && <VendorTransactions vendor={current} />}
            {error && (
              <p className="form-error" role="alert">
                {t(error)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            <div className="record-actions">
              {actionButtons(current)}
              {resource === "reminders" && (
                <>
                  <DocumentOutput
                    target={{
                      kind: "Reminder",
                      id: current.id,
                      formType: "Service Reminder",
                    }}
                  />
                  <ServiceSticker id={current.id} />
                </>
              )}
              {resource === "employees" && (
                <DocumentOutput
                  target={{
                    kind: "Employee",
                    id: current.id,
                    formType: "Payslip",
                  }}
                  label="Payslip"
                />
              )}
            </div>
            {["inspections", "reminders", "accounting", "templates"].includes(
              resource,
            ) && (
              <button className="button" onClick={() => window.print()}>
                <Printer size={15} />
                {t("Print / PDF")}
              </button>
            )}
            {resource !== "activity" && !ownTime && (
              <button
                className="button primary"
                onClick={() => setMode({ type: "edit", id: current.id })}
              >
                {t("Edit")}
              </button>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
