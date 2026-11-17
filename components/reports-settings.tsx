"use client";

import { useI18n } from "./i18n-provider";

import { useState, type FormEvent } from "react";
import {
  Check,
  CircleAlert,
  CircleDollarSign,
  Download,
  FileChartColumnIncreasing,
  LoaderCircle,
  LockKeyhole,
  RotateCcw,
  Save,
  Store,
  TrendingUp,
  Wrench,
} from "lucide-react";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { outstandingInvoices, periodStats, type Period } from "@/lib/selectors";
import { orderStatuses } from "@/lib/types";
import { PageHeading, Field, StatCard } from "./ui";
import { useWorkspace } from "./workspace-provider";
import { PeriodSelect } from "./dashboard";
import { RevenueChart } from "./revenue-chart";
import { LanguageSelect } from "./language-select";

export function Reports() {
  const { dateLabel, downloadCsv, t } = useI18n();
  const { db, notify } = useWorkspace();
  const [period, setPeriod] = useState<Period>("This month");
  const stats = periodStats(db, period);
  const due = outstandingInvoices(db);
  const billed = stats.invoices.reduce((sum, i) => sum + i.total, 0);
  const average = stats.invoices.length ? billed / stats.invoices.length : 0;
  function exportReport(kind: string) {
    if (kind === "Inventory valuation")
      downloadCsv(
        "ari-inventory-valuation.csv",
        ["SKU", "Name", "Stock", "Unit cost", "Value TWD"],
        db.parts.map((p) => [p.sku, p.name, p.stock, p.cost, p.cost * p.stock]),
      );
    else if (kind === "Accounts receivable")
      downloadCsv(
        "ari-accounts-receivable.csv",
        ["Invoice", "Customer", "Due date", "Balance TWD"],
        due.map((i) => [
          i.number,
          db.customers.find((c) => c.id === i.customerId)?.name ?? "",
          i.dueAt,
          i.total - i.paid,
        ]),
      );
    else
      downloadCsv(
        "ari-shop-performance.csv",
        ["Date", "Payments TWD", "Work orders"],
        stats.days.map((day) => [day.date, day.revenue, day.orders]),
      );
    notify(`${kind} exported as CSV.`);
  }
  return (
    <div className="page-enter">
      <PageHeading
        title={t("Reports & insights")}
        description={t(
          "A clearer view of your business. Better decisions for the road ahead.",
        )}
      >
        <PeriodSelect value={period} onChange={setPeriod} />
        <button
          className="button primary"
          onClick={() => exportReport("Shop performance")}
        >
          <Download size={16} />
          {t("Export report")}
        </button>
      </PageHeading>
      <div className="stats-grid">
        <StatCard
          label={t("Collected revenue")}
          value={money(stats.revenue)}
          detail={t("{count} payments in the selected period", {
            count: stats.payments.length,
          })}
          icon={TrendingUp}
        />
        <StatCard
          label={t("Total invoiced")}
          value={money(billed)}
          detail={t("{count} invoices issued this period", {
            count: stats.invoices.length,
          })}
          icon={FileChartColumnIncreasing}
        />
        <StatCard
          label={t("Average invoice")}
          value={money(average)}
          detail="Total invoiced ÷ invoices issued"
          icon={CircleDollarSign}
        />
        <StatCard
          label={t("Orders created")}
          value={stats.orders.length}
          detail={t("{count} completed this period", {
            count: stats.orders.filter((o) => o.status === "Completed").length,
          })}
          icon={Wrench}
        />
      </div>
      <div className="dashboard-middle reports-middle">
        <RevenueChart period={period} />
        <section className="panel pipeline-panel">
          <div className="panel-heading">
            <h2>{t("Workshop pipeline")}</h2>
          </div>
          <p className="panel-subtitle">
            {t("All work orders by current status")}
          </p>
          <div className="pipeline-list">
            {orderStatuses.map((status) => {
              const count = db.workOrders.filter(
                (o) => o.status === status,
              ).length;
              return (
                <div key={status}>
                  <span>
                    <i
                      className={`status-color status-${status.split(" ")[0].toLowerCase()}`}
                    />
                    {t(status)}
                    <strong>{count}</strong>
                  </span>
                  <div className="pipeline-track">
                    <i
                      style={{
                        width: `${(count / Math.max(1, db.workOrders.length)) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <span className="pipeline-total">
            {t("{count} work orders in total", { count: db.workOrders.length })}
          </span>
        </section>
      </div>
      <section className="panel report-library">
        <div className="panel-heading">
          <h2>{t("Your report library")}</h2>
          <span className="muted">{t("Ready to take a closer look?")}</span>
        </div>
        {[
          {
            name: "Shop performance",
            description:
              "Daily revenue and work orders for the selected period.",
            value: `${dateLabel(stats.range.start)} – ${dateLabel(stats.range.end)}`,
            icon: FileChartColumnIncreasing,
          },
          {
            name: "Accounts receivable",
            description: "Unpaid invoices, due dates and customer balances.",
            value: money(due.reduce((s, i) => s + i.total - i.paid, 0)),
            icon: CircleDollarSign,
          },
          {
            name: "Inventory valuation",
            description: "Current stock valued at unit cost, item by item.",
            value: money(db.parts.reduce((s, p) => s + p.cost * p.stock, 0)),
            icon: Store,
          },
        ].map((report) => (
          <div className="report-row" key={report.name}>
            <span className="report-icon">
              <report.icon size={22} strokeWidth={1.5} />
            </span>
            <div>
              <h3>{t(report.name)}</h3>
              <p>{t(report.description)}</p>
            </div>
            <strong>{report.value}</strong>
            <button
              className="button small"
              onClick={() => exportReport(report.name)}
            >
              <Download size={14} />
              {t("Export CSV")}
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}

export function Settings({ embedded = false }: { embedded?: boolean }) {
  const { t } = useI18n();
  const { db, reload, notify, setModal } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api("/settings", {
        method: "PATCH",
        body: JSON.stringify({ ...data, laborRate: Number(data.laborRate) }),
      });
      await reload();
      notify("Your shop details have been saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save settings.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page-enter">
      {!embedded && (
        <PageHeading
          title={t("Settings")}
          description={t("Make this workspace feel like your workshop.")}
        />
      )}
      <div className="settings-layout">
        <section className="panel settings-panel">
          <div className="panel-heading">
            <div className="section-title-icon">
              <Store size={20} />
              <h2>{t("Shop profile")}</h2>
            </div>
          </div>
          <p className="settings-description">
            {t(
              "Your details appear throughout the workspace and on your documents.",
            )}
          </p>
          <form onSubmit={save} method="post" action="/api/v1/settings">
            <div className="form-grid">
              <Field label={t("Shop name *")}>
                <input name="name" required defaultValue={db.settings.name} />
              </Field>
              <Field label={t("Owner name *")}>
                <input name="owner" required defaultValue={db.settings.owner} />
              </Field>
              <Field label={t("Email")}>
                <input
                  name="email"
                  type="email"
                  multiple
                  aria-describedby="shop-email-help"
                  defaultValue={db.settings.email}
                />
                <small id="shop-email-help">
                  {t("Separate multiple email addresses with commas.")}
                </small>
              </Field>
              <Field label={t("Phone")}>
                <input
                  name="phone"
                  type="tel"
                  defaultValue={db.settings.phone}
                />
              </Field>
              <div className="full-width">
                <Field label={t("Shop address")}>
                  <input name="address" defaultValue={db.settings.address} />
                </Field>
              </div>
              <Field label={t("Default hourly labor rate (NT$) *")}>
                <input
                  name="laborRate"
                  type="number"
                  min="0"
                  required
                  defaultValue={db.settings.laborRate}
                />
              </Field>
              <Field label={t("Currency")}>
                <input
                  value={String(db.replica.preferences.currency ?? "TWD")}
                  readOnly
                />
              </Field>
              <Field label={t("Interface language")}>
                <LanguageSelect />
              </Field>
            </div>
            {error && (
              <div className="form-error" role="alert">
                <CircleAlert size={16} />
                {t(error)}
              </div>
            )}
            <div className="settings-save">
              <button className="button primary" disabled={busy}>
                {busy ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Save size={16} />
                )}
                {busy ? t("Saving…") : t("Save changes")}
              </button>
            </div>
          </form>
        </section>
        <div className="settings-side">
          <section className="panel workspace-info">
            <span className="workspace-info-icon">
              <LockKeyhole size={22} strokeWidth={1.5} />
            </span>
            <h2>{t("Your demo workspace")}</h2>
            <p>
              {t(
                "A safe place to explore the everyday rhythm of running a repair shop.",
              )}
            </p>
            <ul>
              <li>
                <Check size={15} />
                {t("Traditional Chinese & English interface")}
              </li>
              <li>
                <Check size={15} />
                {t("Traditional Chinese sample records")}
              </li>
              <li>
                <Check size={15} />
                {t("Changes saved in this browser")}
              </li>
              <li>
                <Check size={15} />
                {t("No real payments or messages")}
              </li>
            </ul>
            <span className="workspace-version">
              {t("ARI workspace · Demo v1.0")}
            </span>
          </section>
          <section className="panel reset-panel">
            <RotateCcw size={21} strokeWidth={1.5} />
            <h3>{t("A fresh start, anytime")}</h3>
            <p>
              {t(
                "Restore the sample records and try another workflow. This replaces changes in this browser.",
              )}
            </p>
            <button
              className="button"
              onClick={() => setModal({ type: "reset" })}
            >
              <RotateCcw size={15} />
              {t("Reset demo data")}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
