import type { DemoRecord } from "./replica";

export const templateStyles = [
  "Default",
  "Classic",
  "Italic",
  "Plain",
  "Heavy Top",
  "Ballance",
  "Lined",
  "Sectioned",
  "Modern",
] as const;
export const documentTypes = [
  "Payment Receipt",
  "Invoice",
  "Estimate",
  "Job Card",
  "Gate Pass",
  "Statement",
  "Vehicle History",
  "Payslip",
  "Inspection",
  "Service Reminder",
] as const;
export const emailEvents = [
  "Invoice",
  "Estimate",
  "Job Completed",
  "Inspection",
  "Service Reminder",
  "Appointment Confirmation",
  "Discount Coupons",
  "Client Portal",
] as const;
export const templateFonts = [
  "Arial",
  "Geist",
  "Georgia",
  "Times New Roman",
  "Courier New",
];
export type TemplateChannel = "Document" | "Email";
export type EmailBlockType =
  | "Columns"
  | "Button"
  | "Divider"
  | "Heading"
  | "Paragraph"
  | "Image"
  | "Social"
  | "Menu"
  | "HTML";
export const emailBlockTypes: EmailBlockType[] = [
  "Columns",
  "Button",
  "Divider",
  "Heading",
  "Paragraph",
  "Image",
  "Social",
  "Menu",
  "HTML",
];

export interface EmailBlock {
  id: string;
  type: EmailBlockType;
  html: string;
  text: string;
  href: string;
  src: string;
  alt: string;
  color: string;
  background: string;
  align: "left" | "center" | "right";
  padding: number;
  columns: EmailBlock[][];
}

export interface EmailDesign {
  version: 1;
  width: number;
  background: string;
  contentBackground: string;
  color: string;
  fontFamily: string;
  fontSize: number;
  blocks: EmailBlock[];
}

export interface TemplateRecord {
  customLayout?: boolean;
  id: string;
  name: string;
  channel: TemplateChannel;
  type: string;
  style: string;
  font: string;
  html: string;
  design: string;
  body: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateDraft {
  customLayout?: boolean;
  name: string;
  channel: TemplateChannel;
  type: string;
  style: string;
  font: string;
  html: string;
  design?: EmailDesign;
}

export interface TemplateRevision extends TemplateRecord {
  revisionId: string;
  templateId: string;
  savedAt: string;
}

export interface TemplateJob {
  id: string;
  templateId: string;
  kind: "ai-edit" | "image-import";
  status: "Pending" | "Running" | "Completed" | "Cancelled" | "Failed";
  createdAt: string;
  prompt: string;
  sourceHtml: string;
  sourceVersion: number;
  resultHtml: string;
  imageData: string;
  error: string;
}

export interface RenderTarget {
  kind:
    | "Payment"
    | "Invoice"
    | "WorkOrder"
    | "Inspection"
    | "Customer"
    | "Vehicle"
    | "Employee"
    | "Reminder"
    | "Appointment";
  id: string;
  templateId?: string;
  sticker?: boolean;
  channel?: TemplateChannel;
  formType?: string;
}

export interface RenderedTemplate {
  html: string;
  templateId: string;
  templateVersion: number;
  unresolved: string[];
  generatedAt: string;
}

export interface PlaceholderDefinition {
  key: string;
  label: string;
  group: string;
}
const fields = (
  group: string,
  prefix: string,
  values: Record<string, string>,
): PlaceholderDefinition[] =>
  Object.entries(values).map(([key, label]) => ({
    key: `${prefix}${key}`,
    label,
    group,
  }));

export const templatePlaceholders: PlaceholderDefinition[] = [
  ...fields("Document", "selectedItem.", {
    TypeOfForm: "Document type",
    Number: "Document number",
    id: "ID",
    Date: "Date",
    DueDate: "Due date",
    PONumber: "PO number",
    OrderDate: "Order date",
    ScheduledDate: "Scheduled date",
    CreatedAt: "Created date & time",
    WIPAt: "WIP date & time",
    CompletedAt: "Completed date & time",
    PaidAt: "Paid date & time override",
    Status: "Status",
    Subtotal: "Subtotal",
    Tax: "Tax",
    Discount: "Discount amount",
    Other: "Other charges",
    Total: "Total",
    PaidAmount: "Paid amount",
    BalanceDue: "Balance due",
    Notes: "Notes",
    TechName: "Technician",
    Signature: "Customer Signature",
    discountCoupon: "Discount coupon",
    OdoIn: "ODO in",
    OdoOut: "ODO out",
  }),
  ...fields("Receipt", "receipt.", {
    Number: "Receipt number",
    TransactionId: "Transaction ID",
    Currency: "Currency",
    Amount: "Amount",
    NetAmount: "Net received",
    ChargedAmount: "Charged amount",
    RefundedAmount: "Refunded amount",
    Fee: "Processing fee",
    FeeLabel: "Fee label",
    Notes: "Notes",
  }),
  ...fields("Receipt allocation", "allocation.", {
    Invoice: "Invoice",
    Vehicle: "Vehicle",
    Amount: "Amount",
    Method: "Method",
    Status: "Status",
    NetAmount: "Net received",
    RefundedAmount: "Refunded amount",
  }),
  ...fields("Client", "client.", {
    Name: "Name",
    Phone: "Phone",
    Email: "Email",
    Address: "Address",
    City: "City",
    State: "State / county",
    ZIP: "ZIP / postal code",
    CompanyName: "Company name",
    TaxID: "Tax ID",
    BillingName: "Billing name",
    BillingAddress: "Billing address",
    Notes: "Notes",
    AccountCredit: "Account credit",
  }),
  ...fields("Vehicle", "vehicle.", {
    type: "Vehicle type",
    vin: "VIN",
    regNum: "License plate",
    make: "Make",
    model: "Model",
    year: "Year",
    milage: "Odometer",
    OdoUnit: "Odometer unit",
    engine: "Engine",
    transmission: "Transmission",
    color: "Color",
    unit: "Unit number",
  }),
  ...fields("Shop", "myDetails.", {
    compName: "Shop name",
    techName: "Owner name",
    phone: "Phone",
    email: "Email",
    address: "Address",
    taxId: "Tax ID",
    myCurrency: "Currency",
    logo: "Logo",
    signature: "Company signature",
    disclaimer: "General disclaimer",
    estimateDisclaimer: "Estimates-only disclaimer",
    paymentDetails: "Payment details",
  }),
  ...fields("Parts per line", "part.", {
    ItemNumber: "Item number",
    Name: "Name",
    Description: "Description",
    Quantity: "Quantity",
    Unit: "Unit",
    Price: "Unit price",
    Cost: "Unit cost",
    Total: "Line total",
    Taxable: "Taxable",
  }),
  ...fields("Labor per line", "labor.", {
    Name: "Name",
    Description: "Description",
    Quantity: "Quantity",
    Hours: "Hours",
    Rate: "Rate per hour",
    Unit: "Unit",
    PricingMode: "Pricing mode",
    FixedRate: "Fixed rate",
    Taxable: "Taxable",
    Price: "Price",
    Total: "Line total",
  }),
  ...fields("Diagnostics per line", "diag.", {
    Name: "Inspection item",
    Status: "Condition",
    Notes: "Notes",
    Code: "DTC code",
    Recommendation: "Recommendation",
  }),
  ...fields("Appointment", "appointment.", {
    Date: "Date",
    Time: "Time",
    Service: "Service",
    Technician: "Technician",
    Status: "Status",
    Duration: "Duration",
    Notes: "Notes",
  }),
  ...fields("Coupon", "coupon.", {
    Code: "Code",
    Value: "Value",
    ExpiresAt: "Expiry date",
    Description: "Description",
  }),
  ...fields("Reminder", "reminder.", {
    Interval: "Interval",
    Unit: "Unit",
    DueOdometer: "Due odometer",
  }),
  ...fields("Other", "", {
    online_invoice_link: "Online invoice link",
    online_booking_link: "Online booking link",
    document_items: "Parts and Labor",
    statement_total: "Statement balance",
    employee_name: "Employee",
    payroll_hours: "Recorded hours",
    payroll_salary: "Monthly salary",
  }),
  {
    key: "currency(selectedItem.Total)",
    label: "Formatted total",
    group: "Formatting helpers",
  },
  {
    key: "date(selectedItem.Date)",
    label: "Formatted date",
    group: "Formatting helpers",
  },
  {
    key: "upper(client.Name)",
    label: "Uppercase client name",
    group: "Formatting helpers",
  },
];

export function escapeHtml(value: unknown) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
}

export function textToHtml(value: string) {
  return value
    .split(/\r?\n/)
    .map((line) => `<p>${escapeHtml(line) || "<br>"}</p>`)
    .join("");
}

export function asTemplate(record: DemoRecord): TemplateRecord {
  return {
    customLayout: record.customLayout === true,
    id: record.id,
    name: String(record.name || "未命名範本"),
    channel: record.channel === "Email" ? "Email" : "Document",
    type: String(record.type || "Invoice"),
    style: String(record.style || "Default"),
    font: String(record.font || "Arial"),
    html: String(record.html || textToHtml(String(record.body || ""))),
    design: typeof record.design === "string" ? record.design : "",
    body: String(record.body || ""),
    version: Number(record.version) || 1,
    createdAt: record.createdAt,
    updatedAt: String(record.updatedAt || record.createdAt),
  };
}

export function defaultDocumentHtml(type = "Invoice", style = "Default") {
  const titles: Record<string, string> = {
    Invoice: "維修發票",
    Estimate: "維修估價單",
    "Job Card": "維修工單",
    "Gate Pass": "車輛放行單",
    Statement: "客戶對帳單",
    "Vehicle History": "車輛維修履歷",
    Payslip: "員工薪資明細",
    Inspection: "車輛檢查報告",
    "Service Reminder": "車輛保養提醒",
  };
  const heading = titles[type] || type;
  const header =
    '<header><img data-print-option="showLogo" src="${myDetails.logo}" alt="店家標誌" width="90"><h1>${myDetails.compName}</h1><p data-print-option="showAddress">${myDetails.address}</p><p>${myDetails.phone} · ${myDetails.email}</p></header>';
  const contact =
    '<table class="document-contact"><tbody><tr><td><h3>客戶資料</h3><p>${client.Name}</p><p>${client.Phone}</p><p>${client.Email}</p><p>${client.CompanyName} ${client.TaxID}</p><p>${client.BillingAddress}</p></td><td data-print-option="showVehicle"><h3>車輛資料</h3><p>${vehicle.year} ${vehicle.make} ${vehicle.model}</p><p data-print-option="showPlate">車牌 ${vehicle.regNum}</p><p data-print-option="showVin">VIN ${vehicle.vin}</p><p data-print-option="showMileage">里程 ${vehicle.milage} ${vehicle.OdoUnit}</p><p data-print-option="showEngine">${vehicle.engine}</p></td></tr></tbody></table>';
  const meta =
    "<h2>" +
    heading +
    '</h2><p data-print-option="showInvoiceNumber">單據編號 ${selectedItem.Number}</p><p>採購編號 ${selectedItem.PONumber}</p><p>日期 ${date(selectedItem.Date)} <span data-print-option="showDueDate"> · 到期日 ${date(selectedItem.DueDate)}</span></p><p data-print-option="showOrderedDate">開單日期 ${date(selectedItem.OrderDate)}</p><p data-print-option="showScheduledDate">預定日期 ${date(selectedItem.ScheduledDate)}</p><p data-print-option="showTechnician">負責技師 ${selectedItem.TechName}</p>';
  if (type === "Payment Receipt")
    return `<div class="document-layout">${header}<h2>付款收據</h2><p>收據編號 \${receipt.Number}</p><p>交易編號 \${receipt.TransactionId}</p><p>付款日期 \${date(selectedItem.Date)} · 狀態 \${selectedItem.Status}</p><h3>客戶資料</h3><p>\${client.Name} · \${client.Phone}</p><p>\${client.BillingAddress}</p><table><thead><tr><th>帳單</th><th>車牌</th><th>付款方式</th><th>狀態</th><th>付款金額</th><th>目前實收</th></tr></thead><tbody><tr class="receiptClass"><td>\${allocation.Invoice}</td><td>\${allocation.Vehicle}</td><td>\${allocation.Method}</td><td>\${allocation.Status}</td><td>\${currency(allocation.Amount)}</td><td>\${currency(allocation.NetAmount)}</td></tr></tbody></table><h3>付款金額 \${currency(receipt.Amount)}</h3><p>實際支付（含費用） \${currency(receipt.ChargedAmount)}</p><p>\${receipt.FeeLabel} \${currency(receipt.Fee)}</p><p>目前實收 \${currency(receipt.NetAmount)} · 已退款 \${currency(receipt.RefundedAmount)}</p><p>幣別 \${receipt.Currency}</p><p>\${receipt.Notes}</p></div>`;
  const parts =
    '<h3 data-print-option="showGroupNames">零件明細</h3><table><thead><tr><th data-print-option="showItemNumbers">料號</th><th>品項</th><th>數量</th><th data-print-option="showPartsPrice">單價</th><th>金額</th></tr></thead><tbody><tr class="partsClass"><td data-print-option="showItemNumbers">${part.ItemNumber}</td><td>${part.Name}<p>${part.Description == part.Name ? "" : part.Description}</p></td><td>${part.Quantity} <span data-print-option="showUnits">${part.Unit}</span></td><td data-print-option="showPartsPrice">${currency(part.Price)}</td><td>${currency(part.Total)}</td></tr></tbody></table>';
  const labor =
    '<h3 data-print-option="showGroupNames">工資明細</h3><table><thead><tr><th>服務項目</th><th data-print-option="showLaborHours">工時</th><th data-print-option="showLaborRates">費率</th><th>金額</th></tr></thead><tbody><tr class="laborClass"><td>${labor.Name}<p>${labor.Description == labor.Name ? "" : labor.Description}</p></td><td data-print-option="showLaborHours">${labor.Hours}</td><td data-print-option="showLaborRates">${currency(labor.Rate)}</td><td>${currency(labor.Total)}</td></tr></tbody></table>';
  const totals =
    '<table class="totals"><tbody><tr><td>小計</td><td>${currency(selectedItem.Subtotal)}</td></tr><tr><td>折扣</td><td>−${currency(selectedItem.Discount)}</td></tr><tr data-print-option="showTax"><td>稅額</td><td>${currency(selectedItem.Tax)}</td></tr><tr><td>其他費用</td><td>${currency(selectedItem.Other)}</td></tr><tr class="grand-total"><th>合計</th><th>${currency(selectedItem.Total)}</th></tr><tr><td>已收款</td><td>${currency(selectedItem.PaidAmount)}</td></tr><tr><td>未結餘額</td><td>${currency(selectedItem.BalanceDue)}</td></tr></tbody></table>';
  const closing =
    '<section data-print-option="showNotes"><h3>維修備註</h3><p>${selectedItem.Notes}</p></section><p>${myDetails.disclaimer}</p><p data-print-option="showSignature">客戶簽名 ${selectedItem.Signature}</p><p data-print-option="showPaymentDetails">${myDetails.paymentDetails}</p><p>店家簽章 ${myDetails.signature}</p><footer>${invoice_footer}</footer>';
  let body =
    parts +
    '<p data-print-option="showGroupTotals">零件小計 ${currency(parts_total)}</p>' +
    labor +
    '<p data-print-option="showGroupTotals">工資小計 ${currency(labor_total)}</p>' +
    totals +
    '<p data-print-option="showProfit">毛利 ${currency(document_profit)}</p>';
  if (type === "Inspection")
    body =
      '<h3>檢查項目</h3><table><thead><tr><th>項目</th><th>狀況</th><th>說明</th></tr></thead><tbody><tr class="diagClass"><td>${diag.Name}</td><td>${diag.Status}</td><td>${diag.Notes}</td></tr></tbody></table>';
  if (type === "Statement")
    body =
      '<table><thead><tr><th>發票</th><th>日期</th><th>總額</th><th>未結餘額</th></tr></thead><tbody><tr class="statementClass"><td>${statement.Number}</td><td>${statement.Date}</td><td>${currency(statement.Total)}</td><td>${currency(statement.Balance)}</td></tr></tbody></table><h3>應收合計 ${currency(statement_total)}</h3>';
  if (type === "Vehicle History")
    body =
      '<table><thead><tr><th>工單</th><th>日期</th><th>服務</th><th>金額</th></tr></thead><tbody><tr class="historyClass"><td>${history.Number}</td><td>${history.Date}</td><td>${history.Title}</td><td>${currency(history.Total)}</td></tr></tbody></table>';
  if (type === "Payslip")
    body =
      "<h3>${employee_name}</h3><p>已記錄工時 ${payroll_hours} 小時</p><h3>月薪 ${currency(payroll_salary)}</h3>";
  if (type === "Gate Pass")
    body =
      "<h3>車輛交付確認</h3><p>本車輛已完成約定維修項目，交車前已完成車況確認。</p><p>進廠里程 ${selectedItem.OdoIn} · 出廠里程 ${selectedItem.OdoOut}</p><p>車主簽名 ${selectedItem.Signature}</p>";
  if (type === "Service Reminder")
    body =
      "<h3>保養項目 ${selectedItem.Notes}</h3><p>預計回廠日期 ${date(selectedItem.DueDate)}</p><p>建議里程 ${selectedItem.OdoOut}</p><p>歡迎來電預約，讓我們為您的愛車安排服務。</p>";
  return `<div class="document-layout template-${style.toLowerCase().replaceAll(" ", "-")}">${header}${meta}${contact}${body}${closing}</div>`;
}

export function createEmailBlock(
  type: EmailBlockType,
  id = crypto.randomUUID(),
): EmailBlock {
  const block: EmailBlock = {
    id,
    type,
    html: "",
    text: "",
    href: "${online_booking_link}",
    src: "",
    alt: "店家圖片",
    color: "#254a36",
    background: "#ffffff",
    align: "left",
    padding: 18,
    columns: [],
  };
  if (type === "Heading") {
    block.text = "您的愛車，我們用心照顧";
    block.html = "<h2>您的愛車，我們用心照顧</h2>";
  }
  if (type === "Paragraph")
    block.html =
      "<p>${client.Name} 您好，感謝您選擇 ${myDetails.compName}。歡迎與我們聯繫確認維修內容。</p>";
  if (type === "Button") {
    block.text = "查看維修單據";
    block.href = "${online_invoice_link}";
    block.background = "#254a36";
    block.color = "#ffffff";
    block.align = "center";
  }
  if (type === "Divider") {
    block.padding = 12;
    block.color = "#dfe6df";
  }
  if (type === "Social") {
    block.text = "店家網站 | 線上預約 | 聯絡我們";
    block.align = "center";
  }
  if (type === "Menu") {
    block.text = "維修服務 | 保養預約 | 客戶入口";
    block.align = "center";
  }
  if (type === "HTML")
    block.html = "<p>車牌 ${vehicle.regNum} · 單據 ${selectedItem.Number}</p>";
  if (type === "Columns")
    block.columns = [
      [createEmailBlock("Paragraph", `${id}-a`)],
      [createEmailBlock("Paragraph", `${id}-b`)],
    ];
  return block;
}

export function defaultEmailDesign(event = "Invoice"): EmailDesign {
  const titles: Record<string, string> = {
    Invoice: "您的維修發票已備妥",
    Estimate: "您的維修估價已完成",
    "Job Completed": "您的愛車已完成維修",
    Inspection: "您的車輛檢查報告已完成",
    "Service Reminder": "愛車保養時間到了",
    "Appointment Confirmation": "您的保養預約已確認",
    "Discount Coupons": "專屬您的保養優惠",
    "Client Portal": "歡迎使用您的車主服務入口",
  };
  const heading = createEmailBlock("Heading", "email-heading");
  heading.text = titles[event] || titles.Invoice;
  heading.html = `<h1>${heading.text}</h1>`;
  const greeting = createEmailBlock("Paragraph", "email-greeting");
  const summary = createEmailBlock("HTML", "email-summary");
  summary.html =
    '<table style="width:100%"><tbody><tr><td>車輛</td><td>${vehicle.make} ${vehicle.model} · ${vehicle.regNum}</td></tr><tr><td>單據</td><td>${selectedItem.Number}</td></tr><tr><td>金額</td><td>${currency(selectedItem.Total)}</td></tr></tbody></table>';
  if (event === "Appointment Confirmation")
    summary.html =
      "<table><tbody><tr><td>預約服務</td><td>${appointment.Service}</td></tr><tr><td>日期與時間</td><td>${date(appointment.Date)} ${appointment.Time}</td></tr><tr><td>負責技師</td><td>${appointment.Technician}</td></tr></tbody></table>";
  if (event === "Discount Coupons")
    summary.html =
      "<h2>專屬優惠代碼 ${coupon.Code}</h2><p>${coupon.Description}</p><p>優惠內容 ${coupon.Value} · 有效期限 ${date(coupon.ExpiresAt)}</p>";
  if (event === "Service Reminder")
    summary.html =
      "<p>保養項目 ${selectedItem.Notes}</p><p>預計保養日期 ${date(selectedItem.DueDate)}</p><p>建議里程 ${reminder.DueOdometer} ${reminder.Unit}</p>";
  const button = createEmailBlock("Button", "email-button");
  const footer = createEmailBlock("Paragraph", "email-footer");
  footer.html =
    "<p>${myDetails.compName}<br>${myDetails.phone}<br>${myDetails.address}</p><p>這是汽修管理系統產生的示範通知。</p>";
  footer.align = "center";
  return {
    version: 1,
    width: 600,
    background: "#f2f5f2",
    contentBackground: "#ffffff",
    color: "#26372c",
    fontFamily: "Arial",
    fontSize: 15,
    blocks: [
      heading,
      greeting,
      summary,
      button,
      createEmailBlock("Divider", "email-divider"),
      footer,
    ],
  };
}

export function safeColor(value: string, fallback = "#ffffff") {
  return /^(#[0-9a-f]{3,8}|transparent|white|black|rgb\([\d\s,.%]+\))$/i.test(
    value,
  )
    ? value
    : fallback;
}

export function safeTemplateUrl(value: string, image = false) {
  if (image)
    return /^\$\{[\w.]+\}$/.test(value) ||
      /^data:image\/(png|jpe?g|webp);base64,[\da-z+/=\s]+$/i.test(value) ||
      /^\/(?!\/)[^<>"']*$/.test(value)
      ? value
      : "";
  return /^(https?:\/\/|mailto:|tel:|\/|#|\$\{)/i.test(value) &&
    !/^\/\//.test(value)
    ? value
    : "";
}

function blockHtml(block: EmailBlock): string {
  const wrapper = `text-align:${block.align};padding:${Math.max(0, Math.min(80, block.padding))}px;background-color:${safeColor(block.background)};color:${safeColor(block.color, "#26372c")}`;
  let content = block.html;
  if (block.type === "Heading") content = `<h2>${escapeHtml(block.text)}</h2>`;
  if (block.type === "Columns")
    content =
      '<table role="presentation" style="width:100%;border-collapse:collapse"><tbody><tr>' +
      block.columns
        .map(
          (column) =>
            `<td style="width:${100 / block.columns.length}%;vertical-align:top">${column.map(blockHtml).join("")}</td>`,
        )
        .join("") +
      "</tr></tbody></table>";
  if (block.type === "Button")
    content = `<a href="${escapeHtml(safeTemplateUrl(block.href))}" style="display:inline-block;padding:12px 24px;border-radius:5px;background-color:${safeColor(block.background, "#254a36")};color:${safeColor(block.color)};text-decoration:none">${escapeHtml(block.text)}</a>`;
  if (block.type === "Divider")
    content = `<hr style="border:0;border-top:1px solid ${safeColor(block.color, "#dfe6df")}">`;
  if (block.type === "Image")
    content = block.src
      ? `<img src="${escapeHtml(safeTemplateUrl(block.src, true))}" alt="${escapeHtml(block.alt)}" style="max-width:100%;height:auto">`
      : '<p style="color:#7e8e80">店家圖片</p>';
  if (block.type === "Image" && block.src && block.href)
    content = `<a href="${escapeHtml(safeTemplateUrl(block.href))}">${content}</a>`;
  if (block.type === "Social" || block.type === "Menu")
    content = block.text
      .split("|")
      .map(
        (text, index) =>
          `<a href="${escapeHtml(safeTemplateUrl(block.href.split("\n")[index] || block.href.split("\n")[0] || ""))}" style="color:${safeColor(block.color, "#254a36")};margin:0 8px">${escapeHtml(text.trim())}</a>`,
      )
      .join(" · ");
  return `<div data-email-block="${escapeHtml(block.id)}" style="${wrapper}">${content}</div>`;
}

export function emailDesignHtml(design: EmailDesign) {
  return `<div style="background-color:${safeColor(design.background)};padding:24px 8px"><div style="width:100%;max-width:${design.width}px;margin:0 auto;background-color:${safeColor(design.contentBackground)};color:${safeColor(design.color, "#26372c")};font-family:${escapeHtml(design.fontFamily)};font-size:${design.fontSize}px;line-height:1.7">${design.blocks.map(blockHtml).join("")}</div></div>`;
}

export function findEmailBlock(
  blocks: EmailBlock[],
  id: string,
): EmailBlock | undefined {
  for (const block of blocks) {
    if (block.id === id) return block;
    for (const column of block.columns) {
      const found = findEmailBlock(column, id);
      if (found) return found;
    }
  }
}

export function updateEmailBlock(
  blocks: EmailBlock[],
  id: string,
  update: (block: EmailBlock) => EmailBlock,
): EmailBlock[] {
  return blocks.map((block) =>
    block.id === id
      ? update(block)
      : {
          ...block,
          columns: block.columns.map((column) =>
            updateEmailBlock(column, id, update),
          ),
        },
  );
}

export function removeEmailBlock(
  blocks: EmailBlock[],
  id: string,
): EmailBlock[] {
  return blocks
    .filter((block) => block.id !== id)
    .map((block) => ({
      ...block,
      columns: block.columns.map((column) => removeEmailBlock(column, id)),
    }));
}

export function insertEmailBlock(
  blocks: EmailBlock[],
  block: EmailBlock,
  parentId: string | null,
  columnIndex: number,
  index: number,
): EmailBlock[] {
  if (!parentId) {
    const next = [...blocks];
    next.splice(Math.min(index, next.length), 0, block);
    return next;
  }
  return updateEmailBlock(blocks, parentId, (parent) => ({
    ...parent,
    columns: parent.columns.map((column, current) =>
      current === columnIndex
        ? insertEmailBlock(column, block, null, 0, index)
        : column,
    ),
  }));
}

export function duplicateEmailBlock(block: EmailBlock): EmailBlock {
  return {
    ...block,
    id: crypto.randomUUID(),
    columns: block.columns.map((column) => column.map(duplicateEmailBlock)),
  };
}

export function parseEmailDesign(value: unknown): EmailDesign | null {
  try {
    const design = typeof value === "string" ? JSON.parse(value) : value;
    if (
      !design ||
      design.version !== 1 ||
      !Array.isArray(design.blocks) ||
      !Number.isFinite(design.width) ||
      design.width < 320 ||
      design.width > 900 ||
      !Number.isFinite(design.fontSize) ||
      design.fontSize < 8 ||
      design.fontSize > 48
    )
      return null;
    const ids = new Set<string>();
    function validBlocks(blocks: unknown[], depth: number): boolean {
      if (depth > 8) return false;
      return blocks.every((value) => {
        const block = value as EmailBlock;
        if (
          !block ||
          typeof block.id !== "string" ||
          ids.has(block.id) ||
          !emailBlockTypes.includes(block.type) ||
          !["left", "center", "right"].includes(block.align) ||
          !Number.isFinite(block.padding) ||
          !Array.isArray(block.columns)
        )
          return false;
        if (
          ![
            block.html,
            block.text,
            block.href,
            block.src,
            block.alt,
            block.color,
            block.background,
          ].every((v) => typeof v === "string")
        )
          return false;
        ids.add(block.id);
        if (
          block.type === "Columns" &&
          (block.columns.length < 1 || block.columns.length > 3)
        )
          return false;
        return block.columns.every(
          (column) => Array.isArray(column) && validBlocks(column, depth + 1),
        );
      });
    }
    if (
      ![
        design.background,
        design.contentBackground,
        design.color,
        design.fontFamily,
      ].every((v) => typeof v === "string") ||
      !validBlocks(design.blocks, 0)
    )
      return null;
    return design as EmailDesign;
  } catch {
    return null;
  }
}
