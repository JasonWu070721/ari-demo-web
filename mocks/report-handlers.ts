import { accountingView } from "@/lib/accounting";
import { requestActor } from "./access";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase } from "./database";
import {
  buildReport,
  reportCatalog,
  reportOptions,
  reportDateBases,
} from "@/lib/reporting";
import {
  buildDashboard,
  dashboardOptions,
  dashboardPeriods,
} from "@/lib/dashboard";

function validDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value
  );
}
const failure = (message: string) =>
  HttpResponse.json({ message }, { status: 422 });
export const reportHandlers = [
  http.get("*/api/v1/reports", ({ request }) => {
    const options = reportOptions(new URL(request.url).searchParams);
    if (
      !reportCatalog.some((report) => report.key === options.key) ||
      ![
        "ALL",
        "All time",
        "All Time",
        "Last 7 Days",
        "Last 30 Days",
        "Last 90 Days",
        "This Week",
        "Last Week",
        "This Month",
        "Last Month",
        "This Year",
        "Last Year",
        "Custom",
      ].includes(options.interval) ||
      !["Accrual", "Cash Basis"].includes(options.basis) ||
      !reportDateBases.some((basis) => basis === options.dateBasis) ||
      !Number.isInteger(options.year) ||
      options.year < 2018 ||
      options.year > new Date().getFullYear() + 1
    )
      return failure("Choose valid report options.");
    if (
      options.interval === "Custom" &&
      (!validDate(options.from) ||
        !validDate(options.to) ||
        options.from > options.to)
    )
      return failure("Choose a valid report date range.");
    try {
      return HttpResponse.json(
        buildReport(accountingView(getDatabase(), requestActor()), options),
      );
    } catch (error) {
      return failure(
        error instanceof Error ? error.message : "Could not load report.",
      );
    }
  }),
  http.get("*/api/v1/dashboard", ({ request }) => {
    const options = dashboardOptions(new URL(request.url).searchParams);
    if (
      ![3, 6, 12].includes(options.months) ||
      ![
        options.payments,
        options.purchases,
        options.expenses,
        options.profit,
      ].every((period) => dashboardPeriods.includes(period)) ||
      ![options.appointments, options.reminders].every((period) =>
        [
          "Today",
          "Tomorrow",
          "Next 7 Days",
          "Next 30 Days",
          "All upcoming",
        ].includes(period),
      )
    )
      return failure("Choose valid dashboard filters.");
    return HttpResponse.json(
      buildDashboard(accountingView(getDatabase(), requestActor()), options),
    );
  }),
];
