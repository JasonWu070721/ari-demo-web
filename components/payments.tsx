"use client";

import { PaymentEditor } from "./payment-editor";
import { PaymentDetailsFields } from "./payment-details-fields";
import { PaymentInvoiceSelector } from "./payment-invoice-selector";
import { PaymentReceipt, PaymentReceiptButton } from "./payment-receipt";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { readDateFilter } from "@/lib/workspace-navigation";
import { paymentFeePolicy, feePolicyTotal } from "@/lib/payment-operations";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { localDate, money } from "@/lib/format";
import { paymentMethods } from "@/lib/replica";
import {
  canReceivePayment,
  invoiceBalanceDue,
  netPaymentAmount,
  roundMoney,
} from "@/lib/payments";
import { hasAccess } from "@/lib/session";
import type { Payment } from "@/lib/types";
import { useSession } from "./session-provider";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { RecordGrid, type GridColumn } from "./record-grid";
import { Badge, Dialog, Field, PageHeading } from "./ui";

export function PaymentForm({
  onClose,
  initialInvoiceId,
}: {
  onClose: () => void;
  initialInvoiceId?: string;
}) {
  const router = useRouter();
  const { db, reload, notify, setModal } = useWorkspace();
  const { t } = useI18n();
  const { session } = useSession();
  const [selectorOpen, setSelectorOpen] = useState(false);
  const invoices = db.invoices.filter(canReceivePayment);
  const initialInvoice = invoices.find(
    (invoice) => invoice.id === initialInvoiceId,
  );
  const [customerId, setCustomerId] = useState(
    initialInvoice?.customerId || invoices[0]?.customerId || "",
  );
  const [multiple, setMultiple] = useState(false);
  const [allocations, setAllocations] = useState<Record<string, number>>(() =>
    initialInvoice
      ? {
          [initialInvoice.id]: roundMoney(
            initialInvoice.total - initialInvoice.paid,
          ),
        }
      : {},
  );
  const [receiptId, setReceiptId] = useState("");
  const [method, setMethod] = useState<Payment["method"]>("Cash");
  const [terminalId, setTerminalId] = useState("");
  const [received, setReceived] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [requestId] = useState(() => crypto.randomUUID());
  const selected = invoices.filter(
    (row) =>
      row.customerId === customerId && Object.hasOwn(allocations, row.id),
  );
  const total = roundMoney(
    Object.values(allocations).reduce((sum, amount) => sum + amount, 0),
  );
  const feePolicy = paymentFeePolicy(db, method, terminalId);
  const processingFee = feePolicyTotal(feePolicy, total);
  const fee = feePolicy.paidByClient ? processingFee : 0;
  if (receiptId) return <PaymentReceipt id={receiptId} onClose={onClose} />;
  return (
    <Dialog title="New payment" wide onClose={onClose}>
      <form
        method="post"
        action="/api/v1/payments/batch"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          const form = new FormData(event.currentTarget);
          if (method === "Consumer Financing") {
            const entries = Object.entries(allocations);
            if (entries.length !== 1) {
              setError("Choose one invoice for a financing application.");
              setBusy(false);
              return;
            }
            onClose();
            setModal(null);
            setBusy(false);
            router.push(
              `/financing/?invoiceId=${encodeURIComponent(entries[0][0])}&kind=Transaction&amount=${entries[0][1]}`,
            );
            return;
          }
          try {
            const payments = await api<Payment[]>("/payments/batch", {
              method: "POST",
              body: JSON.stringify({
                allocations: Object.entries(allocations).map(
                  ([invoiceId, amount]) => ({ invoiceId, amount }),
                ),
                method,
                received,
                terminalId: method === "Card" ? terminalId : "",
                createdAt: form.get("createdAt"),
                notes: form.get("notes"),
                checkNumber: form.get("checkNumber"),
                cardLast4: form.get("cardLast4"),
                cardBrand: form.get("cardBrand"),
                outcome: form.get("outcome") || "Success",
                requestId,
              }),
            });
            await reload();
            notify("Payment recorded.");
            if (hasAccess(session, "Payments", "View"))
              setReceiptId(payments[0].receiptId || payments[0].id);
            else onClose();
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Could not save changes.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dialog-body">
          <div className="form-grid">
            <Field label={t("Customer")}>
              <select
                name="customerId"
                value={customerId}
                required
                onChange={(event) => {
                  setCustomerId(event.target.value);
                  setAllocations({});
                }}
              >
                <option value="">{t("Select…")}</option>
                {db.customers
                  .filter((customer) =>
                    invoices.some((row) => row.customerId === customer.id),
                  )
                  .map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                    </option>
                  ))}
              </select>
            </Field>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={multiple}
                onChange={(event) => {
                  setMultiple(event.target.checked);
                  setAllocations({});
                }}
              />
              {t("Multiple invoices")}
            </label>
          </div>
          <div className="directory-filters">
            <button
              className="button"
              type="button"
              disabled={!customerId}
              onClick={() => setSelectorOpen(true)}
            >
              {t("Select invoices")}
            </button>
            <span>
              {t("Selected invoices")} {selected.length}
            </span>
          </div>
          <div className="payment-allocation-list">
            {selected.map((invoice) => (
              <div className="payment-allocation-row" key={invoice.id}>
                <div>
                  <strong>{invoice.number}</strong>
                  <span>
                    {" "}
                    · {t("Balance due")} {money(invoice.total - invoice.paid)}
                  </span>
                </div>
                <Field label={t("Paid amount")}>
                  <input
                    aria-label={`${invoice.number} ${t("Paid amount")}`}
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={roundMoney(invoice.total - invoice.paid)}
                    required
                    value={allocations[invoice.id]}
                    onChange={(event) =>
                      setAllocations({
                        ...allocations,
                        [invoice.id]: Number(event.target.value),
                      })
                    }
                  />
                </Field>
                <button
                  className="button small"
                  type="button"
                  onClick={() =>
                    setAllocations((previous) =>
                      Object.fromEntries(
                        Object.entries(previous).filter(
                          ([id]) => id !== invoice.id,
                        ),
                      ),
                    )
                  }
                >
                  {t("Remove")}
                </button>
              </div>
            ))}
            {!selected.length && (
              <p className="empty-hint">
                {t("Choose invoices to allocate this payment.")}
              </p>
            )}
          </div>
          <div className="form-grid">
            <Field label={t("Payment method")}>
              <select
                name="method"
                value={method}
                onChange={(event) => {
                  setMethod(event.target.value as Payment["method"]);
                  setTerminalId("");
                }}
              >
                {paymentMethods
                  .filter(
                    (value) =>
                      value !== "Credit card" && value !== "Bank transfer",
                  )
                  .map((value) => (
                    <option key={value} value={value}>
                      {t(value)}
                    </option>
                  ))}
              </select>
            </Field>
            <PaymentDetailsFields method={method} />
            <Field label={t("Pay date")}>
              <input
                name="createdAt"
                type="date"
                required
                defaultValue={localDate()}
              />
            </Field>
            <label className="checkbox-label">
              <input
                type="checkbox"
                name="received"
                checked={received}
                onChange={(event) => {
                  setReceived(event.target.checked);
                  if (!event.target.checked) setTerminalId("");
                }}
              />
              {t("Mark as payment Received")}
            </label>
            {method === "Card" && received && (
              <Field label={t("POS terminal")}>
                <select
                  name="terminalId"
                  value={terminalId}
                  onChange={(event) => setTerminalId(event.target.value)}
                >
                  <option value="">{t("Manual card payment")}</option>
                  {db.replica.records.terminals
                    .filter(
                      (row) =>
                        row.status === "Connected" &&
                        db.replica.preferences[
                          `integration.${row.provider}`
                        ] === true,
                    )
                    .map((row) => (
                      <option key={row.id} value={row.id}>
                        {String(row.name)} · {String(row.provider)}
                      </option>
                    ))}
                </select>
              </Field>
            )}
            {terminalId && (
              <Field label={t("Mock transaction outcome")}>
                <select name="outcome">
                  {["Success", "Declined", "Cancelled"].map((value) => (
                    <option key={value} value={value}>
                      {t(value)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <div className="full-width">
              <Field label={t("Notes")}>
                <textarea name="notes" rows={2} />
              </Field>
            </div>
          </div>
          <dl className="record-detail-grid">
            <div>
              <dt>{t("Invoice payment")}</dt>
              <dd>{money(total)}</dd>
            </div>
            <div>
              <dt>{feePolicy.label || t("Processing fee")}</dt>
              <dd>{money(processingFee)}</dd>
            </div>
            <div>
              <dt>{t("Total charged")}</dt>
              <dd>{money(total + fee)}</dd>
            </div>
          </dl>
          {error && (
            <p className="form-error" role="alert">
              {t(error)}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          <button type="button" className="button" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button
            className="button primary"
            type="submit"
            disabled={busy || !Object.keys(allocations).length}
          >
            {t(
              busy
                ? "Saving…"
                : method === "Consumer Financing"
                  ? "Continue financing application"
                  : "Record payment",
            )}{" "}
            · {money(total + fee)}
          </button>
        </div>
      </form>
      {selectorOpen && (
        <PaymentInvoiceSelector
          customerId={customerId}
          multiple={multiple}
          allocations={allocations}
          onSelect={setAllocations}
          onClose={() => setSelectorOpen(false)}
        />
      )}
    </Dialog>
  );
}

function PaymentTransaction({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const { db, reload, notify, inspect } = useWorkspace();
  const { session } = useSession();
  const { t, dateLabel } = useI18n();
  const payment = db.payments.find((row) => row.id === id)!;
  const [editing, setEditing] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const [outcome, setOutcome] = useState("Success");
  const [terminalId, setTerminalId] = useState("");
  const actionRequests = useRef<Record<string, string>>({});
  const [action, setAction] = useState(
    payment.status === "Pending" ? "Void" : "Refund",
  );
  const [amount, setAmount] = useState(netPaymentAmount(payment));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const active = !["Refunded", "Voided"].includes(payment.status || "");
  async function runAction(action: string) {
    setBusy(true);
    setError("");
    setActionMessage("");
    const key = `${action}:${outcome}:${terminalId}`;
    const requestId = (actionRequests.current[key] ||= crypto.randomUUID());
    try {
      const result = await api<{
        payment: Payment;
        message: string;
        transactionStatus?: string;
      }>(`/payments/${id}/actions`, {
        method: "POST",
        body: JSON.stringify({
          action,
          outcome,
          requestId,
          expectedVersion: payment.version || 1,
          terminalId: action === "process-pos" ? terminalId : undefined,
        }),
      });
      await reload();
      setActionMessage(
        `${t(result.message)}${result.transactionStatus ? ` · ${t(result.transactionStatus)}` : ""}`,
      );
      delete actionRequests.current[key];
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="Payment transaction" onClose={onClose}>
      <div className="dialog-body">
        <Badge status={payment.status || "Received"} />
        <dl className="record-detail-grid">
          {[
            ["Transaction ID", payment.transactionId || payment.id],
            [
              "Invoice",
              db.invoices.find((row) => row.id === payment.invoiceId)?.number,
            ],
            ["Amount", money(payment.amount)],
            [
              payment.feePolicy?.label || "Processing fee",
              money(payment.processingFee || 0),
            ],
            ["Refunded amount", money(payment.refundedAmount || 0)],
            ["Net received", money(netPaymentAmount(payment))],
            ["Method", t(payment.method)],
            ["Provider", t(payment.provider || "Manual")],
            ["Pay date", dateLabel(payment.createdAt)],
            ["Check number", payment.checkNumber || "—"],
            [
              "Card last four digits",
              payment.cardLast4
                ? `${payment.cardBrand || ""} · ${payment.cardLast4}`
                : "—",
            ],
            ["Notes", payment.notes || "—"],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{t(label || "")}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <button
          className="button small"
          onClick={() => inspect("invoice", payment.invoiceId)}
        >
          {t("View invoice")}
        </button>
        <PaymentReceiptButton id={payment.id} />
        {hasAccess(session, "Payments", "Edit") && (
          <div className="directory-filters">
            <button
              className="button small"
              type="button"
              disabled={busy}
              onClick={() => setEditing(true)}
            >
              {t("Edit payment")}
            </button>
            <button
              className="button small"
              type="button"
              disabled={busy}
              onClick={() => void runAction("check-status")}
            >
              {t("Check Transaction Status")}
            </button>
            <button
              className="button small"
              type="button"
              disabled={busy}
              onClick={() => void runAction("quickbooks")}
            >
              {t("Send to QuickBooks")}
            </button>
            <button
              className="button small"
              type="button"
              disabled={busy}
              onClick={() => void runAction("sms")}
            >
              {t("Send mock SMS")}
            </button>
            {["Online Payment", "Card"].includes(payment.method) &&
              payment.status === "Pending" && (
                <>
                  {payment.method === "Card" && (
                    <>
                      <Field label={t("POS terminal")}>
                        <select
                          value={terminalId}
                          onChange={(event) =>
                            setTerminalId(event.target.value)
                          }
                        >
                          <option value="">{t("Select a POS terminal")}</option>
                          {db.replica.records.terminals
                            .filter(
                              (terminal) => terminal.status === "Connected",
                            )
                            .map((terminal) => (
                              <option key={terminal.id} value={terminal.id}>
                                {terminal.name} · {terminal.provider}
                              </option>
                            ))}
                        </select>
                      </Field>
                      <Link href="/settings/?panel=pos">
                        {t("POS settings")}
                      </Link>
                    </>
                  )}
                  <Field label={t("Mock transaction outcome")}>
                    <select
                      value={outcome}
                      onChange={(event) => setOutcome(event.target.value)}
                    >
                      {["Success", "Declined", "Cancelled"].map((value) => (
                        <option key={value} value={value}>
                          {t(value)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <button
                    className="button primary"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        payment.method === "Card"
                          ? "process-pos"
                          : "process-online",
                      )
                    }
                  >
                    {t(
                      payment.method === "Card"
                        ? "Run on POS Terminal"
                        : "Process Online",
                    )}
                  </button>
                </>
              )}
          </div>
        )}
        {actionMessage && <p role="status">{actionMessage}</p>}
        {error && (
          <p role="alert" className="form-error">
            {t(error)}
          </p>
        )}

        {payment.voidReason && <p>{payment.voidReason}</p>}
        {payment.refunds?.map((row) => (
          <article className="transaction-history" key={row.id}>
            <strong>{money(row.amount)}</strong>
            <span>{dateLabel(row.createdAt)}</span>
            <p>{row.reason}</p>
          </article>
        ))}
        {active && hasAccess(session, "Payments", "Edit") && (
          <form
            action={`/api/v1/payments/${id}/transaction`}
            method="post"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError("");
              const form = new FormData(event.currentTarget);
              try {
                await api(`/payments/${id}/transaction`, {
                  method: "POST",
                  body: JSON.stringify({
                    action,
                    amount,
                    reason: form.get("reason"),
                    requestId,
                  }),
                });
                await reload();
                setRequestId(crypto.randomUUID());
                notify(
                  action === "Void" ? "Payment voided." : "Payment refunded.",
                );
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Could not save changes.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label={t("Action")}>
              <select
                name="action"
                value={action}
                onChange={(event) => setAction(event.target.value)}
              >
                <option value="Refund" disabled={payment.status === "Pending"}>
                  {t("Refund")}
                </option>
                <option
                  value="Void"
                  disabled={(payment.refundedAmount || 0) > 0}
                >
                  {t("Void")}
                </option>
              </select>
            </Field>
            {action === "Refund" && (
              <Field label={t("Refund amount")}>
                <input
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={netPaymentAmount(payment)}
                  value={amount}
                  required
                  onChange={(event) => setAmount(Number(event.target.value))}
                />
              </Field>
            )}
            <Field label={t("Reason")}>
              <textarea name="reason" required rows={2} />
            </Field>
            <button
              className="button danger-outline"
              type="submit"
              disabled={
                busy || (action === "Refund" && payment.status === "Pending")
              }
            >
              {t(busy ? "Saving…" : "Confirm transaction action")}
            </button>
          </form>
        )}
      </div>
      {editing && (
        <PaymentEditor payment={payment} onClose={() => setEditing(false)} />
      )}
    </Dialog>
  );
}

export function Payments() {
  return (
    <Suspense>
      <PaymentsQuery />
    </Suspense>
  );
}
function PaymentsQuery() {
  const query = useSearchParams();
  const filter = readDateFilter(query);
  return (
    <PaymentsContent
      key={query.toString()}
      initialFilter={filter}
      initialPaymentId={query.get("paymentId") || ""}
      initialInvoiceId={query.get("invoiceId") || ""}
    />
  );
}
function PaymentsContent({
  initialFilter,
  initialPaymentId,
  initialInvoiceId,
}: {
  initialFilter: ReturnType<typeof readDateFilter>;
  initialPaymentId: string;
  initialInvoiceId: string;
}) {
  const { db, reload, notify } = useWorkspace();
  const { session } = useSession();
  const { t } = useI18n();
  const [formInvoiceId, setFormInvoiceId] = useState<string | undefined>(() =>
    !initialPaymentId &&
    hasAccess(session, "Payments", "Create") &&
    db.invoices.some(
      (row) => row.id === initialInvoiceId && canReceivePayment(row),
    )
      ? initialInvoiceId
      : undefined,
  );
  const [transactionId, setTransactionId] = useState(initialPaymentId);
  const [editId, setEditId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const columns: GridColumn<Payment>[] = [
    { key: "date", label: "Date", value: (row) => row.createdAt, kind: "date" },
    {
      key: "customer",
      label: "Customer",
      value: (row) =>
        db.customers.find(
          (customer) =>
            customer.id ===
            db.invoices.find((invoice) => invoice.id === row.invoiceId)
              ?.customerId,
        )?.name || "",
    },
    {
      key: "invoice",
      label: "Invoice",
      value: (row) =>
        db.invoices.find((invoice) => invoice.id === row.invoiceId)?.number ||
        "",
    },
    { key: "method", label: "Method", value: (row) => t(row.method) },
    {
      key: "status",
      label: "Status",
      value: (row) => row.status || "Received",
      kind: "status",
    },
    {
      key: "amount",
      label: "Amount",
      value: (row) => row.amount,
      kind: "money",
    },
    {
      key: "net",
      label: "Net received",
      value: netPaymentAmount,
      kind: "money",
    },
    { key: "notes", label: "Notes", value: (row) => row.notes || "" },
  ];
  return (
    <div className="page-enter">
      <PageHeading title="Payments" description="">
        <Link className="button" href="/settings/?panel=pos">
          {t("POS settings")}
        </Link>
        <Link className="button" href="/settings/?panel=payments">
          {t("Payment settings")}
        </Link>
        {hasAccess(session, "Payments", "Create") && (
          <button
            className="button primary"
            onClick={() => setFormInvoiceId("")}
          >
            <Plus size={16} />
            {t("New payment")}
          </button>
        )}
      </PageHeading>
      <div className="metric-strip">
        <div>
          <small>{t("Received")}</small>
          <strong>
            {money(
              db.payments.reduce((sum, row) => sum + netPaymentAmount(row), 0),
            )}
          </strong>
        </div>
        <div>
          <small>{t("Pending")}</small>
          <strong>
            {money(
              db.payments
                .filter((row) => row.status === "Pending")
                .reduce((sum, row) => sum + row.amount, 0),
            )}
          </strong>
        </div>
        <div>
          <small>{t("Balance due")}</small>
          <strong>
            {money(
              db.invoices
                .filter((row) => row.kind === "Invoice")
                .reduce((sum, row) => sum + invoiceBalanceDue(row), 0),
            )}
          </strong>
        </div>
      </div>
      {error && (
        <p role="alert" className="form-error">
          {t(error)}
        </p>
      )}
      <RecordGrid
        id="payments"
        initialInterval={initialFilter.interval}
        initialFrom={initialFilter.from}
        initialTo={initialFilter.to}
        title="Payments"
        quickBooksResource="payments"
        onEdit={
          hasAccess(session, "Payments", "Edit")
            ? (row) => setEditId(row.id)
            : undefined
        }
        rows={db.payments}
        columns={columns}
        dateValue={(row) => row.createdAt}
        deleteResource={
          hasAccess(session, "Payments", "Delete") ? "payments" : undefined
        }
        onOpen={(row) => setTransactionId(row.id)}
        actions={(row) =>
          row.status === "Pending" && hasAccess(session, "Payments", "Edit") ? (
            <button
              className="button small"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await api(`/payments/${row.id}/receive`, { method: "POST" });
                  await reload();
                  notify("Payment recorded.");
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "Could not save changes.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("Mark received")}
            </button>
          ) : null
        }
      />
      {formInvoiceId !== undefined && (
        <PaymentForm
          initialInvoiceId={formInvoiceId}
          onClose={() => setFormInvoiceId(undefined)}
        />
      )}
      {editId && db.payments.some((row) => row.id === editId) && (
        <PaymentEditor
          key={editId}
          payment={db.payments.find((row) => row.id === editId)!}
          onClose={() => setEditId("")}
        />
      )}
      {transactionId && db.payments.some((row) => row.id === transactionId) && (
        <PaymentTransaction
          key={transactionId}
          id={transactionId}
          onClose={() => setTransactionId("")}
        />
      )}
    </div>
  );
}
