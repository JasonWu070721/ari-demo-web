"use client";

import { useRef, useState, type FormEvent } from "react";
import { Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import {
  packageLine,
  packageLines,
  packageSubtotal,
  type PackageLine,
} from "@/lib/canned-jobs";
import type { DemoRecord } from "@/lib/replica";
import { money } from "@/lib/format";
import { roundMoney } from "@/lib/payments";
import { changeLaborPricing } from "@/lib/document-lines";
import { hasAccess } from "@/lib/session";
import { useI18n } from "./i18n-provider";
import { useSession } from "./session-provider";
import { useWorkspace } from "./workspace-provider";
import { Dialog, Field } from "./ui";
import styles from "./operations.module.css";

function PackageEditor({
  record,
  duplicate = false,
  onClose,
}: {
  record?: DemoRecord;
  duplicate?: boolean;
  onClose: () => void;
}) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [lines, setLines] = useState(() =>
    packageLines(db, record).map((line) => ({
      ...line,
      id: duplicate ? crypto.randomUUID() : line.id,
    })),
  );
  const [priceMode, setPriceMode] = useState(
    String(record?.priceMode || (record ? "Fixed" : "Calculated")),
  );
  const [price, setPrice] = useState(
    Number(record?.price ?? packageSubtotal(packageLines(db, record))),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(crypto.randomUUID());
  const subtotal = packageSubtotal(lines);
  function update(id: string, change: Partial<PackageLine>) {
    setLines((previous) =>
      previous.map((line) => {
        if (line.id !== id) return line;
        if (
          line.type === "Labor" &&
          ["pricingMode", "hours", "rate", "fixedRate"].some((key) =>
            Object.hasOwn(change, key),
          )
        ) {
          return {
            ...line,
            ...changeLaborPricing({ ...line, type: "Labor" }, change),
          };
        }
        return { ...line, ...change };
      }),
    );
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      await api(
        `/inventory/packages${record && !duplicate ? `/${record.id}` : ""}`,
        {
          method: record && !duplicate ? "PATCH" : "POST",
          body: JSON.stringify({
            name: form.get("name"),
            description: form.get("description"),
            notes: form.get("notes"),
            items: lines,
            priceMode,
            price: priceMode === "Calculated" ? subtotal : price,
            expectedVersion: Number(record?.version || 1),
            requestId: requestId.current,
          }),
        },
      );
      await reload();
      notify("Canned job saved.");
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={
        duplicate
          ? "Duplicate canned job"
          : record
            ? "Edit canned job"
            : "New canned job"
      }
      wide
      onClose={onClose}
    >
      <form action="/api/v1/inventory/packages" method="post" onSubmit={save}>
        <div className="dialog-body">
          <div className="form-grid">
            <Field label={t("Package name")}>
              <input
                name="name"
                required
                defaultValue={
                  String(record?.name || "") +
                  (duplicate ? ` ${t("Copy")}` : "")
                }
              />
            </Field>
            <Field label={t("Description")}>
              <input
                name="description"
                defaultValue={String(record?.description || "")}
              />
            </Field>
          </div>
          <div className={styles.toolbar}>
            <h3>{t("Parts and labor")}</h3>
            <div className={styles.actions}>
              {(["Part", "Labor"] as const).map((type) => (
                <button
                  key={type}
                  className="button small"
                  type="button"
                  onClick={() =>
                    setLines((previous) => [...previous, packageLine(db, type)])
                  }
                >
                  <Plus size={14} />
                  {t(type === "Part" ? "Add part" : "Add labor")}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.packageLines}>
            {lines.map((line, index) => (
              <fieldset key={line.id} className={styles.packageLine}>
                <legend>
                  {t(line.type)} {index + 1}
                </legend>
                <div className={styles.lineFields}>
                  <Field
                    label={t(line.type === "Part" ? "Part" : "Labor service")}
                  >
                    <select
                      value={line.referenceId}
                      onChange={(event) =>
                        update(line.id, {
                          ...packageLine(db, line.type, event.target.value),
                          id: line.id,
                        })
                      }
                    >
                      <option value="">{t("Manual item")}</option>
                      {(line.type === "Part"
                        ? db.parts
                        : db.replica.records.services
                      ).map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t("Item name")}>
                    <input
                      required
                      value={line.name}
                      onChange={(event) =>
                        update(line.id, { name: event.target.value })
                      }
                    />
                  </Field>
                  {line.type === "Labor" && (
                    <Field label={t("Labor type")}>
                      <select
                        value={line.pricingMode || "Hourly"}
                        onChange={(event) =>
                          update(line.id, {
                            pricingMode: event.target.value as
                              "Hourly" | "Fixed",
                          })
                        }
                      >
                        <option value="Hourly">{t("Hourly")}</option>
                        <option value="Fixed">{t("Fixed rate")}</option>
                      </select>
                    </Field>
                  )}
                  <Field label={t(line.type === "Part" ? "Quantity" : "Hours")}>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      disabled={
                        line.type === "Labor" && line.pricingMode === "Fixed"
                      }
                      value={
                        line.type === "Labor"
                          ? (line.hours ?? line.quantity)
                          : line.quantity
                      }
                      onChange={(event) =>
                        update(line.id, {
                          ...(line.type === "Labor"
                            ? { hours: Number(event.target.value) }
                            : { quantity: Number(event.target.value) }),
                        })
                      }
                    />
                  </Field>
                  <Field
                    label={t(
                      line.type === "Part"
                        ? "Unit price"
                        : line.pricingMode === "Fixed"
                          ? "Fixed rate"
                          : "Rate per hour",
                    )}
                  >
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={line.price}
                      onChange={(event) =>
                        update(
                          line.id,
                          line.type === "Labor"
                            ? line.pricingMode === "Fixed"
                              ? { fixedRate: Number(event.target.value) }
                              : { rate: Number(event.target.value) }
                            : { price: Number(event.target.value) },
                        )
                      }
                    />
                  </Field>
                  <div className={styles.lineTotal}>
                    <small>{t("Total")}</small>
                    <strong>
                      {money(roundMoney(line.quantity * line.price))}
                    </strong>
                    <button
                      className="icon-button"
                      type="button"
                      aria-label={`${t("Remove item")} ${line.name || index + 1}`}
                      onClick={() =>
                        setLines((previous) =>
                          previous.filter((row) => row.id !== line.id),
                        )
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                <Field label={t("Description")}>
                  <input
                    value={line.description}
                    onChange={(event) =>
                      update(line.id, { description: event.target.value })
                    }
                  />
                </Field>
              </fieldset>
            ))}
            {!lines.length && (
              <p className="empty-hint">
                {t("Add parts or labor to the package first.")}
              </p>
            )}
          </div>
          <div className={styles.packageTotals}>
            <span>
              {t("Items subtotal")} <strong>{money(subtotal)}</strong>
            </span>
            <Field label={t("Package price")}>
              <input
                aria-label={t("Package price")}
                type="number"
                min="0"
                step="0.01"
                required
                value={priceMode === "Calculated" ? subtotal : price}
                onChange={(event) => {
                  setPrice(Number(event.target.value));
                  setPriceMode("Fixed");
                }}
              />
            </Field>
            <button
              type="button"
              className="button"
              onClick={() => {
                setPrice(subtotal);
                setPriceMode("Calculated");
              }}
            >
              {t("Update Total")}
            </button>
            <span>
              {t(
                priceMode === "Calculated"
                  ? "Calculated from line items"
                  : "Fixed package total",
              )}
            </span>
          </div>
          <Field label={t("Notes")}>
            <textarea
              name="notes"
              rows={2}
              defaultValue={String(record?.notes || "")}
            />
          </Field>
          {error && (
            <p role="alert" className="form-error">
              {t(error)}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          <button type="button" className="button" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button
            className="button primary"
            type="submit"
            disabled={busy || !lines.length}
          >
            {t(busy ? "Saving…" : "Save changes")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function CannedJobs() {
  const { db, reload, notify } = useWorkspace();
  const { session } = useSession();
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState<{
    record?: DemoRecord;
    duplicate?: boolean;
  } | null>(null);
  const [deleting, setDeleting] = useState<DemoRecord | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const jobs = db.replica.records.packages.filter((row) =>
    `${row.name} ${row.description || ""} ${row.price || 0}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="embedded-resource">
      <div className={styles.toolbar}>
        <input
          className={styles.search}
          type="search"
          aria-label={t("Search canned jobs")}
          placeholder={t("Search canned jobs")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {hasAccess(session, "Inventory", "Create") && (
          <button className="button primary" onClick={() => setEditor({})}>
            <Plus size={16} />
            {t("New canned job")}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="form-error">
          {t(error)}
        </p>
      )}
      <div className={styles.cards}>
        {jobs.map((row) => {
          const items = packageLines(db, row);
          return (
            <article className={styles.card} key={row.id}>
              <h3>{row.name}</h3>
              {row.description && <p>{row.description}</p>}
              <p>
                {t("Package items")} · {items.length}
              </p>
              <ul>
                {items.map((line, index) => (
                  <li key={line.id || index}>
                    <span>
                      {t(line.type)} · {line.name}
                    </span>
                    <strong>
                      {line.quantity} × {money(line.price)}
                    </strong>
                  </li>
                ))}
              </ul>
              <div className={styles.cardFooter}>
                <strong>{money(Number(row.price || 0))}</strong>
                <div className={styles.actions}>
                  {hasAccess(session, "Inventory", "Edit") && (
                    <button
                      className="icon-button"
                      aria-label={`${t("Edit")} ${row.name}`}
                      onClick={() => setEditor({ record: row })}
                    >
                      <Pencil size={16} />
                    </button>
                  )}
                  {hasAccess(session, "Inventory", "Create") && (
                    <button
                      className="icon-button"
                      aria-label={`${t("Duplicate")} ${row.name}`}
                      onClick={() =>
                        setEditor({ record: row, duplicate: true })
                      }
                    >
                      <Copy size={16} />
                    </button>
                  )}
                  {hasAccess(session, "Inventory", "Delete") && (
                    <button
                      className="icon-button"
                      aria-label={`${t("Delete")} ${row.name}`}
                      onClick={() => {
                        setError("");
                        setDeleting(row);
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {!jobs.length && <p className="empty-hint">{t("No matching records")}</p>}
      {editor && (
        <PackageEditor
          record={editor.record}
          duplicate={editor.duplicate}
          onClose={() => setEditor(null)}
        />
      )}
      {deleting && (
        <Dialog title="Delete canned job" onClose={() => setDeleting(null)}>
          <div className="dialog-body">
            <p>{t("Move this canned job to the trash?")}</p>
            <strong>{deleting.name}</strong>
            {error && (
              <p role="alert" className="form-error">
                {t(error)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            <button className="button" onClick={() => setDeleting(null)}>
              {t("Cancel")}
            </button>
            <button
              className="button danger-outline"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await api("/delete-records", {
                    method: "POST",
                    body: JSON.stringify({
                      resource: "packages",
                      ids: [deleting.id],
                    }),
                  });
                  await reload();
                  notify("Record deleted.");
                  setDeleting(null);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t(busy ? "Saving…" : "Delete")}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
