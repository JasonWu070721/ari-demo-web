"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { useI18n } from "./i18n-provider";
import { useWorkspace } from "./workspace-provider";
import { Dialog } from "./ui";

export const documentColumns = [
  { key: "type", label: "Type" },
  { key: "description", label: "Description", required: true },
  { key: "quantity", label: "Quantity", required: true },
  { key: "price", label: "Price", required: true },
  { key: "cost", label: "Cost" },
  { key: "unit", label: "Unit" },
  { key: "taxable", label: "Taxable" },
  { key: "taxRate", label: "Tax rate" },
  { key: "declined", label: "Declined" },
];
export const defaultDocumentColumns = documentColumns.map(
  (column) => column.key,
);

export function DocumentColumnSettings({
  columns,
  onClose,
  onSaved,
}: {
  columns: string[];
  onClose: () => void;
  onSaved: (columns: string[]) => void;
}) {
  const { t } = useI18n();
  const { reload } = useWorkspace();
  const [selected, setSelected] = useState(columns);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog title="Edit Column Settings" onClose={onClose}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api("/view-preferences/document-editor", {
              method: "PATCH",
              body: JSON.stringify({ columns: selected }),
            });
            await reload();
            onSaved(selected);
            onClose();
          } catch (error) {
            setError((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dialog-body document-column-settings">
          {documentColumns.map((column) => (
            <label className="check-field" key={column.key}>
              <input
                type="checkbox"
                checked={selected.includes(column.key)}
                disabled={column.required}
                onChange={(event) =>
                  setSelected((previous) =>
                    event.target.checked
                      ? [...previous, column.key]
                      : previous.filter((key) => key !== column.key),
                  )
                }
              />
              {t(column.label)}
            </label>
          ))}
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
            onClick={() => setSelected(defaultDocumentColumns)}
          >
            {t("Restore defaults")}
          </button>
          <button type="button" className="button" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" className="button primary" disabled={busy}>
            {t(busy ? "Saving…" : "Save changes")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
