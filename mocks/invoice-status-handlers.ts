import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { requestActor } from "./access";
import { setInvoiceStatus } from "@/lib/invoice-status";
import { addActivity } from "@/lib/activity";

export const invoiceStatusHandlers = [
  http.post("*/api/v1/invoices/:id/status", async ({ params, request }) => {
    const db = getDatabase(),
      invoice = db.invoices.find((invoice) => invoice.id === params.id);
    if (!invoice || invoice.kind !== "Invoice")
      return HttpResponse.json(
        { message: "Invoice not found." },
        { status: 404 },
      );
    const body = (await request.json()) as {
      status: string;
      expectedVersion: number;
      requestId: string;
    };
    const requests = String(
      (invoice as unknown as Record<string, unknown>).statusRequests || "",
    ).split("|");
    if (body.requestId && requests.includes(body.requestId))
      return HttpResponse.json(invoice);
    if (body.expectedVersion !== Number(invoice.version || 1))
      return HttpResponse.json(
        {
          message:
            "This record has changed. Reopen it to load the latest version.",
        },
        { status: 409 },
      );
    try {
      setInvoiceStatus(db, invoice, body.status, requestActor()?.name);
      (invoice as unknown as Record<string, unknown>).statusRequests = [
        ...requests.filter(Boolean),
        body.requestId,
      ]
        .filter(Boolean)
        .join("|");
      addActivity(db, {
        action: "帳單狀態已更新",
        resource: "Invoices",
        user: requestActor()?.name,
        role: requestActor()?.role,
        referenceId: invoice.id,
        referenceKind: "invoice",
        details: `${invoice.number} · ${body.status}`,
      });
      saveDatabase(db);
      return HttpResponse.json(invoice);
    } catch (error) {
      return HttpResponse.json(
        {
          message:
            error instanceof Error ? error.message : "Choose a valid status.",
        },
        { status: 422 },
      );
    }
  }),
];
