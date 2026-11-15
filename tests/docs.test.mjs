import assert from "node:assert/strict";
import { readdir, readFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docs = path.join(root, "docs");

async function markdownFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return markdownFiles(fullPath);
      return entry.name.endsWith(".md") ? [fullPath] : [];
    }),
  );
  return files.flat();
}

test("documentation index links every project document", async () => {
  const index = await readFile(path.join(docs, "README.md"), "utf8");
  const files = await markdownFiles(docs);
  assert.ok(files.length >= 2);
  for (const file of files) {
    const relative = path.relative(docs, file).split(path.sep).join("/");
    assert.ok(
      index.includes(`](${relative})`),
      `Missing index entry ${relative}`,
    );
  }
});

test("documentation local file links resolve", async () => {
  const files = [
    ...(await markdownFiles(docs)),
    path.join(root, "README.md"),
    path.join(root, "AGENTS.md"),
  ];
  for (const file of files) {
    const content = await readFile(file, "utf8");
    for (const match of content.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
      const target = match[1].replace(/^<|>$/g, "").split("#")[0];
      if (!target || /^[a-z]+:/i.test(target)) continue;
      const resolved = path.resolve(
        path.dirname(file),
        decodeURIComponent(target),
      );
      await assert.doesNotReject(
        access(resolved),
        `${path.relative(root, file)} links missing ${target}`,
      );
    }
  }
});

test("API route documentation covers current MSW handlers", async () => {
  const catalog = await readFile(path.join(docs, "api-routes.md"), "utf8");
  const files = (await readdir(path.join(root, "mocks"))).filter((file) =>
    file.endsWith("handlers.ts"),
  );
  for (const file of files) {
    const content = await readFile(path.join(root, "mocks", file), "utf8");
    const source = ts.createSourceFile(
      file,
      content,
      ts.ScriptTarget.Latest,
      true,
    );
    const base = content.match(/const base = "([^"]+)"/)?.[1] || "";
    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.expression.getText(source) === "http"
      ) {
        const method = node.expression.name.text.toUpperCase();
        const argument = node.arguments[0];
        const value =
          ts.isIdentifier(argument) && argument.text === "base"
            ? base
            : argument.getText(source).slice(1, -1);
        const route = value
          .replace("${base}", base)
          .replace(/^\*\/api\/v1/, "");
        const routes = route.includes("${resource ===")
          ? [
              "/customers",
              "/vehicles",
              "/work-orders",
              "/invoices",
              "/appointments",
              "/parts",
              "/payments",
            ]
          : [route || "/"];
        for (const route of routes) {
          assert.ok(route.startsWith("/"), `Invalid path ${route} in ${file}`);
          const entry = catalog
            .split("\n")
            .find(
              (line) =>
                line.startsWith(`| ${method} | \`${route}\` |`) &&
                line.includes(`](../mocks/${file})`),
            );
          assert.ok(entry, `Missing route ${method} ${route} in ${file}`);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
});
