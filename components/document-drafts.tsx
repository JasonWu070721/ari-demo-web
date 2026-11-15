"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import type { DocumentDraft } from "@/lib/document-drafts";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Dialog } from "./ui";

export function draftEditorUrl(draft: DocumentDraft) {
  return `${draft.returnPath}?editDraft=${encodeURIComponent(draft.id)}`;
}
export function useDocumentFlow() {
  const query = useSearchParams(),
    { db } = useWorkspace();
  const draftId = query.get("draft") || "";
  const draft = (db.replica.documentDrafts || []).find(
    (row) => row.id === draftId && row.status === "Editing",
  );
  return {
    draft,
    draftId,
    vehicleId: draft?.values.vehicleId || query.get("vehicleId") || "",
    section: query.get("section") || "",
  };
}
export function DraftFlowBanner({ draftId }: { draftId: string }) {
  const { db } = useWorkspace(),
    { t } = useI18n();
  if (!draftId) return null;
  const draft = db.replica.documentDrafts?.find(
    (row) => row.id === draftId && row.status === "Editing",
  );
  return (
    <section
      className="document-flow-banner"
      aria-label={t("Document return path")}
    >
      {draft ? (
        <>
          <div>
            <strong>{t("Continue editing the same document")}</strong>
            <p>
              {draft.values.fields.title || t("Untitled document")} ·{" "}
              {
                db.vehicles.find((row) => row.id === draft.values.vehicleId)
                  ?.plate
              }
            </p>
          </div>
          <Link href={draftEditorUrl(draft)} className="button primary">
            {t("Back to document")}
          </Link>
        </>
      ) : (
        <p role="alert">
          {t("This draft is unavailable or has already been saved.")}
        </p>
      )}
    </section>
  );
}
export function DocumentDrafts() {
  const { db, modal, setModal, reload } = useWorkspace(),
    { t, dateLabel } = useI18n();
  const query = useSearchParams(),
    router = useRouter();
  const resumeId = query.get("editDraft") || "",
    opened = useRef("");
  const [open, setOpen] = useState(false),
    [removeId, setRemoveId] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const drafts = (db.replica.documentDrafts || []).filter(
    (row) => row.status === "Editing",
  );
  const draft = drafts.find((row) => row.id === resumeId);
  useEffect(() => {
    if (!resumeId) {
      opened.current = "";
      return;
    }
    if (!draft || opened.current === draft.id) return;
    opened.current = draft.id;
    setModal({
      type: "document",
      kind: draft.kind,
      id: draft.documentId,
      draft,
    });
  }, [draft, resumeId, setModal]);
  if (!drafts.length) return null;
  return (
    <>
      {!modal && (
        <div className="saved-draft-notice">
          <button
            className="button small"
            onClick={() => {
              setError("");
              setOpen(true);
            }}
          >
            {t("Saved document drafts")} ({drafts.length})
          </button>
        </div>
      )}
      {open && (
        <Dialog
          title="Saved document drafts"
          wide
          onClose={() => setOpen(false)}
        >
          <div className="dialog-body">
            {drafts.map((row) => (
              <article className="saved-draft-row" key={row.id}>
                <div>
                  <strong>
                    {row.values.fields.title || t("Untitled document")}
                  </strong>
                  <p>
                    {t(row.kind === "WorkOrder" ? "Job Card" : row.kind)} ·{" "}
                    {
                      db.vehicles.find(
                        (vehicle) => vehicle.id === row.values.vehicleId,
                      )?.plate
                    }{" "}
                    ·{" "}
                    {dateLabel(row.updatedAt, {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </p>
                </div>
                <button
                  className="button"
                  onClick={() => {
                    setOpen(false);
                    opened.current = row.id;
                    router.push(draftEditorUrl(row));
                    setModal({
                      type: "document",
                      kind: row.kind,
                      id: row.documentId,
                      draft: row,
                    });
                  }}
                >
                  {t("Continue editing")}
                </button>
                <button
                  className="button danger-outline"
                  onClick={() => setRemoveId(row.id)}
                >
                  {t("Discard draft")}
                </button>
              </article>
            ))}
            {error && (
              <p className="form-error" role="alert">
                {t(error)}
              </p>
            )}
          </div>
        </Dialog>
      )}
      {removeId && (
        <Dialog title="Discard draft" onClose={() => setRemoveId("")}>
          <div className="dialog-body">
            <p>{t("Discard this saved document draft?")}</p>
            {error && (
              <p role="alert" className="form-error">
                {t(error)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            <button className="button" onClick={() => setRemoveId("")}>
              {t("Cancel")}
            </button>
            <button
              className="button danger-outline"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await api(`/document-drafts/${removeId}`, {
                    method: "DELETE",
                  });
                  await reload();
                  setRemoveId("");
                } catch (error) {
                  setError((error as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("Discard draft")}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

export function useDraftTransfer() {
  const flow = useDocumentFlow(),
    router = useRouter(),
    { reload } = useWorkspace();
  async function transfer(values: Record<string, unknown>) {
    if (!flow.draft)
      throw new Error("This draft is unavailable or has already been saved.");
    const next = await api<DocumentDraft>(
      `/document-drafts/${flow.draft.id}/append`,
      {
        method: "POST",
        body: JSON.stringify({
          ...values,
          vehicleId: flow.draft.values.vehicleId,
          expectedVersion: flow.draft.version,
          requestId: crypto.randomUUID(),
        }),
      },
    );
    await reload();
    router.push(draftEditorUrl(next));
  }
  return { ...flow, transfer };
}
