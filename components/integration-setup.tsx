"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Badge, Dialog, Field } from "./ui";

const providerFields: Record<string, [string, string][]> = {
  Stripe: [
    ["publishableKey", "Publishable key"],
    ["secretKey", "Secret key"],
    ["accountId", "Account ID"],
  ],
  Square: [
    ["applicationId", "Application ID"],
    ["accessToken", "Access token"],
    ["locationId", "Location ID"],
  ],
  PayPal: [
    ["clientId", "Client ID"],
    ["secretKey", "Secret key"],
    ["merchantId", "Merchant ID"],
  ],
  "360Payments": [
    ["merchantId", "Merchant ID"],
    ["terminalId", "Terminal ID"],
    ["accessToken", "Access token"],
  ],
  Helcim: [
    ["accountId", "Account ID"],
    ["accessToken", "API token"],
  ],
  Wisetack: [
    ["merchantId", "Merchant ID"],
    ["accountId", "Account ID"],
  ],
  QuickBooks: [
    ["companyId", "Company ID"],
    ["accountId", "Account ID"],
  ],
  PartsTech: [
    ["username", "Username"],
    ["apiKey", "API key"],
    ["shopId", "Shop ID"],
  ],
  Nexpart: [
    ["username", "Username"],
    ["password", "Password"],
    ["supplierId", "Supplier ID"],
  ],
  ProDemand: [
    ["username", "Username"],
    ["password", "Password"],
    ["accountId", "Account ID"],
  ],
  CarMD: [
    ["clientId", "Client ID"],
    ["apiKey", "API key"],
  ],
};

export function IntegrationSetup({
  provider,
  onClose,
}: {
  provider: string;
  onClose: () => void;
}) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const existing = String(
    db.replica.preferences[`integrationConfig.${provider}`] || "",
  );
  const [values, setValues] = useState<Record<string, string>>(() => {
    try {
      if (existing) return JSON.parse(existing);
    } catch {
      /* Use the seeded demo account. */
    }
    return {
      accountName: "台北匠心汽車示範帳戶",
      country: "Taiwan",
      currency: "TWD",
      environment: "Sandbox",
      ...Object.fromEntries(
        (providerFields[provider] || []).map(([key]) => [
          key,
          `DEMO-${provider.toUpperCase()}-${key.toUpperCase()}-001`,
        ]),
      ),
    };
  });
  const [scopes, setScopes] = useState<string[]>(() => {
    try {
      return JSON.parse(
        String(db.replica.preferences[`integrationScopes.${provider}`] || "[]"),
      );
    } catch {
      return [];
    }
  });
  const [status, setStatus] = useState(
    db.replica.preferences[`integration.${provider}`]
      ? "Mock connected"
      : "Disconnected",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function action(mode: "save" | "test" | "connect") {
    setBusy(true);
    setError("");
    try {
      await api(`/integration-setup/${provider}`, {
        method: "POST",
        body: JSON.stringify({ values, scopes, action: mode }),
      });
      await reload();
      setStatus(
        mode === "connect"
          ? "Mock connected"
          : mode === "test"
            ? "Test passed"
            : status,
      );
      notify(
        mode === "test"
          ? "Mock connection test passed."
          : "Mock integration updated.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={provider} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void action("connect");
        }}
      >
        <div className="dialog-body">
          <div className="integration-form-header">
            <Badge status={status} />
            <span>{t("Demo account details")}</span>
          </div>
          <div className="form-grid">
            <Field label={t("Account name")}>
              <input
                required
                value={values.accountName || ""}
                onChange={(event) =>
                  setValues({ ...values, accountName: event.target.value })
                }
              />
            </Field>
            <Field label={t("Country")}>
              <select
                value={values.country || "Taiwan"}
                onChange={(event) =>
                  setValues({ ...values, country: event.target.value })
                }
              >
                {[
                  "Taiwan",
                  "United States",
                  "Canada",
                  "Australia",
                  "United Kingdom",
                  "Ireland",
                ].map((value) => (
                  <option key={value} value={value}>
                    {t(value)}
                  </option>
                ))}
              </select>
            </Field>
            {(providerFields[provider] || []).map(([key, label]) => (
              <Field label={t(label)} key={key}>
                <input
                  required
                  type={
                    /secret|token|password|apiKey/i.test(key)
                      ? "password"
                      : "text"
                  }
                  autoComplete="off"
                  value={values[key] || ""}
                  onChange={(event) =>
                    setValues({ ...values, [key]: event.target.value })
                  }
                />
              </Field>
            ))}
            <Field label={t("Currency")}>
              <select
                value={values.currency || "TWD"}
                onChange={(event) =>
                  setValues({ ...values, currency: event.target.value })
                }
              >
                {["TWD", "USD", "CAD", "AUD", "GBP", "EUR"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </Field>
          </div>
          {provider === "QuickBooks" && (
            <fieldset className="integration-sync-options">
              <legend>{t("Sync records")}</legend>
              {["Clients", "Parts", "Services", "Invoices", "Payments"].map(
                (scope) => (
                  <label className="checkbox-label" key={scope}>
                    <input
                      type="checkbox"
                      checked={scopes.includes(scope)}
                      onChange={(event) =>
                        setScopes(
                          event.target.checked
                            ? [...scopes, scope]
                            : scopes.filter((value) => value !== scope),
                        )
                      }
                    />
                    {t(scope)}
                  </label>
                ),
              )}
            </fieldset>
          )}
          {["PartsTech", "Nexpart"].includes(provider) && (
            <p className="integration-form-note">
              {t(
                "Connected mock suppliers can be used in the inventory order flow.",
              )}
            </p>
          )}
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
            disabled={busy}
            onClick={(event) => {
              if (event.currentTarget.form?.reportValidity())
                void action("test");
            }}
          >
            {t("Test connection")}
          </button>
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={(event) => {
              if (event.currentTarget.form?.reportValidity())
                void action("save");
            }}
          >
            {t("Save setup")}
          </button>
          <button type="submit" className="button primary" disabled={busy}>
            {t("Connect mock account")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export { providerFields };
