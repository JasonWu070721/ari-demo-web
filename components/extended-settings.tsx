"use client";

import { useState } from "react";
import Link from "next/link";
import { AccountOperationSettings } from "./account-operation-settings";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Badge, Dialog, Field } from "./ui";

export function PosSettings() {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [pair, setPair] = useState(false);
  const [provider, setProvider] = useState("Square");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [paidByClient, setPaidByClient] = useState(
    db.replica.preferences.posFeePaidByClient !== false,
  );
  const [label, setLabel] = useState(
    String(db.replica.preferences.posFeeLabel || "刷卡處理費"),
  );
  const [feeType, setFeeType] = useState(
    String(
      db.replica.preferences.posFeeType ||
        (db.replica.preferences.posFeePercent ? "Percent" : "Fixed"),
    ),
  );
  const [feeValue, setFeeValue] = useState(
    Number(
      db.replica.preferences.posFeeValue ??
        (db.replica.preferences.posFeePercent ||
          db.replica.preferences.posFeeFixed ||
          0),
    ),
  );
  const providerConnected =
    db.replica.preferences[`integration.${provider}`] === true;
  return (
    <section className="panel preference-panel">
      <div className="section-heading">
        <h2>{t("POS setup")}</h2>
        <button
          className="button primary"
          onClick={() => {
            setError("");
            setPair(true);
          }}
        >
          {t("Add New Terminal")}
        </button>
      </div>
      <div className="terminal-list">
        {db.replica.records.terminals.map((row) => (
          <article className="terminal-card" key={row.id}>
            <div>
              <strong>{String(row.name)}</strong>
              <p>
                {String(row.provider)} · {String(row.terminalId)}
              </p>
              <small>
                {t("Merchant ID")} {String(row.merchantId)}
              </small>
            </div>
            <Badge
              status={
                db.replica.preferences[`integration.${row.provider}`] === true
                  ? String(row.status)
                  : "Disconnected"
              }
            />
            {row.status === "Connected" && (
              <button
                className="button small"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await api(`/pos/${row.id}/disconnect`, { method: "POST" });
                    await reload();
                    notify("Terminal disconnected.");
                  } catch (e) {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Could not save changes.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t("Disconnect")}
              </button>
            )}
          </article>
        ))}
      </div>
      {!db.replica.records.terminals.length && (
        <p className="empty-hint">
          {t("Pair a mock terminal to accept POS payments.")}
        </p>
      )}
      <form
        method="post"
        action="/api/v1/preferences"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api("/preferences", {
              method: "PATCH",
              body: JSON.stringify({
                posFeePaidByClient: paidByClient,
                posFeeLabel: label.trim(),
                posFeeType: feeType,
                posFeeValue: feeValue,
                posFeePercent: feeType === "Percent" ? feeValue : 0,
                posFeeFixed: feeType === "Fixed" ? feeValue : 0,
              }),
            });
            await reload();
            notify("Changes saved.");
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Could not save changes.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <h3>{t("POS Processing Fees")}</h3>
        <label className="check-field">
          <input
            type="checkbox"
            checked={paidByClient}
            onChange={(event) => setPaidByClient(event.target.checked)}
          />
          {t("Pass fee to client")}
        </label>
        <div className="form-grid">
          <Field label={t("Processing Fee Label")}>
            <input
              value={label}
              required
              maxLength={80}
              onChange={(event) => setLabel(event.target.value)}
            />
          </Field>
          <Field label={t("Fee type")}>
            <select
              value={feeType}
              onChange={(event) => setFeeType(event.target.value)}
            >
              <option value="Percent">{t("Percentage")}</option>
              <option value="Fixed">{t("Fixed amount")}</option>
            </select>
          </Field>
          <Field
            label={t(
              feeType === "Percent"
                ? "Processing fee (%)"
                : "Fixed processing fee",
            )}
          >
            <input
              type="number"
              min="0"
              max={feeType === "Percent" ? 100 : undefined}
              step="0.01"
              value={feeValue}
              required
              onChange={(event) => setFeeValue(Number(event.target.value))}
            />
          </Field>
        </div>
        {!db.replica.preferences.posFeeType &&
          Number(db.replica.preferences.posFeePercent) > 0 &&
          Number(db.replica.preferences.posFeeFixed) > 0 && (
            <p className="muted">
              {t("Current POS fee")} ·{" "}
              {Number(db.replica.preferences.posFeePercent)}% +{" "}
              {money(Number(db.replica.preferences.posFeeFixed))}
            </p>
          )}
        <p className="muted">
          {t(
            paidByClient
              ? "The client pays the POS processing fee in addition to the invoice payment."
              : "The shop pays the POS processing fee from the settlement.",
          )}
        </p>
        <button className="button" disabled={busy} type="submit">
          {t("Save changes")}
        </button>
      </form>
      {error && !pair && (
        <p role="alert" className="form-error">
          {t(error)}
        </p>
      )}
      {pair && (
        <Dialog title="Connect Terminal" onClose={() => setPair(false)}>
          <form
            method="post"
            action="/api/v1/pos/pair"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError("");
              const values = Object.fromEntries(
                new FormData(event.currentTarget),
              );
              try {
                await api("/pos/pair", {
                  method: "POST",
                  body: JSON.stringify({ ...values, provider }),
                });
                await reload();
                setPair(false);
                notify("Mock terminal paired.");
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
              <Field label={t("Provider")}>
                <select
                  value={provider}
                  onChange={(event) => setProvider(event.target.value)}
                >
                  {["Square", "360Payments"].map((value) => (
                    <option key={value} value={value}>
                      {value} ·{" "}
                      {t(
                        db.replica.preferences[`integration.${value}`] === true
                          ? "Connected"
                          : "Disconnected",
                      )}
                    </option>
                  ))}
                </select>
              </Field>
              {!providerConnected && (
                <p className="form-error">
                  {t(
                    "Connect this payment provider before pairing a terminal.",
                  )}{" "}
                  <Link
                    href={`/settings/?panel=payments&provider=${encodeURIComponent(provider)}`}
                  >
                    {t("Open payment provider setup")}
                  </Link>
                </p>
              )}
              {[
                ["name", "Device Label", "櫃台刷卡機"],
                ["merchantId", "Merchant ID", "DEMO-MERCHANT-TW"],
                ["terminalId", "Terminal ID", "DEMO-COUNTER-01"],
              ].map(([name, label, value]) => (
                <Field key={name} label={t(label)}>
                  <input name={name} required defaultValue={value} />
                </Field>
              ))}
              <Field label={t("Pairing code")}>
                <input
                  name="pairingCode"
                  required
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  defaultValue="123456"
                />
              </Field>
              <p className="muted">
                {t("Use any six-digit code for this mock pairing.")}
              </p>
              {error && (
                <p role="alert" className="form-error">
                  {t(error)}
                </p>
              )}
            </div>
            <div className="dialog-footer">
              <button
                className="button"
                type="button"
                onClick={() => setPair(false)}
              >
                {t("Cancel")}
              </button>
              <button
                className="button primary"
                type="submit"
                disabled={busy || !providerConnected}
              >
                {t(busy ? "Pairing…" : "Connect Terminal")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}

const smtpProviders = [
  { name: "Gmail", host: "smtp.gmail.com", port: 587 },
  { name: "Outlook", host: "smtp.office365.com", port: 587 },
  { name: "Yahoo", host: "smtp.mail.yahoo.com", port: 465 },
  { name: "Zoho", host: "smtp.zoho.com", port: 465 },
];
export function EmailSetup() {
  const { db, reload, notify } = useWorkspace();
  const { t, dateLabel } = useI18n();
  const pref = db.replica.preferences;
  const [host, setHost] = useState(String(pref.smtpHost || ""));
  const [port, setPort] = useState(Number(pref.smtpPort || 587));
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <section className="panel preference-panel">
      <div className="section-heading">
        <h2>{t("Email Setup")}</h2>
        <Badge
          status={pref.smtpConnected ? "Mock connected" : "Disconnected"}
        />
      </div>
      <Field label={t("SMTP provider examples")}>
        <select
          defaultValue=""
          onChange={(event) => {
            const provider = smtpProviders.find(
              (row) => row.name === event.target.value,
            );
            if (provider) {
              setHost(provider.host);
              setPort(provider.port);
            }
          }}
        >
          <option value="">{t("Custom SMTP")}</option>
          {smtpProviders.map((row) => (
            <option key={row.name}>{row.name}</option>
          ))}
        </select>
      </Field>
      <form
        action="/api/v1/email/setup"
        method="post"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          const form = new FormData(event.currentTarget);
          const submitter = (event.nativeEvent as SubmitEvent)
            .submitter as HTMLButtonElement | null;
          try {
            await api("/email/setup", {
              method: "POST",
              body: JSON.stringify({
                smtpHost: host,
                smtpPort: port,
                smtpEmail: form.get("smtpEmail"),
                password,
                test: submitter?.value === "test",
              }),
            });
            setPassword("");
            await reload();
            notify(
              submitter?.value === "test"
                ? "Mock email connection verified."
                : "Changes saved.",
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
        <div className="form-grid">
          <Field label={t("SMTP host")}>
            <input
              name="smtpHost"
              value={host}
              required
              onChange={(event) => setHost(event.target.value)}
            />
          </Field>
          <Field label={t("SMTP port")}>
            <input
              name="smtpPort"
              type="number"
              min="1"
              max="65535"
              value={port}
              required
              onChange={(event) => setPort(Number(event.target.value))}
            />
          </Field>
          <Field label={t("Sender email")}>
            <input
              name="smtpEmail"
              type="email"
              defaultValue={String(pref.smtpEmail || "")}
              required
            />
          </Field>
          <Field label={t("Mock SMTP password")}>
            <input
              name="password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              required={!pref.smtpPasswordSet}
              placeholder={
                pref.smtpPasswordSet ? "••••••••" : "demo-app-password"
              }
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
        </div>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={show}
            onChange={(event) => setShow(event.target.checked)}
          />
          {t("Show password")}
        </label>
        <p className="muted">
          {t("Enter a sample password to simulate SMTP setup.")}
        </p>
        {pref.smtpVerifiedAt && (
          <p>
            {t("Last verified")} {dateLabel(String(pref.smtpVerifiedAt))}
          </p>
        )}
        {error && (
          <p role="alert" className="form-error">
            {t(error)}
          </p>
        )}
        <div className="record-actions">
          <button type="submit" className="button" value="save" disabled={busy}>
            {t("Save changes")}
          </button>
          <button
            type="submit"
            className="button primary"
            value="test"
            disabled={busy}
          >
            {t(busy ? "Testing…" : "Test mock email setup")}
          </button>
          <button
            className="button"
            type="button"
            disabled={busy || !pref.smtpPasswordSet}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await api("/email/disconnect", { method: "POST" });
                await reload();
                notify("Email disconnected.");
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Could not save changes.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {t("Disconnect")}
          </button>
        </div>
      </form>
      <details className="smtp-help">
        <summary>{t("SMTP host and port help")}</summary>
        <table>
          <thead>
            <tr>
              <th>{t("Provider")}</th>
              <th>{t("SMTP host")}</th>
              <th>{t("SMTP port")}</th>
            </tr>
          </thead>
          <tbody>
            {smtpProviders.map((row) => (
              <tr key={row.name}>
                <td>{row.name}</td>
                <td>{row.host}</td>
                <td>{row.port}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

export function AccountSettings() {
  const { db, reload, notify, setModal } = useWorkspace();
  const { t, dateLabel } = useI18n();
  const pref = db.replica.preferences;
  const [tab, setTab] = useState("Subscription");
  const [plan, setPlan] = useState(String(pref.plan || "Pro"));
  const [cycle, setCycle] = useState(String(pref.billingCycle || "Monthly"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const entries = JSON.parse(String(pref.creditHistory || "[]")) as {
    id: string;
    amount: number;
    date: string;
    source: string;
  }[];
  const monthly = plan === "Free" ? 0 : plan === "Pro" ? 599 : 999;
  return (
    <section className="panel preference-panel">
      <div className="section-heading">
        <h2>{t("Subscription & account")}</h2>
        <Badge status="Demo account" />
      </div>
      <div className="module-tabs">
        {["Subscription", "Credits", "Account management"].map((value) => (
          <button
            className={tab === value ? "active" : ""}
            key={value}
            onClick={() => setTab(value)}
          >
            {t(value)}
          </button>
        ))}
      </div>
      {tab === "Subscription" && (
        <form
          method="post"
          action="/api/v1/account/subscription"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            try {
              await api("/account/subscription", {
                method: "POST",
                body: JSON.stringify({ plan, cycle }),
              });
              await reload();
              notify("Demo plan updated.");
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Could not save changes.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <dl className="record-detail-grid">
            <div>
              <dt>{t("Current plan")}</dt>
              <dd>{String(pref.plan)}</dd>
            </div>
            <div>
              <dt>{t("Start date")}</dt>
              <dd>
                {dateLabel(String(pref.subscriptionStartedAt || db.today))}
              </dd>
            </div>
            <div>
              <dt>{t("Charge type")}</dt>
              <dd>{t("Demo subscription")}</dd>
            </div>
          </dl>
          <div className="form-grid">
            <Field label={t("Plan")}>
              <select
                value={plan}
                onChange={(event) => setPlan(event.target.value)}
              >
                {["Free", "Pro", "Pro Plus"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </Field>
            <Field label={t("Billing cycle")}>
              <select
                value={cycle}
                onChange={(event) => setCycle(event.target.value)}
              >
                {["Monthly", "Yearly"].map((value) => (
                  <option key={value} value={value}>
                    {t(value)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <p>
            {t("Sample subscription amount")}{" "}
            {money(monthly * (cycle === "Yearly" ? 10 : 1))}
          </p>
          <button className="button primary" disabled={busy} type="submit">
            {t("Update demo subscription")}
          </button>
        </form>
      )}
      {tab === "Credits" && (
        <div>
          <div className="metric-strip">
            <div>
              <small>{t("Available diagnostic credits")}</small>
              <strong>{Number(pref.diagnosticCredits ?? 25)}</strong>
            </div>
          </div>
          <div className="record-actions">
            {[25, 100, 250].map((amount) => (
              <button
                className="button"
                key={amount}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await api("/account/credits", {
                      method: "POST",
                      body: JSON.stringify({
                        amount,
                        requestId: crypto.randomUUID(),
                      }),
                    });
                    await reload();
                    notify("Mock credits added.");
                  } catch (e) {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Could not save changes.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t("Add {count} mock credits", { count: amount })}
              </button>
            ))}
          </div>
          <h3>{t("Credit history")}</h3>
          {!entries.length && (
            <p className="empty-hint">{t("No credit transactions yet.")}</p>
          )}
          {entries.map((row) => (
            <article className="transaction-history" key={row.id}>
              <strong>
                {row.amount > 0 ? "+" : ""}
                {row.amount}
              </strong>
              <span>{dateLabel(row.date)}</span>
              <p>{row.source}</p>
            </article>
          ))}
        </div>
      )}
      {tab === "Account management" && (
        <div>
          <AccountOperationSettings />
          <dl className="record-detail-grid">
            <div>
              <dt>{t("Account owner")}</dt>
              <dd>{db.settings.owner}</dd>
            </div>
            <div>
              <dt>{t("Email")}</dt>
              <dd>{db.settings.email}</dd>
            </div>
            <div>
              <dt>{t("Data location")}</dt>
              <dd>{t("This browser")}</dd>
            </div>
          </dl>
          <button
            className="button danger-outline"
            onClick={() => setModal({ type: "reset" })}
          >
            {t("Reset demo data")}
          </button>
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
    </section>
  );
}
