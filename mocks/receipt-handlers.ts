import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase } from "./database";
import { findPaymentReceipt, receiptPdfData } from "@/lib/payment-receipts";
export const receiptHandlers = [
  http.get("*/api/v1/payment-receipts/:id", ({ params }) => {
    const db = getDatabase(),
      receipt = findPaymentReceipt(db, String(params.id));
    if (!receipt)
      return HttpResponse.json(
        { message: "Payment receipt not found." },
        { status: 404 },
      );
    return HttpResponse.json({
      receipt,
      export: receiptPdfData(db, receipt.id),
    });
  }),
];
