"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { activeOnlineProcessor } from "@/lib/payment-operations";
import {
  invoiceBalanceDue,
  pendingDepositRequest,
  quickPaymentMethods,
} from "@/lib/payments";
import { hasAccess } from "@/lib/session";
import type { Invoice } from "@/lib/types";
import { useI18n } from "./i18n-provider";
import { useSession } from "./session-provider";
import { Badge, Dialog, Field } from "./ui";
import { useWorkspace } from "./workspace-provider";

type Action = "settle" | "deposit";

export function InvoiceCollectionActions({ invoice }: { invoice: Invoice }) {
  const { db } = useWorkspace();
  const { session } = useSession();
  const { t } = useI18n();
  const [action, setAction] = useState<Action>();
  const pending = pendingDepositRequest(db.payments, invoice.id);
  const canCreate =
    hasAccess(session, "Payments", "Create") && invoiceBalanceDue(invoice) > 0;
  const canOpenDeposit =
    canCreate || (pending && hasAccess(session, "Payments"));
  if (!canOpenDeposit) return null;
  return (
    <>
      <div className="record-actions no-print">
        {canCreate && (
          <button
            type="button"
            className="button"
            onClick={() => setAction("settle")}
          >
            {t("Mark as paid")}
          </button>
        )}
        <button
          type="button"
          className="button"
          onClick={() => setAction("deposit")}
        >
          {t(pending ? "View deposit request" : "Request Deposit")}
        </button>
      </div>
      {action && (
        <CollectionDialog
          key={invoice.id + action}
          invoice={invoice}
          action={action}
          close={() => setAction(undefined)}
        />
      )}
    </>
  );
}

function CollectionDialog({
  invoice,
  action,
  close,
}: {
  invoice: Invoice;
  action: Action;
  close: () => void;
}) {
  const { db, reload, notify, setModal } = useWorkspace();
  const { session } = useSession();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [requestId] = useState(() => crypto.randomUUID());
  const balance = invoiceBalanceDue(invoice);
  const settle = action === "settle";
  const pending = settle
    ? undefined
    : pendingDepositRequest(db.payments, invoice.id);
  const title = settle
    ? "Mark as paid"
    : pending
      ? "View deposit request"
      : "Request Deposit";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || pending) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const payload = settle
        ? { amount: balance, method: form.get("method"), fullBalance: true }
        : {
            amount: Number(form.get("amount")),
            description: form.get("description"),
          };
      await api(
        `/invoices/${invoice.id}/${settle ? "payments" : "deposit-request"}`,
        {
          method: "POST",
          body: JSON.stringify({ ...payload, requestId }),
        },
      );
      notify(settle ? "Payment recorded." : "Mock deposit requested");
      close();
      await reload();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save changes.",
      );
      await reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={title} subtitle={invoice.number} onClose={close}>
      <form onSubmit={submit}>
        <div className="dialog-body">
          <div className="detail-total">
            <span>{t("Balance due")}</span>
            <strong>{money(balance)}</strong>
          </div>
          {settle ? (
            <fieldset className="invoice-status-options">
              <legend>{t("Payment method")}</legend>
              {quickPaymentMethods.map((method) => (
                <label key={method}>
                  <input
                    type="radio"
                    name="method"
                    value={method}
                    required
                    disabled={busy}
                  />
                  {t(method)}
                </label>
              ))}
            </fieldset>
          ) : pending ? (
            <div className="deposit-summary">
              <strong>
                {t("Deposit amount")} · {money(pending.amount)}
              </strong>
              <Badge status="Pending" />
              <p>{pending.notes}</p>
              {pending.amount > balance && (
                <p>
                  {t("The requested deposit exceeds the remaining balance.")}
                </p>
              )}
            </div>
          ) : (
            <div className="deposit-fields">
              <Field label={t("Deposit amount")}>
                <input
                  type="number"
                  name="amount"
                  min="0.01"
                  step="0.01"
                  max={balance}
                  defaultValue={Math.min(balance, 1000)}
                  required
                />
              </Field>
              <Field label={t("Deposit description")}>
                <textarea name="description" rows={3} />
              </Field>
            </div>
          )}
          {!settle && !activeOnlineProcessor(db) && (
            <div className="inline-notice">
              <p>
                {t(
                  "Connect a payment processor to let the customer pay this deposit online.",
                )}
              </p>
              {hasAccess(session, "Settings") && (
                <Link
                  className="text-link"
                  href="/settings/?panel=payments"
                  onClick={() => setModal(null)}
                >
                  {t("Open payment provider setup")}
                </Link>
              )}
            </div>
          )}
          {error && (
            <p className="form-error" role="alert">
              {t(error)}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          {settle && hasAccess(session, "Payments") && (
            <Link
              className="button"
              href={`/payments/?invoiceId=${encodeURIComponent(invoice.id)}`}
              onClick={() => setModal(null)}
            >
              {t("Open Payments page")}
            </Link>
          )}
          {pending ? (
            <Link
              className="button primary"
              href={`/client-portal/?documentId=${encodeURIComponent(invoice.id)}`}
              onClick={() => setModal(null)}
            >
              {t("Client Portal")}
            </Link>
          ) : (
            <button
              className="button primary"
              type="submit"
              disabled={busy || !balance}
            >
              {t(settle ? "Record full payment" : "Save deposit request")}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
