"use client";

import { useState } from "react";
import { Save } from "lucide-react";
import { api } from "@/lib/api";
import type { DemoRecord } from "@/lib/replica";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Field } from "./ui";

export function TaxSettings() {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [rows, setRows] = useState(() =>
    Array.from(
      { length: Math.max(3, db.replica.records.taxes.length) },
      (_, index): DemoRecord =>
        db.replica.records.taxes[index] || {
          id: `tax-slot-${index}`,
          createdAt: db.today,
          name: ["營業稅", "地方稅", "環境稅"][index],
          rate: 0,
          parts: true,
          labor: true,
          active: false,
        },
    ),
  );
  const [parts, setParts] = useState(
    db.replica.preferences.partsTaxable !== false,
  );
  const [labor, setLabor] = useState(
    db.replica.preferences.laborTaxable !== false,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <section className="panel tax-settings">
      <h2>{t("Tax setup")}</h2>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api("/tax-setup", {
              method: "POST",
              body: JSON.stringify({
                rows,
                partsTaxable: parts,
                laborTaxable: labor,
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
        <div className="tax-rate-list">
          {rows.map((row, index) => (
            <article key={row.id}>
              <h3>
                {t("Tax rate")} {index + 1}
              </h3>
              <div className="form-grid">
                <Field label={t("Name")}>
                  <input
                    required
                    value={String(row.name)}
                    onChange={(event) =>
                      setRows(
                        rows.map((value) =>
                          value.id === row.id
                            ? { ...value, name: event.target.value }
                            : value,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label={t("Rate (%)")}>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    required
                    value={Number(row.rate)}
                    onChange={(event) =>
                      setRows(
                        rows.map((value) =>
                          value.id === row.id
                            ? { ...value, rate: Number(event.target.value) }
                            : value,
                        ),
                      )
                    }
                  />
                </Field>
              </div>
              <div className="record-actions">
                {(
                  [
                    ["active", "Enabled"],
                    ["parts", "Parts"],
                    ["labor", "Labor"],
                  ] as const
                ).map(([key, label]) => (
                  <label className="checkbox-label" key={key}>
                    <input
                      type="checkbox"
                      checked={row[key] === true}
                      onChange={(event) =>
                        setRows(
                          rows.map((value) =>
                            value.id === row.id
                              ? { ...value, [key]: event.target.checked }
                              : value,
                          ),
                        )
                      }
                    />
                    {t(label)}
                  </label>
                ))}
              </div>
            </article>
          ))}
        </div>
        <div className="record-actions tax-defaults">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={parts}
              onChange={(event) => setParts(event.target.checked)}
            />
            {t("Parts taxable by default")}
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={labor}
              onChange={(event) => setLabor(event.target.checked)}
            />
            {t("Labor taxable by default")}
          </label>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <button className="button primary" type="submit" disabled={busy}>
          <Save size={15} />
          {t(busy ? "Saving…" : "Save changes")}
        </button>
      </form>
    </section>
  );
}
