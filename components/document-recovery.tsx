"use client";
import { useRef, useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import type { DocumentDraft, DocumentDraftValues } from "@/lib/document-drafts";
import type { DocumentRecovery as Recovery } from "@/lib/document-recovery";
import { valuesFromDocument } from "@/lib/document-recovery";
import { money } from "@/lib/format";
import { hasAccess } from "@/lib/session";
import { Dialog, TableRegion } from "./ui";
import { useWorkspace } from "./workspace-provider";
import { useSession } from "./session-provider";
import { useI18n } from "./i18n-provider";

export function DocumentRecovery({
  draftId,
  kind,
  values,
  onClose,
  onRecovered,
}: {
  draftId: string;
  kind: DocumentDraft["kind"];
  values: DocumentDraftValues;
  onClose: () => void;
  onRecovered: (draft: DocumentDraft) => void;
}) {
  const { t } = useI18n(),
    { db, reload } = useWorkspace(),
    { session } = useSession();
  const {
    data,
    error: loadError,
    mutate,
  } = useSWR<Recovery>(`/document-drafts/${draftId}/recovery`, (path: string) =>
    api<Recovery>(path),
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const requests = useRef<Record<string, string>>({});
  const latest = data?.document ? valuesFromDocument(data.document) : undefined;
  async function recover(action: "copy" | "rebase" | "reload") {
    if (!data) return;
    setBusy(true);
    setError("");
    requests.current[action] ||= crypto.randomUUID();
    try {
      const draft = await api<DocumentDraft>(
        `/document-drafts/${draftId}/recover`,
        {
          method: "POST",
          body: JSON.stringify({
            action,
            kind,
            values,
            expectedVersion: data.draft.version,
            expectedDocumentVersion: data.documentVersion,
            requestId: requests.current[action],
          }),
        },
      );
      await reload();
      onRecovered(draft);
    } catch (error) {
      setError((error as Error).message);
      await mutate();
    } finally {
      setBusy(false);
    }
  }
  const fieldLabels = {
    title: "Service title",
    number: "Document number",
    poNumber: "PO number",
    invoiceDate: "Invoice date",
    orderDate: "Order date",
    scheduledDate: "Scheduled date",
    notes: "Notes",
    labels: "Labels",
    status: "Status",
    technician: "Technician",
    priority: "Priority",
    odoIn: "ODO in",
    odoOut: "ODO out",
    createdAt: "Created date & time",
    wipAt: "WIP date & time",
    completedAt: "Completed date & time",
    paidAt: "Paid date & time override",
    signature: "Customer Signature",
    templateId: "Document template",
  };
  return (
    <Dialog title="Resolve document conflict" wide onClose={onClose}>
      <div className="dialog-body document-conflict">
        <p>
          {t(
            "Review the latest document and your draft before choosing how to continue.",
          )}
        </p>
        {(error || loadError) && (
          <p role="alert" className="form-error">
            {t(error || loadError.message)}
          </p>
        )}
        {!data ? (
          <p role="status">{t("Loading…")}</p>
        ) : (
          <>
            <p>
              {t("Draft version")} {data.draft.version} ·{" "}
              {t("Latest document version")}{" "}
              {data.documentVersion ?? t("Deleted")}
            </p>
            <button
              className="button small"
              disabled={busy}
              onClick={() => void mutate()}
            >
              {t("Refresh comparison")}
            </button>
            {latest && (
              <TableRegion label="Document conflict comparison">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t("Field")}</th>
                      <th>{t("Latest document")}</th>
                      <th>{t("Your draft")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(fieldLabels)
                      .filter(
                        ([key]) =>
                          String(values.fields[key] || "") !==
                          String(latest.fields[key] || ""),
                      )
                      .map(([key, label]) => (
                        <tr key={key}>
                          <th>{t(label)}</th>
                          <td>{t(latest.fields[key] || "—")}</td>
                          <td>{t(values.fields[key] || "—")}</td>
                        </tr>
                      ))}
                    <tr>
                      <th>{t("Customer")}</th>
                      <td>
                        {
                          db.customers.find(
                            (row) => row.id === latest.customerId,
                          )?.name
                        }
                      </td>
                      <td>
                        {
                          db.customers.find(
                            (row) => row.id === values.customerId,
                          )?.name
                        }
                      </td>
                    </tr>
                    <tr>
                      <th>{t("Vehicle")}</th>
                      <td>
                        {
                          db.vehicles.find((row) => row.id === latest.vehicleId)
                            ?.plate
                        }
                      </td>
                      <td>
                        {
                          db.vehicles.find((row) => row.id === values.vehicleId)
                            ?.plate
                        }
                      </td>
                    </tr>
                  </tbody>
                </table>
              </TableRegion>
            )}
            <div className="conflict-line-items">
              {(
                [
                  ["Latest document", latest],
                  ["Your draft", values],
                ] as const
              ).map(([label, snapshot]) => (
                <section key={label}>
                  <h3>{t(label)}</h3>
                  {snapshot ? (
                    <>
                      <ul>
                        {snapshot.items.map((item) => (
                          <li key={item.id}>
                            {item.name || t("Untitled item")} · {item.quantity}{" "}
                            × {money(item.price)}{" "}
                            {item.declined && `(${t("Declined")})`}
                          </li>
                        ))}
                      </ul>
                      <p>
                        {t("Discount")} · {money(snapshot.discount)}
                      </p>
                    </>
                  ) : (
                    <p>
                      {t(
                        "The original document is unavailable. You can save your draft as a new document.",
                      )}
                    </p>
                  )}
                </section>
              ))}
            </div>
            <p>
              {t(
                "Apply draft changes keeps your current editor values and updates its base version. Load latest replaces the editor values with the latest document.",
              )}
            </p>
          </>
        )}
      </div>
      <div className="dialog-footer">
        <button className="button" disabled={busy} onClick={onClose}>
          {t("Cancel")}
        </button>
        <button
          className="button"
          disabled={busy || !data?.document}
          onClick={() => void recover("reload")}
        >
          {t("Load latest document")}
        </button>
        <button
          className="button"
          disabled={busy || !data?.document}
          onClick={() => void recover("rebase")}
        >
          {t("Apply draft changes to latest version")}
        </button>
        <button
          className="button primary"
          disabled={
            busy ||
            !data ||
            !hasAccess(
              session,
              kind === "WorkOrder"
                ? "Work orders"
                : kind === "Estimate"
                  ? "Estimates"
                  : "Invoices",
              "Create",
            )
          }
          onClick={() => void recover("copy")}
        >
          {t("Save as new document")}
        </button>
      </div>
    </Dialog>
  );
}
