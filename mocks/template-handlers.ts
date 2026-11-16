import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { requestActor } from "./access";
import { recordJobChange } from "@/lib/job-cards";
import {
  asTemplate,
  defaultDocumentHtml,
  emailDesignHtml,
  escapeHtml,
  parseEmailDesign,
  templateFonts,
  templateStyles,
  documentTypes,
  emailEvents,
  type RenderTarget,
  type TemplateRecord,
} from "@/lib/templates";
import {
  renderTemplate,
  sanitizeTemplateHtml,
  restoreTemplateImages,
  templatePlainText,
} from "@/lib/template-renderer";

const base = "*/api/v1/templates";
const failure = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });

function readTemplate(
  body: Record<string, unknown>,
  current?: TemplateRecord,
): TemplateRecord {
  const channel = current?.channel ?? body.channel;
  if (channel !== "Document" && channel !== "Email")
    throw new Error("Choose a valid template channel.");
  const name = String(body.name ?? current?.name ?? "").trim();
  const type = String(body.type ?? current?.type ?? "Invoice");
  const style = String(body.style ?? current?.style ?? "Default");
  const font = String(body.font ?? current?.font ?? "Arial");
  if (!name) throw new Error("A template name is required.");
  if (
    !(channel === "Email" ? emailEvents : documentTypes).some(
      (value) => value === type,
    ) ||
    !templateStyles.some((value) => value === style) ||
    !templateFonts.includes(font)
  )
    throw new Error("Choose valid options.");
  const rawDesign = body.design ?? current?.design;
  const design = rawDesign ? parseEmailDesign(rawDesign) : null;
  if (channel === "Email" && rawDesign && !design)
    throw new Error("The email design JSON is invalid.");
  const html = restoreTemplateImages(
    channel === "Email" && design
      ? emailDesignHtml(design)
      : String(body.html ?? current?.html ?? ""),
  );
  if (!html.trim()) throw new Error("Add template content before saving.");
  const now = new Date().toISOString();
  return {
    customLayout:
      channel === "Document" &&
      (body.customLayout ?? current?.customLayout) === true,
    id: current?.id ?? `template-${crypto.randomUUID()}`,
    name,
    channel,
    type,
    style,
    font,
    html,
    design: channel === "Email" && design ? JSON.stringify(design) : "",
    body: templatePlainText(html),
    version: (current?.version ?? 0) + 1,
    createdAt: current?.createdAt ?? now,
    updatedAt: now,
  };
}

function retainVersion(template: TemplateRecord) {
  const db = getDatabase();
  db.replica.templateHistory ??= [];
  db.replica.templateHistory.unshift({
    ...template,
    revisionId: crypto.randomUUID(),
    templateId: template.id,
    savedAt: new Date().toISOString(),
  });
}

export const templateHandlers = [
  http.patch(`${base}/assignment/:kind/:id`, async ({ params, request }) => {
    const db = getDatabase();
    const document =
      params.kind === "Invoice"
        ? db.invoices.find((row) => row.id === params.id)
        : params.kind === "WorkOrder"
          ? db.workOrders.find((row) => row.id === params.id)
          : undefined;
    if (!document) return failure("Record not found.", 404);
    const body = (await request.json()) as {
      templateId: string;
      expectedVersion: number;
      requestId?: string;
    };
    const requestKey = body.requestId
      ? `templateAssignment.${requestActor()?.userId}.${body.requestId}`
      : "";
    if (requestKey && db.replica.preferences[requestKey]) {
      const prior = JSON.parse(String(db.replica.preferences[requestKey])) as {
        id: string;
        kind: string;
        templateId: string;
      };
      if (
        prior.id !== document.id ||
        prior.kind !== params.kind ||
        prior.templateId !== (body.templateId || "")
      )
        return failure(
          "This request has already been used for another change.",
          409,
        );
      return HttpResponse.json(document);
    }
    if (body.expectedVersion !== (document.version || 1))
      return failure(
        "This document changed. Refresh before assigning a template.",
        409,
      );
    if (
      body.templateId &&
      !db.replica.records.templates.some(
        (row) =>
          row.id === body.templateId &&
          row.channel === "Document" &&
          row.type === ("kind" in document ? document.kind : "Job Card"),
      )
    )
      return failure("Choose a valid document template.");
    document.templateId = body.templateId || "";
    const template = db.replica.records.templates.find(
      (row) => row.id === body.templateId,
    );
    document.templateSnapshot = template ? asTemplate(template) : undefined;
    if ("kind" in document) {
      document.version = (document.version || 1) + 1;
      document.updatedAt = new Date().toISOString();
    } else {
      document.version ||= 1;
      recordJobChange(
        db,
        document,
        "文件模板已更新",
        template?.name ? String(template.name) : "預設模板",
        requestActor()?.name,
      );
    }
    if (requestKey)
      db.replica.preferences[requestKey] = JSON.stringify({
        id: document.id,
        kind: params.kind,
        templateId: body.templateId || "",
      });
    saveDatabase(db);
    return HttpResponse.json(document);
  }),
  http.get(base, () =>
    HttpResponse.json(getDatabase().replica.records.templates.map(asTemplate)),
  ),
  http.post(`${base}/render`, async ({ request }) => {
    const body = (await request.json()) as {
      target: RenderTarget;
      draft?: Record<string, unknown>;
    };
    if (
      !body.target ||
      ![
        "Invoice",
        "Payment",
        "WorkOrder",
        "Inspection",
        "Customer",
        "Vehicle",
        "Employee",
        "Reminder",
        "Appointment",
      ].includes(body.target.kind)
    )
      return failure("Choose a preview record.");
    try {
      const draft = body.draft ? readTemplate(body.draft) : undefined;
      return HttpResponse.json(
        await renderTemplate(getDatabase(), body.target, draft),
      );
    } catch (error) {
      return failure(
        error instanceof Error
          ? error.message
          : "Could not render the template.",
      );
    }
  }),
  http.post(base, async ({ request }) => {
    try {
      const template = readTemplate(
        (await request.json()) as Record<string, unknown>,
      );
      const db = getDatabase();
      db.replica.records.templates.unshift({ ...template });
      retainVersion(template);
      saveDatabase(db);
      return HttpResponse.json(template, { status: 201 });
    } catch (error) {
      return failure(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.get(`${base}/:id/backup`, ({ params }) => {
    const backup = getDatabase().replica.templateBackups?.[String(params.id)];
    return backup
      ? HttpResponse.json(backup)
      : failure("No previous custom template has been saved.", 404);
  }),
  http.post(`${base}/:id/backup`, async ({ params, request }) => {
    const db = getDatabase();
    const current = db.replica.records.templates.find(
      (row) => row.id === params.id,
    );
    if (!current) return failure("Record not found.", 404);
    const body = (await request.json()) as Record<string, unknown>;
    if (Number(body.expectedVersion) !== asTemplate(current).version)
      return failure(
        "This template has a newer saved version. Reload before continuing.",
        409,
      );
    try {
      const backup = {
        ...readTemplate(body, asTemplate(current)),
        version: asTemplate(current).version,
      };
      db.replica.templateBackups ??= {};
      db.replica.templateBackups[current.id] = backup;
      saveDatabase(db);
      return HttpResponse.json(backup);
    } catch (error) {
      return failure(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.get(`${base}/:id/history`, ({ params }) =>
    HttpResponse.json(
      (getDatabase().replica.templateHistory ?? []).filter(
        (entry) => entry.templateId === params.id,
      ),
    ),
  ),
  http.patch(`${base}/:id`, async ({ params, request }) => {
    const db = getDatabase();
    const index = db.replica.records.templates.findIndex(
      (row) => row.id === params.id,
    );
    if (index < 0) return failure("Record not found.", 404);
    const body = (await request.json()) as Record<string, unknown>;
    const current = asTemplate(db.replica.records.templates[index]);
    if (body.expectedVersion !== current.version)
      return failure(
        "This template has a newer saved version. Reload it or save your changes as a new template.",
        409,
      );
    try {
      const template = readTemplate(body, current);
      if (
        !(db.replica.templateHistory ?? []).some(
          (entry) =>
            entry.templateId === current.id &&
            entry.version === current.version,
        )
      )
        retainVersion(current);
      db.replica.records.templates[index] = { ...template };
      retainVersion(template);
      saveDatabase(db);
      return HttpResponse.json(template);
    } catch (error) {
      return failure(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    }
  }),
  http.post(`${base}/:id/jobs`, async ({ params, request }) => {
    const db = getDatabase();
    const body = (await request.json()) as Record<string, unknown>;
    if (!["ai-edit", "image-import"].includes(String(body.kind)))
      return failure("Choose valid options.");
    if (body.kind === "ai-edit" && !String(body.prompt || "").trim())
      return failure("Describe the changes you want.");
    if (
      body.kind === "image-import" &&
      !/^data:image\/(png|jpeg|webp);base64,/.test(String(body.imageData || ""))
    )
      return failure("Choose a PNG, JPEG or WebP image.");
    const job = {
      id: crypto.randomUUID(),
      templateId: String(params.id),
      kind: body.kind as "ai-edit" | "image-import",
      status: "Pending" as const,
      createdAt: new Date().toISOString(),
      prompt: String(body.prompt || ""),
      sourceHtml: sanitizeTemplateHtml(String(body.html || "")),
      sourceVersion: Number(body.version) || 0,
      resultHtml: "",
      imageData: String(body.imageData || ""),
      error: "",
    };
    db.replica.templateJobs ??= [];
    db.replica.templateJobs.unshift(job);
    saveDatabase(db);
    return HttpResponse.json(job, { status: 202 });
  }),
  http.get(`${base}/:id/jobs/:jobId`, ({ params }) => {
    const db = getDatabase();
    const job = db.replica.templateJobs?.find(
      (row) => row.id === params.jobId && row.templateId === params.id,
    );
    if (!job) return failure("Record not found.", 404);
    const elapsed = Date.now() - Date.parse(job.createdAt);
    if (["Pending", "Running"].includes(job.status)) {
      job.status = elapsed > 1200 ? "Completed" : "Running";
      if (job.status === "Completed") {
        job.resultHtml =
          job.kind === "image-import"
            ? sanitizeTemplateHtml(
                `<div class="document-layout"><header><h1>匯入圖片參考模板</h1><p>依圖片建立的示範版型，可繼續編輯文字與欄位。</p><img src="${job.imageData}" alt="上傳的模板參考圖片" style="max-width:100%;max-height:300px"></header>${defaultDocumentHtml("Invoice").replace(/^<div[^>]*>|<\/div>$/g, "")}</div>`,
              )
            : sanitizeTemplateHtml(
                `${job.sourceHtml}<section><h3>維修服務說明</h3><p>${escapeHtml(job.prompt)}</p><p>感謝您的信任。如有任何問題，請與我們聯絡確認。</p></section>`,
              );
        job.imageData = "";
      }
      saveDatabase(db);
    }
    return HttpResponse.json(job);
  }),
  http.delete(`${base}/:id/jobs/:jobId`, ({ params }) => {
    const db = getDatabase();
    const job = db.replica.templateJobs?.find(
      (row) => row.id === params.jobId && row.templateId === params.id,
    );
    if (!job) return failure("Record not found.", 404);
    job.status = "Cancelled";
    job.imageData = "";
    saveDatabase(db);
    return HttpResponse.json(job);
  }),
];
