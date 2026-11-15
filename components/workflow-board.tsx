"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { orderTotal, money } from "@/lib/format";
import {
  columnForOrder,
  jobTasks,
  workflow,
  type WorkflowState,
  type WorkflowColumn,
  type JobTask,
} from "@/lib/workflow";
import type { Database, WorkOrder } from "@/lib/types";
import { hasAccess } from "@/lib/session";
import { useSession } from "./session-provider";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Badge, Dialog, Field } from "./ui";

function WorkflowColumns({ onClose }: { onClose: () => void }) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [draft, setDraft] = useState<WorkflowState>(() =>
    structuredClone(workflow(db)),
  );
  const [moveTo, setMoveTo] = useState("Scheduled");
  const [dragged, setDragged] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const removed = workflow(db).columns.filter(
    (row) => !draft.columns.some((column) => column.status === row.status),
  );
  const affected = db.workOrders.filter((order) =>
    removed.some((column) => column.status === order.status),
  ).length;
  function change(id: string, values: Partial<WorkflowColumn>) {
    setDraft({
      ...draft,
      columns: draft.columns.map((column) =>
        column.id === id ? { ...column, ...values } : column,
      ),
    });
  }
  function reorder(id: string, beforeId: string) {
    if (id === beforeId) return;
    const column = draft.columns.find((row) => row.id === id);
    if (!column) return;
    const columns = draft.columns.filter((row) => row.id !== id);
    columns.splice(
      columns.findIndex((row) => row.id === beforeId),
      0,
      column,
    );
    setDraft({ ...draft, columns });
  }
  return (
    <Dialog title="Workflow Statuses" wide onClose={onClose}>
      <form
        method="post"
        action="/api/v1/workflow/columns"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api("/workflow/columns", {
              method: "PATCH",
              body: JSON.stringify({
                expectedVersion: draft.version,
                columns: draft.columns,
                moveTo,
              }),
            });
            await reload();
            notify("Workflow saved.");
            onClose();
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Could not save changes.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dialog-body">
          <p className="muted">
            {t(
              "Add custom statuses and reorder columns. Created, WIP and Completed are protected.",
            )}
          </p>
          <div className="workflow-column-editor">
            {draft.columns.map((column, index) => (
              <article
                key={column.id}
                draggable
                onDragStart={() => setDragged(column.id)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  reorder(dragged, column.id);
                }}
              >
                <GripVertical size={18} />
                <Field label={t("Workflow Column")}>
                  <input
                    required
                    value={column.label}
                    onChange={(event) =>
                      change(column.id, { label: event.target.value })
                    }
                  />
                </Field>
                <Field label={t("JobCard Status")}>
                  <input
                    required
                    disabled={column.system}
                    value={column.status}
                    onChange={(event) =>
                      change(column.id, { status: event.target.value })
                    }
                  />
                </Field>
                <div className="record-actions">
                  <button
                    className="icon-button"
                    type="button"
                    disabled={index === 0}
                    aria-label={`${t("Move up")} ${t(column.label)}`}
                    onClick={() =>
                      reorder(column.id, draft.columns[index - 1].id)
                    }
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    disabled={index === draft.columns.length - 1}
                    aria-label={`${t("Move down")} ${t(column.label)}`}
                    onClick={() =>
                      reorder(draft.columns[index + 1].id, column.id)
                    }
                  >
                    <ArrowDown size={15} />
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    disabled={column.system}
                    aria-label={`${t("Delete")} ${t(column.label)}`}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        columns: draft.columns.filter(
                          (row) => row.id !== column.id,
                        ),
                      })
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </article>
            ))}
          </div>
          <div className="record-actions">
            <button
              className="button"
              type="button"
              onClick={() =>
                setDraft({
                  ...draft,
                  columns: [
                    ...draft.columns,
                    {
                      id: crypto.randomUUID(),
                      label: "品質確認",
                      status: `品質確認${draft.columns.filter((row) => !row.system).length + 1}`,
                      system: false,
                    },
                  ],
                })
              }
            >
              <Plus size={15} />
              {t("Add New Status")}
            </button>
            <button
              className="button danger-outline"
              type="button"
              onClick={() =>
                setDraft({
                  ...draft,
                  columns: draft.columns.filter((row) => row.system),
                })
              }
            >
              {t("Clear All")}
            </button>
          </div>
          {removed.length > 0 && (
            <div className="workflow-migration">
              <p>
                {t("{count} jobs will move from removed statuses.", {
                  count: affected,
                })}
              </p>
              <Field label={t("Move affected jobs to")}>
                <select
                  value={moveTo}
                  onChange={(event) => setMoveTo(event.target.value)}
                >
                  {draft.columns.map((row) => (
                    <option key={row.id} value={row.status}>
                      {t(row.label)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}
          {error && (
            <>
              <p className="form-error" role="alert">
                {t(error)}
              </p>
              <button
                className="button"
                type="button"
                onClick={async () => {
                  const latest = await api<Database>("/workspace");
                  setDraft(structuredClone(workflow(latest)));
                  await reload();
                  setError("");
                }}
              >
                {t("Reload latest workflow")}
              </button>
            </>
          )}
        </div>
        <div className="dialog-footer">
          <button className="button" type="button" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button className="button primary" type="submit" disabled={busy}>
            {t(busy ? "Saving…" : "Save Changes")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function TasksEditor({
  order,
  onClose,
}: {
  order: WorkOrder;
  onClose: () => void;
}) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [tasks, setTasks] = useState<JobTask[]>(() =>
    structuredClone(jobTasks(db, order)),
  );
  const [version] = useState(order.taskVersion || 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function change(id: string, value: Partial<JobTask>) {
    setTasks(tasks.map((row) => (row.id === id ? { ...row, ...value } : row)));
  }
  return (
    <Dialog title="Tasks & progress" wide onClose={onClose}>
      <form
        action={`/api/v1/workflow/orders/${order.id}/tasks`}
        method="post"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api(`/workflow/orders/${order.id}/tasks`, {
              method: "PATCH",
              body: JSON.stringify({ expectedVersion: version, tasks }),
            });
            await reload();
            notify("Job tasks saved.");
            onClose();
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Could not save changes.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dialog-body">
          <h3>
            {order.number} · {order.title}
          </h3>
          {tasks.map((task) => (
            <article className="job-task-row" key={task.id}>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={task.done}
                  onChange={(event) =>
                    change(task.id, { done: event.target.checked })
                  }
                />
                {t("Completed")}
              </label>
              <Field label={t("Task name")}>
                <input
                  value={task.name}
                  required
                  onChange={(event) =>
                    change(task.id, { name: event.target.value })
                  }
                />
              </Field>
              <Field label={t("Technician")}>
                <select
                  value={task.employeeId}
                  onChange={(event) =>
                    change(task.id, { employeeId: event.target.value })
                  }
                >
                  <option value="">{t("Unassigned")}</option>
                  {db.replica.records.employees
                    .filter((row) => row.active)
                    .map((row) => (
                      <option value={row.id} key={row.id}>
                        {String(row.name)}
                      </option>
                    ))}
                </select>
              </Field>
              <button
                type="button"
                className="icon-button"
                aria-label={`${t("Delete")} ${task.name}`}
                onClick={() =>
                  setTasks(tasks.filter((row) => row.id !== task.id))
                }
              >
                <Trash2 size={15} />
              </button>
            </article>
          ))}
          <button
            type="button"
            className="button"
            onClick={() =>
              setTasks([
                ...tasks,
                {
                  id: crypto.randomUUID(),
                  name: "交車前品質確認",
                  employeeId: "",
                  done: false,
                },
              ])
            }
          >
            <Plus size={15} />
            {t("Add task")}
          </button>
          {error && (
            <p role="alert" className="form-error">
              {t(error)}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          <button type="button" className="button" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" className="button primary" disabled={busy}>
            {t("Save changes")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function WorkflowControls() {
  const { session } = useSession();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (!hasAccess(session, "Work orders", "Edit")) return null;
  return (
    <>
      <button className="button" onClick={() => setOpen(true)}>
        <Settings2 size={16} />
        {t("Manage Columns")}
      </button>
      {open && <WorkflowColumns onClose={() => setOpen(false)} />}
    </>
  );
}
export function WorkflowBoard({
  orders,
  includeArchived = false,
}: {
  orders: WorkOrder[];
  includeArchived?: boolean;
}) {
  const { db, reload, inspect } = useWorkspace();
  const { session } = useSession();
  const { t } = useI18n();
  const [error, setError] = useState("");
  const [moving, setMoving] = useState(false);
  const [taskOrder, setTaskOrder] = useState("");
  const state = workflow(db),
    canEdit = hasAccess(session, "Work orders", "Edit");
  async function move(id: string, columnId: string, beforeId?: string) {
    setMoving(true);
    setError("");
    try {
      await api("/workflow/move", {
        method: "POST",
        body: JSON.stringify({
          id,
          columnId,
          beforeId,
          expectedVersion: state.version,
          expectedStatus: db.workOrders.find((order) => order.id === id)
            ?.status,
        }),
      });
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
      await reload();
    } finally {
      setMoving(false);
    }
  }
  return (
    <>
      {error && (
        <p role="alert" className="form-error">
          {t(error)}
        </p>
      )}
      <div
        className="workflow-board"
        style={{
          gridTemplateColumns: `repeat(${state.columns.length}, minmax(270px, 1fr))`,
        }}
      >
        {state.columns.map((column) => {
          const cards = orders
            .filter(
              (order) =>
                (includeArchived || !order.archived) &&
                columnForOrder(db, order).id === column.id,
            )
            .sort((a, b) => {
              const ai = state.order.indexOf(a.id),
                bi = state.order.indexOf(b.id);
              return (
                (ai < 0 ? Number.MAX_SAFE_INTEGER : ai) -
                (bi < 0 ? Number.MAX_SAFE_INTEGER : bi)
              );
            });
          return (
            <section
              className="workflow-lane"
              key={column.id}
              onDragOver={(event) => {
                if (canEdit && !moving) event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                const id = event.dataTransfer.getData("text/ari-job");
                if (id && canEdit && !moving) void move(id, column.id);
              }}
            >
              <header>
                <h2>{t(column.label)}</h2>
                <span>{cards.length}</span>
              </header>
              {cards.map((order, index) => {
                const invoice = db.invoices.find(
                    (row) =>
                      row.workOrderId === order.id && row.kind === "Invoice",
                  ),
                  tasks = jobTasks(db, order);
                const progress = tasks.length
                  ? Math.round(
                      (tasks.filter((row) => row.done).length / tasks.length) *
                        100,
                    )
                  : order.status === "Completed"
                    ? 100
                    : 0;
                return (
                  <article
                    className="kanban-job workflow-job"
                    key={order.id}
                    draggable={canEdit && !moving}
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/ari-job", order.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(event) => {
                      if (canEdit && !moving) event.preventDefault();
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      const id = event.dataTransfer.getData("text/ari-job");
                      if (id && id !== order.id && canEdit && !moving)
                        void move(id, column.id, order.id);
                    }}
                  >
                    <button
                      className="workflow-job-open"
                      onClick={() => inspect("work-order", order.id)}
                    >
                      <span>{order.number}</span>
                      <strong>{order.title}</strong>
                      <small>
                        {
                          db.customers.find(
                            (row) => row.id === order.customerId,
                          )?.name
                        }{" "}
                        ·{" "}
                        {
                          db.vehicles.find((row) => row.id === order.vehicleId)
                            ?.plate
                        }
                      </small>
                    </button>
                    <Badge status={invoice?.status || "Draft"} />
                    <div className="job-financials">
                      <strong>{money(orderTotal(order.items, order))}</strong>
                      <small>
                        {t("Balance due")}{" "}
                        {money(
                          (invoice?.total || orderTotal(order.items, order)) -
                            (invoice?.paid || 0),
                        )}
                      </small>
                    </div>
                    <div className="job-progress">
                      <progress
                        max="100"
                        value={progress}
                        aria-label={t("Completion progress")}
                      />
                      <span>{progress}%</span>
                    </div>
                    <small>{order.technician || t("Unassigned")}</small>
                    {canEdit && (
                      <>
                        <button
                          className="button small"
                          onClick={() => setTaskOrder(order.id)}
                        >
                          {t("Tasks & progress")}
                        </button>
                        <div className="workflow-move-controls">
                          <select
                            aria-label={`${order.number} ${t("Move to status")}`}
                            value={column.id}
                            disabled={moving}
                            onChange={(event) =>
                              void move(order.id, event.target.value)
                            }
                          >
                            {state.columns.map((row) => (
                              <option key={row.id} value={row.id}>
                                {t(row.label)}
                              </option>
                            ))}
                          </select>
                          <button
                            className="icon-button"
                            aria-label={`${t("Move up")} ${order.number}`}
                            disabled={moving || index === 0}
                            onClick={() =>
                              void move(
                                order.id,
                                column.id,
                                cards[index - 1].id,
                              )
                            }
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={`${t("Move down")} ${order.number}`}
                            disabled={moving || index === cards.length - 1}
                            onClick={() =>
                              void move(
                                order.id,
                                column.id,
                                cards[index + 2]?.id,
                              )
                            }
                          >
                            <ArrowDown size={14} />
                          </button>
                        </div>
                      </>
                    )}
                  </article>
                );
              })}
              {!cards.length && (
                <p className="empty-hint">{t("No jobs in this column.")}</p>
              )}
            </section>
          );
        })}
      </div>
      {taskOrder && (
        <TasksEditor
          order={db.workOrders.find((row) => row.id === taskOrder)!}
          onClose={() => setTaskOrder("")}
        />
      )}
    </>
  );
}
