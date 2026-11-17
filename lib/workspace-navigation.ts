import { dateBounds } from "./date-ranges";
import { dateOnly } from "./format";

export const dateFilterIntervals = [
  "ALL",
  "Last 7 Days",
  "Last 30 Days",
  "Last 90 Days",
  "Last Week",
  "Last Month",
  "This Week",
  "This Month",
  "This Year",
  "Last Year",
  "Today",
  "Tomorrow",
  "Next 7 Days",
  "Next 30 Days",
  "All upcoming",
  "Custom",
];

export interface DateFilter {
  interval: string;
  from: string;
  to: string;
}

export function readDateFilter(
  query: Pick<URLSearchParams, "get">,
  fallback = "ALL",
): DateFilter {
  const requested = query.get("interval") || fallback;
  const interval = dateFilterIntervals.includes(requested)
    ? requested
    : fallback;
  const validDate = (value: string | null) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
    const parsed = new Date(`${value}T12:00:00Z`);
    return !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
      ? value
      : "";
  };
  return {
    interval,
    from: validDate(query.get("from")),
    to: validDate(query.get("to")),
  };
}

export function matchesDateFilter(value: string, filter: DateFilter) {
  const [from, to] = dateBounds(filter.interval, filter.from, filter.to);
  const date = dateOnly(value);
  return (!from || date >= from) && (!to || date <= to);
}

export function dashboardDrilldown(
  widget: "purchases" | "expenses" | "profit" | "payments" | "appointments",
  interval: string,
) {
  const query = new URLSearchParams({ interval });
  if (widget === "purchases" || widget === "expenses") {
    query.set("tab", widget === "purchases" ? "Purchases" : "Expenses");
    return `/accounting/?${query}`;
  }
  if (widget === "profit") {
    query.set("report", "profit");
    return `/reports/?${query}`;
  }
  if (widget === "appointments") {
    query.set("mode", "list");
    return `/appointments/?${query}`;
  }
  return `/payments/?${query}`;
}
