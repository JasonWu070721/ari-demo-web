import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { requestActor } from "./access";
import { hasAccess } from "@/lib/session";
import { timeActivities } from "@/lib/time-tracking";
import { jobTasks, taskForItem } from "@/lib/workflow";
import { recordJobChange } from "@/lib/job-cards";

const base = "*/api/v1/time-tracking";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
function selfOnly() {
  const actor = requestActor();
  return (
    !actor?.fullAccess &&
    !actor?.permissions.includes("Time Tracking.All") &&
    actor?.permissions.includes("Time Tracking.Self")
  );
}
export const timeTrackingHandlers = [
  http.get(`${base}/overview`, () => {
    const db = getDatabase(),
      actor = requestActor();
    return HttpResponse.json({
      activities: timeActivities(db),
      employees: db.replica.records.employees.filter(
        (employee) =>
          employee.active && (!selfOnly() || employee.id === actor?.employeeId),
      ),
      clocks: db.replica.records.timeEntries.filter(
        (clock) => !selfOnly() || clock.employeeId === actor?.employeeId,
      ),
    });
  }),
  http.post(`${base}/activities`, async ({ request }) => {
    const db = getDatabase(),
      body = (await request.json()) as {
        name: string;
        description: string;
        employeeId: string;
        requestId: string;
      };
    const previous = db.replica.customTimeActivities?.find(
      (activity) => activity.requestId && activity.requestId === body.requestId,
    );
    if (previous) return HttpResponse.json(previous);
    if (
      !body.name?.trim() ||
      (body.employeeId &&
        !db.replica.records.employees.some(
          (employee) => employee.id === body.employeeId && employee.active,
        ))
    )
      return fail("Enter an activity name and choose a valid employee.");
    const record = {
      id: `activity-${crypto.randomUUID()}`,
      name: body.name.trim(),
      description: String(body.description || ""),
      employeeId: body.employeeId || "",
      version: 1,
      requestId: body.requestId || "",
    };
    db.replica.customTimeActivities ??= [];
    db.replica.customTimeActivities.push(record);
    saveDatabase(db);
    return HttpResponse.json(record, { status: 201 });
  }),
  http.patch(`${base}/activities/:id`, async ({ params, request }) => {
    const db = getDatabase(),
      body = (await request.json()) as {
        employeeId: string;
        expectedVersion: number;
      };
    const id = decodeURIComponent(String(params.id)),
      activity = timeActivities(db).find((activity) => activity.id === id);
    if (!activity) return fail("Activity not found.", 404);
    if (activity.version !== body.expectedVersion)
      return fail("This activity changed. Reload before assigning it.", 409);
    if (
      body.employeeId &&
      !db.replica.records.employees.some(
        (employee) => employee.id === body.employeeId && employee.active,
      )
    )
      return fail("Choose a valid employee.");
    if (activity.workOrderId) {
      if (!hasAccess(requestActor(), "Work orders", "Edit"))
        return fail("Your role does not allow this action.", 403);
      const order = db.workOrders.find(
        (order) => order.id === activity.workOrderId,
      )!;
      const tasks = jobTasks(db, order).map((task) => ({ ...task }));
      const task = taskForItem(
        order,
        order.items.find((item) => item.id === activity.laborItemId)!,
        tasks,
      );
      if (task) task.employeeId = body.employeeId;
      else
        tasks.push({
          id: activity.laborItemId,
          name: activity.name,
          employeeId: body.employeeId,
          done: false,
        });
      order.tasks = tasks;
      order.taskVersion = (order.taskVersion || 0) + 1;
      order.technician = [
        ...new Set(
          tasks
            .map(
              (task) =>
                db.replica.records.employees.find(
                  (employee) => employee.id === task.employeeId,
                )?.name,
            )
            .filter(Boolean),
        ),
      ].join("、");
      recordJobChange(
        db,
        order,
        "已指派工時活動",
        activity.name,
        requestActor()?.name,
      );
    } else if (activity.invoiceId) {
      const invoice = db.invoices.find(
        (invoice) => invoice.id === activity.invoiceId,
      )!;
      if (
        !hasAccess(
          requestActor(),
          invoice.kind === "Estimate" ? "Estimates" : "Invoices",
          "Edit",
        )
      )
        return fail("Your role does not allow this action.", 403);
      invoice.updatedAt = new Date().toISOString();
      invoice.version = (invoice.version || 1) + 1;
      db.replica.invoiceTimeAssignments ??= [];
      const assignment = db.replica.invoiceTimeAssignments.find(
        (row) =>
          row.invoiceId === invoice.id &&
          row.laborItemId === activity.laborItemId,
      );
      if (assignment) {
        assignment.employeeId = body.employeeId;
        assignment.version += 1;
      } else
        db.replica.invoiceTimeAssignments.push({
          invoiceId: invoice.id,
          laborItemId: activity.laborItemId,
          employeeId: body.employeeId,
          version: 2,
        });
    } else {
      const custom = db.replica.customTimeActivities!.find(
        (row) => row.id === id,
      )!;
      custom.employeeId = body.employeeId;
      custom.version = (custom.version || 1) + 1;
    }
    saveDatabase(db);
    return HttpResponse.json(timeActivities(db).find((row) => row.id === id));
  }),
  http.post(`${base}/clock-in`, async ({ request }) => {
    const db = getDatabase(),
      body = (await request.json()) as {
        employeeId: string;
        activityId: string;
        activity: string;
        requestId: string;
      };
    if (!body.requestId) return fail("A request identifier is required.");
    const existing = db.replica.records.timeEntries.find(
      (row) => row.operationRequestId === body.requestId,
    );
    if (existing) return HttpResponse.json(existing);
    const employee = db.replica.records.employees.find(
      (employee) => employee.id === body.employeeId && employee.active,
    );
    if (!employee) return fail("Choose a valid employee.");
    if (selfOnly() && employee.id !== requestActor()?.employeeId)
      return fail("Your role does not allow this action.", 403);
    const activity = body.activityId
      ? timeActivities(db).find((activity) => activity.id === body.activityId)
      : undefined;
    if ((body.activityId && !activity) || (!activity && !body.activity?.trim()))
      return fail("Choose an active activity or enter an activity name.");
    if (
      db.replica.records.timeEntries.some(
        (clock) =>
          clock.employeeId === employee.id && clock.status === "Running",
      )
    )
      return fail("This employee already has a running clock.", 409);
    const now = new Date().toISOString();
    const clock = {
      id: `timeEntries-${crypto.randomUUID()}`,
      createdAt: now,
      updatedAt: now,
      version: 1,
      employeeId: employee.id,
      activity: activity?.name || body.activity.trim(),
      workOrderId: activity?.workOrderId || "",
      invoiceId: activity?.invoiceId || "",
      laborItemId: activity?.laborItemId || "",
      customActivityId: activity?.source === "Custom" ? activity.id : "",
      startedAt: now,
      endedAt: "",
      hours: 0,
      status: "Running",
      notes: "",
      operationRequestId: body.requestId,
    };
    db.replica.records.timeEntries.unshift(clock);
    const order = db.workOrders.find((order) => order.id === clock.workOrderId);
    if (order)
      recordJobChange(
        db,
        order,
        "已開始工時計時",
        clock.activity,
        requestActor()?.name,
      );
    saveDatabase(db);
    return HttpResponse.json(clock, { status: 201 });
  }),
  http.post(`${base}/:id/clock-out`, async ({ params, request }) => {
    const db = getDatabase(),
      clock = db.replica.records.timeEntries.find(
        (clock) => clock.id === params.id,
      );
    if (!clock) return fail("Record not found.", 404);
    if (selfOnly() && clock.employeeId !== requestActor()?.employeeId)
      return fail("Your role does not allow this action.", 403);
    if (clock.status !== "Running") return HttpResponse.json(clock);
    const body = (await request.json()) as { expectedVersion: number };
    if (body.expectedVersion !== Number(clock.version || 1))
      return fail(
        "This record has changed. Reopen it to load the latest version.",
        409,
      );
    clock.endedAt = new Date().toISOString();
    clock.hours = Math.max(
      0,
      Math.round((Date.now() - Date.parse(String(clock.startedAt))) / 36000) /
        100,
    );
    clock.status = "Stopped";
    clock.version = Number(clock.version || 1) + 1;
    clock.updatedAt = clock.endedAt;
    const order = db.workOrders.find((order) => order.id === clock.workOrderId);
    if (order)
      recordJobChange(
        db,
        order,
        "已停止工時計時",
        String(clock.activity),
        requestActor()?.name,
      );
    saveDatabase(db);
    return HttpResponse.json(clock);
  }),
];
