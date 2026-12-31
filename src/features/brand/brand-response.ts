import type { StudioApi } from "../../shared/api/client.ts";
import { isOneOf, isPositiveInt, isRecord } from "../../shared/lib/validate.ts";

const fields = ["name", "description", "audience", "voice", "language", "spelling", "writingExample"] as const;
const listFields = ["avoidPhrases", "colours", "fonts"] as const;
export const overrideFields = ["audience", "voice", "language", "spelling"] as const;
export type BrandProfile = Partial<Record<(typeof fields)[number], string>> & {
  avoidPhrases?: string[]; colours?: string[]; fonts?: string[];
};
export type WritingOverrides = Pick<BrandProfile, (typeof overrideFields)[number]>;
export type WritingPreferenceDraft = { mode: "saved" | "none"; edits: WritingOverrides };
export const emptyWritingPreference: WritingPreferenceDraft = { mode: "saved", edits: {} };
export type BrandRequest = { mode: "saved"; overrides?: WritingOverrides } | { mode: "none" };
export type BrandOptions = { available: boolean; languages: string[]; fonts?: string[]; limits: Record<string, number | { count: number; length: number }> };

const isListLimit = (value: unknown) =>
  isRecord(value) && isPositiveInt(value.count) && isPositiveInt(value.length);

export function readBrand(value: unknown): BrandProfile | null {
  if (value === null) return null;
  if (!isRecord(value) || Object.entries(value).some(([key, item]) => isOneOf(key, fields) ? typeof item !== "string" : !isOneOf(key, listFields) || !Array.isArray(item) || !item.every(part => typeof part === "string"))) {
    throw new Error("Your brand settings could not be read.");
  }
  return value as BrandProfile;
}
export function readBrandOptions(value: unknown): BrandOptions {
  if (
    !isRecord(value) ||
    typeof value.available !== "boolean" ||
    !Array.isArray(value.languages) ||
    !value.languages.every(item => typeof item === "string") ||
    !isRecord(value.limits) ||
    !fields.every(field => isPositiveInt((value.limits as Record<string, unknown>)[field])) ||
    !isListLimit(value.limits.avoidPhrases) ||
    (value.limits.colours !== undefined && !isListLimit(value.limits.colours)) ||
    (value.limits.fonts !== undefined && !isListLimit(value.limits.fonts)) ||
    (value.fonts !== undefined && (!Array.isArray(value.fonts) || !value.fonts.every(item => typeof item === "string" && item.trim().length > 0)))
  ) {
    throw new Error("The server returned unexpected brand options.");
  }
  return value as BrandOptions;
}
export function readBrandRequest(value: unknown): BrandRequest {
  if (!isRecord(value) || !isOneOf(value.mode, ["saved", "none"] as const) || Object.keys(value).some(key => !isOneOf(key, ["mode", "overrides"] as const))) throw new Error("Unexpected writing preferences.");
  if (value.mode === "none") {
    if (value.overrides !== undefined) throw new Error("Unexpected writing preferences.");
    return { mode: "none" };
  }
  if (value.overrides !== undefined && (!isRecord(value.overrides) || Object.entries(value.overrides).some(([key, item]) => !isOneOf(key, overrideFields) || typeof item !== "string"))) throw new Error("Unexpected writing preferences.");
  return value as BrandRequest;
}
// Absent fields inherit saved defaults; empty language/spelling explicitly clear them.
export function writingBrand(mode: "saved" | "none", edits: WritingOverrides): BrandRequest | undefined {
  if (mode === "none") return { mode };
  const overrides = Object.fromEntries(Object.entries(edits)
    .map(([key, value]) => [key, value.trim()])
    .filter(([key, value]) => key === "language" || key === "spelling" || value !== ""));
  return Object.keys(overrides).length ? { mode, overrides } : undefined;
}
export const hexColourPattern = /^#[0-9a-f]{6}$/i;
export const paletteFallbacks = ["#10262D", "#F8F6F2", "#E8995F"] as const;
// Editing the three visible slots keeps any further saved colours.
export function withPaletteSlot(colours: readonly string[] | undefined, index: number, value: string) {
  const slots = paletteFallbacks.map((fallback, slot) => colours?.[slot] ?? fallback);
  slots[index] = value;
  return [...slots, ...colours?.slice(3) ?? []];
}
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(offset => {
    const srgb = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (first: string, second: string) => {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a) as [number, number];
  return (lighter + 0.05) / (darker + 0.05);
};
const stronger = (background: string, first: string, second: string) => contrast(first, background) >= contrast(second, background) ? first : second;
// Mirrors the backend's carousel contrast fallback (4.5:1 ink and accent).
// Slots map by index with per-slot fallback, so a half-typed Primary never shifts Secondary into the background.
export function previewPalette(colours: readonly string[] = []) {
  const [background, secondary, accent] = paletteFallbacks.map((fallback, index) => {
    const value = colours[index]?.trim() ?? "";
    return hexColourPattern.test(value) ? value : fallback;
  }) as [string, string, string];
  let fallback = stronger(background, "#f9fafb", "#111827");
  if (contrast(fallback, background) < 4.5) fallback = stronger(background, "#ffffff", "#000000");
  const inkReadable = contrast(secondary, background) >= 4.5;
  const ink = inkReadable ? secondary : fallback;
  const accentReadable = contrast(accent, background) >= 4.5;
  return { background, ink, accent: accentReadable ? accent : ink, adjusted: !inkReadable || !accentReadable };
}
const normalizeField = (field: keyof BrandProfile, value: unknown) =>
  field === "fonts" && Array.isArray(value) && (value.length === 0 || (value.length === 1 && value[0] === "Noto Sans"))
    ? undefined
    : value;
const sameValue = (first: unknown, second: unknown) => JSON.stringify(first ?? "") === JSON.stringify(second ?? "");
const sameField = (field: keyof BrandProfile, first: unknown, second: unknown) =>
  sameValue(normalizeField(field, first), normalizeField(field, second));
export function rebaseBrandEdits(previous: BrandProfile, latest: BrandProfile, edits: BrandProfile): BrandProfile {
  return Object.fromEntries(Object.keys({ ...previous, ...latest, ...edits }).flatMap(key => {
    const field = key as keyof BrandProfile;
    const value = sameField(field, edits[field], previous[field]) ? latest[field] : edits[field];
    return value === undefined ? [] : [[key, value]];
  }));
}
export function sameBrandProfile(first: BrandProfile, second: BrandProfile) {
  return Object.keys({ ...first, ...second }).every(key => {
    const field = key as keyof BrandProfile;
    return sameField(field, first[field], second[field]);
  });
}
export function loadBrand(api: StudioApi, signal?: AbortSignal): Promise<BrandProfile | null> {
  return api("/v1/brand", signal).then(readBrand);
}
export async function saveBrand(api: StudioApi, profile: BrandProfile, signal: AbortSignal) {
  return readBrand(await api("/v1/brand", signal, { method: "PUT", body: profile }));
}
