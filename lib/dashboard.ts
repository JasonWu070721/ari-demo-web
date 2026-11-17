import { excludedInvoiceStatuses, publicInvoiceStatus } from "./invoice-status";
import type { Database } from "./types";
import type { DemoRecord } from "./replica";
import { dateBounds } from "./date-ranges";
import { localDate, orderTotal, dateOnly } from "./format";
import { invoiceBalanceDue, roundMoney } from "./payments";
import {
  buildReport,
  paymentEvents,
  reportOptions,
  type ReportSeries,
} from "./reporting";
import { columnForOrder, workflow } from "./workflow";

export const dashboardPeriods = [
  "This Month",
  "Last Month",
  "Last 30 Days",
  "Last 90 Days",
  "ALL",
];
export interface DashboardOptions {
  months: number;
  payments: string;
  purchases: string;
  expenses: string;
  profit: string;
  appointments: string;
  reminders: string;
}
export interface DashboardMonth {
  month: string;
  estimates: number;
  invoices: number;
  total: number;
  paid: number;
  existingCustomers: number;
  newCustomers: number;
  existingVehicles: number;
  newVehicles: number;
}
export interface DashboardData {
  from: string;
  to: string;
  monthly: DashboardMonth[];
  profitBreakdown: {
    parts: number;
    labor: number;
    discounts: number;
    net: number;
  };
  counts: {
    estimates: number;
    invoices: number;
    invoiced: number;
    paid: number;
    customers: number;
    newCustomers: number;
    vehicles: number;
    newVehicles: number;
  };
  statuses: {
    id: string;
    label: string;
    status: string;
    orders: number;
    total: number;
  }[];
  paymentsByType: ReportSeries[];
  paymentsByMonth: ReportSeries[];
  purchases: number;
  expenses: number;
  profit: number;
  dueInvoices: DemoRecord[];
  appointments: DemoRecord[];
  reminders: DemoRecord[];
  stock: DemoRecord[];
  recentPayments: DemoRecord[];
  clocks: DemoRecord[];
}
export function dashboardOptions(params: URLSearchParams): DashboardOptions {
  return {
    months: Number(params.get("months") || 3),
    payments: params.get("payments") || "This Month",
    purchases: params.get("purchases") || "This Month",
    expenses: params.get("expenses") || "This Month",
    profit: params.get("profit") || "This Month",
    appointments: params.get("appointments") || "Next 7 Days",
    reminders: params.get("reminders") || "Next 7 Days",
  };
}
export function buildDashboard(
  db: Database,
  options: DashboardOptions,
): DashboardData {
  const now = new Date(`${localDate()}T12:00:00`);
  const from = localDate(
      new Date(now.getFullYear(), now.getMonth() - options.months + 1, 1),
    ),
    to = localDate();
  const within = (date: string, interval?: string) => {
    const bounds = interval ? dateBounds(interval, "", "") : [from, to];
    return (
      (!bounds[0] || dateOnly(date) >= bounds[0]) &&
      (!bounds[1] || dateOnly(date) <= bounds[1])
    );
  };
  const invoices = db.invoices.filter(
    (row) => !row.archived && within(row.createdAt),
  );
  const events = paymentEvents(db);
  const payments = events.filter((event) =>
    within(event.date, options.payments),
  );
  const grouped = new Map<string, number>();
  for (const event of payments)
    grouped.set(
      event.payment.method,
      (grouped.get(event.payment.method) || 0) + event.amount,
    );
  const customer = (id: string) =>
    db.customers.find((row) => row.id === id)?.name || "";
  const vehicle = (id: string) =>
    db.vehicles.find((row) => row.id === id)?.plate || "";
  const periodCustomers = db.customers.filter((row) => within(row.createdAt));
  const periodVehicles = db.vehicles.filter((row) =>
    within(
      row.createdAt ||
        db.customers.find((customer) => customer.id === row.customerId)
          ?.createdAt ||
        db.today,
    ),
  );
  const profitQuery = reportOptions(
    new URLSearchParams({
      key: "profit",
      interval: options.profit,
      basis: "Accrual",
    }),
  );
  const profit =
    buildReport(db, profitQuery).summary.find(
      (row) => row.label === "Net profit",
    )?.value || 0;
  const vehicleCreatedAt = (row: Database["vehicles"][number]) =>
    dateOnly(
      row.createdAt ||
        db.customers.find((customer) => customer.id === row.customerId)
          ?.createdAt ||
        db.today,
    );
  const monthly = Array.from(
    { length: options.months },
    (_, index): DashboardMonth => {
      const start = localDate(
        new Date(
          now.getFullYear(),
          now.getMonth() - options.months + 1 + index,
          1,
        ),
      );
      const end = localDate(
        new Date(
          now.getFullYear(),
          now.getMonth() - options.months + 2 + index,
          0,
        ),
      );
      const monthInvoices = invoices.filter(
        (row) =>
          dateOnly(row.createdAt) >= start && dateOnly(row.createdAt) <= end,
      );
      const billed = monthInvoices.filter((row) => row.kind === "Invoice");
      return {
        month: start.slice(0, 7),
        estimates: monthInvoices.filter((row) => row.kind === "Estimate")
          .length,
        invoices: billed.length,
        total: roundMoney(billed.reduce((sum, row) => sum + row.total, 0)),
        paid: roundMoney(billed.reduce((sum, row) => sum + row.paid, 0)),
        existingCustomers: db.customers.filter(
          (row) => dateOnly(row.createdAt) < start,
        ).length,
        newCustomers: db.customers.filter(
          (row) =>
            dateOnly(row.createdAt) >= start &&
            dateOnly(row.createdAt) <= end &&
            dateOnly(row.createdAt) <= to,
        ).length,
        existingVehicles: db.vehicles.filter(
          (row) => vehicleCreatedAt(row) < start,
        ).length,
        newVehicles: db.vehicles.filter(
          (row) =>
            vehicleCreatedAt(row) >= start &&
            vehicleCreatedAt(row) <= end &&
            vehicleCreatedAt(row) <= to,
        ).length,
      };
    },
  );
  const profitInvoices = db.invoices.filter(
    (row) =>
      row.kind === "Invoice" &&
      !row.archived &&
      !excludedInvoiceStatuses.includes(row.status) &&
      within(row.createdAt, options.profit),
  );
  const itemProfit = (type: "Part" | "Labor") =>
    roundMoney(
      profitInvoices.reduce(
        (sum, invoice) =>
          sum +
          invoice.items
            .filter((item) => item.type === type && !item.declined)
            .reduce(
              (subtotal, item) =>
                subtotal + (item.price - (item.cost || 0)) * item.quantity,
              0,
            ),
        0,
      ),
    );
  return {
    from,
    to,
    monthly,
    profitBreakdown: {
      parts: itemProfit("Part"),
      labor: itemProfit("Labor"),
      discounts: roundMoney(
        profitInvoices.reduce((sum, row) => sum + Number(row.discount || 0), 0),
      ),
      net: profit,
    },
    counts: {
      estimates: invoices.filter((row) => row.kind === "Estimate").length,
      invoices: invoices.filter((row) => row.kind === "Invoice").length,
      invoiced: roundMoney(
        invoices
          .filter((row) => row.kind === "Invoice")
          .reduce((sum, row) => sum + row.total, 0),
      ),
      paid: roundMoney(
        invoices
          .filter((invoice) => invoice.kind === "Invoice")
          .reduce((sum, invoice) => sum + invoice.paid, 0),
      ),
      customers: db.customers.length,
      newCustomers: periodCustomers.length,
      vehicles: db.vehicles.length,
      newVehicles: periodVehicles.length,
    },
    statuses: workflow(db).columns.map((column) => {
      const orders = db.workOrders.filter(
        (order) =>
          !order.archived &&
          within(order.createdAt) &&
          columnForOrder(db, order).id === column.id,
      );
      return {
        id: column.id,
        label: column.label,
        status: column.status,
        orders: orders.length,
        total: roundMoney(
          orders.reduce(
            (sum, order) => sum + orderTotal(order.items, order),
            0,
          ),
        ),
      };
    }),
    paymentsByType: [...grouped].map(([label, value]) => ({
      label,
      value: roundMoney(value),
    })),
    paymentsByMonth: Array.from({ length: options.months }, (_, index) => {
      const date = localDate(
        new Date(
          now.getFullYear(),
          now.getMonth() - options.months + 1 + index,
          1,
        ),
      ).slice(0, 7);
      return {
        label: date,
        value: roundMoney(
          events
            .filter((event) => event.date.slice(0, 7) === date)
            .reduce((sum, event) => sum + event.amount, 0),
        ),
      };
    }),
    purchases: roundMoney(
      db.replica.records.accounting
        .filter(
          (row) =>
            row.kind === "Purchase" &&
            within(String(row.date), options.purchases),
        )
        .reduce((sum, row) => sum + Number(row.amount), 0),
    ),
    expenses: roundMoney(
      db.replica.records.accounting
        .filter(
          (row) =>
            row.kind === "Expense" &&
            within(String(row.date), options.expenses),
        )
        .reduce((sum, row) => sum + Number(row.amount), 0),
    ),
    profit,
    dueInvoices: db.invoices
      .filter(
        (row) =>
          row.kind === "Invoice" &&
          !row.archived &&
          !excludedInvoiceStatuses.includes(row.status) &&
          row.total > row.paid,
      )
      .map((row) => ({
        id: row.id,
        createdAt: row.createdAt,
        number: row.number,
        customer: customer(row.customerId),
        vehicle: vehicle(row.vehicleId),
        total: row.total,
        paid: row.paid,
        balance: invoiceBalanceDue(row),
        dueAt: row.dueAt,
        status: row.manualStatus
          ? publicInvoiceStatus(row)
          : row.dueAt < localDate()
            ? "Overdue"
            : publicInvoiceStatus(row),
      })),
    appointments: db.appointments
      .filter(
        (row) =>
          !["Cancelled", "Completed"].includes(row.status) &&
          within(row.date, options.appointments),
      )
      .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
      .map((row) => ({
        id: row.id,
        createdAt: row.date,
        date: row.date,
        time: row.time,
        name: row.service,
        customer: customer(row.customerId),
        vehicle: vehicle(row.vehicleId),
        technician: row.technician,
        status: row.status,
      })),
    reminders: db.replica.records.reminders
      .filter(
        (row) =>
          row.status !== "Completed" &&
          within(String(row.dueAt), options.reminders),
      )
      .map((row) => ({
        ...row,
        customer: customer(String(row.customerId)),
        vehicle: vehicle(String(row.vehicleId)),
        date: String(row.dueAt),
      })),
    stock: db.parts
      .filter((row) => row.stock <= row.minimum)
      .map((row) => ({
        id: row.id,
        createdAt: "",
        name: row.name,
        sku: row.sku,
        minimum: row.minimum,
        stock: row.stock,
        status: row.stock === 0 ? "Out of stock" : "Low stock",
      })),
    recentPayments: events
      .filter((event) => within(event.date))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 10)
      .map((event) => ({
        id: event.id,
        createdAt: event.date,
        date: event.date,
        customer: customer(event.invoice.customerId),
        number: event.invoice.number,
        method: event.payment.method,
        amount: event.amount,
        status:
          event.amount < 0 ? "Refunded" : event.payment.status || "Received",
        invoiceId: event.invoice.id,
      })),
    clocks: db.replica.records.timeEntries
      .filter((row) => row.status === "Running")
      .map((row) => ({
        ...row,
        employee: String(
          db.replica.records.employees.find(
            (employee) => employee.id === row.employeeId,
          )?.name || "",
        ),
        number:
          db.workOrders.find((order) => order.id === row.workOrderId)?.number ||
          "",
        hours: roundMoney(
          Math.max(0, Date.now() - Date.parse(String(row.startedAt))) / 3600000,
        ),
      })),
  };
}
