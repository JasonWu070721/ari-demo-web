"use client";
import { NotificationCenter } from "./notification-center";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { useI18n } from "./i18n-provider";

import { Suspense, useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  CarFront,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Plus,
  List,
  QrCode,
  RefreshCw,
} from "lucide-react";
import { localDate, shiftDate } from "@/lib/format";
import { bookingConfiguration, timeMinutes } from "@/lib/booking";
import type { Appointment } from "@/lib/types";
import {
  appointmentCalendarState,
  appointmentCalendarStates,
  appointmentFromQr,
  appointmentListPeriods,
} from "@/lib/appointment-list";
import { matchesDateFilter, readDateFilter } from "@/lib/workspace-navigation";
import { Avatar, Badge, Dialog, EmptyState, Field, PageHeading } from "./ui";
import { useWorkspace } from "./workspace-provider";
import { RecordGrid, type GridColumn } from "./record-grid";
import styles from "./operations.module.css";

function layoutDay(appointments: Appointment[]) {
  const minutes = (a: Appointment) =>
    Number(a.time.slice(0, 2)) * 60 + Number(a.time.slice(3));
  const sorted = [...appointments].sort(
    (a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id),
  );
  const groups: Appointment[][] = [];
  let groupEnd = -1;
  for (const appointment of sorted) {
    if (minutes(appointment) >= groupEnd) groups.push([]);
    groups.at(-1)!.push(appointment);
    groupEnd = Math.max(
      minutes(appointment) >= groupEnd ? -1 : groupEnd,
      minutes(appointment) + appointment.duration,
    );
  }
  return groups.flatMap((group) => {
    const ends: number[] = [];
    const positioned = group.map((appointment) => {
      let lane = ends.findIndex((end) => end <= minutes(appointment));
      if (lane === -1) lane = ends.length;
      ends[lane] = minutes(appointment) + appointment.duration;
      return { appointment, lane };
    });
    return positioned.map((item) => ({ ...item, lanes: ends.length }));
  });
}

export function Appointments() {
  return (
    <Suspense>
      <AppointmentsQuery />
    </Suspense>
  );
}

function AppointmentsQuery() {
  const query = useSearchParams();
  const filter = readDateFilter(query, "Today");
  return (
    <AppointmentsContent
      key={query.toString()}
      initialMode={query.get("mode") === "list" ? "list" : "calendar"}
      initialPeriod={filter.interval}
    />
  );
}

function AppointmentsContent({
  initialMode,
  initialPeriod,
}: {
  initialMode: "list" | "calendar";
  initialPeriod: string;
}) {
  const { dateLabel, t } = useI18n();
  const { db, create, inspect, reload } = useWorkspace();
  const [mode, setMode] = useState(initialMode);
  const [listPeriod, setListPeriod] = useState(
    appointmentListPeriods.includes(initialPeriod) ? initialPeriod : "Today",
  );
  const [utility, setUtility] = useState<"about" | "scan">();
  const [qrInput, setQrInput] = useState("");
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState(localDate());
  const [view, setView] = useState("Week");
  const [technician, setTechnician] = useState("All technicians");
  const weekScroll = useRef<HTMLDivElement>(null);
  const weekday = new Date(`${selected}T12:00:00`).getDay();
  const start = shiftDate(selected, -(weekday === 0 ? 6 : weekday - 1));
  const days = Array.from({ length: 7 }, (_, i) => shiftDate(start, i));
  const monthFirst = selected.slice(0, 7) + "-01";
  const monthStart = shiftDate(
    monthFirst,
    -((new Date(`${monthFirst}T12:00:00`).getDay() + 6) % 7),
  );
  const visibleStart =
    view === "Month" ? monthStart : view === "Week" ? start : selected;
  const visibleEnd =
    view === "Month"
      ? shiftDate(monthStart, 41)
      : view === "Week"
        ? days[6]
        : selected;
  const booking = bookingConfiguration(db);
  const appointments = db.appointments
    .flatMap((appointment) => {
      if (
        !booking.multiDayDisplay ||
        !appointment.endDate ||
        appointment.endDate <= appointment.date
      )
        return [appointment];
      const first =
        appointment.date > visibleStart ? appointment.date : visibleStart;
      const last =
        appointment.endDate < visibleEnd ? appointment.endDate : visibleEnd;
      if (last < first) return [];
      const span = Math.floor(
        (Date.parse(last) - Date.parse(first)) / 86400000,
      );
      return Array.from({ length: span + 1 }, (_, index) => {
        const date = shiftDate(first, index);
        const day = booking.calendar.find(
          (day) => day.day === new Date(`${date}T12:00:00`).getDay(),
        );
        return {
          ...appointment,
          date,
          time:
            date === appointment.date ? appointment.time : day?.from || "08:00",
          duration:
            date === appointment.date
              ? appointment.duration
              : Math.max(
                  15,
                  timeMinutes(day?.to || "18:00") -
                    timeMinutes(day?.from || "08:00"),
                ),
        };
      });
    })
    .filter(
      (a) =>
        a.date >= visibleStart &&
        a.date <= visibleEnd &&
        (technician === "All technicians" || a.technician === technician),
    );
  const agenda = appointments
    .filter((a) => a.date === selected)
    .sort((a, b) => a.time.localeCompare(b.time));
  const openDays = booking.calendar.filter((day) => day.open);
  const startHour = Math.min(
    ...(openDays.length ? [] : [8]),
    ...openDays.map((day) => Math.floor(timeMinutes(day.from) / 60)),
    ...appointments.map((appointment) => Number(appointment.time.slice(0, 2))),
  );
  const endHour = Math.max(
    ...(openDays.length ? [] : [18]),
    ...openDays.map((day) => Math.ceil(timeMinutes(day.to) / 60)),
    ...appointments.map((appointment) =>
      Math.min(
        24,
        Math.ceil((timeMinutes(appointment.time) + appointment.duration) / 60),
      ),
    ),
  );
  const hours = Array.from(
    { length: endHour - startHour },
    (_, i) => i + startHour,
  );
  const calendarHeight = hours.length * 70;
  const listAppointments = db.appointments
    .filter((appointment) =>
      matchesDateFilter(appointment.date, {
        interval: listPeriod,
        from: "",
        to: "",
      }),
    )
    .toSorted((left, right) =>
      `${left.date} ${left.time}`.localeCompare(`${right.date} ${right.time}`),
    );
  const listColumns: GridColumn<Appointment>[] = [
    { key: "date", label: "Date", value: (row) => row.date, kind: "date" },
    { key: "time", label: "Time", value: (row) => row.time },
    {
      key: "customer",
      label: "Customer",
      value: (row) =>
        db.customers.find((customer) => customer.id === row.customerId)?.name ||
        "",
    },
    {
      key: "vehicle",
      label: "Vehicle",
      value: (row) =>
        db.vehicles.find((vehicle) => vehicle.id === row.vehicleId)?.plate ||
        "",
    },
    { key: "service", label: "Service", value: (row) => row.service },
    { key: "technician", label: "Technician", value: (row) => row.technician },
    {
      key: "status",
      label: "Status",
      value: (row) => row.status,
      kind: "status",
    },
    {
      key: "source",
      label: "Source",
      value: (row) => t(row.source || "Offline"),
    },
  ];
  function movePeriod(direction: number) {
    if (view === "Month") {
      const date = new Date(`${selected}T12:00:00`);
      setSelected(
        localDate(new Date(date.getFullYear(), date.getMonth() + direction, 1)),
      );
    } else
      setSelected(shiftDate(selected, direction * (view === "Week" ? 7 : 1)));
  }
  useEffect(() => {
    if (view !== "Week") return;
    const scroller = weekScroll.current;
    const day = scroller?.querySelector<HTMLElement>(
      `[data-day="${selected}"]`,
    );
    if (scroller && day)
      scroller.scrollLeft +=
        day.getBoundingClientRect().left -
        scroller.getBoundingClientRect().left -
        65;
  }, [selected, view, start]);
  return (
    <div className="page-enter">
      <NotificationCenter />
      <PageHeading
        title={t("Appointments")}
        description={t(
          "A well-planned day leaves more room for great service.",
        )}
      >
        <button
          className="button"
          type="button"
          onClick={() => setMode(mode === "list" ? "calendar" : "list")}
        >
          <List size={16} />
          {t(mode === "list" ? "Calendar" : "Appointment list")}
        </button>
        <button
          className="button"
          type="button"
          onClick={() => setUtility("about")}
        >
          {t("About booking")}
        </button>
        <Link className="button" href="/settings/?panel=booking">
          {t("Booking settings")}
        </Link>
        <button
          className="button"
          type="button"
          disabled={refreshing}
          onClick={async () => {
            setRefreshing(true);
            setError("");
            try {
              await reload();
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "Could not load appointments.",
              );
            } finally {
              setRefreshing(false);
            }
          }}
        >
          <RefreshCw size={16} />
          {t("Refresh")}
        </button>
        <button
          className="button primary"
          onClick={() => create("appointment")}
        >
          <Plus size={17} />
          {t("New appointment")}
        </button>
      </PageHeading>
      {error && utility !== "scan" && (
        <p role="alert" className="form-error">
          {t(error)}
        </p>
      )}
      {mode === "list" ? (
        <section className="panel">
          <search
            className={styles.appointmentFilters}
            aria-label={t("Appointment list filters")}
          >
            <Field label={t("Period")}>
              <select
                name="interval"
                value={listPeriod}
                onChange={(event) => setListPeriod(event.target.value)}
              >
                {appointmentListPeriods.map((period) => (
                  <option key={period} value={period}>
                    {t(period)}
                  </option>
                ))}
              </select>
            </Field>
            <button
              className="button"
              type="button"
              onClick={() => {
                setQrInput("");
                setError("");
                setUtility("scan");
              }}
            >
              <QrCode size={16} />
              {t("Scan QR code")}
            </button>
            <p className="muted">
              {t("Search by name, license plate or technician.")}
            </p>
          </search>
          <RecordGrid
            id="appointment-list"
            title="Appointment list"
            rows={listAppointments}
            columns={listColumns}
            initialColumns={listColumns.map((column) => column.key)}
            onOpen={(appointment) => inspect("appointment", appointment.id)}
          />
        </section>
      ) : (
        <section className="panel calendar-panel">
          <div className="calendar-toolbar">
            <div className="calendar-navigation">
              <button
                className="button small"
                onClick={() => setSelected(localDate())}
              >
                {t("Today")}
              </button>
              <button
                className="icon-button"
                aria-label={t("Previous period")}
                onClick={() => movePeriod(-1)}
              >
                <ChevronLeft size={19} />
              </button>
              <button
                className="icon-button"
                aria-label={t("Next period")}
                onClick={() => movePeriod(1)}
              >
                <ChevronRight size={19} />
              </button>
              <h2>
                {view === "Month"
                  ? dateLabel(selected, { month: "long", year: "numeric" })
                  : view === "Week"
                    ? `${dateLabel(start, { month: "long", day: "numeric" })} – ${dateLabel(days[6], { month: "short", day: "numeric", year: "numeric" })}`
                    : dateLabel(selected, {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                      })}
              </h2>
            </div>
            <div className="toolbar-actions">
              <label>
                <span className="sr-only">{t("Appointment technician")}</span>
                <select
                  value={technician}
                  onChange={(e) => setTechnician(e.target.value)}
                  aria-label={t("Appointment technician")}
                >
                  <option value="All technicians">
                    {t("All technicians")}
                  </option>
                  {Array.from(
                    new Set(db.appointments.map((a) => a.technician)),
                  ).map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="segmented">
                {["Day", "Week", "Month"].map((value) => (
                  <button
                    className={view === value ? "active" : ""}
                    key={value}
                    onClick={() => setView(value)}
                    aria-pressed={view === value}
                  >
                    {t(value)}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="calendar-legend">
            {appointmentCalendarStates.map((state) => (
              <span key={state.key}>
                <i className={`legend-dot ${styles[state.key]}`} />
                {t(state.label)}
              </span>
            ))}
            <span>
              <i className="legend-dot checked-in" />
              {t("Checked in")}
            </span>
            <span>
              <i className="legend-dot completed" />
              {t("Completed")}
            </span>
            <span className="calendar-timezone">
              {t("Taipei time · GMT+8")}
            </span>
          </div>
          {view === "Month" ? (
            <MonthCalendar
              selected={selected}
              appointments={appointments}
              onSelect={(day) => {
                setSelected(day);
                setView("Day");
              }}
              onOpen={(id) => inspect("appointment", id)}
            />
          ) : view === "Week" ? (
            <div
              ref={weekScroll}
              className="week-scroll"
              role="region"
              aria-label={t("Weekly appointment calendar")}
              tabIndex={0}
            >
              <div className="week-calendar">
                <div className="calendar-hour-heading">
                  <Clock3 size={16} />
                </div>
                {days.map((day) => (
                  <button
                    data-day={day}
                    className={`calendar-day-heading ${day === localDate() ? "today" : ""}`}
                    key={day}
                    onClick={() => {
                      setSelected(day);
                      setView("Day");
                    }}
                  >
                    <small>{dateLabel(day, { weekday: "short" })}</small>
                    <strong>{Number(day.slice(-2))}</strong>
                    <span>
                      {t("{count} appointments", {
                        count: appointments.filter((a) => a.date === day)
                          .length,
                      })}
                    </span>
                  </button>
                ))}
                <div
                  className="calendar-hours"
                  style={{ height: calendarHeight }}
                >
                  {hours.map((hour) => (
                    <span style={{ top: (hour - startHour) * 70 }} key={hour}>
                      {String(hour).padStart(2, "0")}:00
                    </span>
                  ))}
                </div>
                {days.map((day) => (
                  <div
                    className={`calendar-day-column ${day === localDate() ? "is-today" : ""}`}
                    key={day}
                    style={{ height: calendarHeight }}
                  >
                    {hours.map((hour) => (
                      <div
                        key={hour}
                        className="calendar-grid-line"
                        style={{ top: (hour - startHour) * 70 }}
                      />
                    ))}
                    {layoutDay(appointments.filter((a) => a.date === day)).map(
                      ({ appointment: a, lane, lanes }) => {
                        const [hour, minute] = a.time.split(":").map(Number);
                        return (
                          <button
                            className={`calendar-event ${styles[appointmentCalendarState(a)]} ${a.status === "Checked in" ? "checked-in" : a.status === "Completed" ? "completed" : ""}`}
                            title={`${t(a.source || "Offline")} · ${t(a.status)} · ${a.service}`}
                            key={a.id}
                            style={{
                              top: Math.max(
                                0,
                                (hour - startHour + minute / 60) * 70 + 2,
                              ),
                              minHeight: Math.max(
                                62,
                                (a.duration / 60) * 70 - 5,
                              ),
                              left: `calc(${(lane / lanes) * 100}% + 5px)`,
                              right: "auto",
                              width: `calc(${100 / lanes}% - 10px)`,
                            }}
                            onClick={() => inspect("appointment", a.id)}
                          >
                            <small>
                              {a.time} ·{" "}
                              {t("{count} min", { count: a.duration })}
                            </small>
                            <strong lang="zh-Hant">
                              {
                                db.customers.find((c) => c.id === a.customerId)
                                  ?.name
                              }
                            </strong>
                            <span lang="zh-Hant">{a.service}</span>
                          </button>
                        );
                      },
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="day-agenda">
              {agenda.length ? (
                agenda.map((a, i) => (
                  <button
                    className="agenda-row"
                    key={a.id}
                    onClick={() => inspect("appointment", a.id)}
                  >
                    <span className="agenda-time">
                      {a.time}
                      <small>{t("{count} min", { count: a.duration })}</small>
                    </span>
                    <Avatar
                      name={
                        db.customers.find((c) => c.id === a.customerId)?.name ??
                        "?"
                      }
                      tone={i}
                    />
                    <span className="agenda-details">
                      <strong lang="zh-Hant">{a.service}</strong>
                      <small lang="zh-Hant">
                        {db.customers.find((c) => c.id === a.customerId)?.name}
                        <span>·</span>
                        <CarFront size={14} />
                        {db.vehicles.find((v) => v.id === a.vehicleId)?.plate}
                      </small>
                    </span>
                    <span className="agenda-technician" lang="zh-Hant">
                      {a.technician}
                    </span>
                    <Badge status={a.status} />
                    <ChevronRight size={17} />
                  </button>
                ))
              ) : (
                <EmptyState
                  title={t("Your day is wide open")}
                  description={t(
                    "Schedule your next appointment and we’ll save a spot here.",
                  )}
                  action={
                    <button
                      className="button primary"
                      onClick={() => create("appointment")}
                    >
                      <CalendarDays size={16} />
                      {t("Schedule appointment")}
                    </button>
                  }
                />
              )}
            </div>
          )}
        </section>
      )}
      {utility === "about" && (
        <Dialog title="About booking" onClose={() => setUtility(undefined)}>
          <div className="dialog-body">
            <p>
              {t(
                "Online requests and shop appointments share the same calendar. Open an appointment to confirm it, update its status or create a job card, estimate or invoice.",
              )}
            </p>
            <div className="record-actions">
              <Link href="/booking/" className="button">
                {t("Preview booking page")}
              </Link>
              <Link href="/settings/?panel=booking" className="button">
                {t("Booking settings")}
              </Link>
            </div>
          </div>
        </Dialog>
      )}
      {utility === "scan" && (
        <Dialog
          title="Scan QR code"
          onClose={() => {
            setUtility(undefined);
            setError("");
          }}
        >
          <form
            method="get"
            action="/appointments/"
            onSubmit={(event) => {
              event.preventDefault();
              const appointment = appointmentFromQr(db.appointments, qrInput);
              if (!appointment) {
                setError("No appointment matches this QR code.");
                return;
              }
              setUtility(undefined);
              setError("");
              inspect("appointment", appointment.id);
            }}
          >
            <div className="dialog-body">
              <p>
                {t(
                  "Paste a demo appointment QR value or choose a sample scan.",
                )}
              </p>
              <Field label={t("QR code value")}>
                <input
                  name="appointmentId"
                  value={qrInput}
                  required
                  autoComplete="off"
                  onChange={(event) => setQrInput(event.target.value)}
                />
              </Field>
              <Field label={t("Sample scan")}>
                <select
                  name="sample"
                  value=""
                  onChange={(event) => {
                    setQrInput(`ari:appointment:${event.target.value}`);
                    setError("");
                  }}
                >
                  <option value="">{t("Select…")}</option>
                  {db.appointments.map((appointment) => (
                    <option key={appointment.id} value={appointment.id}>
                      {appointment.date} {appointment.time} ·{" "}
                      {appointment.service}
                    </option>
                  ))}
                </select>
              </Field>
              {error && (
                <p role="alert" className="form-error">
                  {t(error)}
                </p>
              )}
            </div>
            <div className="dialog-footer">
              <button
                className="button"
                type="button"
                onClick={() => {
                  setUtility(undefined);
                  setError("");
                }}
              >
                {t("Cancel")}
              </button>
              <button className="button primary" type="submit">
                {t("Open appointment")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}

function MonthCalendar({
  selected,
  appointments,
  onSelect,
  onOpen,
}: {
  selected: string;
  appointments: Appointment[];
  onSelect: (day: string) => void;
  onOpen: (id: string) => void;
}) {
  const { dateLabel, t } = useI18n();
  const first = selected.slice(0, 7) + "-01";
  const weekday = new Date(`${first}T12:00:00`).getDay();
  const start = shiftDate(first, -((weekday + 6) % 7));
  const dates = Array.from({ length: 42 }, (_, index) =>
    shiftDate(start, index),
  );
  return (
    <div
      className="month-calendar-scroll"
      role="region"
      aria-label={t("Monthly appointment calendar")}
      tabIndex={0}
    >
      <div className="month-calendar">
        {dates.slice(0, 7).map((date) => (
          <div className="month-weekday" key={date}>
            {dateLabel(date, { weekday: "short" })}
          </div>
        ))}
        {dates.map((date) => (
          <section
            key={date}
            className={`${date === localDate() ? "today" : ""} ${date.slice(0, 7) !== selected.slice(0, 7) ? "other-month" : ""}`}
          >
            <button className="month-day-number" onClick={() => onSelect(date)}>
              {Number(date.slice(-2))}
            </button>
            {appointments
              .filter((a) => a.date === date)
              .sort((a, b) => a.time.localeCompare(b.time))
              .map((appointment) => (
                <button
                  key={appointment.id}
                  className={`month-event ${styles[appointmentCalendarState(appointment)]}`}
                  title={`${t(appointment.source || "Offline")} · ${t(appointment.status)} · ${appointment.service}`}
                  onClick={() => onOpen(appointment.id)}
                >
                  <span>{appointment.time}</span>
                  <strong>{appointment.service}</strong>
                </button>
              ))}
          </section>
        ))}
      </div>
    </div>
  );
}
