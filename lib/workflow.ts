import {
  orderStatuses,
  type Database,
  type WorkOrder,
  type LineItem,
} from "./types";

export interface WorkflowColumn {
  id: string;
  label: string;
  status: string;
  system: boolean;
}
export interface WorkflowState {
  version: number;
  columns: WorkflowColumn[];
  order: string[];
}
export interface JobTask {
  id: string;
  name: string;
  employeeId: string;
  done: boolean;
}
export function taskForItem(
  order: WorkOrder,
  item: LineItem,
  tasks = order.tasks || [],
) {
  const exact = tasks.find((task) => task.id === item.id);
  if (exact) return exact;
  const sameName = tasks.filter((task) => task.name === item.name);
  const uniqueLine =
    order.items.filter(
      (line) => line.type === "Labor" && line.name === item.name,
    ).length === 1;
  return uniqueLine && sameName.length === 1 ? sameName[0] : undefined;
}
export function createWorkflow(db: Database): WorkflowState {
  return {
    version: 1,
    columns: [
      { id: "created", label: "Created", status: "Scheduled", system: true },
      {
        id: "wip",
        label: "Work In Progress",
        status: "In progress",
        system: true,
      },
      {
        id: "parts",
        label: "Awaiting Parts",
        status: "Waiting for parts",
        system: false,
      },
      {
        id: "completed",
        label: "Completed",
        status: "Completed",
        system: true,
      },
    ],
    order: db.workOrders.map((row) => row.id),
  };
}
export function workflow(db: Database) {
  return db.replica.workflow || createWorkflow(db);
}
export function workOrderStatuses(db: Database) {
  return [
    ...new Set([
      ...workflow(db).columns.map((column) => column.status),
      ...db.workOrders.map((order) => order.status),
      ...orderStatuses.filter((status) => status === "Ready for pickup"),
    ]),
  ];
}
export function isWorkOrderStatus(
  db: Database,
  value: unknown,
): value is string {
  return typeof value === "string" && workOrderStatuses(db).includes(value);
}
export function columnForOrder(db: Database, order: WorkOrder) {
  return (
    workflow(db).columns.find((column) => column.status === order.status) ||
    workflow(db).columns.find(
      (column) =>
        column.id ===
        (order.status === "Ready for pickup" || order.status === "Completed"
          ? "completed"
          : "created"),
    )!
  );
}
export function jobTasks(db: Database, order: WorkOrder): JobTask[] {
  return (
    order.tasks ||
    order.items
      .filter((item) => item.type === "Labor" && !item.declined)
      .map((item) => ({
        id: item.id,
        name: item.name,
        employeeId:
          db.replica.records.employees.find(
            (row) => row.name === order.technician,
          )?.id || "",
        done: ["Completed", "Ready for pickup"].includes(order.status),
      }))
  );
}
