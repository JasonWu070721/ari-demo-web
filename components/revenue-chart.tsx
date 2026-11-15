"use client";

import { useI18n } from "./i18n-provider";

import { useId, useState, useSyncExternalStore } from "react";
import { ArrowUpRight } from "lucide-react";
import { money } from "@/lib/format";
import { periodStats, type Period } from "@/lib/selectors";
import { useWorkspace } from "./workspace-provider";

const subscribeToScreen = (callback: () => void) => {
  const media = window.matchMedia("(max-width: 760px)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
};
const compactSnapshot = () => window.matchMedia("(max-width: 760px)").matches;

export function RevenueChart({ period }: { period: Period }) {
  const { dateLabel, locale, t } = useI18n();
  const { db } = useWorkspace();
  const [metric, setMetric] = useState<"Revenue" | "Work orders">("Revenue");
  const gradientId = useId();
  const compact = useSyncExternalStore(
    subscribeToScreen,
    compactSnapshot,
    () => false,
  );
  const width = compact ? 400 : 755;
  const chartEnd = width - 21;
  const ticks = compact ? 4 : 6;
  const stats = periodStats(db, period);
  const axisNumber = new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 0,
  });
  const points = stats.days.reduce<{ date: string; value: number }[]>(
    (values, day) => [
      ...values,
      {
        date: day.date,
        value:
          (values.at(-1)?.value ?? 0) +
          (metric === "Revenue" ? day.revenue : day.orders),
      },
    ],
    [],
  );
  const maximum = Math.max(4, ...points.map((p) => p.value));
  const ceiling =
    metric === "Revenue"
      ? Math.max(1000, Math.ceil(maximum / 40000) * 40000)
      : Math.ceil(maximum / 4) * 4;
  const coords = points.map((point, i) => ({
    ...point,
    x: 72 + (i / Math.max(1, points.length - 1)) * (chartEnd - 72),
    y: 183 - (point.value / ceiling) * 160,
  }));
  const path = coords
    .map((point, i) => `${i === 0 ? "M" : "L"}${point.x},${point.y}`)
    .join(" ");
  return (
    <section className="panel revenue-panel" aria-labelledby="revenue-title">
      <div className="panel-heading">
        <h2 id="revenue-title">{t("Revenue overview")}</h2>
        <div className="segmented" aria-label={t("Chart metric")}>
          {(["Revenue", "Work orders"] as const).map((value) => (
            <button
              key={value}
              className={value === metric ? "active" : ""}
              aria-pressed={value === metric}
              onClick={() => setMetric(value)}
            >
              {t(value)}
            </button>
          ))}
        </div>
      </div>
      <div className="chart-summary">
        <strong>
          {metric === "Revenue" ? money(stats.revenue) : stats.orders.length}
        </strong>
        <span>
          {metric === "Revenue" ? t("Collected revenue") : t("Orders created")}{" "}
          <ArrowUpRight size={13} />
          <small>
            {dateLabel(stats.range.start, { month: "short", day: "numeric" })} –{" "}
            {dateLabel(stats.range.end, { month: "short", day: "numeric" })}
          </small>
        </span>
      </div>
      <svg
        className="revenue-chart"
        viewBox={`0 0 ${width} 222`}
        role="img"
        aria-label={t("Cumulative {metric} from {start} to {end}: {value}", {
          metric: t(metric),
          start: dateLabel(stats.range.start),
          end: dateLabel(stats.range.end),
          value:
            metric === "Revenue" ? money(stats.revenue) : stats.orders.length,
        })}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#b3e778" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#b3e778" stopOpacity="0.025" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((n) => (
          <g key={n}>
            <line
              x1="72"
              y1={23 + n * 40}
              x2={chartEnd}
              y2={23 + n * 40}
              stroke="#eaf0ec"
              strokeDasharray={n === 4 ? undefined : "3 4"}
            />
            <text
              x="59"
              y={27 + n * 40}
              textAnchor="end"
              className="chart-label"
            >
              {metric === "Revenue"
                ? axisNumber.format((ceiling * (4 - n)) / 4)
                : (ceiling * (4 - n)) / 4}
            </text>
          </g>
        ))}
        {coords.length > 0 && (
          <>
            <path
              d={`${path} L${coords.at(-1)!.x},183 L72,183 Z`}
              fill={`url(#${gradientId})`}
            />
            <path
              d={path}
              stroke="#79b93e"
              strokeWidth="2.6"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {coords.map((p, i) => (
              <g key={p.date}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={i === coords.length - 1 ? 4.5 : 2.6}
                  fill="white"
                  stroke="#79b93e"
                  strokeWidth="1.8"
                >
                  <title>
                    {dateLabel(p.date)}:{" "}
                    {metric === "Revenue" ? money(p.value) : p.value}
                  </title>
                </circle>
                {(i === 0 ||
                  i === coords.length - 1 ||
                  (i % Math.max(1, Math.ceil(coords.length / ticks)) === 0 &&
                    i < coords.length - 2)) && (
                  <text
                    x={p.x}
                    y="211"
                    textAnchor="middle"
                    className="chart-label"
                  >
                    {dateLabel(p.date, { month: "short", day: "numeric" })}
                  </text>
                )}
              </g>
            ))}
          </>
        )}
      </svg>
      <div className="chart-footnote">
        <span>
          <i />
          {metric === "Revenue"
            ? t("Cumulative payments received")
            : t("Cumulative orders created")}
        </span>
        <span>{t("All amounts in TWD")}</span>
      </div>
    </section>
  );
}
