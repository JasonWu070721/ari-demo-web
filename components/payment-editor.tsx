"use client";

import { useRef, useState } from "react";
import { api } from "@/lib/api";
import {
  boundPaymentProvider,
  onlineProcessors,
} from "@/lib/payment-operations";
import { paymentMethods } from "@/lib/replica";
import { money } from "@/lib/format";
import { netPaymentAmount, roundMoney } from "@/lib/payments";
import type { Payment } from "@/lib/types";
import { useI18n } from "./i18n-provider";
import { useWorkspace } from "./workspace-provider";
import { Dialog, Field } from "./ui";
import { PaymentDetailsFields } from "./payment-details-fields";

export function PaymentEditor({
  payment,
  onClose,
}: {
  payment: Payment;
  onClose: () => void;
}) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [method, setMethod] = useState(payment.method);
  const [processor, setProcessor] = useState(boundPaymentProvider(payment));
  const [terminalId, setTerminalId] = useState(payment.terminalId || "");
  const [amount, setAmount] = useState(payment.amount);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sendSms, setSendSms] = useState(false);
  const version = useRef(payment.version || 1);
  const operation = useRef({ signature: "", requestId: "", smsRequestId: "" });
  const invoice = db.invoices.find((row) => row.id === payment.invoiceId);
  const closed =
    ["Refunded", "Voided"].includes(payment.status || "") ||
    payment.method === "Consumer Financing";
  const methodLocked = closed || (payment.refundedAmount || 0) > 0;
  const maximum = invoice
    ? roundMoney(
        invoice.total -
          invoice.paid +
          netPaymentAmount(payment) +
          (payment.refundedAmount || 0),
      )
    : undefined;
  return (
    <Dialog title="Edit payment" wide onClose={onClose}>
      <form
        method="post"
        action={`/api/v1/payments/${payment.id}`}
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          const form = new FormData(event.currentTarget);
          const values = {
            amount,
            method,
            terminalId,
            processor: method === "Online Payment" ? processor : undefined,
            createdAt: form.get("createdAt"),
            notes: form.get("notes"),
            checkNumber: form.get("checkNumber") || "",
            cardLast4: form.get("cardLast4") || "",
            cardBrand: form.get("cardBrand") || "",
          };
          const signature = JSON.stringify(values);
          if (operation.current.signature !== signature)
            operation.current = {
              signature,
              requestId: crypto.randomUUID(),
              smsRequestId: crypto.randomUUID(),
            };
          let saved = false;
          try {
            const edited = await api<Payment>(`/payments/${payment.id}`, {
              method: "PATCH",
              body: JSON.stringify({
                ...values,
                expectedVersion: version.current,
                requestId: operation.current.requestId,
              }),
            });
            version.current = edited.version || 1;
            saved = true;
            if (sendSms)
              await api(`/payments/${payment.id}/actions`, {
                method: "POST",
                body: JSON.stringify({
                  action: "sms",
                  expectedVersion: version.current,
                  requestId: operation.current.smsRequestId,
                }),
              });
            await reload();
            notify(
              sendSms
                ? "Payment saved and mock SMS saved."
                : "Payment updated.",
            );
            onClose();
          } catch (e) {
            if (saved) {
              await reload();
              setError(`${t("Payment saved.")} ${t((e as Error).message)}`);
            } else setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dialog-body">
          <p>
            {invoice?.number} ·{" "}
            {db.customers.find((row) => row.id === invoice?.customerId)?.name}
          </p>
          {closed && (
            <p className="muted">
              {t(
                "Date, notes and reference details can be corrected for this closed payment.",
              )}
            </p>
          )}
          <div className="form-grid">
            <Field label={t("Amount")}>
              <input
                name="amount"
                type="number"
                min={Math.max(0.01, payment.refundedAmount || 0)}
                max={closed ? undefined : maximum}
                step="0.01"
                required
                readOnly={closed}
                value={amount}
                onChange={(event) => setAmount(Number(event.target.value))}
              />
            </Field>
            <Field label={t("Payment method")}>
              <select
                name="method"
                value={method}
                disabled={methodLocked}
                onChange={(event) => {
                  setMethod(event.target.value as Payment["method"]);
                  if (event.target.value === "Online Payment")
                    setProcessor(
                      payment.method === "Online Payment"
                        ? boundPaymentProvider(payment)
                        : String(db.replica.preferences.primaryProcessor || ""),
                    );
                  setTerminalId("");
                }}
              >
                {paymentMethods
                  .filter(
                    (value) =>
                      value !== "Consumer Financing" ||
                      value === payment.method,
                  )
                  .map((value) => (
                    <option key={value} value={value}>
                      {t(value)}
                    </option>
                  ))}
              </select>
            </Field>
            {method === "Online Payment" && payment.status === "Pending" && (
              <Field label={t("Payment processor")}>
                <select
                  value={processor}
                  required
                  onChange={(event) => setProcessor(event.target.value)}
                >
                  <option value="">{t("Select…")}</option>
                  {onlineProcessors
                    .filter(
                      (value) =>
                        value === processor ||
                        db.replica.preferences[`integration.${value}`] === true,
                    )
                    .map((value) => (
                      <option key={value} value={value}>
                        {value} ·{" "}
                        {t(
                          db.replica.preferences[`integration.${value}`] ===
                            true
                            ? "Connected"
                            : "Disconnected",
                        )}
                      </option>
                    ))}
                </select>
                <small>
                  {t(
                    "Selecting another processor recalculates fees using the current settings.",
                  )}
                </small>
              </Field>
            )}
            <Field label={t("Pay date")}>
              <input
                name="createdAt"
                type="date"
                required
                defaultValue={payment.createdAt.slice(0, 10)}
              />
            </Field>
            <PaymentDetailsFields method={method} payment={payment} />
            {method === "Card" && (
              <Field label={t("POS terminal")}>
                <select
                  value={terminalId}
                  disabled={methodLocked || payment.status === "Pending"}
                  onChange={(event) => setTerminalId(event.target.value)}
                >
                  <option value="">{t("Manual card payment")}</option>
                  {db.replica.records.terminals
                    .filter(
                      (row) =>
                        row.status === "Connected" ||
                        row.id === payment.terminalId,
                    )
                    .map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name} · {t(String(row.status))}
                      </option>
                    ))}
                </select>
              </Field>
            )}
            <div className="full-width">
              <Field label={t("Notes")}>
                <textarea
                  name="notes"
                  rows={3}
                  defaultValue={payment.notes || ""}
                />
              </Field>
            </div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={sendSms}
                onChange={(event) => setSendSms(event.target.checked)}
              />
              {t("Save and send mock SMS")}
            </label>
          </div>
          {(payment.refundedAmount || 0) > 0 && (
            <p>
              {t("Refunded amount")} · {money(payment.refundedAmount || 0)}
            </p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {t(error)}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          <button className="button" type="button" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button className="button primary" type="submit" disabled={busy}>
            {t(busy ? "Saving…" : "Save changes")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
