"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import useSWR from "swr";
import { RefreshCw, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { dashboardPeriods, type DashboardData } from "@/lib/dashboard";
import { dashboardDrilldown } from "@/lib/workspace-navigation";
import type { DemoRecord } from "@/lib/replica";
import type { Period } from "@/lib/selectors";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { PageHeading } from "./ui";
import { RecordGrid, type GridColumn } from "./record-grid";
import { DashboardMonthlyChart } from "./dashboard-monthly-chart";
import { ReportBars } from "./report-bars";

export function PeriodSelect({
  value,
  onChange,
}: {
  value: Period;
  onChange: (period: Period) => void;
}) {
  const { t } = useI18n();
  return (
    <select
      aria-label={t("Date range")}
      value={value}
      onChange={(event) => onChange(event.target.value as Period)}
    >
      {["This month", "Last month", "Last 7 days"].map((value) => (
        <option key={value} value={value}>
          {t(value)}
        </option>
      ))}
    </select>
  );
}
function DashboardWidget({
  title,
  filter,
  children,
  link,
}: {
  title: string;
  filter?: ReactNode;
  children: ReactNode;
  link?: string;
}) {
  const { t } = useI18n();
  return (
    <section className="panel dashboard-widget">
      <header className="panel-heading">
        <h2>{t(title)}</h2>
        {filter}
      </header>
      {children}
      {link && (
        <Link className="dashboard-widget-link" href={link}>
          {t("View all")}
        </Link>
      )}
    </section>
  );
}
export function Dashboard() {
  const { db, create, inspect, reload } = useWorkspace();
  const { t, dateLabel } = useI18n();
  const [months, setMonths] = useState(3),
    [periods, setPeriods] = useState({
      payments: "This Month",
      purchases: "This Month",
      expenses: "This Month",
      profit: "This Month",
      appointments: "Next 7 Days",
      reminders: "Next 7 Days",
    });
  const [actionError, setActionError] = useState("");
  const [stopping, setStopping] = useState("");
  const params = new URLSearchParams({ months: String(months), ...periods });
  const { data, error, isLoading, mutate } = useSWR<DashboardData>(
    `/dashboard?${params}`,
    (path: string) => api(path),
    {
      refreshInterval: db.replica.preferences.liveSyncDisabled ? 0 : 15000,
      revalidateOnFocus: db.replica.preferences.liveSyncDisabled !== true,
    },
  );
  const periodFilter = (key: keyof typeof periods, upcoming = false) => (
    <select
      aria-label={`${t(key)} ${t("Date range")}`}
      value={periods[key]}
      onChange={(event) =>
        setPeriods({ ...periods, [key]: event.target.value })
      }
    >
      {(upcoming
        ? [
            "Today",
            ...(key === "appointments" ? ["Tomorrow"] : []),
            "Next 7 Days",
            "Next 30 Days",
            "All upcoming",
          ]
        : dashboardPeriods
      ).map((value) => (
        <option key={value} value={value}>
          {t(value)}
        </option>
      ))}
    </select>
  );
  const grid = (
    id: string,
    title: string,
    rows: DemoRecord[],
    columns: GridColumn<DemoRecord>[],
    open?: (row: DemoRecord) => void,
    actions?: (row: DemoRecord) => ReactNode,
  ) => (
    <RecordGrid
      id={`dashboard-${id}`}
      title={title}
      rows={rows}
      columns={columns}
      initialPageSize={5}
      initialColumns={columns.map((column) => column.key)}
      exportPermission={{ module: "Reports", action: "Create" }}
      onOpen={open}
      actions={actions}
    />
  );
  return (
    <div className="page-enter">
      {actionError && (
        <p className="form-error" role="alert">
          {t(actionError)}
        </p>
      )}
      <PageHeading title="Dashboard" description="">
        <label className="dashboard-month-filter">
          <span>{t("Time window")}</span>
          <select
            value={months}
            aria-label={t("Dashboard time window")}
            onChange={(event) => setMonths(Number(event.target.value))}
          >
            {[3, 6, 12].map((value) => (
              <option key={value} value={value}>
                {t("Last {count} months", { count: value })}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button"
          onClick={async () => {
            await reload();
            await mutate();
          }}
        >
          <RefreshCw size={15} />
          {t("Refresh")}
        </button>
        <button className="button primary" onClick={() => create("work-order")}>
          <Plus size={15} />
          {t("New work order")}
        </button>
      </PageHeading>
      {error && (
        <p role="alert" className="form-error">
          {t(error.message)}
        </p>
      )}
      {isLoading && <p role="status">{t("Loading dashboard…")}</p>}
      {data && (
        <>
          <p className="dashboard-range">
            {dateLabel(data.from)} – {dateLabel(data.to)}
          </p>
          <div className="dashboard-monthly-widgets">
            <DashboardWidget title="Estimate Count" link="/estimates/">
              <DashboardMonthlyChart
                title="Estimate Count"
                months={data.monthly}
                primary={{ key: "estimates", label: "Estimates" }}
              />
            </DashboardWidget>
            <DashboardWidget title="Invoice Count" link="/invoice-list/">
              <DashboardMonthlyChart
                title="Invoice Count"
                months={data.monthly}
                primary={{ key: "invoices", label: "Invoices" }}
              />
            </DashboardWidget>
            <DashboardWidget title="Invoiced Amounts" link="/reports/">
              <DashboardMonthlyChart
                title="Invoiced Amounts"
                months={data.monthly}
                primary={{ key: "total", label: "Total" }}
                secondary={{ key: "paid", label: "Paid amount" }}
                currency
              />
            </DashboardWidget>
            <DashboardWidget title="Clients" link="/customers/">
              <DashboardMonthlyChart
                title="Clients"
                months={data.monthly}
                primary={{
                  key: "existingCustomers",
                  label: "Existing clients",
                }}
                secondary={{ key: "newCustomers", label: "New clients" }}
                stacked
              />
            </DashboardWidget>
            <DashboardWidget title="Vehicles" link="/vehicles/">
              <DashboardMonthlyChart
                title="Vehicles"
                months={data.monthly}
                primary={{
                  key: "existingVehicles",
                  label: "Existing vehicles",
                }}
                secondary={{ key: "newVehicles", label: "New vehicles" }}
                stacked
              />
            </DashboardWidget>
          </div>
          <DashboardWidget title="Amounts per Status" link="/work-orders/">
            <div className="dashboard-statuses">
              {data.statuses.map((row) => (
                <Link
                  key={row.id}
                  href={`/work-orders/?status=${encodeURIComponent(row.status)}`}
                >
                  <span>{t(row.label)}</span>
                  <strong>{row.orders}</strong>
                  <small>{money(row.total)}</small>
                </Link>
              ))}
            </div>
          </DashboardWidget>
          <div className="dashboard-widgets">
            <DashboardWidget
              title="Payments by Type"
              filter={periodFilter("payments")}
              link={dashboardDrilldown("payments", periods.payments)}
            >
              <ReportBars series={data.paymentsByType} primary="Payments" />
              {!data.paymentsByType.length && (
                <p className="empty-hint">{t("No payments in this period.")}</p>
              )}
            </DashboardWidget>
            <DashboardWidget
              title="Payments by Month"
              link={dashboardDrilldown("payments", periods.payments)}
            >
              <ReportBars series={data.paymentsByMonth} primary="Payments" />
            </DashboardWidget>
            {(["purchases", "expenses", "profit"] as const).map((key) => (
              <DashboardWidget
                key={key}
                title={
                  key === "purchases"
                    ? "Purchases"
                    : key === "expenses"
                      ? "Expenses"
                      : "Profit"
                }
                filter={periodFilter(key)}
                link={dashboardDrilldown(key, periods[key])}
              >
                {key === "profit" ? (
                  <dl className="dashboard-profit-breakdown">
                    {(
                      [
                        ["parts", "Parts profit"],
                        ["labor", "Labor profit"],
                        ["discounts", "Discounts"],
                        ["net", "Net profit"],
                      ] as const
                    ).map(([field, label]) => (
                      <div key={field}>
                        <dt>{t(label)}</dt>
                        <dd>{money(data.profitBreakdown[field])}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <strong className="dashboard-amount">
                    {money(data[key])}
                  </strong>
                )}
              </DashboardWidget>
            ))}
            <DashboardWidget
              title="Due Invoices"
              link="/invoice-list/?scope=due"
            >
              {grid(
                "due",
                "Due Invoices",
                data.dueInvoices,
                [
                  {
                    key: "number",
                    label: "Invoice",
                    value: (row) => String(row.number ?? ""),
                  },
                  {
                    key: "customer",
                    label: "Client",
                    value: (row) => String(row.customer ?? ""),
                  },
                  {
                    key: "vehicle",
                    label: "Vehicle",
                    value: (row) => String(row.vehicle ?? ""),
                  },
                  {
                    key: "total",
                    label: "Total",
                    kind: "money",
                    value: (row) => Number(row.total ?? ""),
                  },
                  {
                    key: "paid",
                    label: "Paid amount",
                    kind: "money",
                    value: (row) => Number(row.paid ?? ""),
                  },
                  {
                    key: "balance",
                    label: "Balance due",
                    kind: "money",
                    value: (row) => Number(row.balance ?? ""),
                  },
                ],
                (row) => inspect("invoice", row.id),
              )}
            </DashboardWidget>
            <DashboardWidget
              title="Upcoming Appointments"
              filter={periodFilter("appointments", true)}
              link={dashboardDrilldown("appointments", periods.appointments)}
            >
              {grid(
                "appointments",
                "Upcoming Appointments",
                data.appointments,
                [
                  {
                    key: "date",
                    label: "Date",
                    kind: "date",
                    value: (row) => String(row.date ?? ""),
                  },
                  {
                    key: "time",
                    label: "Time",
                    value: (row) => String(row.time ?? ""),
                  },
                  {
                    key: "customer",
                    label: "Customer",
                    value: (row) => String(row.customer ?? ""),
                  },
                  {
                    key: "name",
                    label: "Service",
                    value: (row) => String(row.name ?? ""),
                  },
                  {
                    key: "technician",
                    label: "Technician",
                    value: (row) => String(row.technician ?? ""),
                  },
                ],
                (row) => inspect("appointment", row.id),
              )}
            </DashboardWidget>
            <DashboardWidget
              title="Upcoming Service Reminders"
              filter={periodFilter("reminders", true)}
              link="/service-reminders/"
            >
              {grid("reminders", "Upcoming Service Reminders", data.reminders, [
                {
                  key: "date",
                  label: "Due date",
                  kind: "date",
                  value: (row) => String(row.date ?? ""),
                },
                {
                  key: "name",
                  label: "Reminder",
                  value: (row) => String(row.name ?? ""),
                },
                {
                  key: "customer",
                  label: "Customer",
                  value: (row) => String(row.customer ?? ""),
                },
                {
                  key: "vehicle",
                  label: "Vehicle",
                  value: (row) => String(row.vehicle ?? ""),
                },
              ])}
            </DashboardWidget>
            <DashboardWidget title="Out-of-Stock Parts" link="/inventory/">
              {grid(
                "stock",
                "Out-of-Stock Parts",
                data.stock,
                [
                  {
                    key: "name",
                    label: "Item",
                    value: (row) => String(row.name ?? ""),
                  },
                  {
                    key: "minimum",
                    label: "Critical Qty",
                    value: (row) => Number(row.minimum ?? ""),
                  },
                  {
                    key: "stock",
                    label: "In Stock",
                    value: (row) => Number(row.stock ?? ""),
                  },
                ],
                (row) => inspect("part", row.id),
                (row) => (
                  <Link
                    className="button small"
                    href={`/inventory/?orderPart=${encodeURIComponent(row.id)}`}
                  >
                    {t("Order Now")}
                  </Link>
                ),
              )}
            </DashboardWidget>
            <DashboardWidget title="Recent Payments" link="/payments/">
              {grid(
                "payments",
                "Recent Payments",
                data.recentPayments,
                [
                  {
                    key: "date",
                    label: "Date",
                    kind: "date",
                    value: (row) => String(row.date ?? ""),
                  },
                  {
                    key: "customer",
                    label: "Customer",
                    value: (row) => String(row.customer ?? ""),
                  },
                  {
                    key: "number",
                    label: "Invoice",
                    value: (row) => String(row.number ?? ""),
                  },
                  {
                    key: "method",
                    label: "Payment method",
                    value: (row) => String(row.method ?? ""),
                  },
                  {
                    key: "amount",
                    label: "Amount",
                    kind: "money",
                    value: (row) => Number(row.amount ?? ""),
                  },
                ],
                (row) => inspect("invoice", String(row.invoiceId)),
              )}
            </DashboardWidget>
            <DashboardWidget title="Running Clocks" link="/time-tracking/">
              {grid(
                "clocks",
                "Running Clocks",
                data.clocks,
                [
                  {
                    key: "employee",
                    label: "Employee",
                    value: (row) => String(row.employee ?? ""),
                  },
                  {
                    key: "activity",
                    label: "Activity",
                    value: (row) => String(row.activity ?? ""),
                  },
                  {
                    key: "number",
                    label: "Work order",
                    value: (row) => String(row.number ?? ""),
                  },
                  {
                    key: "hours",
                    label: "Hours",
                    value: (row) => Number(row.hours ?? ""),
                  },
                ],
                undefined,
                (row) => (
                  <button
                    className="button small"
                    disabled={stopping === row.id}
                    onClick={async () => {
                      setStopping(row.id);
                      setActionError("");
                      try {
                        await api(`/records/timeEntries/${row.id}/actions`, {
                          method: "POST",
                          body: JSON.stringify({ action: "stop" }),
                        });
                        await reload();
                        await mutate();
                      } catch (error) {
                        setActionError(
                          error instanceof Error
                            ? error.message
                            : "Could not save changes.",
                        );
                      } finally {
                        setStopping("");
                      }
                    }}
                  >
                    {t("Stop clock")}
                  </button>
                ),
              )}
            </DashboardWidget>
          </div>
        </>
      )}
    </div>
  );
}
