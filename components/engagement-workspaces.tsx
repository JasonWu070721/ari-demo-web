"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import useSWR from "swr";
import { Star, Send } from "lucide-react";
import { api } from "@/lib/api";
import { dateBounds } from "@/lib/date-ranges";
import { dateOnly, localDate, shiftDate } from "@/lib/format";
import type { DemoRecord } from "@/lib/replica";
import { resources } from "@/lib/replica";
import { hasAccess } from "@/lib/session";
import type { LeadEventKind } from "@/lib/leads";
import { useWorkspace } from "./workspace-provider";
import { useSession } from "./session-provider";
import { useI18n } from "./i18n-provider";
import { Badge, Dialog, Field, PageHeading, TableRegion } from "./ui";
import { RecordGrid } from "./record-grid";
import { RecordForm } from "./record-form";
import { NotificationCenter } from "./notification-center";

function ReviewInvite({ onClose }: { onClose: () => void }) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const documents = [
    ...db.invoices.map((row) => ({
      id: row.id,
      kind: row.kind,
      number: row.number,
      customerId: row.customerId,
    })),
    ...db.replica.records.inspections.map((row) => ({
      id: row.id,
      kind: "Inspection",
      number: String(row.number),
      customerId: String(row.customerId),
    })),
  ].filter((row) => db.replica.preferences[`reviewShow${row.kind}`] !== false);
  const [selected, setSelected] = useState(documents[0]?.id || ""),
    [channel, setChannel] = useState("Email");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const requestId = useRef(crypto.randomUUID());
  const document = documents.find((row) => row.id === selected);
  const customer = db.customers.find((row) => row.id === document?.customerId);
  return (
    <Dialog title="Request review" onClose={onClose}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api("/reviews/request", {
              method: "POST",
              body: JSON.stringify({
                documentId: document?.id,
                kind: document?.kind,
                channel,
                requestId: requestId.current,
              }),
            });
            await reload();
            notify("Review invitation recorded.");
            onClose();
          } catch (error) {
            setError((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dialog-body">
          <Field label={t("Document")}>
            <select
              required
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
            >
              {documents.map((row) => (
                <option value={row.id} key={row.id}>
                  {row.number} · {t(row.kind)} ·{" "}
                  {
                    db.customers.find(
                      (customer) => customer.id === row.customerId,
                    )?.name
                  }
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Channel")}>
            <select
              value={channel}
              onChange={(event) => setChannel(event.target.value)}
            >
              <option>Email</option>
              <option>SMS</option>
            </select>
          </Field>
          <p>
            {t("Recipient")} ·{" "}
            {channel === "Email"
              ? customer?.email || t("Missing recipient")
              : customer?.phone || t("Missing recipient")}
          </p>
          <div className="notification-text">
            <strong>{String(db.replica.preferences.reviewHeadline)}</strong>
            <p>{String(db.replica.preferences.reviewMessage)}</p>
            <p>{document?.number}</p>
          </div>
          {error && (
            <p role="alert" className="form-error">
              {t(error)}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          <button className="button primary" disabled={busy || !document}>
            <Send size={15} />
            {t("Send mock invitation")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
export function ReviewsWorkspace() {
  const { db, reload, inspect, notify } = useWorkspace();
  const { session } = useSession();
  const { t, dateLabel } = useI18n();
  const [from, setFrom] = useState(shiftDate(localDate(), -89)),
    [to, setTo] = useState(localDate());
  const [rating, setRating] = useState("All"),
    [selectedId, setSelectedId] = useState("");
  const [invite, setInvite] = useState(false),
    [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const validRange = Boolean(from && to && from <= to);
  const period = db.replica.records.reviews.filter(
    (row) =>
      validRange &&
      dateOnly(String(row.date || row.createdAt)) >= from &&
      dateOnly(String(row.date || row.createdAt)) <= to,
  );
  const average = period.length
    ? period.reduce((sum, row) => sum + Number(row.rating || 0), 0) /
      period.length
    : 0;
  const selected = db.replica.records.reviews.find(
    (row) => row.id === selectedId,
  );
  const doc =
    selected &&
    db.invoices.find(
      (row) => row.id === (selected.documentId || selected.invoiceId),
    );
  return (
    <div className="page-enter">
      <PageHeading
        title="Reviews"
        description="Customer feedback and review requests."
      >
        <Link href="/settings/?panel=reviews" className="button">
          {t("Review settings")}
        </Link>
        <NotificationCenter />
        {hasAccess(session, "Settings", "Edit") && (
          <button className="button primary" onClick={() => setInvite(true)}>
            <Send size={15} />
            {t("Request review")}
          </button>
        )}
      </PageHeading>
      <div className="engagement-filters">
        <Field label={t("Start date")}>
          <input
            type="date"
            value={from}
            max={to}
            onChange={(event) => setFrom(event.target.value)}
          />
        </Field>
        <Field label={t("End date")}>
          <input
            type="date"
            value={to}
            min={from}
            onChange={(event) => setTo(event.target.value)}
          />
        </Field>
        <Field label={t("Rating")}>
          <select
            value={rating}
            onChange={(event) => setRating(event.target.value)}
          >
            <option value="All">{t("All ratings")}</option>
            {[5, 4, 3, 2, 1].map((value) => (
              <option key={value} value={value}>
                {value} / 5
              </option>
            ))}
          </select>
        </Field>
      </div>
      {!validRange && (
        <p role="alert" className="form-error">
          {t("Choose a valid date range.")}
        </p>
      )}
      <section className="panel review-summary">
        <div className="review-score">
          <Star size={30} />
          <strong>{average.toFixed(1)}</strong>
          <span>{t("Average rating")}</span>
          <small>{t("{count} reviews", { count: period.length })}</small>
        </div>
        <div
          className="rating-distribution"
          aria-label={t("Rating distribution")}
        >
          {[5, 4, 3, 2, 1].map((value) => {
            const count = period.filter(
              (row) => Number(row.rating) === value,
            ).length;
            return (
              <button
                key={value}
                className={rating === String(value) ? "selected" : ""}
                onClick={() =>
                  setRating(rating === String(value) ? "All" : String(value))
                }
                aria-label={t("{rating} stars, {count} reviews", {
                  rating: value,
                  count,
                })}
              >
                <span>
                  {value} <Star size={12} />
                </span>
                <span className="rating-track">
                  <i
                    style={{
                      width: `${period.length ? (count / period.length) * 100 : 0}%`,
                    }}
                  />
                </span>
                <span>{count}</span>
              </button>
            );
          })}
        </div>
      </section>
      <RecordGrid
        id="reviews-specialized"
        title="Reviews"
        rows={period.filter(
          (row) => rating === "All" || String(row.rating) === rating,
        )}
        columns={[
          {
            key: "date",
            label: "Date",
            value: (row) => String(row.date || row.createdAt),
            kind: "date",
          },
          {
            key: "customerId",
            label: "Customer",
            value: (row) =>
              db.customers.find((customer) => customer.id === row.customerId)
                ?.name || "",
          },
          {
            key: "rating",
            label: "Rating",
            value: (row) => Number(row.rating),
            render: (row) => (
              <span className="review-stars">
                {"★".repeat(Math.max(0, Math.min(5, Number(row.rating))))}{" "}
                <small>{row.rating}/5</small>
              </span>
            ),
          },
          {
            key: "comment",
            label: "Comment",
            value: (row) => String(row.comment),
          },
          {
            key: "document",
            label: "Document",
            value: (row) =>
              String(
                row.documentNumber ||
                  db.invoices.find(
                    (invoice) =>
                      invoice.id === (row.documentId || row.invoiceId),
                  )?.number ||
                  "",
              ),
          },
          {
            key: "technician",
            label: "Technician",
            value: (row) => String(row.technician || ""),
          },
          {
            key: "reply",
            label: "Reply",
            value: (row) => String(row.reply || ""),
          },
        ]}
        onOpen={(row) => {
          setSelectedId(row.id);
          setReply(String(row.reply || ""));
          setError("");
        }}
      />
      {invite && <ReviewInvite onClose={() => setInvite(false)} />}
      {selected && (
        <Dialog title="Review details" onClose={() => setSelectedId("")}>
          <div className="dialog-body">
            <h3>
              {db.customers.find((row) => row.id === selected.customerId)?.name}
            </h3>
            <p>
              {dateLabel(String(selected.date))} · {Number(selected.rating)} / 5
            </p>
            <p className="review-comment">{String(selected.comment)}</p>
            <p>
              {t("Technician")} · {String(selected.technician || "—")}
            </p>
            <div className="record-actions">
              {doc && (
                <button
                  className="button"
                  onClick={() => {
                    setSelectedId("");
                    inspect("invoice", doc.id);
                  }}
                >
                  {doc.number}
                </button>
              )}
              {selected.documentKind === "Inspection" && (
                <Link
                  className="button"
                  href={`/client-portal/?inspectionId=${encodeURIComponent(String(selected.documentId))}`}
                >
                  {t("View inspection")}
                </Link>
              )}
              <NotificationCenter
                reference={String(selected.documentId || selected.invoiceId)}
              />
            </div>
            {hasAccess(session, "Settings", "Edit") && (
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  setBusy(true);
                  setError("");
                  try {
                    await api(`/records/reviews/${selected.id}`, {
                      method: "PATCH",
                      body: JSON.stringify({ ...selected, reply }),
                    });
                    await reload();
                    notify("Review reply saved.");
                  } catch (error) {
                    setError((error as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Field label={t("Reply")}>
                  <textarea
                    rows={3}
                    value={reply}
                    onChange={(event) => setReply(event.target.value)}
                  />
                </Field>
                <button className="button primary" disabled={busy}>
                  {t("Save reply")}
                </button>
              </form>
            )}
            {error && (
              <p role="alert" className="form-error">
                {t(error)}
              </p>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
interface LeadMetrics {
  totals: Record<LeadEventKind, number>;
  conversion: number;
  series: ({ date: string } & Record<LeadEventKind, number>)[];
}
export function LeadsWorkspace() {
  const { db, reload, inspect, notify } = useWorkspace();
  const { session } = useSession();
  const { t, dateLabel } = useI18n();
  const [period, setPeriod] = useState("This Month"),
    [from, setFrom] = useState(() => dateBounds("This Month", "", "")[0]),
    [to, setTo] = useState(() => dateBounds("This Month", "", "")[1]);
  const [kind, setKind] = useState<LeadEventKind>("View"),
    [selectedId, setSelectedId] = useState(""),
    [editing, setEditing] = useState<DemoRecord | "new">();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const validRange = Boolean(from && to && from <= to);
  const { data, error: metricsError } = useSWR<LeadMetrics>(
    validRange ? `/leads/metrics?from=${from}&to=${to}` : null,
    (path: string) => api<LeadMetrics>(path),
  );
  const metrics: [LeadEventKind, string][] = [
    ["View", "Shop views"],
    ["Click", "Contact clicks"],
    ["Directions", "Driving directions"],
    ["Appointment", "Appointments booked"],
  ];
  const selected = db.replica.records.leads.find(
    (row) => row.id === selectedId,
  );
  const maximum = Math.max(1, ...(data?.series.map((row) => row[kind]) || []));
  return (
    <div className="page-enter">
      <PageHeading
        title="Leads"
        description="Shop listing engagement and appointment enquiries."
      >
        <Link className="button" href="/booking/?listing=1">
          {t("Preview shop listing")}
        </Link>
        <Link className="button" href="/settings/?panel=listing">
          {t("Public shop settings")}
        </Link>
        {hasAccess(session, "Appointments", "Create") && (
          <button className="button primary" onClick={() => setEditing("new")}>
            {t("New lead")}
          </button>
        )}
      </PageHeading>
      <div className="engagement-filters">
        <Field label={t("Period")}>
          <select
            value={period}
            onChange={(event) => {
              const value = event.target.value;
              setPeriod(value);
              if (value !== "Custom") {
                const [start, end] = dateBounds(value, "", "");
                setFrom(start);
                setTo(end);
              }
            }}
          >
            {[
              "This Month",
              "Last Month",
              "This Year",
              "Last Year",
              "Custom",
            ].map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("Start date")}>
          <input
            type="date"
            max={to}
            value={from}
            onChange={(event) => {
              setPeriod("Custom");
              setFrom(event.target.value);
            }}
          />
        </Field>
        <Field label={t("End date")}>
          <input
            type="date"
            min={from}
            value={to}
            onChange={(event) => {
              setPeriod("Custom");
              setTo(event.target.value);
            }}
          />
        </Field>
      </div>
      {!validRange && (
        <p role="alert" className="form-error">
          {t("Choose a valid date range.")}
        </p>
      )}
      {metricsError && (
        <p className="form-error" role="alert">
          {t(metricsError.message)}
        </p>
      )}
      <div className="metric-strip engagement-metrics">
        {metrics.map(([key, label]) => (
          <button
            key={key}
            className={kind === key ? "active" : ""}
            onClick={() => setKind(key)}
            aria-pressed={kind === key}
          >
            <small>{t(label)}</small>
            <strong>{data?.totals[key] ?? "—"}</strong>
          </button>
        ))}
        <div>
          <small>{t("Booking conversion")}</small>
          <strong>{data ? `${data.conversion.toFixed(1)}%` : "—"}</strong>
        </div>
      </div>
      <section className="panel engagement-chart">
        <h2>
          {t(metrics.find((row) => row[0] === kind)?.[1] || "Shop views")}
        </h2>
        <div
          className="engagement-chart-scroll"
          role="region"
          aria-label={t("Daily engagement chart")}
          tabIndex={0}
        >
          <div className="engagement-chart-bars">
            {data?.series.map((row) => (
              <div key={row.date} title={`${row.date} · ${row[kind]}`}>
                <span>{row[kind]}</span>
                <i
                  style={{
                    height: `${Math.max(2, (row[kind] / maximum) * 130)}px`,
                  }}
                />
                <small>{row.date.slice(5)}</small>
              </div>
            ))}
          </div>
        </div>
        <details>
          <summary>{t("View chart data")}</summary>
          <TableRegion label="Daily engagement">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("Date")}</th>
                  {metrics.map(([key, label]) => (
                    <th key={key}>{t(label)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data?.series.map((row) => (
                  <tr key={row.date}>
                    <td>{dateLabel(row.date)}</td>
                    {metrics.map(([key]) => (
                      <td key={key}>{row[key]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableRegion>
        </details>
      </section>
      <RecordGrid
        id="leads-specialized"
        title="Appointment enquiries"
        rows={db.replica.records.leads.filter(
          (row) =>
            dateOnly(String(row.createdAt)) >= from &&
            dateOnly(String(row.createdAt)) <= to,
        )}
        columns={[
          { key: "name", label: "Name", value: (row) => String(row.name) },
          { key: "phone", label: "Phone", value: (row) => String(row.phone) },
          {
            key: "vehicle",
            label: "Vehicle",
            value: (row) => String(row.vehicle || ""),
          },
          {
            key: "appointmentAt",
            label: "Appointment date",
            value: (row) => String(row.appointmentAt || ""),
            kind: "date",
          },
          {
            key: "source",
            label: "Source",
            value: (row) => String(row.source),
          },
          {
            key: "status",
            label: "Status",
            value: (row) => String(row.status),
            kind: "status",
          },
          {
            key: "notes",
            label: "Notes",
            value: (row) => String(row.notes || ""),
          },
        ]}
        onOpen={(row) => {
          setSelectedId(row.id);
          setError("");
        }}
      />
      {editing && (
        <RecordForm
          title={editing === "new" ? "New lead" : "Edit lead"}
          fields={resources.leads.fields}
          initial={editing === "new" ? undefined : editing}
          onClose={() => setEditing(undefined)}
          onSave={async (values) => {
            await api(
              `/records/leads${editing === "new" ? "" : `/${editing.id}`}`,
              {
                method: editing === "new" ? "POST" : "PATCH",
                body: JSON.stringify(values),
              },
            );
            await reload();
            setEditing(undefined);
          }}
        />
      )}
      {selected && (
        <Dialog title="Lead details" onClose={() => setSelectedId("")}>
          <div className="dialog-body">
            <h3>{String(selected.name)}</h3>
            <Badge status={String(selected.status)} />
            <p>
              {String(selected.phone)} · {String(selected.email || "")}
            </p>
            <p>{String(selected.vehicle || "")}</p>
            <p>
              {selected.appointmentAt
                ? dateLabel(String(selected.appointmentAt), {
                    dateStyle: "short",
                    timeStyle: "short",
                  })
                : ""}
            </p>
            <p>{String(selected.notes || "")}</p>
            <div className="record-actions">
              {selected.appointmentId &&
                db.appointments.some(
                  (row) => row.id === selected.appointmentId,
                ) && (
                  <button
                    className="button"
                    onClick={() => {
                      setSelectedId("");
                      inspect("appointment", String(selected.appointmentId));
                    }}
                  >
                    {t("Open appointment")}
                  </button>
                )}
              {selected.customerId &&
                db.customers.some((row) => row.id === selected.customerId) && (
                  <button
                    className="button"
                    onClick={() => {
                      setSelectedId("");
                      inspect("customer", String(selected.customerId));
                    }}
                  >
                    {t("Open customer")}
                  </button>
                )}
              {hasAccess(session, "Appointments", "Edit") && (
                <>
                  <button
                    className="button"
                    onClick={() => setEditing(selected)}
                  >
                    {t("Edit lead")}
                  </button>
                  {selected.status !== "Converted" && (
                    <button
                      className="button primary"
                      disabled={
                        busy ||
                        (!hasAccess(session, "Customers", "Create") &&
                          !db.customers.some(
                            (customer) =>
                              customer.id === selected.customerId ||
                              (String(selected.phone || "").replace(
                                /\D/g,
                                "",
                              ) &&
                                customer.phone.replace(/\D/g, "") ===
                                  String(selected.phone).replace(/\D/g, "")),
                          ))
                      }
                      onClick={async () => {
                        setBusy(true);
                        setError("");
                        try {
                          await api(`/records/leads/${selected.id}/actions`, {
                            method: "POST",
                            body: JSON.stringify({ action: "convert" }),
                          });
                          await reload();
                          notify("Lead converted.");
                        } catch (error) {
                          setError((error as Error).message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {t("Convert to customer")}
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
          </div>
        </Dialog>
      )}
    </div>
  );
}
interface SessionRow {
  id: string;
  name: string;
  role: string;
  activityOn: string;
  createdAt: string;
  lastActiveAt: string;
  endedAt?: string;
  endedBy?: string;
  current: boolean;
}
export function ActivityWorkspace() {
  const { db, reload, notify } = useWorkspace();
  const { session } = useSession();
  const { t, dateLabel } = useI18n();
  const [tab, setTab] = useState("Team Activity"),
    [selected, setSelected] = useState<DemoRecord>();
  const [logout, setLogout] = useState<SessionRow>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [comment, setComment] = useState("");
  const commentRequest = useRef(crypto.randomUUID());
  const {
    data: sessions,
    error: sessionsError,
    mutate,
  } = useSWR<SessionRow[]>(
    tab === "User Sessions" ? "/activity/sessions" : null,
    (path: string) => api(path),
    { refreshInterval: 30000 },
  );
  const rows = db.replica.records.activity.filter((row) =>
    tab === "Client Activity" ? row.scope === "Client" : row.scope !== "Client",
  );
  return (
    <div className="page-enter">
      <PageHeading
        title="Activity"
        description="Team actions, client activity and signed-in users."
      >
        <Link className="button" href="/portal-chats/">
          {t("Client Portal Chats")}
        </Link>
        <NotificationCenter />
      </PageHeading>
      <div className="module-tabs">
        {["Team Activity", "Client Activity", "User Sessions"].map((value) => (
          <button
            className={tab === value ? "active" : ""}
            key={value}
            aria-pressed={tab === value}
            onClick={() => setTab(value)}
          >
            {t(value)}
          </button>
        ))}
      </div>
      {tab === "User Sessions" ? (
        <section className="panel">
          <TableRegion label="User Sessions">
            <table className="data-table">
              <thead>
                <tr>
                  {[
                    "User",
                    "Role",
                    "Activity On",
                    "Signed in",
                    "Last active",
                    "Status",
                    "Actions",
                  ].map((label) => (
                    <th key={label}>{t(label)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sessions?.map((row) => (
                  <tr key={row.id}>
                    <td>
                      {row.name}{" "}
                      {row.current && <small>{t("This session")}</small>}
                    </td>
                    <td>{t(row.role)}</td>
                    <td>{t(row.activityOn)}</td>
                    <td>
                      {dateLabel(row.createdAt, {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </td>
                    <td>
                      {dateLabel(row.lastActiveAt, {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </td>
                    <td>
                      <Badge status={row.endedAt ? "Signed out" : "Active"} />
                      {row.endedAt && (
                        <small className="cell-detail">
                          {dateLabel(row.endedAt, {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}{" "}
                          · {row.endedBy}
                        </small>
                      )}
                    </td>
                    <td>
                      {!row.endedAt &&
                        hasAccess(session, "Settings", "Edit") && (
                          <button
                            className="button small"
                            onClick={() => setLogout(row)}
                          >
                            {t("Log out session")}
                          </button>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableRegion>
          {sessionsError && (
            <p role="alert" className="form-error">
              {t(sessionsError.message)}
            </p>
          )}
        </section>
      ) : (
        <RecordGrid
          key={tab}
          id={`activity-${tab}`}
          title={tab}
          rows={rows}
          columns={[
            {
              key: "createdAt",
              label: "Date",
              value: (row) => String(row.createdAt),
              render: (row) =>
                dateLabel(String(row.createdAt), {
                  dateStyle: "short",
                  timeStyle: "short",
                }),
            },
            { key: "user", label: "User", value: (row) => String(row.user) },
            {
              key: "scope",
              label: "Source",
              value: (row) => String(row.scope || "Team"),
            },
            {
              key: "action",
              label: "Activity",
              value: (row) => String(row.action),
              render: (row) => t(String(row.action)),
            },
            {
              key: "resource",
              label: "Module",
              value: (row) => String(row.resource),
              render: (row) => t(String(row.resource)),
            },
            {
              key: "status",
              label: "Status",
              value: (row) => String(row.status),
              kind: "status",
            },
            {
              key: "details",
              label: "Details",
              value: (row) => String(row.details || ""),
            },
          ]}
          onOpen={setSelected}
        />
      )}
      {tab === "Team Activity" && hasAccess(session, "Settings", "Edit") && (
        <form
          className="panel dialog-body"
          method="post"
          action="/api/v1/activity/comments"
          aria-label={t("Team comment")}
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            setBusy(true);
            setError("");
            try {
              await api("/activity/comments", {
                method: "POST",
                body: JSON.stringify({
                  text: comment,
                  requestId: commentRequest.current,
                }),
              });
              commentRequest.current = crypto.randomUUID();
              setComment("");
              form.reset();
              await reload();
              notify("Comment saved.");
            } catch (error) {
              setError((error as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label={t("Comment")}>
            <textarea
              name="comment"
              value={comment}
              rows={3}
              required
              maxLength={4000}
              disabled={busy}
              placeholder={t("Type a message")}
              onChange={(event) => {
                setComment(event.target.value);
                commentRequest.current = crypto.randomUUID();
              }}
            />
          </Field>
          <div className="record-actions">
            <button className="button primary" type="submit" disabled={busy}>
              {t(busy ? "Saving…" : "Save")}
            </button>
          </div>
          {error && (
            <p role="alert" className="form-error">
              {t(error)}
            </p>
          )}
        </form>
      )}
      {selected && (
        <Dialog title="Activity details" onClose={() => setSelected(undefined)}>
          <div className="dialog-body">
            <h3>{t(String(selected.action))}</h3>
            <p>
              {selected.user} · {t(String(selected.role))}
            </p>
            <p>
              {dateLabel(String(selected.createdAt), {
                dateStyle: "short",
                timeStyle: "short",
              })}
            </p>
            <p>{t(String(selected.resource))}</p>
            <p>{String(selected.details || "")}</p>
            <p className="muted">{String(selected.referenceId || "")}</p>
          </div>
        </Dialog>
      )}
      {logout && (
        <Dialog title="Log out session" onClose={() => setLogout(undefined)}>
          <div className="dialog-body">
            <p>
              {logout.name} ·{" "}
              {dateLabel(logout.createdAt, {
                dateStyle: "short",
                timeStyle: "short",
              })}
            </p>
            <p>
              {t(
                logout.current
                  ? "This will sign out your current demo session."
                  : "This will end the selected demo session.",
              )}
            </p>
            {error && (
              <p role="alert" className="form-error">
                {t(error)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            <button className="button" onClick={() => setLogout(undefined)}>
              {t("Cancel")}
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await api(`/activity/sessions/${logout.id}/logout`, {
                    method: "POST",
                    body: "{}",
                  });
                  setLogout(undefined);
                  await mutate();
                  await reload();
                } catch (error) {
                  setError((error as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("Log out session")}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
