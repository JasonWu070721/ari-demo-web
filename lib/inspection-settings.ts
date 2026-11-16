import type { DemoRecord, Preferences } from "./replica";

export const inspectionFonts = [
  "Arial",
  "Georgia",
  "Verdana",
  "Times New Roman",
  "Tahoma",
  "Trebuchet MS",
  "Andale Mono",
  "Comic Sans MS",
];
export interface InspectionAppearance {
  font: string;
  fontSize: number;
  headerColor: string;
  checklistColor: string;
  showLogo: boolean;
  showBanner: boolean;
  disclaimerOverride: boolean;
  disclaimer: string;
}
export const defaultInspectionAppearance: InspectionAppearance = {
  font: "Arial",
  fontSize: 13,
  headerColor: "#32583e",
  checklistColor: "#f0f4ef",
  showLogo: true,
  showBanner: true,
  disclaimerOverride: false,
  disclaimer: "",
};
export function inspectionAppearance(
  value: unknown,
  preferences: Preferences = {},
): InspectionAppearance {
  let data: Partial<InspectionAppearance> = {};
  try {
    data =
      typeof value === "string"
        ? JSON.parse(value)
        : value && typeof value === "object"
          ? value
          : {};
  } catch {
    /* Older templates use the business inspection defaults. */
  }
  const color = (value: unknown, fallback: string) =>
    /^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : fallback;
  return {
    font: inspectionFonts.includes(String(data?.font))
      ? String(data.font)
      : "Arial",
    fontSize: Math.min(
      24,
      Math.max(
        10,
        Number(data?.fontSize ?? preferences.inspectionFontSize) || 13,
      ),
    ),
    headerColor: color(
      data?.headerColor ?? preferences.inspectionHeaderColor,
      defaultInspectionAppearance.headerColor,
    ),
    checklistColor: color(
      data?.checklistColor ?? preferences.inspectionChecklistColor,
      defaultInspectionAppearance.checklistColor,
    ),
    showLogo: (data?.showLogo ?? preferences.inspectionLogo) !== false,
    showBanner: (data?.showBanner ?? preferences.inspectionBanner) !== false,
    disclaimerOverride: data?.disclaimerOverride === true,
    disclaimer:
      data?.disclaimerOverride === true
        ? String(data.disclaimer || "")
        : String(preferences.inspectionDisclaimer || ""),
  };
}
export function inspectionAppearanceSnapshot(
  template: DemoRecord | undefined,
  preferences: Preferences,
) {
  return JSON.stringify({
    ...inspectionAppearance(template?.appearance, preferences),
    disclaimerOverride: true,
  });
}
