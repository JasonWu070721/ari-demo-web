"use client";

/* eslint-disable @next/next/no-img-element -- Editor previews display browser-local image data URLs. */

import { useState, type FormEvent, type ReactNode } from "react";
import { LoaderCircle, Save } from "lucide-react";
import type { DemoRecord, RecordField, RecordValue } from "@/lib/replica";
import {
  permissionActions,
  permissionModules,
  permissionOptions,
} from "@/lib/permissions";
import { referenceOptions } from "@/lib/record-utils";
import { safetyRole } from "@/lib/session";
import { localDate } from "@/lib/format";
import { useI18n } from "./i18n-provider";
import { useWorkspace } from "./workspace-provider";
import { Dialog, Field } from "./ui";
import { RecordAssistants } from "./record-assistants";
import type { AssistResource } from "@/lib/record-assists";

export function RecordFields({
  fields,
  values,
  onChange,
  fieldAction,
}: {
  fields: RecordField[];
  values: Record<string, RecordValue>;
  onChange: (key: string, value: RecordValue) => void;
  fieldAction?: (field: RecordField) => ReactNode;
}) {
  const { t } = useI18n();
  const { db } = useWorkspace();
  return (
    <div className="form-grid replica-fields">
      {fields
        .filter((f) => !f.hidden)
        .map((field) => {
          const value = values[field.key] ?? field.default ?? "";
          let options = field.reference
            ? referenceOptions(db, field.reference)
            : (field.options?.map((v) => ({
                value: v,
                label: t(
                  field.key === "transmission" && v === "Manual"
                    ? "Manual transmission"
                    : v,
                ),
              })) ?? []);
          if (field.reference === "vehicle" && values.customerId)
            options = options.filter((o) =>
              db.vehicles.some(
                (v) => v.id === o.value && v.customerId === values.customerId,
              ),
            );
          if (field.type === "image")
            return (
              <div className="inspection-photo-field" key={field.key}>
                <label className="field">
                  <span>{t(field.label)}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      const input = event.currentTarget;
                      input.setCustomValidity("");
                      if (!file) return;
                      if (
                        file.size > 2 * 1024 * 1024 ||
                        !["image/png", "image/jpeg", "image/webp"].includes(
                          file.type,
                        )
                      ) {
                        input.setCustomValidity(
                          t(
                            "Choose a PNG, JPEG or WebP image smaller than 2 MB.",
                          ),
                        );
                        input.reportValidity();
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = () =>
                        onChange(field.key, String(reader.result));
                      reader.onerror = () => {
                        input.setCustomValidity(t("Could not read the file."));
                        input.reportValidity();
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                {value && (
                  <>
                    <img src={String(value)} alt={t(field.label)} />
                    <button
                      className="button small"
                      type="button"
                      onClick={() => onChange(field.key, "")}
                    >
                      {t("Remove photo")}
                    </button>
                  </>
                )}
              </div>
            );
          if (field.type === "checkbox")
            return (
              <label className="check-field" key={field.key}>
                <input
                  name={field.key}
                  type="checkbox"
                  checked={value === true}
                  onChange={(e) => onChange(field.key, e.target.checked)}
                />
                {t(field.label)}
              </label>
            );
          if (field.key === "permissions") {
            const selected = Array.isArray(value) ? value : [];
            const toggle = (permission: string, checked: boolean) =>
              onChange(
                field.key,
                checked
                  ? [...selected, permission]
                  : selected.filter((entry) => entry !== permission),
              );
            return (
              <fieldset
                className="full-width permission-matrix-field"
                key={field.key}
              >
                <legend>{t("Permissions")}</legend>
                <div className="permission-presets">
                  <button
                    type="button"
                    className="button small"
                    onClick={() => onChange(field.key, permissionOptions)}
                  >
                    {t("Full access")}
                  </button>
                  <button
                    type="button"
                    className="button small"
                    onClick={() =>
                      onChange(
                        field.key,
                        permissionOptions.filter((entry) =>
                          entry.endsWith(".View"),
                        ),
                      )
                    }
                  >
                    {t("View only")}
                  </button>
                  <button
                    type="button"
                    className="button small"
                    onClick={() => onChange(field.key, [])}
                  >
                    {t("Clear")}
                  </button>
                </div>
                <div className="table-region">
                  <table className="data-table permission-matrix">
                    <thead>
                      <tr>
                        <th>{t("Module")}</th>
                        {permissionActions.map((action) => (
                          <th key={action}>{t(action)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {permissionModules.map((module) => (
                        <tr key={module}>
                          <td>{t(module)}</td>
                          {permissionActions.map((action) => (
                            <td key={action}>
                              <input
                                type="checkbox"
                                aria-label={`${t(module)} · ${t(action)}`}
                                checked={selected.includes(
                                  `${module}.${action}`,
                                )}
                                onChange={(event) =>
                                  toggle(
                                    `${module}.${action}`,
                                    event.target.checked,
                                  )
                                }
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="permission-special">
                  {permissionOptions
                    .filter(
                      (entry) =>
                        !permissionModules.some((module) =>
                          permissionActions.some(
                            (action) => entry === `${module}.${action}`,
                          ),
                        ),
                    )
                    .map((permission) => (
                      <label className="checkbox-label" key={permission}>
                        <input
                          type="checkbox"
                          checked={selected.includes(permission)}
                          onChange={(event) =>
                            toggle(permission, event.target.checked)
                          }
                        />
                        {permission
                          .split(".")
                          .map((part) => t(part))
                          .join(" · ")}
                      </label>
                    ))}
                </div>
              </fieldset>
            );
          }
          if (field.type === "multi")
            return (
              <fieldset className="multi-field full-width" key={field.key}>
                <legend>{t(field.label)}</legend>
                <div>
                  {options.map((option) => (
                    <label key={option.value}>
                      <input
                        name={field.key}
                        type="checkbox"
                        checked={
                          Array.isArray(value) && value.includes(option.value)
                        }
                        onChange={(e) =>
                          onChange(
                            field.key,
                            e.target.checked
                              ? [
                                  ...(Array.isArray(value) ? value : []),
                                  option.value,
                                ]
                              : (Array.isArray(value) ? value : []).filter(
                                  (v) => v !== option.value,
                                ),
                          )
                        }
                      />
                      {option.label.includes(".") && !field.reference
                        ? option.label
                            .split(".")
                            .map((part) => t(part))
                            .join(" · ")
                        : option.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          return (
            <div
              key={field.key}
              className={field.type === "textarea" ? "full-width" : ""}
            >
              <Field label={t(field.label) + (field.required ? " *" : "")}>
                {field.type === "select" || field.type === "reference" ? (
                  <select
                    name={field.key}
                    required={field.required}
                    disabled={field.disabled}
                    value={String(value)}
                    onChange={(e) => onChange(field.key, e.target.value)}
                  >
                    <option value="">{t("Select…")}</option>
                    {options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : field.type === "textarea" ? (
                  <textarea
                    name={field.key}
                    rows={field.key === "body" ? 12 : 3}
                    required={field.required}
                    value={String(value)}
                    onChange={(e) => onChange(field.key, e.target.value)}
                  />
                ) : (
                  <input
                    name={field.key}
                    type={
                      field.type === "money" ? "number" : (field.type ?? "text")
                    }
                    required={field.required}
                    min={field.min}
                    max={field.max}
                    multiple={field.multiple}
                    step={
                      field.type === "number" || field.type === "money"
                        ? "any"
                        : undefined
                    }
                    value={String(value)}
                    onChange={(e) =>
                      onChange(
                        field.key,
                        field.type === "number" || field.type === "money"
                          ? e.target.value === ""
                            ? ""
                            : Number(e.target.value)
                          : e.target.value,
                      )
                    }
                  />
                )}
              </Field>
              {fieldAction?.(field)}
            </div>
          );
        })}
    </div>
  );
}

export function RecordForm({
  resource,
  title,
  fields,
  initial,
  onSave,
  onClose,
  children,
}: {
  resource?: AssistResource | "parts";
  title: string;
  fields: RecordField[];
  initial?: Partial<DemoRecord>;
  onSave: (values: Record<string, RecordValue>) => Promise<unknown>;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const [values, setValues] = useState<Record<string, RecordValue>>(() =>
    Object.fromEntries(
      fields.map((field) => [
        field.key,
        initial?.[field.key] ??
          field.default ??
          (field.type === "date"
            ? localDate()
            : field.type === "datetime-local"
              ? `${localDate()}T09:00`
              : field.type === "checkbox"
                ? false
                : field.type === "multi"
                  ? []
                  : ""),
      ]),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onSave(values);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={title}
      wide
      onClose={onClose}
      onRequestClose={busy ? () => {} : undefined}
    >
      {(resource === "customers" || resource === "vehicles") && (
        <RecordAssistants
          resource={resource}
          values={values}
          onApply={(result) =>
            setValues((previous) => ({ ...previous, ...result }))
          }
        />
      )}
      <form action="/api/v1/records" method="post" onSubmit={save}>
        <div className="dialog-body">
          {children}
          <RecordFields
            fields={fields}
            values={values}
            onChange={(key, value) =>
              setValues((previous) =>
                key === "customerId"
                  ? { ...previous, [key]: value, vehicleId: "" }
                  : { ...previous, [key]: value },
              )
            }
          />
          {fields.some((field) => field.key === "pin") && (
            <RoleAccessSummary roleId={String(values.roleId || "")} />
          )}
          {error && (
            <div className="form-error" role="alert">
              {t(error)}
            </div>
          )}
        </div>
        <div className="dialog-footer">
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            {t("Cancel")}
          </button>
          <button className="button primary" type="submit" disabled={busy}>
            {busy ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Save size={16} />
            )}
            {t(busy ? "Saving…" : "Save changes")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function RoleAccessSummary({ roleId }: { roleId: string }) {
  const { db } = useWorkspace();
  const { t } = useI18n();
  const role = db.replica.records.roles.find((row) => row.id === roleId);
  return (
    <details className="role-access-summary">
      <summary>{t("Show / hide role access")}</summary>
      {safetyRole(role) ? (
        <p>{t("Owner and Admin have full access to all modules.")}</p>
      ) : (
        <ul>
          {(Array.isArray(role?.permissions) ? role.permissions : []).map(
            (permission) => (
              <li key={permission}>
                {permission
                  .split(".")
                  .map((part) => t(part))
                  .join(" · ")}
              </li>
            ),
          )}
        </ul>
      )}
    </details>
  );
}
