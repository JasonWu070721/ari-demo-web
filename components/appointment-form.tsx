"use client";

import { useId, useState } from "react";
import { Search } from "lucide-react";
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
import { RecordFields, RecordForm } from "./record-form";
import {
  AppointmentContactPicker,
  type ContactSelection,
} from "./appointment-contact-picker";
import type { AssistResource } from "@/lib/record-assists";
import { hasAccess } from "@/lib/session";
import { useSession } from "./session-provider";
import { Field } from "./ui";
import { useWorkspace } from "./workspace-provider";

const contactFields = appointmentFields.filter(
  (field) => field.key === "customerId" || field.key === "vehicleId",
);
const bookingFields = appointmentFields.filter(
  (field) => !contactFields.includes(field),
);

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
  const { session } = useSession();
  const [picker, setPicker] = useState<AssistResource>();
  const [contacts, setContacts] = useState({
    customerId: initial?.customerId || "",
    vehicleId: initial?.vehicleId || "",
  });
  const linkedJob = Boolean(initial?.workOrderId);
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
      customerId: initial?.customerId,
      vehicleId: initial?.vehicleId,
      workOrderId: initial?.workOrderId || "",
      requestId: crypto.randomUUID(),
      reminders: initial?.id ? appointmentReminderChoices(initial) : shop,
    };
  });
  const [start, setStart] = useState(original.start);
  const [end, setEnd] = useState(original.end);
  const duration = appointmentMinutes(start, end);
  const valid = duration > 0;
  function selectContact({ customerId, vehicleId }: ContactSelection) {
    setContacts((previous) => ({
      customerId,
      vehicleId:
        vehicleId ??
        (customerId === previous.customerId ? previous.vehicleId : ""),
    }));
    setPicker(undefined);
  }
  return (
    <>
      <RecordForm
        title={title}
        fields={bookingFields}
        initial={{ ...initial, ...original.reminders }}
        onClose={onClose}
        onSave={async (values) => {
          if (!valid)
            throw new Error("Choose an end date and time after the start.");
          await onSave({
            ...values,
            ...contacts,
            date: start.slice(0, 10),
            time: start.slice(11),
            endDate: end.slice(0, 10),
            endTime: end.slice(11),
            ...(initial?.id
              ? {
                  expectedStart: original.start,
                  expectedEnd: original.end,
                  ...(original.status && { expectedStatus: original.status }),
                  ...(original.customerId && {
                    expectedCustomerId: original.customerId,
                  }),
                  ...(original.vehicleId && {
                    expectedVehicleId: original.vehicleId,
                  }),
                  expectedWorkOrderId: original.workOrderId,
                  expectedEmailReminder: original.reminders.emailReminder,
                  expectedSmsReminder: original.reminders.smsReminder,
                }
              : { requestId: original.requestId }),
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
                if (next && valid)
                  setEnd(addAppointmentMinutes(next, duration));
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
        <RecordFields
          fields={
            linkedJob
              ? contactFields.map((field) => ({ ...field, disabled: true }))
              : contactFields
          }
          values={contacts}
          onChange={(key, value) => {
            const id = String(value);
            if (key === "customerId") selectContact({ customerId: id });
            else
              selectContact({
                customerId:
                  db.vehicles.find((row) => row.id === id)?.customerId ||
                  contacts.customerId,
                vehicleId: id,
              });
          }}
          fieldAction={(field) => {
            const customer = field.key === "customerId";
            const area = customer ? "Customers" : "Vehicles";
            const canCreate = hasAccess(session, area, "Create");
            if (linkedJob || (!hasAccess(session, area) && !canCreate))
              return null;
            return (
              <button
                type="button"
                className="button small appointment-lookup"
                onClick={() => setPicker(customer ? "customers" : "vehicles")}
              >
                <Search size={14} />
                {t(
                  customer
                    ? canCreate
                      ? "Find or add a customer"
                      : "Find a customer"
                    : canCreate
                      ? "Find or add a vehicle"
                      : "Find a vehicle",
                )}
              </button>
            );
          }}
        />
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
      {picker && (
        <AppointmentContactPicker
          resource={picker}
          customerId={contacts.customerId}
          onSelect={selectContact}
          onClose={() => setPicker(undefined)}
        />
      )}
    </>
  );
}
