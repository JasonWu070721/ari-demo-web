"use client";

import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { accountingLines, accountingPaid } from "@/lib/accounting";
import { roundMoney } from "@/lib/payments";
import { money } from "@/lib/format";
import type { DemoRecord } from "@/lib/replica";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Dialog, Field, TableRegion } from "./ui";

export function PurchaseReceiving({
  record,
  onClose,
}: {
  record: DemoRecord;
  onClose: () => void;
}) {
  const { db, reload, notify } = useWorkspace(),
    { t } = useI18n();
  const [lines, setLines] = useState(() =>
    accountingLines(record, db).map((line) => ({
      ...line,
      salePrice: db.parts.find((part) => part.id === line.partId)?.price || 0,
    })),
  );
  const [otherCosts, setOtherCosts] = useState(Number(record.otherCosts || 0));
  const [paidAmount, setPaidAmount] = useState(accountingPaid(record));
  const [markup, setMarkup] = useState(
    Number(db.replica.preferences.partsMarkupPercent || 30),
  );
  const [updatePrices, setUpdatePrices] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const requestId = useRef("");
  const version = useRef(Number(record.version || 1));
  const subtotal = roundMoney(
    lines.reduce((sum, line) => sum + line.quantity * line.cost, 0),
  );
  const tax = roundMoney(
    lines.reduce(
      (sum, line) => sum + (line.quantity * line.cost * line.taxRate) / 100,
      0,
    ),
  );
  const total = roundMoney(subtotal + tax + otherCosts);
  return (
    <Dialog title="Receive and finalize purchase" wide onClose={onClose}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          requestId.current ||= crypto.randomUUID();
          try {
            await api(`/accounting/${record.id}/finalize`, {
              method: "POST",
              body: JSON.stringify({
                expectedVersion: version.current,
                requestId: requestId.current,
                items: lines.map((line) => ({
                  id: line.id,
                  partId: line.partId,
                  name: line.name,
                  quantity: line.quantity,
                  cost: line.cost,
                  taxRate: line.taxRate,
                })),
                otherCosts,
                paidAmount,
                salePrices: updatePrices
                  ? [
                      ...new Map(
                        lines
                          .filter((line) => line.quantity > 0)
                          .map((line) => [
                            line.partId,
                            { partId: line.partId, price: line.salePrice },
                          ]),
                      ).values(),
                    ]
                  : [],
              }),
            });
            await reload();
            notify(
              "Purchase finalized. Inventory quantities and costs are updated.",
            );
            onClose();
          } catch (error) {
            setError(
              error instanceof Error
                ? error.message
                : "Could not save changes.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dialog-body receiving-editor">
          <p className="record-reference">{String(record.number)}</p>
          <p className="empty-hint">
            {t(
              "Confirm received quantities and net unit costs before updating inventory.",
            )}
          </p>
          <TableRegion label="Received purchase items">
            <table className="data-table receiving-lines">
              <thead>
                <tr>
                  {[
                    "Part",
                    "In stock",
                    "Current unit cost",
                    "Received quantity",
                    "Confirmed unit cost",
                    "Tax rate (%)",
                    "Sale price",
                  ].map((label) => (
                    <th key={label} scope="col">
                      {t(label)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => {
                  const part = db.parts.find((part) => part.id === line.partId);
                  return (
                    <tr key={line.id}>
                      <th scope="row">
                        {line.name}
                        <small className="service-description">
                          {part?.sku}
                        </small>
                      </th>
                      <td>{part?.stock || 0}</td>
                      <td>{money(part?.cost || 0)}</td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          required
                          aria-label={`${t("Received quantity")} ${index + 1}`}
                          value={line.quantity}
                          onChange={(event) =>
                            setLines(
                              lines.map((row) =>
                                row.id === line.id
                                  ? {
                                      ...row,
                                      quantity: Number(event.target.value),
                                    }
                                  : row,
                              ),
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          required
                          aria-label={`${t("Confirmed unit cost")} ${index + 1}`}
                          value={line.cost}
                          onChange={(event) =>
                            setLines(
                              lines.map((row) =>
                                row.id === line.id
                                  ? { ...row, cost: Number(event.target.value) }
                                  : row,
                              ),
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          required
                          aria-label={`${t("Tax rate (%)")} ${index + 1}`}
                          value={line.taxRate}
                          onChange={(event) =>
                            setLines(
                              lines.map((row) =>
                                row.id === line.id
                                  ? {
                                      ...row,
                                      taxRate: Number(event.target.value),
                                    }
                                  : row,
                              ),
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          disabled={!updatePrices}
                          aria-label={`${t("Sale price")} ${index + 1}`}
                          value={line.salePrice}
                          onChange={(event) =>
                            setLines(
                              lines.map((row) =>
                                row.id === line.id
                                  ? {
                                      ...row,
                                      salePrice: Number(event.target.value),
                                    }
                                  : row,
                              ),
                            )
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableRegion>
          <div className="form-grid">
            <Field label={t("Other costs (shipping)")}>
              <input
                type="number"
                min="0"
                step="any"
                value={otherCosts}
                onChange={(event) => setOtherCosts(Number(event.target.value))}
              />
            </Field>
            <Field label={t("Paid amount")}>
              <input
                type="number"
                min="0"
                max={total}
                step="any"
                value={paidAmount}
                onChange={(event) => setPaidAmount(Number(event.target.value))}
              />
            </Field>
          </div>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={updatePrices}
              onChange={(event) => setUpdatePrices(event.target.checked)}
            />
            {t("Update inventory sale prices")}
          </label>
          {updatePrices && (
            <div className="receiving-markup">
              <Field label={t("Parts mark-up (%)")}>
                <input
                  type="number"
                  min="0"
                  max="1000"
                  value={markup}
                  onChange={(event) => setMarkup(Number(event.target.value))}
                />
              </Field>
              <button
                className="button"
                type="button"
                onClick={() =>
                  setLines(
                    lines.map((line) => ({
                      ...line,
                      salePrice: roundMoney(line.cost * (1 + markup / 100)),
                    })),
                  )
                }
              >
                {t("Apply Markup")}
              </button>
            </div>
          )}
          <div className="accounting-totals">
            <span>
              {t("Subtotal")}
              <strong>{money(subtotal)}</strong>
            </span>
            <span>
              {t("Tax")}
              <strong>{money(tax)}</strong>
            </span>
            <span>
              {t("Other costs")}
              <strong>{money(otherCosts)}</strong>
            </span>
            <span>
              {t("Total")}
              <strong>{money(total)}</strong>
            </span>
            <span>
              {t("Balance due")}
              <strong>{money(Math.max(0, total - paidAmount))}</strong>
            </span>
          </div>
          <p className="empty-hint">
            {t(
              "Inventory cost uses the latest confirmed net unit cost. Other costs remain on the purchase document.",
            )}
          </p>
          {error && (
            <p className="form-error" role="alert">
              {t(error)}
            </p>
          )}
        </div>
        <div className="dialog-footer">
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await api(`/accounting/${record.id}/actions`, {
                  method: "POST",
                  body: JSON.stringify({
                    action: "cancel-receiving",
                    expectedVersion: version.current,
                    requestId: crypto.randomUUID(),
                  }),
                });
                await reload();
                onClose();
              } catch (error) {
                setError(
                  error instanceof Error
                    ? error.message
                    : "Could not save changes.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {t("Cancel receiving")}
          </button>
          <button className="button primary" disabled={busy}>
            {t(busy ? "Saving…" : "Finalize & Update Inventory")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
