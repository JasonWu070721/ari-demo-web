import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";
import { localDate } from "@/lib/format";

const fail = (message: string) =>
  HttpResponse.json({ message }, { status: 422 });
export const settingsHandlers = [
  http.post("*/api/v1/email/setup", async ({ request }) => {
    const body = (await request.json()) as {
      smtpHost: string;
      smtpPort: number;
      smtpEmail: string;
      password: string;
      test: boolean;
    };
    const db = getDatabase();
    if (
      !body.smtpHost?.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.smtpEmail || "") ||
      !Number.isInteger(body.smtpPort) ||
      body.smtpPort < 1 ||
      body.smtpPort > 65535 ||
      (!body.password && !db.replica.preferences.smtpPasswordSet)
    )
      return fail("Complete SMTP host, port, sender and a mock password.");
    Object.assign(db.replica.preferences, {
      smtpHost: body.smtpHost.trim(),
      smtpPort: body.smtpPort,
      smtpEmail: body.smtpEmail.trim(),
      smtpPasswordSet: true,
      smtpConnected: body.test === true,
      smtpVerifiedAt: body.test ? new Date().toISOString() : "",
    });
    saveDatabase(db);
    return HttpResponse.json({
      connected: body.test === true,
      passwordMasked: "••••••••",
    });
  }),
  http.post("*/api/v1/email/disconnect", () => {
    const db = getDatabase();
    Object.assign(db.replica.preferences, {
      smtpConnected: false,
      smtpPasswordSet: false,
      smtpVerifiedAt: "",
    });
    saveDatabase(db);
    return HttpResponse.json({ disconnected: true });
  }),
  http.post("*/api/v1/account/subscription", async ({ request }) => {
    const body = (await request.json()) as { plan: string; cycle: string };
    if (
      !["Free", "Pro", "Pro Plus"].includes(body.plan) ||
      !["Monthly", "Yearly"].includes(body.cycle)
    )
      return fail("Choose valid options.");
    const db = getDatabase();
    Object.assign(db.replica.preferences, {
      plan: body.plan,
      billingCycle: body.cycle,
      subscriptionStartedAt: localDate(),
      accountStatus: "Active",
      chargeType: "Demo subscription",
    });
    saveDatabase(db);
    return HttpResponse.json(db.replica.preferences);
  }),
  http.post("*/api/v1/account/credits", async ({ request }) => {
    const body = (await request.json()) as {
      amount: number;
      requestId: string;
    };
    if (![25, 100, 250].includes(body.amount) || !body.requestId)
      return fail("Choose a mock credit package.");
    const db = getDatabase();
    const entries = JSON.parse(
      String(db.replica.preferences.creditHistory || "[]"),
    ) as { id: string; amount: number; date: string; source: string }[];
    if (entries.some((row) => row.id === body.requestId))
      return HttpResponse.json({
        balance: Number(db.replica.preferences.diagnosticCredits || 0),
      });
    entries.unshift({
      id: body.requestId,
      amount: body.amount,
      date: new Date().toISOString(),
      source: "模擬購買診斷點數",
    });
    db.replica.preferences.creditHistory = JSON.stringify(entries);
    db.replica.preferences.diagnosticCredits =
      Number(db.replica.preferences.diagnosticCredits ?? 25) + body.amount;
    saveDatabase(db);
    return HttpResponse.json({
      balance: db.replica.preferences.diagnosticCredits,
    });
  }),
];
