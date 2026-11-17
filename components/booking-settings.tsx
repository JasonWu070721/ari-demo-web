"use client";

/* eslint-disable @next/next/no-img-element -- QR codes and uploaded images use browser-local data URLs. */

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import {
  bookingConfiguration,
  bookingVehicleTypes,
  bookingWeekdays,
  type BookingConfiguration,
  type BookingField,
} from "@/lib/booking";
import { localDate, shiftDate, money } from "@/lib/format";
import { resources, type DemoRecord, type RecordValue } from "@/lib/replica";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Field, TableRegion } from "./ui";
import { RecordFields, RecordForm } from "./record-form";
import styles from "./operations.module.css";

const panelTitles: Record<string, string> = {
  booking: "Online booking",
  calendar: "Calendar Settings",
  services: "Services Offered",
  bookingForm: "Booking Form",
  confirmations: "Appointment Confirmations",
};
export function BookingSettings({ panel }: { panel: string }) {
  const { db, reload, notify } = useWorkspace();
  const { t, locale } = useI18n();
  const [config, setConfig] = useState(() =>
    structuredClone(bookingConfiguration(db)),
  );
  const [preferences, setPreferences] = useState<Record<string, RecordValue>>(
    () =>
      Object.fromEntries(
        [
          "bookingEnabled",
          "bookingHeadline",
          "bookingSubtitle",
          "bookingPrimaryColor",
          "bookingLogoSize",
          "bookingLogo",
          "bookingPhone",
          "bookingEmail",
          "bookingAutoConfirm",
          "bookingConfirmationEmail",
          "bookingConfirmationSMS",
          "emailReminders",
          "smsReminders",
        ].map((key) => [key, db.replica.preferences[key] ?? ""]),
      ),
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [dayOff, setDayOff] = useState(localDate());
  const [service, setService] = useState<DemoRecord | "new">();
  const [qr, setQr] = useState("");
  const [readyPrintDocument, setReadyPrintDocument] = useState("");
  const qrFrame = useRef<HTMLIFrameElement>(null);
  const bookingUrl =
    typeof window === "undefined" ? "" : `${window.location.origin}/booking/`;
  const embedCode = `<iframe src="${bookingUrl}" title="Online booking" width="100%" height="900"></iframe>`;
  const printDocument = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><title>${t("Online booking")}</title><style>body{font-family:Arial,sans-serif;text-align:center;padding:40px}img{display:block;width:280px;margin:24px auto}p{overflow-wrap:anywhere}</style></head><body><h1>${t("Online booking")}</h1><img src="${qr}" alt="${t("Booking QR code")}"><p>${bookingUrl}</p></body></html>`;
  async function copy(value: string, message: string) {
    setError("");
    try {
      await navigator.clipboard.writeText(value);
      notify(message);
    } catch {
      setError("Could not copy the link or code.");
    }
  }
  useEffect(() => {
    if (panel !== "booking" || !bookingUrl) return;
    let cancelled = false;
    import("qrcode")
      .then((module) => module.toDataURL(bookingUrl, { width: 512, margin: 2 }))
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [panel, bookingUrl]);
  const orderedServices = [
    ...config.serviceIds
      .map((id) => db.replica.records.services.find((row) => row.id === id))
      .filter((row): row is DemoRecord => Boolean(row)),
    ...db.replica.records.services.filter(
      (row) => !config.serviceIds.includes(row.id),
    ),
  ];
  function preference(key: string, value: RecordValue) {
    setPreferences((current) => ({ ...current, [key]: value }));
  }
  function fieldChange(id: string, change: Partial<BookingField>) {
    setConfig((current) => ({
      ...current,
      fields: current.fields.map((field) =>
        field.id === id ? { ...field, ...change } : field,
      ),
    }));
  }
  function moveService(id: string, delta: number) {
    const ids = [...config.serviceIds];
    const from = ids.indexOf(id),
      to = from + delta;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    setConfig({ ...config, serviceIds: ids });
  }
  function addDay(date: string) {
    if (date && !config.daysOff.includes(date))
      setConfig({ ...config, daysOff: [...config.daysOff, date].sort() });
  }
  return (
    <section className="panel preference-panel booking-settings">
      <h2>{t(panelTitles[panel])}</h2>
      {panel === "booking" && (
        <div className="booking-share">
          <Link className="button" href="/booking/">
            {t("Preview booking page")}
          </Link>
          <details>
            <summary>{t("Shareable Link")}</summary>
            <p className="copyable-url">{bookingUrl}</p>
            <button
              className="button small"
              type="button"
              onClick={() => void copy(bookingUrl, "Booking link copied.")}
            >
              {t("Copy Link")}
            </button>
          </details>
          <details>
            <summary>{t("QR Code")}</summary>
            {qr && (
              <img
                src={qr}
                width={180}
                height={180}
                alt={t("Booking QR code")}
              />
            )}
            <button
              className="button small"
              type="button"
              disabled={!qr || readyPrintDocument !== printDocument}
              onClick={() => {
                const printable = qrFrame.current?.contentWindow;
                if (!printable) return;
                printable.focus();
                printable.print();
              }}
            >
              {t("Print QR Code")}
            </button>
            {qr && (
              <iframe
                ref={qrFrame}
                className={styles.printFrame}
                title={t("Booking QR code print preview")}
                aria-hidden="true"
                tabIndex={-1}
                sandbox="allow-same-origin allow-modals"
                srcDoc={printDocument}
                onLoad={() => setReadyPrintDocument(printDocument)}
              />
            )}
          </details>
          <details>
            <summary>{t("Embed on Website")}</summary>
            <code>{embedCode}</code>
            <button
              className="button small"
              type="button"
              onClick={() => void copy(embedCode, "Booking embed code copied.")}
            >
              {t("Copy HTML Code")}
            </button>
          </details>
          {!db.replica.preferences.smtpHost && (
            <p className="muted">
              {t(
                "Email booking confirmations and reminders use the demo notification queue.",
              )}{" "}
              <Link href="/settings/?panel=email">{t("Email Setup")}</Link>
            </p>
          )}
        </div>
      )}
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            const saved = await api<BookingConfiguration>("/booking/settings", {
              method: "PATCH",
              body: JSON.stringify({
                expectedVersion: config.version,
                configuration: config,
                preferences,
              }),
            });
            setConfig(saved);
            await reload();
            notify("Booking settings saved.");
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
        {panel === "booking" && (
          <>
            <RecordFields
              fields={[
                {
                  key: "bookingEnabled",
                  label: "Enable online booking",
                  type: "checkbox",
                },
                { key: "bookingHeadline", label: "Main title", required: true },
                { key: "bookingSubtitle", label: "Subtitle", type: "textarea" },
                { key: "bookingLogo", label: "Business logo", type: "image" },
                { key: "bookingPhone", label: "Show phone", type: "checkbox" },
                { key: "bookingEmail", label: "Show email", type: "checkbox" },
              ]}
              values={preferences}
              onChange={preference}
            />
            <div className="form-grid">
              <Field
                label={`${t("Logo size")} · ${preferences.bookingLogoSize}px`}
              >
                <input
                  type="range"
                  min="20"
                  max="500"
                  value={Number(preferences.bookingLogoSize) || 100}
                  onChange={(event) =>
                    preference("bookingLogoSize", Number(event.target.value))
                  }
                />
              </Field>
              <Field label={t("Brand color")}>
                <input
                  type="color"
                  value={String(preferences.bookingPrimaryColor || "#476b45")}
                  onChange={(event) =>
                    preference("bookingPrimaryColor", event.target.value)
                  }
                />
              </Field>
              <Field label={t("Accent color")}>
                <input
                  type="color"
                  value={config.accentColor}
                  onChange={(event) =>
                    setConfig({ ...config, accentColor: event.target.value })
                  }
                />
              </Field>
              <Field label={t("Font color")}>
                <input
                  type="color"
                  value={config.fontColor}
                  onChange={(event) =>
                    setConfig({ ...config, fontColor: event.target.value })
                  }
                />
              </Field>
            </div>
            <RecordFields
              fields={[
                {
                  key: "backgroundImage",
                  label: "Background image",
                  type: "image",
                },
              ]}
              values={{ backgroundImage: config.backgroundImage }}
              onChange={(_, value) =>
                setConfig({ ...config, backgroundImage: String(value) })
              }
            />
            <button
              type="button"
              className="button small"
              onClick={() => {
                preference("bookingPrimaryColor", "#476b45");
                setConfig({
                  ...config,
                  accentColor: "#c3f178",
                  fontColor: "#1b2c24",
                });
              }}
            >
              {t("Reset to Default Colors")}
            </button>
            <h3>{t("Contact methods")}</h3>
            {config.contacts.map((contact, index) => (
              <div className="booking-contact-row" key={contact.id}>
                <Field label={t("Type")}>
                  <select
                    value={contact.type}
                    onChange={(event) =>
                      setConfig({
                        ...config,
                        contacts: config.contacts.map((row, i) =>
                          i === index
                            ? { ...row, type: event.target.value }
                            : row,
                        ),
                      })
                    }
                  >
                    {["Phone", "Email", "Address", "Website"].map((type) => (
                      <option value={type} key={type}>
                        {t(type)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Label")}>
                  <input
                    required
                    value={contact.label}
                    onChange={(event) =>
                      setConfig({
                        ...config,
                        contacts: config.contacts.map((row, i) =>
                          i === index
                            ? { ...row, label: event.target.value }
                            : row,
                        ),
                      })
                    }
                  />
                </Field>
                <Field label={t("Value")}>
                  <input
                    required
                    value={contact.value}
                    onChange={(event) =>
                      setConfig({
                        ...config,
                        contacts: config.contacts.map((row, i) =>
                          i === index
                            ? { ...row, value: event.target.value }
                            : row,
                        ),
                      })
                    }
                  />
                </Field>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`${t("Delete")} ${contact.label}`}
                  onClick={() =>
                    setConfig({
                      ...config,
                      contacts: config.contacts.filter(
                        (row) => row.id !== contact.id,
                      ),
                    })
                  }
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="button"
              onClick={() =>
                setConfig({
                  ...config,
                  contacts: [
                    ...config.contacts,
                    {
                      id: crypto.randomUUID(),
                      type: "Phone",
                      label: "聯絡電話",
                      value: "",
                    },
                  ],
                })
              }
            >
              <Plus size={15} />
              {t("Add Contact Method")}
            </button>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={config.oldBookingPage}
                onChange={(event) =>
                  setConfig({ ...config, oldBookingPage: event.target.checked })
                }
              />
              {t("Revert to Old Booking Page")}
            </label>
          </>
        )}
        {panel === "calendar" && (
          <>
            <TableRegion label="Daily working hours">
              <table className="data-table booking-hours">
                <thead>
                  <tr>
                    {[
                      "Day",
                      "Open",
                      "From",
                      "To",
                      "Lunch from",
                      "Lunch to",
                    ].map((label) => (
                      <th key={label} scope="col">
                        {t(label)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {config.calendar.map((day) => (
                    <tr key={day.day}>
                      <th scope="row">{t(bookingWeekdays[day.day])}</th>
                      <td>
                        <input
                          aria-label={`${t(bookingWeekdays[day.day])} ${t("Open")}`}
                          type="checkbox"
                          checked={day.open}
                          onChange={(event) =>
                            setConfig({
                              ...config,
                              calendar: config.calendar.map((row) =>
                                row.day === day.day
                                  ? { ...row, open: event.target.checked }
                                  : row,
                              ),
                            })
                          }
                        />
                      </td>
                      {(["from", "to", "lunchFrom", "lunchTo"] as const).map(
                        (key, index) => (
                          <td key={key}>
                            <input
                              type="time"
                              required={day.open && index < 2}
                              disabled={!day.open}
                              aria-label={`${t(bookingWeekdays[day.day])} ${t(["From", "To", "Lunch from", "Lunch to"][index])}`}
                              value={day[key]}
                              onChange={(event) =>
                                setConfig({
                                  ...config,
                                  calendar: config.calendar.map((row) =>
                                    row.day === day.day
                                      ? { ...row, [key]: event.target.value }
                                      : row,
                                  ),
                                })
                              }
                            />
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableRegion>
            <div className="form-grid">
              <Field label={t("Maximum appointments per slot")}>
                <input
                  type="number"
                  min="1"
                  required
                  value={config.capacity}
                  onChange={(event) =>
                    setConfig({
                      ...config,
                      capacity: Number(event.target.value),
                    })
                  }
                />
              </Field>
              <Field label={t("Slot duration (minutes)")}>
                <input
                  type="number"
                  min="15"
                  max="1440"
                  required
                  value={config.slotMinutes}
                  onChange={(event) =>
                    setConfig({
                      ...config,
                      slotMinutes: Number(event.target.value),
                    })
                  }
                />
              </Field>
              <Field label={t("Advance notice (hours)")}>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={config.advanceHours}
                  onChange={(event) =>
                    setConfig({
                      ...config,
                      advanceHours: Number(event.target.value),
                    })
                  }
                />
              </Field>
            </div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={config.multiDayDisplay}
                onChange={(event) =>
                  setConfig({
                    ...config,
                    multiDayDisplay: event.target.checked,
                  })
                }
              />
              {t("Display multi-day appointments")}
            </label>
            <h3>{t("Days off")}</h3>
            <div className="record-actions">
              <Field label={t("Date")}>
                <input
                  type="date"
                  value={dayOff}
                  onChange={(event) => setDayOff(event.target.value)}
                />
              </Field>
              <button
                type="button"
                className="button"
                onClick={() => addDay(dayOff)}
              >
                {t("Block this day")}
              </button>
            </div>
            <div className="record-actions">
              {["Today", "Tomorrow", "Next Saturday", "Next Sunday"].map(
                (label, index) => (
                  <button
                    type="button"
                    className="button small"
                    key={label}
                    onClick={() => {
                      const day = new Date().getDay();
                      addDay(
                        shiftDate(
                          localDate(),
                          index === 0
                            ? 0
                            : index === 1
                              ? 1
                              : ((index === 2 ? 6 : 0) - day + 7) % 7 || 7,
                        ),
                      );
                    }}
                  >
                    {t(label)}
                  </button>
                ),
              )}
            </div>
            <div className="booking-days-off">
              {config.daysOff.map((date) => (
                <button
                  type="button"
                  className="button small"
                  key={date}
                  aria-label={`${t("Remove")} ${date}`}
                  onClick={() =>
                    setConfig({
                      ...config,
                      daysOff: config.daysOff.filter((day) => day !== date),
                    })
                  }
                >
                  {date} ×
                </button>
              ))}
            </div>
          </>
        )}
        {panel === "services" && (
          <>
            <Field label={t("Service Page Headline")}>
              <input
                value={config.serviceHeadline}
                onChange={(event) =>
                  setConfig({ ...config, serviceHeadline: event.target.value })
                }
              />
            </Field>
            <div className="record-actions">
              <button
                className="button"
                type="button"
                onClick={() => setService("new")}
              >
                <Plus size={15} />
                {t("Add Service")}
              </button>
            </div>
            <TableRegion label="Services Offered">
              <table className="data-table">
                <thead>
                  <tr>
                    {[
                      "Enabled",
                      "Reorder",
                      "Service Name",
                      "Duration (hours)",
                      "Price",
                      "Actions",
                    ].map((label) => (
                      <th scope="col" key={label}>
                        {t(label)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {orderedServices.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`${t("Enable")} ${row.name}`}
                          checked={config.serviceIds.includes(row.id)}
                          onChange={(event) =>
                            setConfig({
                              ...config,
                              serviceIds: event.target.checked
                                ? [...config.serviceIds, row.id]
                                : config.serviceIds.filter(
                                    (id) => id !== row.id,
                                  ),
                            })
                          }
                        />
                      </td>
                      <td>
                        <div className="record-actions">
                          <button
                            type="button"
                            className="icon-button"
                            disabled={
                              !config.serviceIds.includes(row.id) ||
                              config.serviceIds.indexOf(row.id) === 0
                            }
                            aria-label={`${t("Move up")} ${row.name}`}
                            onClick={() => moveService(row.id, -1)}
                          >
                            <ArrowUp size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            disabled={
                              !config.serviceIds.includes(row.id) ||
                              config.serviceIds.indexOf(row.id) ===
                                config.serviceIds.length - 1
                            }
                            aria-label={`${t("Move down")} ${row.name}`}
                            onClick={() => moveService(row.id, 1)}
                          >
                            <ArrowDown size={15} />
                          </button>
                        </div>
                      </td>
                      <td>
                        <strong>{String(row.name)}</strong>
                        <small className="service-description">
                          {String(row.description || "")}
                        </small>
                      </td>
                      <td>{Number(row.duration)}</td>
                      <td>{money(Number(row.price))}</td>
                      <td>
                        <button
                          type="button"
                          className="button small"
                          onClick={() => setService(row)}
                        >
                          {t("Edit")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableRegion>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={config.smartDuration}
                onChange={(event) =>
                  setConfig({ ...config, smartDuration: event.target.checked })
                }
              />
              {t("Smart Appointment Duration")}
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={config.allowCustomService}
                onChange={(event) =>
                  setConfig({
                    ...config,
                    allowCustomService: event.target.checked,
                  })
                }
              />
              {t("Allow custom service input")}
            </label>
          </>
        )}
        {panel === "bookingForm" && (
          <>
            <TableRegion label="Booking fields">
              <table className="data-table">
                <thead>
                  <tr>
                    {[
                      "Field Name",
                      "Field type",
                      "Visible",
                      "Required",
                      "Actions",
                    ].map((label) => (
                      <th key={label} scope="col">
                        {t(label)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {config.fields.map((field) => (
                    <tr key={field.id}>
                      <td>
                        {field.custom ? (
                          <input
                            aria-label={`${t("Field Name")} ${field.id}`}
                            required
                            value={field.label}
                            onChange={(event) =>
                              fieldChange(field.id, {
                                label: event.target.value,
                              })
                            }
                          />
                        ) : (
                          t(field.label)
                        )}
                      </td>
                      <td>
                        {field.custom ? (
                          <select
                            aria-label={`${t("Field type")} ${field.label}`}
                            value={field.type}
                            onChange={(event) =>
                              fieldChange(field.id, {
                                type: event.target
                                  .value as BookingField["type"],
                              })
                            }
                          >
                            {["text", "email", "tel", "number", "textarea"].map(
                              (type) => (
                                <option key={type} value={type}>
                                  {t(type)}
                                </option>
                              ),
                            )}
                          </select>
                        ) : (
                          t(field.type)
                        )}
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`${t("Visible")} ${t(field.label)}`}
                          disabled={field.key === "name"}
                          checked={field.visible}
                          onChange={(event) =>
                            fieldChange(field.id, {
                              visible: event.target.checked,
                            })
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`${t("Required")} ${t(field.label)}`}
                          disabled={!field.visible || field.key === "name"}
                          checked={field.required}
                          onChange={(event) =>
                            fieldChange(field.id, {
                              required: event.target.checked,
                            })
                          }
                        />
                      </td>
                      <td>
                        {field.custom && (
                          <button
                            className="icon-button"
                            type="button"
                            aria-label={`${t("Delete")} ${field.label}`}
                            onClick={() =>
                              setConfig({
                                ...config,
                                fields: config.fields.filter(
                                  (row) => row.id !== field.id,
                                ),
                              })
                            }
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableRegion>
            <button
              className="button"
              type="button"
              onClick={() => {
                const id = crypto.randomUUID();
                setConfig({
                  ...config,
                  fields: [
                    ...config.fields,
                    {
                      id,
                      key: `custom-${id}`,
                      label: "車主補充需求",
                      type: "text",
                      visible: true,
                      required: false,
                      custom: true,
                    },
                  ],
                });
              }}
            >
              <Plus size={15} />
              {t("Add Custom Field")}
            </button>
            <fieldset className="booking-vehicle-types">
              <legend>{t("Allowed vehicle types")}</legend>
              {bookingVehicleTypes.map((type) => (
                <label className="checkbox-label" key={type}>
                  <input
                    type="checkbox"
                    checked={config.vehicleTypes.includes(type)}
                    onChange={(event) =>
                      setConfig({
                        ...config,
                        vehicleTypes: event.target.checked
                          ? [...config.vehicleTypes, type]
                          : config.vehicleTypes.filter(
                              (value) => value !== type,
                            ),
                      })
                    }
                  />
                  {t(type)}
                </label>
              ))}
            </fieldset>
          </>
        )}
        {panel === "confirmations" && (
          <RecordFields
            fields={[
              {
                key: "bookingAutoConfirm",
                label: "Auto-confirm online appointments",
                type: "checkbox",
              },
              {
                key: "bookingConfirmationEmail",
                label: "Email booking confirmation",
                type: "checkbox",
              },
              {
                key: "bookingConfirmationSMS",
                label: "SMS booking confirmation",
                type: "checkbox",
              },
              {
                key: "emailReminders",
                label: "Automatic email reminder",
                type: "checkbox",
              },
              {
                key: "smsReminders",
                label: "Automatic SMS reminder",
                type: "checkbox",
              },
            ]}
            values={preferences}
            onChange={preference}
          />
        )}
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="preference-actions">
          <button className="button primary" disabled={busy}>
            <Save size={15} />
            {t(busy ? "Saving…" : "Save changes")}
          </button>
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() => {
              setConfig(structuredClone(bookingConfiguration(db)));
              setPreferences(
                Object.fromEntries(
                  Object.keys(preferences).map((key) => [
                    key,
                    db.replica.preferences[key] ?? "",
                  ]),
                ),
              );
              setError("");
            }}
          >
            {t("Reload settings")}
          </button>
        </div>
      </form>
      {service && (
        <RecordForm
          title={service === "new" ? "Add Service" : "Edit service"}
          fields={resources.services.fields}
          initial={service === "new" ? undefined : service}
          onClose={() => setService(undefined)}
          onSave={async (values) => {
            const saved = await api<DemoRecord>(
              `/records/services${service === "new" ? "" : `/${service.id}`}`,
              {
                method: service === "new" ? "POST" : "PATCH",
                body: JSON.stringify(values),
              },
            );
            if (service === "new")
              setConfig((current) => ({
                ...current,
                serviceIds: [...current.serviceIds, saved.id],
              }));
            await reload();
            setService(undefined);
          }}
        />
      )}
    </section>
  );
}
