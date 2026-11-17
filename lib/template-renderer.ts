import { inspectionAppearance, inspectionFonts } from "./inspection-settings";
import { receiptContext } from "./payment-receipts";
import { invoiceBalanceDue, roundMoney } from "./payments";
import { excludedInvoiceStatuses } from "./invoice-status";
import {
  normalizeOdometerUnit,
  vehicleOdometerUnit,
  odometerUnitText,
} from "./odometer";
import { stickerDimensions } from "./sticker-presets";
import {
  evaluateTemplateExpression,
  replaceTemplateExpressions,
} from "./template-expressions";
import { inspectionResults, inspectionPhotos } from "./inspections";
import createDOMPurify from "dompurify";
import type { Database, LineItem } from "./types";
import { documentTax, localDate, money, orderTotal } from "./format";
import {
  asTemplate,
  defaultDocumentHtml,
  defaultEmailDesign,
  emailDesignHtml,
  escapeHtml,
  parseEmailDesign,
  safeTemplateUrl,
  type RenderTarget,
  type RenderedTemplate,
  type TemplateRecord,
} from "./templates";

const allowedTags = [
  "div",
  "section",
  "header",
  "footer",
  "article",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "span",
  "br",
  "hr",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "blockquote",
  "pre",
  "code",
  "ul",
  "ol",
  "li",
  "a",
  "img",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "colgroup",
  "col",
];
const allowedAttributes = [
  "class",
  "style",
  "href",
  "target",
  "rel",
  "src",
  "alt",
  "title",
  "width",
  "height",
  "colspan",
  "rowspan",
  "colwidth",
  "data-colwidth",
  "data-print-option",
  "data-email-block",
  "data-template-scope",
  "data-template-src",
  "role",
  "start",
];
const cssProperties = new Set([
  "color",
  "background-color",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "text-align",
  "text-decoration",
  "vertical-align",
  "white-space",
  "width",
  "min-width",
  "max-width",
  "height",
  "max-height",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "border",
  "border-top",
  "border-bottom",
  "border-left",
  "border-right",
  "border-color",
  "border-width",
  "border-style",
  "border-radius",
  "border-collapse",
  "display",
]);
let purifier: ReturnType<typeof createDOMPurify> | undefined;

function cleanStyle(style: string) {
  return style
    .split(";")
    .map((declaration) => {
      const colon = declaration.indexOf(":");
      const property = declaration.slice(0, colon).trim().toLowerCase();
      const value = declaration.slice(colon + 1).trim();
      if (
        colon < 0 ||
        !cssProperties.has(property) ||
        /url\s*\(|expression|@import|javascript|[<>\\]/i.test(value)
      )
        return "";
      return `${property}:${value}`;
    })
    .filter(Boolean)
    .join(";");
}

export function sanitizeTemplateHtml(html: string) {
  if (typeof window === "undefined")
    throw new Error("The template editor requires a browser.");
  if (!purifier) {
    purifier = createDOMPurify(window);
    purifier.addHook("uponSanitizeAttribute", (_element, data) => {
      if (data.attrName === "style")
        data.attrValue = cleanStyle(data.attrValue);
      if (data.attrName === "src") {
        data.attrValue = safeTemplateUrl(data.attrValue, true);
        if (!data.attrValue) data.keepAttr = false;
      }
      if (data.attrName === "href" && !safeTemplateUrl(data.attrValue))
        data.keepAttr = false;
      if (data.attrName === "class")
        data.attrValue = data.attrValue
          .split(/\s+/)
          .filter((name) =>
            /^(document-layout|document-contact|totals|grand-total|service-sticker|partsClass|laborClass|diagClass|statementClass|historyClass|receiptClass|template-[a-z-]+)$/.test(
              name,
            ),
          )
          .join(" ");
    });
    purifier.addHook("afterSanitizeAttributes", (element) => {
      if (element.tagName === "A") {
        element.setAttribute("rel", "noopener noreferrer");
        element.setAttribute("target", "_blank");
      }
    });
  }
  const inert = window.document.createElement("template");
  const container = window.document.createElement("div");
  inert.content.append(container);
  container.innerHTML = html;
  purifier.sanitize(container, {
    IN_PLACE: true,
    ALLOWED_TAGS: allowedTags,
    ALLOWED_ATTR: allowedAttributes,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ADD_URI_SAFE_ATTR: ["data-print-option", "data-email-block"],
    ADD_DATA_URI_TAGS: ["img"],
  });
  return container.innerHTML;
}

export const placeholderImage =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7WQAAAAASUVORK5CYII=";

export function maskTemplateImages(html: string) {
  const template = window.document.createElement("template");
  template.innerHTML = sanitizeTemplateHtml(html);
  for (const image of template.content.querySelectorAll("img[src]")) {
    const source = image.getAttribute("src") || "";
    if (/^\$\{[\w.]+\}$/.test(source)) {
      image.setAttribute("data-template-src", source);
      image.setAttribute("src", placeholderImage);
    }
  }
  return template.innerHTML;
}

export function restoreTemplateImages(html: string) {
  const template = window.document.createElement("template");
  template.innerHTML = html;
  for (const image of template.content.querySelectorAll(
    "img[data-template-src]",
  )) {
    const source = image.getAttribute("data-template-src") || "";
    if (/^\$\{[\w.]+\}$/.test(source)) image.setAttribute("src", source);
    image.removeAttribute("data-template-src");
  }
  return sanitizeTemplateHtml(template.innerHTML);
}

export function templatePlainText(html: string) {
  const template = window.document.createElement("template");
  template.innerHTML = sanitizeTemplateHtml(html);
  for (const element of template.content.querySelectorAll(
    "p,h1,h2,h3,h4,tr,li,br",
  ))
    element.append(window.document.createTextNode("\n"));
  return template.content.textContent?.trim() || "";
}

export const previewStyles = `
  *{box-sizing:border-box}body{margin:0;color:#26372c;font-family:Arial,"Noto Sans TC",sans-serif;font-size:13px;line-height:1.65;background:white;overflow-wrap:anywhere}
  .document-layout{padding:36px;max-width:850px;margin:auto}.document-layout>header{border-bottom:2px solid #32583e;padding-bottom:20px;margin-bottom:22px}.document-layout header img{float:right;max-height:90px;object-fit:contain}
  h1{font-size:27px;margin:0 0 8px}h2{font-size:22px;margin:18px 0}h3{font-size:15px;margin:20px 0 9px}p{margin:7px 0}img{max-width:100%;height:auto}
  table{border-collapse:collapse;width:100%;margin:14px 0}th,td{padding:10px;border:1px solid #dce3dc;text-align:left;vertical-align:top}th{background:#f0f4ef;font-weight:600}td p{margin:0}.document-contact td{width:50%;border:0;padding:0 20px 8px 0}
  .totals{max-width:340px;margin-left:auto}.totals td:nth-child(2),.totals th:nth-child(2){text-align:right}.grand-total{font-size:17px}footer{border-top:1px solid #e1e7e0;margin-top:28px;padding-top:18px;color:#71816f}
  ul,ol{padding-left:24px}a{color:#32583e}blockquote{border-left:3px solid #d1ddca;margin-left:0;padding-left:18px}pre{white-space:pre-wrap}
  .template-classic{font-family:Georgia,serif}.template-italic>header{font-style:italic}.template-plain th{background:white}.template-heavy-top{border-top:18px solid #254a36}
  .template-ballance>header{text-align:center}.template-lined td{border-width:0 0 1px}.template-sectioned h3{padding:8px 12px;background:#eaf0e6}.template-modern{border-left:8px solid #8caf65}
  @page{size:A4;margin:14mm}@media print{body{font-size:11pt}.document-layout{padding:0;max-width:none}tr,img{break-inside:avoid}a{text-decoration:none}}
`;

export function previewHtml(html: string, font = "Arial", extraCss = "") {
  const family = [
    "Arial",
    "Geist",
    "Georgia",
    "Times New Roman",
    "Courier New",
    ...inspectionFonts,
  ].includes(font)
    ? font
    : "Arial";
  return (
    "<!doctype html><html lang=\"zh-Hant\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none';\"><title>文件預覽</title><style>" +
    previewStyles +
    `body{font-family:"${family}","Noto Sans TC",sans-serif}` +
    extraCss +
    "</style></head><body>" +
    maskTemplateImages(html) +
    "</body></html>"
  );
}

interface RenderContext {
  values: Record<string, string | number>;
  rows: Record<string, Record<string, string | number>[]>;
  type: string;
}

function lineContext(
  item: LineItem,
  index: number,
  db: Database,
  prefix: "part" | "labor",
) {
  const part = db.parts.find((p) => p.id === item.partId);
  return {
    [`${prefix}.ItemNumber`]:
      part?.sku || `${prefix === "part" ? "PT" : "LAB"}-${index + 1}`,
    [`${prefix}.Name`]: item.name,
    [`${prefix}.Description`]: item.description ?? item.name,
    [`${prefix}.Quantity`]: item.quantity,
    [`${prefix}.Unit`]:
      item.unit ??
      part?.unit ??
      (prefix === "labor"
        ? item.pricingMode === "Fixed"
          ? "次"
          : "小時"
        : "件"),
    [`${prefix}.Price`]: item.price,
    [`${prefix}.Cost`]: item.cost ?? part?.cost ?? 0,
    [`${prefix}.Total`]: item.quantity * item.price,
    [`${prefix}.Hours`]: item.hours ?? item.quantity,
    [`${prefix}.Rate`]: item.rate ?? item.price,
    [`${prefix}.FixedRate`]: item.pricingMode === "Fixed" ? item.price : 0,
    [`${prefix}.PricingMode`]: item.pricingMode || "Hourly",
    [`${prefix}.Taxable`]: (item.taxable ?? item.taxRate !== 0) ? 1 : 0,
  };
}

export function buildTemplateContext(
  db: Database,
  target: RenderTarget,
  customLayout = false,
): RenderContext {
  if (target.kind === "Payment") return receiptContext(db, target.id);
  const preferences = db.replica.preferences;
  const invoice =
    target.kind === "Invoice"
      ? db.invoices.find((i) => i.id === target.id)
      : undefined;
  const order =
    target.kind === "WorkOrder"
      ? db.workOrders.find((i) => i.id === target.id)
      : undefined;
  const inspection =
    target.kind === "Inspection"
      ? db.replica.records.inspections.find((i) => i.id === target.id)
      : undefined;
  const reminder =
    target.kind === "Reminder"
      ? db.replica.records.reminders.find((i) => i.id === target.id)
      : undefined;
  const appointment =
    target.kind === "Appointment"
      ? db.appointments.find((row) => row.id === target.id)
      : undefined;
  const coupon = db.replica.records.coupons.find(
    (row) =>
      row.active && (!row.expiresAt || String(row.expiresAt) >= localDate()),
  );
  const source = invoice || order || inspection || reminder || appointment;
  const vehicle = db.vehicles.find(
    (v) => v.id === (target.kind === "Vehicle" ? target.id : source?.vehicleId),
  );
  const customer = db.customers.find(
    (c) =>
      c.id ===
      (target.kind === "Customer"
        ? target.id
        : source?.customerId || vehicle?.customerId),
  );
  const employee =
    target.kind === "Employee"
      ? db.replica.records.employees.find((e) => e.id === target.id)
      : undefined;
  if (!source && !vehicle && !customer && !employee)
    throw new Error("Record not found.");
  const document = invoice || order;
  const items = document?.items || [];
  const visibleItems =
    !customLayout && preferences.hideDeclined
      ? items.filter((i) => !i.declined)
      : items;
  const subtotal = orderTotal(items);
  const discount = document?.discount || 0;
  const tax = documentTax(items, document);
  const total = invoice?.total ?? (order ? orderTotal(order.items, order) : 0);
  const linked = order
    ? db.invoices.find(
        (i) => i.workOrderId === order.id && i.kind === "Invoice",
      )
    : invoice;
  const paid = linked?.paid || 0;
  const type =
    target.formType ||
    invoice?.kind ||
    (order
      ? "Job Card"
      : inspection
        ? "Inspection"
        : reminder
          ? "Service Reminder"
          : customer && !vehicle
            ? "Statement"
            : employee
              ? "Payslip"
              : "Vehicle History");
  const policy = document?.policySnapshot;
  const number =
    document?.number ||
    String(
      inspection?.number ||
        reminder?.name ||
        (appointment ? `APPT-${appointment.id}` : ""),
    );
  const date =
    document?.createdAt ||
    String(
      inspection?.date ||
        appointment?.date ||
        (source && "createdAt" in source ? source.createdAt : "") ||
        localDate(),
    );
  const due = document?.dueAt || String(reminder?.dueAt || date);
  const documentTypeNames: Record<string, string> = {
    Invoice: "發票",
    Estimate: "估價單",
    "Job Card": "工單",
    Inspection: "檢查單",
    "Service Reminder": "保養提醒",
    Statement: "對帳單",
    "Vehicle History": "維修履歷",
    Payslip: "薪資明細",
    "Gate Pass": "車輛放行單",
    "Job Completed": "維修完工通知",
    "Appointment Confirmation": "預約確認",
    "Discount Coupons": "優惠通知",
    "Client Portal": "客戶入口",
  };
  const values: Record<string, string | number> = {
    "selectedItem.TypeOfForm": documentTypeNames[type] || type,
    "selectedItem.Number": number,
    "selectedItem.id": number,
    "selectedItem.Date": document?.invoiceDate || date,
    "selectedItem.PONumber": document?.poNumber || "",
    "selectedItem.OrderDate": document?.orderDate || date,
    "selectedItem.ScheduledDate": document?.scheduledDate || due,
    "selectedItem.CreatedAt": document?.createdAt || date,
    "selectedItem.WIPAt": order?.wipAt || "",
    "selectedItem.CompletedAt": order?.completedAt || "",
    "selectedItem.PaidAt": invoice?.paidAt || "",
    "selectedItem.DueDate": due,
    "selectedItem.Status":
      (
        {
          Draft: "草稿",
          Sent: "已寄送",
          Approved: "已同意",
          Unpaid: "未付款",
          Paid: "已付款",
          "In progress": "進行中",
          Completed: "已完成",
          Scheduled: "已排程",
          Confirmed: "已確認",
          "Checked in": "已報到",
          Cancelled: "已取消",
        } as Record<string, string>
      )[String(source?.status)] || String(source?.status || ""),
    "selectedItem.Subtotal": subtotal,
    "selectedItem.Tax": Math.round(tax * 100) / 100,
    "selectedItem.Discount": discount,
    "selectedItem.Other": document?.other || 0,
    "selectedItem.Total": total,
    "selectedItem.PaidAmount": paid,
    "selectedItem.BalanceDue":
      linked?.kind === "Invoice"
        ? invoiceBalanceDue(linked)
        : Math.max(0, total - paid),
    "selectedItem.Notes":
      document?.notes ||
      String(inspection?.notes || reminder?.name || appointment?.service || ""),
    "selectedItem.TechName":
      document && "technician" in document
        ? document.technician
        : String(
            inspection?.technician ||
              appointment?.technician ||
              db.workOrders.find((row) => row.id === invoice?.workOrderId)
                ?.technician ||
              db.settings.owner,
          ),
    "selectedItem.Signature": document?.signature || "",
    "selectedItem.discountCoupon": document?.couponCode || "",
    "selectedItem.OdoIn": document?.odoIn ?? vehicle?.mileage ?? 0,
    "selectedItem.OdoOut":
      document?.odoOut ?? Number(reminder?.dueMileage || 0),
    "client.Name": customer?.name || "",
    "client.Phone": customer?.phone || "",
    "client.Email": customer?.email || "",
    "client.Address": customer?.address || "",
    "client.City": customer?.city || "",
    "client.State": customer?.state || "",
    "client.ZIP": customer?.zip || "",
    "client.CompanyName": customer?.companyName || "",
    "client.TaxID": customer?.taxId || "",
    "client.BillingName": customer?.billingName || customer?.name || "",
    "client.BillingAddress":
      customer?.billingAddress || customer?.address || "",
    "client.Notes": customer?.notes || "",
    "client.AccountCredit": customer?.credit || 0,
    "vehicle.type": vehicle?.type || "",
    "vehicle.vin": vehicle?.vin || "",
    "vehicle.regNum": vehicle?.plate || "",
    "vehicle.make": vehicle?.make || "",
    "vehicle.model": vehicle?.model || "",
    "vehicle.year": vehicle?.year || "",
    "vehicle.milage": document?.odoIn ?? vehicle?.mileage ?? 0,
    "vehicle.OdoUnit": odometerUnitText(
      document?.odoUnit || vehicleOdometerUnit(db, vehicle),
    ),
    "vehicle.engine": vehicle?.engine || "",
    "vehicle.transmission": vehicle?.transmission || "",
    "vehicle.color": vehicle?.color || "",
    "vehicle.unit": vehicle?.unit || "",
    "myDetails.compName": db.settings.name,
    "myDetails.techName": db.settings.owner,
    "myDetails.phone": db.settings.phone,
    "myDetails.email": db.settings.email,
    "myDetails.address": db.settings.address,
    "myDetails.taxId": String(preferences.taxId || ""),
    "myDetails.myCurrency": String(preferences.currency || "TWD"),
    "myDetails.logo": String(preferences.companyLogo || ""),
    "myDetails.signature": String(preferences.companySignature || ""),
    "myDetails.disclaimer":
      (type === "Estimate"
        ? policy?.estimateDisclaimer || policy?.disclaimer
        : policy?.disclaimer) ??
      String(
        type === "Estimate"
          ? preferences.estimateDisclaimer || preferences.disclosure || ""
          : preferences.disclosure || "",
      ),
    "myDetails.estimateDisclaimer":
      policy?.estimateDisclaimer ??
      String(preferences.estimateDisclaimer || preferences.disclosure || ""),
    "myDetails.paymentDetails":
      policy?.paymentDetails ?? String(preferences.paymentDetails || ""),
    "appointment.Date": appointment?.date || "",
    "appointment.Time": appointment?.time || "",
    "appointment.Service": appointment?.service || "",
    "appointment.Technician": appointment?.technician || "",
    "appointment.Status": appointment?.status || "",
    "appointment.Duration": appointment?.duration || 0,
    "appointment.Notes": appointment?.notes || "",
    "coupon.Code": String(coupon?.code || ""),
    "coupon.Value": coupon
      ? `${coupon.value}${coupon.type === "Percentage" ? "%" : ` ${preferences.currency || "TWD"}`}`
      : "",
    "coupon.ExpiresAt": String(coupon?.expiresAt || ""),
    "coupon.Description": String(coupon?.name || ""),
    "reminder.Interval": Number(reminder?.interval || 0),
    "reminder.Unit": odometerUnitText(
      normalizeOdometerUnit(reminder?.unit, vehicleOdometerUnit(db, vehicle)),
    ),
    "reminder.DueOdometer": Number(reminder?.dueMileage || 0),
    sticker_title: String(preferences.stickerTitle || "下次保養提醒"),
    invoice_footer: String(
      preferences.invoiceFooter || "感謝您的支持，祝您行車平安。",
    ),
    parts_total: orderTotal(items.filter((row) => row.type === "Part")),
    labor_total: orderTotal(items.filter((row) => row.type === "Labor")),
    document_profit:
      subtotal -
      items
        .filter((row) => !row.declined)
        .reduce((sum, row) => sum + row.quantity * (row.cost || 0), 0) -
      discount,
    online_invoice_link: `${typeof window === "undefined" ? "" : window.location.origin}/client-portal/?${inspection ? `inspectionId=${encodeURIComponent(inspection.id)}` : invoice?.id || linked?.id ? `documentId=${encodeURIComponent(invoice?.id || linked?.id || "")}` : `customerId=${encodeURIComponent(customer?.id || "")}`}`,

    online_booking_link: "/booking/",
    document_items: visibleItems
      .map(
        (i) =>
          `${i.name}${i.description && i.description !== i.name ? ` — ${i.description}` : ""} × ${i.quantity} ${i.unit || ""} ${money(i.price * i.quantity)}`,
      )
      .join("\n"),
    statement_total: roundMoney(
      db.invoices
        .filter((i) => i.customerId === customer?.id && i.kind === "Invoice")
        .reduce((sum, i) => sum + invoiceBalanceDue(i), 0),
    ),
    employee_name: String(employee?.name || ""),
    payroll_hours: db.replica.records.timeEntries
      .filter((entry) => entry.employeeId === employee?.id)
      .reduce((sum, entry) => sum + Number(entry.hours || 0), 0),
    payroll_salary: Number(employee?.salary || 0),
  };
  const aliases: Record<string, string> = {
    "shop.name": "myDetails.compName",
    "document.number": "selectedItem.Number",
    "client.name": "client.Name",
    "vehicle.plate": "vehicle.regNum",
    "document.total": "selectedItem.Total",
    "document.items": "document_items",
    "client.phone": "client.Phone",
    "client.email": "client.Email",
    "vehicle.mileage": "vehicle.milage",
    "selectedItem.TotalAmount": "selectedItem.Total",
  };
  for (const [alias, key] of Object.entries(aliases))
    values[alias] =
      alias === "document.total" ? money(Number(values[key])) : values[key];
  const conditions: Record<string, string> = {
    brakes: "煞車",
    tires: "輪胎",
    engine: "引擎",
    battery: "電瓶",
    lights: "燈光",
    fluids: "油水",
    steering: "轉向",
    exhaust: "排氣",
  };
  const statusNames: Record<string, string> = {
    Good: "良好",
    Attention: "需注意",
    Urgent: "急需處理",
    "Not checked": "尚未檢查",
  };
  const customResults = inspectionResults(inspection);
  const diagnostics = customResults.length
    ? customResults.map((result) => ({
        "diag.Name": result.name,
        "diag.Status": statusNames[result.status] || result.status,
        "diag.Notes": result.notes,
        "diag.Code": "",
        "diag.Recommendation": "",
      }))
    : Object.entries(conditions).map(([key, name]) => ({
        "diag.Name": name,
        "diag.Status":
          statusNames[String(inspection?.[key] || "Not checked")] || "尚未檢查",
        "diag.Notes": String(inspection?.damage || ""),
        "diag.Code": "",
        "diag.Recommendation": "",
      }));
  return {
    values,
    type,
    rows: {
      partsClass: visibleItems
        .filter((i) => i.type === "Part")
        .map((item, index) => lineContext(item, index, db, "part")),
      laborClass: visibleItems
        .filter((i) => i.type === "Labor")
        .map((item, index) => lineContext(item, index, db, "labor")),
      diagClass: diagnostics,
      statementClass: db.invoices
        .filter(
          (i) =>
            i.customerId === customer?.id &&
            i.kind === "Invoice" &&
            !excludedInvoiceStatuses.includes(i.status),
        )
        .map((i) => ({
          "statement.Number": i.number,
          "statement.Date": i.createdAt,
          "statement.Total": i.total,
          "statement.Balance": invoiceBalanceDue(i),
        })),
      historyClass: db.workOrders
        .filter((o) => o.vehicleId === vehicle?.id)
        .map((o) => ({
          "history.Number": o.number,
          "history.Date": o.createdAt,
          "history.Title": o.title,
          "history.Total": orderTotal(o.items, o),
        })),
    },
  };
}

export async function renderTemplate(
  db: Database,
  target: RenderTarget,
  draft?: TemplateRecord,
): Promise<RenderedTemplate> {
  const document =
    target.kind === "Invoice"
      ? db.invoices.find((i) => i.id === target.id)
      : target.kind === "WorkOrder"
        ? db.workOrders.find((i) => i.id === target.id)
        : undefined;
  const templateId = target.templateId ?? document?.templateId;
  const stored = db.replica.records.templates.find(
    (row) => row.id === templateId,
  );
  const snapshot = document?.templateSnapshot;
  const template =
    draft ||
    (stored
      ? asTemplate(stored)
      : snapshot?.id && snapshot.id === templateId
        ? snapshot
        : undefined);
  const context = buildTemplateContext(
    db,
    target,
    template?.customLayout === true,
  );
  const design =
    template?.channel === "Email" ? parseEmailDesign(template.design) : null;
  const source = target.sticker
    ? '<section class="service-sticker"><img data-print-option="stickerShowLogo" src="${myDetails.logo}" alt="店家標誌"><h2>${sticker_title}</h2><h3>${myDetails.compName}</h3><p>${vehicle.regNum}</p><p data-print-option="stickerShowDate">下次保養日期 ${date(selectedItem.DueDate)}</p><p data-print-option="stickerShowMileage">下次保養里程 ${selectedItem.OdoOut} ${reminder.Unit}</p><p data-print-option="stickerShowPhone">${myDetails.phone}</p></section>'
    : design
      ? emailDesignHtml(design)
      : template?.html ||
        (target.channel === "Email"
          ? emailDesignHtml(defaultEmailDesign(context.type))
          : defaultDocumentHtml(context.type, template?.style));
  const templateElement = window.document.createElement("template");
  templateElement.innerHTML = restoreTemplateImages(source);
  const wrapper = templateElement.content;
  const companySignature = String(
    db.replica.preferences.companySignature || "",
  );
  if (/^data:image\/(png|jpeg|webp);base64,/.test(companySignature)) {
    const walker = window.document.createTreeWalker(
      wrapper,
      NodeFilter.SHOW_TEXT,
    );
    const nodes: globalThis.Node[] = [];
    let node: globalThis.Node | null;
    while ((node = walker.nextNode()))
      if (node.textContent?.includes("${myDetails.signature}"))
        nodes.push(node);
    for (const text of nodes) {
      const parts = (text.textContent || "").split("${myDetails.signature}");
      const fragment = window.document.createDocumentFragment();
      parts.forEach((part, index) => {
        if (index) {
          const image = window.document.createElement("img");
          image.src = companySignature;
          image.alt = "店家簽章";
          image.style.cssText =
            "max-width:180px;max-height:70px;vertical-align:middle";
          fragment.append(image);
        }
        fragment.append(window.document.createTextNode(part));
      });
      text.parentNode?.replaceChild(fragment, text);
    }
  }
  const unresolved = new Set<string>();
  function replaceTokens(
    html: string,
    row: Record<string, string | number> = {},
  ) {
    return replaceTemplateExpressions(html, (key, placeholder) => {
      try {
        return evaluateTemplateExpression(key, { ...context.values, ...row });
      } catch {
        unresolved.add(key);
        return placeholder;
      }
    });
  }

  const processedText = new WeakSet<globalThis.Node>();
  const processedElements = new WeakSet<Element>();
  function applyTokens(
    element: Element | DocumentFragment,
    row: Record<string, string | number> = {},
  ) {
    const walker = window.document.createTreeWalker(
      element,
      NodeFilter.SHOW_TEXT,
    );
    let node: globalThis.Node | null;
    while ((node = walker.nextNode())) {
      if (processedText.has(node)) continue;
      node.textContent = replaceTokens(node.textContent || "", row);
      processedText.add(node);
    }
    const elements =
      element instanceof Element
        ? [element, ...Array.from(element.querySelectorAll("*"))]
        : Array.from(element.querySelectorAll("*"));
    for (const current of elements) {
      if (processedElements.has(current)) continue;
      for (const attribute of Array.from(current.attributes))
        if (attribute.value.includes("${"))
          current.setAttribute(
            attribute.name,
            replaceTokens(attribute.value, row),
          );
      processedElements.add(current);
    }
  }
  for (const [className, rows] of Object.entries(context.rows)) {
    for (const element of Array.from(
      wrapper.querySelectorAll(`.${className}`),
    )) {
      for (const row of rows) {
        const clone = element.cloneNode(true) as HTMLElement;
        applyTokens(clone, row);
        element.before(clone);
      }
      element.remove();
    }
  }
  const inspection =
    target.kind === "Inspection"
      ? db.replica.records.inspections.find((row) => row.id === target.id)
      : undefined;
  const appearance = inspectionAppearance(
    inspection?.appearanceSnapshot,
    db.replica.preferences,
  );
  const preferences =
    target.kind === "Inspection"
      ? {
          ...db.replica.preferences,
          inspectionFontSize: appearance.fontSize,
          inspectionHeaderColor: appearance.headerColor,
          inspectionChecklistColor: appearance.checklistColor,
          inspectionDisclaimer: appearance.disclaimer,
          inspectionLogo: appearance.showLogo,
          inspectionBanner: appearance.showBanner,
        }
      : db.replica.preferences;
  for (const element of Array.from(
    wrapper.querySelectorAll<HTMLElement>("[data-print-option]"),
  )) {
    const option = element.dataset.printOption || "";
    if (!template?.customLayout && preferences[option] === false)
      element.remove();
  }
  applyTokens(wrapper);
  let html = templateElement.innerHTML;
  if (target.kind === "Inspection") {
    const inspection = db.replica.records.inspections.find(
      (row) => row.id === target.id,
    );
    const pictures = inspectionPhotos(inspection);
    html += `<section class="document-layout"><h3>車況與損傷紀錄</h3><p>${escapeHtml(inspection?.damage || "無額外損傷紀錄")}</p><h3>檢查摘要</h3><p>${escapeHtml(inspection?.notes || "")}</p>${pictures.map((image) => `<figure><img src="${escapeHtml(image.src)}" alt="${escapeHtml(image.caption)}" style="max-height:300px"><p>${escapeHtml(image.caption)}</p></figure>`).join("")}<p>${escapeHtml(preferences.inspectionDisclaimer || "")}</p></section>`;
    if (preferences.inspectionBanner === false)
      html = html.replace(/<h2>車輛檢查報告<\/h2>/g, "");
    if (preferences.inspectionLogo === false)
      html = html.replace(/<img[^>]+data-print-option="showLogo"[^>]*>/g, "");
  }
  if (document?.disclosureAnswers?.length)
    html += `<section class="document-layout"><h3>客戶確認事項</h3>${document.disclosureAnswers.map((field) => `<p>${escapeHtml(field.label)}　${escapeHtml(typeof field.value === "boolean" ? (field.value ? "已確認" : "未勾選") : field.value)}</p>`).join("")}</section>`;
  if (
    !template?.customLayout &&
    preferences.taxInvoiceTitle &&
    target.kind === "Invoice"
  )
    html = `<p style="padding:0 36px">稅務發票 TAX INVOICE</p>${html}`;
  if (
    !template?.customLayout &&
    preferences.showQrCode &&
    target.kind === "Invoice"
  ) {
    const { toDataURL } = await import("qrcode");
    const qr = await toDataURL(
      `${window.location.origin}/client-portal/?documentId=${encodeURIComponent(target.id)}`,
      { width: 112, margin: 1 },
    );
    html += `<section class="document-layout"><img src="${qr}" alt="開啟客戶單據入口" width="112"><p>掃描查看單據</p></section>`;
  }
  const rendered = window.document.createElement("template");
  rendered.innerHTML = sanitizeTemplateHtml(html);
  for (const image of Array.from(rendered.content.querySelectorAll("img")))
    if (!image.getAttribute("src") || image.getAttribute("src")?.includes("${"))
      image.remove();
  const companySize = Math.min(
    48,
    Math.max(14, Number(preferences.companyNameFontSize) || 27),
  );
  const logoSize = Math.min(
    220,
    Math.max(30, Number(preferences.logoSize) || 90),
  );
  const defaultAppearanceCss = template?.customLayout
    ? ""
    : `
    .document-layout header h1{font-size:${companySize}px}
    .document-layout header img{width:${logoSize}px}
    .document-layout td:nth-child(2){text-align:${preferences.descriptionLeft === false ? "center" : "left"}}
  `;
  const inspectionAppearanceCss =
    target.kind === "Inspection"
      ? `
    body{font-size:${appearance.fontSize}px;color:${appearance.textColor}}
    .document-layout>header{color:${appearance.headerColor};border-color:${appearance.headerColor}}
    .document-layout header h1{font-size:${appearance.companyFontSize}px}
    .document-layout header img{width:${appearance.logoSize}px}
    .document-layout h2{background:${appearance.bannerColor};padding:8px 12px}
    th{background:${appearance.checklistColor}}
  `
      : "";
  if (target.sticker) {
    if (preferences.stickerShowQr !== false) {
      const { toDataURL } = await import("qrcode");
      const qr = await toDataURL(
        `${window.location.origin}/service-reminders/?reminderId=${encodeURIComponent(target.id)}`,
        { width: 100, margin: 1 },
      );
      const sticker = rendered.content.querySelector(".service-sticker");
      if (sticker) {
        const image = window.document.createElement("img");
        image.src = qr;
        image.alt = "保養提醒 QR code";
        image.width = 70;
        sticker.append(image);
      }
    }
    const dimensions = stickerDimensions(preferences);
    const width = Math.min(150, Math.max(15, dimensions.width));
    const height = Math.min(150, Math.max(15, dimensions.height));
    const portrait = width < 45;
    const fontSize = Math.min(
      11,
      Math.max(7, Math.min(width * 0.25, height * 0.3)),
    );
    const qrSize = Math.min(16, Math.max(10, height - 12));
    const logoMm = Math.min(
      Number(preferences.stickerLogoSize) || 15,
      Math.max(4, height * 0.18),
    );
    const hasQr = preferences.stickerShowQr !== false;
    return {
      html: previewHtml(
        rendered.innerHTML,
        template?.font,
        `.service-sticker{position:relative;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:.6mm;padding:2mm;${hasQr ? (portrait ? `padding-bottom:${qrSize + 4}mm;` : `padding-right:${qrSize + 4}mm;`) : ""}width:${width}mm;height:${height}mm;overflow:hidden;border:1px solid #d8e1cf;margin:15px auto;font-size:${fontSize}px;line-height:1.2}.service-sticker h2,.service-sticker h3,.service-sticker p{margin:0;line-height:1.2}.service-sticker h2{font-size:${fontSize + 1}px}.service-sticker h3{font-size:${fontSize}px}.service-sticker>img:first-child:not([alt*=QR]){width:${logoMm}mm;max-height:${logoMm}mm;object-fit:contain}.service-sticker>img[alt*=QR]{position:absolute;width:${qrSize}mm;height:${qrSize}mm;${portrait ? "bottom:2mm;left:50%;transform:translateX(-50%);" : "right:2mm;top:50%;transform:translateY(-50%);"}}@media print{@page{size:${width}mm ${height}mm;margin:0}.service-sticker{border:0;margin:0;break-inside:avoid}}`,
      ),
      templateId: "service-sticker",
      templateVersion: 1,
      unresolved: [...unresolved],
      generatedAt: new Date().toISOString(),
    };
  }
  return {
    html: previewHtml(
      rendered.innerHTML,
      target.kind === "Inspection" ? appearance.font : template?.font,
      defaultAppearanceCss + inspectionAppearanceCss,
    ),
    templateId: template?.id || "default",
    templateVersion: template?.version || 1,
    unresolved: [...unresolved],
    generatedAt: new Date().toISOString(),
  };
}
