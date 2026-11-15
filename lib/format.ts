import type { DocumentOptions, LineItem } from "./types";

let displayCurrency = "TWD";
let displayDateFormat = "";

export function configureFormatting(preferences: Record<string, unknown>) {
  displayCurrency =
    typeof preferences.currency === "string" ? preferences.currency : "TWD";
  displayDateFormat =
    typeof preferences.dateFormat === "string" ? preferences.dateFormat : "";
}

export function money(amount: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: displayCurrency,
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(amount);
}

export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + days);
  return localDate(value);
}

export function dateOnly(value: string) {
  if (!value) return "";
  if (!value.includes("T")) return value.slice(0, 10);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : localDate(date);
}

export function dateLabel(
  date: string,
  options?: Intl.DateTimeFormatOptions,
  locale = "zh-TW",
) {
  if (
    !date ||
    !/^\d{4}-\d{2}-\d{2}/.test(date) ||
    Number.isNaN(Date.parse(date.slice(0, 10)))
  )
    return date || "—";
  const parsed = new Date(
    date.includes("T") ? date : `${date.slice(0, 10)}T12:00:00`,
  );
  if (!options && displayDateFormat) {
    const [year, month, day] = localDate(parsed).split("-");
    if (displayDateFormat === "MM/DD/YYYY") return `${month}/${day}/${year}`;
    if (displayDateFormat === "DD/MM/YYYY") return `${day}/${month}/${year}`;
    const shortMonth = new Intl.DateTimeFormat("en", { month: "short" }).format(
      new Date(`${year}-${month}-${day}T12:00:00`),
    );
    const tokens: Record<string, string> = {
      yyyy: year,
      yy: year.slice(-2),
      MMM: shortMonth,
      MM: month,
      dd: day,
    };
    if (
      /^(yyyy|yy|MMM|MM|dd)(-(yyyy|yy|MMM|MM|dd)){2}$/.test(displayDateFormat)
    )
      return displayDateFormat.replace(
        /yyyy|MMM|yy|MM|dd/g,
        (token) => tokens[token],
      );
    return `${year}-${month}-${day}`;
  }
  return parsed.toLocaleString(
    locale,
    options ?? { month: "short", day: "numeric", year: "numeric" },
  );
}

export function documentTax(items: LineItem[], options: DocumentOptions = {}) {
  if (options.taxRate === undefined) return 0;
  const accepted = items.filter((item) => !item.declined);
  const subtotal = accepted.reduce(
    (sum, item) => sum + item.quantity * item.price,
    0,
  );
  const ratio = subtotal
    ? Math.max(0, subtotal - (options.discount ?? 0)) / subtotal
    : 0;
  return (
    Math.round(
      (accepted.reduce(
        (sum, item) =>
          sum +
          (item.quantity *
            item.price *
            ratio *
            (item.taxRate ?? options.taxRate ?? 0)) /
            100,
        0,
      ) +
        (options.otherTax ?? 0)) *
        100,
    ) / 100
  );
}

export function orderTotal(items: LineItem[], options: DocumentOptions = {}) {
  const subtotal = items.reduce(
    (total, item) => total + (item.declined ? 0 : item.quantity * item.price),
    0,
  );
  const discounted = Math.max(0, subtotal - (options.discount ?? 0));
  return (
    Math.round(
      (discounted + documentTax(items, options) + (options.other ?? 0)) * 100,
    ) / 100
  );
}

export function initials(name: string) {
  return name.slice(0, 1);
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number)[][],
) {
  const escape = (value: string | number) => {
    const text = String(value);
    // Keep spreadsheet applications from interpreting user-entered data as formulas.
    const safe = /^[=+@\-\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const blob = new Blob(
    [
      "\uFEFF",
      [headers, ...rows].map((row) => row.map(escape).join(",")).join("\r\n"),
    ],
    { type: "text/csv;charset=utf-8;" },
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
