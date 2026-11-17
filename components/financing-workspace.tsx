"use client";

import Link from "next/link";
import { Suspense, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, RefreshCw, Send } from "lucide-react";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { canReceivePayment, netPaymentAmount } from "@/lib/payments";
import type { DemoRecord } from "@/lib/replica";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Badge, Dialog, Field, PageHeading } from "./ui";
import { RecordGrid, type GridColumn } from "./record-grid";

function ApplicationForm({
  kind,
  invoiceId: initialInvoice = "",
  amount: initialAmount,
  record,
  onClose,
}: {
  kind: string;
  invoiceId?: string;
  amount?: number;
  record?: DemoRecord;
  onClose: () => void;
}) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const merchant = db.replica.merchant!;
  const openedVersion = useRef(record?.version);
  const invoice = db.invoices.find(
    (row) => row.id === initialInvoice || row.id === record?.invoiceId,
  );
  const [customerId, setCustomerId] = useState(
    String(
      record?.customerId || invoice?.customerId || db.customers[0]?.id || "",
    ),
  );
  const [invoiceId, setInvoiceId] = useState(
    String(record?.invoiceId || invoice?.id || ""),
  );
  const [amount, setAmount] = useState(
    Number(
      record?.amount ||
        initialAmount ||
        (invoice ? invoice.total - invoice.paid : merchant.minimum),
    ),
  );
  const [phone, setPhone] = useState(
    String(
      record?.phone ||
        db.customers.find((row) => row.id === customerId)?.phone ||
        "",
    ),
  );
  const [term, setTerm] = useState(Number(record?.termMonths || 12));
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [requestId] = useState(() => crypto.randomUUID());
  const documents = db.invoices.filter(
    (row) =>
      row.customerId === customerId &&
      (kind !== "Transaction" || canReceivePayment(row)),
  );
  return (
    <Dialog
      title={
        record
          ? "Edit financing draft"
          : kind === "Transaction"
            ? "New financing transaction"
            : "New pre-qualification"
      }
      onClose={onClose}
    >
      <form
        method="post"
        action="/api/v1/financing/applications"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          const form = new FormData(event.currentTarget);
          try {
            await api(
              `/financing/applications${record ? `/${record.id}` : ""}`,
              {
                method: record ? "PATCH" : "POST",
                body: JSON.stringify({
                  kind,
                  customerId,
                  invoiceId,
                  amount,
                  phone,
                  termMonths: term,
                  notes: form.get("notes"),
                  requestId,
                  expectedVersion: openedVersion.current,
                }),
              },
            );
            await reload();
            notify("Financing draft saved.");
            onClose();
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
          <Field label={t("Customer")}>
            <select
              required
              disabled={Boolean(record)}
              value={customerId}
              onChange={(event) => {
                setCustomerId(event.target.value);
                setInvoiceId("");
                setPhone(
                  db.customers.find((row) => row.id === event.target.value)
                    ?.phone || "",
                );
              }}
            >
              {db.customers.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label={t(
              kind === "Transaction"
                ? "Invoice"
                : "Estimate / invoice (optional)",
            )}
          >
            <select
              required={kind === "Transaction"}
              disabled={Boolean(record)}
              value={invoiceId}
              onChange={(event) => {
                setInvoiceId(event.target.value);
                const invoice = documents.find(
                  (row) => row.id === event.target.value,
                );
                if (invoice) setAmount(invoice.total - invoice.paid);
              }}
            >
              <option value="">{t("Select…")}</option>
              {documents.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.number} · {money(row.total - row.paid)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Requested amount")}>
            <input
              required
              type="number"
              min={Number(record?.minimum || merchant.minimum)}
              max={Number(record?.maximum || merchant.maximum)}
              step="0.01"
              value={amount}
              onChange={(event) => setAmount(Number(event.target.value))}
            />
          </Field>
          <p className="muted">
            {t("Sample financing limits")}{" "}
            {money(Number(record?.minimum || merchant.minimum))} –{" "}
            {money(Number(record?.maximum || merchant.maximum))}
          </p>
          <Field label={t("Customer phone")}>
            <input
              required
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </Field>
          <Field label={t("Sample term")}>
            <select
              value={term}
              onChange={(event) => setTerm(Number(event.target.value))}
            >
              {[3, 6, 12].map((value) => (
                <option key={value} value={value}>
                  {t("{count} months", { count: value })}
                </option>
              ))}
            </select>
          </Field>
          <p>
            {t("Mock monthly installment")}{" "}
            {money(Math.round((amount / term) * 100) / 100)}
          </p>
          <Field label={t("Notes")}>
            <textarea
              name="notes"
              rows={3}
              defaultValue={String(
                record?.notes || "維修費用分期付款示範申請。",
              )}
            />
          </Field>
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
            {t("Save draft")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
function ApplicationDetail({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const { db, reload, notify, inspect } = useWorkspace();
  const { t, dateLabel } = useI18n();
  const [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const row = db.replica.records.financing.find((row) => row.id === id)!;
  const payment = db.payments.find((payment) => payment.id === row.paymentId);
  let history: { date: string; label: string }[] = [];
  try {
    history = JSON.parse(String(row.history || "[]"));
  } catch {
    /* Legacy records can be displayed without a timeline. */
  }
  async function action(value: string) {
    setBusy(true);
    setError("");
    try {
      await api(`/financing/applications/${id}/actions`, {
        method: "POST",
        body: JSON.stringify({
          action: value,
          expectedVersion: row.version,
          requestId: crypto.randomUUID(),
        }),
      });
      await reload();
      notify("Mock financing updated.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update financing.");
      await reload();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title="Financing application" wide onClose={onClose}>
      <div className="dialog-body">
        <Badge status={String(row.status)} />
        <dl className="record-detail-grid">
          {[
            [
              "Customer",
              db.customers.find((customer) => customer.id === row.customerId)
                ?.name,
            ],
            ["Type", t(String(row.kind))],
            ["Requested amount", money(Number(row.amount))],
            ["Phone", row.phone],
            [
              "Document",
              db.invoices.find((invoice) => invoice.id === row.invoiceId)
                ?.number || "—",
            ],
            [
              "Sample term",
              t("{count} months", { count: Number(row.termMonths || 12) }),
            ],
            [
              "Mock monthly installment",
              money(
                Math.round(
                  (Number(row.amount) / Number(row.termMonths || 12)) * 100,
                ) / 100,
              ),
            ],
            ["Created Date", dateLabel(row.createdAt)],
            ...(row.paymentId
              ? [
                  [
                    "Payment status",
                    payment
                      ? t(payment.status || "Received")
                      : t("The linked record is unavailable."),
                  ],
                  [
                    "Net received",
                    money(payment ? netPaymentAmount(payment) : 0),
                  ],
                  ["Refunded amount", money(payment?.refundedAmount || 0)],
                ]
              : []),
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt>{t(String(label))}</dt>
              <dd>{String(value || "—")}</dd>
            </div>
          ))}
        </dl>
        <p>{String(row.notes || "")}</p>
        <div className="record-actions">
          {row.status === "Draft" && (
            <>
              <button className="button" onClick={() => setEditing(true)}>
                {t("Edit draft")}
              </button>
              <button
                className="button primary"
                disabled={busy}
                onClick={() => void action("send")}
              >
                <Send size={15} />
                {t("Send Application")}
              </button>
            </>
          )}
          {row.status === "Pending" && (
            <>
              <button
                className="button primary"
                disabled={busy}
                onClick={() => void action("approve")}
              >
                {t("Simulate approval")}
              </button>
              <button
                className="button danger-outline"
                disabled={busy}
                onClick={() => void action("decline")}
              >
                {t("Simulate decline")}
              </button>
            </>
          )}
          {!["Funded", "Cancelled"].includes(String(row.status)) && (
            <button
              className="button"
              disabled={busy}
              onClick={() => void action("cancel")}
            >
              {t("Cancel application")}
            </button>
          )}
          {row.invoiceId && (
            <button
              className="button"
              onClick={() => inspect("invoice", String(row.invoiceId))}
            >
              {t("View document")}
            </button>
          )}
          {row.paymentId && (
            <Link
              className="button"
              href={`/payments/?paymentId=${encodeURIComponent(String(row.paymentId))}`}
            >
              {t("View financing payment")}
            </Link>
          )}
        </div>
        {error && (
          <p role="alert" className="form-error">
            {t(error)}
          </p>
        )}
        <h3>{t("Application timeline")}</h3>
        {history.map((entry, index) => (
          <article
            className="transaction-history"
            key={`${entry.date}-${index}`}
          >
            <strong>{entry.label}</strong>
            <p>{dateLabel(entry.date)}</p>
          </article>
        ))}
      </div>
      {editing && (
        <ApplicationForm
          record={row}
          kind={String(row.kind)}
          onClose={() => setEditing(false)}
        />
      )}
    </Dialog>
  );
}
function FinancingContent() {
  const { db, reload } = useWorkspace();
  const { t } = useI18n();
  const params = useSearchParams();
  const merchant = db.replica.merchant!;
  const requestedDocument = db.invoices.find(
    (row) => row.id === params.get("invoiceId"),
  );
  const [view, setView] = useState(
      requestedDocument ? "Client dashboard" : "Setup",
    ),
    [tab, setTab] = useState(
      requestedDocument?.kind === "Invoice"
        ? "Transactions"
        : "Pre-Qualifications",
    );
  const [onlyJob, setOnlyJob] = useState(false),
    [jobId, setJobId] = useState(requestedDocument?.workOrderId || "");
  const [creating, setCreating] = useState(Boolean(requestedDocument)),
    [detail, setDetail] = useState("");
  const [outcome, setOutcome] = useState("Approved"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function signup(action: string) {
    setBusy(true);
    setError("");
    try {
      await api(`/financing/merchant/${action}`, {
        method: "POST",
        body: JSON.stringify({ expectedVersion: merchant.version, outcome }),
      });
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
      await reload();
    } finally {
      setBusy(false);
    }
  }
  const rows = db.replica.records.financing.filter(
    (row) =>
      (row.kind === "Transaction"
        ? tab === "Transactions"
        : tab === "Pre-Qualifications") &&
      (!onlyJob || row.workOrderId === jobId),
  );
  const columns: GridColumn<DemoRecord>[] = [
    {
      key: "customer",
      label: "Customer",
      value: (row) =>
        db.customers.find((customer) => customer.id === row.customerId)?.name ||
        "",
    },
    {
      key: "createdAt",
      label: "Created",
      value: (row) => row.createdAt,
      kind: "date",
    },
    {
      key: "jobId",
      label: "Job ID",
      value: (row) =>
        db.workOrders.find((order) => order.id === row.workOrderId)?.number ||
        "—",
    },
    {
      key: "status",
      label: "Status",
      value: (row) => String(row.status),
      kind: "status",
    },
    {
      key: "amount",
      label: "Amount",
      value: (row) => Number(row.amount),
      kind: "money",
    },
    {
      key: "minimum",
      label: "Minimum amount",
      value: (row) => Number(row.minimum),
      kind: "money",
    },
    {
      key: "maximum",
      label: "Maximum amount",
      value: (row) => Number(row.maximum),
      kind: "money",
    },
    {
      key: "enabled",
      label: "Transactions enabled",
      value: (row) => Boolean(row.transactionsEnabled),
    },
  ];
  return (
    <div className="page-enter">
      <PageHeading title="Financing" description="">
        <button className="button" onClick={() => void reload()}>
          <RefreshCw size={15} />
          {t("Refresh")}
        </button>
        <button className="button primary" onClick={() => setCreating(true)}>
          <Plus size={15} />
          {t(
            tab === "Transactions"
              ? "New financing transaction"
              : "New pre-qualification",
          )}
        </button>
      </PageHeading>
      <div className="module-tabs">
        {["Setup", "Client dashboard"].map((value) => (
          <button
            key={value}
            aria-pressed={view === value}
            className={view === value ? "active" : ""}
            onClick={() => setView(value)}
          >
            {t(value)}
          </button>
        ))}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      {view === "Setup" ? (
        <section className="panel financing-setup">
          <div className="section-heading">
            <h2>Wisetack · {t("Consumer Financing")}</h2>
            <Badge status={merchant.status} />
          </div>
          <p>
            {t(
              "Follow the mock signup steps, refresh the review result, then send a client application.",
            )}
          </p>
          <dl className="record-detail-grid">
            <div>
              <dt>{t("Merchant ID")}</dt>
              <dd>{merchant.merchantId}</dd>
            </div>
            <div>
              <dt>{t("Sample financing limits")}</dt>
              <dd>
                {money(merchant.minimum)} – {money(merchant.maximum)}
              </dd>
            </div>
            <div>
              <dt>{t("Transactions enabled")}</dt>
              <dd>{t(merchant.transactionsEnabled ? "Yes" : "No")}</dd>
            </div>
          </dl>
          <div className="record-actions">
            {["Not started", "Declined"].includes(merchant.status) && (
              <button
                className="button primary"
                disabled={busy}
                onClick={() => void signup("start")}
              >
                {t("Signup Now")}
              </button>
            )}
            {["Signup initiated", "Merchant received"].includes(
              merchant.status,
            ) && (
              <button
                className="button primary"
                disabled={busy}
                onClick={() => void signup("continue")}
              >
                {t("Continue Application process")}
              </button>
            )}
            {merchant.status === "Under review" && (
              <>
                <Field label={t("Mock review result")}>
                  <select
                    value={outcome}
                    onChange={(event) => setOutcome(event.target.value)}
                  >
                    <option value="Approved">{t("Approved")}</option>
                    <option value="Declined">{t("Declined")}</option>
                  </select>
                </Field>
                <button
                  className="button primary"
                  disabled={busy}
                  onClick={() => void signup("review")}
                >
                  {t("Refresh Status")}
                </button>
              </>
            )}
            {merchant.status === "Approved" && (
              <button
                className="button primary"
                onClick={() => setView("Client dashboard")}
              >
                {t("Open client dashboard")}
              </button>
            )}
          </div>
          <ol className="financing-steps">
            <li>{t("Estimates can start a pre-qualification application.")}</li>
            <li>
              {t(
                "Invoices and Consumer Financing payments can start a financing transaction.",
              )}
            </li>
            <li>
              {t(
                "A mock funded transaction records a payment and updates the invoice balance.",
              )}
            </li>
          </ol>
        </section>
      ) : (
        <>
          <div className="financing-dashboard-controls">
            <div className="module-tabs">
              {["Pre-Qualifications", "Transactions"].map((value) => (
                <button
                  key={value}
                  className={tab === value ? "active" : ""}
                  onClick={() => setTab(value)}
                >
                  {t(value)}
                </button>
              ))}
            </div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={onlyJob}
                onChange={(event) => setOnlyJob(event.target.checked)}
              />
              {t("Show this Job Only")}
            </label>
            {onlyJob && (
              <select
                aria-label={t("Job Card")}
                value={jobId}
                onChange={(event) => setJobId(event.target.value)}
              >
                <option value="">{t("Select…")}</option>
                {db.workOrders.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.number} · {row.title}
                  </option>
                ))}
              </select>
            )}
          </div>
          <RecordGrid
            id={`financing-${tab}`}
            title={tab}
            rows={rows}
            columns={columns}
            dateValue={(row) => row.createdAt}
            onOpen={(row) => setDetail(row.id)}
          />
        </>
      )}
      {creating && (
        <ApplicationForm
          kind={tab === "Transactions" ? "Transaction" : "Prequalification"}
          invoiceId={requestedDocument?.id}
          amount={
            params.get("amount") ? Number(params.get("amount")) : undefined
          }
          onClose={() => setCreating(false)}
        />
      )}
      {detail && (
        <ApplicationDetail id={detail} onClose={() => setDetail("")} />
      )}
    </div>
  );
}
function FinancingQuery() {
  const params = useSearchParams();
  return <FinancingContent key={params.toString()} />;
}
export function FinancingWorkspace() {
  return (
    <Suspense fallback={null}>
      <FinancingQuery />
    </Suspense>
  );
}
