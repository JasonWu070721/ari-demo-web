"use client";
import { useState } from "react";
import { Bell } from "lucide-react";
import { api } from "@/lib/api";
import { localDate } from "@/lib/format";
import type { DemoNotification } from "@/lib/notifications";
import { hasAccess } from "@/lib/session";
import { useSession } from "./session-provider";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Badge, Dialog, Field, TableRegion } from "./ui";
import { TemplateFrame } from "./template-preview";

export function NotificationCenter({ reference }: { reference?: string }) {
  const { db, reload, notify } = useWorkspace();
  const { t, dateLabel } = useI18n();
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<DemoNotification>();
  const [recipient, setRecipient] = useState("");
  const [asOf, setAsOf] = useState(localDate());
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const rows = (db.replica.notifications || []).filter(
    (row) => !reference || row.reference === reference,
  );
  const current =
    selected && (rows.find((row) => row.id === selected.id) || selected);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      await reload();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className="button" onClick={() => setOpen(true)}>
        <Bell size={15} />
        {t("Notification history")} ({rows.length})
      </button>
      {open && (
        <Dialog
          title="Notification history"
          wide
          onClose={() => setOpen(false)}
        >
          <div className="dialog-body">
            <p className="muted">
              {t(
                "Appointments are reminded at 09:00 the day before. Service reminders use the configured lead time. Deliveries run while the demo is open.",
              )}
            </p>
            <form
              className="toolbar notification-process"
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  const result = await api<{ processed: number }>(
                    "/notifications/process",
                    {
                      method: "POST",
                      body: JSON.stringify({
                        asOf: new Date(`${asOf}T23:59:59`).toISOString(),
                      }),
                    },
                  );
                  notify(
                    t("Processed {count} notifications.", {
                      count: result.processed,
                    }),
                  );
                });
              }}
            >
              <Field label={t("Process through date")}>
                <input
                  required
                  type="date"
                  value={asOf}
                  onChange={(event) => setAsOf(event.target.value)}
                />
              </Field>
              <button className="button" disabled={busy}>
                {t("Process due notifications")}
              </button>
            </form>
            <TableRegion label="Notification history">
              <table className="data-table">
                <thead>
                  <tr>
                    {[
                      "Notification",
                      "Channel",
                      "Recipient",
                      "Scheduled",
                      "Status",
                      "Attempts",
                      "Actions",
                    ].map((label) => (
                      <th key={label}>{t(label)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        {t(row.kind)}
                        <small className="cell-detail">{row.subject}</small>
                      </td>
                      <td>{t(row.channel)}</td>
                      <td>{row.recipient || t("Missing recipient")}</td>
                      <td>
                        {dateLabel(row.scheduledAt, {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </td>
                      <td>
                        <Badge status={row.status} />
                      </td>
                      <td>{row.attempts}</td>
                      <td>
                        <button
                          className="button small"
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              const value = await api<DemoNotification>(
                                `/notifications/${row.id}/preview`,
                                { method: "POST", body: "{}" },
                              );
                              setSelected(value);
                              setRecipient(value.recipient);
                            })
                          }
                        >
                          {t("Preview / deliver")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableRegion>
            {!rows.length && (
              <p className="empty-hint">{t("No notifications yet.")}</p>
            )}
            {error && (
              <p role="alert" className="form-error">
                {t(error)}
              </p>
            )}
          </div>
        </Dialog>
      )}
      {open && current && (
        <Dialog
          title="Notification preview"
          wide
          onClose={() => setSelected(undefined)}
        >
          <div className="dialog-body">
            <p>{current.subject}</p>
            <Badge status={current.status} />
            <pre className="notification-text">{current.text}</pre>
            {current.html && (
              <TemplateFrame html={current.html} title="Email preview" />
            )}
            <Field label={t("Recipient")}>
              <input
                type={current.channel === "Email" ? "email" : "tel"}
                value={recipient}
                disabled={["Sent", "Cancelled"].includes(current.status)}
                onChange={(event) => setRecipient(event.target.value)}
              />
            </Field>
            {current.sentAt && (
              <p>
                {t("Sent")} ·{" "}
                {dateLabel(current.sentAt, {
                  dateStyle: "short",
                  timeStyle: "short",
                })}
              </p>
            )}
            {current.error && <p className="form-error">{t(current.error)}</p>}
            {error && (
              <p role="alert" className="form-error">
                {t(error)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            {!["Sent", "Cancelled"].includes(current.status) &&
              hasAccess(
                session,
                current.kind === "Service reminder"
                  ? "Reminders"
                  : current.kind === "Review request"
                    ? "Settings"
                    : "Appointments",
                "Edit",
              ) &&
              [false, true].map((fail) => (
                <button
                  key={String(fail)}
                  className={`button ${fail ? "" : "primary"}`}
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const result = await api<DemoNotification>(
                        `/notifications/${current.id}/deliver`,
                        {
                          method: "POST",
                          body: JSON.stringify({
                            expectedVersion: current.version,
                            recipient,
                            fail,
                          }),
                        },
                      );
                      setSelected(result);
                      notify(
                        result.status === "Sent"
                          ? "Mock notification delivered."
                          : "Mock delivery failed.",
                      );
                    })
                  }
                >
                  {t(
                    fail
                      ? "Simulate failure"
                      : current.status === "Failed"
                        ? "Retry delivery"
                        : "Deliver now",
                  )}
                </button>
              ))}
          </div>
        </Dialog>
      )}
    </>
  );
}
