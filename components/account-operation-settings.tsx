"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Dialog, Field } from "./ui";

const toggles = [
  ["liveSyncDisabled", "Deactivate Live Sync"],
  ["hidePayNow", "Hide Pay Now button"],
  ["shortcutsDisabled", "Deactivate Shortcuts Menu"],
  ["includeDefaultParts", "Include Default Parts in Dropdowns"],
  ["hideLocalActivityNotifications", "Hide Local Activity Notifications"],
  ["hideClientActivityNotifications", "Hide Client Activity Notifications"],
] as const;
export function AccountOperationSettings() {
  const { db, reload, notify } = useWorkspace();
  const { t, dateLabel } = useI18n();
  const [draft, setDraft] = useState(() =>
    Object.fromEntries(
      toggles.map(([key]) => [key, db.replica.preferences[key] === true]),
    ),
  );
  const [dialog, setDialog] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function perform(
    path: string,
    body: unknown,
    message: string,
    method = "POST",
  ) {
    setBusy(true);
    setError("");
    try {
      await api(path, { method, body: JSON.stringify(body) });
      await reload();
      notify(message);
      setDialog("");
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="account-operation-settings">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void perform(
            "/preferences",
            draft,
            "Account preferences saved.",
            "PATCH",
          );
        }}
      >
        <div className="account-toggle-list">
          {toggles.map(([key, label]) => (
            <label className="checkbox-label" key={key}>
              <input
                type="checkbox"
                checked={draft[key]}
                onChange={(event) =>
                  setDraft({ ...draft, [key]: event.target.checked })
                }
              />
              {t(label)}
            </label>
          ))}
        </div>
        <button className="button primary" disabled={busy}>
          {t("Save changes")}
        </button>
      </form>
      <div className="record-actions">
        <button
          className="button"
          disabled={busy}
          onClick={() =>
            void perform(
              "/account/reset-columns",
              {},
              "Default columns restored.",
            )
          }
        >
          {t("Restore Default Columns")}
        </button>
        <button
          className="button"
          onClick={() => {
            setDialog("password");
            setError("");
          }}
        >
          {t("Change Password")}
        </button>
        <button
          className="button danger-outline"
          onClick={() => {
            setDialog("delete");
            setError("");
          }}
        >
          {t("Delete Account")}
        </button>
      </div>
      {db.replica.preferences.accountDeletionRequestedAt && (
        <p role="status">
          {t("Mock deletion requested")} ·{" "}
          {dateLabel(String(db.replica.preferences.accountDeletionRequestedAt))}
        </p>
      )}
      {error && !dialog && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      {dialog && (
        <Dialog
          title={dialog === "password" ? "Reset Password" : "Delete Account"}
          onClose={() => setDialog("")}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const data = Object.fromEntries(
                new FormData(event.currentTarget),
              );
              void perform(
                dialog === "password"
                  ? "/account/password-reset"
                  : "/account/delete-request",
                data,
                dialog === "password"
                  ? "Mock password reset email sent."
                  : "Mock account deletion requested.",
              );
            }}
          >
            <div className="dialog-body">
              {dialog === "password" ? (
                <Field label={t("Email")}>
                  <input
                    type="email"
                    name="email"
                    required
                    defaultValue={db.settings.email}
                  />
                </Field>
              ) : (
                <>
                  <p>
                    {t(
                      "This demo records an account deletion request in browser storage.",
                    )}
                  </p>
                  <Field label={t("Type DELETE to confirm")}>
                    <input required pattern="DELETE" name="confirmation" />
                  </Field>
                </>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {t(error)}
                </p>
              )}
            </div>
            <div className="dialog-footer">
              <button
                type="button"
                className="button"
                onClick={() => setDialog("")}
              >
                {t("Cancel")}
              </button>
              <button
                className={`button ${dialog === "delete" ? "danger" : "primary"}`}
                disabled={busy}
              >
                {t(dialog === "password" ? "Send" : "Confirm request")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}
