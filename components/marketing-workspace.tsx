"use client";

import { useState } from "react";
import { Copy, Plus, Send } from "lucide-react";
import { api } from "@/lib/api";
import {
  campaignContacts,
  campaignHtml,
  readValidation,
} from "@/lib/campaigns";
import type { DemoRecord } from "@/lib/replica";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Badge, Dialog, Field, PageHeading } from "./ui";
import { RecordGrid, type GridColumn } from "./record-grid";
import { RichTextEditor } from "./rich-text-editor";
import { TemplateFrame } from "./template-preview";
import { previewHtml } from "@/lib/template-renderer";

interface CampaignDraft {
  name: string;
  type: string;
  from: string;
  subject: string;
  html: string;
  message: string;
  contactIds: string[];
}
function draftOf(record?: DemoRecord, from = ""): CampaignDraft {
  return {
    name: String(record?.name || ""),
    type: String(record?.type || "Email"),
    from: String(record?.from || from),
    subject: String(record?.subject || ""),
    html: record
      ? campaignHtml(record)
      : "<p>親愛的車主您好，歡迎預約本月的行車安全檢查。</p>",
    message: String(record?.message || ""),
    contactIds: Array.isArray(record?.contactIds) ? record.contactIds : [],
  };
}
function CampaignEditor({
  record,
  onClose,
}: {
  record?: DemoRecord;
  onClose: () => void;
}) {
  const { db, reload, notify } = useWorkspace();
  const { t, dateLabel } = useI18n();
  const [saved, setSaved] = useState(record),
    [draft, setDraft] = useState(() => draftOf(record, db.settings.email));
  const [query, setQuery] = useState(""),
    [manual, setManual] = useState(false),
    [preview, setPreview] = useState(false),
    [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [sendId] = useState(() => crypto.randomUUID());
  const contacts = campaignContacts(db),
    visible = contacts.filter((row) =>
      `${row.name} ${row.email} ${row.phone}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    );
  const validation = saved ? readValidation(saved) : null,
    sent = saved?.status === "Sent";
  let snapshot: {
    html?: string;
    message?: string;
    contacts?: { name: string; address: string }[];
  } = {};
  try {
    snapshot = JSON.parse(String(saved?.deliverySnapshot || "{}"));
  } catch {
    /* Early demo campaigns retain their original message. */
  }
  function change(values: Partial<CampaignDraft>) {
    setDraft((current) => ({ ...current, ...values }));
  }
  async function saveDraft() {
    const row = await api<DemoRecord>(
      `/campaigns${saved ? `/${saved.id}` : ""}`,
      {
        method: saved ? "PATCH" : "POST",
        body: JSON.stringify({ ...draft, expectedVersion: saved?.version }),
      },
    );
    setSaved(row);
    await reload();
    return row;
  }
  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={sent ? "Campaign delivery" : "Send Mass Messages"}
      wide
      onClose={onClose}
    >
      <form
        method="post"
        action="/api/v1/campaigns"
        onSubmit={(event) => {
          event.preventDefault();
          void perform(async () => {
            await saveDraft();
            notify("Campaign saved for later.");
            onClose();
          });
        }}
      >
        <div className="dialog-body campaign-editor">
          <div className="section-heading">
            <Badge status={String(saved?.status || "Draft")} />
            <span>
              {t("Credits")} ·{" "}
              {Number(db.replica.preferences.diagnosticCredits ?? 25)}
            </span>
            {saved && (
              <small>
                {t("Created Date")} {dateLabel(saved.createdAt)}
              </small>
            )}
          </div>
          <div className="form-grid">
            <Field label={t("Campaign Name")}>
              <input
                required
                value={draft.name}
                disabled={sent}
                onChange={(event) => change({ name: event.target.value })}
              />
            </Field>
            <Field label={t("Campaign Type")}>
              <select
                value={draft.type}
                disabled={Boolean(saved)}
                onChange={(event) => change({ type: event.target.value })}
              >
                <option value="Email">{t("Email")}</option>
                <option value="SMS">{t("SMS")}</option>
              </select>
            </Field>
          </div>
          <p className="muted">
            {t("Campaign type cannot be changed after creation.")}
          </p>
          {!sent && (
            <section className="campaign-contacts">
              <div className="section-heading">
                <h3>{t("Select contacts")}</h3>
                <button
                  type="button"
                  className="button small"
                  onClick={() => setManual(true)}
                >
                  <Plus size={14} />
                  {t(
                    draft.type === "Email"
                      ? "Add New Email"
                      : "Add New Phone Number",
                  )}
                </button>
              </div>
              <input
                type="search"
                aria-label={t("Search contacts")}
                placeholder={t("Search by name, email or phone")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={
                    visible.length > 0 &&
                    visible.every((row) => draft.contactIds.includes(row.id))
                  }
                  onChange={(event) =>
                    change({
                      contactIds: event.target.checked
                        ? [
                            ...new Set([
                              ...draft.contactIds,
                              ...visible.map((row) => row.id),
                            ]),
                          ]
                        : draft.contactIds.filter(
                            (id) => !visible.some((row) => row.id === id),
                          ),
                    })
                  }
                />
                {t("Select all visible contacts")}
              </label>
              <div className="campaign-contact-list">
                {visible.map((contact) => (
                  <label key={contact.id}>
                    <input
                      type="checkbox"
                      checked={draft.contactIds.includes(contact.id)}
                      onChange={(event) =>
                        change({
                          contactIds: event.target.checked
                            ? [...draft.contactIds, contact.id]
                            : draft.contactIds.filter(
                                (id) => id !== contact.id,
                              ),
                        })
                      }
                    />
                    <strong>{contact.name}</strong>
                    <span>
                      {draft.type === "SMS"
                        ? contact.phone
                        : contact.email || t("Missing email")}
                    </span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    const row = await saveDraft();
                    const validated = await api<DemoRecord>(
                      `/campaigns/${row.id}/validate`,
                      {
                        method: "POST",
                        body: JSON.stringify({ expectedVersion: row.version }),
                      },
                    );
                    setSaved(validated);
                    await reload();
                  })
                }
              >
                {t("Validate Selected Contacts")}
              </button>
            </section>
          )}
          {validation && !sent && (
            <section className="contact-validation">
              <h3>{t("Validation results")}</h3>
              <p>
                {t("Valid Contacts (ready for sending)")} ·{" "}
                {validation.valid.length}
              </p>
              <p>
                {t("Invalid Contacts (excluded)")} · {validation.invalid.length}
              </p>
              {validation.invalid.map((row) => (
                <p key={row.id} className="validation-issue">
                  {row.name} · {row.address || "—"} · {t(row.reason)}
                </p>
              ))}
            </section>
          )}
          {draft.type === "Email" ? (
            <>
              <div className="form-grid">
                <Field label={t("From")}>
                  <input
                    type="email"
                    value={draft.from}
                    disabled={sent}
                    onChange={(event) => change({ from: event.target.value })}
                  />
                </Field>
                <Field label={t("Email Subject")}>
                  <input
                    value={draft.subject}
                    disabled={sent}
                    onChange={(event) =>
                      change({ subject: event.target.value })
                    }
                  />
                </Field>
              </div>
              <h3>{t("Email Body")}</h3>
              {sent ? (
                <TemplateFrame
                  html={previewHtml(snapshot.html || draft.html)}
                  title="Campaign preview"
                />
              ) : (
                <RichTextEditor
                  value={draft.html}
                  onChange={(html) => change({ html })}
                  compact
                />
              )}
            </>
          ) : (
            <Field label={t("Text message to be sent (160 chars)")}>
              <textarea
                rows={4}
                maxLength={160}
                value={sent ? snapshot.message || draft.message : draft.message}
                disabled={sent}
                onChange={(event) => change({ message: event.target.value })}
              />
              <small>{Array.from(draft.message).length} / 160</small>
            </Field>
          )}
          {sent && (
            <section>
              <h3>{t("Delivery recipients")}</h3>
              <p>
                {t("Sent")} · {Number(saved?.sent || 0)} ·{" "}
                {saved?.sentAt ? dateLabel(String(saved.sentAt)) : "—"}
              </p>
              {snapshot.contacts?.map((row) => (
                <p key={row.address}>
                  {row.name} · {row.address}
                </p>
              ))}
            </section>
          )}
          {error && (
            <p className="form-error" role="alert">
              {t(error)}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          <button className="button" type="button" onClick={onClose}>
            {t("Close")}
          </button>
          {!sent && (
            <>
              <button
                className="button"
                type="button"
                onClick={() => setPreview(true)}
              >
                {t("Preview")}
              </button>
              <button className="button" type="submit" disabled={busy}>
                {t("Save for Later")}
              </button>
              <button
                className="button primary"
                type="button"
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    const row = await saveDraft();
                    if (!readValidation(row)?.valid.length)
                      throw new Error(
                        "Validate the selected contacts before sending.",
                      );
                    setConfirm(true);
                  })
                }
              >
                <Send size={15} />
                {t("Send Now")}
              </button>
            </>
          )}
        </div>
      </form>
      {manual && (
        <Dialog
          title={
            draft.type === "Email" ? "Add New Email" : "Add New Phone Number"
          }
          onClose={() => setManual(false)}
        >
          <form
            method="post"
            action="/api/v1/campaigns/contacts"
            onSubmit={(event) => {
              event.preventDefault();
              const values = Object.fromEntries(
                new FormData(event.currentTarget),
              );
              void perform(async () => {
                const contact = await api<{ id: string }>(
                  "/campaigns/contacts",
                  { method: "POST", body: JSON.stringify(values) },
                );
                change({ contactIds: [...draft.contactIds, contact.id] });
                setManual(false);
                await reload();
              });
            }}
          >
            <div className="dialog-body">
              <Field label={t("Name")}>
                <input name="name" required />
              </Field>
              <Field label={t(draft.type === "Email" ? "Email" : "Phone")}>
                <input
                  name={draft.type === "Email" ? "email" : "phone"}
                  required
                />
              </Field>
              {error && (
                <p role="alert" className="form-error">
                  {t(error)}
                </p>
              )}
            </div>
            <div className="dialog-footer">
              <button className="button primary" type="submit" disabled={busy}>
                {t("Add contact")}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {(preview || confirm) && (
        <Dialog
          title={confirm ? "Confirm campaign send" : "Campaign preview"}
          wide
          onClose={() => {
            setPreview(false);
            setConfirm(false);
          }}
        >
          <div className="dialog-body">
            <h3>{draft.subject || draft.name}</h3>
            {confirm && (
              <p>
                {t("Send to {count} valid contacts for 1 mock credit.", {
                  count: validation?.valid.length || 0,
                })}
              </p>
            )}
            {draft.type === "Email" ? (
              <TemplateFrame
                html={previewHtml(draft.html)}
                title="Campaign preview"
              />
            ) : (
              <p className="sms-preview">{draft.message}</p>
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
              onClick={() => {
                setPreview(false);
                setConfirm(false);
              }}
            >
              {t("Cancel")}
            </button>
            {confirm && (
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    await api(`/campaigns/${saved!.id}/send`, {
                      method: "POST",
                      body: JSON.stringify({
                        expectedVersion: saved!.version,
                        requestId: sendId,
                      }),
                    });
                    await reload();
                    notify("Mock campaign sent.");
                    onClose();
                  })
                }
              >
                {t("Confirm Send")}
              </button>
            )}
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}

export function MarketingWorkspace() {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [editing, setEditing] = useState<DemoRecord | "new" | null>(null),
    [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const columns: GridColumn<DemoRecord>[] = [
    { key: "name", label: "Name", value: (row) => String(row.name) },
    {
      key: "createdAt",
      label: "Created Date",
      value: (row) => row.createdAt,
      kind: "date",
    },
    { key: "type", label: "Type", value: (row) => String(row.type) },
    {
      key: "status",
      label: "Status",
      value: (row) => String(row.status),
      kind: "status",
    },
    {
      key: "contacts",
      label: "Contacts",
      value: (row) => Number(row.contacts),
    },
    { key: "sent", label: "Sent", value: (row) => Number(row.sent) },
    {
      key: "sentAt",
      label: "Date sent",
      value: (row) => String(row.sentAt || ""),
    },
  ];
  return (
    <div className="page-enter">
      <PageHeading title="Marketing" description="">
        <button
          className="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await api("/account/credits", {
                method: "POST",
                body: JSON.stringify({
                  amount: 25,
                  requestId: crypto.randomUUID(),
                }),
              });
              await reload();
              notify("Mock credits added.");
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Could not save changes.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {t("Credits")} ·{" "}
          {Number(db.replica.preferences.diagnosticCredits ?? 25)} ·{" "}
          {t("Add 25 mock credits")}
        </button>
        <button className="button primary" onClick={() => setEditing("new")}>
          <Plus size={16} />
          {t("New Campaign")}
        </button>
      </PageHeading>
      {error && (
        <p role="alert" className="form-error">
          {t(error)}
        </p>
      )}
      <RecordGrid
        id="marketing-campaigns"
        title="Marketing"
        rows={db.replica.records.campaigns}
        columns={columns}
        dateValue={(row) => row.createdAt}
        onOpen={setEditing}
        onEdit={(row) => setEditing(row)}
        actions={(row) => (
          <button
            className="button small"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const copy = await api<DemoRecord>(
                  `/campaigns/${row.id}/duplicate`,
                  { method: "POST" },
                );
                await reload();
                setEditing(copy);
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Could not save changes.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <Copy size={13} />
            {t("Duplicate")}
          </button>
        )}
      />
      {editing && (
        <CampaignEditor
          key={editing === "new" ? "new" : editing.id}
          record={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
