"use client";
/* eslint-disable @next/next/no-img-element -- Booking images are browser-local uploads or mock service images. */

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import useSWR from "swr";
import { CalendarCheck, Check } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { bookingConfiguration, type BookingField } from "@/lib/booking";
import { localDate, money, shiftDate } from "@/lib/format";
import type { Appointment } from "@/lib/types";
import { isAppointmentConfirmed } from "@/lib/appointment-options";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Dialog, Field, PageHeading } from "./ui";

export function BookingPage() {
  const { db, reload } = useWorkspace();
  const { t } = useI18n();
  const preferences = db.replica.preferences;
  const config = bookingConfiguration(db);
  const services = config.serviceIds
    .map((id) =>
      db.replica.records.services.find((service) => service.id === id),
    )
    .filter((service) => service !== undefined);
  const [serviceIds, setServiceIds] = useState<string[]>(() =>
    services[0] ? [services[0].id] : [],
  );
  const [customService, setCustomService] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [vehicleType, setVehicleType] = useState(config.vehicleTypes[0]);
  const [date, setDate] = useState(shiftDate(localDate(), 1));
  const [time, setTime] = useState("");
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [done, setDone] = useState<Appointment>();
  const requestId = useRef("");
  const viewRequest = useRef(crypto.randomUUID());
  const [contactOpen, setContactOpen] = useState("");
  const query = new URLSearchParams({ date });
  serviceIds.forEach((id) => query.append("serviceId", id));
  if (customService) query.set("customService", customService);
  const {
    data: availability,
    error: availabilityError,
    isLoading,
    mutate: refreshAvailability,
  } = useSWR<{
    duration: number;
    total: number;
    slots: { time: string; remaining: number }[];
  }>(
    serviceIds.length || (config.allowCustomService && customService.trim())
      ? `/booking/availability?${query}`
      : null,
    (path: string) => api(path),
    { revalidateOnFocus: true },
  );
  const selectedTime = availability?.slots.some((slot) => slot.time === time)
    ? time
    : "";
  const visibleFields = config.fields.filter((field) => field.visible);
  const showListing =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("listing") === "1";
  useEffect(() => {
    if (showListing && preferences.publicListing)
      void api("/leads/events", {
        method: "POST",
        body: JSON.stringify({ kind: "View", requestId: viewRequest.current }),
      }).catch(() => {});
  }, [showListing, preferences.publicListing]);
  async function contact(kind: "Click" | "Directions") {
    try {
      await api("/leads/events", {
        method: "POST",
        body: JSON.stringify({ kind, requestId: crypto.randomUUID() }),
      });
      setContactOpen(kind);
    } catch (error) {
      setError((error as Error).message);
    }
  }
  const theme = {
    "--booking-primary": String(preferences.bookingPrimaryColor || "#476b45"),
    "--booking-accent": config.accentColor,
    "--booking-font": config.fontColor,
    ...(config.backgroundImage
      ? {
          backgroundImage: `linear-gradient(#ffffffdc,#ffffffdc),url("${config.backgroundImage}")`,
        }
      : {}),
  } as CSSProperties;
  function fieldInput(field: BookingField) {
    const change = (value: string) =>
      setValues((current) => ({ ...current, [field.key]: value }));
    return (
      <Field
        key={field.id}
        label={`${field.custom ? field.label : t(field.label)}${field.required ? " *" : ""}`}
      >
        {field.type === "textarea" ? (
          <textarea
            name={field.key}
            required={field.required}
            rows={3}
            value={values[field.key] || ""}
            onChange={(event) => change(event.target.value)}
          />
        ) : (
          <input
            name={field.key}
            type={field.type}
            min={field.type === "number" ? "0" : undefined}
            required={field.required}
            value={values[field.key] || ""}
            autoComplete={
              field.key === "name"
                ? "name"
                : field.key === "phone"
                  ? "tel"
                  : field.key === "email"
                    ? "email"
                    : undefined
            }
            onChange={(event) => change(event.target.value)}
          />
        )}
      </Field>
    );
  }
  return (
    <div className="page-enter">
      <PageHeading title="Online booking" description="" />
      <section
        className={`panel booking-page ${config.oldBookingPage ? "legacy-booking" : "guided-booking"}`}
        style={theme}
      >
        <header>
          {preferences.bookingLogo ? (
            <img
              src={String(preferences.bookingLogo)}
              alt={db.settings.name}
              style={{
                width: Number(preferences.bookingLogoSize) || 100,
                maxWidth: "100%",
                height: "auto",
              }}
            />
          ) : (
            <CalendarCheck size={30} />
          )}
          <span>{db.settings.name}</span>
          <h2>{String(preferences.bookingHeadline)}</h2>
          <p>{String(preferences.bookingSubtitle)}</p>
        </header>
        {showListing && !preferences.publicListing ? (
          <p className="empty-hint">
            {t("This shop listing is currently hidden.")}
          </p>
        ) : !preferences.bookingEnabled ? (
          <p className="empty-hint">
            {t("Online booking is currently disabled.")}
          </p>
        ) : done ? (
          <div className="booking-confirmation">
            <Check size={32} />
            <h3>{t("Booking request received")}</h3>
            <p>
              {done.date} · {done.time} · {done.service}
            </p>
            <p>
              {t(
                isAppointmentConfirmed(done.status)
                  ? "Your demo appointment is confirmed."
                  : "Your demo appointment is awaiting confirmation.",
              )}
            </p>
            <Link className="button" href="/appointments/">
              {t("View appointments")}
            </Link>
            <button
              type="button"
              className="button"
              onClick={() => {
                setDone(undefined);
                setStep(1);
                setTime("");
                requestId.current = "";
              }}
            >
              {t("Book another appointment")}
            </button>
          </div>
        ) : (
          <form
            action="/api/v1/booking"
            method="post"
            onSubmit={async (event) => {
              event.preventDefault();
              setError("");
              if (!serviceIds.length && !customService.trim()) {
                setError("Choose an available service.");
                return;
              }
              if (!selectedTime) {
                setError("Choose an available time.");
                return;
              }
              setBusy(true);
              requestId.current ||= crypto.randomUUID();
              try {
                const appointment = await api<Appointment>("/booking", {
                  method: "POST",
                  body: JSON.stringify({
                    ...values,
                    listing: showListing,
                    serviceIds,
                    customService,
                    date,
                    time: selectedTime,
                    vehicleType,
                    requestId: requestId.current,
                  }),
                });
                await reload();
                setDone(appointment);
                requestId.current = "";
              } catch (error) {
                setError(
                  error instanceof Error
                    ? error.message
                    : "Could not save changes.",
                );
                if (error instanceof ApiError && error.status === 409) {
                  setTime("");
                  await refreshAvailability();
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            {!config.oldBookingPage && (
              <nav className="booking-steps" aria-label={t("Booking steps")}>
                {["Services", "Contact & vehicle", "Date & time"].map(
                  (label, index) => (
                    <span
                      key={label}
                      aria-current={step === index + 1 ? "step" : undefined}
                    >
                      {t(label)}
                    </span>
                  ),
                )}
              </nav>
            )}
            {(config.oldBookingPage || step === 1) && (
              <div className="booking-step-content">
                <h3>{config.serviceHeadline}</h3>
                <div className="booking-service-options">
                  {services.map((service) => (
                    <label
                      key={service.id}
                      className={
                        serviceIds.includes(service.id) ? "selected" : ""
                      }
                    >
                      <input
                        type="checkbox"
                        name="serviceIds"
                        value={service.id}
                        checked={serviceIds.includes(service.id)}
                        onChange={(event) => {
                          setServiceIds(
                            event.target.checked
                              ? [...serviceIds, service.id]
                              : serviceIds.filter((id) => id !== service.id),
                          );
                          setTime("");
                        }}
                      />
                      {service.image && (
                        <img src={String(service.image)} alt="" />
                      )}
                      <span>
                        <strong>{String(service.name)}</strong>
                        <small>{String(service.description || "")}</small>
                        <small>
                          {Number(service.duration) * 60} {t("min")}
                        </small>
                      </span>
                      <strong>{money(Number(service.price))}</strong>
                    </label>
                  ))}
                </div>
                {config.allowCustomService && (
                  <Field label={t("Custom service request")}>
                    <textarea
                      name="customService"
                      value={customService}
                      onChange={(event) => setCustomService(event.target.value)}
                      rows={2}
                    />
                  </Field>
                )}
                {availability && (
                  <p className="booking-selection-total">
                    {t("Estimated duration")} {availability.duration} {t("min")}{" "}
                    · {t("Total")} {money(availability.total)}
                  </p>
                )}
                {!config.oldBookingPage && (
                  <button
                    className="button primary"
                    type="button"
                    onClick={() => {
                      if (!serviceIds.length && !customService.trim())
                        setError("Choose an available service.");
                      else {
                        setError("");
                        setStep(2);
                      }
                    }}
                  >
                    {t("Continue")}
                  </button>
                )}
              </div>
            )}
            {(config.oldBookingPage || step === 2) && (
              <div className="booking-step-content">
                <h3>{t("Contact & vehicle")}</h3>
                <div className="form-grid">
                  {visibleFields.map(fieldInput)}
                  <Field label={t("Vehicle type")}>
                    <select
                      name="vehicleType"
                      value={vehicleType}
                      onChange={(event) => setVehicleType(event.target.value)}
                    >
                      {config.vehicleTypes.map((type) => (
                        <option value={type} key={type}>
                          {t(type)}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                {!config.oldBookingPage && (
                  <div className="record-actions">
                    <button
                      type="button"
                      className="button"
                      onClick={() => setStep(1)}
                    >
                      {t("Back")}
                    </button>
                    <button
                      type="button"
                      className="button primary"
                      onClick={(event) => {
                        if (event.currentTarget.form?.reportValidity()) {
                          setError("");
                          setStep(3);
                        }
                      }}
                    >
                      {t("Continue")}
                    </button>
                  </div>
                )}
              </div>
            )}
            {(config.oldBookingPage || step === 3) && (
              <div className="booking-step-content">
                <h3>{t("Date & time")}</h3>
                <Field label={t("Date")}>
                  <input
                    type="date"
                    name="date"
                    required
                    min={localDate()}
                    value={date}
                    onChange={(event) => {
                      setDate(event.target.value);
                      setTime("");
                    }}
                  />
                </Field>
                {isLoading && (
                  <p role="status">{t("Loading available times…")}</p>
                )}
                {availabilityError && (
                  <p role="alert" className="form-error">
                    {t(availabilityError.message)}
                  </p>
                )}
                {availability && (
                  <fieldset className="booking-time-options">
                    <legend>{t("Available times")}</legend>
                    {availability.slots.length ? (
                      availability.slots.map((slot) => (
                        <label
                          className={
                            selectedTime === slot.time ? "selected" : ""
                          }
                          key={slot.time}
                        >
                          <input
                            type="radio"
                            name="time"
                            value={slot.time}
                            required
                            checked={selectedTime === slot.time}
                            onChange={() => setTime(slot.time)}
                          />
                          <strong>{slot.time}</strong>
                          <small>
                            {t("{count} spaces", { count: slot.remaining })}
                          </small>
                        </label>
                      ))
                    ) : (
                      <p>
                        {t(
                          "No times are available on this date. Choose another day.",
                        )}
                      </p>
                    )}
                  </fieldset>
                )}
                <div className="booking-review">
                  <p>
                    {serviceIds
                      .map((id) => services.find((row) => row.id === id)?.name)
                      .filter(Boolean)
                      .join("、")}
                    {customService && ` · ${customService}`}
                  </p>
                  <p>
                    {values.name} · {values.phone}
                  </p>
                  <p>
                    {date} {selectedTime} · {availability?.duration || 0}{" "}
                    {t("min")}
                  </p>
                </div>
                <div className="record-actions">
                  {!config.oldBookingPage && (
                    <button
                      type="button"
                      className="button"
                      onClick={() => setStep(2)}
                    >
                      {t("Back")}
                    </button>
                  )}
                  <button
                    type="submit"
                    className="button primary"
                    disabled={busy}
                  >
                    {t(busy ? "Saving…" : "Request appointment")}
                  </button>
                </div>
              </div>
            )}
            {error && (
              <p className="form-error" role="alert">
                {t(error)}
              </p>
            )}
          </form>
        )}
        <footer>
          {config.contacts
            .filter(
              (contact) =>
                (contact.type !== "Phone" ||
                  preferences.bookingPhone !== false) &&
                (contact.type !== "Email" ||
                  preferences.bookingEmail !== false),
            )
            .map((contact) => (
              <span key={contact.id}>
                <strong>{t(contact.label)}</strong> {contact.value}
              </span>
            ))}
        </footer>
        {showListing && preferences.publicListing && (
          <section className="booking-public-listing">
            <h3>{db.settings.name}</h3>
            <p>{String(preferences.profileNotes || "")}</p>
            <p>{db.settings.address}</p>
            <div className="record-actions">
              <button className="button" onClick={() => void contact("Click")}>
                {t("Contact shop")}
              </button>
              <button
                className="button"
                onClick={() => void contact("Directions")}
              >
                {t("Driving directions")}
              </button>
            </div>
            {preferences.publicReviews && (
              <>
                <h3>{t("Reviews")}</h3>
                {db.replica.records.reviews
                  .filter((review) => review.public !== false)
                  .slice(0, 5)
                  .map((review) => (
                    <article key={review.id}>
                      <strong>{Number(review.rating)} / 5</strong>
                      <p>{String(review.comment)}</p>
                    </article>
                  ))}
              </>
            )}
          </section>
        )}
      </section>
      {contactOpen && (
        <Dialog
          title={
            contactOpen === "Directions" ? "Driving directions" : "Contact shop"
          }
          onClose={() => setContactOpen("")}
        >
          <div className="dialog-body">
            <h3>{db.settings.name}</h3>
            <p>{db.settings.address}</p>
            {config.contacts.map((row) => (
              <p key={row.id}>
                {t(row.label)} · {row.value}
              </p>
            ))}
            {contactOpen === "Directions" && (
              <p>
                {t(
                  "Demo directions — the shop is near the central service district. Contact the shop before arrival.",
                )}
              </p>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
