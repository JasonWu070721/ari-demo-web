export const stickerPresets = [
  { name: '1 1/4" × 2 1/4"', width: 31.75, height: 57.15 },
  { name: '1" × 2 1/8"', width: 25.4, height: 53.98 },
  { name: '1 1/8" × 3 1/2"', width: 28.58, height: 88.9 },
  { name: "Duraready 1042", width: 31.75, height: 57.15 },
  { name: "Duraready 1032", width: 44.45, height: 63.5 },
  { name: "Duraready 1035", width: 50.8, height: 58.74 },
  { name: '2 5/16" × 2"', width: 58.74, height: 50.8 },
  { name: '2 3/4" × 2 1/8"', width: 69.85, height: 53.98 },
  { name: '3 1/10" × 1 4/5"', width: 78.74, height: 45.72 },
  { name: "Duraready 1020", width: 88.9, height: 28.58 },
];
export function stickerDimensions(preferences: Record<string, unknown>) {
  const preset = stickerPresets.find(
    (row) => row.name === preferences.stickerPreset,
  );
  return (
    preset || {
      width: Number(preferences.stickerWidth) || 70,
      height: Number(preferences.stickerHeight) || 50,
    }
  );
}
