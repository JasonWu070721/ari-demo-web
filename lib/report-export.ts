import { vehicleOdometerUnit } from "./odometer";
import { invoiceBalanceDue } from "./payments";
import { excludedInvoiceStatuses } from "./invoice-status";
import type { Database } from "./types";
import type { DemoRecord } from "./replica";

export interface ReportField {
  key: string;
  label: string;
  money?: boolean;
}
export interface ExportReport {
  title: string;
  subtitle: string;
  shop: string;
  fields: ReportField[];
  rows: Record<string, unknown>[];
}
export const exportSources = [
  { key: "customers", label: "Clients" },
  { key: "partsSold", label: "Parts Sold" },
  { key: "servicesPerformed", label: "Services Performed" },
  { key: "invoices", label: "Invoices & Estimates" },
  { key: "expenses", label: "Expenses" },
  { key: "purchases", label: "Purchases" },
  { key: "vendors", label: "Vendors" },
  { key: "vehicles", label: "Vehicles" },
];
export function exportSourceData(
  db: Database,
  source: string,
  inPeriod: (date: string) => boolean,
): { fields: ReportField[]; rows: DemoRecord[] } {
  if (source === "partsSold" || source === "servicesPerformed") {
    const rows = db.invoices
      .filter(
        (invoice) =>
          invoice.kind === "Invoice" &&
          !excludedInvoiceStatuses.includes(invoice.status) &&
          !invoice.archived &&
          inPeriod(invoice.createdAt),
      )
      .flatMap((invoice) =>
        invoice.items
          .filter(
            (item) =>
              !item.declined &&
              item.type === (source === "partsSold" ? "Part" : "Labor"),
          )
          .map((item) => ({
            id: `${invoice.id}-${item.id}`,
            createdAt: invoice.createdAt,
            date: invoice.createdAt,
            number: invoice.number,
            status: invoice.status,
            customer:
              db.customers.find((row) => row.id === invoice.customerId)?.name ||
              "",
            name: item.name,
            quantity: item.quantity,
            price: item.price,
            total: item.price * item.quantity,
          })),
      );
    return {
      rows,
      fields: [
        { key: "date", label: "Date" },
        { key: "number", label: "Invoice" },
        { key: "status", label: "Invoice Status" },
        { key: "customer", label: "Customer" },
        { key: "name", label: "Name" },
        { key: "quantity", label: "Quantity" },
        { key: "price", label: "Unit price", money: true },
        { key: "total", label: "Total", money: true },
      ],
    };
  }
  if (source === "invoices")
    return {
      rows: db.invoices
        .filter((row) => inPeriod(row.createdAt))
        .map((row) => ({
          id: row.id,
          createdAt: row.createdAt,
          date: row.createdAt,
          number: row.number,
          kind: row.kind,
          status: row.status,
          customer:
            db.customers.find((customer) => customer.id === row.customerId)
              ?.name || "",
          title: row.title,
          total: row.total,
          paid: row.paid,
          balance: invoiceBalanceDue(row),
        })),
      fields: [
        { key: "date", label: "Date" },
        { key: "number", label: "Document number" },
        { key: "kind", label: "Type" },
        { key: "status", label: "Invoice Status" },
        { key: "customer", label: "Customer" },
        { key: "title", label: "Title" },
        { key: "total", label: "Total", money: true },
        { key: "paid", label: "Paid amount", money: true },
        { key: "balance", label: "Balance due", money: true },
      ],
    };
  if (source === "expenses" || source === "purchases")
    return {
      rows: db.replica.records.accounting
        .filter(
          (row) =>
            row.kind === (source === "expenses" ? "Expense" : "Purchase") &&
            inPeriod(String(row.date || row.createdAt)),
        )
        .map((row) => ({
          ...row,
          vendor:
            db.replica.records.vendors.find(
              (vendor) => vendor.id === row.vendorId,
            )?.name || "",
        })),
      fields: [
        { key: "date", label: "Date" },
        { key: "name", label: "Name" },
        { key: "vendor", label: "Vendor" },
        { key: "amount", label: "Amount", money: true },
        { key: "tax", label: "Tax", money: true },
        { key: "status", label: "Status" },
        { key: "notes", label: "Notes" },
      ],
    };
  if (source === "vehicles")
    return {
      rows: db.vehicles.map((row) => ({
        ...row,
        odoUnit: vehicleOdometerUnit(db, row),
        createdAt: "",
        customer:
          db.customers.find((customer) => customer.id === row.customerId)
            ?.name || "",
      })) as DemoRecord[],
      fields: [
        { key: "plate", label: "Plate" },
        { key: "make", label: "Make" },
        { key: "model", label: "Model" },
        { key: "year", label: "Year" },
        { key: "vin", label: "VIN" },
        { key: "mileage", label: "Mileage" },
        { key: "odoUnit", label: "Odometer unit" },
        { key: "customer", label: "Customer" },
      ],
    };
  const fields =
    source === "vendors"
      ? ["name", "phone", "email", "address", "taxId"]
      : ["name", "phone", "email", "address", "companyName"];
  const rows = (
    source === "vendors" ? db.replica.records.vendors : db.customers
  ).filter((row) => !row.createdAt || inPeriod(row.createdAt)) as DemoRecord[];
  const labels: Record<string, string> = {
    name: "Name",
    phone: "Phone",
    email: "Email",
    address: "Address",
    taxId: "Tax ID",
    companyName: "Company name",
  };
  return { rows, fields: fields.map((key) => ({ key, label: labels[key] })) };
}
function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function downloadExcel(report: ExportReport, filename: string) {
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  const sheet = [
    report.fields.map((field) => ({
      value: field.label,
      fontWeight: "bold" as const,
      backgroundColor: "#E9F0E8",
      wrap: true,
    })),
    ...report.rows.map((row) =>
      report.fields.map((field) => ({
        value:
          typeof row[field.key] === "number"
            ? Number(row[field.key])
            : String(row[field.key] ?? ""),
        format: field.money ? "#,##0.00" : undefined,
        wrap: true,
      })),
    ),
  ];
  const blob = await writeExcelFile(sheet, {
    sheet: report.title.replace(/[\\/?*\[\]:]/g, "").slice(0, 31) || "ARI",
    columns: report.fields.map(() => ({ width: 24 })),
    stickyRowsCount: 1,
  }).toBlob();
  download(blob, `${filename}.xlsx`);
}
export async function downloadPdf(report: ExportReport, filename: string) {
  const [{ PDFDocument, rgb }, { default: fontkit }, response] =
    await Promise.all([
      import("pdf-lib"),
      import("@pdf-lib/fontkit"),
      fetch("/fonts/NotoSansTC-Regular.ttf"),
    ]);
  if (!response.ok) throw new Error("Could not load the PDF font.");
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const font = await document.embedFont(await response.arrayBuffer(), {
    // The bundled CJK font loses glyph outlines with fontkit subsetting.
    subset: false,
    // Localized digit alternates are absent from pdf-lib's Unicode map.
    features: { locl: false },
  });
  document.setTitle(report.title);
  document.setAuthor(report.shop);
  document.setLanguage("zh-TW");
  function wrap(value: string, width: number, size = 9) {
    const lines: string[] = [];
    let current = "";
    for (const character of value.replaceAll("\r", "")) {
      if (
        character === "\n" ||
        (current && font.widthOfTextAtSize(current + character, size) > width)
      ) {
        lines.push(current);
        current = character === "\n" ? "" : character;
      } else current += character;
    }
    lines.push(current);
    return lines;
  }
  const text = (value: unknown) =>
    String(value ?? "").replace(
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,
      "",
    );
  const groups: ReportField[][] = [];
  for (let index = 0; index < report.fields.length; index += 6)
    groups.push(report.fields.slice(index, index + 6));
  if (!groups.length) groups.push([]);
  for (const fields of groups) {
    const width = 762 / Math.max(1, fields.length);
    let page = document.addPage([842, 595]);
    let y = 485;
    function heading() {
      page.drawText(report.shop, { x: 40, y: 556, size: 11, font });
      page.drawText(report.title, { x: 40, y: 528, size: 18, font });
      const subtitle = wrap(report.subtitle, 762, 9);
      subtitle.forEach((line, index) =>
        page.drawText(line, { x: 40, y: 507 - index * 12, size: 9, font }),
      );
      const headerBottom = Math.min(
        468,
        507 - Math.max(0, subtitle.length - 1) * 12 - 40,
      );
      page.drawRectangle({
        x: 40,
        y: headerBottom,
        width: 762,
        height: 26,
        color: rgb(0.91, 0.94, 0.91),
      });
      fields.forEach((field, index) =>
        page.drawText(field.label, {
          x: 45 + index * width,
          y: headerBottom + 9,
          size: 9,
          font,
        }),
      );
      y = headerBottom - 6;
    }
    heading();
    for (const row of report.rows) {
      const cells = fields.map((field) =>
        wrap(text(row[field.key]), width - 12),
      );
      const lineCount = Math.max(1, ...cells.map((lines) => lines.length));
      for (let start = 0; start < lineCount;) {
        if (y < 68) {
          page = document.addPage([842, 595]);
          heading();
        }
        const count = Math.min(lineCount - start, Math.floor((y - 52) / 13));
        cells.forEach((lines, index) =>
          lines.slice(start, start + count).forEach((line, offset) =>
            page.drawText(line, {
              x: 45 + index * width,
              y: y - 11 - offset * 13,
              size: 9,
              font,
            }),
          ),
        );
        y -= count * 13 + 8;
        start += count;
        page.drawLine({
          start: { x: 40, y },
          end: { x: 802, y },
          color: rgb(0.85, 0.88, 0.85),
          thickness: 0.5,
        });
        y -= 5;
      }
    }
  }
  const pages = document.getPages();
  pages.forEach((page, index) =>
    page.drawText(`${index + 1} / ${pages.length}`, {
      x: 770,
      y: 28,
      size: 9,
      font,
    }),
  );
  const bytes = await document.save();
  download(
    new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
    `${filename}.pdf`,
  );
}
