"use client";
import { Suspense, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { localDate } from "@/lib/format";
import { nextServiceDate, reminderServices } from "@/lib/service-reminders";
import type { DemoRecord } from "@/lib/replica";
import { hasAccess } from "@/lib/session";
import { useWorkspace } from "./workspace-provider";
import { useSession } from "./session-provider";
import { useI18n } from "./i18n-provider";
import { Badge, Dialog, Field, PageHeading } from "./ui";
import { RecordGrid } from "./record-grid";
import { ServiceSticker } from "./service-sticker";
import { NotificationCenter } from "./notification-center";
import { DocumentPreview } from "./template-preview";

function ReminderEditor({
  record,
  onClose,
}: {
  record?: DemoRecord;
  onClose: () => void;
}) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [vehicleId, setVehicleId] = useState(String(record?.vehicleId || ""));
  const [query, setQuery] = useState("");
  const [fields, setFields] = useState({
    name: String(record?.name || reminderServices[0]),
    serviceDate: String(record?.serviceDate || localDate()),
    serviceOdometer: Number(record?.serviceOdometer || 0),
    recurrenceMonths: Number(record?.recurrenceMonths ?? 6),
    recurrenceOdo: Number(
      record?.recurrenceOdo ??
        (record?.unit === "km" ? record.interval : 5000) ??
        5000,
    ),
    unit: ["km", "Miles", "Hours"].includes(String(record?.unit))
      ? String(record?.unit)
      : "km",
    dueAt: String(record?.dueAt || nextServiceDate(localDate(), 6)),
    dueMileage: Number(record?.dueMileage || 5000),
    email: record?.email !== false,
    sms: record?.sms === true,
    notificationDays: Number(record?.notificationDays ?? 7),
    notes: String(record?.notes || ""),
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const requestId = useRef(crypto.randomUUID());
  const vehicle = db.vehicles.find((row) => row.id === vehicleId);
  function change(key: keyof typeof fields, value: string | number | boolean) {
    setFields((previous) => {
      const next = { ...previous, [key]: value };
      if (["serviceDate", "recurrenceMonths"].includes(key)) {
        try {
          next.dueAt = nextServiceDate(next.serviceDate, next.recurrenceMonths);
        } catch {
          /* Native fields validate incomplete input on submit. */
        }
      }
      if (["serviceOdometer", "recurrenceOdo"].includes(key))
        next.dueMileage = next.serviceOdometer + next.recurrenceOdo;
      return next;
    });
  }
  return (
    <Dialog
      title={record ? "Edit service reminder" : "New service reminder"}
      wide
      onClose={onClose}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api(`/reminders${record ? `/${record.id}` : ""}`, {
              method: record ? "PATCH" : "POST",
              body: JSON.stringify({
                ...fields,
                vehicleId,
                expectedVersion: record?.version || 1,
                requestId: requestId.current,
              }),
            });
            await reload();
            notify("Service reminder saved.");
            onClose();
          } catch (error) {
            setError((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dialog-body">
          <h3>{t("Select vehicle")}</h3>
          <Field label={t("Search vehicles")}>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </Field>
          <Field label={t("Vehicle")}>
            <select
              required
              value={vehicleId}
              onChange={(event) => {
                const row = db.vehicles.find(
                  (row) => row.id === event.target.value,
                );
                setVehicleId(event.target.value);
                if (row)
                  setFields((previous) => ({
                    ...previous,
                    serviceOdometer: row.mileage,
                    dueMileage: row.mileage + previous.recurrenceOdo,
                  }));
              }}
            >
              <option value="">{t("Choose vehicle")}</option>
              {db.vehicles
                .filter(
                  (row) =>
                    row.id === vehicleId ||
                    `${row.plate} ${row.make} ${row.model} ${db.customers.find((customer) => customer.id === row.customerId)?.name || ""}`
                      .toLowerCase()
                      .includes(query.toLowerCase()),
                )
                .map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.plate} · {row.make} {row.model} ·{" "}
                    {
                      db.customers.find(
                        (customer) => customer.id === row.customerId,
                      )?.name
                    }
                  </option>
                ))}
            </select>
          </Field>
          {vehicle && (
            <p className="muted">
              {
                db.customers.find(
                  (customer) => customer.id === vehicle.customerId,
                )?.name
              }{" "}
              · {vehicle.mileage.toLocaleString()} {t("km")}
            </p>
          )}
          <div className="form-grid">
            <Field label={t("Service type")}>
              <input
                list="reminder-services"
                required
                value={fields.name}
                onChange={(event) => change("name", event.target.value)}
              />
              <datalist id="reminder-services">
                {reminderServices.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </Field>
            <Field label={t("Service date")}>
              <input
                type="date"
                required
                value={fields.serviceDate}
                onChange={(event) => change("serviceDate", event.target.value)}
              />
            </Field>
            <Field label={t("Current odometer")}>
              <input
                type="number"
                required
                min="0"
                value={fields.serviceOdometer}
                onChange={(event) =>
                  change("serviceOdometer", Number(event.target.value))
                }
              />
            </Field>
            <Field label={t("Odometer unit")}>
              <select
                value={fields.unit}
                onChange={(event) => change("unit", event.target.value)}
              >
                {["km", "Miles", "Hours"].map((unit) => (
                  <option key={unit} value={unit}>
                    {t(unit)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Repeat every (months)")}>
              <input
                type="number"
                required
                min="0"
                max="120"
                value={fields.recurrenceMonths}
                onChange={(event) =>
                  change("recurrenceMonths", Number(event.target.value))
                }
              />
            </Field>
            <Field label={t("Odometer interval")}>
              <input
                type="number"
                required
                min="0"
                value={fields.recurrenceOdo}
                onChange={(event) =>
                  change("recurrenceOdo", Number(event.target.value))
                }
              />
            </Field>
            <Field label={t("Due date")}>
              <input
                type="date"
                required
                min={fields.serviceDate}
                value={fields.dueAt}
                onChange={(event) => change("dueAt", event.target.value)}
              />
            </Field>
            <Field label={t("Due odometer")}>
              <input
                type="number"
                required
                min="0"
                value={fields.dueMileage}
                onChange={(event) =>
                  change("dueMileage", Number(event.target.value))
                }
              />
            </Field>
            <Field label={t("Notify days before")}>
              <input
                type="number"
                required
                min="0"
                max="90"
                value={fields.notificationDays}
                onChange={(event) =>
                  change("notificationDays", Number(event.target.value))
                }
              />
            </Field>
          </div>
          <div className="checkbox-row">
            {(["email", "sms"] as const).map((key) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={fields[key]}
                  onChange={(event) => change(key, event.target.checked)}
                />
                {t(key === "email" ? "Email reminder" : "SMS reminder")}
              </label>
            ))}
          </div>
          <Field label={t("Notes")}>
            <textarea
              rows={3}
              value={fields.notes}
              onChange={(event) => change("notes", event.target.value)}
            />
          </Field>
          {error && (
            <p role="alert" className="form-error">
              {t(error)}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          <button type="button" className="button" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button className="button primary" disabled={busy}>
            {t(busy ? "Saving…" : "Save reminder")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
export function ServiceRemindersWorkspace() {
  return (
    <Suspense>
      <ReminderQuery />
    </Suspense>
  );
}
function ReminderQuery() {
  const query = useSearchParams();
  return (
    <ReminderContent
      key={query.toString()}
      initialId={query.get("reminderId") || ""}
    />
  );
}
function ReminderContent({ initialId }: { initialId: string }) {
  const { db, reload, notify, inspect } = useWorkspace();
  const { session } = useSession();
  const { t, dateLabel } = useI18n();
  const [tab, setTab] = useState("Uncompleted");
  const [selectedId, setSelectedId] = useState(initialId);
  const [editing, setEditing] = useState<DemoRecord | "new">();
  const [qrOpen, setQrOpen] = useState(false),
    [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const rows = db.replica.records.reminders.filter(
    (row) =>
      tab === "All" ||
      (tab === "Completed"
        ? row.status === "Completed"
        : row.status !== "Completed"),
  );
  const selected = db.replica.records.reminders.find(
    (row) => row.id === selectedId,
  );
  async function action(action: string, channel?: string) {
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string }>(
        `/reminders/${selected.id}/actions`,
        {
          method: "POST",
          body: JSON.stringify({
            action,
            channel,
            requestId: crypto.randomUUID(),
          }),
        },
      );
      await reload();
      if (action === "work-order") {
        setSelectedId("");
        inspect("work-order", result.id);
      } else notify("Reminder updated.");
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeading
        title="Service Reminders"
        description="Plan the next service for each vehicle."
      >
        <>
          <Link href="/settings/?panel=reminders" className="button">
            {t("Reminder settings")}
          </Link>
          {hasAccess(session, "Reminders", "Create") && (
            <button
              className="button primary"
              onClick={() => setEditing("new")}
            >
              <Plus size={16} />
              {t("New service reminder")}
            </button>
          )}
        </>
      </PageHeading>
      <section className="panel">
        <div className="module-tabs">
          {["All", "Uncompleted", "Completed"].map((value) => (
            <button
              key={value}
              aria-pressed={tab === value}
              className={tab === value ? "active" : ""}
              onClick={() => setTab(value)}
            >
              {t(value)} (
              {
                db.replica.records.reminders.filter(
                  (row) =>
                    value === "All" ||
                    (value === "Completed"
                      ? row.status === "Completed"
                      : row.status !== "Completed"),
                ).length
              }
              )
            </button>
          ))}
        </div>
        <div className="toolbar">
          <button className="button" onClick={() => setQrOpen(true)}>
            {t("Search by QR code")}
          </button>
          <NotificationCenter />
        </div>
        <RecordGrid
          id="service-reminders"
          title="Service Reminders"
          rows={rows}
          columns={[
            { key: "name", label: "Service", value: (row) => String(row.name) },
            {
              key: "vehicle",
              label: "Vehicle",
              value: (row) =>
                db.vehicles.find((vehicle) => vehicle.id === row.vehicleId)
                  ?.plate || "",
            },
            {
              key: "customer",
              label: "Customer",
              value: (row) =>
                db.customers.find((customer) => customer.id === row.customerId)
                  ?.name || "",
            },
            {
              key: "dueAt",
              label: "Due date",
              value: (row) => String(row.dueAt),
              render: (row) => dateLabel(String(row.dueAt)),
            },
            {
              key: "dueMileage",
              label: "Due odometer",
              value: (row) => Number(row.dueMileage || 0),
              render: (row) =>
                `${Number(row.dueMileage || 0).toLocaleString()} ${t(String(["km", "Miles", "Hours"].includes(String(row.unit)) ? row.unit : "km"))}`,
            },
            {
              key: "status",
              label: "Status",
              value: (row) => String(row.status),
              render: (row) => (
                <Badge
                  status={
                    row.status !== "Completed" &&
                    String(row.dueAt) < localDate()
                      ? "Overdue"
                      : String(row.status)
                  }
                />
              ),
            },
          ]}
          onOpen={(row) => {
            setSelectedId(row.id);
            setError("");
          }}
        />
      </section>
      {editing && (
        <ReminderEditor
          record={editing === "new" ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}
      {selected && (
        <Dialog title="Service reminder" wide onClose={() => setSelectedId("")}>
          <div className="dialog-body">
            <div className="record-heading">
              <h2>{String(selected.name)}</h2>
              <Badge status={String(selected.status)} />
            </div>
            <p>
              {
                db.vehicles.find((vehicle) => vehicle.id === selected.vehicleId)
                  ?.plate
              }{" "}
              ·{" "}
              {
                db.customers.find(
                  (customer) => customer.id === selected.customerId,
                )?.name
              }
            </p>
            <p>
              {dateLabel(String(selected.dueAt))} ·{" "}
              {Number(selected.dueMileage || 0).toLocaleString()}{" "}
              {t(
                String(
                  ["km", "Miles", "Hours"].includes(String(selected.unit))
                    ? selected.unit
                    : "km",
                ),
              )}
            </p>
            <p>{String(selected.notes || "")}</p>
            <div className="record-actions">
              <ServiceSticker id={selected.id} />
              <NotificationCenter reference={selected.id} />
              {hasAccess(session, "Reminders", "Edit") && (
                <>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() => setEditing(selected)}
                  >
                    {t("Edit")}
                  </button>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() =>
                      void action(
                        selected.status === "Completed" ? "reopen" : "complete",
                      )
                    }
                  >
                    {t(
                      selected.status === "Completed"
                        ? "Reopen reminder"
                        : "Mark complete",
                    )}
                  </button>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() => void action("send", "Email")}
                  >
                    {t("Send mock email")}
                  </button>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() => void action("send", "SMS")}
                  >
                    {t("Send mock SMS")}
                  </button>
                  {hasAccess(session, "Work orders", "Create") && (
                    <button
                      className="button"
                      disabled={busy}
                      onClick={() => void action("work-order")}
                    >
                      {t(
                        selected.workOrderId
                          ? "Open work order"
                          : "Create work order",
                      )}
                    </button>
                  )}
                </>
              )}
            </div>
            {error && (
              <p className="form-error" role="alert">
                {t(error)}
              </p>
            )}
            <DocumentPreview
              target={{
                kind: "Reminder",
                id: selected.id,
                formType: "Service Reminder",
              }}
            />
          </div>
        </Dialog>
      )}
      {qrOpen && (
        <Dialog title="Search by QR code" onClose={() => setQrOpen(false)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              let id = qr.trim();
              try {
                id = new URL(id).searchParams.get("reminderId") || id;
              } catch {
                /* Raw reminder identifiers are also accepted. */
              }
              const row = db.replica.records.reminders.find(
                (row) => row.id === id,
              );
              if (row) {
                setSelectedId(row.id);
                setQrOpen(false);
                setQr("");
              } else setError("No matching reminder.");
            }}
          >
            <div className="dialog-body">
              <Field label={t("Scanned reminder link or ID")}>
                <input
                  required
                  autoFocus
                  value={qr}
                  onChange={(event) => setQr(event.target.value)}
                />
              </Field>
              {error && (
                <p role="alert" className="form-error">
                  {t(error)}
                </p>
              )}
            </div>
            <div className="dialog-footer">
              <button className="button primary">{t("Find reminder")}</button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
