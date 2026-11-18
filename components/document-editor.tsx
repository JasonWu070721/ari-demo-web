"use client";
import {
  changeDocumentTax,
  changeLaborPricing,
  changeLineTax,
  changeLineCustomer,
  inheritLineTaxSource,
  documentLineTax,
  normalizeDocumentLine,
  serviceDocumentLine,
} from "@/lib/document-lines";
import styles from "./operations.module.css";
import { DocumentRecovery } from "./document-recovery";
import { DocumentCatalogDialog } from "./document-catalog-dialog";
import {
  DocumentColumnSettings,
  defaultDocumentColumns,
} from "./document-column-settings";
import { ProcurementDialog } from "./procurement-dialog";
import { accountingLines } from "@/lib/accounting";
import type { DemoRecord } from "@/lib/replica";
import { draftEditorUrl } from "./document-drafts";
import { useSession } from "./session-provider";
import { hasAccess } from "@/lib/session";
import { appointmentInvoiceForEstimate } from "@/lib/job-cards";
import { dateTimeInput } from "@/lib/document-settings";
import {
  discountAmount,
  documentProfit,
  packageItems,
  type DiscountRule,
} from "@/lib/document-pricing";
import { workOrderStatuses } from "@/lib/workflow";

import { usePathname, useRouter } from "next/navigation";
import { vehicleOdometerUnit, type OdometerUnit } from "@/lib/odometer";
import type { DocumentDraft, DocumentDraftValues } from "@/lib/document-drafts";
import { useRef, useState, type FormEvent } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import {
  defaultLaborPrice,
  defaultItemTax,
  documentDueDate,
  markedPartPrice,
  readRules,
  recurringTotal,
  type DisclosureAnswer,
  type DisclosureField,
} from "@/lib/business-rules";
import { localDate, money, orderTotal } from "@/lib/format";
import {
  type Invoice,
  type LineItem,
  type WorkOrder,
  type Database,
} from "@/lib/types";
import { Dialog, Field } from "./ui";
import { useWorkspace } from "./workspace-provider";
import { useI18n } from "./i18n-provider";

export function DocumentEditor({
  kind: initialKind,
  id,
  initial,
  draft,
}: {
  kind: "WorkOrder" | "Invoice" | "Estimate";
  id?: string;
  initial?: { customerId?: string; vehicleId?: string };
  draft?: DocumentDraft;
}) {
  const { db, setModal, reload, notify } = useWorkspace();
  const { session } = useSession();
  const [kind, setKind] = useState(initialKind);
  const { t } = useI18n();
  const router = useRouter(),
    pathname = usePathname();
  const formRef = useRef<HTMLFormElement>(null);
  const draftRef = useRef(draft);
  const draftId = useRef(draft?.id || crypto.randomUUID());
  const current =
    kind === "WorkOrder"
      ? db.workOrders.find((o) => o.id === id)
      : db.invoices.find((i) => i.id === id);
  const hasAppointmentInvoice =
    current &&
    "kind" in current &&
    current.kind === "Estimate" &&
    Boolean(appointmentInvoiceForEstimate(db, current));
  const pristineDefaultLabor = useRef(!draft && !current);
  const [customerId, setCustomerId] = useState(
    draft?.values.customerId ??
      current?.customerId ??
      initial?.customerId ??
      "",
  );
  const [vehicleId, setVehicleId] = useState(
    draft?.values.vehicleId ?? current?.vehicleId ?? initial?.vehicleId ?? "",
  );
  const initialCustomer = db.customers.find((row) => row.id === customerId);
  const initialDocumentTaxRate =
    draft?.values.taxRate ??
    (current
      ? (current.taxRate ?? 0)
      : initialCustomer?.taxExempt
        ? 0
        : Number(db.replica.preferences.taxRate ?? 0));
  const [items, setItems] = useState<LineItem[]>(() =>
    (
      draft?.values.items ??
      current?.items.map((i) => ({ ...i })) ?? [
        {
          id: "new-1",
          name: "",
          type: "Labor" as const,
          pricingMode: db.replica.preferences.laborRateFixed
            ? ("Fixed" as const)
            : ("Hourly" as const),
          quantity: 1,
          price: defaultLaborPrice(
            db,
            draft?.values.customerId ||
              current?.customerId ||
              initial?.customerId ||
              "",
          ),
          cost:
            defaultLaborPrice(
              db,
              draft?.values.customerId ||
                current?.customerId ||
                initial?.customerId ||
                "",
            ) *
            (1 - Number(db.replica.preferences.laborProfitMargin || 0) / 100),
          ...documentLineTax(db, "Labor", customerId),
        },
      ]
    ).map((item) =>
      normalizeDocumentLine(
        inheritLineTaxSource(db, item, customerId),
        initialDocumentTaxRate,
      ),
    ),
  );
  const [taxRate, setTaxRate] = useState(initialDocumentTaxRate);
  const [discountRule, setDiscountRule] = useState<DiscountRule>(() => {
    if (draft?.values.discountRule || current?.discountRule)
      return structuredClone(
        (draft?.values.discountRule || current?.discountRule)!,
      );
    if (draft || current)
      return {
        type: "Fixed",
        value: draft?.values.discount ?? current?.discount ?? 0,
        source: "Manual",
      };
    return initialCustomer?.discount
      ? {
          type: "Percentage",
          value: initialCustomer.discount,
          source: "Customer",
        }
      : { type: "Fixed", value: 0, source: "Manual" };
  });
  const discountValid =
    Number.isFinite(discountRule.value) &&
    discountRule.value >= 0 &&
    (discountRule.type !== "Percentage" || discountRule.value <= 100);
  const discount = discountValid ? discountAmount(items, discountRule) : 0;
  const [otherOverride, setOther] = useState<number | undefined>(
    draft
      ? (draft.values.otherOverride ??
          (current ? (current.other ?? 0) : undefined))
      : current
        ? (current.other ?? 0)
        : undefined,
  );
  const [couponCode, setCouponCode] = useState(
    draft?.values.couponCode ?? current?.couponCode ?? "",
  );
  const [answers, setAnswers] = useState<DisclosureAnswer[]>(
    () =>
      draft?.values.answers ??
      current?.disclosureAnswers ??
      readRules<DisclosureField>(db.replica.preferences.disclosureFields)
        .filter(
          (field) =>
            kind !== "WorkOrder" &&
            (field.showOn === "Both" || field.showOn === kind),
        )
        .map((field) => ({
          ...field,
          value: field.type === "Checkbox" ? false : "",
        })),
  );
  const [dueDate, setDueDate] = useState(
    draft?.values.dueDate ||
      current?.dueAt ||
      documentDueDate(
        initialCustomer?.paymentTerms ||
          String(db.replica.preferences.paymentTerms || "Net 30"),
        localDate(),
      ),
  );
  const [odoUnit, setOdoUnit] = useState<OdometerUnit>(
    draft?.values.odoUnit ??
      current?.odoUnit ??
      vehicleOdometerUnit(
        db,
        db.vehicles.find((row) => row.id === vehicleId),
      ),
  );
  const [odoIn, setOdoIn] = useState(
    String(
      draft?.values.fields.odoIn ??
        current?.odoIn ??
        db.vehicles.find((row) => row.id === vehicleId)?.mileage ??
        0,
    ),
  );
  const [odoOut, setOdoOut] = useState(
    String(draft?.values.fields.odoOut ?? current?.odoOut ?? 0),
  );
  const [display, setDisplay] = useState(draft?.values.display || "Detailed");
  const [openedVersion] = useState(
    draft?.sourceVersion ?? current?.version ?? 1,
  );
  const [inspectionIds, setInspectionIds] = useState<string[]>(
    draft?.values.inspectionIds || current?.inspectionIds || [],
  );
  const [catalog, setCatalog] = useState("");
  const [catalogDialog, setCatalogDialog] = useState<{
    kind: "part" | "labor" | "save-part" | "save-labor";
    lineId?: string;
  }>();
  const [procurementDraftId, setProcurementDraftId] = useState("");
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [columns, setColumns] = useState<string[]>(
    () =>
      db.replica.viewPreferences?.[session?.userId || ""]?.[
        "document-editor"
      ] || defaultDocumentColumns,
  );
  const inventoryCreate = hasAccess(session, "Inventory", "Create");
  const [selectedPart, setSelectedPart] = useState("");
  const [selectedService, setSelectedService] = useState("");
  const [selectedPackage, setSelectedPackage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recoveryId, setRecoveryId] = useState("");
  const [recoveryValues, setRecoveryValues] = useState<DocumentDraftValues>();
  const label = kind === "WorkOrder" ? "Job Card" : kind;
  const subtotal = items.reduce(
    (sum, item) => sum + (item.declined ? 0 : item.quantity * item.price),
    0,
  );
  const recurring = recurringTotal(db, subtotal, taxRate);
  const other = otherOverride ?? recurring.total;
  const otherTax =
    otherOverride === undefined
      ? recurring.tax
      : (draft?.values.otherTax ?? current?.otherTax ?? 0);
  const total = orderTotal(items, { taxRate, discount, other, otherTax });
  const paid = current && "paid" in current ? current.paid : 0;
  const profit = documentProfit({ items, discount });
  function updateItem(
    id: string,
    key: string,
    value: string | number | boolean | undefined,
  ) {
    if (id === "new-1") pristineDefaultLabor.current = false;
    setItems((previous) =>
      previous.map((item) => {
        if (item.id !== id) return item;
        if (["pricingMode", "hours", "rate", "fixedRate"].includes(key))
          return changeLaborPricing(item, { [key]: value });
        if (key === "taxable")
          return changeLineCustomer(
            db,
            changeLineTax(item, { taxable: value === true }, taxRate),
            customerId,
            taxRate,
          );
        if (key === "taxRate")
          return changeLineTax(
            item,
            { taxRateSource: "Custom", customTaxRate: Number(value) },
            taxRate,
          );
        if (key === "taxRateSource")
          return changeLineTax(
            item,
            { taxRateSource: value as "Document" | "Custom" },
            taxRate,
          );
        if (key === "type") {
          const type = value as LineItem["type"];
          return normalizeDocumentLine(
            {
              ...item,
              type,
              partId: undefined,
              serviceId: undefined,
              pricingMode: type === "Labor" ? "Hourly" : undefined,
              hours: type === "Labor" ? item.quantity : undefined,
              rate: type === "Labor" ? item.price : undefined,
              fixedRate:
                type === "Labor" ? item.quantity * item.price : undefined,
            },
            taxRate,
          );
        }
        return { ...item, [key]: value };
      }),
    );
  }
  const selectableParts = [
    ...db.parts,
    ...(db.replica.preferences.includeDefaultParts
      ? (db.replica.inventory?.catalog || []).filter(
          (part) =>
            !db.parts.some(
              (own) => own.sku.toLowerCase() === part.sku.toLowerCase(),
            ),
        )
      : []),
  ];
  function addPart(partId: string) {
    const part = selectableParts.find((p) => p.id === partId);
    if (part)
      setItems((previous) => [
        ...previous,
        normalizeDocumentLine(
          {
            id: crypto.randomUUID(),
            name: part.name,
            description: part.description,
            type: "Part",
            quantity: 1,
            price: markedPartPrice(db, part.cost, part.price, customerId),
            cost: part.cost,
            partId: db.parts.some((row) => row.id === part.id)
              ? part.id
              : undefined,
            unit: part.unit,
            ...documentLineTax(db, "Part", customerId),
          },
          taxRate,
        ),
      ]);
  }
  function addService(serviceId: string) {
    const service = db.replica.records.services.find(
      (row) => row.id === serviceId,
    );
    if (service)
      setItems((previous) => [
        ...previous,
        normalizeDocumentLine(
          serviceDocumentLine(db, service, customerId),
          taxRate,
        ),
      ]);
  }
  function draftValues(): DocumentDraftValues {
    const fields = Object.fromEntries(
      Array.from(new FormData(formRef.current!).entries()).map(
        ([key, value]) => [key, String(value)],
      ),
    );
    return {
      customerId,
      vehicleId,
      items,
      fields,
      taxRate,
      discount,
      discountRule,
      otherOverride,
      otherTax,
      couponCode,
      answers,
      dueDate,
      display,
      inspectionIds,
      odoUnit,
    };
  }
  async function saveDraft(values = draftValues()) {
    const next = await api<DocumentDraft>("/document-drafts", {
      method: "POST",
      body: JSON.stringify({
        id: draftId.current,
        kind,
        documentId: id,
        sourceVersion: openedVersion,
        values,
        returnPath: draftRef.current?.returnPath || pathname,
        expectedVersion: draftRef.current?.version,
      }),
    });
    draftRef.current = next;
    await reload();
    return next;
  }
  async function openCatalogTool(
    kind: "part" | "labor" | "save-part" | "save-labor" | "order",
    lineId?: string,
  ) {
    setBusy(true);
    setError("");
    try {
      const saved = await saveDraft();
      if (kind === "order") setProcurementDraftId(saved.id);
      else setCatalogDialog({ kind, lineId });
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function persistCatalogItems(nextItems: LineItem[]) {
    const values = {
      ...draftValues(),
      items: nextItems,
      discount: discountAmount(nextItems, discountRule),
    };
    setItems(nextItems);
    await saveDraft(values);
  }
  async function useCatalogRecord(record: DemoRecord) {
    if (
      catalogDialog?.kind === "save-part" ||
      catalogDialog?.kind === "save-labor"
    ) {
      await persistCatalogItems(
        items.map((item) =>
          item.id === catalogDialog.lineId
            ? {
                ...item,
                ...(item.type === "Labor"
                  ? { serviceId: record.id }
                  : { partId: record.id }),
                unit: String(
                  item.unit ||
                    record.unit ||
                    (item.type === "Labor" ? "小時" : "件"),
                ),
              }
            : item,
        ),
      );
      return;
    }
    const labor = catalogDialog?.kind === "labor";
    const added: LineItem = labor
      ? normalizeDocumentLine(
          serviceDocumentLine(db, record, customerId, `catalog-${record.id}`),
          taxRate,
        )
      : normalizeDocumentLine(
          {
            id: `catalog-${record.id}`,
            name: String(record.name),
            description: String(record.description || ""),
            type: "Part",
            quantity: 1,
            price: markedPartPrice(
              db,
              Number(record.cost || 0),
              Number(record.price || 0),
              customerId,
            ),
            cost: Number(record.cost || 0),
            partId: record.id,
            unit: String(record.unit || "件"),
            ...documentLineTax(db, "Part", customerId),
          },
          taxRate,
        );
    await persistCatalogItems([
      ...items.filter(
        (item) =>
          item.id !== added.id &&
          (item.name.trim() ||
            item.partId ||
            item.id !== "new-1" ||
            !pristineDefaultLabor.current),
      ),
      added,
    ]);
  }
  async function usePurchaseOrders(records: DemoRecord[]) {
    const fresh = await api<Database>("/workspace");
    const added = records.flatMap((record) =>
      accountingLines(record, fresh).map((line) => {
        const part = fresh.parts.find((row) => row.id === line.partId);
        return {
          id: `purchase-${record.id}-${line.id}`,
          name: line.name,
          description: part?.description,
          type: "Part" as const,
          partId: line.partId,
          quantity: line.quantity,
          cost: line.cost,
          price: markedPartPrice(
            fresh,
            line.cost,
            part?.price || line.cost,
            customerId,
          ),
          unit: part?.unit || "件",
          ...documentLineTax(fresh, "Part", customerId),
          taxRate: fresh.replica.preferences.useIndividualTaxRates
            ? defaultItemTax(fresh, "Part", customerId)
            : taxRate,
        };
      }),
    );
    const addedIds = new Set(added.map((item) => item.id));
    await persistCatalogItems([
      ...items.filter(
        (item) =>
          !addedIds.has(item.id) &&
          (item.name.trim() ||
            item.partId ||
            item.id !== "new-1" ||
            !pristineDefaultLabor.current),
      ),
      ...added,
    ]);
  }
  async function openRelated(path: string, section = "") {
    if (!vehicleId || !customerId) {
      setError("Choose a customer and vehicle before opening related tools.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const saved = await saveDraft();
      setModal(null);
      const params = new URLSearchParams({ draft: saved.id, vehicleId });
      if (section) params.set("section", section);
      router.push(`${path}?${params}`);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function openRecovery() {
    setBusy(true);
    setError("");
    const values = draftValues();
    try {
      try {
        await saveDraft();
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 409)) throw error;
      }
      setRecoveryValues(values);
      setRecoveryId(draftRef.current?.id || draftId.current);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const resource = kind === "WorkOrder" ? "workOrders" : "invoices";
    const convert =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "convert";
    try {
      if (draftRef.current) {
        const remote = await api<DocumentDraft>(
          `/document-drafts/${draftRef.current.id}`,
        );
        if (remote.status === "Saved" && remote.savedRecordId) {
          if (
            kind !== remote.kind ||
            JSON.stringify(draftValues()) !== JSON.stringify(remote.values)
          )
            throw new ApiError(
              "This draft was already saved. Review your changes before continuing.",
              409,
            );
          if (convert && kind === "Estimate")
            await api<Invoice>(`/invoices/${remote.savedRecordId}/convert`, {
              method: "POST",
            });
          await reload();
          setModal({
            type: "detail",
            selection: {
              kind: remote.kind === "WorkOrder" ? "work-order" : "invoice",
              id: remote.savedRecordId,
            },
          });
          return;
        }
      }
      await saveDraft();
      let record = await api<WorkOrder | Invoice>(
        `/editor/${resource}${id ? `/${id}` : ""}`,
        {
          method: id ? "PATCH" : "POST",
          body: JSON.stringify({
            ...form,
            kind,
            expectedVersion: openedVersion,
            draftId: draftRef.current?.id,
            expectedDraftVersion: draftRef.current?.version,
            inspectionIds,
            odoUnit,
            customerId,
            vehicleId,
            taxRate,
            discount,
            discountRule,
            other,
            otherTax,
            couponCode,
            disclosureAnswers: answers,
            items,
          }),
        },
      );
      if (convert && kind === "Estimate")
        record = await api<Invoice>(`/invoices/${record.id}/convert`, {
          method: "POST",
        });
      await reload();
      notify("Document saved.");
      setModal({
        type: "detail",
        selection: {
          kind: kind === "WorkOrder" ? "work-order" : "invoice",
          id: record.id,
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
      if (e instanceof ApiError && [404, 409].includes(e.status))
        await openRecovery();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={
        id
          ? t("Edit {name}", { name: t(label) })
          : t("New {name}", { name: t(label) })
      }
      subtitle={current?.number}
      wide
      onClose={() => setModal(null)}
    >
      <form
        ref={formRef}
        className="document-editor-form"
        action="/api/v1/editor"
        method="post"
        onSubmit={save}
      >
        {id && (!current || openedVersion !== (current.version || 1)) && (
          <div className="document-stale-warning" role="alert">
            <p>
              {t(
                "The original document has changed. Review the latest version before saving.",
              )}
            </p>
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={() => void openRecovery()}
            >
              {t("Resolve document conflict")}
            </button>
          </div>
        )}
        <div className="document-editor">
          <div className="document-editor-main">
            <div className="form-grid">
              <details className="full-width document-settings">
                <summary>{t("Document settings")}</summary>
                <div className="form-grid">
                  <Field label={t("Form type")}>
                    <select
                      value={kind}
                      disabled={Boolean(id)}
                      onChange={(event) => {
                        const next = event.target.value as typeof kind;
                        setKind(next);
                        setAnswers(
                          readRules<DisclosureField>(
                            db.replica.preferences.disclosureFields,
                          )
                            .filter(
                              (field) =>
                                next !== "WorkOrder" &&
                                (field.showOn === "Both" ||
                                  field.showOn === next),
                            )
                            .map((field) => ({
                              ...field,
                              value:
                                answers.find((row) => row.id === field.id)
                                  ?.value ??
                                (field.type === "Checkbox" ? false : ""),
                            })),
                        );
                      }}
                    >
                      <option value="WorkOrder">{t("Job Card")}</option>
                      <option value="Invoice">{t("Invoice")}</option>
                      <option value="Estimate">{t("Estimate")}</option>
                    </select>
                  </Field>
                  <Field label={t("Document number")}>
                    <input
                      name="number"
                      required={Boolean(id)}
                      defaultValue={
                        draft?.values.fields.number ?? current?.number ?? ""
                      }
                      placeholder={t("Automatic numbering")}
                    />
                  </Field>
                  <Field label={t("PO number")}>
                    <input
                      name="poNumber"
                      defaultValue={
                        draft?.values.fields.poNumber ?? current?.poNumber ?? ""
                      }
                    />
                  </Field>
                  <Field label={t("Invoice date")}>
                    <input
                      type="date"
                      name="invoiceDate"
                      required
                      defaultValue={
                        draft?.values.fields.invoiceDate ??
                        current?.invoiceDate ??
                        current?.createdAt.slice(0, 10) ??
                        localDate()
                      }
                    />
                  </Field>
                  <Field label={t("Order date")}>
                    <input
                      type="date"
                      name="orderDate"
                      required
                      defaultValue={
                        draft?.values.fields.orderDate ??
                        current?.orderDate ??
                        current?.createdAt.slice(0, 10) ??
                        localDate()
                      }
                    />
                  </Field>
                  <Field label={t("Scheduled date")}>
                    <input
                      type="date"
                      name="scheduledDate"
                      defaultValue={
                        draft?.values.fields.scheduledDate ??
                        current?.scheduledDate ??
                        ""
                      }
                    />
                  </Field>
                  <Field label={t("Created date & time")}>
                    <input
                      type="datetime-local"
                      step="0.001"
                      name="createdAt"
                      required
                      defaultValue={dateTimeInput(
                        draft?.values.fields.createdAt ??
                          current?.createdAt ??
                          localDate(),
                      )}
                    />
                  </Field>
                  {kind === "WorkOrder" &&
                    (
                      [
                        ["wipAt", "WIP date & time"],
                        ["completedAt", "Completed date & time"],
                      ] as const
                    ).map(([name, label]) => (
                      <Field key={name} label={t(label)}>
                        <input
                          type="datetime-local"
                          step="0.001"
                          name={name}
                          defaultValue={dateTimeInput(
                            draft?.values.fields[name] ??
                              (current as WorkOrder | undefined)?.[name],
                          )}
                        />
                      </Field>
                    ))}
                  {kind === "Invoice" && (
                    <Field label={t("Paid date & time override")}>
                      <input
                        type="datetime-local"
                        step="0.001"
                        name="paidAt"
                        defaultValue={dateTimeInput(
                          draft?.values.fields.paidAt ??
                            (current as Invoice | undefined)?.paidAt,
                        )}
                      />
                    </Field>
                  )}
                </div>
              </details>
              <Field label={t("Select Client")}>
                <select
                  name="customerId"
                  required
                  value={customerId}
                  onChange={(e) => {
                    const client = db.customers.find(
                      (row) => row.id === e.target.value,
                    );
                    setCustomerId(e.target.value);
                    setVehicleId("");
                    setInspectionIds([]);
                    setOdoUnit(vehicleOdometerUnit(db));
                    setOdoIn("0");
                    setOdoOut("0");
                    if (!current) {
                      setDueDate(
                        documentDueDate(
                          client?.paymentTerms ||
                            String(
                              db.replica.preferences.paymentTerms || "Net 30",
                            ),
                          localDate(),
                        ),
                      );
                    }
                    const customer = client;
                    setItems((rows) =>
                      rows.map((row) => ({
                        ...changeLineCustomer(
                          db,
                          row,
                          client?.id || "",
                          client?.taxExempt
                            ? 0
                            : Number(db.replica.preferences.taxRate ?? 0),
                        ),
                        ...(pristineDefaultLabor.current &&
                        row.id === "new-1" &&
                        row.type === "Labor" &&
                        !row.name.trim()
                          ? {
                              ...documentLineTax(db, "Labor", client?.id || ""),
                              price: defaultLaborPrice(db, client?.id || ""),
                              cost:
                                defaultLaborPrice(db, client?.id || "") *
                                (1 -
                                  Number(
                                    db.replica.preferences.laborProfitMargin ||
                                      0,
                                  ) /
                                    100),
                            }
                          : {}),
                      })),
                    );
                    setTaxRate(
                      customer?.taxExempt
                        ? 0
                        : Number(db.replica.preferences.taxRate ?? 0),
                    );
                    setCouponCode("");
                    setDiscountRule({
                      type: "Percentage",
                      source: "Customer",
                      value: Number(customer?.discount || 0),
                    });
                  }}
                >
                  <option value="">{t("Select…")}</option>
                  {db.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("Select Vehicle")}>
                <select
                  name="vehicleId"
                  required
                  value={vehicleId}
                  onChange={(e) => {
                    setVehicleId(e.target.value);
                    setOdoUnit(
                      vehicleOdometerUnit(
                        db,
                        db.vehicles.find((row) => row.id === e.target.value),
                      ),
                    );
                    setInspectionIds([]);
                    setOdoIn(
                      String(
                        db.vehicles.find((row) => row.id === e.target.value)
                          ?.mileage || 0,
                      ),
                    );
                    setOdoOut("0");
                  }}
                >
                  <option value="">{t("Select…")}</option>
                  {db.vehicles
                    .filter((v) => v.customerId === customerId)
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate} · {v.make} {v.model}
                      </option>
                    ))}
                </select>
              </Field>
              {inspectionIds.length > 0 && (
                <p className="full-width">
                  {t("Linked inspections")} ·{" "}
                  {inspectionIds
                    .map(
                      (id) =>
                        db.replica.records.inspections.find(
                          (row) => row.id === id,
                        )?.number || id,
                    )
                    .join(", ")}
                </p>
              )}
              <div className="full-width">
                <Field label={t("Service title *")}>
                  <input
                    name="title"
                    required
                    defaultValue={draft?.values.fields.title ?? current?.title}
                  />
                </Field>
              </div>
            </div>
            <div className="editor-chip-row">
              <details>
                <summary className="button">{t("Inspect & Diagnose")}</summary>
                <div className="editor-link-menu">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void openRelated("/inspections/")}
                  >
                    {t("Vehicle Inspection")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void openRelated("/diagnose/")}
                  >
                    {t("Issues Found or Reported")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void openRelated("/labor-guides/")}
                  >
                    {t("Labor Guides")}
                  </button>
                </div>
              </details>
              <details>
                <summary className="button">{t("Integrations")}</summary>
                <div className="editor-link-menu">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void openRelated("/diagnose/")}
                  >
                    {t("AI Diagnose & Maintenance")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void openRelated("/labor-guides/", "Parts")}
                  >
                    {t("M1 Parts & Labor Guides")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void openRelated("/labor-guides/", "ProDemand")
                    }
                  >
                    {t("ProDemand")}
                  </button>
                </div>
              </details>
            </div>
            <div className="editor-section-heading">
              <h3>{t("Parts and Labor")}</h3>
              <div className="segmented">
                {["Detailed", "Compact", "Grouped"].map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={display === value ? "active" : ""}
                    onClick={() => setDisplay(value)}
                  >
                    {t(value)}
                  </button>
                ))}
              </div>
            </div>
            <div className="editor-catalog-buttons">
              <button
                className="button small"
                type="button"
                onClick={() => setColumnsOpen(true)}
              >
                {t("Edit Column Settings")}
              </button>
              {inventoryCreate && (
                <>
                  <button
                    className="button small"
                    type="button"
                    disabled={busy}
                    onClick={() => void openCatalogTool("part")}
                  >
                    {t("New part")}
                  </button>
                  <button
                    className="button small"
                    type="button"
                    disabled={busy}
                    onClick={() => void openCatalogTool("labor")}
                  >
                    {t("New labor")}
                  </button>
                  {hasAccess(session, "Accounting", "Create") && (
                    <button
                      className="button small"
                      type="button"
                      disabled={busy}
                      onClick={() => void openCatalogTool("order")}
                    >
                      {t("Order Parts")}
                    </button>
                  )}
                </>
              )}
              {[
                "Select from Inventory",
                "Select from Services",
                "Canned Jobs",
              ].map((value) => (
                <button
                  key={value}
                  className="button small"
                  type="button"
                  onClick={() => setCatalog(catalog === value ? "" : value)}
                >
                  {t(value)}
                </button>
              ))}
            </div>
            {catalog && (
              <div className="catalog-picker">
                {catalog === "Select from Inventory" && (
                  <>
                    <select
                      aria-label={t("Part")}
                      value={selectedPart}
                      onChange={(e) => setSelectedPart(e.target.value)}
                    >
                      <option value="">{t("Select…")}</option>
                      {selectableParts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} · {money(p.price)} ·{" "}
                          {db.parts.some((part) => part.id === p.id)
                            ? `${p.stock} ${t("in stock")}`
                            : t("Default catalog")}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="button"
                      disabled={!selectedPart}
                      onClick={() => addPart(selectedPart)}
                    >
                      {t("Add part")}
                    </button>
                  </>
                )}
                {catalog === "Select from Services" && (
                  <>
                    <select
                      aria-label={t("Labor service")}
                      value={selectedService}
                      onChange={(e) => setSelectedService(e.target.value)}
                    >
                      <option value="">{t("Select…")}</option>
                      {db.replica.records.services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {String(s.name)} · {money(Number(s.price))}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="button"
                      disabled={!selectedService}
                      onClick={() => addService(selectedService)}
                    >
                      {t("Add labor")}
                    </button>
                  </>
                )}
                {catalog === "Canned Jobs" && (
                  <>
                    <select
                      aria-label={t("Canned job")}
                      value={selectedPackage}
                      onChange={(e) => setSelectedPackage(e.target.value)}
                    >
                      <option value="">{t("Select…")}</option>
                      {db.replica.records.packages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {String(p.name)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="button"
                      disabled={!selectedPackage}
                      onClick={() => {
                        try {
                          const added = packageItems(
                            db,
                            selectedPackage,
                            customerId,
                            taxRate,
                          );
                          setItems((rows) => [
                            ...rows.filter(
                              (row) => row.name.trim() || row.partId,
                            ),
                            ...added,
                          ]);
                        } catch (error) {
                          setError((error as Error).message);
                        }
                      }}
                    >
                      {t("Add package")}
                    </button>
                  </>
                )}
              </div>
            )}
            <div className={`editor-items editor-${display.toLowerCase()}`}>
              {(display === "Grouped" ? ["Labor", "Part"] : ["All"]).map(
                (group) => (
                  <section key={group}>
                    {group !== "All" && <h4>{t(group)}</h4>}
                    {items
                      .filter((item) => group === "All" || item.type === group)
                      .map((item, index) => (
                        <div
                          key={item.id}
                          className={`editor-line ${styles.documentLine}`}
                        >
                          {columns.includes("type") && (
                            <label>
                              <span>{t("Type")}</span>
                              <select
                                value={item.type}
                                aria-label={t("Line type {number}", {
                                  number: index + 1,
                                })}
                                onChange={(e) =>
                                  updateItem(item.id, "type", e.target.value)
                                }
                              >
                                <option value="Labor">{t("Labor")}</option>
                                <option value="Part">{t("Part")}</option>
                              </select>
                            </label>
                          )}
                          <label
                            className={`line-description ${styles.lineName}`}
                          >
                            <span>{t("Item name")}</span>
                            <input
                              required
                              value={item.name}
                              aria-label={t("Line name {number}", {
                                number: index + 1,
                              })}
                              onChange={(e) =>
                                updateItem(item.id, "name", e.target.value)
                              }
                            />
                            {item.packageName && (
                              <small className="package-item-label">
                                {item.packageName} ·{" "}
                                {t("Package price allocated")}
                              </small>
                            )}
                          </label>
                          <label>
                            <span>
                              {t(item.type === "Labor" ? "Hours" : "Quantity")}
                            </span>
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              required
                              disabled={
                                item.type === "Labor" &&
                                item.pricingMode === "Fixed"
                              }
                              value={
                                item.type === "Labor"
                                  ? (item.hours ?? item.quantity)
                                  : item.quantity
                              }
                              aria-label={t("Line quantity {number}", {
                                number: index + 1,
                              })}
                              onChange={(e) =>
                                updateItem(
                                  item.id,
                                  item.type === "Labor" ? "hours" : "quantity",
                                  Number(e.target.value),
                                )
                              }
                            />
                          </label>
                          <label>
                            <span>
                              {t(
                                item.type === "Labor"
                                  ? item.pricingMode === "Fixed"
                                    ? "Fixed rate"
                                    : "Rate per hour"
                                  : "Price",
                              )}
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              required
                              value={item.price}
                              aria-label={t("Line price {number}", {
                                number: index + 1,
                              })}
                              onChange={(e) =>
                                updateItem(
                                  item.id,
                                  item.type === "Labor"
                                    ? item.pricingMode === "Fixed"
                                      ? "fixedRate"
                                      : "rate"
                                    : "price",
                                  Number(e.target.value),
                                )
                              }
                            />
                          </label>
                          {item.type === "Labor" && (
                            <label>
                              <span>
                                {t(
                                  item.pricingMode === "Fixed"
                                    ? "Rate per hour"
                                    : "Fixed rate",
                                )}
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={
                                  item.pricingMode === "Fixed"
                                    ? (item.rate ?? item.price)
                                    : (item.fixedRate ??
                                      item.quantity * item.price)
                                }
                                aria-label={t(
                                  item.pricingMode === "Fixed"
                                    ? "Line hourly rate {number}"
                                    : "Line fixed rate {number}",
                                  { number: index + 1 },
                                )}
                                onChange={(event) =>
                                  updateItem(
                                    item.id,
                                    item.pricingMode === "Fixed"
                                      ? "rate"
                                      : "fixedRate",
                                    Number(event.target.value),
                                  )
                                }
                              />
                            </label>
                          )}
                          {item.type === "Labor" && (
                            <label>
                              <span>{t("Labor type")}</span>
                              <select
                                value={item.pricingMode || "Hourly"}
                                aria-label={t("Labor pricing mode {number}", {
                                  number: index + 1,
                                })}
                                onChange={(event) =>
                                  updateItem(
                                    item.id,
                                    "pricingMode",
                                    event.target.value,
                                  )
                                }
                              >
                                <option value="Hourly">{t("Hourly")}</option>
                                <option value="Fixed">{t("Fixed rate")}</option>
                              </select>
                            </label>
                          )}
                          <label className={styles.lineDescription}>
                            <span>{t("Description")}</span>
                            <input
                              value={item.description ?? ""}
                              aria-label={t("Line description {number}", {
                                number: index + 1,
                              })}
                              onChange={(event) =>
                                updateItem(
                                  item.id,
                                  "description",
                                  event.target.value,
                                )
                              }
                            />
                          </label>
                          {display !== "Compact" &&
                            columns.includes("cost") && (
                              <label>
                                <span>{t("Cost")}</span>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={item.cost ?? 0}
                                  aria-label={t("Line cost {number}", {
                                    number: index + 1,
                                  })}
                                  onChange={(e) =>
                                    updateItem(
                                      item.id,
                                      "cost",
                                      Number(e.target.value),
                                    )
                                  }
                                />
                              </label>
                            )}
                          {columns.includes("unit") && (
                            <label>
                              <span>{t("Unit")}</span>
                              <input
                                value={item.unit || ""}
                                aria-label={t("Line unit {number}", {
                                  number: index + 1,
                                })}
                                onChange={(event) =>
                                  updateItem(
                                    item.id,
                                    "unit",
                                    event.target.value,
                                  )
                                }
                              />
                            </label>
                          )}
                          {columns.includes("taxable") && (
                            <label className="line-taxable">
                              <input
                                type="checkbox"
                                checked={item.taxable !== false}
                                onChange={(event) =>
                                  updateItem(
                                    item.id,
                                    "taxable",
                                    event.target.checked,
                                  )
                                }
                              />
                              {t("Taxable")}
                            </label>
                          )}
                          {columns.includes("taxRate") && (
                            <label>
                              <span>{t("Tax rate (%)")}</span>
                              <select
                                className={styles.taxSource}
                                aria-label={t("Line tax source {number}", {
                                  number: index + 1,
                                })}
                                value={item.taxRateSource || "Document"}
                                onChange={(event) =>
                                  updateItem(
                                    item.id,
                                    "taxRateSource",
                                    event.target.value,
                                  )
                                }
                              >
                                <option value="Document">
                                  {t("Document tax rate")}
                                </option>
                                <option value="Custom">
                                  {t("Custom tax rate")}
                                </option>
                              </select>
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="any"
                                disabled={
                                  item.taxable === false ||
                                  item.taxRateSource !== "Custom"
                                }
                                value={
                                  item.taxRateSource === "Custom"
                                    ? (item.customTaxRate ??
                                      item.taxRate ??
                                      taxRate)
                                    : taxRate
                                }
                                aria-label={t("Line tax rate {number}", {
                                  number: index + 1,
                                })}
                                onChange={(event) =>
                                  updateItem(
                                    item.id,
                                    "taxRate",
                                    Number(event.target.value),
                                  )
                                }
                              />
                            </label>
                          )}
                          {columns.includes("declined") && (
                            <label className="line-declined">
                              <input
                                type="checkbox"
                                checked={item.declined === true}
                                onChange={(event) =>
                                  updateItem(
                                    item.id,
                                    "declined",
                                    event.target.checked,
                                  )
                                }
                              />
                              {t("Declined by customer")}
                            </label>
                          )}
                          {inventoryCreate &&
                            (item.type === "Part"
                              ? !item.partId
                              : !db.replica.records.services.some(
                                  (service) => service.id === item.serviceId,
                                )) && (
                              <button
                                type="button"
                                className="button small line-save-inventory"
                                disabled={busy || !item.name.trim()}
                                onClick={() =>
                                  void openCatalogTool(
                                    item.type === "Labor"
                                      ? "save-labor"
                                      : "save-part",
                                    item.id,
                                  )
                                }
                              >
                                {t("Save to Inventory")}
                              </button>
                            )}
                          <strong>
                            {money(
                              item.declined ? 0 : item.price * item.quantity,
                            )}
                          </strong>
                          <button
                            type="button"
                            className="icon-button"
                            disabled={items.length === 1}
                            aria-label={t("Remove line {number}", {
                              number: index + 1,
                            })}
                            onClick={() =>
                              setItems(items.filter((i) => i.id !== item.id))
                            }
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))}
                  </section>
                ),
              )}
            </div>
            <button
              className="button small"
              type="button"
              onClick={() =>
                setItems([
                  ...items,
                  {
                    id: crypto.randomUUID(),
                    name: "",
                    type: "Labor",
                    quantity: 1,
                    price: defaultLaborPrice(db, customerId),
                    pricingMode: db.replica.preferences.laborRateFixed
                      ? "Fixed"
                      : "Hourly",
                    ...documentLineTax(db, "Labor", customerId),
                    taxRate: db.replica.preferences.useIndividualTaxRates
                      ? defaultItemTax(db, "Labor", customerId)
                      : taxRate,
                    cost:
                      defaultLaborPrice(db, customerId) *
                      (1 -
                        Number(db.replica.preferences.laborProfitMargin || 0) /
                          100),
                  },
                ])
              }
            >
              <Plus size={15} />
              {t("Add line item")}
            </button>
            <div className="form-grid editor-extra-fields">
              <Field label={`${t("ODO in")} (${t(odoUnit)})`}>
                <input
                  name="odoIn"
                  type="number"
                  min="0"
                  value={odoIn}
                  onChange={(event) => setOdoIn(event.target.value)}
                />
              </Field>
              <Field label={`${t("ODO out")} (${t(odoUnit)})`}>
                <input
                  name="odoOut"
                  type="number"
                  min="0"
                  value={odoOut}
                  onChange={(event) => setOdoOut(event.target.value)}
                />
              </Field>
              <Field label={t("Labels")}>
                <input
                  name="labels"
                  defaultValue={draft?.values.fields.labels ?? current?.labels}
                  list="document-labels"
                />
                <datalist id="document-labels">
                  {db.replica.records.labels.map((label) => (
                    <option key={label.id}>{String(label.name)}</option>
                  ))}
                </datalist>
              </Field>
              <Field label={t("Customer Signature")}>
                <input
                  name="signature"
                  required={
                    current?.signatureRequired ??
                    (kind !== "WorkOrder" &&
                      db.replica.preferences.requireSignature === true)
                  }
                  defaultValue={
                    draft?.values.fields.signature ?? current?.signature
                  }
                  placeholder={t("Type customer name")}
                />
              </Field>
              <div className="full-width">
                <Field label={t("Notes")}>
                  <textarea
                    name="notes"
                    rows={3}
                    defaultValue={draft?.values.fields.notes ?? current?.notes}
                  />
                </Field>
              </div>
            </div>
          </div>
          <aside className="document-editor-summary">
            <div className="editor-company">
              <strong>{db.settings.name}</strong>
              <small>{db.settings.phone}</small>
              <small>{db.settings.address}</small>
            </div>
            <Field label={t("Due date")}>
              <input
                name="dueAt"
                type="date"
                required
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </Field>
            {kind === "WorkOrder" ? (
              <>
                <Field label={t("Job Status")}>
                  <select
                    name="status"
                    defaultValue={
                      draft?.values.fields.status ??
                      current?.status ??
                      "Scheduled"
                    }
                  >
                    {workOrderStatuses(db).map((status) => (
                      <option key={status} value={status}>
                        {t(status)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Technician")}>
                  <select
                    name="technician"
                    defaultValue={
                      draft?.values.fields.technician ??
                      (current as WorkOrder)?.technician ??
                      ""
                    }
                  >
                    <option value="">{t("Unassigned")}</option>
                    {db.replica.records.employees.map((e) => (
                      <option key={e.id} value={String(e.name)}>
                        {String(e.name)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Priority")}>
                  <select
                    name="priority"
                    defaultValue={
                      draft?.values.fields.priority ??
                      (current as WorkOrder)?.priority ??
                      "Normal"
                    }
                  >
                    <option value="Normal">{t("Normal")}</option>
                    <option value="High">{t("High")}</option>
                  </select>
                </Field>
              </>
            ) : kind === "Estimate" ? (
              <Field label={t("Status")}>
                <select
                  name="status"
                  defaultValue={
                    draft?.values.fields.status ?? current?.status ?? "Draft"
                  }
                >
                  {["Draft", "Sent", "Approved"].map((status) => (
                    <option key={status} value={status}>
                      {t(status)}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            <dl>
              <div>
                <dt>{t("Subtotal")}</dt>
                <dd>{money(subtotal)}</dd>
              </div>
              <div>
                <dt>{t("Profit from parts / labor")}</dt>
                <dd>{money(profit)}</dd>
              </div>
            </dl>
            <Field label={t("Tax rate (%)")}>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={taxRate}
                onChange={(event) => {
                  const rate = Number(event.target.value);
                  setItems((rows) => changeDocumentTax(rows, taxRate, rate));
                  setTaxRate(rate);
                }}
              />
            </Field>
            <Field label={t("Discount type")}>
              <select
                value={discountRule.type}
                onChange={(event) => {
                  setCouponCode("");
                  setDiscountRule({
                    type: event.target.value as DiscountRule["type"],
                    value: 0,
                    source: "Manual",
                  });
                }}
              >
                <option value="Fixed">{t("Fixed amount")}</option>
                <option value="Percentage">{t("Percentage")}</option>
              </select>
            </Field>
            <Field
              label={t(
                discountRule.type === "Percentage"
                  ? "Discount (%)"
                  : "Discount amount",
              )}
            >
              <input
                type="number"
                min="0"
                max={discountRule.type === "Percentage" ? 100 : undefined}
                step="any"
                value={discountRule.value}
                onChange={(event) => {
                  setCouponCode("");
                  setDiscountRule({
                    ...discountRule,
                    source: "Manual",
                    value: Number(event.target.value),
                  });
                }}
              />
            </Field>
            {!discountValid && (
              <p className="form-error" role="alert">
                {t("Choose a valid discount type and value.")}
              </p>
            )}
            <p className="discount-summary">
              {t("Calculated discount")} · {money(discount)}
            </p>
            <Field label={t("Discount coupon")}>
              <select
                value={
                  db.replica.records.coupons.find(
                    (row) => row.code === couponCode,
                  )?.id || ""
                }
                onChange={(e) => {
                  const coupon = db.replica.records.coupons.find(
                    (c) => c.id === e.target.value,
                  );
                  setCouponCode(String(coupon?.code || ""));
                  setDiscountRule(
                    coupon
                      ? {
                          type:
                            coupon.type === "Percentage"
                              ? "Percentage"
                              : "Fixed",
                          value: Number(coupon.value),
                          source: "Coupon",
                        }
                      : { type: "Fixed", value: 0, source: "Manual" },
                  );
                }}
              >
                <option value="">{t("Select…")}</option>
                {db.replica.records.coupons
                  .filter(
                    (c) =>
                      c.active &&
                      (!c.expiresAt || String(c.expiresAt) >= localDate()) &&
                      (!Number(c.maxUsage) ||
                        Number(c.used || 0) < Number(c.maxUsage) ||
                        c.code === couponCode),
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {String(c.code)} · {String(c.name)}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label={t("Other charges")}>
              <input
                type="number"
                min="0"
                step="any"
                value={other}
                onChange={(e) => setOther(Number(e.target.value))}
              />
            </Field>
            <Field label={t("Template")}>
              <select
                name="templateId"
                defaultValue={
                  draft?.values.fields.templateId ?? current?.templateId ?? ""
                }
              >
                <option value="">{t("Default")}</option>
                {current?.templateId &&
                  !db.replica.records.templates.some(
                    (template) => template.id === current.templateId,
                  ) && (
                    <option value={current.templateId}>
                      {current.templateSnapshot?.name || t("Deleted template")}
                    </option>
                  )}
                {db.replica.records.templates
                  .filter(
                    (template) =>
                      template.id === current?.templateId ||
                      ((template.channel || "Document") === "Document" &&
                        template.type === label),
                  )
                  .map((template) => (
                    <option key={template.id} value={template.id}>
                      {String(template.name)}
                    </option>
                  ))}
              </select>
            </Field>
            {answers.length > 0 && (
              <fieldset className="document-disclosures">
                <legend>{t("Custom disclosures")}</legend>
                {answers.map((field) => (
                  <Field key={field.id} label={field.label}>
                    {field.type === "Checkbox" ? (
                      <input
                        type="checkbox"
                        required={field.required}
                        checked={field.value === true}
                        onChange={(event) =>
                          setAnswers(
                            answers.map((row) =>
                              row.id === field.id
                                ? { ...row, value: event.target.checked }
                                : row,
                            ),
                          )
                        }
                      />
                    ) : (
                      <input
                        required={field.required}
                        value={String(field.value)}
                        onChange={(event) =>
                          setAnswers(
                            answers.map((row) =>
                              row.id === field.id
                                ? { ...row, value: event.target.value }
                                : row,
                            ),
                          )
                        }
                      />
                    )}
                  </Field>
                ))}
              </fieldset>
            )}
            <dl className="editor-totals">
              <div>
                <dt>{t("Total")}</dt>
                <dd>{money(total)}</dd>
              </div>
              <div>
                <dt>{t("Payments / deposits")}</dt>
                <dd>{money(paid)}</dd>
              </div>
              <div>
                <dt>{t("Balance due")}</dt>
                <dd>{money(total - paid)}</dd>
              </div>
            </dl>
          </aside>
        </div>
        {error && (
          <p className="form-error editor-error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="dialog-footer">
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await saveDraft();
                notify("Document draft saved.");
              } catch (error) {
                setError((error as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t("Save draft")}
          </button>
          <button
            type="button"
            className="button"
            onClick={() => setModal(null)}
          >
            {t("Cancel")}
          </button>
          {id &&
            kind === "Estimate" &&
            !hasAppointmentInvoice &&
            hasAccess(session, "Invoices", "Create") && (
              <button
                type="submit"
                name="documentAction"
                value="convert"
                className="button"
                disabled={busy}
              >
                {t("Save & Convert to invoice")}
              </button>
            )}
          <button type="submit" className="button primary" disabled={busy}>
            <Save size={16} />
            {t(busy ? "Saving…" : "Save & Preview")}
          </button>
        </div>
      </form>
      {catalogDialog && (
        <DocumentCatalogDialog
          kind={catalogDialog.kind}
          line={items.find((item) => item.id === catalogDialog.lineId)}
          customerId={customerId}
          onClose={() => setCatalogDialog(undefined)}
          onSaved={useCatalogRecord}
        />
      )}
      {procurementDraftId && (
        <ProcurementDialog
          workOrderId={kind === "WorkOrder" ? id : undefined}
          draftId={procurementDraftId}
          onClose={() => setProcurementDraftId("")}
          onComplete={usePurchaseOrders}
        />
      )}
      {columnsOpen && (
        <DocumentColumnSettings
          columns={columns}
          onClose={() => setColumnsOpen(false)}
          onSaved={setColumns}
        />
      )}
      {recoveryId && recoveryValues && (
        <DocumentRecovery
          draftId={recoveryId}
          kind={kind}
          values={recoveryValues}
          onClose={() => setRecoveryId("")}
          onRecovered={(next) => {
            router.replace(draftEditorUrl(next));
            setModal({
              type: "document",
              kind: next.kind,
              id: next.documentId,
              draft: next,
            });
          }}
        />
      )}
    </Dialog>
  );
}
