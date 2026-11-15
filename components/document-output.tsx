"use client";

import Link from "next/link";
import { useState } from "react";
import { hasAccess } from "@/lib/session";
import { useSession } from "./session-provider";
import { Eye, Mail, Printer } from "lucide-react";
import { api } from "@/lib/api";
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
      <button type="button" className="button" onClick={() => setOpen(true)}>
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
                  {t("Sent document snapshot")} · v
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
            {document && channel === "Document" && (
              <button
                type="button"
                className="button"
                disabled={busy || document.templateId === chosen}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api(
                      `/templates/assignment/${target.kind}/${target.id}`,
                      {
                        method: "PATCH",
                        body: JSON.stringify({ templateId: chosen }),
                      },
                    );
                    await reload();
                    notify("Document template updated.");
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
                    await api(`/invoices/${target.id}/send`, {
                      method: "POST",
                      body: JSON.stringify({
                        emailTemplateId:
                          channel === "Email" ? chosen : undefined,
                      }),
                    });
                    await reload();
                    setSent(true);
                    notify("Mock message sent");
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
