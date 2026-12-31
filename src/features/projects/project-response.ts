import { formatDate, formatTimestamp } from "../../shared/lib/format.ts";
import { isDate, isDriveId, isId, isNonNegativeNumber, isNullableDate, isOneOf, isPositiveInt, isRecord, isYouTubeId } from "../../shared/lib/validate.ts";
import { importStages, readImportProgress, type ImportProgress } from "../../shared/api/import-progress.ts";
export { readImportProgress, type ImportProgress } from "../../shared/api/import-progress.ts";
import { isPreparationState, isTranscriptionStage, type PreparationState, type TranscriptionStage } from "../../shared/api/operation-stream.ts";
import { readRetryAllowance, type RetryAllowance } from "../../shared/api/client.ts";
export const transcriptionStageMessages: Record<TranscriptionStage, string> = {
  preparing_audio: "Preparing audio for transcription.",
  transcribing: "Transcribing your video.",
};
export const projectLabels = {
  queued: "Waiting to import",
  importing: "Importing video",
  source_ready: "Ready",
  source_expired: "Video expired",
  failed: "Import failed",
  deleted: "Project deleted",
};
export const driveFileUrl = (fileId: string, resourceKey?: string) =>
  `https://drive.google.com/file/d/${fileId}/view${resourceKey ? `?resourcekey=${resourceKey}` : ""}`;
export const youtubeVideoUrl = (videoId: string) =>
  `https://www.youtube.com/watch?v=${videoId}`;
export type DriveFile = { fileId: string; resourceKey?: string };
export type YouTubeInput = { source: "youtube"; videoId: string };
export type SourceInput = DriveFile | YouTubeInput | { source: "youtube"; url: string };
export type ProjectSource = {
  name: string;
  bytes: number | null;
  durationSeconds: number | null;
} & ({ source?: "drive"; fileId: string } | { source: "youtube"; videoId: string });
export type VideoDetails = ProjectSource & { mimeType: string };
export type RetryAvailability = { available: boolean; reason: string; availableAt: string | null };
export type Project = {
  transcriptionStage?: TranscriptionStage;
  preparation?: PreparationState;
  importProgress?: ImportProgress | null;
  id: string;
  importOperationId?: string | null;
  importIntent?: "source_restore";
  sourceRestore?: RetryAvailability;
  status: keyof typeof projectLabels;
  source: ProjectSource;
  sourceUrl?: string | null;
  createdAt: string;
  sourceExpiresAt: string | null;
  errorCode: string | null;
  /** Saved drafts; optional until the backend reports it. */
  draftCount?: number;
  importRetry?: RetryAvailability & { allowance?: RetryAllowance };
  /** Authenticated poster path (`/v1/projects/:id/thumbnail?v=N`), or null when there is none. */
  thumbnailPath: string | null;
};
export function parseDriveLink(value: string): DriveFile {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Paste a Google Drive video link.");
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== "drive.google.com" ||
    url.username ||
    url.password ||
    url.port
  ) {
    throw new Error("Use an https://drive.google.com video link.");
  }
  const fileId =
    /^\/(?:u\/\d+\/)?file\/d\/([A-Za-z0-9_-]+)(?:\/|$)/.exec(url.pathname)?.[1] ??
    (url.pathname === "/open" ? url.searchParams.get("id") : null);
  const resourceKey = url.searchParams.get("resourcekey");
  if (
    !isDriveId(fileId) ||
    (resourceKey !== null && !isDriveId(resourceKey))
  ) {
    throw new Error("This link does not identify a Drive file.");
  }
  return { fileId, ...(resourceKey ? { resourceKey } : {}) };
}
/** Trims a pasted link, adds https:// to bare Drive/YouTube links, and names the source it points at. */
export function normalizeSourceLink(value: string): { url: string; source: "drive" | "youtube" | null } {
  const trimmed = value.trim();
  const url = /^(?:drive\.google\.com|(?:www\.|m\.)?youtube\.com|youtu\.be)\//i.test(trimmed) ? `https://${trimmed}` : trimmed;
  let host = "";
  try { host = new URL(url).hostname; } catch { /* not a URL yet */ }
  return { url, source: host === "drive.google.com" ? "drive" : /^(?:(?:www\.|m\.)?youtube\.com|youtu\.be)$/.test(host) ? "youtube" : null };
}
function readProjectSource(value: unknown): ProjectSource {
  if (!isRecord(value)) {
    throw new Error("The server returned unexpected video details.");
  }
  const v = value as ProjectSource;
  if (
    (v.source === "youtube"
      ? !isYouTubeId(v.videoId) || "fileId" in v
      : (v.source !== undefined && v.source !== "drive") || !isDriveId(v.fileId) || "videoId" in v) ||
    typeof v.name !== "string" ||
    !v.name ||
    v.name.length > 4096 ||
    (v.bytes !== null && !isPositiveInt(v.bytes)) ||
    (v.source !== "youtube" && v.bytes === null) ||
    (v.durationSeconds !== null && (!isNonNegativeNumber(v.durationSeconds) || v.durationSeconds === 0))
  ) {
    throw new Error("The server returned unexpected video details.");
  }
  return v;
}
export function readVideo(value: unknown): VideoDetails {
  const v = readProjectSource(value) as VideoDetails;
  if (typeof v.mimeType !== "string" || !v.mimeType.startsWith("video/")) {
    throw new Error("The server returned unexpected video details.");
  }
  return v;
}
const importRetryReasons = ["import_not_failed", "source_access_required", "revalidation_required", "retry_cooldown", "allowance_exceeded", "subscription_required"] as const;
const sourceRestoreReasons = ["source_restore_not_available", "source_access_required", "retry_cooldown", "revalidation_required", "allowance_exceeded", "subscription_required"] as const;

function validateRetryAvailability(value: unknown, reasons: readonly string[], availableReasons: readonly string[], unexpected: string, inconsistent = unexpected) {
  if (!isRecord(value) || typeof value.available !== "boolean" || !isOneOf(value.reason, reasons) || !isNullableDate(value.availableAt)) throw new Error(unexpected);
  if (value.available && !availableReasons.includes(value.reason)) throw new Error(inconsistent);
}

export function readProject(value: unknown): Project {
  if (!isRecord(value)) throw new Error("The server returned unexpected project details.");
  // The poster is optional display data: anything but this project's own versioned path reads as none.
  const thumbnailPath = typeof value.thumbnailPath === "string" && /^\/v1\/projects\/([A-Za-z0-9_-]{1,128})\/thumbnail\?v=\d{1,9}$/.exec(value.thumbnailPath)?.[1] === value.id ? value.thumbnailPath : null;
  if (value.thumbnailPath !== thumbnailPath) return readProject({ ...value, thumbnailPath });
  const p = value as Project;
  if (
    !isId(p.id) ||
    typeof p.status !== "string" ||
    !Object.hasOwn(projectLabels, p.status) ||
    (p.importOperationId !== undefined && p.importOperationId !== null && !isId(p.importOperationId)) ||
    (p.importIntent !== undefined && p.importIntent !== "source_restore") ||
    !isDate(p.createdAt) ||
    !isNullableDate(p.sourceExpiresAt) ||
    (p.errorCode !== null && typeof p.errorCode !== "string")
  ) {
    throw new Error("The server returned unexpected project details.");
  }
  if (p.importRetry !== undefined) {
    validateRetryAvailability(p.importRetry, importRetryReasons, ["source_access_required", "revalidation_required"], "The server returned unexpected retry details.", "The server returned inconsistent retry availability.");
    if (p.importRetry.allowance !== undefined && !readRetryAllowance(p.importRetry.allowance)) throw new Error("The server returned unexpected retry allowance.");
  }
  if (p.sourceRestore !== undefined) {
    validateRetryAvailability(p.sourceRestore, sourceRestoreReasons, ["source_access_required", "revalidation_required"], "The server returned unexpected source restoration details.");
  }
  if (p.transcriptionStage !== undefined && !isTranscriptionStage(p.transcriptionStage)) throw new Error("Unexpected transcription stage.");
  if (p.preparation !== undefined && !isPreparationState(p.preparation)) throw new Error("Unexpected project preparation.");
  readProjectSource(p.source);
  if (p.sourceUrl !== undefined && p.sourceUrl !== null) {
    let url: URL;
    try {
      url = new URL(p.sourceUrl);
    } catch {
      throw new Error("The server returned an unexpected original video link.");
    }
    const expected = p.source.source === "youtube"
      ? youtubeVideoUrl(p.source.videoId)
      : driveFileUrl(p.source.fileId);
    const resourceKey = url.searchParams.get("resourcekey");
    if (p.source.source !== "youtube" && resourceKey !== null && url.searchParams.getAll("resourcekey").length === 1 && isDriveId(resourceKey)) {
      url.searchParams.delete("resourcekey");
    }
    if (url.href !== expected) {
      throw new Error("The server returned an unexpected original video link.");
    }
  }
  // Draft count is optional display data: drop anything that is not a count.
  if (p.draftCount !== undefined && !(Number.isSafeInteger(p.draftCount) && p.draftCount >= 0)) {
    const { draftCount: _count, ...rest } = p;
    return readProject(rest);
  }
  const progress = readImportProgress(p.importProgress);
  // Progress is optional telemetry: older or malformed records keep a safe status-only view.
  if (p.importProgress !== undefined && (p.status !== "importing" || !progress)) {
    const { importProgress: _progress, ...project } = p;
    return project;
  }
  return p;
}
export function readProjects(value: unknown): Project[] {
  if (!Array.isArray(value)) {
    throw new Error("The server returned an unexpected project list.");
  }
  return value.map(readProject);
}
export const importPending = (project: Project) =>
  project.status === "queued" || project.status === "importing";
/** Library status filter bucket; null for projects no filter but "All" shows. */
export function projectFilter(project: Project): "ready" | "progress" | "attention" | null {
  if (project.status === "failed" || project.status === "source_expired" || project.preparation === "failed") return "attention";
  if (importPending(project) || (project.status === "source_ready" && project.preparation && project.preparation !== "ready")) return "progress";
  return project.status === "source_ready" ? "ready" : null;
}
export function videoDuration(seconds: number | null) {
  return seconds === null ? "-" : formatTimestamp(Math.floor(seconds));
}

/** Short card/row reasons for failed imports; codes match sourceMessages in shared/api/client. */
const failureReasons: Record<string, string> = {
  no_audio: "No speech found",
  drive_reconnect_required: "Drive access denied",
  stale_connection: "Drive access denied",
  drive_file_unavailable: "Drive video unavailable",
  source_too_long: "Exceeds video limit",
  source_decode_limits_exceeded: "Exceeds video limit",
  source_too_large: "File too large",
  allowance_exceeded: "Exceeds your allowance",
  invalid_video: "Unsupported video",
  unsupported_video: "Unsupported video",
  source_processing_timeout: "Processing timed out",
  import_expired: "Import timed out",
  import_interrupted: "Import interrupted",
  worker_interrupted: "Import interrupted",
  youtube_video_restricted: "Video is restricted",
  youtube_video_unavailable: "Video unavailable",
  youtube_download_failed: "YouTube download failed",
};
const drafts = (n: number) => `${n} ${n === 1 ? "draft" : "drafts"}`;
/** Library card/row meta for settled projects (ready, expired, failed). */
export function projectCardMeta(project: Project) {
  const n = project.draftCount;
  if (project.status === "source_expired") return n !== undefined ? `${drafts(n)} saved · Restore video for clips` : "Restore video for clips";
  if (projectFilter(project) === "attention") {
    const reason = project.errorCode && Object.hasOwn(failureReasons, project.errorCode) ? failureReasons[project.errorCode] : "";
    return reason ? `${reason} · Open to try again` : "Open to try again";
  }
  return n !== undefined ? `${drafts(n)} · ${formatDate(project.createdAt)}` : formatDate(project.createdAt);
}
export const sourceLabel = (video: ProjectSource) => video.source === "youtube" ? "YouTube" : "Google Drive";
export function videoSize(bytes: number | null) {
  if (bytes === null) { return "Size checked during import"; }
  const units = ["B", "KB", "MB", "GB"];
  let amount = bytes;
  let unit = 0;
  while (amount >= 1000 && unit < units.length - 1) { amount /= 1000; unit++; }
  return `${amount.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${units[unit]}`;
}
export const importIntentKey = (uid: string, input: SourceInput) => "source" in input
  ? `riflo-youtube-import:${uid}:${"videoId" in input ? input.videoId : input.url}`
  : `riflo-import:${uid}:${input.fileId}:${input.resourceKey ?? ""}`;

export function importProgressView(project: Project) {
  const progress = project.status === "importing" ? readImportProgress(project.importProgress) : null;
  let label = progress ? { download: "Downloading video", prepare: "Preparing video", upload: "Uploading to storage", transcribe: "Preparing transcript" }[progress.stage] : project.status === "source_ready" && project.preparation && project.preparation !== "ready" ? project.preparation === "failed" ? "Transcript needs attention" : "Preparing transcript" : projectLabels[project.status];
  const percent = progress?.stage === "upload" && progress.totalBytes ? Math.floor(progress.transferredBytes / progress.totalBytes * 100) : null;
  const bytes = progress ? `${videoSize(progress.transferredBytes)}${progress.stage !== "upload" || progress.totalBytes === null ? "" : ` / ${videoSize(progress.totalBytes)}`}` : "";
  let detail = !progress ? "Progress details will appear when available." : progress.stage === "transcribe" ? "Preparing your transcript. This page updates automatically." : progress.stage === "prepare" ? "Checking and preparing your video." :
    progress.stage === "download" ? `${bytes} received` :
    `${bytes} queued for upload${percent === 100 ? ". Waiting for storage confirmation." : ""}`;
  if (progress?.stage === "upload" && project.preparation) {
    label = project.preparation === "transcribing" ? "Processing video" : "Saving video";
  }
  if (progress?.stage === "transcribe") {
    detail = project.preparation === "pending"
      ? "Your transcript is in the queue."
      : (project.transcriptionStage && transcriptionStageMessages[project.transcriptionStage]) || detail;
  }
  return { label, percent, detail };
}

export function reconcileImportProgress(previous: Project | null, next: Project): Project {
  if (!previous || next.status !== "importing" || previous.status !== "importing" || previous.importOperationId !== next.importOperationId) return next;
  const before = readImportProgress(previous.importProgress), after = readImportProgress(next.importProgress);
  if (!before || !after) return next;
  if (after.attempt < before.attempt || (after.attempt === before.attempt &&
      (importStages.indexOf(after.stage) < importStages.indexOf(before.stage) ||
       (after.stage === before.stage && after.transferredBytes < before.transferredBytes)))) {
    return { ...next, importProgress: before };
  }
  return next;
}
