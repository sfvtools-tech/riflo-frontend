import { formatTimestamp } from "../../shared/lib/format.ts";
import { isDate, isId, isKey, isNonNegativeInt, isNonNegativeNumber, isNullableDate, isOneOf, isPositiveInt, isRecord } from "../../shared/lib/validate.ts";
import { readControls, readControlsAvailability, readControlsSnapshot, type GenerationControls, type ControlsAvailability, type ControlsSnapshot } from './generation-controls.ts';
import { readLifecycle, type Lifecycle } from "../account/lifecycle-response.ts";
import { overrideFields, readBrandRequest, type BrandRequest } from "../brand/brand-response.ts";
import { generationStatuses, isTranscriptionStage, type OperationEvent, type TranscriptionStage } from "../../shared/api/operation-stream.ts";
import { ApiError, generationSourceMessages, type StudioApi } from "../../shared/api/client.ts";
import type { IconName } from "../../shared/ui/Icon.tsx";

export type FormatMeta = {
  readonly label: string;
  readonly singularLabel: string;
  readonly icon: IconName;
};

export const formatMeta = {
  x_posts: { label: "X posts", singularLabel: "X post", icon: "message" },
  linkedin_posts: { label: "LinkedIn posts", singularLabel: "LinkedIn post", icon: "briefcase" },
  blogs: { label: "Article", singularLabel: "Article", icon: "article" },
  newsletters: { label: "Newsletter", singularLabel: "Newsletter", icon: "mail" },
  carousels: { label: "Carousel", singularLabel: "Carousel", icon: "slides" },
  short_videos: { label: "Clip", singularLabel: "Clip", icon: "video" },
} as const satisfies Record<string, FormatMeta>;

export type Format = keyof typeof formatMeta;
export const formats = (Object.entries(formatMeta) as [Format, FormatMeta][]).map(
  ([key, meta]) => [key, meta.label] as const,
);
export const isFormat = (value: unknown): value is Format =>
  typeof value === "string" && Object.hasOwn(formatMeta, value);
export const formatLabel = (feature: Format) => formatMeta[feature].label;
export const formatSingularLabel = (feature: Format) => formatMeta[feature].singularLabel;
const transcriptionIntents = ["transcription_retry", "import_transcription"] as const;
export const isTranscriptionBatch = (batch: Pick<Batch, "intent"> | null | undefined): boolean =>
  isOneOf(batch?.intent, transcriptionIntents);
export const batchActive = (batch: Batch | null | undefined) =>
  !!batch && ["queued", "transcribing", "generating"].includes(batch.status);
export type Selection = Partial<Record<Format, number>>;
const brandChannelStatuses = ["applied", "none", "unavailable"] as const;
export type Batch = {
  transcriptReady?: boolean;
  transcriptionStage?: TranscriptionStage;
  controls?: ControlsSnapshot;
  intent?: (typeof transcriptionIntents)[number];
  errorCode?: string | null;
  brand?: {
    status: "applied" | "none" | "unavailable" | "not_applicable";
    writingStatus?: (typeof brandChannelStatuses)[number];
    visualStatus?: (typeof brandChannelStatuses)[number];
  };
  id: string;
  status: (typeof generationStatuses)[number];
  slots: {
    id: string;
    feature: Format;
    status: "pending" | "ready" | "failed";
    errorCode: string | null;
    credits?: number;
    maxCredits?: number;
    deliveredPosts?: number;
  }[];
};
export const retentionModes = ["fixed", "while_paid"] as const;
export type RetentionMode = (typeof retentionModes)[number];
const retentionMode = (value: unknown) => value === undefined || isOneOf(value, retentionModes);
export type ThreadData = { kind: "thread"; status: "ok"; posts: string[]; numbering: "include" | "exclude" };
export type Output = {
  focus?: string;
  data?: ThreadData | Record<string, unknown>;
  deliveredPosts?: number;
  credits?: number;
  requestedMaxPosts?: number;
  retentionMode?: RetentionMode;
  id: string;
  feature: Format;
  text: string;
  createdAt?: string;
  expiresAt: string;
  assets?: {
    id: string;
    contentType: "image/png" | "video/mp4";
    downloadPath: string;
  }[];
};
type ClipSegment = { startSeconds: number; endSeconds: number };
/** Valid clip source segments; older outputs carry one top-level range. */
export function clipSegments(data: Output["data"]): ClipSegment[] {
  const value = data as { segments?: unknown } | undefined;
  const ranges: unknown[] = Array.isArray(value?.segments) ? value.segments : value ? [value] : [];
  return ranges.filter((range): range is ClipSegment => isRecord(range) && isNonNegativeNumber(range.startSeconds) && isNonNegativeNumber(range.endSeconds) && range.endSeconds > range.startSeconds);
}
const clipClock = (seconds: number) => formatTimestamp(Math.floor(seconds)).padStart(5, "0");
/** Source range, first in to last out: `01:12–01:54`. */
export function clipRange(data: Output["data"]): string | null {
  const segments = clipSegments(data);
  return segments.length ? `${clipClock(Math.min(...segments.map(s => s.startSeconds)))}–${clipClock(Math.max(...segments.map(s => s.endSeconds)))}` : null;
}
export function outputThread(output: Output): ThreadData | null {
  return output.feature === "x_posts" && output.data?.kind === "thread" ? output.data as ThreadData : null;
}
export function threadPostText(thread: ThreadData, index: number): string {
  return `${thread.numbering === "include" ? `${index + 1}/${thread.posts.length} ` : ""}${thread.posts[index]}`;
}
export function generationWasReset(batch: Batch | null): boolean {
  return batch?.status === "failed" && batch.slots.length > 0 &&
    batch.slots.every(slot => slot.status === "failed" && slot.errorCode === "generation_reset");
}
const slotFailureMessages: Record<string, string> = {
  ...generationSourceMessages,
  duplicate_generated_output: "The result repeated existing content. Try another focus.",
  insufficient_source: "The selected source didn't have enough spoken content for this format. Try a wider window or another format.",
  caption_render_failed: "Captions couldn't be rendered for this clip. Try again or turn off speech captions.",
  carousel_render_failed: "Carousel slides couldn't be rendered. Try creating it again.",
  video_render_failed: "This video clip couldn't be rendered. Try again or choose another window.",
  incomplete_generated_output: "The output finished incomplete. Try creating it again.",
  source_expired: "The stored video copy expired before generation finished. Restore or re-import the video to try again.",
  generation_expired: "Generation timed out before it finished. Try creating it again.",
  generation_interrupted: "Generation was interrupted before it finished. Try creating it again.",
  length_correction_interrupted: "Generation was interrupted while adjusting length. Try creating it again.",
  attempts_exhausted: "Generation couldn't finish after several attempts. Try again or adjust your options.",
  subscription_required: "Active account access is required to finish this content.",
  allowance_exceeded: "Not enough allowance remained to finish this content.",
  provider_unavailable: "Riflo can't make content right now. We're on it, and no credits were used.",
};
export function generationFailureMessage(batch: Batch | null): string {
  const failure = batch?.slots.find(slot => slot.status === "failed" && slot.errorCode && Object.hasOwn(slotFailureMessages, slot.errorCode));
  return failure?.errorCode ? slotFailureMessages[failure.errorCode] : "Couldn’t create your content.";
}
export function generationHeadline(batch: Batch, content: string): string {
  if (isTranscriptionBatch(batch)) return batch.status === "queued" ? "Waiting to prepare transcript…" : "Preparing transcript…";
  const action = batch.status === "queued" ? "Waiting to start"
    : batch.status === "transcribing" ? "Preparing transcript for" : "Generating";
  return `${action} ${content || "content"}…`;
}
export function readBatch(v: unknown): Batch {
  if (
    !isRecord(v) ||
    !isId(v.id) ||
    !isOneOf(v.status, generationStatuses) ||
    !Array.isArray(v.slots) ||
    !v.slots.every(
      (s) =>
        isRecord(s) &&
        isId(s.id) &&
        isFormat(s.feature) &&
        isOneOf(s.status, ["pending", "ready", "failed"] as const) &&
        (s.errorCode === null || typeof s.errorCode === "string"),
    )
  )
    throw new Error("Unexpected generation progress.");
  if (v.transcriptReady !== undefined && typeof v.transcriptReady !== "boolean") throw new Error("Unexpected transcript readiness.");
  if (v.transcriptionStage !== undefined && !isTranscriptionStage(v.transcriptionStage)) throw new Error("Unexpected transcription stage.");
  if (v.intent !== undefined && (!isOneOf(v.intent, transcriptionIntents) || v.slots.length !== 0 || isOneOf(v.status, ["generating", "partial"] as const))) throw new Error("Unexpected transcription progress.");
  if (v.errorCode !== undefined && v.errorCode !== null && typeof v.errorCode !== "string") throw new Error("Unexpected transcription error.");
  if (
    v.brand !== undefined &&
    (
      !isRecord(v.brand) ||
      !isOneOf(v.brand.status, ["applied", "none", "unavailable", "not_applicable"] as const) ||
      (v.brand.writingStatus !== undefined && !isOneOf(v.brand.writingStatus, brandChannelStatuses)) ||
      (v.brand.visualStatus !== undefined && !isOneOf(v.brand.visualStatus, brandChannelStatuses))
    )
  ) throw new Error("Unexpected generation preferences.");
  for (const slot of v.slots) {
    if (slot.credits !== undefined && !isNonNegativeInt(slot.credits)) throw new Error("Unexpected generation credits.");
    if (slot.maxCredits !== undefined && (slot.feature !== "x_posts" || !isPositiveInt(slot.maxCredits) || slot.maxCredits < 2 || slot.credits === undefined || slot.credits > slot.maxCredits)) throw new Error("Unexpected thread reservation.");
    if (slot.deliveredPosts !== undefined && (slot.feature !== "x_posts" || slot.status !== "ready" || !isPositiveInt(slot.deliveredPosts) || slot.credits !== slot.deliveredPosts || slot.maxCredits === undefined || slot.deliveredPosts > slot.maxCredits)) throw new Error("Unexpected thread delivery.");
  }
  if (v.controls !== undefined) readControlsSnapshot(v.controls);
  return v as Batch;
}
export function readOutputs(v: unknown, projectId: string): Output[] {
  if (
    !Array.isArray(v) ||
    !v.every(
      (o) =>
        isRecord(o) &&
        isId(o.id) &&
        isFormat(o.feature) &&
        typeof o.text === "string" &&
        isDate(o.expiresAt) &&
        (o.createdAt === undefined || isDate(o.createdAt)) &&
        retentionMode(o.retentionMode) &&
        (o.focus === undefined || o.focus === null || typeof o.focus === "string") &&
        (o.assets === undefined ||
          (Array.isArray(o.assets) &&
            o.assets.every(
              (a) =>
                isRecord(a) &&
                isId(a.id) &&
                isOneOf(a.contentType, ["image/png", "video/mp4"] as const) &&
                a.downloadPath ===
                  `/v1/projects/${projectId}/outputs/${o.id}/assets/${a.id}/download`,
            ))),
    )
  )
    throw new Error("Unexpected generated content.");
  for (const output of v) {
    const data = output.data;
    const thread = isRecord(data) && data.kind === "thread";
    if (!thread) {
      if ([output.deliveredPosts, output.requestedMaxPosts].some(value => value !== undefined)) throw new Error("Unexpected thread metadata.");
      if (output.credits !== undefined && !isNonNegativeInt(output.credits)) throw new Error("Unexpected generation credits.");
      continue;
    }
    if (output.feature !== "x_posts" || data.status !== "ok" || !isOneOf(data.numbering, ["include", "exclude"] as const) ||
        !Array.isArray(data.posts) || data.posts.length < 1 || !data.posts.every(post => typeof post === "string" && post.trim().length > 0) ||
        !isPositiveInt(output.requestedMaxPosts) || output.requestedMaxPosts < 2 ||
        output.deliveredPosts !== data.posts.length || output.deliveredPosts > output.requestedMaxPosts || output.credits !== output.deliveredPosts || output.assets?.length) {
      throw new Error("Unexpected generated thread.");
    }
    const parsed = data as ThreadData;
    if (output.text !== parsed.posts.map((_, index) => threadPostText(parsed, index)).join("\n\n")) throw new Error("Unexpected thread text.");
  }
  return v.map(({ focus, ...output }) => typeof focus === "string" && focus.trim() ? { ...output, focus: focus.trim() } : output) as Output[];
}

export type GenerationSnapshot = { batch: Batch | null; outputs: Output[]; known: boolean };
export function generationNoticeMatches(batch: Batch | null, notice: OperationEvent): boolean {
  return !!batch && notice.event !== "terminal" && notice.operation.id === batch.id &&
    notice.progress?.status === batch.status &&
    notice.progress.ready === batch.slots.filter(slot => slot.status === "ready").length &&
    notice.progress.failed === batch.slots.filter(slot => slot.status === "failed").length;
}
const settle = <T>(promise: Promise<T>): Promise<PromiseSettledResult<T>> =>
  promise.then(
    value => ({ status: "fulfilled" as const, value }),
    reason => ({ status: "rejected" as const, reason }),
  );
export async function readGenerationResults(api: StudioApi, projectId: string, signal: AbortSignal, snapshot?: GenerationSnapshot, notice?: OperationEvent) {
  const hasMissingReady = (batch: Batch | null | undefined) => !!batch?.slots.some(slot => slot.status === "ready" && !snapshot?.outputs.some(output => output.id === slot.id));
  if (snapshot?.known && !hasMissingReady(snapshot.batch) && notice && generationNoticeMatches(snapshot.batch, notice)) {
    signal.throwIfAborted();
    return [{ status: "fulfilled", value: snapshot.batch && { ...snapshot.batch, ...(notice.progress?.transcriptReady !== undefined ? { transcriptReady: notice.progress.transcriptReady } : {}), transcriptionStage: notice.progress?.transcriptionStage } }, { status: "fulfilled", value: snapshot.outputs }] as const;
  }
  const progress = await settle(
    api(`/v1/projects/${projectId}/generation`, signal).then(readBatch).catch(cause => {
      if (cause instanceof ApiError && cause.code === "generation_not_found") return null;
      throw cause;
    }),
  );
  signal.throwIfAborted();
  const next = progress.status === "fulfilled" ? progress.value : null;
  if (snapshot?.known && notice?.progress && notice.event !== "terminal" && progress.status === "fulfilled" && !hasMissingReady(next)) {
    return [progress, { status: "fulfilled", value: snapshot.outputs }] as const;
  }
  // Read outputs after progress so completion cannot be paired with an older output list.
  const saved = await settle(
    api(`/v1/projects/${projectId}/outputs`, signal).then(value => readOutputs(value, projectId)),
  );
  signal.throwIfAborted();
  return [progress, saved] as const;
}
export function pendingBatch(
  storage: Storage | null,
  identity: string,
  project: string,
) {
  const key = `riflo:batch:${identity}:${project}`;
  return {
    read(): { key: string; selection: Selection; brand?: BrandRequest; controls?: GenerationControls } | null {
      try {
        if (!storage) return null;
        const v = JSON.parse(storage.getItem(key) || "null");
        if (
          !isRecord(v) ||
          !isKey(v.key) ||
          !isRecord(v.selection) ||
          !Object.entries(v.selection).every(
            ([k, n]) => isFormat(k) && isNonNegativeInt(n),
          ) ||
          !Object.values(v.selection).some((n) => (n as number) > 0)
        )
          return null;
        if (v.brand !== undefined) readBrandRequest(v.brand);
        // Batches saved before the backend switched to null kept clip duration "auto"; resend it as null.
        const video = isRecord(v.controls) && isRecord(v.controls.formats) ? v.controls.formats.short_videos : undefined;
        if (isRecord(video) && video.duration === 'auto') video.duration = null;
        if (v.controls !== undefined) readControls(v.controls, v.selection as Selection, { minVideoWindowSeconds: 0 });
        return v as { key: string; selection: Selection; brand?: BrandRequest; controls?: GenerationControls };
      } catch {
        return null;
      }
    },
    save(v: { key: string; selection: Selection; brand?: BrandRequest; controls?: GenerationControls }) {
      if (!storage) throw new Error("Browser session storage is unavailable.");
      storage.setItem(key, JSON.stringify(v));
    },
    clear(requestKey?: string) {
      if (!storage) return;
      if (requestKey) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(storage.getItem(key) || "null");
        } catch {
          parsed = null;
        }
        if (!isRecord(parsed) || parsed.key !== requestKey) return;
      }
      storage.removeItem(key);
    },
  };
}

export type WritingPreferenceOptions = {
  languages: string[];
  limits: { audience: number; voice: number; language: number; spelling: number };
};
export type SuggestedMoment = {
  id: string;
  title: string;
  hook: string;
  payoff: string;
  summary: string;
  startSeconds: number;
  endSeconds: number;
};
export type Availability = {
  controls?: ControlsAvailability;
  lifecycle?: Lifecycle;
  credits?: { remaining: number; costs: Record<Format, number> };
  access: { active: boolean; reason: string; expiresAt: string | null };
  preferences: WritingPreferenceOptions;
  transcription?: { status: "ready" | "processing" | "failed" | "not_started" | "unavailable"; retryAvailable: boolean; reason: string; errorCode?: string | null };
  sourceAvailable: boolean;
  transcriptAvailable: boolean;
  sourceExpiresAt: string | null;
  transcriptExpiresAt: string | null;
  transcriptRetentionMode?: RetentionMode;
  moments?: SuggestedMoment[];
  activeBatch: boolean;
  outputs: Record<Format, { available: boolean; reason: string }>;
};
export const availabilityMessages: Record<string, string> = {
  generation_not_configured: "Generation is currently unavailable.",
  feature_not_implemented: "This format is currently unavailable.",
  transcription_not_retryable: "This video could not be transcribed. Choose another source.",
  generation_in_progress: "Generation is already in progress.",
  requires_reimport: "Import the video again to create this format.",
  transcript_not_ready: "Prepare the transcript before creating content.",
  source_not_ready: "Available once your video is imported.",
  subscription_required: "Active account access is required.",
  feature_not_in_plan: "Not included in your plan.",
  allowance_exceeded: "Your remaining allowance has been used.",
};
export function readAvailability(value: unknown): Availability {
  if (!isRecord(value) || !isRecord(value.access) ||
      typeof value.access.active !== "boolean" || typeof value.access.reason !== "string" || !isNullableDate(value.access.expiresAt) ||
      !isRecord(value.preferences) || !Array.isArray(value.preferences.languages) ||
      !value.preferences.languages.every(item => typeof item === "string" && item.trim().length > 0) ||
      !isRecord(value.preferences.limits) ||
      !overrideFields.every(field => isPositiveInt((value.preferences as WritingPreferenceOptions).limits[field]))) throw new Error("Unexpected generation availability.");
  if (typeof value.sourceAvailable !== "boolean" || typeof value.transcriptAvailable !== "boolean" || typeof value.activeBatch !== "boolean" || !isNullableDate(value.sourceExpiresAt) || !isNullableDate(value.transcriptExpiresAt) || !isRecord(value.outputs) || !formats.every(([feature]) => {
    const item = (value.outputs as Record<string, unknown>)[feature];
    return isRecord(item) && typeof item.available === "boolean" && isOneOf(item.reason, ["available", ...Object.keys(availabilityMessages)]) && item.available === (item.reason === "available");
  })) {
    throw new Error("Unexpected generation availability.");
  }
  if (!retentionMode(value.transcriptRetentionMode)) throw new Error("Unexpected transcript retention.");
  if (value.lifecycle !== undefined) readLifecycle(value.lifecycle);
  if (value.transcription !== undefined) {
    const t = value.transcription;
    if (!isRecord(t) || !isOneOf(t.status, ["ready", "processing", "failed", "not_started", "unavailable"] as const) || typeof t.retryAvailable !== "boolean" || !isOneOf(t.reason, ["available", "transcript_ready", "generation_in_progress", "transcription_not_retryable", "transcription_not_failed", "generation_not_configured", "requires_reimport", "source_not_ready", "subscription_required"] as const) || (t.errorCode !== undefined && t.errorCode !== null && typeof t.errorCode !== "string") || (t.retryAvailable && (t.status !== "failed" || t.reason !== "available"))) throw new Error("Unexpected transcription availability.");
  }
  if (value.credits !== undefined) {
    const credits = value.credits;
    if (!isRecord(credits) || !isNonNegativeInt(credits.remaining) ||
        !isRecord(credits.costs) || !formats.every(([key]) => isPositiveInt((credits.costs as Record<string, unknown>)[key]))) throw new Error("Unexpected creation credits.");
  }
  if (value.controls !== undefined) readControlsAvailability(value.controls);
  if (value.moments !== undefined) {
    if (!Array.isArray(value.moments) || !value.moments.every(item =>
      isRecord(item) && isId(item.id) &&
      (["title", "summary"] as const).every(field => typeof item[field] === "string" && (item[field] as string).trim().length > 0) &&
      (["hook", "payoff"] as const).every(field => item[field] === undefined || item[field] === null || typeof item[field] === "string") &&
      isNonNegativeNumber(item.startSeconds) && isNonNegativeNumber(item.endSeconds) && item.endSeconds > item.startSeconds,
    )) throw new Error("Unexpected suggested moments.");
    if (value.moments.some(item => typeof item.hook !== "string" || typeof item.payoff !== "string")) {
      return {
        ...value,
        moments: value.moments.map(item => ({ ...item, hook: item.hook ?? "", payoff: item.payoff ?? "" })),
      } as Availability;
    }
  }
  return value as Availability;
}
