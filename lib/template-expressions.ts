import jsep from "jsep";
import ternary from "@jsep-plugin/ternary";
import { dateLabel, money } from "./format";

jsep.plugins.register(ternary);
const blocked = new Set([
  "__proto__",
  "prototype",
  "constructor",
  "caller",
  "callee",
  "arguments",
]);
const mathFunctions: Record<string, (...values: number[]) => number> = {
  abs: Math.abs,
  ceil: Math.ceil,
  floor: Math.floor,
  round: Math.round,
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
  sqrt: Math.sqrt,
  trunc: Math.trunc,
};
const cache = new Map<string, jsep.Expression>();
type Value =
  | string
  | number
  | boolean
  | null
  | undefined
  | Value[]
  | { [key: string]: Value };
const helpers: Record<string, (...args: Value[]) => Value> = {
  currency: (value) => money(Number(value) || 0),
  formatCurrency: (value) => money(Number(value) || 0),
  date: (value) => (value ? dateLabel(String(value)) : ""),
  upper: (value) => String(value ?? "").toLocaleUpperCase(),
  lower: (value) => String(value ?? "").toLocaleLowerCase(),
  Number: (value) => Number(value),
  String: (value) => String(value ?? ""),
  Boolean: (value) => Boolean(value),
  parseFloat: (value) => Number.parseFloat(String(value)),
  parseInt: (value, radix) =>
    Number.parseInt(String(value), radix === undefined ? 10 : Number(radix)),
  isFinite: (value) => Number.isFinite(Number(value)),
  isNaN: (value) => Number.isNaN(Number(value)),
};
function memberKey(
  node: jsep.MemberExpression,
  evaluate: (node: jsep.Expression) => Value,
) {
  const key = node.computed
    ? String(evaluate(node.property))
    : (node.property as jsep.Identifier).name;
  if (blocked.has(key)) throw new Error("This property is unavailable.");
  return key;
}
function binary(operator: string, left: Value, right: Value): Value {
  switch (operator) {
    case "+":
      return typeof left === "string" || typeof right === "string"
        ? String(left ?? "") + String(right ?? "")
        : Number(left) + Number(right);
    case "-":
      return Number(left) - Number(right);
    case "*":
      return Number(left) * Number(right);
    case "/":
      return Number(left) / Number(right);
    case "%":
      return Number(left) % Number(right);
    case "**":
      return Number(left) ** Number(right);
    case "===":
      return left === right;
    case "!==":
      return left !== right;
    // Loose comparisons match documented JavaScript template examples.
    case "==":
      return left == right;
    case "!=":
      return left != right;
    case "<":
      return (left as number) < (right as number);
    case "<=":
      return (left as number) <= (right as number);
    case ">":
      return (left as number) > (right as number);
    case ">=":
      return (left as number) >= (right as number);
    default:
      throw new Error("Unsupported template operator.");
  }
}
function callMethod(object: Value, name: string, args: Value[]): Value {
  if (typeof object === "number" && name === "toFixed")
    return object.toFixed(Math.min(20, Math.max(0, Number(args[0] ?? 0))));
  if (typeof object === "string") {
    const value = String(args[0] ?? "");
    switch (name) {
      case "toUpperCase":
        return object.toUpperCase();
      case "toLowerCase":
        return object.toLowerCase();
      case "trim":
        return object.trim();
      case "slice":
        return object.slice(
          Number(args[0]),
          args[1] === undefined ? undefined : Number(args[1]),
        );
      case "substring":
        return object.substring(
          Number(args[0]),
          args[1] === undefined ? undefined : Number(args[1]),
        );
      case "includes":
        return object.includes(value);
      case "startsWith":
        return object.startsWith(value);
      case "endsWith":
        return object.endsWith(value);
      case "replace":
        return object.replace(value, String(args[1] ?? ""));
    }
  }
  if (Array.isArray(object) && name === "join")
    return object.join(String(args[0] ?? ","));
  throw new Error("Unsupported template function.");
}
export function evaluateTemplateExpression(
  expression: string,
  values: Record<string, string | number>,
) {
  if (expression.length > 2000)
    throw new Error("Template expression is too long.");
  let ast = cache.get(expression);
  if (!ast) {
    ast = jsep(expression);
    if (cache.size >= 500) cache.clear();
    cache.set(expression, ast);
  }
  const context: Record<string, Value> = Object.create(null);
  for (const [path, value] of Object.entries(values)) {
    const names = path.split(".");
    if (names.some((name) => blocked.has(name))) continue;
    let target = context;
    for (const name of names.slice(0, -1)) {
      if (!target[name] || typeof target[name] !== "object")
        target[name] = Object.create(null) as Record<string, Value>;
      target = target[name] as Record<string, Value>;
    }
    target[names.at(-1)!] = value;
  }
  let visited = 0;
  function evaluate(node: jsep.Expression): Value {
    if (++visited > 300) throw new Error("Template expression is too complex.");
    switch (node.type) {
      case "Literal":
        return (node as jsep.Literal).value as Value;
      case "Identifier": {
        const name = (node as jsep.Identifier).name;
        if (name === "undefined") return undefined;
        if (!Object.hasOwn(context, name))
          throw new Error("Unknown template value.");
        return context[name];
      }
      case "MemberExpression": {
        const member = node as jsep.MemberExpression;
        const key = memberKey(member, evaluate);
        const object = evaluate(member.object);
        if (object == null) return undefined;
        if (
          key === "length" &&
          (typeof object === "string" || Array.isArray(object))
        )
          return object.length;
        return typeof object === "object" && Object.hasOwn(object, key)
          ? (object as Record<string, Value>)[key]
          : undefined;
      }
      case "UnaryExpression": {
        const unary = node as jsep.UnaryExpression,
          value = evaluate(unary.argument);
        if (unary.operator === "!") return !value;
        if (unary.operator === "-") return -Number(value);
        if (unary.operator === "+") return Number(value);
        if (unary.operator === "~") return ~Number(value);
        throw new Error("Unsupported template operator.");
      }
      case "BinaryExpression": {
        const expression = node as jsep.BinaryExpression,
          left = evaluate(expression.left);
        if (expression.operator === "&&")
          return left && evaluate(expression.right);
        if (expression.operator === "||")
          return left || evaluate(expression.right);
        if (expression.operator === "??")
          return left ?? evaluate(expression.right);
        return binary(expression.operator, left, evaluate(expression.right));
      }
      case "ConditionalExpression": {
        const conditional = node as jsep.ConditionalExpression;
        return evaluate(conditional.test)
          ? evaluate(conditional.consequent)
          : evaluate(conditional.alternate);
      }
      case "ArrayExpression":
        return (node as jsep.ArrayExpression).elements.map((item) =>
          item ? evaluate(item) : null,
        );
      case "CallExpression": {
        const call = node as jsep.CallExpression;
        const args = call.arguments.map(evaluate);
        if (call.callee.type === "Identifier") {
          const name = (call.callee as jsep.Identifier).name;
          if (!Object.hasOwn(helpers, name))
            throw new Error("Unsupported template function.");
          if (
            (name === "currency" || name === "formatCurrency") &&
            typeof values["receipt.Currency"] === "string"
          )
            return new Intl.NumberFormat("en-US", {
              style: "currency",
              currency: String(values["receipt.Currency"]),
              minimumFractionDigits: 0,
              maximumFractionDigits: 2,
            }).format(Number(args[0]) || 0);
          return helpers[name](...args);
        }
        if (call.callee.type === "MemberExpression") {
          const member = call.callee as jsep.MemberExpression;
          const name = memberKey(member, evaluate);
          if (
            member.object.type === "Identifier" &&
            (member.object as jsep.Identifier).name === "Math" &&
            Object.hasOwn(mathFunctions, name)
          )
            return mathFunctions[name](...args.map(Number));
          return callMethod(evaluate(member.object), name, args);
        }
        throw new Error("Unsupported template function.");
      }
      default:
        throw new Error("Unsupported template expression.");
    }
  }
  const result = evaluate(ast);
  if (
    result === undefined ||
    (typeof result === "object" && result !== null) ||
    (typeof result === "number" && !Number.isFinite(result))
  )
    throw new Error("Template value could not be resolved.");
  return String(result ?? "").slice(0, 20000);
}
export function replaceTemplateExpressions(
  text: string,
  render: (expression: string, original: string) => string,
) {
  let output = "",
    cursor = 0;
  while (cursor < text.length) {
    const start = text.indexOf("${", cursor);
    if (start < 0) return output + text.slice(cursor);
    output += text.slice(cursor, start);
    let end = start + 2,
      depth = 0,
      quote = "",
      escaped = false;
    for (; end < text.length; end++) {
      const char = text[end];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (quote) {
        if (char === "\\") escaped = true;
        else if (char === quote) quote = "";
        continue;
      }
      if (char === "'" || char === '"') {
        quote = char;
        continue;
      }
      if (char === "{") depth++;
      if (char === "}" && depth-- === 0) break;
    }
    if (end === text.length) return output + text.slice(start);
    output += render(
      text.slice(start + 2, end).trim(),
      text.slice(start, end + 1),
    );
    cursor = end + 1;
  }
  return output;
}
