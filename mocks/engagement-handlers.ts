import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { recordLeadEvent, type LeadEventKind } from "@/lib/leads";
import { addActivity } from "@/lib/activity";
import { enqueueReviewInvitation } from "@/lib/notifications";
import { requestActor } from "./access";
import { validBookingDate } from "@/lib/booking";
import { dateOnly, localDate, shiftDate } from "@/lib/format";
const fail = (message: string, status = 422) =>
  HttpResponse.json({ message }, { status });
export const engagementHandlers = [
  http.post("*/api/v1/activity/comments", async ({ request }) => {
    const body = (await request.json()) as {
      text?: string;
      requestId?: string;
    };
    if (
      typeof body.text !== "string" ||
      !body.text.trim() ||
      body.text.length > 4000 ||
      typeof body.requestId !== "string" ||
      !body.requestId.trim() ||
      body.requestId.length > 200
    )
      return fail("Enter a comment of up to 4000 characters.");
    const db = getDatabase();
    const actor = requestActor()!;
    const previous = db.replica.records.activity.find(
      (row) =>
        row.commentRequestId === body.requestId && row.userId === actor.userId,
    );
    if (previous)
      return previous.details === body.text.trim()
        ? HttpResponse.json(previous)
        : fail(
            "This request ID has already been used for different changes.",
            409,
          );
    const row = addActivity(db, {
      user: actor.name,
      role: actor.role,
      action: "Team comment",
      resource: "Activity",
      details: body.text.trim(),
    });
    Object.assign(row, {
      commentRequestId: body.requestId,
      userId: actor.userId,
    });
    saveDatabase(db);
    return HttpResponse.json(row, { status: 201 });
  }),
  http.post("*/api/v1/leads/events", async ({ request }) => {
    const body = (await request.json()) as {
      requestId: string;
      kind: LeadEventKind;
    };
    const db = getDatabase();
    if (!db.replica.preferences.publicListing)
      return fail("This shop listing is currently hidden.");
    if (
      !["View", "Click", "Directions"].includes(body.kind) ||
      typeof body.requestId !== "string" ||
      !body.requestId ||
      body.requestId.length > 100
    )
      return fail("Choose valid options.");
    recordLeadEvent(db, {
      id: body.requestId,
      kind: body.kind,
      date: new Date().toISOString(),
      source: "ARI Shops",
    });
    saveDatabase(db);
    return HttpResponse.json({ recorded: true });
  }),
  http.get("*/api/v1/leads/metrics", ({ request }) => {
    const db = getDatabase();
    const query = new URL(request.url).searchParams;
    const from = query.get("from") || shiftDate(localDate(), -29),
      to = query.get("to") || localDate();
    if (!validBookingDate(from) || !validBookingDate(to) || from > to)
      return fail("Choose a valid date range.");
    const rows = (db.replica.leadEvents || []).filter(
      (row) => dateOnly(row.date) >= from && dateOnly(row.date) <= to,
    );
    const kinds: LeadEventKind[] = [
      "View",
      "Click",
      "Directions",
      "Appointment",
    ];
    const totals = Object.fromEntries(
      kinds.map((kind) => [
        kind,
        rows.filter((row) => row.kind === kind).length,
      ]),
    );
    const buckets = [...new Set(rows.map((row) => dateOnly(row.date)))].sort();
    return HttpResponse.json({
      totals,
      conversion: totals.View ? (totals.Appointment / totals.View) * 100 : 0,
      series: buckets.map((date) => ({
        date,
        ...Object.fromEntries(
          kinds.map((kind) => [
            kind,
            rows.filter(
              (row) => dateOnly(row.date) === date && row.kind === kind,
            ).length,
          ]),
        ),
      })),
    });
  }),
  http.post("*/api/v1/reviews/request", async ({ request }) => {
    const body = (await request.json()) as {
      documentId: string;
      kind: string;
      channel: string;
      requestId: string;
    };
    const db = getDatabase();
    const document =
      body.kind === "Inspection"
        ? db.replica.records.inspections.find(
            (row) => row.id === body.documentId,
          )
        : db.invoices.find(
            (row) => row.id === body.documentId && row.kind === body.kind,
          );
    if (
      !document ||
      !["Invoice", "Estimate", "Inspection"].includes(body.kind) ||
      !["Email", "SMS"].includes(body.channel) ||
      !body.requestId
    )
      return fail("Choose a document and delivery channel.");
    if (db.replica.preferences[`reviewShow${body.kind}`] === false)
      return fail("Reviews are disabled for this document.");
    const row = enqueueReviewInvitation(db, {
      id: document.id,
      kind: body.kind as "Invoice" | "Estimate" | "Inspection",
      channel: body.channel as "Email" | "SMS",
      requestId: body.requestId,
      origin: new URL(request.url).origin,
    });
    addActivity(db, {
      user: requestActor()?.name,
      action: "已模擬寄送評價邀請",
      resource: "Reviews",
      referenceId: document.id,
    });
    saveDatabase(db);
    return HttpResponse.json(row);
  }),
  http.get("*/api/v1/activity/sessions", ({ request }) => {
    const db = getDatabase();
    const token = request.headers.get("x-demo-session");
    return HttpResponse.json(
      (db.replica.sessions || [])
        .map((row) => ({
          id: row.id,
          userId: row.userId,
          role:
            db.replica.records.roles.find(
              (role) =>
                role.id ===
                db.replica.records.users.find((user) => user.id === row.userId)
                  ?.roleId,
            )?.name || "—",
          activityOn: row.activityOn || "Web",
          name:
            db.replica.records.users.find((user) => user.id === row.userId)
              ?.name || "已移除的使用者",
          createdAt: row.createdAt,
          lastActiveAt: row.lastActiveAt,
          endedAt: row.endedAt,
          endedBy: row.endedBy,
          current: row.token === token,
        }))
        .reverse(),
    );
  }),
  http.post("*/api/v1/activity/sessions/:id/logout", ({ params }) => {
    const db = getDatabase();
    const row = db.replica.sessions?.find((row) => row.id === params.id);
    if (!row) return fail("Record not found.", 404);
    if (!row.endedAt) {
      row.endedAt = new Date().toISOString();
      row.endedBy = requestActor()?.name || db.settings.owner;
      addActivity(db, {
        user: requestActor()?.name,
        action: "已登出使用者工作階段",
        resource: "Users",
        details: String(
          db.replica.records.users.find((user) => user.id === row.userId)
            ?.name || row.userId,
        ),
      });
      saveDatabase(db);
    }
    return HttpResponse.json({ signedOut: true });
  }),
];
