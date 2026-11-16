"use client";

import type { DashboardMonth } from "@/lib/dashboard";
import { money } from "@/lib/format";
import { useI18n } from "./i18n-provider";
import { TableRegion } from "./ui";

type Metric = Exclude<keyof DashboardMonth, "month">;
export function DashboardMonthlyChart({
  title,
  months,
  primary,
  secondary,
  stacked = false,
  currency = false,
}: {
  title: string;
  months: DashboardMonth[];
  primary: { key: Metric; label: string };
  secondary?: { key: Metric; label: string };
  stacked?: boolean;
  currency?: boolean;
}) {
  const { t, dateLabel } = useI18n();
  const format = (value: number) =>
    currency ? money(value) : value.toLocaleString();
  const maximum = Math.max(
    1,
    ...months.map((row) =>
      stacked
        ? row[primary.key] + (secondary ? row[secondary.key] : 0)
        : Math.max(row[primary.key], secondary ? row[secondary.key] : 0),
    ),
  );
  const left = 92,
    top = 16,
    width = 492,
    height = 142;
  const groupWidth = width / Math.max(months.length, 1);
  const barWidth = Math.min(
    28,
    groupWidth * (secondary && !stacked ? 0.32 : 0.6),
  );
  const ticks = currency
    ? [0, maximum / 2, maximum]
    : [...new Set([0, Math.floor(maximum / 2), maximum])];
  const series = [
    { ...primary, color: "#416b47" },
    ...(secondary ? [{ ...secondary, color: "#b1d87e" }] : []),
  ];
  return (
    <div className="dashboard-monthly-chart">
      <div className="dashboard-monthly-plot" style={{ overflowX: "auto" }}>
        <svg
          viewBox="0 0 600 196"
          role="img"
          aria-label={t(title)}
          style={{
            display: "block",
            width: "100%",
            height: "auto",
          }}
        >
          {ticks.map((value, index) => {
            const y = top + height - (value / maximum) * height;
            return (
              <g key={index}>
                <line
                  x1={left}
                  y1={y}
                  x2={left + width}
                  y2={y}
                  stroke="#e3eae1"
                />
                <text
                  x={left - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#647460"
                >
                  {format(currency ? value : Math.round(value))}
                </text>
              </g>
            );
          })}
          {months.map((row, index) => {
            const center = left + groupWidth * (index + 0.5);
            const firstHeight =
              (Math.max(0, row[primary.key]) / maximum) * height;
            return (
              <g key={row.month}>
                {series.map((item, seriesIndex) => {
                  const value = row[item.key],
                    barHeight = (Math.max(0, value) / maximum) * height;
                  const x =
                    secondary && !stacked
                      ? center + (seriesIndex === 0 ? -barWidth - 1 : 1)
                      : center - barWidth / 2;
                  const y =
                    top +
                    height -
                    barHeight -
                    (stacked && seriesIndex === 1 ? firstHeight : 0);
                  return (
                    <rect
                      key={item.key}
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barHeight}
                      rx="2"
                      fill={item.color}
                    >
                      <title>
                        {row.month} · {t(item.label)} · {format(value)}
                      </title>
                    </rect>
                  );
                })}
                <text
                  x={center}
                  y={top + height + 20}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#647460"
                >
                  {dateLabel(`${row.month}-01`, { month: "short" })}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="chart-legend">
        {series.map((item) => (
          <span key={item.key}>
            <i style={{ background: item.color }} />
            {t(item.label)}
          </span>
        ))}
      </div>
      <details className="dashboard-monthly-data">
        <summary>{t("View monthly data")}</summary>
        <TableRegion label={title}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("Month")}</th>
                {series.map((item) => (
                  <th key={item.key}>{t(item.label)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {months.map((row) => (
                <tr key={row.month}>
                  <th scope="row">
                    {dateLabel(`${row.month}-01`, {
                      year: "numeric",
                      month: "long",
                    })}
                  </th>
                  {series.map((item) => (
                    <td key={item.key}>{format(row[item.key])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </TableRegion>
      </details>
    </div>
  );
}
