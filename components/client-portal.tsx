"use client";

import { useState } from "react";
import { CreditCard, MessageSquare, Send } from "lucide-react";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import {
  canReceivePayment,
  invoiceBalanceDue,
  isDepositRequest,
  onlinePaymentFee,
  pendingDepositRequest,
} from "@/lib/payments";
import { activeOnlineProcessor } from "@/lib/payment-operations";
import { useI18n } from "./i18n-provider";
import { useWorkspace } from "./workspace-provider";
import { Badge, Field, PageHeading } from "./ui";
import { ReviewRequest } from "./review-request";
import { DocumentPreview } from "./template-preview";

export function ClientPortal() {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const query =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("documentId")
      : "";
  const params = new URLSearchParams(
    typeof window !== "undefined" ? window.location.search : "",
  );
  const selectedInspection = db.replica.records.inspections.find(
    (row) => row.id === params.get("inspectionId"),
  );
  const selectedDocument = db.invoices.find((row) => row.id === query);
  const [customer, setCustomer] = useState(
    selectedDocument?.customerId ||
      String(selectedInspection?.customerId || "") ||
      db.customers.find((row) => row.id === params.get("customerId"))?.id ||
      db.customers[0]?.id ||
      "",
  );
  const [tab, setTab] = useState(
    selectedInspection
      ? "Inspections"
      : selectedDocument?.kind === "Estimate"
        ? "Estimates"
        : "Invoices",
  );
  const [documentId, setDocumentId] = useState(query || "");
  const [signature, setSignature] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const documents = db.invoices.filter(
    (row) =>
      row.customerId === customer &&
      row.kind === (tab === "Estimates" ? "Estimate" : "Invoice"),
  );
  const selected =
    documents.find((row) => row.id === documentId) || documents[0];
  const deposit =
    selected?.kind === "Invoice" &&
    (pendingDepositRequest(db.payments, selected.id) ||
      db.payments.find(
        (row) =>
          row.invoiceId === selected.id &&
          isDepositRequest(row) &&
          row.status === "Received",
      ));
  const online =
    Boolean(activeOnlineProcessor(db)) &&
    db.replica.preferences.hidePayNow !== true;
  const depositCharge = deposit
    ? onlinePaymentFee(db.replica.preferences, deposit.amount).chargedAmount
    : 0;
  const chat = db.replica.records.chats.find(
    (row) => row.customerId === customer,
  );
  const messages = db.replica.records.messages.filter(
    (row) => row.chatId === chat?.id,
  );
  async function run(path: string, body: unknown) {
    setBusy(true);
    setError("");
    try {
      await api(path, { method: "POST", body: JSON.stringify(body) });
      await reload();
      notify("Simulation completed.");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page-enter client-portal">
      <PageHeading title="Client Portal" description="" />
      <section className="panel portal-account">
        <div>
          <strong>{db.settings.name}</strong>
          <p>{db.settings.phone}</p>
        </div>
        <Field label={t("Demo customer")}>
          <select
            value={customer}
            onChange={(event) => {
              setCustomer(event.target.value);
              setDocumentId("");
              setSignature("");
              setError("");
            }}
          >
            {db.customers.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </Field>
      </section>
      <div className="module-tabs">
        {["Invoices", "Estimates", "Inspections", "Messages"].map((value) => (
          <button
            key={value}
            className={tab === value ? "active" : ""}
            onClick={() => {
              setTab(value);
              setDocumentId("");
            }}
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
      {["Invoices", "Estimates"].includes(tab) && (
        <div className="portal-document-layout">
          <aside>
            {documents.map((row) => (
              <button
                className={`panel portal-document-card ${selected?.id === row.id ? "active" : ""}`}
                key={row.id}
                onClick={() => setDocumentId(row.id)}
              >
                <span>{row.number}</span>
                <strong>{row.title}</strong>
                <Badge status={row.status} />
                <span>
                  {money(
                    row.kind === "Estimate"
                      ? row.total
                      : invoiceBalanceDue(row),
                  )}
                </span>
              </button>
            ))}
          </aside>
          <section className="panel portal-document-content">
            {selected ? (
              <>
                {deposit && (
                  <section
                    className="portal-deposit"
                    aria-label={t("Deposit request")}
                  >
                    <div className="section-title-icon">
                      <strong>
                        {t("Deposit request")} · {money(deposit.amount)}
                      </strong>
                      <Badge status={deposit.status || "Pending"} />
                    </div>
                    <p>{deposit.notes}</p>
                    {deposit.status === "Pending" &&
                      (deposit.amount > invoiceBalanceDue(selected) ? (
                        <p>
                          {t(
                            "The requested deposit exceeds the remaining balance.",
                          )}
                        </p>
                      ) : !online ? (
                        <p>
                          {t(
                            "Online payment is unavailable. Contact the shop.",
                          )}
                        </p>
                      ) : (
                        <button
                          className="button primary"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              `/client-portal/${selected.id}/pay-deposit`,
                              {
                                customerId: customer,
                                paymentId: deposit.id,
                                expectedVersion: deposit.version || 1,
                                chargedAmount: depositCharge,
                              },
                            )
                          }
                        >
                          <CreditCard size={15} />
                          {t("Pay deposit")} · {money(depositCharge)}
                        </button>
                      ))}
                  </section>
                )}
                <div className="portal-document-actions">
                  {selected.kind === "Estimate" ? (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        void run(`/client-portal/${selected.id}/approve`, {
                          customerId: customer,
                          signature,
                        });
                      }}
                    >
                      <Field label={t("Customer Signature")}>
                        <input
                          required
                          value={signature}
                          onChange={(event) => setSignature(event.target.value)}
                        />
                      </Field>
                      <button
                        className="button primary"
                        type="submit"
                        disabled={busy || selected.status === "Approved"}
                      >
                        {t(
                          selected.status === "Approved"
                            ? "Approved"
                            : "Approve estimate",
                        )}
                      </button>
                    </form>
                  ) : (
                    canReceivePayment(selected) &&
                    db.replica.preferences.hidePayNow !== true && (
                      <button
                        className="button primary"
                        disabled={busy || !online}
                        title={t(
                          "Online payment uses the shop’s active processor.",
                        )}
                        onClick={() =>
                          void run(`/invoices/${selected.id}/payments`, {
                            amount: invoiceBalanceDue(selected),
                            method: "Online Payment",
                            requestId: `portal-${selected.id}-${selected.version || 1}-${selected.paid}`,
                          })
                        }
                      >
                        <CreditCard size={15} />
                        {t("Pay mock balance")} ·{" "}
                        {money(
                          onlinePaymentFee(
                            db.replica.preferences,
                            invoiceBalanceDue(selected),
                          ).chargedAmount,
                        )}
                      </button>
                    )
                  )}
                </div>
                <DocumentPreview
                  key={`${selected.id}-${selected.status}-${selected.paid}`}
                  target={{ kind: "Invoice", id: selected.id }}
                />
                <ReviewRequest
                  key={selected.id}
                  id={selected.id}
                  kind={selected.kind}
                  customerId={customer}
                />
              </>
            ) : (
              <p className="empty-editor">
                {t("No documents for this customer.")}
              </p>
            )}
          </section>
        </div>
      )}
      {tab === "Inspections" && (
        <div className="portal-inspections">
          {db.replica.records.inspections
            .filter((row) => row.customerId === customer)
            .map((row) => (
              <details
                className="panel"
                key={row.id}
                open={row.id === selectedInspection?.id}
              >
                <summary>
                  {String(row.number)} · {String(row.date)}{" "}
                  <Badge status={String(row.status)} />
                </summary>
                <DocumentPreview
                  target={{
                    kind: "Inspection",
                    id: row.id,
                    formType: "Inspection",
                  }}
                />
                <ReviewRequest
                  id={row.id}
                  kind="Inspection"
                  customerId={customer}
                />
              </details>
            ))}
        </div>
      )}
      {tab === "Messages" && (
        <section className="panel portal-message-panel">
          <h2>
            <MessageSquare size={18} />
            {t("Messages")}
          </h2>
          <div className="portal-message-list">
            {messages.map((row) => (
              <article
                className={
                  row.direction === "Incoming" || row.sender === "Customer"
                    ? "incoming"
                    : "outgoing"
                }
                key={row.id}
              >
                <p>{String(row.message || row.body || row.content || "")}</p>
                <small>{String(row.createdAt).slice(0, 16)}</small>
              </article>
            ))}
          </div>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const sent = await run("/client-portal/messages", {
                customerId: customer,
                message,
              });
              if (sent) setMessage("");
            }}
          >
            <input
              required
              aria-label={t("Message")}
              placeholder={t("Message")}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            <button
              className="button primary"
              disabled={busy || !message.trim()}
              type="submit"
            >
              <Send size={15} />
              {t("Send message")}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
