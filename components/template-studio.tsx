"use client";

/* eslint-disable @next/next/no-img-element -- Editor previews display browser-local image data URLs. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  Code,
  Copy,
  Download,
  Eye,
  FileText,
  History,
  ImagePlus,
  Info,
  LayoutTemplate,
  Monitor,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Smartphone,
  Sparkles,
  Undo2,
  Upload,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  asTemplate,
  createEmailBlock,
  defaultDocumentHtml,
  defaultEmailDesign,
  documentTypes,
  emailDesignHtml,
  emailEvents,
  parseEmailDesign,
  templateFonts,
  templatePlaceholders,
  templateStyles,
  type TemplateChannel,
  type TemplateDraft,
  type TemplateJob,
  type TemplateRecord,
  type TemplateRevision,
} from "@/lib/templates";
import {
  previewHtml,
  maskTemplateImages,
  restoreTemplateImages,
  sanitizeTemplateHtml,
} from "@/lib/template-renderer";
import { useI18n } from "./i18n-provider";
import { useWorkspace } from "./workspace-provider";
import { Badge, Dialog, Field, PageHeading } from "./ui";
import {
  DocumentPreview,
  downloadTemplate,
  TemplateFrame,
} from "./template-preview";
import { RichTextEditor, readImage } from "./rich-text-editor";
import { EmailTemplateBuilder } from "./email-template-builder";

const names: Record<string, string> = {
  "Payment Receipt": "付款收據",
  Invoice: "維修發票",
  Estimate: "維修估價",
  "Job Card": "施工單",
  "Gate Pass": "放行單",
  Statement: "客戶對帳單",
  "Vehicle History": "車輛維修紀錄",
  Payslip: "員工薪資單",
  Inspection: "車輛檢查報告",
  "Service Reminder": "保養提醒",
  "Job Completed": "維修完工",
  "Appointment Confirmation": "預約確認",
  "Discount Coupons": "優惠通知",
  "Client Portal": "客戶入口",
};

function createDraft(
  channel: TemplateChannel,
  type = "Invoice",
): TemplateDraft {
  const design = channel === "Email" ? defaultEmailDesign(type) : undefined;
  return {
    name: `${names[type] || "自訂"}${channel === "Email" ? "郵件模板" : "模板"}`,
    channel,
    type,
    style: "Default",
    customLayout: false,
    font: "Arial",
    html: design ? emailDesignHtml(design) : defaultDocumentHtml(type),
    design,
  };
}

function recordDraft(record: TemplateRecord): TemplateDraft {
  return {
    customLayout: record.customLayout === true,
    name: record.name,
    channel: record.channel,
    type: record.type,
    style: record.style,
    font: record.font,
    html: record.html,
    design: parseEmailDesign(record.design) ?? undefined,
  };
}

function PlaceholderBrowser({
  onInsert,
}: {
  onInsert: (token: string) => void;
}) {
  const { t } = useI18n();
  const { notify } = useWorkspace();
  const [search, setSearch] = useState("");
  const filtered = templatePlaceholders.filter((row) =>
    `${row.key} ${row.label} ${t(row.label)}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const groups = [...new Set(filtered.map((row) => row.group))];
  return (
    <div className="placeholder-browser">
      <label className="editor-search">
        <Search size={15} />
        <input
          aria-label={t("Search placeholders")}
          placeholder={t("Search placeholders")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {groups.map((group) => (
        <details key={group} open={search ? true : undefined}>
          <summary>{t(group)}</summary>
          <div>
            {filtered
              .filter((row) => row.group === group)
              .map((row) => (
                <div className="placeholder-item" key={row.key}>
                  <button
                    type="button"
                    onClick={() => onInsert(`\u0024{${row.key}}`)}
                    title={t("Insert placeholder")}
                  >
                    <span>{t(row.label)}</span>
                    <code>{`\u0024{${row.key}}`}</code>
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={t("Copy placeholder")}
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(`\u0024{${row.key}}`)
                        .then(() => notify("Placeholder copied."))
                        .catch(() => notify("Could not copy the link."));
                    }}
                  >
                    <Copy size={12} />
                  </button>
                </div>
              ))}
          </div>
        </details>
      ))}
    </div>
  );
}

function TemplateStudio({
  record,
  channel,
  onClose,
}: {
  record?: TemplateRecord;
  channel: TemplateChannel;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { db, reload, notify } = useWorkspace();
  const [saved, setSaved] = useState(record);
  const [backup, setBackup] = useState<TemplateDraft | undefined>(() =>
    record && db.replica.templateBackups?.[record.id]
      ? recordDraft(db.replica.templateBackups[record.id])
      : undefined,
  );
  const [history, setHistory] = useState<{
    past: TemplateDraft[];
    draft: TemplateDraft;
    future: TemplateDraft[];
  }>(() => ({
    past: [],
    draft: record ? recordDraft(record) : createDraft(channel),
    future: [],
  }));
  const { draft } = history;
  const [baseline, setBaseline] = useState(() => JSON.stringify(draft));
  const dirty = JSON.stringify(draft) !== baseline;
  const editor = useRef<Editor | null>(null);
  const htmlInput = useRef<HTMLTextAreaElement>(null);
  const ready = useCallback((value: Editor | null) => {
    editor.current = value;
  }, []);
  const [mode, setMode] = useState("Editor");
  const [mobile, setMobile] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const [popup, setPopup] = useState<
    | "info"
    | "gallery"
    | "import"
    | "ai"
    | "history"
    | "discard"
    | "reset"
    | null
  >(null);
  const [revisions, setRevisions] = useState<TemplateRevision[]>([]);
  const [htmlSource, setHtmlSource] = useState(draft.html);
  const [prompt, setPrompt] = useState("");
  const [job, setJob] = useState<TemplateJob>();
  const [beforeAi, setBeforeAi] = useState<TemplateDraft>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [importText, setImportText] = useState("");
  const [importName, setImportName] = useState("");
  const [image, setImage] = useState("");
  const [imageName, setImageName] = useState("");
  const [jobError, setJobError] = useState("");
  const [conflict, setConflict] = useState(false);
  const update = useCallback(
    (next: TemplateDraft) =>
      setHistory((current) => ({
        past: [...current.past.slice(-79), current.draft],
        draft: next,
        future: [],
      })),
    [],
  );
  const changeHtml = (html: string) => update({ ...draft, html });
  const changeDesign = (design: NonNullable<TemplateDraft["design"]>) =>
    update({
      ...draft,
      font: design.fontFamily,
      design,
      html: emailDesignHtml(design),
    });
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);
  useEffect(() => {
    if (!job || !["Pending", "Running"].includes(job.status)) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void api<TemplateJob>(`/templates/${job.templateId}/jobs/${job.id}`)
        .then((next) => {
          if (!cancelled) setJob(next);
        })
        .catch((e) => {
          if (!cancelled) {
            setJobError(e instanceof Error ? e.message : "Simulation failed.");
            setJob({ ...job, status: "Failed" });
          }
        });
    }, 650);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [job]);
  async function save(asNew = false) {
    setBusy(true);
    setError("");
    try {
      const current = await api<TemplateRecord>(
        `/templates${saved && !asNew ? `/${saved.id}` : ""}`,
        {
          method: saved && !asNew ? "PATCH" : "POST",
          body: JSON.stringify({
            ...draft,
            design: draft.design ?? "",
            name: asNew ? `${draft.name}（副本）` : draft.name,
            expectedVersion: saved?.version,
          }),
        },
      );
      setSaved(current);
      if (backup && (!saved || asNew))
        await api(`/templates/${current.id}/backup`, {
          method: "POST",
          body: JSON.stringify({
            ...backup,
            design: backup.design ?? "",
            expectedVersion: current.version,
          }),
        });
      const next = recordDraft(current);
      setHistory({ past: [], draft: next, future: [] });
      setBaseline(JSON.stringify(next));
      setConflict(false);
      await reload();
      notify("Template saved.");
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Could not save changes.";
      setError(message);
      setConflict(message.includes("newer saved version"));
    } finally {
      setBusy(false);
    }
  }
  function showMode(next: string) {
    if (next === mode) return;
    if (mode === "HTML" && htmlSource !== draft.html && next !== "HTML") {
      setError("Apply HTML before saving or switching views.");
      return;
    }
    if (next === "HTML") setHtmlSource(draft.html);
    setMode(next);
  }
  function insertToken(token: string) {
    if (mode === "HTML" && htmlInput.current) {
      const area = htmlInput.current;
      setHtmlSource(
        htmlSource.slice(0, area.selectionStart) +
          token +
          htmlSource.slice(area.selectionEnd),
      );
      area.focus();
      return;
    }
    if (channel === "Document" && mode === "Editor" && editor.current)
      editor.current.chain().focus().insertContent(token).run();
    else if (channel === "Email" && draft.design) {
      const block = createEmailBlock("Paragraph");
      block.html = `<p>${token}</p>`;
      changeDesign({
        ...draft.design,
        blocks: [...draft.design.blocks, block],
      });
    } else update({ ...draft, html: `${draft.html}<p>${token}</p>` });
  }
  async function startJob(kind: "ai-edit" | "image-import") {
    setBusy(true);
    setJobError("");
    try {
      const result = await api<TemplateJob>(
        `/templates/${saved?.id || "draft"}/jobs`,
        {
          method: "POST",
          body: JSON.stringify({
            kind,
            prompt,
            html: draft.html,
            version: saved?.version || 0,
            imageData: image,
          }),
        },
      );
      setJob(result);
    } catch (e) {
      setJobError(e instanceof Error ? e.message : "Simulation failed.");
    } finally {
      setBusy(false);
    }
  }
  function importTemplate() {
    try {
      let next = { ...draft };
      if (
        importName.toLowerCase().endsWith(".json") ||
        importText.trim().startsWith("{")
      ) {
        const parsed = JSON.parse(importText);
        if (parsed.channel && parsed.channel !== channel)
          throw new Error("Choose a valid template channel.");
        if (parsed.name && typeof parsed.name === "string")
          next.name = parsed.name;
        if (parsed.font && templateFonts.includes(parsed.font))
          next.font = parsed.font;
        if (parsed.style && templateStyles.includes(parsed.style))
          next.style = parsed.style;
        if (
          parsed.type &&
          (channel === "Email" ? emailEvents : documentTypes).some(
            (type) => type === parsed.type,
          )
        )
          next.type = parsed.type;
        const design = parseEmailDesign(parsed.design ?? parsed);
        if (design && channel === "Email")
          next = { ...next, design, html: emailDesignHtml(design) };
        else if (
          typeof parsed.html === "string" &&
          (!parsed.channel || parsed.channel === channel)
        )
          next = {
            ...next,
            html: restoreTemplateImages(parsed.html),
            design: undefined,
          };
        else throw new Error("The template JSON is invalid.");
      } else {
        if (!importText.trim())
          throw new Error("Choose a template file or paste HTML.");
        next = {
          ...next,
          html: restoreTemplateImages(importText),
          design: undefined,
        };
      }
      update(next);
      setPopup(null);
      setMode(next.design ? "Editor" : channel === "Email" ? "HTML" : "Editor");
      setHtmlSource(next.html);
      setError("");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The template JSON is invalid.",
      );
    }
  }
  const working = !!job && ["Pending", "Running"].includes(job.status);
  const hasRawChanges = mode === "HTML" && htmlSource !== draft.html;
  const exportDraft = hasRawChanges
    ? { ...draft, html: htmlSource, design: undefined }
    : draft;
  function requestClose() {
    if (dirty || hasRawChanges || working) setPopup("discard");
    else onClose();
  }
  return (
    <Dialog
      title={saved ? "Edit template" : "New template"}
      wide
      onClose={onClose}
      onRequestClose={requestClose}
    >
      <div className="template-studio">
        <div className="studio-meta">
          <Field label={t("Template name")}>
            <input
              value={draft.name}
              onChange={(event) =>
                update({ ...draft, name: event.target.value })
              }
            />
          </Field>
          <Field
            label={t(channel === "Email" ? "Email event" : "Document type")}
          >
            <select
              value={draft.type}
              onChange={(event) =>
                update({ ...draft, type: event.target.value })
              }
            >
              {(channel === "Email" ? emailEvents : documentTypes).map(
                (type) => (
                  <option key={type} value={type}>
                    {t(type)}
                  </option>
                ),
              )}
            </select>
          </Field>
          <Field label={t("Font")}>
            <select
              value={draft.font}
              onChange={(event) =>
                draft.design
                  ? changeDesign({
                      ...draft.design,
                      fontFamily: event.target.value,
                    })
                  : update({ ...draft, font: event.target.value })
              }
            >
              {templateFonts.map((font) => (
                <option key={font}>{font}</option>
              ))}
            </select>
          </Field>
          <span className="studio-save-state" role="status">
            {dirty || hasRawChanges
              ? t("Unsaved changes")
              : saved
                ? `${t("Saved")} · v${saved.version}`
                : t("New template")}
          </span>
        </div>
        {channel === "Document" && (
          <div className="studio-layout-options">
            <Field label={t("Template behavior")}>
              <select
                value={draft.customLayout ? "Custom" : "Settings"}
                onChange={(event) =>
                  update({
                    ...draft,
                    customLayout: event.target.value === "Custom",
                  })
                }
              >
                <option value="Settings">{t("Follow print settings")}</option>
                <option value="Custom">{t("Custom layout")}</option>
              </select>
            </Field>
            <details>
              <summary>{t("Custom Template Warning")}</summary>
              <p>
                {t(
                  "Maintain custom layouts in this editor. Custom layout mode uses the template's own visibility controls. Follow print settings applies the shop's display options to the template.",
                )}
              </p>
            </details>
          </div>
        )}
        <div className="studio-toolbar">
          <button
            type="button"
            className="button small"
            onClick={() => setPopup("info")}
          >
            <Info size={14} />
            {t(channel === "Email" ? "View Shortcodes" : "Info")}
          </button>
          <button
            type="button"
            className="button small"
            onClick={() => setPopup("gallery")}
          >
            <LayoutTemplate size={14} />
            {t("Templates")}
          </button>
          <button
            type="button"
            className="button small"
            onClick={() => {
              setError("");
              setPopup("import");
            }}
          >
            <Upload size={14} />
            {t("Import")}
          </button>
          <button
            type="button"
            className="button small"
            onClick={() => setPopup("ai")}
          >
            <Sparkles size={14} />
            {t("Edit with AI")}
          </button>
          <button
            type="button"
            className="button small"
            disabled={!beforeAi}
            onClick={() => {
              if (beforeAi) update(beforeAi);
              setBeforeAi(undefined);
            }}
          >
            {t("Undo AI")}
          </button>
          <button
            type="button"
            className="button small"
            onClick={() => setPopup("reset")}
          >
            <RotateCcw size={14} />
            {t("Reset to Default")}
          </button>
          <button
            type="button"
            className="button small"
            disabled={!backup || busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                const restored = saved
                  ? recordDraft(
                      await api<TemplateRecord>(
                        `/templates/${saved.id}/backup`,
                      ),
                    )
                  : backup;
                if (restored) {
                  update(restored);
                  setMode("Editor");
                  notify("Previous custom template restored into the editor.");
                }
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : "Could not restore template.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {t("Restore previous custom")}
          </button>
          <span className="toolbar-divider" />
          <button
            type="button"
            className="icon-button"
            aria-label={t("Undo template change")}
            disabled={!history.past.length}
            onClick={() =>
              setHistory((current) => ({
                past: current.past.slice(0, -1),
                draft: current.past.at(-1)!,
                future: [current.draft, ...current.future],
              }))
            }
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t("Redo template change")}
            disabled={!history.future.length}
            onClick={() =>
              setHistory((current) => ({
                past: [...current.past, current.draft],
                draft: current.future[0],
                future: current.future.slice(1),
              }))
            }
          >
            <Redo2 size={16} />
          </button>
          <button
            type="button"
            className="button small"
            disabled={!saved}
            onClick={async () => {
              try {
                setRevisions(
                  await api<TemplateRevision[]>(
                    `/templates/${saved!.id}/history`,
                  ),
                );
                setPopup("history");
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : "Could not load version history.",
                );
              }
            }}
          >
            <History size={14} />
            {t("Versions")}
          </button>
          <div className="studio-mode-controls">
            <div className="module-tabs">
              {[
                ["Editor", FileText],
                ["HTML", Code],
                ["Preview", Eye],
              ].map(([name, Icon]) => {
                const ModeIcon = Icon as typeof Eye;
                return (
                  <button
                    type="button"
                    key={String(name)}
                    className={mode === name ? "active" : ""}
                    onClick={() => showMode(String(name))}
                  >
                    <ModeIcon size={14} />
                    {t(String(name))}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label={t(mobile ? "Desktop preview" : "Mobile preview")}
              onClick={() => setMobile(!mobile)}
            >
              {mobile ? <Smartphone size={17} /> : <Monitor size={17} />}
            </button>
            <button
              className="button small"
              type="button"
              onClick={() => setSidebar(!sidebar)}
            >
              {t(channel === "Email" ? "View shortcodes" : "Placeholders")}
            </button>
          </div>
        </div>
        {error && (
          <div className="studio-error">
            <p className="form-error" role="alert">
              {t(error)}
            </p>
            {conflict && (
              <div className="record-actions">
                <button
                  className="button small"
                  type="button"
                  onClick={async () => {
                    const rows = await api<TemplateRecord[]>("/templates");
                    const latest = rows.find((row) => row.id === saved?.id);
                    if (latest) {
                      const next = recordDraft(latest);
                      setSaved(latest);
                      setHistory({ past: [draft], draft: next, future: [] });
                      setBaseline(JSON.stringify(next));
                      setConflict(false);
                      setError("");
                    }
                  }}
                >
                  {t("Reload latest version")}
                </button>
                <button
                  className="button small"
                  type="button"
                  onClick={() => void save(true)}
                  disabled={busy}
                >
                  {t("Save as new template")}
                </button>
              </div>
            )}
          </div>
        )}
        <div
          className={`studio-workspace ${sidebar ? "with-placeholders" : ""}`}
        >
          {sidebar && (
            <aside className="studio-placeholder-panel">
              <h3>{t("Placeholders")}</h3>
              <p className="muted">
                {t(
                  "Expressions support arithmetic, comparisons, conditional values and approved formatting functions.",
                )}
              </p>
              <code>
                {
                  "${client.CompanyName ? client.CompanyName : client.Name} · ${currency(part.Quantity * part.Price)} · ${Number(selectedItem.Total).toFixed(2)}"
                }
              </code>
              <PlaceholderBrowser onInsert={insertToken} />
            </aside>
          )}
          <div className="studio-main">
            {mode === "Editor" &&
              (channel === "Document" ? (
                <RichTextEditor
                  value={draft.html}
                  defaultFont={draft.font}
                  onChange={changeHtml}
                  onReady={ready}
                />
              ) : draft.design ? (
                <EmailTemplateBuilder
                  design={draft.design}
                  onChange={changeDesign}
                />
              ) : (
                <div className="email-raw-notice">
                  <p>
                    {t(
                      "This template contains imported HTML. Open the HTML editor or convert it into an editable HTML block.",
                    )}
                  </p>
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => {
                      const design = defaultEmailDesign(draft.type);
                      const block = createEmailBlock("HTML");
                      block.html = draft.html;
                      changeDesign({ ...design, blocks: [block] });
                    }}
                  >
                    {t("Convert to blocks")}
                  </button>
                </div>
              ))}
            {mode === "HTML" && (
              <div className="studio-html">
                <label htmlFor="template-html">{t("HTML source")}</label>
                <textarea
                  ref={htmlInput}
                  id="template-html"
                  className="html-code"
                  value={htmlSource}
                  onChange={(event) => setHtmlSource(event.target.value)}
                  spellCheck={false}
                />
                <div className="record-actions">
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => {
                      const html = sanitizeTemplateHtml(htmlSource);
                      update({ ...draft, html, design: undefined });
                      setHtmlSource(html);
                      notify("HTML applied to template.");
                    }}
                  >
                    {t("Apply HTML")}
                  </button>
                  <span>
                    {t("Apply HTML before saving or switching views.")}
                  </span>
                </div>
              </div>
            )}
            {mode === "Preview" && (
              <div className="studio-preview">
                <DocumentPreview draft={draft} selectable mobile={mobile} />
              </div>
            )}
          </div>
        </div>
        <div className="studio-footer">
          <div className="record-actions">
            <button
              type="button"
              className="button"
              onClick={() =>
                downloadTemplate(
                  `${draft.name}.html`,
                  previewHtml(exportDraft.html, exportDraft.font),
                )
              }
            >
              <Download size={14} />
              {t("Export HTML")}
            </button>
            <button
              type="button"
              className="button"
              onClick={() =>
                downloadTemplate(
                  `${draft.name}.json`,
                  JSON.stringify(exportDraft, null, 2),
                  "application/json",
                )
              }
            >
              {t("Export JSON")}
            </button>
          </div>
          <div className="record-actions">
            <button type="button" className="button" onClick={requestClose}>
              {t("Close")}
            </button>
            <button
              type="button"
              className="button primary"
              disabled={busy || hasRawChanges || working}
              onClick={() => void save()}
            >
              <Save size={15} />
              {t(busy ? "Saving…" : "Save template")}
            </button>
          </div>
        </div>
      </div>
      {popup === "info" && (
        <Dialog
          title={channel === "Email" ? "View Shortcodes" : "Template guide"}
          wide={channel === "Email"}
          onClose={() => setPopup(null)}
        >
          <div className="dialog-body template-guide">
            {channel === "Email" ? (
              <PlaceholderBrowser onInsert={insertToken} />
            ) : (
              <>
                <p>
                  {t(
                    "Insert placeholders at the cursor. Preview uses the selected mock record.",
                  )}
                </p>
                <p>
                  {t(
                    "Mark a table row as partsClass, laborClass or diagClass to repeat it for each matching item. Keep the matching per-line placeholders inside that row.",
                  )}
                </p>
                <pre>
                  {
                    "partsClass → ${part.Name} · ${part.Quantity} · ${currency(part.Total)}\nlaborClass → ${labor.Name} · ${labor.Hours} · ${currency(labor.Total)}\ndiagClass → ${diag.Name} · ${diag.Status} · ${diag.Notes}"
                  }
                </pre>
                <p>
                  {t(
                    "HTML is sanitized. Images and version history are stored in your browser. Export HTML or JSON to keep a file copy.",
                  )}
                </p>
                <p>
                  {t(
                    "The AI and image-import assistants run simulated MSW jobs and produce editable sample layouts.",
                  )}
                </p>
              </>
            )}
          </div>
        </Dialog>
      )}
      {popup === "gallery" && (
        <Dialog title="Template gallery" wide onClose={() => setPopup(null)}>
          <div className="dialog-body template-gallery">
            {templateStyles.map((style) => (
              <button
                type="button"
                className="template-gallery-card"
                aria-pressed={draft.style === style}
                key={style}
                onClick={() => {
                  if (channel === "Email") {
                    const design = defaultEmailDesign(draft.type);
                    if (style === "Classic") design.fontFamily = "Georgia";
                    if (style === "Modern") design.background = "#e6eee3";
                    update({
                      ...draft,
                      style,
                      design,
                      font: design.fontFamily,
                      html: emailDesignHtml(design),
                    });
                  } else
                    update({
                      ...draft,
                      style,
                      html: defaultDocumentHtml(draft.type, style),
                    });
                  setPopup(null);
                }}
              >
                <span className="gallery-document-preview" aria-hidden="true">
                  <iframe
                    title={t("Template preview")}
                    tabIndex={-1}
                    sandbox=""
                    srcDoc={previewHtml(
                      maskTemplateImages(
                        channel === "Document"
                          ? defaultDocumentHtml(draft.type, style)
                          : emailDesignHtml(defaultEmailDesign(draft.type)),
                      ),
                      draft.font,
                    )}
                  />
                </span>
                <strong>{t(style)}</strong>
              </button>
            ))}
            <button
              className="template-gallery-card"
              type="button"
              onClick={() => {
                update({
                  ...draft,
                  html: "<p>請輸入您的模板內容</p>",
                  design:
                    channel === "Email"
                      ? { ...defaultEmailDesign(draft.type), blocks: [] }
                      : undefined,
                });
                setPopup(null);
              }}
            >
              <Plus size={30} />
              <strong>{t("Create your own")}</strong>
            </button>
            <button
              className="template-gallery-card"
              type="button"
              onClick={() => setPopup("import")}
            >
              <ImagePlus size={30} />
              <strong>{t("Import from Image")}</strong>
            </button>
          </div>
        </Dialog>
      )}
      {popup === "import" && (
        <Dialog title="Import template" wide onClose={() => setPopup(null)}>
          <div className="dialog-body template-import">
            <Field label={t("HTML or JSON file")}>
              <input
                type="file"
                accept=".html,.htm,.json,text/html,application/json"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  setImportName(file.name);
                  setImportText(await file.text());
                  setError("");
                }}
              />
            </Field>
            <Field label={t("Paste HTML or JSON")}>
              <textarea
                className="html-code"
                rows={8}
                value={importText}
                onChange={(event) => setImportText(event.target.value)}
              />
            </Field>
            <button
              type="button"
              className="button primary"
              onClick={importTemplate}
            >
              {t("Import content")}
            </button>
            <hr />
            <h3>{t("Import from Image")}</h3>
            <p>
              {t(
                "The image assistant creates a sample invoice layout with your reference image. Edit the resulting content before saving.",
              )}
            </p>
            <div className="record-actions">
              {[false, true].map((camera) => (
                <label className="button" key={String(camera)}>
                  {t(camera ? "Camera" : "Gallery")}
                  <input
                    className="sr-only"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    capture={camera ? "environment" : undefined}
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      try {
                        setImage(await readImage(file));
                        setImageName(file.name);
                        setJob(undefined);
                        setJobError("");
                      } catch (e) {
                        setJobError(
                          e instanceof Error
                            ? e.message
                            : "Could not read the file.",
                        );
                      }
                    }}
                  />
                </label>
              ))}
            </div>
            {image && (
              <div className="import-image-preview">
                <img src={image} alt={imageName} />
                <span>{imageName}</span>
                <button
                  className="button"
                  type="button"
                  disabled={busy || working}
                  onClick={() => void startJob("image-import")}
                >
                  {t("Generate sample layout")}
                </button>
              </div>
            )}
            {job?.kind === "image-import" && <Badge status={job.status} />}
            {job?.kind === "image-import" && job.status === "Completed" && (
              <button
                className="button primary"
                type="button"
                onClick={() => {
                  setBeforeAi(draft);
                  update({ ...draft, html: job.resultHtml, design: undefined });
                  setMode(channel === "Email" ? "HTML" : "Editor");
                  setHtmlSource(job.resultHtml);
                  setPopup(null);
                }}
              >
                {t("Apply imported layout")}
              </button>
            )}
            {jobError && (
              <p className="form-error" role="alert">
                {t(jobError)}
              </p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {t(error)}
              </p>
            )}
          </div>
        </Dialog>
      )}
      {popup === "ai" && (
        <Dialog title="Edit with AI" wide onClose={() => setPopup(null)}>
          <div className="dialog-body template-ai">
            <p>
              {t(
                "Mock assistant adds an editable service section using your instructions.",
              )}
            </p>
            <Field label={t("Describe the changes")}>
              <textarea
                value={prompt}
                rows={4}
                placeholder="例如，加入保固說明與回廠檢查提醒。"
                onChange={(event) => setPrompt(event.target.value)}
              />
            </Field>
            <div className="record-actions">
              <button
                className="button primary"
                type="button"
                disabled={busy || working || !prompt.trim()}
                onClick={() => void startJob("ai-edit")}
              >
                <Sparkles size={15} />
                {t("Generate changes")}
              </button>
              {working && (
                <button
                  className="button"
                  type="button"
                  onClick={async () => {
                    setJob(
                      await api<TemplateJob>(
                        `/templates/${job!.templateId}/jobs/${job!.id}`,
                        { method: "DELETE" },
                      ),
                    );
                  }}
                >
                  {t("Cancel generation")}
                </button>
              )}
              {job && <Badge status={job.status} />}
            </div>
            {jobError && (
              <p className="form-error" role="alert">
                {t(jobError)}
              </p>
            )}
            {job?.kind === "ai-edit" && job.status === "Completed" && (
              <>
                <TemplateFrame html={previewHtml(job.resultHtml, draft.font)} />
                <button
                  className="button primary"
                  type="button"
                  onClick={() => {
                    setBeforeAi(draft);
                    update({
                      ...draft,
                      html: job.resultHtml,
                      design: undefined,
                    });
                    setMode(channel === "Email" ? "HTML" : "Editor");
                    setHtmlSource(job.resultHtml);
                    setPopup(null);
                  }}
                >
                  {t("Apply changes")}
                </button>
              </>
            )}
          </div>
        </Dialog>
      )}
      {popup === "history" && (
        <Dialog title="Version history" onClose={() => setPopup(null)}>
          <div className="dialog-body template-versions">
            {revisions.length ? (
              revisions.map((revision) => (
                <article key={revision.revisionId}>
                  <div>
                    <strong>
                      {t("Version")} {revision.version}
                    </strong>
                    <small>{new Date(revision.savedAt).toLocaleString()}</small>
                    <span>{revision.name}</span>
                  </div>
                  <button
                    className="button small"
                    type="button"
                    onClick={() => {
                      update(recordDraft(revision));
                      setPopup(null);
                      setMode("Editor");
                    }}
                  >
                    {t("Restore into editor")}
                  </button>
                </article>
              ))
            ) : (
              <p>{t("Save a template to create its first version.")}</p>
            )}
          </div>
        </Dialog>
      )}
      {popup === "discard" && (
        <Dialog title="Discard unsaved changes?" onClose={() => setPopup(null)}>
          <div className="dialog-body">
            <p>{t("Your unsaved template edits will be discarded.")}</p>
          </div>
          <div className="dialog-footer">
            <button className="button" onClick={() => setPopup(null)}>
              {t("Keep editing")}
            </button>
            <button
              className="button danger-outline"
              onClick={async () => {
                if (working)
                  await api(`/templates/${job!.templateId}/jobs/${job!.id}`, {
                    method: "DELETE",
                  });
                onClose();
              }}
            >
              {t("Discard and close")}
            </button>
          </div>
        </Dialog>
      )}
      {popup === "reset" && (
        <Dialog title="Reset to Default" onClose={() => setPopup(null)}>
          <div className="dialog-body">
            <p>
              {t(
                "Replace the editor content with the default layout for this document type?",
              )}
            </p>
          </div>
          <div className="dialog-footer">
            <button className="button" onClick={() => setPopup(null)}>
              {t("Cancel")}
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  const next = createDraft(channel, draft.type);
                  const custom =
                    draft.html !== next.html ||
                    draft.font !== next.font ||
                    draft.style !== next.style ||
                    draft.customLayout === true;
                  if (saved && custom)
                    await api(`/templates/${saved.id}/backup`, {
                      method: "POST",
                      body: JSON.stringify({
                        ...draft,
                        design: draft.design ?? "",
                        expectedVersion: saved.version,
                      }),
                    });
                  if (custom) setBackup(draft);
                  update({ ...next, name: draft.name });
                  setPopup(null);
                  setMode("Editor");
                  if (saved) await reload();
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "Could not save changes.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("Reset content")}
            </button>
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}

export function TemplateManager({
  channel = "Document",
}: {
  channel?: TemplateChannel;
}) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [search, setSearch] = useState("");
  const [type, setType] = useState("All");
  const [editing, setEditing] = useState<TemplateRecord | "new" | null>(null);
  const [preview, setPreview] = useState<TemplateRecord>();
  const [removing, setRemoving] = useState<TemplateRecord>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rows = useMemo(
    () =>
      db.replica.records.templates
        .map(asTemplate)
        .filter(
          (row) =>
            row.channel === channel &&
            (type === "All" || row.type === type) &&
            `${row.name} ${t(row.type)}`
              .toLowerCase()
              .includes(search.toLowerCase()),
        ),
    [db.replica.records.templates, channel, type, search, t],
  );
  return (
    <div className="template-manager">
      <PageHeading
        title={channel === "Email" ? "Email Templates" : "Custom templates"}
        description=""
      >
        <button className="button primary" onClick={() => setEditing("new")}>
          <Plus size={16} />
          {t("New template")}
        </button>
      </PageHeading>
      <div className="template-list-controls">
        <label className="editor-search">
          <Search size={16} />
          <input
            placeholder={t("Search templates")}
            aria-label={t("Search templates")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <select
          aria-label={t("Filter by type")}
          value={type}
          onChange={(event) => setType(event.target.value)}
        >
          {["All", ...(channel === "Email" ? emailEvents : documentTypes)].map(
            (value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ),
          )}
        </select>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      <div className="template-cards">
        {rows.map((row) => (
          <article className="panel template-card" key={row.id}>
            <button
              className={`template-card-preview gallery-${row.style.toLowerCase().replaceAll(" ", "-")}`}
              aria-label={t("Preview {name}", { name: row.name })}
              onClick={() => setPreview(row)}
            >
              <FileText size={31} />
              <span>{t(row.type)}</span>
            </button>
            <div className="template-card-body">
              <div>
                <h3>{row.name}</h3>
                <small>
                  {t(row.type)} · {t(row.style)} · v{row.version}
                </small>
              </div>
              <div className="record-actions">
                <button
                  className="button small primary"
                  onClick={() => setEditing(row)}
                >
                  {t("Edit")}
                </button>
                <button
                  className="button small"
                  onClick={() => setPreview(row)}
                >
                  {t("Preview")}
                </button>
                <button
                  className="icon-button"
                  title={t("Duplicate")}
                  aria-label={t("Duplicate {name}", { name: row.name })}
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await api("/templates", {
                        method: "POST",
                        body: JSON.stringify({
                          ...recordDraft(row),
                          name: `${row.name}（副本）`,
                        }),
                      });
                      await reload();
                      notify("Template duplicated.");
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
                  <Copy size={15} />
                </button>
                <button
                  className="icon-button"
                  aria-label={t("Delete {name}", { name: row.name })}
                  onClick={() => setRemoving(row)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
      {!rows.length && (
        <div className="panel empty-editor">
          {t("No templates match your search.")}
        </div>
      )}
      {editing && (
        <TemplateStudio
          key={editing === "new" ? "new" : editing.id}
          record={editing === "new" ? undefined : editing}
          channel={channel}
          onClose={() => setEditing(null)}
        />
      )}
      {preview && (
        <Dialog title={preview.name} wide onClose={() => setPreview(undefined)}>
          <div className="dialog-body">
            <DocumentPreview draft={recordDraft(preview)} selectable />
          </div>
          <div className="dialog-footer">
            <button
              className="button primary"
              onClick={() => {
                setEditing(preview);
                setPreview(undefined);
              }}
            >
              {t("Edit template")}
            </button>
          </div>
        </Dialog>
      )}
      {removing && (
        <Dialog title="Delete template?" onClose={() => setRemoving(undefined)}>
          <div className="dialog-body">
            <p>{removing.name}</p>
            <p>
              {t("Deleted templates can be restored from the Recycle Bin.")}
            </p>
            {error && (
              <p className="form-error" role="alert">
                {t(error)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            <button className="button" onClick={() => setRemoving(undefined)}>
              {t("Cancel")}
            </button>
            <button
              className="button danger-outline"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api("/delete-records", {
                    method: "POST",
                    body: JSON.stringify({
                      resource: "templates",
                      ids: [removing.id],
                    }),
                  });
                  await reload();
                  setRemoving(undefined);
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "Could not save changes.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("Delete")}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
