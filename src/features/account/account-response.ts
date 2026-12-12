import { isNonNegativeInt, isNonNegativeNumber, isNullableDate, isPositiveInt, isRecord } from "../../shared/lib/validate.ts";
import { readLifecycle, type Lifecycle } from "./lifecycle-response.ts";
import { isSharedAccounting, sharedCreditLabels } from "./usage-response.ts";
import { readBrandOptions, type BrandOptions } from "../brand/brand-response.ts";
import { formats, type Format } from "../projects/generation-response.ts";
import { readControlsOptions, readDefaults, type ControlsOptions, type GenerationDefaults } from "../projects/generation-controls.ts";

export type Capabilities = {
  lifecycle?: Lifecycle;
  intake?: { available: boolean; reason: string };
  accounting?: { mode: "shared_credits"; periodId?: string; creditCosts: Record<Format, number> };
  brand?: BrandOptions;
  subscription: { active: boolean; reason: string; expiresAt: string | null };
  features: Record<string, { available: boolean; reason: string }>;
  limits: Record<string, number> | null;
  operationalLimits?: Record<string, number>;
  generationBatchLimits?: Record<string, number>;
  services?: {
    drive: { configured: boolean };
    intake: { configured: boolean };
    generation: { configured: boolean };
    sources?: {
      drive: { configured: boolean };
      youtube: { configured: boolean };
    };
  };
};
export type Connection = { configured: boolean; connected: boolean };

const counts = (value: unknown) =>
  isRecord(value) && Object.values(value).every(isNonNegativeNumber);

export function readCapabilities(capabilities: unknown): Capabilities {
  if (!isRecord(capabilities)) {
    throw new Error("The server returned unexpected account details.");
  }
  const account = capabilities as Capabilities;
  if (
    !isRecord(account.subscription) ||
    typeof account.subscription.active !== "boolean" ||
    typeof account.subscription.reason !== "string" ||
    !isRecord(account.features) ||
    Object.values(account.features).some(
      (feature) =>
        !isRecord(feature) ||
        typeof feature.available !== "boolean" ||
        typeof feature.reason !== "string",
    ) ||
    !isNullableDate(account.subscription.expiresAt) ||
    !(account.limits === null || counts(account.limits)) ||
    (account.generationBatchLimits !== undefined &&
      !counts(account.generationBatchLimits)) ||
    (account.services !== undefined &&
      (!isRecord(account.services) ||
        (["drive", "intake", "generation"] as const).some(
          (key) =>
            !isRecord(account.services![key]) ||
            typeof account.services![key].configured !== "boolean",
        ))) ||
    (account.services?.sources !== undefined &&
      (!isRecord(account.services.sources) ||
        (["drive", "youtube"] as const).some(
          (key) =>
            !isRecord(account.services!.sources![key]) ||
            typeof account.services!.sources![key].configured !== "boolean",
        ))) ||
    (account.operationalLimits !== undefined &&
      (!counts(account.operationalLimits) ||
        !["maxSourceSeconds", "maxSourceBytes"].every(key => isPositiveInt(account.operationalLimits![key]))))
  ) {
    throw new Error("The server returned unexpected account details.");
  }
  if (account.lifecycle !== undefined) readLifecycle(account.lifecycle);
  if (account.brand !== undefined) readBrandOptions(account.brand);
  if (account.intake !== undefined && (!isRecord(account.intake) || typeof account.intake.available !== "boolean" || typeof account.intake.reason !== "string")) throw new Error("Unexpected import access.");
  if (account.accounting !== undefined) {
    const accounting = account.accounting;
    if (
      !isSharedAccounting(accounting, Boolean(account.lifecycle)) ||
      !isRecord(accounting.creditCosts) || !formats.every(([key]) => isPositiveInt(accounting.creditCosts[key])) ||
      (account.limits !== null && !sharedCreditLabels.every(([key]) => isNonNegativeInt(account.limits![key])))
    ) {
      throw new Error("The server returned unexpected account accounting.");
    }
  }
  return account;
}

export const sourceAvailability = (capabilities: Capabilities) =>
  capabilities.services?.sources ?? {
    drive: { configured: capabilities.services?.drive.configured === true },
    youtube: { configured: false },
  };

export function readConnection(value: unknown): Connection {
  if (
    !isRecord(value) ||
    typeof value.configured !== "boolean" ||
    typeof value.connected !== "boolean"
  ) {
    throw new Error("The server returned unexpected Drive connection details.");
  }
  return value as Connection;
}

export const intakeAvailable = (capabilities: Capabilities) => capabilities.intake?.available ?? capabilities.subscription.active;

export type GenerationSettings = {
  defaults: GenerationDefaults;
  controls: ControlsOptions & { threadAvailable?: boolean };
};

export function readGenerationSettings(value: unknown): GenerationSettings {
  if (!isRecord(value) || !("defaults" in value) || !("controls" in value)) {
    throw new Error("Generation defaults could not be read.");
  }
  const controls = readControlsOptions(value.controls) as ControlsOptions & { threadAvailable?: boolean };
  if (controls.threadAvailable !== undefined && typeof controls.threadAvailable !== "boolean") {
    throw new Error("Generation defaults could not be read.");
  }
  return {
    defaults: value.defaults === null ? {} : readDefaults(value.defaults, controls.choices),
    controls,
  };
}
