"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Printer, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import type {
  RenderedTemplate,
  RenderTarget,
  TemplateDraft,
} from "@/lib/templates";
import { useI18n } from "./i18n-provider";
import { useWorkspace } from "./workspace-provider";
import { Field } from "./ui";

export function downloadTemplate(
  name: string,
  content: string,
  type = "text/html",
) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function TemplateFrame({
  html,
  mobile = false,
  title = "Document preview",
  controls = false,
}: {
  html: string;
  mobile?: boolean;
  title?: string;
  controls?: boolean;
}) {
  const { t } = useI18n();
  const frame = useRef<HTMLIFrameElement>(null);
  return (
    <div className={`template-frame-wrap ${mobile ? "mobile-preview" : ""}`}>
      {controls && (
        <div className="preview-actions">
          <button
            type="button"
            className="button small"
            onClick={() => {
              frame.current?.contentWindow?.focus();
              frame.current?.contentWindow?.print();
            }}
          >
            <Printer size={14} />
            {t("Print / PDF")}
          </button>
          <button
            type="button"
            className="button small"
            onClick={() => downloadTemplate("ari-document.html", html)}
          >
            <Download size={14} />
            {t("Export HTML")}
          </button>
        </div>
      )}
      <iframe
        ref={frame}
        title={t(title)}
        sandbox="allow-same-origin allow-modals"
        srcDoc={html}
      />
    </div>
  );
}

export function previewTargets(
  db: ReturnType<typeof useWorkspace>["db"],
  formType = "Invoice",
): { value: string; label: string; target: RenderTarget }[] {
  if (formType === "Payment Receipt")
    return (db.replica.paymentReceipts || []).map((row) => ({
      value: row.id,
      label: `${row.number} · ${row.customer.name}`,
      target: { kind: "Payment" as const, id: row.id, formType },
    }));
  if (formType === "Appointment Confirmation")
    return db.appointments.map((row) => ({
      value: row.id,
      label: `${row.date} ${row.time} · ${row.service}`,
      target: { kind: "Appointment", id: row.id, formType },
    }));
  if (formType === "Inspection")
    return db.replica.records.inspections.map((row) => ({
      value: row.id,
      label: String(row.number || row.name),
      target: { kind: "Inspection", id: row.id, formType },
    }));
  if (
    formType === "Statement" ||
    formType === "Client Portal" ||
    formType === "Discount Coupons"
  )
    return db.customers.map((row) => ({
      value: row.id,
      label: row.name,
      target: { kind: "Customer", id: row.id, formType },
    }));
  if (formType === "Vehicle History")
    return db.vehicles.map((row) => ({
      value: row.id,
      label: row.plate,
      target: { kind: "Vehicle", id: row.id, formType },
    }));
  if (formType === "Payslip")
    return db.replica.records.employees.map((row) => ({
      value: row.id,
      label: String(row.name),
      target: { kind: "Employee", id: row.id, formType },
    }));
  if (formType === "Service Reminder")
    return db.replica.records.reminders.map((row) => ({
      value: row.id,
      label: String(row.title || row.name || row.id),
      target: { kind: "Reminder", id: row.id, formType },
    }));
  if (["Job Card", "Gate Pass", "Job Completed"].includes(formType))
    return db.workOrders.map((row) => ({
      value: row.id,
      label: `${row.number} · ${row.title}`,
      target: { kind: "WorkOrder", id: row.id, formType },
    }));
  return db.invoices
    .filter(
      (row) =>
        !["Invoice", "Estimate"].includes(formType) || row.kind === formType,
    )
    .map((row) => ({
      value: row.id,
      label: `${row.number} · ${db.customers.find((c) => c.id === row.customerId)?.name || ""}`,
      target: { kind: "Invoice", id: row.id, formType },
    }));
}

export function DocumentPreview({
  target,
  draft,
  mobile = false,
  selectable = false,
  controls = true,
}: {
  target?: RenderTarget;
  draft?: TemplateDraft;
  mobile?: boolean;
  selectable?: boolean;
  controls?: boolean;
}) {
  const { db } = useWorkspace();
  const { t } = useI18n();
  const [selected, setSelected] = useState("");
  const [result, setResult] = useState<RenderedTemplate>();
  const [resultPayload, setResultPayload] = useState("");
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const choices = previewTargets(db, draft?.type);
  const chosen =
    target ??
    choices.find((row) => row.value === selected)?.target ??
    choices[0]?.target;
  const isDraft = !!draft;
  const payload = JSON.stringify({ target: chosen, draft });
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        if (!JSON.parse(payload).target) return;
        void api<RenderedTemplate>("/templates/render", {
          method: "POST",
          body: payload,
          signal: controller.signal,
        })
          .then((value) => {
            setResult(value);
            setResultPayload(payload);
            setError("");
          })
          .catch((e) => {
            if (!controller.signal.aborted)
              setError(
                e instanceof Error
                  ? e.message
                  : "Could not render the template.",
              );
          });
      },
      isDraft ? 400 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [payload, refresh, isDraft, db]);
  const current = resultPayload === payload ? result : undefined;
  return (
    <div className="document-preview">
      {selectable && (
        <div className="preview-record">
          <Field label={t("Preview record")}>
            <select
              value={chosen?.id || ""}
              onChange={(event) => setSelected(event.target.value)}
            >
              {choices.map((row) => (
                <option key={row.value} value={row.value}>
                  {row.label}
                </option>
              ))}
            </select>
          </Field>
          <button
            type="button"
            className="icon-button"
            aria-label={t("Refresh preview")}
            onClick={() => setRefresh((value) => value + 1)}
          >
            <RefreshCw size={16} />
          </button>
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      {!chosen && (
        <p className="empty-editor">
          {t("Create a matching record to preview this template.")}
        </p>
      )}
      {current?.unresolved.length ? (
        <details className="placeholder-warning">
          <summary>
            {t("Unresolved placeholders")} ({current.unresolved.length})
          </summary>
          <p>{current.unresolved.map((key) => `\u0024{${key}}`).join(", ")}</p>
        </details>
      ) : null}
      {current ? (
        <TemplateFrame
          html={current.html}
          mobile={mobile}
          controls={controls}
        />
      ) : (
        chosen && <p role="status">{t("Loading preview…")}</p>
      )}
    </div>
  );
}
