"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Clock3, Play, Plus, Square, Users } from "lucide-react";
import { api } from "@/lib/api";
import { hasAccess } from "@/lib/session";
import type { DemoRecord } from "@/lib/replica";
import {
  timeActivityForEntry,
  timeInputValue as localDateTime,
  type TimeActivity,
  type TimeOverview,
} from "@/lib/time-tracking";
import { useI18n } from "./i18n-provider";
import { useSession } from "./session-provider";
import { useWorkspace } from "./workspace-provider";
import { RecordGrid, type GridColumn } from "./record-grid";
import { RecordForm } from "./record-form";
import {
  Badge,
  Dialog,
  Field,
  PageHeading,
  SearchInput,
  TableRegion,
} from "./ui";

function TimeSheet({
  record,
  activities,
  employees,
  onClose,
  onSaved,
}: {
  record?: DemoRecord;
  activities: TimeActivity[];
  employees: DemoRecord[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { reload } = useWorkspace(),
    { t } = useI18n();
  const [fields, setFields] = useState({
    employeeId: String(record?.employeeId || employees[0]?.id || ""),
    activity: String(record?.activity || ""),
    workOrderId: String(record?.workOrderId || ""),
    laborItemId: String(record?.laborItemId || ""),
    invoiceId: String(record?.invoiceId || ""),
    customActivityId: String(record?.customActivityId || ""),
    startedAt: localDateTime(
      String(record?.startedAt || new Date().toISOString()),
    ),
    endedAt:
      record?.status === "Running"
        ? ""
        : localDateTime(
            String(
              record?.endedAt || record?.startedAt || new Date().toISOString(),
            ),
          ),
    notes: String(record?.notes || ""),
  });
  const [activityId, setActivityId] = useState(
    timeActivityForEntry(activities, record)?.id ||
      (record ? "historical" : ""),
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const requestId = useRef("");
  const duration = fields.endedAt
    ? Math.max(
        0,
        (Date.parse(fields.endedAt) - Date.parse(fields.startedAt)) / 3600000,
      )
    : Number(record?.hours || 0);
  return (
    <Dialog
      title={record ? "Edit time sheet" : "New time sheet"}
      onClose={onClose}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          requestId.current ||= crypto.randomUUID();
          try {
            await api(`/records/timeEntries${record ? `/${record.id}` : ""}`, {
              method: record ? "PATCH" : "POST",
              body: JSON.stringify({
                ...fields,
                status: fields.endedAt
                  ? "Stopped"
                  : String(record?.status || "Stopped"),
                hours: duration,
                expectedVersion: Number(record?.version || 1),
                requestId: requestId.current,
              }),
            });
            await reload();
            onSaved();
          } catch (error) {
            setError(
              error instanceof Error
                ? error.message
                : "Could not save changes.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dialog-body form-stack">
          <Field label={t("Employee")}>
            <select
              required
              value={fields.employeeId}
              onChange={(event) =>
                setFields({ ...fields, employeeId: event.target.value })
              }
            >
              <option value="">{t("Select…")}</option>
              {employees.map((employee) => (
                <option value={employee.id} key={employee.id}>
                  {String(employee.name)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Current Service")}>
            <select
              value={activityId}
              onChange={(event) => {
                const activity = activities.find(
                  (activity) => activity.id === event.target.value,
                );
                setActivityId(event.target.value);
                setFields({
                  ...fields,
                  activity: activity?.name || fields.activity,
                  workOrderId: activity?.workOrderId || "",
                  invoiceId: activity?.invoiceId || "",
                  laborItemId: activity?.laborItemId || "",
                  customActivityId:
                    activity?.source === "Custom" ? activity.id : "",
                });
              }}
            >
              {record && !timeActivityForEntry(activities, record) && (
                <option value="historical">
                  {String(record.activity || t("Custom activity"))}
                </option>
              )}
              <option value="">{t("Custom activity")}</option>
              {activities.map((activity) => (
                <option key={activity.id} value={activity.id}>
                  {activity.number ? `${activity.number} · ` : ""}
                  {activity.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Activity")}>
            <input
              required
              value={fields.activity}
              onChange={(event) =>
                setFields({ ...fields, activity: event.target.value })
              }
            />
          </Field>
          <div className="form-grid">
            <Field label={t("Time In")}>
              <input
                type="datetime-local"
                step="any"
                required
                value={fields.startedAt}
                onChange={(event) =>
                  setFields({ ...fields, startedAt: event.target.value })
                }
              />
            </Field>
            <Field label={t("Time Out")}>
              <input
                type="datetime-local"
                step="any"
                required={record?.status !== "Running"}
                min={fields.startedAt}
                value={fields.endedAt}
                onChange={(event) =>
                  setFields({ ...fields, endedAt: event.target.value })
                }
              />
            </Field>
          </div>
          <p className="time-duration">
            {t("Duration")}{" "}
            <strong>
              {Number.isFinite(duration) ? duration.toFixed(2) : "0.00"}{" "}
              {t("hours")}
            </strong>
          </p>
          <Field label={t("Notes")}>
            <textarea
              rows={3}
              value={fields.notes}
              onChange={(event) =>
                setFields({ ...fields, notes: event.target.value })
              }
            />
          </Field>
          {error && (
            <p className="form-error" role="alert">
              {t(error)}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          <button className="button" type="button" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button className="button primary" disabled={busy}>
            {t(busy ? "Saving…" : "Save time sheet")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function TimeTrackingWorkspace() {
  const { db, reload, notify, inspect } = useWorkspace(),
    { session } = useSession(),
    { t, dateLabel } = useI18n();
  const {
    data,
    error: loadError,
    mutate,
  } = useSWR<TimeOverview>("/time-tracking/overview", (path: string) =>
    api<TimeOverview>(path),
  );
  const [tab, setTab] = useState("Time Clocks"),
    [activityTab, setActivityTab] = useState("All"),
    [query, setQuery] = useState("");
  const [clockEmployee, setClockEmployee] = useState<string | null>(null),
    [selectedActivity, setSelectedActivity] = useState(""),
    [activityName, setActivityName] = useState("");
  const [sheet, setSheet] = useState<DemoRecord | "new" | null>(null),
    [custom, setCustom] = useState(false),
    [detail, setDetail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [now, setNow] = useState(0);
  const requestId = useRef("");
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const ownOnly =
    !session?.fullAccess &&
    !session?.permissions.includes("Time Tracking.All") &&
    session?.permissions.includes("Time Tracking.Self");
  const canEdit =
    !ownOnly &&
    (hasAccess(session, "Time Tracking", "Edit") ||
      Boolean(session?.permissions.includes("Time Tracking.All")));
  const canCreate =
    !ownOnly &&
    (hasAccess(session, "Time Tracking", "Create") ||
      Boolean(session?.permissions.includes("Time Tracking.All")));
  const canClock = ownOnly || canEdit || canCreate;
  const employees = data?.employees || [],
    clocks = data?.clocks || [],
    activities = data?.activities || [];
  const running = clocks.filter(
    (clock) => clock.status === "Running" && !clock.archived,
  );
  const employeeName = (id: string) =>
    String(
      db.replica.records.employees.find((employee) => employee.id === id)
        ?.name || "",
    );
  const filteredActivities = activities.filter(
    (activity) =>
      (activityTab === "All" || activity.source === activityTab) &&
      `${activity.number} ${activity.name} ${activity.description} ${activity.employee}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const current = clocks.find((clock) => clock.id === detail);
  const columns: GridColumn<DemoRecord>[] = [
    {
      key: "employee",
      label: "Employee",
      value: (row) => employeeName(String(row.employeeId)),
    },
    {
      key: "activity",
      label: "Activity",
      value: (row) => String(row.activity),
    },
    {
      key: "workOrder",
      label: "Work order / invoice",
      value: (row) =>
        db.workOrders.find((order) => order.id === row.workOrderId)?.number ||
        db.invoices.find((invoice) => invoice.id === row.invoiceId)?.number ||
        "",
    },
    {
      key: "startedAt",
      label: "Time In",
      value: (row) => String(row.startedAt),
      kind: "date",
      render: (row) =>
        dateLabel(String(row.startedAt), {
          hour: "2-digit",
          minute: "2-digit",
        }),
    },
    {
      key: "endedAt",
      label: "Time Out",
      value: (row) => String(row.endedAt || ""),
      kind: "date",
      render: (row) =>
        row.endedAt
          ? dateLabel(String(row.endedAt), {
              hour: "2-digit",
              minute: "2-digit",
            })
          : "—",
    },
    {
      key: "hours",
      label: "Duration (hours)",
      value: (row) => Number(row.hours || 0),
    },
    {
      key: "status",
      label: "Status",
      value: (row) => String(row.status),
      kind: "status",
    },
    { key: "notes", label: "Notes", value: (row) => String(row.notes || "") },
  ];
  function openClock(employeeId: string, activity?: TimeActivity) {
    setError("");
    requestId.current = crypto.randomUUID();
    setClockEmployee(employeeId);
    setSelectedActivity(activity?.id || "");
    setActivityName(activity?.name || "");
  }
  async function stop(clock: DemoRecord) {
    setBusy(true);
    setError("");
    try {
      await api(`/time-tracking/${clock.id}/clock-out`, {
        method: "POST",
        body: JSON.stringify({ expectedVersion: Number(clock.version || 1) }),
      });
      await reload();
      await mutate();
      notify("Clock stopped.");
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page-enter">
      <PageHeading title="Time Tracking" description="">
        {hasAccess(session, "Reports", "View") && (
          <>
            <Link
              className="button"
              href="/reports/?report=employees&tab=Work%20assigned"
            >
              {t("Assigned work report")}
            </Link>
            <Link
              className="button"
              href="/reports/?report=employees&tab=Time%20Tracked"
            >
              {t("Tracked time report")}
            </Link>
          </>
        )}
        {canCreate && (
          <button className="button primary" onClick={() => setSheet("new")}>
            <Plus size={16} />
            {t("New time sheet")}
          </button>
        )}
        <Link className="button" href="/settings/?panel=employees">
          <Users size={16} />
          {t("Employees")}
        </Link>
      </PageHeading>
      <div className="metric-strip">
        <div>
          <small>{t("Running clocks")}</small>
          <strong>{running.length}</strong>
        </div>
        <div>
          <small>{t("Recorded hours")}</small>
          <strong>
            {clocks
              .filter((clock) => !clock.archived)
              .reduce((sum, clock) => sum + Number(clock.hours || 0), 0)
              .toFixed(2)}
          </strong>
        </div>
        <div>
          <small>{t("Employees")}</small>
          <strong>{employees.length}</strong>
        </div>
      </div>
      <div className="module-tabs">
        {["Time Clocks", "Time Logs", "Activities"].map((value) => (
          <button
            key={value}
            className={tab === value ? "active" : ""}
            onClick={() => {
              setTab(value);
              setQuery("");
            }}
          >
            {t(value)}
          </button>
        ))}
      </div>
      {(error || loadError) && !clockEmployee && (
        <p className="form-error" role="alert">
          {t(error || loadError.message)}
        </p>
      )}
      {!data && !loadError && (
        <p role="status">{t("Loading time tracking…")}</p>
      )}
      {tab === "Time Clocks" && (
        <>
          <div className="section-heading">
            <h2>{t("Running clocks")}</h2>
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search by name or activity"
            />
          </div>
          <div className="time-clock-grid">
            {running
              .filter((clock) =>
                `${employeeName(String(clock.employeeId))} ${clock.activity}`
                  .toLowerCase()
                  .includes(query.toLowerCase()),
              )
              .map((clock) => (
                <article className="panel time-clock-card" key={clock.id}>
                  <div className="time-clock-heading">
                    <Clock3 size={20} />
                    <Badge status="Running" />
                  </div>
                  <h3>{employeeName(String(clock.employeeId))}</h3>
                  <p>{String(clock.activity)}</p>
                  <strong className="time-clock-duration">
                    {(
                      Math.max(
                        0,
                        (now || Date.parse(String(clock.startedAt))) -
                          Date.parse(String(clock.startedAt)),
                      ) / 3600000
                    ).toFixed(2)}{" "}
                    {t("hours")}
                  </strong>
                  <small>
                    {dateLabel(String(clock.startedAt), {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </small>
                  {(ownOnly || canEdit) && (
                    <button
                      className="button"
                      disabled={busy}
                      onClick={() => void stop(clock)}
                    >
                      <Square size={14} />
                      {t("Clock out")}
                    </button>
                  )}
                </article>
              ))}
          </div>
          {!running.length && (
            <div className="panel empty-state">
              <Clock3 size={32} />
              <h3>{t("No running clocks")}</h3>
            </div>
          )}
          <h2 className="time-employees-heading">{t("Employees")}</h2>
          <div className="time-employee-grid">
            {employees.map((employee) => (
              <article className="panel time-employee-card" key={employee.id}>
                <div className="employee-initial">
                  {String(employee.name).slice(0, 1)}
                </div>
                <div>
                  <h3>{String(employee.name)}</h3>
                  <small>{t(String(employee.jobTitle || "Employee"))}</small>
                </div>
                {canClock && (
                  <button
                    className="button small"
                    disabled={running.some(
                      (clock) => clock.employeeId === employee.id,
                    )}
                    onClick={() => openClock(employee.id)}
                  >
                    <Play size={13} />
                    {t("Clock in")}
                  </button>
                )}
              </article>
            ))}
          </div>
        </>
      )}
      {tab === "Time Logs" && (
        <RecordGrid
          id="time-logs"
          title="Time Logs"
          rows={clocks}
          columns={columns}
          initialColumns={[
            "employee",
            "activity",
            "workOrder",
            "startedAt",
            "endedAt",
            "hours",
            "status",
          ]}
          dateValue={(row) => String(row.startedAt)}
          onOpen={(row) => setDetail(row.id)}
          onEdit={canEdit ? (row) => setSheet(row) : undefined}
          deleteResource={
            !ownOnly && hasAccess(session, "Time Tracking", "Delete")
              ? "timeEntries"
              : undefined
          }
        />
      )}
      {tab === "Activities" && (
        <>
          <div className="section-heading">
            <div className="module-tabs">
              {["All", "Unassigned", "Assigned", "Custom"].map((value) => (
                <button
                  key={value}
                  className={activityTab === value ? "active" : ""}
                  onClick={() => setActivityTab(value)}
                >
                  {t(value)}
                </button>
              ))}
            </div>
            {canCreate && (
              <button className="button" onClick={() => setCustom(true)}>
                <Plus size={14} />
                {t("New custom activity")}
              </button>
            )}
          </div>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search activities"
          />
          <TableRegion label="Activities">
            <table className="data-table time-activities">
              <thead>
                <tr>
                  {[
                    "Activity",
                    "Work order / invoice",
                    "Assigned employee",
                    "Budget hours",
                    "Actions",
                  ].map((label) => (
                    <th key={label} scope="col">
                      {t(label)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredActivities.map((activity) => (
                  <tr key={activity.id}>
                    <th scope="row">
                      {activity.name}
                      <small className="service-description">
                        {activity.description}
                      </small>
                    </th>
                    <td>{activity.number || t("Custom")}</td>
                    <td>
                      {canEdit &&
                      (!activity.invoiceId ||
                        hasAccess(
                          session,
                          db.invoices.find(
                            (invoice) => invoice.id === activity.invoiceId,
                          )?.kind === "Estimate"
                            ? "Estimates"
                            : "Invoices",
                          "Edit",
                        )) &&
                      (!activity.workOrderId ||
                        hasAccess(session, "Work orders", "Edit")) ? (
                        <select
                          aria-label={`${t("Assign employee")} · ${activity.name}`}
                          value={activity.employeeId}
                          disabled={busy}
                          onChange={async (event) => {
                            setBusy(true);
                            setError("");
                            try {
                              await api(
                                `/time-tracking/activities/${encodeURIComponent(activity.id)}`,
                                {
                                  method: "PATCH",
                                  body: JSON.stringify({
                                    employeeId: event.target.value,
                                    expectedVersion: activity.version,
                                  }),
                                },
                              );
                              await reload();
                              await mutate();
                            } catch (error) {
                              setError(
                                error instanceof Error
                                  ? error.message
                                  : "Could not save changes.",
                              );
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          <option value="">{t("Unassigned")}</option>
                          {employees.map((employee) => (
                            <option key={employee.id} value={employee.id}>
                              {String(employee.name)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        activity.employee || t("Unassigned")
                      )}
                    </td>
                    <td>{activity.budgetHours || "—"}</td>
                    <td>
                      {canClock && (
                        <button
                          className="button small"
                          disabled={busy || !employees.length}
                          onClick={() =>
                            openClock(
                              ownOnly
                                ? session?.employeeId || ""
                                : activity.employeeId || employees[0]?.id || "",
                              activity,
                            )
                          }
                        >
                          <Play size={13} />
                          {t("Start clock")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filteredActivities.length && (
              <p className="empty-hint">
                {t("No activities match this filter.")}
              </p>
            )}
          </TableRegion>
        </>
      )}
      {clockEmployee !== null && (
        <Dialog title="Clock in" onClose={() => setClockEmployee(null)}>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError("");
              try {
                await api("/time-tracking/clock-in", {
                  method: "POST",
                  body: JSON.stringify({
                    employeeId: clockEmployee,
                    activityId: selectedActivity,
                    activity: activityName,
                    requestId: requestId.current,
                  }),
                });
                await reload();
                await mutate();
                setClockEmployee(null);
                setTab("Time Clocks");
                notify("Clock started.");
              } catch (error) {
                setError(
                  error instanceof Error
                    ? error.message
                    : "Could not save changes.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="dialog-body form-stack">
              <Field label={t("Employee")}>
                <select
                  required
                  disabled={Boolean(ownOnly)}
                  value={clockEmployee}
                  onChange={(event) => setClockEmployee(event.target.value)}
                >
                  {employees.map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {String(employee.name)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("Current Service")}>
                <select
                  value={selectedActivity}
                  onChange={(event) => {
                    setSelectedActivity(event.target.value);
                    setActivityName(
                      activities.find(
                        (activity) => activity.id === event.target.value,
                      )?.name || "",
                    );
                  }}
                >
                  <option value="">{t("Custom activity")}</option>
                  {activities.map((activity) => (
                    <option key={activity.id} value={activity.id}>
                      {activity.number ? `${activity.number} · ` : ""}
                      {activity.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("Activity")}>
                <input
                  required
                  disabled={Boolean(selectedActivity)}
                  value={activityName}
                  onChange={(event) => setActivityName(event.target.value)}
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
                onClick={() => setClockEmployee(null)}
              >
                {t("Cancel")}
              </button>
              <button className="button primary" disabled={busy}>
                {t("Start clock")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {sheet && (
        <TimeSheet
          record={sheet === "new" ? undefined : sheet}
          activities={activities}
          employees={
            sheet !== "new" &&
            !employees.some((employee) => employee.id === sheet.employeeId)
              ? [
                  ...employees,
                  ...db.replica.records.employees.filter(
                    (employee) => employee.id === sheet.employeeId,
                  ),
                ]
              : employees
          }
          onClose={() => setSheet(null)}
          onSaved={() => {
            setSheet(null);
            void mutate();
            notify("Changes saved.");
          }}
        />
      )}
      {custom && (
        <RecordForm
          title="New custom activity"
          fields={[
            { key: "name", label: "Activity name", required: true },
            {
              key: "employeeId",
              label: "Employee",
              type: "reference",
              reference: "employee",
            },
            { key: "description", label: "Description", type: "textarea" },
          ]}
          onClose={() => setCustom(false)}
          onSave={async (values) => {
            await api("/time-tracking/activities", {
              method: "POST",
              body: JSON.stringify({
                ...values,
                requestId: crypto.randomUUID(),
              }),
            });
            await reload();
            await mutate();
            setCustom(false);
          }}
        />
      )}
      {current && (
        <Dialog
          title={String(current.activity)}
          onClose={() => setDetail(null)}
        >
          <div className="dialog-body">
            <dl className="record-detail-grid">
              {columns.map((column) => (
                <div key={column.key}>
                  <dt>{t(column.label)}</dt>
                  <dd>
                    {column.render
                      ? column.render(current)
                      : t(String(column.value(current)))}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="record-actions">
              {current.workOrderId && (
                <button
                  className="button"
                  onClick={() => {
                    setDetail(null);
                    inspect("work-order", String(current.workOrderId));
                  }}
                >
                  {t("Open work order")}
                </button>
              )}
              {current.invoiceId && (
                <button
                  className="button"
                  onClick={() => {
                    setDetail(null);
                    inspect("invoice", String(current.invoiceId));
                  }}
                >
                  {t("Open invoice")}
                </button>
              )}
              {(ownOnly || canEdit) && current.status === "Running" && (
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => void stop(current)}
                >
                  {t("Clock out")}
                </button>
              )}
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
