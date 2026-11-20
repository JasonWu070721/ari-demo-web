import type { Appointment } from "./types";
import type { Preferences } from "./replica";

export const appointmentStatuses = [
  "Unconfirmed",
  "Confirmed",
  "Checked in",
  "Completed",
  "Cancelled",
] as const satisfies readonly Appointment["status"][];

export function isAppointmentConfirmed(status: Appointment["status"]) {
  return (
    status === "Confirmed" || status === "Checked in" || status === "Completed"
  );
}

export function shopAppointmentReminders(preferences: Preferences) {
  return {
    emailReminder: preferences.emailReminders === true,
    smsReminder: preferences.smsReminders === true,
  };
}

export function appointmentReminderChoices(appointment: Partial<Appointment>) {
  // Older appointments used one opt-out for both shop-enabled channels.
  return {
    emailReminder: appointment.emailReminder ?? appointment.reminder !== false,
    smsReminder: appointment.smsReminder ?? appointment.reminder !== false,
  };
}

function optionalFlag(body: Record<string, unknown>, key: string) {
  const value = body[key];
  if (value !== undefined && typeof value !== "boolean")
    throw new Error("Choose valid options.");
  return value;
}

export function readAppointmentOptions(
  body: Record<string, unknown>,
  preferences: Preferences,
  current?: Appointment,
  defaultStatus: Appointment["status"] = "Unconfirmed",
) {
  const confirmed = optionalFlag(body, "confirmed");
  let status = current?.status ?? defaultStatus;
  if (body.status !== undefined) {
    const selected = appointmentStatuses.find((value) => value === body.status);
    if (!selected) throw new Error("Choose a valid appointment status.");
    status = selected;
  } else if (
    confirmed !== undefined &&
    (status === "Unconfirmed" || status === "Confirmed")
  ) {
    status = confirmed ? "Confirmed" : "Unconfirmed";
  }
  const previous = current
    ? appointmentReminderChoices(current)
    : shopAppointmentReminders(preferences);
  const reminder = optionalFlag(body, "reminder");
  const emailReminder =
    optionalFlag(body, "emailReminder") ?? reminder ?? previous.emailReminder;
  const smsReminder =
    optionalFlag(body, "smsReminder") ?? reminder ?? previous.smsReminder;
  return {
    status,
    confirmed: isAppointmentConfirmed(status),
    emailReminder,
    smsReminder,
    reminder: emailReminder || smsReminder,
  };
}
