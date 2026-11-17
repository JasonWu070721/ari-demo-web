import { replicationCoreZhTW } from "./translations/replication-core-zh-TW";
import { replicationFormsZhTW } from "./translations/replication-forms-zh-TW";
import { replicationOperationsZhTW } from "./translations/replication-operations-zh-TW";
import { replicationReportsZhTW } from "./translations/replication-reports-zh-TW";
import { replicationIntegrityZhTW } from "./translations/replication-integrity-zh-TW";
import { replicationInterfaceZhTW } from "./translations/replication-interface-zh-TW";
import { replicationTransactionsZhTW } from "./translations/replication-transactions-zh-TW";
import { replicationLinesZhTW } from "./translations/replication-lines-zh-TW";
import { documentsZhTW } from "./translations/documents-zh-TW";
import { connectionsZhTW } from "./translations/connections-zh-TW";
import { fulfillmentZhTW } from "./translations/fulfillment-zh-TW";
import { workflowsZhTW } from "./translations/workflows-zh-TW";
import { completionZhTW } from "./translations/completion-zh-TW";
import { operationsZhTW } from "./translations/operations-zh-TW";
import { flowsZhTW } from "./translations/flows-zh-TW";
import { editorZhTW } from "./translations/editor-zh-TW";
import { zhTW } from "./translations/zh-TW";
import { replicaZhTW } from "./translations/replica-zh-TW";

export type Locale = "zh-TW" | "en";
export type MessageValues = Record<string, string | number>;
export const defaultLocale: Locale = "zh-TW";

export function isLocale(value: unknown): value is Locale {
  return value === "zh-TW" || value === "en";
}

export function translate(
  locale: Locale,
  message: string,
  values: MessageValues = {},
) {
  const template =
    locale === "zh-TW"
      ? (replicationCoreZhTW[message] ??
        replicationIntegrityZhTW[message] ??
        replicationInterfaceZhTW[message] ??
        replicationTransactionsZhTW[message] ??
        replicationLinesZhTW[message] ??
        replicationFormsZhTW[message] ??
        replicationOperationsZhTW[message] ??
        replicationReportsZhTW[message] ??
        documentsZhTW[message] ??
        connectionsZhTW[message] ??
        fulfillmentZhTW[message] ??
        workflowsZhTW[message] ??
        completionZhTW[message] ??
        operationsZhTW[message] ??
        flowsZhTW[message] ??
        editorZhTW[message] ??
        replicaZhTW[message] ??
        zhTW[message] ??
        message)
      : message;
  return template.replace(/\{(\w+)\}/g, (placeholder, key: string) =>
    Object.hasOwn(values, key) ? String(values[key]) : placeholder,
  );
}
