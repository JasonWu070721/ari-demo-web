import { addActivity } from "@/lib/activity";
import { localDate } from "@/lib/format";
import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";

export const portalHandlers = [
  http.post(
    "*/api/v1/client-portal/:id/review",
    async ({ params, request }) => {
      const db = getDatabase();
      const body = (await request.json()) as {
        kind: string;
        customerId: string;
        rating: number;
        comment: string;
        requestId: string;
      };
      const document =
        body.kind === "Inspection"
          ? db.replica.records.inspections.find((row) => row.id === params.id)
          : db.invoices.find(
              (row) => row.id === params.id && row.kind === body.kind,
            );
      if (!document || document.customerId !== body.customerId)
        return HttpResponse.json(
          { message: "Record not found." },
          { status: 404 },
        );
      if (db.replica.preferences[`reviewShow${body.kind}`] === false)
        return HttpResponse.json(
          { message: "Reviews are disabled for this document." },
          { status: 422 },
        );
      if (
        !body.requestId ||
        !Number.isInteger(body.rating) ||
        body.rating < 1 ||
        body.rating > 5 ||
        !body.comment?.trim()
      )
        return HttpResponse.json(
          { message: "Choose a rating and enter a comment." },
          { status: 422 },
        );
      const previous = db.replica.records.reviews.find(
        (row) =>
          row.customerId === body.customerId &&
          (row.documentId === params.id || row.invoiceId === params.id),
      );
      if (previous)
        return previous.requestId === body.requestId
          ? HttpResponse.json(previous)
          : HttpResponse.json(
              {
                message:
                  "A review has already been submitted for this document.",
              },
              { status: 409 },
            );
      const review = {
        id: `review-${crypto.randomUUID()}`,
        createdAt: new Date().toISOString(),
        date: localDate(),
        customerId: body.customerId,
        invoiceId: body.kind === "Invoice" ? String(params.id) : "",
        documentId: String(params.id),
        documentKind: body.kind,
        documentNumber: String(document.number || ""),
        rating: body.rating,
        comment: body.comment.trim(),
        technician: String(
          (document as unknown as Record<string, unknown>).technician || "",
        ),
        public: true,
        requestId: body.requestId,
      };
      db.replica.records.reviews.unshift(review);
      addActivity(db, {
        scope: "Client",
        user: db.customers.find((row) => row.id === body.customerId)?.name,
        action: "已提交維修評價",
        resource: "Reviews",
        referenceId: review.id,
        details: body.comment.trim(),
      });
      saveDatabase(db);
      return HttpResponse.json(review, { status: 201 });
    },
  ),

  http.post(
    "*/api/v1/client-portal/:id/approve",
    async ({ params, request }) => {
      const db = getDatabase();
      const body = (await request.json()) as {
        customerId: string;
        signature: string;
      };
      const invoice = db.invoices.find(
        (row) =>
          row.id === params.id &&
          row.customerId === body.customerId &&
          row.kind === "Estimate",
      );
      if (!invoice)
        return HttpResponse.json(
          { message: "Record not found." },
          { status: 404 },
        );
      if (!body.signature?.trim())
        return HttpResponse.json(
          { message: "A customer signature is required." },
          { status: 422 },
        );
      invoice.status = "Approved";
      invoice.signature = body.signature.trim();
      addActivity(db, {
        scope: "Client",
        user: db.customers.find((row) => row.id === body.customerId)?.name,
        action: "已簽署並確認估價單",
        resource: "Estimates",
        referenceId: invoice.id,
      });
      saveDatabase(db);
      return HttpResponse.json(invoice);
    },
  ),
  http.post("*/api/v1/client-portal/messages", async ({ request }) => {
    const db = getDatabase();
    const body = (await request.json()) as {
      customerId: string;
      message: string;
    };
    if (
      !body.message?.trim() ||
      !db.customers.some((row) => row.id === body.customerId)
    )
      return HttpResponse.json(
        { message: "Complete all required fields." },
        { status: 422 },
      );
    let chat = db.replica.records.chats.find(
      (row) => row.customerId === body.customerId,
    );
    const now = new Date().toISOString();
    if (!chat) {
      chat = {
        id: `chat-${crypto.randomUUID()}`,
        createdAt: now,
        customerId: body.customerId,
        subject: "車主維修諮詢",
        status: "Open",
      };
      db.replica.records.chats.unshift(chat);
    }
    const message = {
      id: `message-${crypto.randomUUID()}`,
      createdAt: now,
      chatId: chat.id,
      direction: "Incoming",
      body: body.message.trim(),
      sender: "Customer",
      message: body.message.trim(),
      status: "Unread",
    };
    db.replica.records.messages.push(message);
    addActivity(db, {
      scope: "Client",
      user: db.customers.find((row) => row.id === body.customerId)?.name,
      action: "已傳送客戶入口訊息",
      resource: "Portal Chats",
      referenceId: chat.id,
      details: body.message.trim(),
    });
    chat.lastMessage = message.body;
    saveDatabase(db);
    return HttpResponse.json(message, { status: 201 });
  }),
];
