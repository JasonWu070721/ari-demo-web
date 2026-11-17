"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  List,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { hasAccess } from "@/lib/session";
import { downloadExcel } from "@/lib/report-export";
import { dateOnly, money } from "@/lib/format";
import { dateBounds } from "@/lib/date-ranges";
import { useI18n } from "./i18n-provider";
import { useWorkspace } from "./workspace-provider";
import { useSession } from "./session-provider";
import { api } from "@/lib/api";
import { Badge, Dialog, EmptyState, SearchInput, TableRegion } from "./ui";

export interface GridColumn<T> {
  key: string;
  label: string;
  value: (row: T) => string | number | boolean;
  kind?: "money" | "date" | "status";
  render?: (row: T) => ReactNode;
}

const intervals = [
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
const operators = [
  "Contains",
  "Does not contain",
  "Equals",
  "Not equal",
  "Starts with",
  "Greater than",
  "Less than",
];

function matches(
  value: string | number | boolean,
  operator: string,
  term: string,
) {
  const text = String(value).toLocaleLowerCase();
  const search = term.toLocaleLowerCase();
  switch (operator) {
    case "Does not contain":
      return !text.includes(search);
    case "Equals":
      return text === search;
    case "Not equal":
      return text !== search;
    case "Starts with":
      return text.startsWith(search);
    case "Greater than":
      return typeof value === "number" ? value > Number(term) : text > search;
    case "Less than":
      return typeof value === "number" ? value < Number(term) : text < search;
    default:
      return text.includes(search);
  }
}

export { dateBounds } from "@/lib/date-ranges";

export function RecordGrid<T extends { id: string; archived?: boolean }>({
  id,
  title,
  rows,
  columns,
  onOpen,
  onEdit,
  deleteResource,
  dateValue,
  actions,
  initialColumns,
  initialArchived = false,
  initialPageSize = 10,
  initialInterval = "ALL",
  initialFrom = "",
  initialTo = "",
  exportPermission,
  quickBooksResource,
}: {
  id: string;
  title: string;
  rows: T[];
  columns: GridColumn<T>[];
  onOpen?: (row: T) => void;
  onEdit?: (row: T) => void;
  deleteResource?: string;
  dateValue?: (row: T) => string;
  actions?: (row: T) => ReactNode;
  initialColumns?: string[];
  initialArchived?: boolean;
  initialPageSize?: number;
  initialInterval?: string;
  initialFrom?: string;
  initialTo?: string;
  exportPermission?: { module: string; action?: string };
  quickBooksResource?: "customers" | "payments";
}) {
  const { t, locale, dateLabel, downloadCsv } = useI18n();
  const { db, reload, notify } = useWorkspace();
  const { session } = useSession();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ key: "", descending: false });
  const savedColumns =
    db.replica.viewPreferences?.[session?.userId || ""]?.[id];
  const shown = savedColumns?.some((key) =>
    columns.some((column) => column.key === key),
  )
    ? savedColumns
    : (initialColumns ?? columns.slice(0, 7).map((column) => column.key));
  async function setShown(next: string[]) {
    setBusy(true);
    setError("");
    try {
      await api(`/view-preferences/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ columns: next }),
      });
      await reload();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not save changes.",
      );
    } finally {
      setBusy(false);
    }
  }
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(initialPageSize);
  const [interval, setInterval] = useState(
    intervals.includes(initialInterval) ? initialInterval : "ALL",
  );
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [list, setList] = useState(false);
  const [archived, setArchived] = useState(initialArchived);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filter, setFilter] = useState({
    column: columns[0]?.key ?? "",
    operator: "Contains",
    term: "",
    join: "And",
    operator2: "Contains",
    term2: "",
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [syncResult, setSyncResult] = useState("");
  const canExport =
    !exportPermission ||
    hasAccess(
      session,
      exportPermission.module,
      exportPermission.action || "Create",
    );
  const canSyncQuickBooks =
    quickBooksResource &&
    hasAccess(
      session,
      quickBooksResource === "customers" ? "Customers" : "Payments",
      "Edit",
    );
  const quickBooksConnected =
    db.replica.preferences["integration.QuickBooks"] === true;
  const [min, max] = dateBounds(interval, from, to);
  const visibleColumns = columns.filter((c) => shown.includes(c.key));
  const filterColumn = columns.find((c) => c.key === filter.column);
  const filtered = rows.filter((row) => {
    if (!archived && row.archived) return false;
    const searchValues = columns
      .map((c) => `${c.value(row)} ${t(String(c.value(row)))}`)
      .join(" ")
      .toLocaleLowerCase();
    if (!searchValues.includes(query.toLocaleLowerCase().trim())) return false;
    const date = dateOnly(dateValue?.(row) ?? "");
    if (dateValue && ((min && date < min) || (max && date > max))) return false;
    if (!filterColumn || !filter.term) return true;
    const first = matches(
      filterColumn.value(row),
      filter.operator,
      filter.term,
    );
    if (!filter.term2) return first;
    const second = matches(
      filterColumn.value(row),
      filter.operator2,
      filter.term2,
    );
    return filter.join === "And" ? first && second : first || second;
  });
  const sortColumn = columns.find((c) => c.key === sort.key);
  const collator = new Intl.Collator(locale, {
    numeric: true,
    sensitivity: "base",
  });
  if (sortColumn)
    filtered.sort((a, b) => {
      const left = sortColumn.value(a);
      const right = sortColumn.value(b);
      const comparison =
        typeof left === "number" && typeof right === "number"
          ? left - right
          : collator.compare(String(left), String(right));
      return sort.descending ? -comparison : comparison;
    });
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const currentPage = Math.min(page, pages);
  const pageRows = filtered.slice((currentPage - 1) * size, currentPage * size);
  const allSelected =
    pageRows.length > 0 && pageRows.every((r) => selected.includes(r.id));
  function cell(row: T, column: GridColumn<T>) {
    if (column.render) return column.render(row);
    const value = column.value(row);
    if (column.kind === "money") return money(Number(value));
    if (column.kind === "status") return <Badge status={String(value)} />;
    if (column.kind === "date" && value) return dateLabel(String(value));
    if (typeof value === "boolean") return t(value ? "Yes" : "No");
    return t(String(value)) || "—";
  }
  async function exportRows(format: "CSV" | "Excel") {
    if (!canExport) {
      setError("Your role does not allow this action.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const fields = visibleColumns.map((column) => ({
        key: column.key,
        label: t(column.label),
        money: column.kind === "money",
      }));
      const values = pageRows.map((row) =>
        Object.fromEntries(
          visibleColumns.map((column) => {
            const value = column.value(row);
            return [
              column.key,
              typeof value === "number"
                ? value
                : typeof value === "boolean"
                  ? t(value ? "Yes" : "No")
                  : t(value),
            ];
          }),
        ),
      );
      if (format === "CSV")
        downloadCsv(
          `ari-${id}.csv`,
          fields.map((field) => field.label),
          values.map((row) => fields.map((field) => row[field.key])),
        );
      else
        await downloadExcel(
          {
            title: t(title),
            subtitle: t("Page {page} of {pages}", { page: currentPage, pages }),
            shop: db.settings.name,
            fields,
            rows: values,
          },
          `ari-${id}`,
        );
      notify("Filtered records exported.");
    } catch (error) {
      setError((error as Error).message || "Could not export report.");
    } finally {
      setBusy(false);
    }
  }
  async function syncQuickBooks() {
    if (!quickBooksResource || !canSyncQuickBooks || !quickBooksConnected)
      return;
    setBusy(true);
    setError("");
    setSyncResult("");
    try {
      const result = await api<{ records: number }>(
        "/integrations/QuickBooks/sync",
        {
          method: "POST",
          body: JSON.stringify({
            resource: quickBooksResource,
            ids: rows.map((row) => row.id),
          }),
        },
      );
      await reload();
      const message = t("QuickBooks synced {count} {source} records.", {
        count: result.records,
        source: t(quickBooksResource === "customers" ? "Clients" : "Payments"),
      });
      setSyncResult(message);
      notify(message);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    setError("");
    try {
      await api("/delete-records", {
        method: "POST",
        body: JSON.stringify({ resource: deleteResource, ids: selected }),
      });
      await reload();
      setSelected([]);
      setConfirmDelete(false);
      notify("Records moved to the recycle bin.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel record-grid">
      <div className="grid-toolbar">
        <SearchInput
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          placeholder="Search records…"
        />
        {dateValue && (
          <select
            aria-label={t("Date range")}
            value={interval}
            onChange={(e) => {
              setInterval(e.target.value);
              setPage(1);
            }}
          >
            {intervals.map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        )}
        <button
          className="button"
          onClick={() => {
            void reload().catch(() => setError("Could not refresh records."));
          }}
        >
          <RefreshCw size={15} />
          <span>{t("Refresh")}</span>
        </button>
        <details className="grid-menu">
          <summary className="button">
            <Columns3 size={15} />
            {t("Columns")}
          </summary>
          <div className="grid-menu-panel column-choices">
            {columns.map((column) => (
              <label key={column.key}>
                <input
                  type="checkbox"
                  checked={shown.includes(column.key)}
                  disabled={
                    busy || (shown.includes(column.key) && shown.length === 1)
                  }
                  onChange={(e) =>
                    setShown(
                      e.target.checked
                        ? [...shown, column.key]
                        : shown.filter((key) => key !== column.key),
                    )
                  }
                />
                {t(column.label)}
              </label>
            ))}
          </div>
        </details>
        <button
          className="button"
          aria-expanded={filterOpen}
          onClick={() => setFilterOpen(!filterOpen)}
        >
          {t("Filter")}
          {filter.term && <span className="filter-dot" />}
        </button>
        <details className="grid-menu">
          <summary className="button">
            <MoreHorizontal size={18} />
            {t("More")}
          </summary>
          <div className="grid-menu-panel">
            {canExport && (
              <>
                <button disabled={busy} onClick={() => void exportRows("CSV")}>
                  <Download size={15} />
                  {t("Export current page CSV")}
                </button>
                <button
                  disabled={busy}
                  onClick={() => void exportRows("Excel")}
                >
                  <Download size={15} />
                  {t("Export current page Excel")}
                </button>
              </>
            )}
            {canSyncQuickBooks && (
              <>
                <button
                  disabled={busy || !quickBooksConnected || !rows.length}
                  onClick={() => void syncQuickBooks()}
                >
                  {t(busy ? "Syncing…" : "Send All to QuickBooks")}
                </button>
                {!quickBooksConnected && (
                  <p className="muted">
                    {t("Connect QuickBooks in Settings before syncing.")}
                  </p>
                )}
              </>
            )}
            <button onClick={() => setList(!list)}>
              <List size={15} />
              {t(list ? "Grid View" : "List View")}
            </button>
            <button onClick={() => setArchived(!archived)}>
              {t(archived ? "Hide archived" : "Show Archived")}
            </button>
            <label>
              {t("Sorting Settings")}
              <select
                value={sort.key}
                onChange={(e) =>
                  setSort({ key: e.target.value, descending: false })
                }
              >
                <option value="">{t("Default")}</option>
                {columns.map((c) => (
                  <option key={c.key} value={c.key}>
                    {t(c.label)}
                  </option>
                ))}
              </select>
            </label>
            <button
              onClick={() => setSort({ ...sort, descending: !sort.descending })}
            >
              {t(sort.descending ? "Sort Ascending" : "Sort Descending")}
            </button>
            {deleteResource && (
              <button
                disabled={!selected.length}
                onClick={() => {
                  setError("");
                  setConfirmDelete(true);
                }}
              >
                <Trash2 size={15} />
                {t("Multiple Delete")} ({selected.length})
              </button>
            )}
          </div>
        </details>
      </div>
      {syncResult && (
        <p className="muted" role="status">
          {syncResult}
        </p>
      )}
      {interval === "Custom" && (
        <div className="grid-custom-dates">
          <label>
            {t("From")}
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label>
            {t("To")}
            <input
              type="date"
              min={from}
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>
      )}
      {filterOpen && (
        <div className="grid-filter">
          <label>
            {t("Column")}
            <select
              value={filter.column}
              onChange={(e) => setFilter({ ...filter, column: e.target.value })}
            >
              {columns.map((c) => (
                <option key={c.key} value={c.key}>
                  {t(c.label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Operator")}
            <select
              value={filter.operator}
              onChange={(e) =>
                setFilter({ ...filter, operator: e.target.value })
              }
            >
              {operators.map((o) => (
                <option key={o} value={o}>
                  {t(o)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Value")}
            <input
              value={filter.term}
              onChange={(e) => {
                setFilter({ ...filter, term: e.target.value });
                setPage(1);
              }}
            />
          </label>
          <label>
            {t("Combine")}
            <select
              value={filter.join}
              onChange={(e) => setFilter({ ...filter, join: e.target.value })}
            >
              <option value="And">{t("And")}</option>
              <option value="Or">{t("Or")}</option>
            </select>
          </label>
          <label>
            {t("Second operator")}
            <select
              value={filter.operator2}
              onChange={(e) =>
                setFilter({ ...filter, operator2: e.target.value })
              }
            >
              {operators.map((o) => (
                <option key={o} value={o}>
                  {t(o)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Second value")}
            <input
              value={filter.term2}
              onChange={(e) => {
                setFilter({ ...filter, term2: e.target.value });
                setPage(1);
              }}
            />
          </label>
          <button
            className="button"
            onClick={() => setFilter({ ...filter, term: "", term2: "" })}
          >
            {t("Clear")}
          </button>
        </div>
      )}
      {error && !confirmDelete && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      {list ? (
        <div className="record-list">
          {pageRows.map((row) => (
            <article key={row.id}>
              {visibleColumns[0]?.render ? (
                <div className="record-list-title">
                  {cell(row, visibleColumns[0])}
                </div>
              ) : (
                <button
                  className="record-list-title"
                  onClick={() => onOpen?.(row)}
                >
                  {cell(row, visibleColumns[0])}
                </button>
              )}
              <dl>
                {visibleColumns.slice(1).map((column) => (
                  <div key={column.key}>
                    <dt>{t(column.label)}</dt>
                    <dd>{cell(row, column)}</dd>
                  </div>
                ))}
              </dl>
              <div className="record-actions">
                {onEdit && (
                  <button className="button small" onClick={() => onEdit(row)}>
                    <Pencil size={14} />
                    {t("Edit")}
                  </button>
                )}
                {actions?.(row)}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <TableRegion label={title}>
          <table className="data-table replica-table">
            <caption className="sr-only">{t(title)}</caption>
            <thead>
              <tr>
                {deleteResource && (
                  <th scope="col">
                    <input
                      type="checkbox"
                      aria-label={t("Select current page")}
                      checked={allSelected}
                      onChange={() =>
                        setSelected(
                          allSelected
                            ? selected.filter(
                                (id) => !pageRows.some((r) => r.id === id),
                              )
                            : [
                                ...new Set([
                                  ...selected,
                                  ...pageRows.map((r) => r.id),
                                ]),
                              ],
                        )
                      }
                    />
                  </th>
                )}
                {visibleColumns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={
                      sort.key === column.key
                        ? sort.descending
                          ? "descending"
                          : "ascending"
                        : undefined
                    }
                  >
                    <button
                      className="sort-heading"
                      onClick={() =>
                        setSort({
                          key: column.key,
                          descending:
                            sort.key === column.key && !sort.descending,
                        })
                      }
                    >
                      {t(column.label)}
                      {sort.key === column.key ? (
                        sort.descending ? (
                          <ArrowDown size={13} />
                        ) : (
                          <ArrowUp size={13} />
                        )
                      ) : (
                        <ArrowUpDown size={12} />
                      )}
                    </button>
                  </th>
                ))}
                <th scope="col">
                  <span className="sr-only">{t("Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row) => (
                <tr key={row.id}>
                  {deleteResource && (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={t("Select record {id}", {
                          id: String(columns[0]?.value(row) ?? row.id),
                        })}
                        checked={selected.includes(row.id)}
                        onChange={() =>
                          setSelected(
                            selected.includes(row.id)
                              ? selected.filter((id) => id !== row.id)
                              : [...selected, row.id],
                          )
                        }
                      />
                    </td>
                  )}
                  {visibleColumns.map((column, index) => (
                    <td
                      key={column.key}
                      className={column.kind === "money" ? "amount-cell" : ""}
                    >
                      {index === 0 && onOpen && !column.render ? (
                        <button
                          className="grid-record-link"
                          onClick={() => onOpen(row)}
                        >
                          {cell(row, column)}
                        </button>
                      ) : (
                        cell(row, column)
                      )}
                    </td>
                  ))}
                  <td>
                    <div className="record-actions">
                      {onEdit && (
                        <button
                          className="icon-button"
                          aria-label={t("Edit record")}
                          onClick={() => onEdit(row)}
                        >
                          <Pencil size={15} />
                        </button>
                      )}
                      {actions?.(row)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableRegion>
      )}
      {!pageRows.length && <EmptyState />}
      <div className="grid-pagination">
        <span role="status">
          {t("{count} records", { count: filtered.length })}
          {selected.length > 0 &&
            ` · ${t("{count} selected", { count: selected.length })}`}
        </span>
        <label>
          {t("Items per page")}
          <select
            value={size}
            onChange={(e) => {
              setSize(Number(e.target.value));
              setPage(1);
            }}
          >
            {[5, 10, 25, 50, 100].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <div>
          <button
            className="icon-button"
            disabled={currentPage <= 1}
            aria-label={t("Previous page")}
            onClick={() => setPage(currentPage - 1)}
          >
            <ChevronLeft size={17} />
          </button>
          <span>
            {currentPage} / {pages}
          </span>
          <button
            className="icon-button"
            disabled={currentPage >= pages}
            aria-label={t("Next page")}
            onClick={() => setPage(currentPage + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      {confirmDelete && (
        <Dialog
          title="Move records to recycle bin?"
          subtitle={t("{count} selected", { count: selected.length })}
          onClose={() => setConfirmDelete(false)}
        >
          <div className="dialog-body">
            <p>
              {t(
                "You can restore deleted records from Settings → Recycle Bin.",
              )}
            </p>
            {error && (
              <p role="alert" className="form-error">
                {t(error)}
              </p>
            )}
          </div>
          <div className="dialog-footer">
            <button
              className="button"
              autoFocus
              onClick={() => setConfirmDelete(false)}
            >
              {t("Cancel")}
            </button>
            <button className="button danger" disabled={busy} onClick={remove}>
              {t(busy ? "Saving…" : "Move to recycle bin")}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
