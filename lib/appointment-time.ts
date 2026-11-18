import type { Appointment } from "./types";

type Schedule = Pick<
  Appointment,
  "date" | "time" | "duration" | "endDate" | "endTime"
>;

// Shop appointments use wall-clock minutes. The browser's timezone must not
// change a stored Taipei date or add a DST hour when calculating a duration.
function timestamp(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return NaN;
  const ms = Date.parse(value + "Z");
  return Number.isFinite(ms) &&
    new Date(ms).toISOString().slice(0, 16) === value
    ? ms
    : NaN;
}

export function appointmentMinutes(start: string, end: string) {
  return (timestamp(end) - timestamp(start)) / 60000;
}

export function addAppointmentMinutes(start: string, minutes: number) {
  const date = new Date(timestamp(start) + minutes * 60000);
  if (!Number.isInteger(minutes) || !Number.isFinite(date.getTime())) return "";
  const iso = date.toISOString();
  return iso.length === 24 ? iso.slice(0, 16) : "";
}

export function appointmentEnd(appointment: Schedule) {
  const date = appointment.endDate || appointment.date;
  if (appointment.endTime) return `${date}T${appointment.endTime}`;
  // Older records used the start clock plus duration on the last booked date.
  return addAppointmentMinutes(
    `${date}T${appointment.time}`,
    appointment.duration,
  );
}

export function readAppointmentSchedule(
  body: Record<string, unknown>,
  current?: Schedule,
) {
  const date = String(body.date ?? current?.date ?? "");
  const time = String(body.time ?? current?.time ?? "09:00");
  const start = `${date}T${time}`;
  const lastDate = String(body.endDate ?? current?.endDate ?? date) || date;
  let end: string;
  if (body.endTime !== undefined) {
    end = `${lastDate}T${String(body.endTime)}`;
  } else if (body.duration !== undefined || !current) {
    const duration = Number(body.duration ?? 60);
    if (!Number.isInteger(duration) || duration <= 0)
      throw new Error("Enter a positive appointment duration in minutes.");
    const durationDate =
      body.endDate ?? (current?.endTime ? date : current?.endDate) ?? date;
    end = addAppointmentMinutes(
      `${String(durationDate || date)}T${time}`,
      duration,
    );
    if (body.endDate && String(body.endDate) < date)
      throw new Error("End date must be on or after the start date.");
  } else if (body.endDate !== undefined) {
    end = `${lastDate}T${appointmentEnd(current).slice(11)}`;
  } else {
    const previousStart = `${current.date}T${current.time}`;
    end = addAppointmentMinutes(
      start,
      appointmentMinutes(previousStart, appointmentEnd(current)),
    );
  }
  const duration = appointmentMinutes(start, end);
  if (!Number.isFinite(duration) || duration <= 0)
    throw new Error("Choose an end date and time after the start.");
  return {
    date,
    time,
    endDate: end.slice(0, 10),
    endTime: end.slice(11),
    duration,
  };
}

export function timeMinutes(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export function clockTime(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function appointmentDayInterval(
  appointment: Schedule,
  date: string,
  end = appointmentEnd(appointment),
) {
  const lastDate = end.slice(0, 10);
  if (date < appointment.date || date > lastDate) return undefined;
  const from = date === appointment.date ? timeMinutes(appointment.time) : 0;
  const to = date === lastDate ? timeMinutes(end.slice(11)) : 1440;
  return from < to ? { start: from, end: to } : undefined;
}

export function occupiedIntervals(appointments: Appointment[], date: string) {
  return appointments
    .filter((appointment) => appointment.status !== "Cancelled")
    .map((appointment) => appointmentDayInterval(appointment, date))
    .filter((interval) => interval !== undefined);
}

export function peakOccupancy(
  occupied: { start: number; end: number }[],
  start: number,
  end: number,
) {
  const overlaps = occupied.filter(
    (interval) => interval.start < end && interval.end > start,
  );
  // Occupancy can only increase at the start of the slot or of another appointment.
  const boundaries = [
    start,
    ...overlaps.map((interval) => Math.max(start, interval.start)),
  ];
  return Math.max(
    ...boundaries.map(
      (point) =>
        overlaps.filter(
          (interval) => interval.start <= point && interval.end > point,
        ).length,
    ),
  );
}
