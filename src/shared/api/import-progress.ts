import { isNonNegativeInt, isOneOf, isPositiveInt, isRecord } from "../lib/validate.ts";

export const importStages = ["download", "prepare", "upload", "transcribe"] as const;
export type ImportStage = (typeof importStages)[number];

export type ImportProgress = {
  attempt: number;
  stage: ImportStage;
  transferredBytes: number;
  totalBytes: number | null;
};

export function readImportProgress(value: unknown): ImportProgress | null {
  if (!isRecord(value) || !isPositiveInt(value.attempt) || !isOneOf(value.stage, importStages) ||
      !isNonNegativeInt(value.transferredBytes) ||
      (value.totalBytes !== null && (!isPositiveInt(value.totalBytes) || value.totalBytes < value.transferredBytes)) ||
      (["prepare", "transcribe"].includes(value.stage) && (value.transferredBytes !== 0 || value.totalBytes !== null))) return null;
  return value as ImportProgress;
}
