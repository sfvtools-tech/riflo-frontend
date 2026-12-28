import { isDate, isKey, isNonNegativeInt, isNonNegativeNumber, isOneOf, isRecord } from "../../shared/lib/validate.ts";
import type { RetryAllowance, StudioApi } from "../../shared/api/client.ts";
import { readLifecycle, type Lifecycle } from "./lifecycle-response.ts";
import { formats } from "../projects/generation-response.ts";

export const allowanceLabels = [
  ["sourceSeconds", "Source video"],
  ...formats.map(([key, label]) => [key, label]),
] as readonly (readonly string[])[];
export const sharedCreditLabels = [
  ["sourceSeconds", "Source video"],
  ["creationCredits", "Creation credits"],
] as const;
const meterFields = ["limits", "consumed", "reserved", "remaining"] as const;
const periodKinds = ["trial", "paid"] as const;
type PeriodKind = typeof periodKinds[number];
type UsageMeters = {
  limits: Record<string, number>;
  consumed: Record<string, number>;
  reserved: Record<string, number>;
  remaining: Record<string, number>;
};
export type UsagePeriod = UsageMeters & {
  kind: PeriodKind;
  active: boolean;
  accounting: { mode: "shared_credits"; periodId: string };
  startsAt: string;
  expiresAt: string;
};
export type Usage = UsageMeters & {
  accounting?: { mode: "shared_credits"; periodId?: string };
  lifecycle?: Lifecycle;
  periods?: UsagePeriod[];
  startsAt: string | null;
  expiresAt: string | null;
};
export const usageLabels = (usage: Usage) => usage.accounting?.mode === "shared_credits"
  ? sharedCreditLabels
  : allowanceLabels;
export function isSharedAccounting(value: unknown, allowMissingPeriodId = false): value is { mode: "shared_credits"; periodId?: string } {
  return isRecord(value) && value.mode === "shared_credits" &&
    ((allowMissingPeriodId && value.periodId === undefined) || isKey(value.periodId));
}
export function readUsage(value: unknown): Usage {
  if (!isRecord(value)) {
    throw new Error("The server returned unexpected usage details.");
  }
  const lifecycle = value.lifecycle !== undefined ? readLifecycle(value.lifecycle) : undefined;
  const empty = Boolean(lifecycle && value.startsAt === null && value.expiresAt === null);
  if (
    !empty && (!isDate(value.startsAt) ||
    !isDate(value.expiresAt) ||
    Date.parse(value.startsAt) >= Date.parse(value.expiresAt))
  ) {
    throw new Error("The server returned unexpected usage details.");
  }
  if (value.accounting !== undefined && !isSharedAccounting(value.accounting, Boolean(lifecycle))) {
    throw new Error("The server returned unexpected usage accounting.");
  }
  const labels = value.accounting === undefined ? allowanceLabels : sharedCreditLabels;
  for (const field of meterFields) {
    const counts = value[field];
    if (!isRecord(counts) || labels.some(([key]) => !isNonNegativeNumber(counts[key]))) {
      throw new Error("The server returned unexpected usage details.");
    }
    if (value.accounting !== undefined && !isNonNegativeInt(counts.creationCredits)) {
      throw new Error("The server returned unexpected creation credits.");
    }
  }
  if (lifecycle) {
    if (value.accounting === undefined || !Array.isArray(value.periods) || value.periods.length > 2) throw new Error("Unexpected lifecycle allowance periods.");
    const kinds = new Set<PeriodKind>();
    for (const period of value.periods) {
      if (!isRecord(period) || !isOneOf(period.kind, periodKinds) || typeof period.active !== "boolean" || !isSharedAccounting(period.accounting) || period.lifecycle !== undefined || period.periods !== undefined || kinds.has(period.kind)) throw new Error("Unexpected lifecycle allowance period.");
      kinds.add(period.kind);
      readUsage(period);
    }
    for (const item of [value, ...value.periods]) {
      for (const field of meterFields) {
        if (!Object.values(item[field] as Record<string, number>).every(Number.isSafeInteger)) throw new Error("Unexpected lifecycle allowance counts.");
      }
    }
  } else if (value.periods !== undefined) throw new Error("Unexpected allowance periods.");
  return value as Usage;
}
export function allowanceAmount(key: string, value: number): string {
  // Source video is always whole minutes ("120 min"); floor so remaining time is never overstated.
  return key === "sourceSeconds" ? `${Math.floor(Math.max(0, value) / 60).toLocaleString()} min` : value.toLocaleString();
}
function exactDuration(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  return [hours ? `${hours}h` : "", minutes ? `${minutes}m` : "", secs ? `${secs}s` : ""].filter(Boolean).join(" ") || "0s";
}
export function sourceAllowanceSummary(allowance: RetryAllowance): string {
  let required = allowanceAmount("sourceSeconds", allowance.requiredSeconds);
  let remaining = allowanceAmount("sourceSeconds", allowance.remainingSeconds);
  if (required === remaining && allowance.requiredSeconds !== allowance.remainingSeconds) {
    required = exactDuration(Math.ceil(allowance.requiredSeconds));
    remaining = exactDuration(Math.floor(allowance.remainingSeconds));
  }
  return `This import needs ${required}; ${remaining} remain.`;
}

const usagePreloadRoutes = new Set(["projects", "connections", "settings", "brand"]);
const usagePreloaded = new WeakSet<StudioApi>();
/** Quiet one-shot GET /v1/usage for the shell credits pill. Never on project routes (single-project read boundary); Usage reads its own. */
export function preloadUsage(api: StudioApi, route: string, signal: AbortSignal) {
  if (!usagePreloadRoutes.has(route) || usagePreloaded.has(api) || api.snapshot("/v1/usage", readUsage)) return;
  api("/v1/usage", signal).then(readUsage).then(
    () => usagePreloaded.add(api),
    () => { if (!signal.aborted) usagePreloaded.add(api); },
  );
}
