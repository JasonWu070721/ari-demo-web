"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { hasAccess } from "@/lib/session";
import { useSession } from "./session-provider";
import { Eye, Mail, Printer } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { Invoice, WorkOrder, Database } from "@/lib/types";
import { asTemplate, type RenderTarget } from "@/lib/templates";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { DocumentPreview, TemplateFrame } from "./template-preview";
import { Dialog, Field } from "./ui";

export function DocumentOutput({
  target,
  label = "Preview / Print",
}: {
  target: RenderTarget;
  label?: string;
}) {
  const { db, reload, notify, setModal } = useWorkspace();
  const { t } = useI18n();
  const { session } = useSession();
  const document =
    target.kind === "Invoice"
      ? db.invoices.find((row) => row.id === target.id)
      : target.kind === "WorkOrder"
        ? db.workOrders.find((row) => row.id === target.id)
        : undefined;
  const [open, setOpen] = useState(false);
  const [channel, setChannel] = useState("Document");
  const [template, setTemplate] = useState(document?.templateId || "");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const assignmentVersion = useRef(document?.version || 1);
  const assignmentRequest = useRef("");
  const sendRequest = useRef("");
  const type =
    target.formType ||
    (document && "kind" in document ? document.kind : "Job Card");
  const templates = db.replica.records.templates
    .map(asTemplate)
    .filter((row) => row.channel === channel && row.type === type);
  const archived =
    channel === "Document" && document?.templateSnapshot?.type === type
      ? document.templateSnapshot
      : undefined;
  const chosen =
    templates.some((row) => row.id === template) ||
    (archived && archived.id === template)
      ? template
      : "";
  return (
    <>
      <button
        type="button"
        className="button"
        onClick={() => {
          assignmentVersion.current = document?.version || 1;
          assignmentRequest.current = "";
          sendRequest.current = "";
          setTemplate(document?.templateId || "");
          setError("");
          setConflict(false);
          setOpen(true);
        }}
      >
        <Printer size={15} />
        {t(label)}
      </button>
      {open && (
        <Dialog title={label} wide onClose={() => setOpen(false)}>
          <div className="dialog-body document-output">
            <div className="output-controls">
              {target.kind === "Invoice" && (
                <div className="module-tabs">
                  {["Document", "Email"].map((value) => (
                    <button
                      type="button"
                      key={value}
                      className={value === channel ? "active" : ""}
                      onClick={() => {
                        setChannel(value);
                        setTemplate("");
                        setSent(false);
                      }}
                    >
                      {value === "Email" ? (
                        <Mail size={14} />
                      ) : (
                        <Eye size={14} />
                      )}
                      {t(value)}
                    </button>
                  ))}
                </div>
              )}
              <Field
                label={t(
                  channel === "Email" ? "Email template" : "Document template",
                )}
              >
                <select
                  value={chosen}
                  onChange={(event) => {
                    setTemplate(event.target.value);
                    assignmentRequest.current = "";
                    sendRequest.current = "";
                    setSent(false);
                  }}
                >
                  <option value="">{t("Default")}</option>
                  {archived &&
                    !templates.some((row) => row.id === archived.id) && (
                      <option value={archived.id}>
                        {archived.name} · {t("Deleted template")}
                      </option>
                    )}
                  {templates.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name} · v{row.version}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {target.kind === "Invoice" &&
              document &&
              hasAccess(session, "Payments", "Create") && (
                <Link
                  className="button"
                  onClick={() => {
                    setOpen(false);
                    setModal(null);
                  }}
                  href={`/financing/?invoiceId=${encodeURIComponent(document.id)}`}
                >
                  {t("Send Application")}
                </Link>
              )}
            {sent && document?.renderedSnapshot ? (
              <>
                <p className="snapshot-note">
                  {t("Sent document snapshot")} · {t("Document version")}{" "}
                  {document.renderedSnapshot.documentVersion ?? "—"} ·{" "}
                  {t("Template version")}{" "}
                  {document.renderedSnapshot.templateVersion}
                </p>
                <TemplateFrame
                  html={
                    channel === "Email" && document.emailSnapshot
                      ? document.emailSnapshot.html
                      : document.renderedSnapshot.html
                  }
                  controls
                />
              </>
            ) : (
              <DocumentPreview
                target={{
                  ...target,
                  templateId:
                    chosen ||
                    (channel === "Email"
                      ? db.replica.records.templates.find(
                          (row) => row.channel === "Email" && row.type === type,
                        )?.id || ""
                      : ""),
                  channel: channel as "Document" | "Email",
                  formType: type,
                }}
              />
            )}
            {error && (
              <p className="form-error" role="alert">
                {t(error)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            {conflict && (
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const latest = (await reload()) as Database | undefined;
                    const record =
                      target.kind === "Invoice"
                        ? latest?.invoices.find((row) => row.id === target.id)
                        : latest?.workOrders.find(
                            (row) => row.id === target.id,
                          );
                    if (!record) throw new Error("Record not found.");
                    assignmentVersion.current = record.version || 1;
                    assignmentRequest.current = "";
                    sendRequest.current = "";
                    setConflict(false);
                    setError("");
                  } catch (error) {
                    setError((error as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t("Refresh document version")}
              </button>
            )}
            {document &&
              channel === "Document" &&
              hasAccess(
                session,
                target.kind === "WorkOrder"
                  ? "Work orders"
                  : "kind" in document && document.kind === "Estimate"
                    ? "Estimates"
                    : "Invoices",
                "Edit",
              ) && (
                <button
                  type="button"
                  className="button"
                  disabled={busy || conflict || document.templateId === chosen}
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    assignmentRequest.current ||= crypto.randomUUID();
                    try {
                      const saved = await api<Invoice | WorkOrder>(
                        `/templates/assignment/${target.kind}/${target.id}`,
                        {
                          method: "PATCH",
                          body: JSON.stringify({
                            templateId: chosen,
                            expectedVersion: assignmentVersion.current,
                            requestId: assignmentRequest.current,
                          }),
                        },
                      );
                      assignmentVersion.current = saved.version || 1;
                      await reload();
                      assignmentRequest.current = "";
                      notify("Document template updated.");
                    } catch (e) {
                      if (e instanceof ApiError && e.status === 409)
                        setConflict(true);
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
                  {t("Use this template")}
                </button>
              )}
            {target.kind === "Invoice" && (
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    sendRequest.current ||= crypto.randomUUID();
                    const result = await api<{ version: number }>(
                      `/invoices/${target.id}/send`,
                      {
                        method: "POST",
                        body: JSON.stringify({
                          expectedVersion: assignmentVersion.current,
                          requestId: sendRequest.current,
                          emailTemplateId:
                            channel === "Email" ? chosen : undefined,
                        }),
                      },
                    );
                    assignmentVersion.current = result.version;
                    await reload();
                    sendRequest.current = "";
                    setSent(true);
                    notify("Mock message sent");
                  } catch (e) {
                    if (e instanceof ApiError && e.status === 409)
                      setConflict(true);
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
                <Mail size={15} />
                {t("Send mock email")}
              </button>
            )}
            {document?.renderedSnapshot && (
              <button
                type="button"
                className="button"
                onClick={() => setSent(!sent)}
              >
                {t(sent ? "Current preview" : "View sent snapshot")}
              </button>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
