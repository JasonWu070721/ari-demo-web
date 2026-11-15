"use client";

import { useI18n } from "./i18n-provider";

import { ArrowRight, FileText } from "lucide-react";
import { money, orderTotal } from "@/lib/format";
import type { WorkOrder } from "@/lib/types";
import { Avatar, Badge, EmptyState, TableRegion } from "./ui";
import { useWorkspace } from "./workspace-provider";

export function OrderTable({
  orders,
  showTechnician = false,
}: {
  orders: WorkOrder[];
  showTechnician?: boolean;
}) {
  const { t } = useI18n();
  const { db, inspect } = useWorkspace();
  if (orders.length === 0) return <EmptyState />;
  return (
    <TableRegion label={t("Work orders")}>
      <table className="data-table orders-table">
        <thead>
          <tr>
            <th scope="col">{t("Order")}</th>
            <th scope="col">{t("Customer & vehicle")}</th>
            <th scope="col">{t("Service")}</th>
            <th scope="col">{t("Status")}</th>
            {showTechnician && <th scope="col">{t("Technician")}</th>}
            <th scope="col" className="number-cell">
              {t("Total")}
            </th>
            <th scope="col">
              <span className="sr-only">{t("Details")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order, i) => {
            const customer = db.customers.find(
              (c) => c.id === order.customerId,
            );
            const vehicle = db.vehicles.find((v) => v.id === order.vehicleId);
            return (
              <tr key={order.id}>
                <td>
                  <button
                    className="order-number"
                    onClick={() => inspect("work-order", order.id)}
                  >
                    <span className="document-icon">
                      <FileText size={16} strokeWidth={1.6} />
                    </span>
                    {order.number}
                  </button>
                </td>
                <td>
                  <div className="customer-cell">
                    <Avatar name={customer?.name ?? "?"} tone={i} small />
                    <div>
                      <strong lang="zh-Hant">{customer?.name}</strong>
                      <small>
                        {vehicle?.make} {vehicle?.model}{" "}
                        <span className="plate-inline">{vehicle?.plate}</span>
                      </small>
                    </div>
                  </div>
                </td>
                <td>
                  <span lang="zh-Hant" className="service-name">
                    {order.title}
                  </span>
                  {order.priority === "High" && (
                    <small className="priority-label">
                      {t("High priority")}
                    </small>
                  )}
                </td>
                <td>
                  <Badge status={order.status} />
                </td>
                {showTechnician && <td lang="zh-Hant">{order.technician}</td>}
                <td className="number-cell amount-cell">
                  {money(orderTotal(order.items, order))}
                </td>
                <td>
                  <button
                    className="icon-button row-arrow"
                    aria-label={t("Open {number}", { number: order.number })}
                    onClick={() => inspect("work-order", order.id)}
                  >
                    <ArrowRight size={17} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableRegion>
  );
}
