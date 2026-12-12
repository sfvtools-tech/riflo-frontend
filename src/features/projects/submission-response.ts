import { ApiError, type StudioApi } from "../../shared/api/client.ts";
import type { Operation } from "../../shared/api/operation-stream.ts";
import { readProject, type Project } from "./project-response.ts";

const common: Record<number, readonly string[]> = {
  400: ["invalid_request", "invalid_idempotency_key", "invalid_lifecycle"],
  403: ["subscription_required", "allowance_exceeded", "trial_identity_required", "trial_already_used", "trial_work_limited"],
  409: ["retention_unavailable", "lifecycle_conflict"],
  429: ["queue_full", "trial_rate_limited", "observation_busy", "source_validation_busy"],
  503: [
    "observation_busy",
    "observation_unavailable",
    "source_validation_busy",
    "intake_not_configured",
    "source_not_configured",
    "youtube_not_configured",
    "generation_not_configured",
    "trial_not_configured",
  ],
};
export const driveReconnectCodes = ["drive_reconnect_required", "stale_connection"] as const;
const invalidVideo = [
  "invalid_video",
  "unsupported_video",
  "source_too_large",
  "source_too_long",
  "youtube_video_restricted",
  "youtube_video_unavailable",
  "youtube_verification_required",
] as const;
const sourceErrors = {
  502: ["drive_invalid_response", "youtube_invalid_response", "youtube_download_failed"],
  503: ["drive_unavailable"],
} as const;
const retryBase = { 404: ["project_not_found", "drive_file_unavailable"], 422: invalidVideo, 429: ["retry_cooldown"], ...sourceErrors };
const sharedGenerationConflicts = ["source_not_ready", "transcript_not_ready", "requires_reimport", "generation_in_progress", "transcription_not_retryable"] as const;
const operations = {
  restoration: {
    ...retryBase,
    409: ["import_not_failed", "source_restore_not_available", "source_identity_unverified", "source_changed", "generation_in_progress", ...driveReconnectCodes],
  },
  retry: {
    ...retryBase,
    409: ["import_not_failed", ...driveReconnectCodes],
  },
  transcription: {
    404: ["project_not_found"],
    409: [...sharedGenerationConflicts, "transcription_not_failed"],
  },
  generation: {
    400: ["invalid_outputs", "feature_unavailable", "invalid_generation_controls"],
    403: ["feature_not_in_plan", "generation_threads_unavailable"],
    404: ["project_not_found"],
    409: sharedGenerationConflicts,
  },
  import: {
    400: ["invalid_source", "invalid_youtube_link"],
    404: ["drive_file_unavailable"],
    409: driveReconnectCodes,
    422: invalidVideo,
    ...sourceErrors,
  },
} satisfies Record<string, Record<number, readonly string[]>>;

export const confirmDiscardPending = () =>
  window.confirm("Only discard this saved request if you confirmed no new work started. Continue?");

export function canReleaseSubmission(
  error: unknown,
  operation: keyof typeof operations,
  hadPending: boolean,
) {
  if (!(error instanceof ApiError)) {
    return false;
  }
  const codes: Record<number, readonly string[]> = operations[operation];
  const releasable =
    common[error.status]?.includes(error.code) === true ||
    codes[error.status]?.includes(error.code) === true;
  if (!releasable) {
    return false;
  }
  // A pending request can only be released when the server proves its idempotency key was not committed.
  return !hadPending || error.idempotencyNotCommitted === true;
}

export async function submitProjectCommand(
  api: StudioApi,
  path: string,
  signal: AbortSignal,
  command: { body?: unknown; key: string },
  onAccepted: (operation: Operation) => void,
  onLegacyProject: (project: Project) => void,
): Promise<void> {
  try {
    await api.submit(path, signal, command, onAccepted);
  } catch (cause) {
    if (!(cause instanceof ApiError) || cause.code !== "legacy_observation_unavailable") throw cause;
    onLegacyProject(readProject(await api(path, signal, { method: "POST", ...command })));
  }
}
