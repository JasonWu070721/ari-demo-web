"use client";
import type { ReportData } from "@/lib/reporting";
import { money } from "@/lib/format";
import { useI18n } from "./i18n-provider";
export function ReportBars({
  series,
  primary = "Income",
  secondary = "Expenses",
}: {
  series: ReportData["series"];
  primary?: string;
  secondary?: string;
}) {
  const { t } = useI18n();
  const maximum = Math.max(
    1,
    ...series.flatMap((row) => [
      Math.abs(row.value),
      Math.abs(row.secondary || 0),
    ]),
  );
  return (
    <div className="report-series" aria-label={t(primary)}>
      {series.map((row) => (
        <div className="report-series-row" key={row.label}>
          <strong>{t(row.label)}</strong>
          <div>
            <div className="report-series-value">
              <span>{t(primary)}</span>
              <span>{money(row.value)}</span>
            </div>
            <div className="report-series-track">
              <i
                style={{ width: `${(Math.abs(row.value) / maximum) * 100}%` }}
              />
            </div>
            {row.secondary !== undefined && (
              <>
                <div className="report-series-value">
                  <span>{t(secondary)}</span>
                  <span>{money(row.secondary)}</span>
                </div>
                <div className="report-series-track secondary">
                  <i
                    style={{
                      width: `${(Math.abs(row.secondary) / maximum) * 100}%`,
                    }}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
