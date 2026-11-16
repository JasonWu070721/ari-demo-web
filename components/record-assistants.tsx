"use client";

import { useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import { coreFields, type RecordValue } from "@/lib/replica";
import {
  assistLabels,
  customerAssistTools,
  vehicleAssistTools,
  type AssistResource,
  type AssistResult,
  type AssistSample,
} from "@/lib/record-assists";
import { useI18n } from "./i18n-provider";
import { Dialog, Field } from "./ui";

export function RecordAssistants({
  resource,
  values,
  onApply,
  readOnly = false,
}: {
  resource: AssistResource;
  values: Record<string, RecordValue>;
  onApply?: (values: Record<string, RecordValue>) => void;
  readOnly?: boolean;
}) {
  const { t } = useI18n();
  const [tool, setTool] = useState("");
  const tools: readonly string[] = readOnly
    ? ["call", "navigate"]
    : resource === "customers"
      ? customerAssistTools
      : vehicleAssistTools;
  return (
    <>
      <div className="record-assist-actions">
        {tools.map((value) => (
          <button
            type="button"
            className="button small"
            key={value}
            onClick={() => setTool(value)}
          >
            {t(assistLabels[value])}
          </button>
        ))}
      </div>
      {tool && (
        <RecordAssistDialog
          resource={resource}
          tool={tool}
          values={values}
          onClose={() => setTool("")}
          onApply={onApply}
        />
      )}
    </>
  );
}

function RecordAssistDialog({
  resource,
  tool,
  values,
  onClose,
  onApply,
}: {
  resource: AssistResource;
  tool: string;
  values: Record<string, RecordValue>;
  onClose: () => void;
  onApply?: (values: Record<string, RecordValue>) => void;
}) {
  const { t } = useI18n();
  const {
    data: samples,
    error: sampleError,
    isLoading,
  } = useSWR<AssistSample[]>(
    `/crm-assists/${resource}/samples?tool=${tool}`,
    (path: string) => api<AssistSample[]>(path),
  );
  const [sampleId, setSampleId] = useState("");
  const [query, setQuery] = useState("");
  const [input, setInput] = useState(
    String(
      tool === "decode-vin"
        ? values.vin || ""
        : tool === "decode-plate"
          ? values.plate || ""
          : tool === "call"
            ? values.phone || ""
            : values.address || "",
    ),
  );
  const [imageName, setImageName] = useState("");
  const [result, setResult] = useState<AssistResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const needsInput = [
    "decode-vin",
    "decode-plate",
    "address",
    "navigate",
    "call",
  ].includes(tool);
  const imageTool = [
    "scan-id",
    "scan-vin",
    "extract-vin",
    "scan-plate",
    "detect-plate",
  ].includes(tool);
  const inputLabel =
    tool === "decode-vin"
      ? "VIN"
      : tool === "decode-plate"
        ? "License plate"
        : tool === "call"
          ? "Phone"
          : "Address";
  const filtered = (samples || []).filter((row) =>
    `${row.label} ${String(row.values.email || "")}`
      .toLocaleLowerCase()
      .includes(query.toLocaleLowerCase()),
  );
  return (
    <Dialog title={assistLabels[tool]} wide onClose={onClose}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          setResult(undefined);
          try {
            setResult(
              await api<AssistResult>(`/crm-assists/${resource}/lookup`, {
                method: "POST",
                body: JSON.stringify({
                  tool,
                  sampleId: sampleId || filtered[0]?.id,
                  input,
                  imageName,
                  values,
                }),
              }),
            );
          } catch (error) {
            setError((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dialog-body record-assist-dialog">
          <p>
            {t(
              "Choose a demo sample to simulate recognition. Review the results before applying them to this record.",
            )}
          </p>
          {needsInput && (
            <Field label={t(inputLabel)}>
              <input
                required
                disabled={busy}
                value={input}
                onChange={(event) => {
                  setInput(event.target.value);
                  setResult(undefined);
                }}
              />
            </Field>
          )}
          {!needsInput && (
            <>
              {tool === "contacts" && (
                <Field label={t("Search contacts")}>
                  <input
                    type="search"
                    disabled={busy}
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setSampleId("");
                      setResult(undefined);
                    }}
                  />
                </Field>
              )}
              <Field
                label={t(
                  tool === "contacts"
                    ? "Contact"
                    : tool === "selector"
                      ? "Vehicle specification"
                      : "Demo sample",
                )}
              >
                <select
                  value={sampleId || filtered[0]?.id || ""}
                  onChange={(event) => {
                    setSampleId(event.target.value);
                    setResult(undefined);
                  }}
                  disabled={busy || !filtered.length}
                >
                  {filtered.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.label}
                    </option>
                  ))}
                </select>
              </Field>
              {isLoading ? (
                <p role="status">{t("Loading samples…")}</p>
              ) : (
                !filtered.length && <p>{t("No matching demo samples.")}</p>
              )}
            </>
          )}
          {imageTool && (
            <Field label={t("Reference photo (optional)")}>
              <input
                type="file"
                disabled={busy}
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => {
                  setImageName(event.target.files?.[0]?.name || "");
                  setResult(undefined);
                }}
              />
            </Field>
          )}
          {(error || sampleError) && (
            <p className="form-error" role="alert">
              {t(error || sampleError.message)}
            </p>
          )}
          {result && (
            <section className="assist-result" aria-live="polite">
              <h3>{t("Mock lookup result")}</h3>
              {result.details.map((detail, index) => (
                <p key={index} lang="zh-Hant">
                  {detail}
                </p>
              ))}
              {Object.keys(result.values).length > 0 && (
                <dl className="assist-values">
                  {Object.entries(result.values).map(([key, value]) => (
                    <div key={key}>
                      <dt>
                        {t(
                          coreFields[resource].find(
                            (field) => field.key === key,
                          )?.label || key,
                        )}
                      </dt>
                      <dd>{String(value)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          )}
        </div>
        <div className="dialog-footer">
          <button type="button" className="button" onClick={onClose}>
            {t("Close")}
          </button>
          <button
            type="submit"
            className="button"
            disabled={busy || (!needsInput && !filtered.length)}
          >
            {t(
              busy
                ? "Searching…"
                : tool === "call"
                  ? "Simulate call"
                  : tool === "navigate"
                    ? "Show demo route"
                    : "Run mock lookup",
            )}
          </button>
          {result && Object.keys(result.values).length > 0 && onApply && (
            <button
              type="button"
              className="button primary"
              onClick={() => {
                onApply(result.values);
                onClose();
              }}
            >
              {t("Apply to form")}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
