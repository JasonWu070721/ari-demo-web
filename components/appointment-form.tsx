"use client";

import { useId, useState } from "react";
import {
  addAppointmentMinutes,
  appointmentEnd,
  appointmentMinutes,
} from "@/lib/appointment-time";
import { localDate } from "@/lib/format";
import { appointmentFields, type RecordValue } from "@/lib/replica";
import type { Appointment } from "@/lib/types";
import {
  appointmentReminderChoices,
  shopAppointmentReminders,
} from "@/lib/appointment-options";
import { useI18n } from "./i18n-provider";
import { RecordForm } from "./record-form";
import { Field } from "./ui";
import { useWorkspace } from "./workspace-provider";

export function AppointmentForm({
  title,
  initial,
  onSave,
  onClose,
}: {
  title: string;
  initial?: Partial<Appointment>;
  onSave: (values: Record<string, RecordValue>) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { db } = useWorkspace();
  const shop = shopAppointmentReminders(db.replica.preferences);
  const rangeId = useId();
  const [original] = useState(() => {
    const schedule = {
      ...initial,
      date: initial?.date || localDate(),
      time: initial?.time || "09:00",
      duration: initial?.duration ?? 60,
    };
    return {
      start: `${schedule.date}T${schedule.time}`,
      end: appointmentEnd(schedule),
      status: initial?.status,
      reminders: initial?.id ? appointmentReminderChoices(initial) : shop,
    };
  });
  const [start, setStart] = useState(original.start);
  const [end, setEnd] = useState(original.end);
  const duration = appointmentMinutes(start, end);
  const valid = duration > 0;
  return (
    <RecordForm
      title={title}
      fields={appointmentFields}
      initial={{ ...initial, ...original.reminders }}
      onClose={onClose}
      onSave={async (values) => {
        if (!valid)
          throw new Error("Choose an end date and time after the start.");
        await onSave({
          ...values,
          date: start.slice(0, 10),
          time: start.slice(11),
          endDate: end.slice(0, 10),
          endTime: end.slice(11),
          ...(initial?.id
            ? {
                expectedStart: original.start,
                expectedEnd: original.end,
                ...(original.status && { expectedStatus: original.status }),
                expectedEmailReminder: original.reminders.emailReminder,
                expectedSmsReminder: original.reminders.smsReminder,
              }
            : {}),
        });
      }}
    >
      <div className="form-grid">
        <Field label={t("Appointment starts")}>
          <input
            id={rangeId + "-start"}
            type="datetime-local"
            name="startsAt"
            value={start}
            required
            onChange={(event) => {
              const next = event.target.value;
              if (next && valid) setEnd(addAppointmentMinutes(next, duration));
              setStart(next);
            }}
          />
        </Field>
        <Field label={t("Appointment ends")}>
          <input
            id={rangeId + "-end"}
            type="datetime-local"
            name="endsAt"
            value={end}
            required
            min={addAppointmentMinutes(start, 1)}
            onChange={(event) => setEnd(event.target.value)}
          />
        </Field>
        <output
          className="full-width"
          htmlFor={rangeId + "-start " + rangeId + "-end"}
        >
          {valid
            ? t("Booking duration · {hours} hr {minutes} min", {
                hours: Math.floor(duration / 60),
                minutes: duration % 60,
              })
            : t("Choose an end date and time after the start.")}
        </output>
      </div>
      {(!shop.emailReminder || !shop.smsReminder) && (
        <p className="muted">
          {t("Disabled in shop reminder settings: {channels}.", {
            channels: [
              !shop.emailReminder && t("Email"),
              !shop.smsReminder && t("SMS"),
            ]
              .filter(Boolean)
              .join(" / "),
          })}
        </p>
      )}
    </RecordForm>
  );
}
