import { HttpResponse } from "msw";
import { mockHttp as http } from "./http";
import { getDatabase, saveDatabase } from "./database";

const providers = [
  "Stripe",
  "Square",
  "PayPal",
  "360Payments",
  "Helcim",
  "Wisetack",
  "QuickBooks",
  "PartsTech",
  "Nexpart",
  "ProDemand",
  "CarMD",
];

export const integrationHandlers = [
  http.post("*/api/v1/tax-setup", async ({ request }) => {
    const db = getDatabase();
    const body = (await request.json()) as {
      rows: import("@/lib/replica").DemoRecord[];
      partsTaxable: boolean;
      laborTaxable: boolean;
    };
    if (
      !Array.isArray(body.rows) ||
      body.rows.length > Math.max(3, db.replica.records.taxes.length) ||
      body.rows.some(
        (row) =>
          !row ||
          typeof row.name !== "string" ||
          !row.name.trim() ||
          typeof row.rate !== "number" ||
          !Number.isFinite(row.rate) ||
          row.rate < 0 ||
          row.rate > 100 ||
          typeof row.active !== "boolean" ||
          typeof row.parts !== "boolean" ||
          typeof row.labor !== "boolean",
      ) ||
      new Set(body.rows.map((row) => row.id)).size !== body.rows.length
    )
      return HttpResponse.json(
        { message: "Enter valid tax names and rates." },
        { status: 422 },
      );
    db.replica.records.taxes = body.rows.map((row) => ({
      ...row,
      name: String(row.name).trim(),
    }));
    db.replica.preferences.useIndividualTaxRates = true;
    db.replica.preferences.partsTaxable = body.partsTaxable === true;
    db.replica.preferences.laborTaxable = body.laborTaxable === true;
    db.replica.preferences.taxRate = body.rows
      .filter((row) => row.active)
      .reduce((sum, row) => sum + Number(row.rate), 0);
    saveDatabase(db);
    return HttpResponse.json(body);
  }),
  http.post(
    "*/api/v1/integration-setup/:provider",
    async ({ params, request }) => {
      const provider = String(params.provider);
      if (!providers.includes(provider))
        return HttpResponse.json(
          { message: "Provider not found." },
          { status: 404 },
        );
      const body = (await request.json()) as {
        action: string;
        values: Record<string, string>;
        scopes: string[];
      };
      if (
        !["save", "test", "connect"].includes(body.action) ||
        !body.values ||
        !Object.values(body.values).every(
          (value) => typeof value === "string" && value.trim(),
        ) ||
        !Array.isArray(body.scopes) ||
        body.scopes.some(
          (scope) =>
            !["Clients", "Parts", "Services", "Invoices", "Payments"].includes(
              scope,
            ),
        )
      )
        return HttpResponse.json(
          { message: "Complete all required fields." },
          { status: 422 },
        );
      const db = getDatabase();
      db.replica.preferences[`integrationConfig.${provider}`] = JSON.stringify({
        ...body.values,
        environment: "Sandbox",
      });
      db.replica.preferences[`integrationScopes.${provider}`] = JSON.stringify(
        body.scopes,
      );
      if (body.action === "connect")
        db.replica.preferences[`integration.${provider}`] = true;
      db.replica.preferences[`integrationTest.${provider}`] =
        body.action === "test"
          ? new Date().toISOString()
          : String(db.replica.preferences[`integrationTest.${provider}`] || "");
      saveDatabase(db);
      return HttpResponse.json({
        provider,
        status: body.action === "connect" ? "Mock connected" : "Test passed",
      });
    },
  ),
];
