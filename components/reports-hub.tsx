"use client";

import Link from "next/link";
import { ReportBars } from "./report-bars";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import useSWR from "swr";
import { Download, Printer, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { localDate, money } from "@/lib/format";
import { reportNavigation, type ReportData } from "@/lib/reporting";
import { downloadExcel, downloadPdf, exportSources } from "@/lib/report-export";
import type { DemoRecord } from "@/lib/replica";
import type { DetailSelection } from "@/lib/types";
import { hasAccess } from "@/lib/session";
import { useSession } from "./session-provider";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Dialog, Field, PageHeading, TableRegion } from "./ui";
import { RecordGrid, type GridColumn } from "./record-grid";

export function ReportsHub() {
  return (
    <Suspense>
      <ReportQuery />
    </Suspense>
  );
}
function ReportQuery() {
  const query = useSearchParams();
  return (
    <ReportContent
      key={query.toString()}
      initialReport={query.get("report") || "profit"}
      initialTab={query.get("tab") || "Summary"}
      initialEmployee={query.get("employee") || ""}
    />
  );
}
function ReportContent({
  initialReport,
  initialTab,
  initialEmployee,
}: {
  initialReport: string;
  initialTab: string;
  initialEmployee: string;
}) {
  const { db, inspect, notify } = useWorkspace();
  const { session } = useSession();
  const { t, downloadCsv, dateLabel } = useI18n();
  const [selected, setSelected] = useState(
      reportNavigation.some((row) => row.key === initialReport)
        ? initialReport
        : "profit",
    ),
    [interval, setInterval] = useState("This Month"),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const [cash, setCash] = useState(false),
    [dateBasis, setDateBasis] = useState("Created Date"),
    [employeeId, setEmployeeId] = useState(initialEmployee),
    [source, setSource] = useState("customers"),
    [year, setYear] = useState(Number(localDate().slice(0, 4)));
  const [tab, setTab] = useState(initialTab),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [record, setRecord] = useState<DemoRecord>();
  const [fleetOnly, setFleetOnly] = useState(false);
  const tabs =
    (
      {
        profit: ["Summary", "Detailed ledgers"],
        revenue: ["Income", "Expenses & Purchases", "All"],
        sales: ["Sales", "Purchases"],
        receivables: [
          "Debit (You Expect to Receive)",
          "Credit (Expected of You to Pay)",
        ],
        parts: ["Parts", "Services", "Sales Tax Report"],
        stock: ["Inventory", "Parts profit", "Labor profit", "Net Profit"],
        employees: ["Work assigned", "Time Tracked", "Salaries paid"],
        invoiceTax: [
          "Invoice Tax",
          "Expenses Tax",
          "Purchases Tax",
          "Sales Tax Report",
        ],
        statistics: ["All", "Profit", "Items"],
      } as Record<string, string[]>
    )[selected] || [];
  const activeTab = tabs.includes(tab) ? tab : tabs[0] || "All";
  const effectiveKey =
    selected === "sales" && activeTab === "Purchases"
      ? "purchases"
      : selected === "receivables" && activeTab.startsWith("Credit")
        ? "payables"
        : selected === "parts" && activeTab === "Services"
          ? "services"
          : selected === "stock" && activeTab !== "Inventory"
            ? "labor"
            : selected;
  const supportsPaidDate =
    [
      "profit",
      "revenue",
      "sales",
      "receivables",
      "purchases",
      "payables",
      "parts",
      "services",
      "labor",
      "invoiceTax",
      "expenseTax",
    ].includes(effectiveKey) ||
    (selected === "employees" && activeTab === "Work assigned");
  const effectiveDateBasis =
    !supportsPaidDate && dateBasis === "Paid Date" ? "Created Date" : dateBasis;
  const params = new URLSearchParams({
    key: effectiveKey,
    interval,
    from,
    to,
    basis: cash ? "Cash Basis" : "Accrual",
    dateBasis: effectiveDateBasis,
    employeeId,
    fleetOnly: String(fleetOnly),
    source,
    year: String(year),
    tab: activeTab,
  });
  const rangeReady = interval !== "Custom" || Boolean(from && to && from <= to);
  const {
    data,
    error: loadError,
    isLoading,
    mutate,
  } = useSWR<ReportData>(
    rangeReady ? `/reports?${params}` : null,
    (path: string) => api(path),
    {
      revalidateOnFocus: db.replica.preferences.liveSyncDisabled !== true,
    },
  );
  const columns: GridColumn<DemoRecord>[] = (data?.fields || []).map(
    (field) => ({
      key: field.key,
      label: field.label,
      value: (row) =>
        typeof row[field.key] === "number"
          ? Number(row[field.key])
          : typeof row[field.key] === "boolean"
            ? Boolean(row[field.key])
            : String(row[field.key] ?? ""),
      kind: field.money
        ? "money"
        : field.key === "status"
          ? "status"
          : ["date", "paidAt", "wipAt", "completedAt", "createdAt"].includes(
                field.key,
              )
            ? "date"
            : undefined,
    }),
  );
  function openRow(row: DemoRecord) {
    if (
      row.referenceId &&
      ["invoice", "work-order", "customer", "vehicle", "part"].includes(
        String(row.referenceKind),
      )
    )
      inspect(
        row.referenceKind as DetailSelection["kind"],
        String(row.referenceId),
      );
    else setRecord(row);
  }
  async function exportReport(format: string) {
    if (!data) return;
    setBusy(true);
    setError("");
    const report = {
      title: t(data.title),
      subtitle: `${dateLabel(data.from)} – ${dateLabel(data.to)} · ${t(data.method)}`,
      shop: db.settings.name,
      fields: data.fields.map((field) => ({ ...field, label: t(field.label) })),
      rows: data.rows.map((row) =>
        Object.fromEntries(
          Object.entries(row).map(([key, value]) => [
            key,
            typeof value === "string" ? t(value) : value,
          ]),
        ),
      ),
    };
    try {
      if (format === "CSV")
        downloadCsv(
          `ari-${selected}.csv`,
          report.fields.map((field) => field.label),
          report.rows.map((row) =>
            report.fields.map((field) =>
              typeof row[field.key] === "number"
                ? Number(row[field.key])
                : String(row[field.key] ?? ""),
            ),
          ),
        );
      else if (format === "Excel")
        await downloadExcel(report, `ari-${selected}`);
      else await downloadPdf(report, `ari-${selected}`);
      notify("Report exported.");
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not export report.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page-enter">
      <PageHeading title="Reports" description="">
        <button className="button" onClick={() => void mutate()}>
          <RefreshCw size={15} />
          {t("Refresh")}
        </button>
        <button className="button" onClick={() => window.print()}>
          <Printer size={15} />
          {t("Print")}
        </button>
        {hasAccess(session, "Reports", "Export") &&
          ["CSV", "Excel", "PDF"].map((format) => (
            <button
              key={format}
              className="button"
              disabled={busy || !data}
              onClick={() => void exportReport(format)}
            >
              <Download size={15} />
              {t("Export report {format}", { format })}
            </button>
          ))}
      </PageHeading>
      <div className="report-workspace">
        <nav className="report-sidebar" aria-label={t("Report categories")}>
          {[...new Set(reportNavigation.map((report) => report.group))].map(
            (group) => (
              <section key={group}>
                <h2>{t(group)}</h2>
                {reportNavigation
                  .filter((report) => report.group === group)
                  .map((report) => (
                    <button
                      key={report.key}
                      className={selected === report.key ? "active" : ""}
                      aria-current={
                        selected === report.key ? "page" : undefined
                      }
                      onClick={() => {
                        setSelected(report.key);
                        setTab("");
                        setRecord(undefined);
                        setError("");
                      }}
                    >
                      {t(report.title)}
                    </button>
                  ))}
              </section>
            ),
          )}
        </nav>
        <section className="report-content">
          <h2>
            {t(
              reportNavigation.find((report) => report.key === selected)
                ?.title || "Reports",
            )}
          </h2>
          <div className="report-controls">
            {selected === "statistics" ? (
              <Field label={t("Year")}>
                <select
                  value={year}
                  onChange={(event) => setYear(Number(event.target.value))}
                >
                  {Array.from(
                    { length: Number(localDate().slice(0, 4)) - 2018 + 1 },
                    (_, index) => Number(localDate().slice(0, 4)) - index,
                  ).map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </Field>
            ) : (
              <>
                <Field label={t("Date range")}>
                  <select
                    value={interval}
                    onChange={(event) => setInterval(event.target.value)}
                  >
                    {[
                      "Last 7 Days",
                      "Last 30 Days",
                      "Last Week",
                      "Last Month",
                      "This Week",
                      "This Month",
                      "This Year",
                      "Last Year",
                      "ALL",
                      "Custom",
                    ].map((value) => (
                      <option key={value} value={value}>
                        {t(value)}
                      </option>
                    ))}
                  </select>
                </Field>
                {interval === "Custom" && (
                  <>
                    <Field label={t("From")}>
                      <input
                        type="date"
                        value={from}
                        onChange={(event) => setFrom(event.target.value)}
                      />
                    </Field>
                    <Field label={t("To")}>
                      <input
                        type="date"
                        value={to}
                        min={from}
                        onChange={(event) => setTo(event.target.value)}
                      />
                    </Field>
                  </>
                )}
                {!["stock", "export", "vendors"].includes(effectiveKey) && (
                  <Field label={t("Filter by date")}>
                    <select
                      value={effectiveDateBasis}
                      disabled={
                        cash && ["profit", "revenue"].includes(selected)
                      }
                      onChange={(event) => setDateBasis(event.target.value)}
                    >
                      {[
                        "Created Date",
                        "Invoice Date",
                        "Updated Date",
                        ...([
                          "profit",
                          "revenue",
                          "sales",
                          "receivables",
                          "purchases",
                          "payables",
                          "parts",
                          "services",
                          "labor",
                          "invoiceTax",
                          "expenseTax",
                        ].includes(selected) ||
                        (selected === "employees" &&
                          activeTab === "Work assigned")
                          ? ["Paid Date"]
                          : []),
                      ].map((value) => (
                        <option key={value} value={value}>
                          {t(value)}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
              </>
            )}
            {["profit", "revenue"].includes(selected) && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={cash}
                  onChange={(event) => setCash(event.target.checked)}
                />
                {t("Cash Basis")}
              </label>
            )}
            {["customers", "vehicles"].includes(selected) && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={fleetOnly}
                  onChange={(event) => setFleetOnly(event.target.checked)}
                />
                {t("Fleet only")}
              </label>
            )}
            {selected === "employees" && (
              <Field label={t("Employee")}>
                <select
                  value={employeeId}
                  onChange={(event) => setEmployeeId(event.target.value)}
                >
                  <option value="">{t("All employees")}</option>
                  {db.replica.records.employees.map((employee) => (
                    <option value={employee.id} key={employee.id}>
                      {String(employee.name)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {selected === "export" && (
              <Field label={t("Data source")}>
                <select
                  value={source}
                  onChange={(event) => setSource(event.target.value)}
                >
                  {exportSources.map((source) => (
                    <option key={source.key} value={source.key}>
                      {t(source.label)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          {tabs.length > 0 && (
            <div className="module-tabs" aria-label={t("Report sections")}>
              {tabs.map((value) => (
                <button
                  key={value}
                  className={value === activeTab ? "active" : ""}
                  aria-pressed={value === activeTab}
                  onClick={() => setTab(value)}
                >
                  {t(value)}
                </button>
              ))}
            </div>
          )}
          {(error || loadError) && (
            <p className="form-error" role="alert">
              {t(error || loadError.message)}
            </p>
          )}
          {!rangeReady && (
            <p role="status">
              {t("Choose From and To dates to load the report.")}
            </p>
          )}
          {isLoading && <p role="status">{t("Loading report…")}</p>}
          {data && (
            <>
              <div className="report-summary">
                {data.summary.map((row) => (
                  <article key={row.label}>
                    <span>{t(row.label)}</span>
                    <strong>
                      {row.money
                        ? money(row.value)
                        : row.value.toLocaleString()}
                    </strong>
                  </article>
                ))}
              </div>
              {["profit", "revenue"].includes(selected) && (
                <p className="report-method">
                  {t(
                    cash
                      ? "Cash Basis allocates invoice revenue and line costs in proportion to received payments and refunds."
                      : "Accrual uses invoice dates, recorded line-item costs and operating expenses.",
                  )}
                </p>
              )}
              {selected === "invoiceTax" && (
                <p className="report-method">
                  {t(
                    "Tax columns use the document’s saved tax breakdown. Legacy documents keep their recorded tax total in Tax1.",
                  )}
                </p>
              )}
              {data.series.length > 0 && (
                <ReportBars
                  series={data.series}
                  primary={
                    selected === "statistics"
                      ? "Invoice Totals per Month"
                      : "Income"
                  }
                />
              )}
              {selected === "statistics" && (
                <>
                  <div className="report-summary">
                    {data.highlights?.map((row) => (
                      <article key={row.label}>
                        <span>{t(row.label)}</span>
                        <strong>{row.text}</strong>
                      </article>
                    ))}
                  </div>
                  <section className="panel report-status-distribution">
                    <h3>{t("Invoice Statuses per Year")}</h3>
                    {data.statusCounts?.map((row) => (
                      <div key={row.status}>
                        <span>{t(row.status)}</span>
                        <meter
                          min="0"
                          max={Math.max(
                            1,
                            ...(data.statusCounts || []).map(
                              (row) => row.count,
                            ),
                          )}
                          value={row.count}
                        >
                          {row.count}
                        </meter>
                        <strong>{row.count}</strong>
                        <span>{money(row.total)}</span>
                      </div>
                    ))}
                  </section>
                  <h3>{t("Due Invoices")}</h3>
                  <RecordGrid
                    id="statistics-due"
                    title="Due Invoices"
                    rows={data.dueInvoices || []}
                    columns={[
                      {
                        key: "number",
                        label: "Invoice",
                        value: (row) => String(row.number),
                      },
                      {
                        key: "customer",
                        label: "Customer",
                        value: (row) => String(row.customer),
                      },
                      {
                        key: "total",
                        label: "Total",
                        kind: "money",
                        value: (row) => Number(row.total),
                      },
                      {
                        key: "paid",
                        label: "Paid amount",
                        kind: "money",
                        value: (row) => Number(row.paid),
                      },
                      {
                        key: "balance",
                        label: "Balance due",
                        kind: "money",
                        value: (row) => Number(row.balance),
                      },
                    ]}
                    onOpen={openRow}
                  />
                </>
              )}
              <RecordGrid
                key={`${selected}-${activeTab}`}
                id={`report-${selected}-${activeTab}`}
                title={data.title}
                rows={data.rows}
                columns={columns}
                initialColumns={columns.map((column) => column.key)}
                onOpen={
                  data.rows.some((row) => row.referenceId) ||
                  ["revenue", "employees", "purchases", "payables"].includes(
                    selected,
                  )
                    ? openRow
                    : undefined
                }
              />
            </>
          )}
        </section>
      </div>
      {record && data && (
        <Dialog title="Report record" onClose={() => setRecord(undefined)}>
          <div className="dialog-body">
            <TableRegion label="Report record">
              <table className="data-table">
                <tbody>
                  {data.fields.map((field) => (
                    <tr key={field.key}>
                      <th scope="row">{t(field.label)}</th>
                      <td>
                        {field.money
                          ? money(Number(record[field.key] || 0))
                          : t(String(record[field.key] ?? "—"))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableRegion>
            {db.replica.records.accounting.some(
              (entry) => entry.id === record.id,
            ) && (
              <Link className="button" href="/accounting/">
                {t("Open accounting")}
              </Link>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
