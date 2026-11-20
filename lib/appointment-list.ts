import type { Appointment } from "./types";
import { isAppointmentConfirmed } from "./appointment-options";
import type { BookingConfiguration } from "./booking";
import {
  appointmentDayInterval,
  appointmentEnd,
  clockTime,
  timeMinutes,
} from "./appointment-time";
import { shiftDate } from "./format";

export function calendarAppointments(
  appointments: Appointment[],
  first: string,
  last: string,
  booking: BookingConfiguration,
) {
  return appointments.flatMap((appointment) => {
    const end = appointmentEnd(appointment);
    const endDate = end.slice(0, 10);
    const lastVisible = booking.multiDayDisplay ? endDate : appointment.date;
    const days: Appointment[] = [];
    for (
      let date = first > appointment.date ? first : appointment.date;
      date <= last && date <= lastVisible;
      date = shiftDate(date, 1)
    ) {
      const interval = appointmentDayInterval(appointment, date, end);
      if (!interval) continue;
      const day = booking.calendar.find(
        (row) => row.day === new Date(`${date}T12:00:00`).getDay(),
      );
      const opening = timeMinutes(day?.from || "08:00");
      const closing = timeMinutes(day?.to || "17:00");
      // Clip continuations to shop hours while keeping explicit off-hours endpoints visible.
      const start =
        date !== appointment.date && interval.end > opening
          ? opening
          : interval.start;
      const finish =
        date !== endDate && interval.start < closing ? closing : interval.end;
      days.push({
        ...appointment,
        date,
        time: clockTime(start),
        duration: finish - start,
      });
    }
    return days;
  });
}

export const appointmentListPeriods = [
  "Today",
  "Tomorrow",
  "Next 7 Days",
  "Next 30 Days",
  "All upcoming",
  "ALL",
];

export const appointmentCalendarStates = [
  { key: "offlineUnconfirmed", label: "Offline Unconfirmed" },
  { key: "offlineConfirmed", label: "Offline Confirmed" },
  { key: "offlineCancelled", label: "Offline Canceled" },
  { key: "onlineUnconfirmed", label: "Online Unconfirmed" },
  { key: "onlineConfirmed", label: "Online Confirmed" },
  { key: "onlineCancelled", label: "Online Canceled" },
] as const;

export function appointmentCalendarState(appointment: Appointment) {
  if (appointment.status === "Cancelled")
    return appointment.source === "Online"
      ? "onlineCancelled"
      : "offlineCancelled";
  const confirmed = isAppointmentConfirmed(appointment.status);
  if (appointment.source === "Online")
    return confirmed ? "onlineConfirmed" : "onlineUnconfirmed";
  return confirmed ? "offlineConfirmed" : "offlineUnconfirmed";
}

export function appointmentFromQr(appointments: Appointment[], input: string) {
  const value = input.trim();
  if (!value) return undefined;
  let id = value.replace(/^ari:appointment:/i, "");
  try {
    const url = new URL(value);
    id = url.searchParams.get("appointmentId") || id;
  } catch {
    /* Demo scans also accept a plain appointment identifier. */
  }
  return appointments.find((appointment) => appointment.id === id);
}
