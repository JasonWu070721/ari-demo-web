import { vehicleOdometerUnit } from "./odometer";
import { excludedInvoiceStatuses } from "./invoice-status";
import {
  accountingBalance,
  accountingPaid,
  accountingTotal,
} from "./accounting";
import {
  invoiceReportRow,
  accountingReportRow,
  invoiceTransactionRows,
  purchaseTransactionRows,
} from "./reporting-details";
import type { WorkOrder, Database, Invoice, Payment } from "./types";
import type { DemoRecord } from "./replica";
import type { ReportField } from "./report-export";
import { exportSourceData, exportSources } from "./report-export";
import { dateBounds } from "./date-ranges";
import { localDate, orderTotal, documentTax, dateOnly } from "./format";
import { netPaymentAmount, roundMoney } from "./payments";

export const reportCatalog = [
  { key: "profit", title: "Profit & Loss", group: "Financial" },
  { key: "revenue", title: "Income / Expenses", group: "Financial" },
  { key: "sales", title: "Sales", group: "Financial" },
  { key: "purchases", title: "Purchases", group: "Financial" },
  { key: "receivables", title: "Accounts receivable", group: "Financial" },
  { key: "payables", title: "Accounts payable", group: "Financial" },
  { key: "parts", title: "Parts usage", group: "Inventory & labor" },
  { key: "services", title: "Services usage", group: "Inventory & labor" },
  { key: "stock", title: "Stock valuation", group: "Inventory & labor" },
  { key: "labor", title: "Labor & parts profit", group: "Inventory & labor" },
  { key: "employees", title: "Employees & Salaries", group: "Team" },
  { key: "invoiceTax", title: "Tax Report", group: "Taxes" },
  { key: "expenseTax", title: "Expense & purchase tax", group: "Taxes" },
  { key: "customers", title: "Client directory", group: "Directories" },
  { key: "vehicles", title: "Vehicle directory", group: "Directories" },
  {
    key: "vendors",
    title: "Vendor expenses & purchases",
    group: "Directories",
  },
  { key: "statistics", title: "Statistics", group: "Data" },
  { key: "export", title: "Data Export", group: "Data" },
] as const;
export const reportNavigation = reportCatalog
  .filter(
    (report) =>
      !["purchases", "payables", "services", "labor", "expenseTax"].includes(
        report.key,
      ),
  )
  .map((report) => ({
    ...report,
    title:
      (
        {
          profit: "P&L Statement",
          revenue: "Income and Expenses",
          customers: "Clients Report",
          vehicles: "Vehicles Report",
          vendors: "Vendors Report",
          sales: "Sales and Purchases",
          receivables: "Debit and Credit",
          parts: "Parts and Services",
          stock: "Inventory and Profits",
        } as Record<string, string>
      )[report.key] || report.title,
  }));
const financialFields = [
  field("createdAt", "Created At"),
  field("number", "Inv No."),
  field("customer", "Client Name"),
  field("vehicle", "Vehicle"),
  field("plate", "Plate"),
  field("type", "Type"),
  field("status", "Status"),
  field("parts", "Parts", true),
  field("services", "Services", true),
  field("tax1", "Tax1", true),
  field("tax2", "Tax2", true),
  field("tax3", "Tax3", true),
  field("discount", "Discount", true),
  field("other", "Other", true),
  field("total", "Total", true),
  field("paid", "Paid amount", true),
  field("paidAt", "Paid Date"),
  field("balance", "Due", true),
  field("wipAt", "WIP At"),
  field("completedAt", "Completed At"),
];
export const reportDateBases = [
  "Created Date",
  "Updated Date",
  "Invoice Date",
  "Paid Date",
] as const;

export interface ReportOptions {
  key: string;
  interval: string;
  from: string;
  to: string;
  basis: string;
  dateBasis: string;
  employeeId: string;
  fleetOnly: boolean;
  tab: string;
  source: string;
  year: number;
}
export interface ReportSummary {
  label: string;
  value: number;
  money?: boolean;
}
export interface ReportSeries {
  label: string;
  value: number;
  secondary?: number;
}
export interface ReportData {
  title: string;
  fields: ReportField[];
  rows: DemoRecord[];
  summary: ReportSummary[];
  series: ReportSeries[];
  from: string;
  to: string;
  method: string;
  statusCounts?: { status: string; count: number; total: number }[];
  dueInvoices?: DemoRecord[];
  highlights?: { label: string; text: string }[];
}
export interface PaymentEvent {
  id: string;
  date: string;
  amount: number;
  payment: Payment;
  invoice: Invoice;
}
export function paymentEvents(db: Database): PaymentEvent[] {
  return db.payments.flatMap((payment) => {
    const invoice = db.invoices.find(
      (row) => row.id === payment.invoiceId && row.kind === "Invoice",
    );
    if (!invoice || ["Pending", "Voided"].includes(payment.status || ""))
      return [];
    const refunds = payment.refunds || [];
    const rows = [
      {
        id: payment.id,
        date: dateOnly(payment.createdAt),
        amount: payment.amount,
        payment,
        invoice,
      },
    ];
    rows.push(
      ...refunds.map((refund) => ({
        id: refund.id,
        date: dateOnly(refund.createdAt),
        amount: -refund.amount,
        payment,
        invoice,
      })),
    );
    const recordedRefund = refunds.reduce(
      (sum, refund) => sum + refund.amount,
      0,
    );
    const remainder = roundMoney(
      payment.amount - netPaymentAmount(payment) - recordedRefund,
    );
    if (remainder > 0)
      rows.push({
        id: `${payment.id}-legacy-refund`,
        date: dateOnly(payment.createdAt),
        amount: -remainder,
        payment,
        invoice,
      });
    return rows;
  });
}
export function invoiceSubtotal(invoice: Invoice) {
  return roundMoney(
    Math.max(0, orderTotal(invoice.items) - Number(invoice.discount || 0)) +
      Number(invoice.other || 0),
  );
}
function invoiceCost(invoice: Invoice) {
  return roundMoney(
    invoice.items
      .filter((item) => !item.declined)
      .reduce((sum, item) => sum + Number(item.cost || 0) * item.quantity, 0),
  );
}
function total(rows: DemoRecord[], field: string) {
  return roundMoney(
    rows.reduce((sum, row) => sum + Number(row[field] || 0), 0),
  );
}
function field(key: string, label: string, money = false): ReportField {
  return { key, label, money };
}
function rowDate(
  row: {
    createdAt: string;
    updatedAt?: unknown;
    paidAt?: unknown;
    invoiceDate?: unknown;
    date?: unknown;
  },
  basis: string,
) {
  if (basis === "Invoice Date")
    return dateOnly(String(row.invoiceDate || row.date || row.createdAt));
  if (basis === "Paid Date") return dateOnly(String(row.paidAt || ""));
  if (basis === "Updated Date")
    return dateOnly(String(row.updatedAt || row.date || row.createdAt));
  return dateOnly(String(row.date || row.createdAt));
}
export function reportOptions(params: URLSearchParams): ReportOptions {
  return {
    key: params.get("key") || "profit",
    interval: params.get("interval") || "This Month",
    from: params.get("from") || "",
    to: params.get("to") || "",
    basis: params.get("basis") || "Accrual",
    dateBasis: params.get("dateBasis") || "Created Date",
    employeeId: params.get("employeeId") || "",
    fleetOnly: params.get("fleetOnly") === "true",
    tab: params.get("tab") || "All",
    source: params.get("source") || "customers",
    year: Number(params.get("year") || localDate().slice(0, 4)),
  };
}
export function buildReport(db: Database, options: ReportOptions): ReportData {
  if (options.key === "parts" && options.tab === "Sales Tax Report")
    return buildReport(db, { ...options, key: "invoiceTax" });
  const [from, to] =
    options.key === "statistics"
      ? [`${options.year}-01-01`, `${options.year}-12-31`]
      : dateBounds(options.interval, options.from, options.to);
  const inPeriod = (date: string) =>
    Boolean(date) &&
    (!from || dateOnly(date) >= from) &&
    (!to || dateOnly(date) <= to);
  const invoices = db.invoices.filter(
    (invoice) =>
      invoice.kind === "Invoice" &&
      !excludedInvoiceStatuses.includes(invoice.status),
  );
  const selectedInvoices = invoices.filter((invoice) =>
    inPeriod(rowDate(invoice, options.dateBasis)),
  );
  const accountingRecords = db.replica.records.accounting.filter(
    (record) => !record.archived,
  );
  const entries = accountingRecords.filter((record) =>
    inPeriod(rowDate(record, options.dateBasis)),
  );
  const data: ReportData = {
    title:
      reportCatalog.find((report) => report.key === options.key)?.title ||
      "Reports",
    fields: [],
    rows: [],
    summary: [],
    series: [],
    from,
    to,
    method: options.basis,
  };
  const customerName = (id: string) =>
    db.customers.find((customer) => customer.id === id)?.name || "";
  const invoiceRows = selectedInvoices.map((invoice): DemoRecord => ({
    ...invoiceReportRow(db, invoice),
    date: rowDate(invoice, options.dateBasis),
  }));
  if (["profit", "revenue"].includes(options.key)) {
    const income: DemoRecord[] =
      options.basis === "Cash Basis"
        ? paymentEvents(db)
            .filter((event) => inPeriod(event.date))
            .map((event) => ({
              ...invoiceReportRow(db, event.invoice),
              id: event.id,
              createdAt: event.date,
              date: event.date,
              number: event.invoice.number,
              category: "Income",
              description: customerName(event.invoice.customerId),
              paid: event.amount,
              paidAt: event.date,
              tax1: roundMoney(
                (Number(invoiceReportRow(db, event.invoice).tax1) *
                  event.amount) /
                  event.invoice.total,
              ),
              tax2: roundMoney(
                (Number(invoiceReportRow(db, event.invoice).tax2) *
                  event.amount) /
                  event.invoice.total,
              ),
              tax3: roundMoney(
                (Number(invoiceReportRow(db, event.invoice).tax3) *
                  event.amount) /
                  event.invoice.total,
              ),
              amount: roundMoney(
                (event.amount / event.invoice.total) *
                  invoiceSubtotal(event.invoice),
              ),
              cost: roundMoney(
                (event.amount / event.invoice.total) *
                  invoiceCost(event.invoice),
              ),
              referenceId: event.invoice.id,
              referenceKind: "invoice",
            }))
        : selectedInvoices.map((invoice) => ({
            ...invoiceReportRow(db, invoice),
            id: invoice.id,
            createdAt: invoice.createdAt,
            date: rowDate(invoice, options.dateBasis),
            number: invoice.number,
            category: "Income",
            description: customerName(invoice.customerId),
            amount: invoiceSubtotal(invoice),
            cost: invoiceCost(invoice),
            referenceId: invoice.id,
            referenceKind: "invoice",
          }));
    const expense = accountingRecords
      .filter(
        (row) =>
          [
            "Expense",
            ...(options.key === "revenue" ? ["Purchase"] : []),
          ].includes(String(row.kind)) &&
          (options.basis !== "Cash Basis" || accountingPaid(row) > 0) &&
          inPeriod(
            options.basis === "Cash Basis"
              ? String(row.paidAt || row.date)
              : rowDate(row, options.dateBasis),
          ),
      )
      .map((row): DemoRecord => ({
        ...accountingReportRow(db, row),
        id: row.id,
        createdAt: row.createdAt,
        date:
          options.basis === "Cash Basis"
            ? String(row.paidAt || row.date)
            : rowDate(row, options.dateBasis),
        number: String(row.number),
        category: "Expenses",
        description: String(row.notes || row.category || ""),
        amount: roundMoney(
          Number(row.amount || 0) *
            (options.basis === "Cash Basis"
              ? accountingPaid(row) / (accountingTotal(row) || 1)
              : 1),
        ),
        cost: 0,
      }));
    income.push(
      ...accountingRecords
        .filter(
          (row) =>
            row.kind === "Income" &&
            inPeriod(
              options.basis === "Cash Basis"
                ? String(row.paidAt || row.date)
                : rowDate(row, options.dateBasis),
            ) &&
            (options.basis !== "Cash Basis" || accountingPaid(row) > 0),
        )
        .map((row) => ({
          ...accountingReportRow(db, row),
          category: "Income",
          description: String(row.notes || "其他收入"),
          amount: roundMoney(
            Number(row.amount) *
              (options.basis === "Cash Basis"
                ? accountingPaid(row) / (accountingTotal(row) || 1)
                : 1),
          ),
          cost: 0,
        })),
    );
    const fees = db.payments
      .filter(
        (payment) =>
          payment.status !== "Pending" &&
          payment.status !== "Voided" &&
          inPeriod(payment.createdAt),
      )
      .map((payment): DemoRecord => ({
        id: `fee-${payment.id}`,
        createdAt: payment.createdAt,
        date: dateOnly(payment.createdAt),
        number:
          db.invoices.find((invoice) => invoice.id === payment.invoiceId)
            ?.number || "",
        type: "Expense",
        status: "Paid",
        customer: "付款處理商",
        paidAt: payment.createdAt,
        category: "Expenses",
        description: "店家負擔的付款處理費",
        amount:
          payment.settledAmount === undefined
            ? 0
            : Math.max(0, payment.amount - payment.settledAmount),
        cost: 0,
        referenceId: payment.invoiceId,
        referenceKind: "invoice",
      }))
      .filter((row) => Number(row.amount) > 0);
    expense.push(...fees);
    const revenue = total(income, "amount"),
      cost = total(income, "cost"),
      operating = total(expense, "amount");
    data.summary = [
      { label: "Income", value: revenue, money: true },
      { label: "Cost of goods sold", value: cost, money: true },
      { label: "Gross profit", value: roundMoney(revenue - cost), money: true },
      { label: "Operating expenses", value: operating, money: true },
      {
        label: "Net profit",
        value: roundMoney(revenue - cost - operating),
        money: true,
      },
    ];
    const percent = (value: number) =>
      revenue ? roundMoney((value / revenue) * 100) : 0;
    data.rows =
      options.key === "profit"
        ? data.summary.map((row, index) => ({
            id: `summary-${index}`,
            createdAt: "",
            name: row.label,
            amount: row.value,
            percentIncome: percent(row.value),
            records:
              row.label === "Income"
                ? income.length
                : row.label === "Operating expenses"
                  ? expense.length
                  : selectedInvoices.length,
          }))
        : [...income, ...expense]
            .filter(
              (row) =>
                options.tab === "All" ||
                (options.tab === "Expenses & Purchases" &&
                  row.category === "Expenses") ||
                row.category === options.tab,
            )
            .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    data.fields =
      options.key === "profit"
        ? [
            field("name", "Accounts"),
            field("amount", "Amount", true),
            field("percentIncome", "% of Income"),
            field("records", "Records"),
          ]
        : financialFields;
    if (options.key === "revenue")
      data.summary = [
        { label: "Income", value: revenue, money: true },
        {
          label: "Expenses",
          value: total(
            expense.filter((row) => row.type !== "Purchase"),
            "amount",
          ),
          money: true,
        },
        {
          label: "Purchases",
          value: total(
            expense.filter((row) => row.type === "Purchase"),
            "amount",
          ),
          money: true,
        },
      ];
    if (options.key === "profit" && options.tab === "Detailed ledgers") {
      data.rows = [...income, ...expense].map((row) => ({
        ...row,
        reference: String(row.number || ""),
        type: String(row.category),
        notes: String(row.description || ""),
        percentIncome: percent(Number(row.amount)),
        records: 1,
      }));
      data.fields = [
        field("date", "Date"),
        field("reference", "Reference"),
        field("type", "Type"),
        field("category", "Category"),
        field("notes", "Note"),
        field("amount", "Amount", true),
        field("cost", "Line-item cost", true),
        field("percentIncome", "% of Income"),
        field("records", "Records"),
      ];
    }
    const months = new Map<string, { income: number; expense: number }>();
    for (const row of [...income, ...expense]) {
      const month = String(row.date).slice(0, 7);
      const group = months.get(month) || { income: 0, expense: 0 };
      if (row.category === "Income") group.income += Number(row.amount);
      else group.expense += Number(row.amount);
      months.set(month, group);
    }
    data.series = [...months]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, row]) => ({
        label,
        value: roundMoney(row.income),
        secondary: roundMoney(row.expense),
      }));
  }
  if (["sales", "purchases"].includes(options.key)) {
    data.rows =
      options.key === "sales"
        ? selectedInvoices.flatMap((invoice) =>
            invoiceTransactionRows(db, invoice).map((row) => ({
              ...row,
              date: rowDate(invoice, options.dateBasis),
            })),
          )
        : entries
            .filter((row) => row.kind === "Purchase")
            .flatMap((row) =>
              purchaseTransactionRows(db, row).map((line) => ({
                ...line,
                date: rowDate(row, options.dateBasis),
              })),
            );
    data.fields = [
      field("number", "Invoice No."),
      field("date", "Invoice Date"),
      field("status", "Invoice Status"),
      field("partId", "Part id."),
      field("description", "Description"),
      field("price", "Price", true),
      field("quantity", "Qty"),
      field("amount", "Amount", true),
      field("taxable", "Taxable"),
      field("vendor", "Vendor"),
      field("paidAt", "Paid Date"),
    ];
    data.summary = [
      {
        label: options.key === "sales" ? "Sales" : "Purchases",
        value: total(data.rows, "amount"),
        money: true,
      },
      { label: "Quantity", value: total(data.rows, "quantity") },
    ];
  }
  if (options.key === "receivables") {
    data.rows = invoiceRows.filter((row) => Number(row.balance) > 0);
    data.fields = financialFields;
    data.summary = [
      { label: "Total", value: total(data.rows, "total"), money: true },
      { label: "Paid amount", value: total(data.rows, "paid"), money: true },
      { label: "Balance due", value: total(data.rows, "balance"), money: true },
    ];
  }
  if (options.key === "payables") {
    data.rows = entries
      .filter(
        (row) =>
          ["Purchase", "Expense"].includes(String(row.kind)) &&
          accountingBalance(row) > 0,
      )
      .map((row) => ({
        ...accountingReportRow(db, row),
        date: rowDate(row, options.dateBasis),
      }));
    data.fields = financialFields;
    data.summary = [
      { label: "Balance due", value: total(data.rows, "balance"), money: true },
    ];
  }
  if (["parts", "services", "labor"].includes(options.key)) {
    data.rows = selectedInvoices.flatMap((invoice) =>
      invoiceTransactionRows(db, invoice)
        .filter(
          (row) =>
            options.key === "labor" ||
            row.type === (options.key === "parts" ? "Part" : "Labor"),
        )
        .filter((row) => options.tab !== "Parts profit" || row.type === "Part")
        .filter((row) => options.tab !== "Labor profit" || row.type === "Labor")
        .map((row) => ({ ...row, date: rowDate(invoice, options.dateBasis) })),
    );
    data.fields = [
      field("date", "Invoice Date"),
      field("number", "Invoice No."),
      field("customer", "Client Name"),
      field("status", "Invoice Status"),
      field("partId", "Part id."),
      field("name", "Description"),
      field("quantity", "Qty"),
      field("price", "Price", true),
      field("amount", "Amount", true),
      field("taxable", "Taxable"),
      field("vendor", "Vendor"),
      field("paidAt", "Paid Date"),
      field("cost", "Cost", true),
      field("profit", "Profit", true),
    ];
    data.summary = [
      { label: "Sales", value: total(data.rows, "amount"), money: true },
      { label: "Cost", value: total(data.rows, "cost"), money: true },
      { label: "Profit", value: total(data.rows, "profit"), money: true },
    ];
  }
  if (options.key === "stock") {
    data.rows = db.parts.map((part) => ({
      id: part.id,
      createdAt: "",
      sku: part.sku,
      unit: part.unit || "",
      name: part.name,
      category: part.category,
      status: part.status || "In stock",
      quantity: part.stock,
      cost: part.cost,
      price: part.price,
      value: roundMoney(part.stock * part.cost),
      saleValue: roundMoney(part.stock * part.price),
      referenceId: part.id,
      referenceKind: "part",
    }));
    data.fields = [
      field("sku", "Item number"),
      field("name", "Description"),
      field("category", "Category"),
      field("status", "Status"),
      field("quantity", "Stock"),
      field("unit", "Unit"),
      field("cost", "Unit cost", true),
      field("price", "Sale price", true),
      field("value", "Stock Value", true),
      field("saleValue", "Sale value", true),
    ];
    data.summary = [
      {
        label: "Stock valuation",
        value: total(data.rows, "value"),
        money: true,
      },
    ];
  }
  if (options.key === "employees") {
    const employees = db.replica.records.employees.filter(
      (employee) => !options.employeeId || employee.id === options.employeeId,
    );
    if (options.tab === "Salaries paid")
      data.rows = accountingRecords
        .filter(
          (row) =>
            row.category === "Salary" &&
            (row.paymentStatus || row.status) === "Paid" &&
            inPeriod(String(row.paidAt || row.date)) &&
            employees.some((employee) => employee.id === row.employeeId),
        )
        .map((row) => ({
          ...row,
          date: String(row.paidAt || row.date),
          employee: String(
            employees.find((employee) => employee.id === row.employeeId)
              ?.name || "",
          ),
          type: "Salary",
          name: String(row.notes || "薪資支出"),
          description: String(row.notes || ""),
          hours: Number(row.hours || 0),
          quantity: 1,
          amount: Number(row.amount),
          reference: String(row.number),
        }));
    else if (options.tab === "Work assigned") {
      const assignedDate = (order: WorkOrder) =>
        options.dateBasis === "Paid Date"
          ? String(
              invoices.find((invoice) => invoice.workOrderId === order.id)
                ?.paidAt || "",
            )
          : rowDate(order, options.dateBasis);
      data.rows = db.workOrders
        .filter((order) => inPeriod(assignedDate(order)))
        .flatMap((order) =>
          employees
            .filter(
              (employee) =>
                order.tasks?.some((task) => task.employeeId === employee.id) ||
                order.technician.split("、").includes(String(employee.name)),
            )
            .flatMap((employee) =>
              order.items
                .filter((item) => {
                  if (item.type !== "Labor" || item.declined) return false;
                  if (!order.tasks)
                    return order.technician
                      .split("、")
                      .includes(String(employee.name));
                  return (
                    order.tasks.find(
                      (task) => task.id === item.id || task.name === item.name,
                    )?.employeeId === employee.id
                  );
                })
                .map((item) => ({
                  id: `${order.id}-${employee.id}-${item.id}`,
                  createdAt: order.createdAt,
                  date: assignedDate(order),
                  employee: String(employee.name),
                  employeeId: employee.id,
                  workOrderId: order.id,
                  laborItemId: item.id,
                  type: "Labor",
                  name: item.name,
                  description: order.title,
                  hours: item.quantity,
                  quantity: item.quantity,
                  amount: item.price * item.quantity,
                  reference: order.number,
                  referenceId: order.id,
                  referenceKind: "work-order",
                })),
            ),
        );
      data.rows.push(
        ...(db.replica.invoiceTimeAssignments || []).flatMap((assignment) => {
          const invoice = db.invoices.find(
            (invoice) =>
              invoice.id === assignment.invoiceId &&
              !invoice.workOrderId &&
              !invoice.archived,
          );
          const employee = employees.find(
            (employee) => employee.id === assignment.employeeId,
          );
          const item = invoice?.items.find(
            (item) =>
              item.id === assignment.laborItemId &&
              item.type === "Labor" &&
              !item.declined,
          );
          if (
            !invoice ||
            !employee ||
            !item ||
            !inPeriod(rowDate(invoice, options.dateBasis))
          )
            return [];
          return [
            {
              id: `${invoice.id}-${employee.id}-${item.id}`,
              createdAt: invoice.createdAt,
              date: rowDate(invoice, options.dateBasis),
              employee: String(employee.name),
              employeeId: employee.id,
              invoiceId: invoice.id,
              laborItemId: item.id,
              type: "Labor",
              name: item.name,
              description: invoice.title,
              hours: item.quantity,
              quantity: item.quantity,
              amount: item.price * item.quantity,
              reference: invoice.number,
              referenceId: invoice.id,
              referenceKind: "invoice",
            },
          ];
        }),
      );
    } else
      data.rows = db.replica.records.timeEntries
        .filter(
          (row) =>
            employees.some((employee) => employee.id === row.employeeId) &&
            inPeriod(
              options.dateBasis === "Updated Date"
                ? String(row.updatedAt || row.endedAt || row.startedAt)
                : String(row.startedAt),
            ),
        )
        .map((row) => ({
          ...row,
          date: String(row.startedAt),
          employee: String(
            employees.find((employee) => employee.id === row.employeeId)
              ?.name || "",
          ),
          type: String(row.status),
          name: String(row.activity),
          description: String(row.notes || ""),
          hours: Number(row.hours || 0),
          quantity: 1,
          amount: roundMoney(
            Number(row.hours || 0) *
              Number(
                employees.find((employee) => employee.id === row.employeeId)
                  ?.hourlyRate || 0,
              ),
          ),
          reference:
            db.workOrders.find((order) => order.id === row.workOrderId)
              ?.number ||
            db.invoices.find((invoice) => invoice.id === row.invoiceId)
              ?.number ||
            "",
          referenceId: String(row.workOrderId || row.invoiceId || ""),
          referenceKind: row.workOrderId
            ? "work-order"
            : row.invoiceId
              ? "invoice"
              : "",
        }));
    if (options.tab === "Work assigned") {
      for (const row of data.rows) {
        row.trackedHours = roundMoney(
          db.replica.records.timeEntries
            .filter(
              (entry) =>
                entry.employeeId === row.employeeId &&
                entry.laborItemId === row.laborItemId &&
                (row.workOrderId
                  ? entry.workOrderId === row.workOrderId
                  : entry.invoiceId === row.invoiceId) &&
                inPeriod(
                  options.dateBasis === "Updated Date"
                    ? String(
                        entry.updatedAt || entry.endedAt || entry.startedAt,
                      )
                    : String(entry.startedAt),
                ),
            )
            .reduce((sum, entry) => sum + Number(entry.hours || 0), 0),
        );
        row.hoursVariance = roundMoney(
          Number(row.hours || 0) - Number(row.trackedHours),
        );
      }
    }
    data.fields = [
      field("date", "Date"),
      field("employee", "Employee Name"),
      field("type", "Type"),
      field("name", "Service Name"),
      field("description", "Description"),
      field("hours", "Hrs"),
      ...(options.tab === "Work assigned"
        ? [
            field("trackedHours", "Actual tracked hours"),
            field("hoursVariance", "Hours variance"),
          ]
        : []),
      field("quantity", "Qty"),
      field("amount", "Amount", true),
      field("reference", "Reference"),
    ];
    data.summary = [
      {
        label:
          options.tab === "Work assigned" ? "Assigned hours" : "Recorded hours",
        value: total(data.rows, "hours"),
      },
      ...(options.tab === "Work assigned"
        ? [
            {
              label: "Actual tracked hours",
              value: total(data.rows, "trackedHours"),
            },
          ]
        : []),
      { label: "Amount", value: total(data.rows, "amount"), money: true },
    ];
  }
  if (["invoiceTax", "expenseTax"].includes(options.key)) {
    const invoiceMode =
      options.key === "invoiceTax" &&
      !["Expenses Tax", "Purchases Tax"].includes(options.tab);
    data.rows = invoiceMode
      ? selectedInvoices.map((invoice) => {
          const order = db.workOrders.find(
            (order) => order.id === invoice.workOrderId,
          );
          const tax = documentTax(invoice.items, invoice);
          const breakdown = invoice.taxBreakdown || [];
          return {
            id: invoice.id,
            createdAt: invoice.createdAt,
            number: invoice.number,
            date: invoice.createdAt,
            customer: customerName(invoice.customerId),
            type: invoice.kind,
            status: invoice.status,
            tax1: breakdown[0]?.amount ?? tax,
            tax2: breakdown[1]?.amount || 0,
            tax3: breakdown[2]?.amount || 0,
            tax,
            subtotal: invoiceSubtotal(invoice),
            total: invoice.total,
            paidAt: invoice.paidAt || "",
            wipAt: order?.wipAt || "",
            completedAt: order?.completedAt || "",
            vehicle:
              db.vehicles.find((vehicle) => vehicle.id === invoice.vehicleId)
                ?.plate || "",
            vin:
              db.vehicles.find((vehicle) => vehicle.id === invoice.vehicleId)
                ?.vin || "",
            referenceId: invoice.id,
            referenceKind: "invoice",
          };
        })
      : entries
          .filter((row) =>
            options.tab === "Expenses Tax"
              ? row.kind === "Expense"
              : options.tab === "Purchases Tax"
                ? row.kind === "Purchase"
                : row.kind === "Expense" || row.kind === "Purchase",
          )
          .map((row) => ({
            ...row,
            number: String(row.number),
            date: String(row.date),
            customer: String(
              db.replica.records.vendors.find(
                (vendor) => vendor.id === row.vendorId,
              )?.name || "",
            ),
            type: String(row.kind),
            tax1: Number(row.tax || 0),
            tax2: 0,
            tax3: 0,
            tax: Number(row.tax || 0),
            subtotal: Number(row.amount),
            total: roundMoney(Number(row.amount) + Number(row.tax || 0)),
            paidAt: String(row.paidAt || ""),
            wipAt: "",
            completedAt: "",
            vehicle: "",
            vin: "",
          }));
    data.fields = [
      field("number", "Inv No."),
      field("date", "Created"),
      field("customer", invoiceMode ? "Client Name" : "Vendor"),
      field("type", "Type"),
      field("status", "Status"),
      field("tax1", "Tax1", true),
      field("tax2", "Tax2", true),
      field("tax3", "Tax3", true),
      field("subtotal", "Subtotal", true),
      field("total", "Total", true),
      field("paidAt", "Paid Date"),
      field("wipAt", "WIP At"),
      field("completedAt", "Completed At"),
      field("vehicle", "Vehicle"),
      field("vin", "VIN"),
    ];
    data.summary = [
      { label: "Tax", value: total(data.rows, "tax"), money: true },
    ];
  }
  if (options.key === "customers") {
    data.rows = db.customers
      .filter(
        (row) =>
          inPeriod(rowDate(row, options.dateBasis)) &&
          (!options.fleetOnly || row.fleet === true),
      )
      .map((row) => ({
        ...row,
        referenceId: row.id,
        referenceKind: "customer",
      })) as unknown as DemoRecord[];
    data.fields = [
      field("createdAt", "Date"),
      field("name", "Name"),
      field("companyName", "Company"),
      field("address", "Address"),
      field("city", "City"),
      field("state", "State"),
      field("zip", "ZIP"),
      field("phone", "Phone"),
      field("email", "Email"),
      field("notes", "Notes"),
      field("labels", "Labels"),
      field("taxExempt", "Tax Exempt"),
    ];
  }
  if (options.key === "vehicles") {
    data.rows = db.vehicles.map((row) => ({
      ...row,
      odoUnit: vehicleOdometerUnit(db, row),
      id: row.id,
      createdAt:
        row.createdAt ||
        db.customers.find((customer) => customer.id === row.customerId)
          ?.createdAt ||
        db.today,
      referenceId: row.id,
      referenceKind: "vehicle",
    })) as unknown as DemoRecord[];
    data.rows = data.rows.filter(
      (row) =>
        inPeriod(rowDate(row, options.dateBasis)) &&
        (!options.fleetOnly || row.fleet === true),
    );
    data.fields = [
      field("createdAt", "Date"),
      field("type", "Type"),
      field("make", "Make"),
      field("model", "Model"),
      field("year", "Year"),
      field("transmission", "Transmission"),
      field("doors", "Doors"),
      field("drivenWheels", "DrivenWheels"),
      field("category", "Category"),
      field("transmissionModel", "Trans Model"),
      field("fleet", "FLEET"),
      field("engine", "Engine"),
      field("color", "Color"),
      field("mileage", "Mileage"),
      field("odoUnit", "Odometer unit"),
      field("plate", "Plate"),
      field("vin", "VIN"),
      field("unit", "Unit number"),
      field("labels", "Labels"),
    ];
  }
  if (options.key === "vendors") {
    data.rows = db.replica.records.vendors.map((vendor) => {
      const rows = entries.filter((row) => row.vendorId === vendor.id);
      return {
        ...vendor,
        expenses: total(
          rows.filter((row) => row.kind === "Expense"),
          "amount",
        ),
        purchases: total(
          rows.filter((row) => row.kind === "Purchase"),
          "amount",
        ),
      };
    });
    data.fields = [
      field("name", "Name"),
      field("address", "Address"),
      field("email", "Email"),
      field("phone", "Phone"),
      field("taxId", "Tax ID"),
      field("expenses", "Expenses Within Period", true),
      field("purchases", "Purchases Within Period", true),
    ];
  }
  if (options.key === "export") {
    if (!exportSources.some((source) => source.key === options.source))
      throw new Error("Choose a supported export source.");
    Object.assign(data, exportSourceData(db, options.source, inPeriod));
  }
  if (options.key === "statistics") {
    const converted = (db.replica.estimateConversions || []).filter((row) =>
      inPeriod(row.createdAt),
    );
    const estimates = db.invoices.filter(
      (invoice) => invoice.kind === "Estimate" && inPeriod(invoice.createdAt),
    );
    const parts = selectedInvoices.flatMap((invoice) =>
      invoice.items.filter((item) => item.type === "Part" && !item.declined),
    );
    const partsUsage = new Map<string, number>();
    for (const part of parts)
      partsUsage.set(
        part.name,
        (partsUsage.get(part.name) || 0) + part.quantity,
      );
    const ranked = [...partsUsage].sort((a, b) => b[1] - a[1]);
    data.summary = [
      { label: "Invoice Count", value: selectedInvoices.length },
      { label: "Estimate Count", value: estimates.length + converted.length },
      {
        label: "Closing Rate (%)",
        value:
          estimates.length + converted.length
            ? roundMoney(
                ((estimates.filter((estimate) => estimate.status === "Approved")
                  .length +
                  converted.length) /
                  (estimates.length + converted.length)) *
                  100,
              )
            : 0,
      },
      {
        label: "Parts Used",
        value: parts.reduce((sum, part) => sum + part.quantity, 0),
      },
      {
        label: "Profit from Parts",
        value: roundMoney(
          parts.reduce(
            (sum, part) =>
              sum + (part.price - Number(part.cost || 0)) * part.quantity,
            0,
          ),
        ),
        money: true,
      },
      {
        label: "Profit from Labor",
        value: roundMoney(
          selectedInvoices
            .flatMap((invoice) =>
              invoice.items.filter(
                (item) => item.type === "Labor" && !item.declined,
              ),
            )
            .reduce(
              (sum, item) =>
                sum + (item.price - Number(item.cost || 0)) * item.quantity,
              0,
            ),
        ),
        money: true,
      },
      {
        label: "Due Invoices",
        value: selectedInvoices.filter(
          (invoice) => invoice.total > invoice.paid,
        ).length,
      },
    ];
    data.statusCounts = [
      ...new Set(selectedInvoices.map((invoice) => invoice.status)),
    ].map((status) => ({
      status,
      count: selectedInvoices.filter((invoice) => invoice.status === status)
        .length,
      total: roundMoney(
        selectedInvoices
          .filter((invoice) => invoice.status === status)
          .reduce((sum, invoice) => sum + invoice.total, 0),
      ),
    }));
    data.dueInvoices = invoiceRows.filter((row) => Number(row.balance) > 0);
    data.highlights = [
      { label: "Most Used Part", text: ranked[0]?.[0] || "—" },
      { label: "Least Used Part", text: ranked.at(-1)?.[0] || "—" },
    ];
    data.series = Array.from({ length: 12 }, (_, index) => ({
      label: `${options.year}-${String(index + 1).padStart(2, "0")}`,
      value: roundMoney(
        selectedInvoices
          .filter(
            (invoice) =>
              invoice.createdAt.slice(0, 7) ===
              `${options.year}-${String(index + 1).padStart(2, "0")}`,
          )
          .reduce((sum, invoice) => sum + invoice.total, 0),
      ),
    }));
    data.rows =
      options.tab === "Items"
        ? ranked.map(([name, quantity], index) => ({
            id: `part-${index}`,
            createdAt: "",
            name,
            quantity,
            usage:
              index === 0
                ? "Most Used Part"
                : index === ranked.length - 1
                  ? "Least Used Part"
                  : "Used",
          }))
        : options.tab === "Profit"
          ? data.summary
              .filter((row) => row.money)
              .map((row, index) => ({
                id: String(index),
                createdAt: "",
                name: row.label,
                amount: row.value,
              }))
          : invoiceRows;
    data.fields =
      options.tab === "Items"
        ? [
            field("name", "Name"),
            field("quantity", "Quantity"),
            field("usage", "Usage"),
          ]
        : options.tab === "Profit"
          ? [field("name", "Category"), field("amount", "Profit", true)]
          : [
              field("number", "Invoice"),
              field("customer", "Customer"),
              field("status", "Status"),
              field("total", "Total", true),
              field("paid", "Paid amount", true),
              field("balance", "Balance due", true),
            ];
  }
  return data;
}
