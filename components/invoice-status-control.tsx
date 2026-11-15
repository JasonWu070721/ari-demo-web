"use client";
import { useRef, useState } from "react";
import type { Invoice } from "@/lib/types";
import { invoiceStatuses, publicInvoiceStatus } from "@/lib/invoice-status";
import { hasAccess } from "@/lib/session";
import { api } from "@/lib/api";
import { useSession } from "./session-provider";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Dialog, Badge, TableRegion } from "./ui";

export function InvoiceStatusControl({ invoice }: { invoice: Invoice }) {
  const { session } = useSession(),
    { reload, notify } = useWorkspace(),
    { t, dateLabel } = useI18n();
  const [open, setOpen] = useState(false),
    [status, setStatus] = useState(publicInvoiceStatus(invoice)),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const version = useRef(Number(invoice.version || 1)),
    requestId = useRef("");
  if (invoice.kind !== "Invoice" || !hasAccess(session, "Invoices", "Edit"))
    return null;
  return (
    <>
      <button
        className="button small"
        onClick={() => {
          setOpen(true);
          setStatus(publicInvoiceStatus(invoice));
          version.current = Number(invoice.version || 1);
          requestId.current = crypto.randomUUID();
          setError("");
        }}
      >
        {t("Change Status")}
      </button>
      {open && (
        <Dialog title="Change Status" onClose={() => setOpen(false)}>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError("");
              try {
                await api(`/invoices/${invoice.id}/status`, {
                  method: "POST",
                  body: JSON.stringify({
                    status,
                    expectedVersion: version.current,
                    requestId: requestId.current,
                  }),
                });
                await reload();
                notify("Invoice status updated.");
                setOpen(false);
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
            <div className="dialog-body">
              <p>{invoice.number}</p>
              <p className="invoice-current-status">
                {t("Current Status")}{" "}
                <Badge status={publicInvoiceStatus(invoice)} />
              </p>
              {invoice.statusChangedAt && (
                <p className="muted">
                  {t("Last Status Change")}{" "}
                  {dateLabel(invoice.statusChangedAt, {
                    year: "numeric",
                    month: "2-digit",
                    day: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              )}
              <fieldset className="invoice-status-options">
                <legend>{t("Select new invoice status")}</legend>
                {invoiceStatuses.map((value) => (
                  <label key={value}>
                    <input
                      type="radio"
                      name="invoice-status"
                      value={value}
                      checked={status === value}
                      onChange={() => setStatus(value)}
                    />
                    {t(value)}
                  </label>
                ))}
              </fieldset>
              {invoice.statusHistory?.length ? (
                <TableRegion label="Invoice status history">
                  <table className="data-table">
                    <thead>
                      <tr>
                        {["Date", "Previous status", "New status", "User"].map(
                          (label) => (
                            <th key={label}>{t(label)}</th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {invoice.statusHistory.map((row) => (
                        <tr key={row.id}>
                          <td>
                            {dateLabel(row.date, {
                              month: "2-digit",
                              day: "2-digit",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </td>
                          <td>{t(row.from)}</td>
                          <td>{t(row.to)}</td>
                          <td>{row.actor}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableRegion>
              ) : null}
              {error && (
                <p className="form-error" role="alert">
                  {t(error)}
                </p>
              )}
            </div>
            <div className="dialog-footer">
              <button
                type="button"
                className="button"
                onClick={() => setOpen(false)}
              >
                {t("Cancel")}
              </button>
              <button className="button primary" disabled={busy}>
                {t(busy ? "Saving…" : "Save changes")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
