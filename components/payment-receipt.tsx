"use client";
import { useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import type { PaymentReceipt as Receipt } from "@/lib/payment-receipts";
import type { ExportReport } from "@/lib/report-export";
import { DocumentPreview } from "./template-preview";
import { Dialog } from "./ui";
import { useI18n } from "./i18n-provider";

interface ReceiptResponse {
  receipt: Receipt;
  export: ExportReport;
}
export function PaymentReceipt({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { data, error: loadError } = useSWR<ReceiptResponse>(
    `/payment-receipts/${id}`,
    (path: string) => api<ReceiptResponse>(path),
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Dialog title="Payment receipt" wide onClose={onClose}>
      <div className="dialog-body receipt-preview">
        {(error || loadError) && (
          <p role="alert" className="form-error">
            {t(error || loadError.message)}
          </p>
        )}
        {data ? (
          <>
            <p>
              {data.receipt.number} · {data.receipt.customer.name}
            </p>
            <DocumentPreview
              target={{
                kind: "Payment",
                id: data.receipt.id,
                formType: "Payment Receipt",
              }}
              controls
            />
          </>
        ) : (
          !loadError && <p role="status">{t("Loading…")}</p>
        )}
      </div>
      <div className="dialog-footer">
        <button className="button" onClick={onClose}>
          {t("Close")}
        </button>
        <button
          className="button primary"
          disabled={busy || !data}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              const latest = await api<ReceiptResponse>(
                `/payment-receipts/${id}`,
              );
              const { downloadPdf } = await import("@/lib/report-export");
              await downloadPdf(latest.export, latest.receipt.number);
            } catch (error) {
              setError((error as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {t(busy ? "Preparing PDF…" : "Download receipt PDF")}
        </button>
      </div>
    </Dialog>
  );
}
export function PaymentReceiptButton({ id }: { id: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="button small"
        type="button"
        onClick={() => setOpen(true)}
      >
        {t("Payment receipt")}
      </button>
      {open && <PaymentReceipt id={id} onClose={() => setOpen(false)} />}
    </>
  );
}
