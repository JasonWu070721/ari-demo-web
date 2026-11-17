"use client";

import type { FixedMarkup } from "@/lib/business-rules";
import { SignaturePad } from "./signature-pad";
import { disclaimerPresets } from "@/lib/disclaimers";

/* eslint-disable @next/next/no-img-element -- Editor previews display browser-local image data URLs. */

import { useState } from "react";
import Link from "next/link";
import { Plus, Save, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import {
  businessDefaults,
  invoiceDisplayGroups,
  paymentTerms,
  readRules,
  type DisclosureField,
  type LaborRate,
  type MarkupRule,
  type RecurringCharge,
} from "@/lib/business-rules";
import type { RecordValue } from "@/lib/replica";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Field } from "./ui";
import { readImage } from "./rich-text-editor";
import { DocumentPreview } from "./template-preview";

function usePreferences() {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [values, setValues] = useState<Record<string, RecordValue>>({
    ...businessDefaults,
    ...db.replica.preferences,
  });
  const [baseline, setBaseline] = useState(values);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function change(key: string, value: RecordValue) {
    setValues((current) => ({ ...current, [key]: value }));
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      await api("/preferences", {
        method: "PATCH",
        body: JSON.stringify(
          Object.fromEntries(
            Object.entries(values).filter(
              ([key, value]) => value !== baseline[key],
            ),
          ),
        ),
      });
      await reload();
      setBaseline(values);
      notify("Changes saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  return { db, t, values, change, busy, error, setError, save };
}

export function InvoiceSettings() {
  const { db, t, values, change, busy, error, setError, save } =
    usePreferences();
  return (
    <section className="panel invoice-display-settings">
      <h2>{t("Invoice settings")}</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="form-grid">
          {[
            ["invoicePrefix", "Invoice prefix"],
            ["estimatePrefix", "Estimate prefix"],
          ].map(([key, label]) => (
            <Field key={key} label={t(label)}>
              <input
                required
                value={String(values[key])}
                onChange={(event) => change(key, event.target.value)}
              />
            </Field>
          ))}
          <Field label={t("Next invoice number")}>
            <input
              type="number"
              min={1}
              required
              value={Number(values.nextInvoiceNumber)}
              onChange={(event) =>
                change("nextInvoiceNumber", Number(event.target.value))
              }
            />
          </Field>
          <Field label={t("Payment terms")}>
            <select
              value={String(values.paymentTerms)}
              onChange={(event) => change("paymentTerms", event.target.value)}
            >
              {paymentTerms.map((value) => (
                <option key={value} value={value}>
                  {t(value)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="invoice-display-groups">
          {invoiceDisplayGroups.map((group) => (
            <details open key={group.title}>
              <summary>{t(group.title)}</summary>
              <div className="display-option-grid">
                {Object.entries(group.options).map(([key, label]) => (
                  <label className="checkbox-label" key={key}>
                    <input
                      type="checkbox"
                      checked={values[key] === true}
                      onChange={(event) => change(key, event.target.checked)}
                    />
                    {t(label!)}
                  </label>
                ))}
                {group.title === "Logo" && (
                  <>
                    <Field label={t("Company logo")}>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={async (event) => {
                          const file = event.target.files?.[0];
                          if (!file) return;
                          try {
                            change("companyLogo", await readImage(file));
                          } catch (e) {
                            setError(
                              e instanceof Error
                                ? e.message
                                : "Could not read the file.",
                            );
                          }
                        }}
                      />
                    </Field>
                    {values.companyLogo && (
                      <div className="company-logo-preview">
                        <img
                          src={String(values.companyLogo)}
                          alt={t("Company logo")}
                        />
                        <button
                          type="button"
                          className="button small"
                          onClick={() => change("companyLogo", "")}
                        >
                          {t("Remove image")}
                        </button>
                      </div>
                    )}
                    <Field label={t("Logo size")}>
                      <input
                        type="range"
                        min={30}
                        max={220}
                        value={Number(values.logoSize)}
                        onChange={(event) =>
                          change("logoSize", Number(event.target.value))
                        }
                      />
                      <output>{String(values.logoSize)}px</output>
                    </Field>
                    <Field label={t("Company name font size")}>
                      <input
                        type="range"
                        min={14}
                        max={48}
                        value={Number(values.companyNameFontSize)}
                        onChange={(event) =>
                          change(
                            "companyNameFontSize",
                            Number(event.target.value),
                          )
                        }
                      />
                      <output>{String(values.companyNameFontSize)}px</output>
                    </Field>
                  </>
                )}
              </div>
            </details>
          ))}
        </div>
        <Field label={t("Invoice footer")}>
          <textarea
            value={String(values.invoiceFooter || "")}
            onChange={(event) => change("invoiceFooter", event.target.value)}
            rows={3}
          />
        </Field>
        <details className="inspection-display-options">
          <summary>{t("Inspection display settings")}</summary>
          <div className="form-grid">
            {[
              ["inspectionBanner", "Show inspection banner"],
              ["inspectionLogo", "Show inspection logo"],
            ].map(([key, label]) => (
              <label key={key} className="checkbox-label">
                <input
                  type="checkbox"
                  checked={values[key] === true}
                  onChange={(event) => change(key, event.target.checked)}
                />
                {t(label)}
              </label>
            ))}
            <Field label={t("Inspection font size")}>
              <input
                type="range"
                min={10}
                max={24}
                value={Number(values.inspectionFontSize)}
                onChange={(event) =>
                  change("inspectionFontSize", Number(event.target.value))
                }
              />
              <output>{String(values.inspectionFontSize)}px</output>
            </Field>
            {[
              ["inspectionHeaderColor", "Header color"],
              ["inspectionChecklistColor", "Checklist color"],
              ["inspectionTextColor", "Text color"],
              ["inspectionBannerColor", "Banner color"],
            ].map(([key, label]) => (
              <Field key={key} label={t(label)}>
                <input
                  type="color"
                  value={String(values[key])}
                  onChange={(event) => change(key, event.target.value)}
                />
              </Field>
            ))}
            {(
              [
                ["inspectionLogoSize", "Logo size", 30, 220, 90],
                [
                  "inspectionCompanyFontSize",
                  "Company name font size",
                  14,
                  48,
                  27,
                ],
              ] as const
            ).map(([key, label, min, max, fallback]) => (
              <Field key={key} label={t(label)}>
                <input
                  name={key}
                  type="range"
                  min={min}
                  max={max}
                  value={Number(values[key] ?? fallback)}
                  onChange={(event) => change(key, Number(event.target.value))}
                />
                <output>{String(values[key] ?? fallback)}px</output>
              </Field>
            ))}
            <Field label={t("Inspection disclaimer")}>
              <textarea
                value={String(values.inspectionDisclaimer)}
                onChange={(event) =>
                  change("inspectionDisclaimer", event.target.value)
                }
                rows={3}
              />
            </Field>
          </div>
        </details>
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="preference-actions">
          <button className="button primary" disabled={busy} type="submit">
            <Save size={15} />
            {t(busy ? "Saving…" : "Save changes")}
          </button>
        </div>
      </form>
      {db.invoices[0] && (
        <details className="saved-display-preview">
          <summary>{t("Saved settings preview")}</summary>
          <DocumentPreview
            key={JSON.stringify(db.replica.preferences)}
            target={{ kind: "Invoice", id: db.invoices[0].id }}
          />
        </details>
      )}
    </section>
  );
}

export function ShopRulesSettings() {
  const { t, values, change, busy, error, save } = usePreferences();
  const [tab, setTab] = useState("Parts markup");
  const markups = readRules<MarkupRule>(values.partsMarkupMatrix);
  const fixedMarkups = readRules<FixedMarkup>(values.fixedPartsMarkups);
  const labor = readRules<LaborRate>(values.laborRates);
  const charges = readRules<RecurringCharge>(values.recurringCharges);
  const disclosures = readRules<DisclosureField>(values.disclosureFields);
  function saveRows(key: string, rows: unknown[]) {
    change(key, JSON.stringify(rows));
  }
  function numeric(key: string, label: string, max?: number) {
    return (
      <Field label={t(label)}>
        <input
          type="number"
          min={0}
          max={max}
          step="any"
          value={Number(values[key] || 0)}
          onChange={(event) => change(key, Number(event.target.value))}
        />
      </Field>
    );
  }
  return (
    <section className="panel shop-rules-settings">
      <h2>{t("Shop business rules")}</h2>
      <div className="module-tabs">
        {[
          "Parts markup",
          "Labor rates",
          "Recurring charges",
          "Disclaimers",
          "Custom disclosures",
          "Payment terms",
        ].map((value) => (
          <button
            type="button"
            className={value === tab ? "active" : ""}
            key={value}
            onClick={() => setTab(value)}
          >
            {t(value)}
          </button>
        ))}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {tab === "Parts markup" && (
          <div>
            <div className="form-grid">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={values.partsMarkupAuto === true}
                  onChange={(event) =>
                    change("partsMarkupAuto", event.target.checked)
                  }
                />
                {t("Automatically apply parts markup")}
              </label>
              <Field label={t("Markup method")}>
                <select
                  value={String(values.partsMarkupMode)}
                  onChange={(event) =>
                    change("partsMarkupMode", event.target.value)
                  }
                >
                  {["Percentage", "Matrix", "Fixed markup"].map((value) => (
                    <option key={value} value={value}>
                      {t(value)}
                    </option>
                  ))}
                </select>
              </Field>
              {numeric("partsMarkupPercent", "Default markup (%)")}
            </div>
            {values.partsMarkupMode === "Fixed markup" && (
              <div className="fixed-markups">
                <Field label={t("Default fixed markup")}>
                  <select
                    value={String(values.defaultPartsMarkup)}
                    onChange={(event) =>
                      change("defaultPartsMarkup", event.target.value)
                    }
                  >
                    {fixedMarkups.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name} · {row.percent}%
                      </option>
                    ))}
                  </select>
                </Field>
                {fixedMarkups.map((row) => (
                  <div className="labor-rate-row" key={row.id}>
                    <Field label={t("Name")}>
                      <input
                        required
                        value={row.name}
                        onChange={(event) =>
                          saveRows(
                            "fixedPartsMarkups",
                            fixedMarkups.map((value) =>
                              value.id === row.id
                                ? { ...value, name: event.target.value }
                                : value,
                            ),
                          )
                        }
                      />
                    </Field>
                    <Field label={t("Markup (%)")}>
                      <input
                        required
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.percent}
                        onChange={(event) =>
                          saveRows(
                            "fixedPartsMarkups",
                            fixedMarkups.map((value) =>
                              value.id === row.id
                                ? {
                                    ...value,
                                    percent: Number(event.target.value),
                                  }
                                : value,
                            ),
                          )
                        }
                      />
                    </Field>
                    <button
                      className="button small"
                      type="button"
                      disabled={row.id === values.defaultPartsMarkup}
                      onClick={() =>
                        saveRows(
                          "fixedPartsMarkups",
                          fixedMarkups.filter((value) => value.id !== row.id),
                        )
                      }
                    >
                      {t("Delete")}
                    </button>
                  </div>
                ))}
                <button
                  className="button small"
                  type="button"
                  onClick={() =>
                    saveRows("fixedPartsMarkups", [
                      ...fixedMarkups,
                      {
                        id: crypto.randomUUID(),
                        name: "新增零件加成",
                        percent: 20,
                      },
                    ])
                  }
                >
                  {t("Add fixed markup")}
                </button>
              </div>
            )}
            {values.partsMarkupMode === "Matrix" && (
              <div className="rule-table">
                <div className="rule-table-header">
                  <span>{t("Cost from")}</span>
                  <span>{t("Cost below")}</span>
                  <span>{t("Markup (%)")}</span>
                </div>
                {markups.map((row) => (
                  <div className="rule-table-row" key={row.id}>
                    {(["from", "to", "percent"] as const).map((key) => (
                      <input
                        key={key}
                        type="number"
                        min={0}
                        required
                        step="any"
                        aria-label={t(
                          {
                            from: "Cost from",
                            to: "Cost below",
                            percent: "Markup (%)",
                          }[key],
                        )}
                        value={row[key]}
                        onChange={(event) =>
                          saveRows(
                            "partsMarkupMatrix",
                            markups.map((value) =>
                              value.id === row.id
                                ? {
                                    ...value,
                                    [key]: Number(event.target.value),
                                  }
                                : value,
                            ),
                          )
                        }
                      />
                    ))}
                    <button
                      className="icon-button"
                      type="button"
                      aria-label={t("Delete markup row")}
                      onClick={() =>
                        saveRows(
                          "partsMarkupMatrix",
                          markups.filter((value) => value.id !== row.id),
                        )
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                <button
                  className="button small"
                  type="button"
                  onClick={() =>
                    saveRows("partsMarkupMatrix", [
                      ...markups,
                      {
                        id: crypto.randomUUID(),
                        from: markups.at(-1)?.to || 0,
                        to: (markups.at(-1)?.to || 0) + 1000,
                        percent: 20,
                      },
                    ])
                  }
                >
                  <Plus size={13} />
                  {t("Add price range")}
                </button>
              </div>
            )}
          </div>
        )}
        {tab === "Labor rates" && (
          <div>
            <div className="form-grid">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={values.laborRateFixed === true}
                  onChange={(event) =>
                    change("laborRateFixed", event.target.checked)
                  }
                />
                {t("Use a fixed labor amount")}
              </label>
              {numeric("laborProfitMargin", "Labor profit margin (%)", 100)}
              <Field label={t("Default labor rate")}>
                <select
                  value={String(values.defaultLaborRate)}
                  onChange={(event) =>
                    change("defaultLaborRate", event.target.value)
                  }
                >
                  {labor.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {labor.map((row) => (
              <div className="labor-rate-row" key={row.id}>
                <input
                  aria-label={t("Rate name")}
                  value={row.name}
                  onChange={(event) =>
                    saveRows(
                      "laborRates",
                      labor.map((value) =>
                        value.id === row.id
                          ? { ...value, name: event.target.value }
                          : value,
                      ),
                    )
                  }
                />
                <input
                  aria-label={t("Rate per hour")}
                  type="number"
                  min={0}
                  step="any"
                  value={row.rate}
                  onChange={(event) =>
                    saveRows(
                      "laborRates",
                      labor.map((value) =>
                        value.id === row.id
                          ? { ...value, rate: Number(event.target.value) }
                          : value,
                      ),
                    )
                  }
                />
                <button
                  className="icon-button"
                  type="button"
                  aria-label={t("Delete labor rate")}
                  onClick={() =>
                    saveRows(
                      "laborRates",
                      labor.filter((value) => value.id !== row.id),
                    )
                  }
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button
              className="button small"
              type="button"
              onClick={() =>
                saveRows("laborRates", [
                  ...labor,
                  { id: crypto.randomUUID(), name: "新增工資費率", rate: 1200 },
                ])
              }
            >
              <Plus size={13} />
              {t("Add labor rate")}
            </button>
          </div>
        )}
        {tab === "Recurring charges" && (
          <div className="recurring-charge-list">
            {charges.map((row) => (
              <article key={row.id}>
                <div className="form-grid">
                  <Field label={t("Name")}>
                    <input
                      required
                      value={row.name}
                      onChange={(event) =>
                        saveRows(
                          "recurringCharges",
                          charges.map((value) =>
                            value.id === row.id
                              ? { ...value, name: event.target.value }
                              : value,
                          ),
                        )
                      }
                    />
                  </Field>
                  <Field label={t("Type")}>
                    <select
                      value={row.mode}
                      onChange={(event) =>
                        saveRows(
                          "recurringCharges",
                          charges.map((value) =>
                            value.id === row.id
                              ? { ...value, mode: event.target.value }
                              : value,
                          ),
                        )
                      }
                    >
                      {["Fixed amount", "Percentage"].map((value) => (
                        <option key={value} value={value}>
                          {t(value)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {(
                    [
                      ["amount", "Amount"],
                      ["maximum", "Maximum charge (0 for unlimited)"],
                    ] as const
                  ).map(([key, label]) => (
                    <Field label={t(label)} key={key}>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={row[key]}
                        onChange={(event) =>
                          saveRows(
                            "recurringCharges",
                            charges.map((value) =>
                              value.id === row.id
                                ? {
                                    ...value,
                                    [key]: Number(event.target.value),
                                  }
                                : value,
                            ),
                          )
                        }
                      />
                    </Field>
                  ))}
                </div>
                {(
                  [
                    ["active", "Active"],
                    ["taxable", "Taxable"],
                  ] as const
                ).map(([key, label]) => (
                  <label className="checkbox-label" key={key}>
                    <input
                      type="checkbox"
                      checked={row[key]}
                      onChange={(event) =>
                        saveRows(
                          "recurringCharges",
                          charges.map((value) =>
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
                <button
                  type="button"
                  className="button small"
                  onClick={() =>
                    saveRows(
                      "recurringCharges",
                      charges.filter((value) => value.id !== row.id),
                    )
                  }
                >
                  {t("Delete charge")}
                </button>
              </article>
            ))}
            <button
              className="button small"
              type="button"
              onClick={() =>
                saveRows("recurringCharges", [
                  ...charges,
                  {
                    id: crypto.randomUUID(),
                    name: "新增附加費用",
                    mode: "Fixed amount",
                    amount: 100,
                    maximum: 0,
                    taxable: false,
                    active: true,
                  },
                ])
              }
            >
              <Plus size={13} />
              {t("Add recurring charge")}
            </button>
          </div>
        )}
        {tab === "Disclaimers" && (
          <div className="editor-property-fields">
            <Field label={t("Disclaimer preset")}>
              <select
                defaultValue=""
                onChange={(event) => {
                  if (event.target.value)
                    change("disclosure", event.target.value);
                }}
              >
                <option value="">{t("Select…")}</option>
                {disclaimerPresets.map((preset) => (
                  <option key={preset.name} value={preset.text}>
                    {t(preset.name)}
                  </option>
                ))}
              </select>
            </Field>
            {[
              ["disclosure", "General disclaimer"],
              ["estimateDisclaimer", "Estimates-only disclaimer"],
              ["paymentDetails", "Payment details"],
            ].map(([key, label]) => (
              <Field label={t(label)} key={key}>
                <textarea
                  rows={4}
                  value={String(values[key] || "")}
                  onChange={(event) => change(key, event.target.value)}
                />
              </Field>
            ))}
            <SignaturePad
              value={String(values.companySignature || "")}
              onChange={(value) => change("companySignature", value)}
            />
            <p className="muted">
              {t("Preset text is Traditional Chinese sample content.")}
            </p>
          </div>
        )}
        {tab === "Custom disclosures" && (
          <div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={values.requireSignature === true}
                onChange={(event) =>
                  change("requireSignature", event.target.checked)
                }
              />
              {t("Require customer signature")}
            </label>
            <div className="disclosure-field-list">
              {disclosures.map((row) => (
                <article key={row.id}>
                  <Field label={t("Field label")}>
                    <input
                      required
                      value={row.label}
                      onChange={(event) =>
                        saveRows(
                          "disclosureFields",
                          disclosures.map((value) =>
                            value.id === row.id
                              ? { ...value, label: event.target.value }
                              : value,
                          ),
                        )
                      }
                    />
                  </Field>
                  <div className="form-grid">
                    <Field label={t("Field type")}>
                      <select
                        value={row.type}
                        onChange={(event) =>
                          saveRows(
                            "disclosureFields",
                            disclosures.map((value) =>
                              value.id === row.id
                                ? { ...value, type: event.target.value }
                                : value,
                            ),
                          )
                        }
                      >
                        {["Checkbox", "Text"].map((value) => (
                          <option key={value} value={value}>
                            {t(value)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={t("Show on")}>
                      <select
                        value={row.showOn}
                        onChange={(event) =>
                          saveRows(
                            "disclosureFields",
                            disclosures.map((value) =>
                              value.id === row.id
                                ? { ...value, showOn: event.target.value }
                                : value,
                            ),
                          )
                        }
                      >
                        {["Both", "Invoice", "Estimate"].map((value) => (
                          <option key={value} value={value}>
                            {t(value)}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={row.required}
                      onChange={(event) =>
                        saveRows(
                          "disclosureFields",
                          disclosures.map((value) =>
                            value.id === row.id
                              ? { ...value, required: event.target.checked }
                              : value,
                          ),
                        )
                      }
                    />
                    {t("Required")}
                  </label>
                  <button
                    className="button small"
                    type="button"
                    onClick={() =>
                      saveRows(
                        "disclosureFields",
                        disclosures.filter((value) => value.id !== row.id),
                      )
                    }
                  >
                    {t("Delete field")}
                  </button>
                </article>
              ))}
            </div>
            <button
              className="button small"
              type="button"
              disabled={disclosures.length >= 10}
              onClick={() =>
                saveRows("disclosureFields", [
                  ...disclosures,
                  {
                    id: crypto.randomUUID(),
                    label: "新增確認事項",
                    type: "Checkbox",
                    showOn: "Both",
                    required: false,
                  },
                ])
              }
            >
              <Plus size={13} />
              {t("Add disclosure field")} ({disclosures.length}/10)
            </button>
          </div>
        )}
        {tab === "Payment terms" && (
          <div className="editor-property-fields">
            <Field label={t("Default payment terms")}>
              <select
                name="paymentTerms"
                value={String(values.paymentTerms)}
                onChange={(event) => change("paymentTerms", event.target.value)}
              >
                {paymentTerms.map((value) => (
                  <option key={value} value={value}>
                    {t(value)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Payment details")}>
              <textarea
                name="paymentDetails"
                rows={4}
                value={String(values.paymentDetails || "")}
                onChange={(event) =>
                  change("paymentDetails", event.target.value)
                }
              />
            </Field>
            <label className="checkbox-label">
              <input
                type="checkbox"
                name="showPaymentDetails"
                checked={values.showPaymentDetails !== false}
                onChange={(event) =>
                  change("showPaymentDetails", event.target.checked)
                }
              />
              {t("Show payment details on invoice")}
            </label>
            <Link href="/settings/?panel=payments" className="text-link">
              {t("Payment setup")}
            </Link>
          </div>
        )}
        <p className="rule-application-note">
          {t(
            "Pricing rules apply to newly added items. Disclaimers and disclosure fields are saved with new documents. Customer-specific rates and payment terms take priority.",
          )}
        </p>
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="preference-actions">
          <button className="button primary" type="submit" disabled={busy}>
            <Save size={15} />
            {t(busy ? "Saving…" : "Save changes")}
          </button>
        </div>
      </form>
    </section>
  );
}
