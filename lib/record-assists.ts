import type { RecordValue } from "./replica";
export type AssistResource = "customers" | "vehicles";
export interface AssistSample {
  id: string;
  label: string;
  values: Record<string, RecordValue>;
}
export interface AssistResult {
  tool: string;
  source: "Demo";
  values: Record<string, RecordValue>;
  details: string[];
}
export const customerAssistTools = [
  "scan-id",
  "contacts",
  "address",
  "navigate",
  "call",
] as const;
export const vehicleAssistTools = [
  "scan-vin",
  "extract-vin",
  "decode-vin",
  "scan-plate",
  "detect-plate",
  "decode-plate",
  "selector",
] as const;
export const assistLabels: Record<string, string> = {
  "scan-id": "Scan ID",
  contacts: "Import Contacts",
  address: "Get address",
  navigate: "Navigate",
  call: "Call number",
  "scan-vin": "Scan VIN Barcode",
  "extract-vin": "Extract VIN Number",
  "decode-vin": "Decode VIN",
  "scan-plate": "Scan License Plate",
  "detect-plate": "Detect License Plate",
  "decode-plate": "Decode License Plate",
  selector: "Vehicle Selector",
};
