"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import type { AccountingLine } from "@/lib/accounting";
import type { SupplierOffer } from "@/lib/procurement";
import type { DemoRecord } from "@/lib/replica";
import { money } from "@/lib/format";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";
import { Dialog, Field, TableRegion } from "./ui";

export function ProcurementDialog({
  onClose,
  onComplete,
  onSelect,
  vendorId,
  workOrderId = "",
  draftId,
}: {
  onClose: () => void;
  onComplete?: (records: DemoRecord[]) => void | Promise<void>;
  onSelect?: (
    vendorId: string,
    items: AccountingLine[],
  ) => void | Promise<void>;
  vendorId?: string;
  workOrderId?: string;
  draftId?: string;
}) {
  const { db, reload, notify } = useWorkspace();
  const { t } = useI18n();
  const [source, setSource] = useState("Ebay"),
    [query, setQuery] = useState(""),
    [search, setSearch] = useState("");
  const [cart, setCart] = useState<
    Record<string, { offer: SupplierOffer; quantity: number }>
  >({});
  const [review, setReview] = useState(false),
    [notes, setNotes] = useState("請確認零件規格與交期，到貨後通知收貨人員。");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const requestId = useRef("");
  const connected =
    source === "Ebay" ||
    Boolean(db.replica.preferences[`integration.${source}`]);
  const {
    data: offers,
    isLoading,
    error: searchError,
    mutate,
  } = useSWR<SupplierOffer[]>(
    connected
      ? `/procurement/search?source=${encodeURIComponent(source)}&q=${encodeURIComponent(search)}`
      : null,
    (path: string) => api<SupplierOffer[]>(path),
  );
  const entries = Object.values(cart),
    total = entries.reduce(
      (sum, row) => sum + row.offer.cost * row.quantity,
      0,
    );
  return (
    <Dialog
      title={review ? "Review supplier order" : "Purchase Parts"}
      wide
      onClose={onClose}
    >
      <div className="dialog-body procurement-dialog">
        {!review && (
          <>
            <form
              className="procurement-search"
              method="get"
              onSubmit={(event) => {
                event.preventDefault();
                setSearch(query);
                void mutate();
              }}
            >
              <Field label={t("Supplier source")}>
                <select
                  value={source}
                  onChange={(event) => setSource(event.target.value)}
                >
                  {["Ebay", "PartsTech", "Nexpart"].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("Search parts")}>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </Field>
              <button className="button">{t("Search")}</button>
            </form>
            {!connected && (
              <p className="form-error">
                {t("Connect this supplier in Settings before searching parts.")}{" "}
                <Link href={`/settings/?panel=integrations&provider=${source}`}>
                  {t("Open supplier setup")}
                </Link>
              </p>
            )}
            {isLoading && (
              <p role="status">{t("Searching supplier catalog…")}</p>
            )}
            {searchError && (
              <p className="form-error" role="alert">
                {t(searchError.message)}
              </p>
            )}
            <TableRegion label="Supplier price comparison">
              <table className="data-table procurement-results">
                <thead>
                  <tr>
                    {[
                      "Item",
                      "Vendor",
                      "Available",
                      "Unit cost",
                      "Delivery",
                      "Fitment",
                      "Actions",
                    ].map((label) => (
                      <th key={label} scope="col">
                        {t(label)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {offers?.map((offer) => (
                    <tr key={offer.id}>
                      <th scope="row">
                        <strong>{offer.name}</strong>
                        <small className="service-description">
                          {offer.sku}
                        </small>
                      </th>
                      <td>{offer.vendor}</td>
                      <td>{offer.available}</td>
                      <td>{money(offer.cost)}</td>
                      <td>{offer.leadTime}</td>
                      <td>{offer.fitment}</td>
                      <td>
                        <button
                          className="button small"
                          type="button"
                          disabled={
                            !offer.available ||
                            (cart[offer.id]?.quantity || 0) >=
                              offer.available ||
                            Boolean(
                              onSelect &&
                              ((vendorId && vendorId !== offer.vendorId) ||
                                (entries.length &&
                                  entries[0].offer.vendorId !==
                                    offer.vendorId)),
                            )
                          }
                          onClick={() =>
                            setCart({
                              ...cart,
                              [offer.id]: {
                                offer,
                                quantity: (cart[offer.id]?.quantity || 0) + 1,
                              },
                            })
                          }
                        >
                          {t("Add to cart")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableRegion>
          </>
        )}
        <h3>{t("Order cart")}</h3>
        {!entries.length && (
          <p className="empty-hint">
            {t("Choose supplier items to start an order.")}
          </p>
        )}
        {entries.map(({ offer, quantity }) => (
          <div className="procurement-cart-row" key={offer.id}>
            <div>
              <strong>{offer.name}</strong>
              <small>
                {offer.vendor} · {offer.source} · {money(offer.cost)}
              </small>
            </div>
            <Field label={t("Quantity")}>
              <input
                type="number"
                min="0"
                max={offer.available}
                step="any"
                value={quantity}
                onChange={(event) =>
                  setCart({
                    ...cart,
                    [offer.id]: { offer, quantity: Number(event.target.value) },
                  })
                }
              />
            </Field>
            <strong>{money(offer.cost * quantity)}</strong>
            <button
              type="button"
              className="button small"
              onClick={() => {
                const next = { ...cart };
                delete next[offer.id];
                setCart(next);
              }}
            >
              {t("Remove")}
            </button>
          </div>
        ))}
        {review && (
          <>
            <p>
              {t(
                onSelect
                  ? "Selected items will be added to this purchase order."
                  : "A separate purchase order is created for each vendor.",
              )}
            </p>
            <Field label={t("Order notes")}>
              <textarea
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </Field>
          </>
        )}
        <p className="procurement-total">
          {t("Subtotal")} <strong>{money(total)}</strong>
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
          onClick={() => (review ? setReview(false) : onClose())}
        >
          {t(review ? "Back" : "Cancel")}
        </button>
        <button
          className="button primary"
          type="button"
          disabled={busy || !entries.length}
          onClick={async () => {
            setError("");
            if (
              entries.some(
                (row) =>
                  !Number.isFinite(row.quantity) ||
                  row.quantity <= 0 ||
                  row.quantity > row.offer.available,
              )
            ) {
              setError("Choose quantities within supplier availability.");
              return;
            }
            if (!review) {
              setReview(true);
              return;
            }
            setBusy(true);
            requestId.current ||= crypto.randomUUID();
            try {
              if (onSelect) {
                const prepared = await api<{
                  vendorId: string;
                  items: AccountingLine[];
                }>("/procurement/prepare-items", {
                  method: "POST",
                  body: JSON.stringify({
                    items: entries.map((row) => ({
                      id: row.offer.id,
                      quantity: row.quantity,
                      quotedCost: row.offer.cost,
                    })),
                  }),
                });
                await reload();
                await onSelect(prepared.vendorId, prepared.items);
                onClose();
                return;
              }
              const records = await api<DemoRecord[]>("/procurement/orders", {
                method: "POST",
                body: JSON.stringify({
                  requestId: requestId.current,
                  items: entries.map((row) => ({
                    id: row.offer.id,
                    quantity: row.quantity,
                    quotedCost: row.offer.cost,
                  })),
                  notes,
                  workOrderId,
                  draftId,
                }),
              });
              await reload();
              notify("Purchase orders created.");
              await onComplete?.(records);
              onClose();
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "Could not create purchase orders.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {t(
            busy
              ? "Saving…"
              : review
                ? onSelect
                  ? "Use selected items"
                  : "Create purchase orders"
                : "Review order",
          )}
        </button>
      </div>
    </Dialog>
  );
}
