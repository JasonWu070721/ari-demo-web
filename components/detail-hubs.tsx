"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { localDate, money } from "@/lib/format";
import type { Customer, Vehicle } from "@/lib/types";
import type { DemoRecord } from "@/lib/replica";
import type { CustomerCreditEntry } from "@/lib/customer-credit";
import { hasAccess } from "@/lib/session";
import { useSession } from "./session-provider";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Conversation } from "./resource-page";
import { Badge, Dialog, Field } from "./ui";

function ContextDocumentActions({
  customerId,
  vehicleId,
}: {
  customerId: string;
  vehicleId?: string;
}) {
  const { setModal } = useWorkspace(),
    { session } = useSession(),
    { t } = useI18n();
  return (
    <div className="record-actions">
      {(
        [
          ["WorkOrder", "Work orders", "New Job Card"],
          ["Estimate", "Estimates", "New Estimate"],
          ["Invoice", "Invoices", "New Invoice"],
        ] as const
      )
        .filter(([, module]) => hasAccess(session, module, "Create"))
        .map(([kind, , label]) => (
          <button
            className="button"
            key={kind}
            onClick={() =>
              setModal({
                type: "document",
                kind,
                initial: { customerId, vehicleId },
              })
            }
          >
            {t(label)}
          </button>
        ))}
      {hasAccess(session, "Appointments", "Create") && (
        <button
          className="button"
          onClick={() =>
            setModal({
              type: "appointment",
              initial: { customerId, vehicleId },
            })
          }
        >
          {t("New appointment")}
        </button>
      )}
    </div>
  );
}
export function CustomerHub({ customer }: { customer: Customer }) {
  const { db, setModal, reload, notify } = useWorkspace(),
    { session } = useSession(),
    { t, dateLabel } = useI18n();
  const [panel, setPanel] = useState<"credit" | "chat">();
  const [chatId, setChatId] = useState("");
  const [credit, setCredit] = useState<{
    balance: number;
    entries: CustomerCreditEntry[];
  }>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const requestId = useRef(crypto.randomUUID());
  const invoices = db.invoices.filter(
    (row) =>
      row.customerId === customer.id &&
      row.kind === "Invoice" &&
      row.status !== "Voided",
  );
  const paid = invoices.reduce((sum, row) => sum + row.paid, 0);
  const due = invoices
    .filter((row) => !["Written Off", "Written off"].includes(row.status))
    .reduce((sum, row) => sum + Math.max(0, row.total - row.paid), 0);
  async function open(panel: "credit" | "chat") {
    setPanel(panel);
    setBusy(true);
    setError("");
    try {
      if (panel === "credit")
        setCredit(await api(`/customers/${customer.id}/credit`));
      else
        setChatId(
          db.replica.records.chats.find((row) => row.customerId === customer.id)
            ?.id || "",
        );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="detail-hub">
      <ContextDocumentActions customerId={customer.id} />
      <div className="record-actions">
        <Link
          className="button"
          href={`/client-portal/?customerId=${customer.id}`}
          onClick={() => setModal(null)}
        >
          {t("Client Portal")}
        </Link>
        <button className="button" onClick={() => void open("chat")}>
          {t("Client Portal Chat")}
        </button>
        <button className="button" onClick={() => void open("credit")}>
          {t("Account credit")}
        </button>
        {hasAccess(session, "Vehicles", "Create") && (
          <button
            className="button"
            onClick={() =>
              setModal({
                type: "edit-core",
                resource: "vehicles",
                initial: { customerId: customer.id },
              })
            }
          >
            {t("Add vehicle")}
          </button>
        )}
        {hasAccess(session, "Customers", "Edit") && (
          <button
            className="button"
            onClick={() =>
              setModal({
                type: "edit-core",
                resource: "customers",
                id: customer.id,
              })
            }
          >
            {t("Customer settings")}
          </button>
        )}
      </div>
      <div className="detail-mini-stats">
        <div>
          <strong>{money(paid)}</strong>
          <span>{t("Total paid")}</span>
        </div>
        <div>
          <strong>{money(due)}</strong>
          <span>{t("Amount due")}</span>
        </div>
        <div>
          <strong>{money(Number(customer.credit || 0))}</strong>
          <span>{t("Account credit")}</span>
        </div>
      </div>
      {customer.labels && (
        <p>
          {t("Labels")} · {customer.labels}
        </p>
      )}
      {panel && (
        <Dialog
          title={panel === "credit" ? "Account credit" : "Client Portal Chat"}
          wide
          onClose={() => setPanel(undefined)}
        >
          <div className="dialog-body">
            {error && (
              <p role="alert" className="form-error">
                {t(error)}
              </p>
            )}
            {busy && <p role="status">{t("Loading…")}</p>}
            {panel === "credit" && credit && (
              <>
                <h3>
                  {t("Available credit")} · {money(credit.balance)}
                </h3>
                <div className="credit-ledger">
                  {credit.entries.map((row) => (
                    <article key={row.id}>
                      <div>
                        <strong>{t(row.source)}</strong>
                        <small>{dateLabel(row.date)}</small>
                        <p>{row.reason}</p>
                      </div>
                      <strong>{money(row.amount)}</strong>
                    </article>
                  ))}
                </div>
                {hasAccess(session, "Customers", "Edit") && (
                  <form
                    className="form-grid"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const form = event.currentTarget,
                        values = Object.fromEntries(new FormData(form));
                      setBusy(true);
                      setError("");
                      try {
                        await api(`/customers/${customer.id}/credit`, {
                          method: "POST",
                          body: JSON.stringify({
                            ...values,
                            amount: Number(values.amount),
                            requestId: requestId.current,
                          }),
                        });
                        requestId.current = crypto.randomUUID();
                        await reload();
                        setCredit(
                          await api(`/customers/${customer.id}/credit`),
                        );
                        form.reset();
                        notify("Credit adjustment saved.");
                      } catch (error) {
                        setError((error as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <Field label={t("Credit adjustment")}>
                      <input name="amount" type="number" step="0.01" required />
                    </Field>
                    <Field label={t("Date")}>
                      <input
                        name="date"
                        type="date"
                        required
                        defaultValue={localDate()}
                      />
                    </Field>
                    <Field label={t("Reason")}>
                      <input name="reason" required />
                    </Field>
                    <button
                      className="button primary"
                      disabled={busy}
                      type="submit"
                    >
                      {t("Save credit entry")}
                    </button>
                  </form>
                )}
              </>
            )}
            {panel === "chat" &&
              (chatId ? (
                <Conversation
                  record={db.replica.records.chats.find(
                    (row) => row.id === chatId,
                  )!}
                />
              ) : (
                <>
                  <p>{t("No conversation yet.")}</p>
                  {hasAccess(session, "Customers", "Create") && (
                    <button
                      className="button primary"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setError("");
                        try {
                          const row = await api<DemoRecord>("/records/chats", {
                            method: "POST",
                            body: JSON.stringify({
                              customerId: customer.id,
                              subject: `${customer.name}的維修諮詢`,
                              status: "Open",
                            }),
                          });
                          await reload();
                          setChatId(row.id);
                        } catch (error) {
                          setError((error as Error).message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {t("Start conversation")}
                    </button>
                  )}
                </>
              ))}
          </div>
        </Dialog>
      )}
    </section>
  );
}
interface VehicleHistory {
  source: string;
  mock: boolean;
  history: {
    id: string;
    date: string;
    title: string;
    mileage: number;
    unit: string;
    shop: string;
    workOrderId: string;
  }[];
}
export function VehicleHub({ vehicle }: { vehicle: Vehicle }) {
  const { db, setModal, inspect, reload, notify } = useWorkspace(),
    { session } = useSession(),
    { t, dateLabel } = useI18n();
  const [panel, setPanel] = useState<"nhtsa" | "history" | "deferred">();
  const [report, setReport] = useState<Record<string, string | number>>();
  const [history, setHistory] = useState<VehicleHistory>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const links = [
    {
      label: "Labor Guides",
      path: `/labor-guides/?vehicleId=${vehicle.id}`,
      module: "Diagnosis",
    },
    {
      label: "Service Reminders",
      path: `/service-reminders/?vehicleId=${vehicle.id}`,
      module: "Reminders",
    },
    {
      label: "New Inspection",
      path: `/inspections/?vehicleId=${vehicle.id}&new=1`,
      module: "Inspections",
    },
    {
      label: "New reminder",
      path: `/service-reminders/?vehicleId=${vehicle.id}&new=1`,
      module: "Reminders",
    },
  ];
  async function open(value: typeof panel) {
    setPanel(value);
    setBusy(true);
    setError("");
    try {
      if (value === "nhtsa")
        setReport(await api(`/vehicles/${vehicle.id}/nhtsa`));
      if (value === "history")
        setHistory(await api(`/vehicles/${vehicle.id}/history`));
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="detail-hub">
      <ContextDocumentActions
        customerId={vehicle.customerId}
        vehicleId={vehicle.id}
      />
      <div className="record-actions">
        {links
          .filter((link) =>
            hasAccess(
              session,
              link.module,
              link.module === "Diagnosis"
                ? "Full"
                : link.label.startsWith("New")
                  ? "Create"
                  : "View",
            ),
          )
          .map((link) => (
            <Link
              key={link.label}
              className="button"
              href={link.path}
              onClick={() => setModal(null)}
            >
              {t(link.label)}
            </Link>
          ))}
        <button className="button" onClick={() => void open("nhtsa")}>
          {t("NHTSA vehicle details")}
        </button>
        <button className="button" onClick={() => void open("history")}>
          {t("Carfax service history")}
        </button>
        <button className="button" onClick={() => void open("deferred")}>
          {t("Deferred work")}
        </button>
      </div>
      {vehicle.labels && (
        <p>
          {t("Labels")} · {vehicle.labels}
        </p>
      )}
      <div className="detail-section">
        <h3>{t("Estimates & invoices")}</h3>
        {db.invoices
          .filter((row) => row.vehicleId === vehicle.id)
          .map((row) => (
            <button
              className="related-list-row"
              key={row.id}
              onClick={() => inspect("invoice", row.id)}
            >
              <span>
                <strong>
                  {row.number} · {row.title}
                </strong>
                <small>
                  {t(row.kind)} · {dateLabel(row.createdAt)}
                </small>
              </span>
              <Badge status={row.status} />
            </button>
          ))}
      </div>
      <div className="detail-section">
        <h3>{t("Inspections")}</h3>
        {db.replica.records.inspections
          .filter((row) => row.vehicleId === vehicle.id)
          .map((row) => (
            <Link
              className="related-list-row"
              key={row.id}
              href={`/inspections/?inspectionId=${row.id}&vehicleId=${vehicle.id}`}
              onClick={() => setModal(null)}
            >
              <span>
                {String(row.number)} · {dateLabel(String(row.date))}
              </span>
              <Badge status={String(row.status)} />
            </Link>
          ))}
      </div>
      {panel && (
        <Dialog
          title={
            panel === "nhtsa"
              ? "NHTSA vehicle details"
              : panel === "history"
                ? "Carfax service history"
                : "Deferred work"
          }
          wide
          onClose={() => setPanel(undefined)}
        >
          <div className="dialog-body">
            {error && (
              <p role="alert" className="form-error">
                {t(error)}
              </p>
            )}
            {busy && <p role="status">{t("Loading…")}</p>}
            {panel === "nhtsa" && report && (
              <>
                <Badge status="Mock response" />
                <dl className="record-detail-grid">
                  {(
                    [
                      ["vin", "VIN"],
                      ["make", "Make"],
                      ["model", "Model"],
                      ["year", "Year"],
                      ["engine", "Engine"],
                      ["transmission", "Transmission"],
                      ["drivenWheels", "Driven wheels"],
                      ["category", "Category"],
                      ["doors", "Doors"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <dt>{t(label)}</dt>
                      <dd>{t(String(report[key]))}</dd>
                    </div>
                  ))}
                </dl>
                {hasAccess(session, "Vehicles", "Edit") && (
                  <button
                    className="button primary"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setError("");
                      try {
                        await api(`/editor/vehicles/${vehicle.id}`, {
                          method: "PATCH",
                          body: JSON.stringify(report),
                        });
                        await reload();
                        notify("Vehicle details updated.");
                        setPanel(undefined);
                      } catch (error) {
                        setError((error as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {t("Apply vehicle details")}
                  </button>
                )}
              </>
            )}
            {panel === "history" && history && (
              <>
                <Badge status="Mock response" />
                {history.history.map((row) => (
                  <article className="vehicle-history-entry" key={row.id}>
                    <strong>{row.title}</strong>
                    <p>
                      {dateLabel(row.date)} · {row.mileage.toLocaleString()}{" "}
                      {t(row.unit)} · {row.shop}
                    </p>
                    {row.workOrderId && (
                      <button
                        className="text-link"
                        onClick={() => inspect("work-order", row.workOrderId)}
                      >
                        {t("Open Job Card")}
                      </button>
                    )}
                  </article>
                ))}
              </>
            )}
            {panel === "deferred" && (
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  const values = Object.fromEntries(
                    new FormData(event.currentTarget),
                  );
                  setBusy(true);
                  setError("");
                  try {
                    await api(`/editor/vehicles/${vehicle.id}`, {
                      method: "PATCH",
                      body: JSON.stringify(values),
                    });
                    await reload();
                    notify("Changes saved.");
                    setPanel(undefined);
                  } catch (error) {
                    setError((error as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Field label={t("Deferred work")}>
                  <textarea
                    name="deferredNotes"
                    rows={6}
                    readOnly={!hasAccess(session, "Vehicles", "Edit")}
                    defaultValue={vehicle.deferredNotes || ""}
                  />
                </Field>
                {hasAccess(session, "Vehicles", "Edit") && (
                  <button
                    className="button primary"
                    disabled={busy}
                    type="submit"
                  >
                    {t("Save changes")}
                  </button>
                )}
              </form>
            )}
          </div>
        </Dialog>
      )}
    </section>
  );
}

export function LinkedDocumentInspections({ ids }: { ids: string[] }) {
  const { db, setModal } = useWorkspace(),
    { t } = useI18n();
  if (!ids.length) return null;
  return (
    <section className="detail-section">
      <h3>{t("Linked inspections")}</h3>
      {db.replica.records.inspections
        .filter((row) => ids.includes(row.id))
        .map((row) => (
          <Link
            className="related-list-row"
            href={`/inspections/?inspectionId=${row.id}&vehicleId=${row.vehicleId}`}
            key={row.id}
            onClick={() => setModal(null)}
          >
            <span>{String(row.number)}</span>
            <Badge status={String(row.status)} />
          </Link>
        ))}
    </section>
  );
}
