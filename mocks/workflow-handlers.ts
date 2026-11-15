import { setJobStatus, recordJobChange } from "@/lib/job-cards";
import { requestActor } from "./access";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import {
  columnForOrder,
  workflow,
  type WorkflowColumn,
  type JobTask,
} from "@/lib/workflow";

const base = "*/api/v1/workflow";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
export const workflowHandlers = [
  http.patch(`${base}/columns`, async ({ request }) => {
    const body = (await request.json()) as {
      expectedVersion: number;
      columns: WorkflowColumn[];
      moveTo: string;
    };
    const db = getDatabase(),
      current = workflow(db);
    if (body.expectedVersion !== current.version)
      return fail(
        "Workflow changed in another window. Reload and try again.",
        409,
      );
    if (
      !Array.isArray(body.columns) ||
      body.columns.some(
        (row) => !row.id?.trim() || !row.label?.trim() || !row.status?.trim(),
      ) ||
      new Set(body.columns.map((row) => row.id)).size !== body.columns.length ||
      new Set(body.columns.map((row) => row.label.trim().toLowerCase()))
        .size !== body.columns.length ||
      new Set(body.columns.map((row) => row.status.trim().toLowerCase()))
        .size !== body.columns.length
    )
      return fail("Workflow columns need unique names and statuses.");
    const protectedColumns = current.columns.filter((row) => row.system);
    if (
      protectedColumns.some(
        (row) =>
          !body.columns.some(
            (column) => column.id === row.id && column.status === row.status,
          ),
      )
    )
      return fail("Created, WIP and Completed are protected statuses.");
    const columns = body.columns.map((row) => ({
      id: row.id,
      label: row.label.trim(),
      status: row.status.trim(),
      system: protectedColumns.some((column) => column.id === row.id),
    }));
    const removed = current.columns.filter(
      (row) => !columns.some((column) => column.status === row.status),
    );
    if (removed.length && !columns.some((row) => row.status === body.moveTo))
      return fail("Choose a destination for jobs in removed columns.");
    for (const order of db.workOrders)
      if (removed.some((row) => row.status === order.status))
        setJobStatus(db, order, body.moveTo, requestActor()?.name);
    db.replica.workflow = { ...current, columns, version: current.version + 1 };
    saveDatabase(db);
    return HttpResponse.json(db.replica.workflow);
  }),
  http.post(`${base}/move`, async ({ request }) => {
    const body = (await request.json()) as {
      id: string;
      columnId: string;
      expectedStatus?: string;
      beforeId?: string;
      expectedVersion: number;
    };
    const db = getDatabase(),
      current = workflow(db);
    if (current.version !== body.expectedVersion)
      return fail(
        "Workflow changed in another window. Reload and try again.",
        409,
      );
    const order = db.workOrders.find((row) => row.id === body.id),
      column = current.columns.find((row) => row.id === body.columnId);
    if (!order || !column) return fail("The linked record is unavailable.");
    if (
      body.expectedStatus !== undefined &&
      body.expectedStatus !== order.status
    )
      return fail(
        "Workflow changed in another window. Reload and try again.",
        409,
      );
    if (
      body.beforeId &&
      (body.beforeId === body.id ||
        !db.workOrders.some(
          (row) =>
            row.id === body.beforeId &&
            columnForOrder(db, row).id === column.id,
        ))
    )
      return fail("Choose a job in the destination column.");
    const ids = [
      ...new Set([...current.order, ...db.workOrders.map((row) => row.id)]),
    ].filter((id) => id !== body.id);
    if (body.beforeId) ids.splice(ids.indexOf(body.beforeId), 0, body.id);
    else ids.push(body.id);
    if (order.status !== column.status) setJobStatus(db, order, column.status, requestActor()?.name);
    else recordJobChange(db, order, "看板順序已更新", "", requestActor()?.name);
    db.replica.workflow = {
      ...current,
      order: ids,
      version: current.version + 1,
    };
    saveDatabase(db);
    return HttpResponse.json(db.replica.workflow);
  }),
  http.patch(`${base}/orders/:id/tasks`, async ({ params, request }) => {
    const body = (await request.json()) as {
      expectedVersion: number;
      tasks: JobTask[];
    };
    const db = getDatabase(),
      order = db.workOrders.find((row) => row.id === params.id);
    if (!order) return fail("Work order not found.", 404);
    if ((order.taskVersion || 0) !== body.expectedVersion)
      return fail(
        "Job tasks changed in another window. Reload before saving.",
        409,
      );
    if (
      !Array.isArray(body.tasks) ||
      new Set(body.tasks.map((row) => row.id)).size !== body.tasks.length ||
      body.tasks.some(
        (row) =>
          !row.id ||
          !row.name?.trim() ||
          typeof row.done !== "boolean" ||
          (row.employeeId &&
            !db.replica.records.employees.some(
              (employee) => employee.id === row.employeeId && employee.active,
            )),
      )
    )
      return fail("Enter task names and active technicians.");
    order.tasks = body.tasks.map((row) => ({ ...row, name: row.name.trim() }));
    order.taskVersion = (order.taskVersion || 0) + 1;
    const names = [
      ...new Set(
        body.tasks
          .map(
            (row) =>
              db.replica.records.employees.find(
                (employee) => employee.id === row.employeeId,
              )?.name,
          )
          .filter(Boolean),
      ),
    ];
    if (names.length) order.technician = names.join("、");
    recordJobChange(db, order, "工作項目與技師已更新", "", requestActor()?.name);
    saveDatabase(db);
    return HttpResponse.json(order);
  }),
];
