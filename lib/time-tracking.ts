import type { Database } from "./types";
import type { DemoRecord } from "./replica";
import { columnForOrder, jobTasks, taskForItem } from "./workflow";
import { laborHours } from "./document-lines";
import { roundMoney } from "./payments";
import { validBookingDate } from "./booking";

export interface TimeActivity {
  id: string;
  name: string;
  description: string;
  workOrderId: string;
  invoiceId?: string;
  number: string;
  laborItemId: string;
  employeeId: string;
  employee: string;
  source: "Assigned" | "Unassigned" | "Custom";
  budgetHours: number;
  version: number;
}
export interface TimeOverview {
  activities: TimeActivity[];
  employees: DemoRecord[];
  clocks: DemoRecord[];
}
export function timeActivityForEntry(
  activities: TimeActivity[],
  entry?: DemoRecord,
) {
  if (!entry) return undefined;
  if (entry.customActivityId)
    return activities.find(
      (activity) =>
        activity.source === "Custom" && activity.id === entry.customActivityId,
    );
  if (entry.invoiceId)
    return activities.find(
      (activity) =>
        activity.invoiceId === entry.invoiceId &&
        activity.laborItemId === entry.laborItemId,
    );
  if (entry.workOrderId)
    return activities.find(
      (activity) =>
        activity.workOrderId === entry.workOrderId &&
        activity.laborItemId === entry.laborItemId,
    );
  return undefined;
}

export function timeActivities(db: Database): TimeActivity[] {
  const jobs = db.workOrders.filter(
    (order) => !order.archived && columnForOrder(db, order).id !== "completed",
  );
  return [
    ...jobs.flatMap((order) =>
      order.items
        .filter((item) => item.type === "Labor" && !item.declined)
        .flatMap((item) => {
          const task = taskForItem(order, item, jobTasks(db, order));
          if (task?.done) return [];
          const employee =
            db.replica.records.employees.find(
              (employee) => employee.id === task?.employeeId,
            ) ||
            (task
              ? undefined
              : db.replica.records.employees.find((employee) =>
                  order.technician.split("、").includes(String(employee.name)),
                ));
          return [
            {
              id: `job:${order.id}:${item.id}`,
              name: item.name,
              description: order.title,
              workOrderId: order.id,
              number: order.number,
              laborItemId: item.id,
              employeeId: employee?.id || "",
              employee: String(employee?.name || ""),
              source: employee
                ? ("Assigned" as const)
                : ("Unassigned" as const),
              budgetHours: laborHours(item),
              version: order.taskVersion || 0,
            },
          ];
        }),
    ),
    ...db.invoices
      .filter(
        (invoice) =>
          !invoice.archived &&
          !invoice.workOrderId &&
          ![
            "Paid",
            "Voided",
            "Written off",
            "Written Off",
            "Refunded",
            "Declined",
          ].includes(invoice.status),
      )
      .flatMap((invoice) =>
        invoice.items
          .filter((item) => item.type === "Labor" && !item.declined)
          .map((item) => {
            const assignment = db.replica.invoiceTimeAssignments?.find(
              (row) =>
                row.invoiceId === invoice.id && row.laborItemId === item.id,
            );
            const employee = db.replica.records.employees.find(
              (row) => row.id === assignment?.employeeId,
            );
            return {
              id: `invoice:${invoice.id}:${item.id}`,
              name: item.name,
              description: invoice.notes || "",
              workOrderId: "",
              invoiceId: invoice.id,
              number: invoice.number,
              laborItemId: item.id,
              employeeId: assignment?.employeeId || "",
              employee: String(employee?.name || ""),
              source: employee
                ? ("Assigned" as const)
                : ("Unassigned" as const),
              budgetHours: laborHours(item),
              version: assignment?.version || 1,
            };
          }),
      ),
    ...(db.replica.customTimeActivities || []).map((activity) => ({
      ...activity,
      workOrderId: "",
      number: "",
      laborItemId: "",
      employee: String(
        db.replica.records.employees.find(
          (employee) => employee.id === activity.employeeId,
        )?.name || "",
      ),
      source: "Custom" as const,
      budgetHours: 0,
      version: activity.version || 1,
    })),
  ];
}
export function timeInputValue(value = new Date().toISOString()) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 23);
}

export function normalizeTimeEntry(
  data: Record<string, unknown>,
  current?: DemoRecord,
) {
  const enteredStart = String(data.startedAt || "");
  const enteredEnd = String(data.endedAt || "");
  const startedAt =
    current?.startedAt &&
    Date.parse(enteredStart) === Date.parse(String(current.startedAt))
      ? String(current.startedAt)
      : enteredStart;
  const endedAt =
    current?.endedAt &&
    Date.parse(enteredEnd) === Date.parse(String(current.endedAt))
      ? String(current.endedAt)
      : enteredEnd;
  if (
    !validBookingDate(startedAt.slice(0, 10)) ||
    Number.isNaN(Date.parse(startedAt)) ||
    (endedAt &&
      (!validBookingDate(endedAt.slice(0, 10)) ||
        Number.isNaN(Date.parse(endedAt)) ||
        Date.parse(endedAt) < Date.parse(startedAt)))
  )
    throw new Error("End time must be on or after a valid start time.");
  const hours = endedAt
    ? roundMoney((Date.parse(endedAt) - Date.parse(startedAt)) / 3600000)
    : Number(data.hours || 0);
  if (!Number.isFinite(hours) || hours < 0)
    throw new Error("Enter a valid non-negative duration.");
  return {
    ...data,
    startedAt,
    endedAt,
    hours,
    status: endedAt ? "Stopped" : data.status,
    version: Number(current?.version || 0) + 1,
    updatedAt: new Date().toISOString(),
  };
}
