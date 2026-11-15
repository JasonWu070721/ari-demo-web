"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { useI18n } from "./i18n-provider";
import { useWorkspace } from "./workspace-provider";
import { Dialog } from "./ui";
import { DocumentPreview } from "./template-preview";

export function ServiceSticker({ id }: { id: string }) {
  const { t } = useI18n();
  const { reload, notify } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button type="button" className="button" onClick={() => setOpen(true)}>
        {t("Service Sticker")}
      </button>
      {open && (
        <Dialog title="Service Sticker" onClose={() => setOpen(false)}>
          <div className="dialog-body service-sticker-preview">
            <DocumentPreview
              target={{
                kind: "Reminder",
                id,
                formType: "Service Reminder",
                sticker: true,
              }}
            />
            {error && (
              <p className="form-error" role="alert">
                {t(error)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            <Link
              className="button"
              href="/settings/?panel=reminders"
              onClick={() => setOpen(false)}
            >
              {t("Sticker settings")}
            </Link>
            {["send", "sms"].map((action) => (
              <button
                className="button"
                disabled={busy}
                key={action}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await api(`/reminders/${id}/actions`, {
                      method: "POST",
                      body: JSON.stringify({
                        action: "send",
                        channel: action === "sms" ? "SMS" : "Email",
                        requestId: crypto.randomUUID(),
                      }),
                    });
                    await reload();
                    notify(
                      action === "sms" ? "Mock SMS sent." : "Mock message sent",
                    );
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
                {t(action === "sms" ? "Send mock SMS" : "Send mock email")}
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
}
