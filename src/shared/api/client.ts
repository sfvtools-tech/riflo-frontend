import { isDate, isNonNegativeNumber, isPositiveInt, isRecord } from "../lib/validate.ts";
import { NetworkError, consumeOperation, readOperation, type OperationEvent, type Operation } from "./operation-stream.ts";
export { NetworkError };
export const generationSourceMessages: Record<string, string> = {
  unsupported_focus: "The selected source does not support this focus. Try a focus supported by the source.",
  source_window_conflict: "This source window cannot preserve complete speech or necessary context. Choose another window.",
  source_window_empty: "This source window contains no complete spoken words. Choose another window.",
};
const sourceMessages: Record<string, string> = {
  ...generationSourceMessages,
  invalid_generation_controls: "Check your generation choices and source window before trying again.",
  generation_defaults_unavailable: "Generation defaults are temporarily unavailable. Please try again.",
  generation_threads_unavailable: "Threads require shared creation credits. Choose Single post or check your account access.",
  source_changed: "The original video has changed. Import it as a new project to keep existing transcripts and outputs separate.",
  source_identity_unverified: "We cannot verify that this video matches the saved transcript. Import it as a new project.",
  source_restore_not_available: "This source cannot currently be restored. Refresh the project or import the video as a new project.",
  trial_identity_required: "Sign out, then sign in with a verified Google account to start a trial.",
  trial_already_used: "This Google account has already used its trial. Sign in to the original Riflo account or use paid access.",
  trial_work_limited: "This trial has reached its processing request limit. Paid access remains available.",
  trial_rate_limited: "Too many trial requests. Please wait before trying again.",
  trial_not_configured: "Trial processing is awaiting setup. Please try again later.",
  transcription_not_retryable: "This video could not be transcribed. Open the original or choose another source.",
  transcript_not_ready: "Prepare the transcript before creating content.",
  transcription_not_failed: "Transcription is no longer failed. Refresh to check its progress.",
  brand_unavailable: "Brand settings are temporarily unavailable. You can still create content with source defaults.",
  retry_cooldown: "Please wait before retrying this import.",
  import_not_failed: "This import is no longer failed. Refresh the project to check its progress.",
  requires_reimport: "The original video has expired. Import it again to create this format.",
  generation_in_progress: "Generation is already in progress. Check its results before starting more work.",
  allowance_exceeded:
    "This selection exceeds your remaining allowance. Choose fewer outputs or another source.",
  queue_full:
    "Your processing queue is full. Wait for current work to finish, then try again.",
  observation_busy:
    "Too many live progress tabs are open or updates are busy. Close extra Riflo tabs and try again.",
  observation_unavailable:
    "Live progress updates are temporarily unavailable. Refresh to check the latest status.",
  drive_unavailable:
    "Google Drive is temporarily unavailable. Please try again in a moment.",
  service_unavailable:
    "Riflo is temporarily unavailable. Please try again in a moment.",
  source_validation_busy:
    "Video checks are busy right now. Please try again in a moment.",
  asset_download_busy:
    "Downloads are busy right now. Please try again in a moment.",
  asset_download_unavailable:
    "This download is temporarily unavailable. Please try again in a moment.",
  asset_not_found:
    "This file could not be opened. It may have expired. Try again.",
  retention_unavailable:
    "This content is no longer within its retention window. Refresh the project to check its current status.",
  lifecycle_conflict:
    "Your account access state changed. Refresh the page and try again.",
  invalid_lifecycle:
    "Your account access state could not be verified. Refresh the page and try again.",
  request_unresolved:
    "This request is still being processed. Refresh to check its status before trying again.",
  internal_error:
    "Something went wrong on our side. Please try again.",
  subscription_required:
    "Active account access is needed to start new work. Saved results remain available.",
  feature_not_in_plan:
    "This format is not included in your account access. Choose another format.",
  feature_unavailable:
    "This output format is not available. Choose another format.",
  invalid_outputs:
    "Choose output counts within your current allowance and batch limits.",
  source_not_ready:
    "The source is not ready for generation. Refresh the project to check its progress.",
  idempotency_conflict:
    "This request does not match the saved request. Refresh to check the original work before trying again.",
  project_not_found: "This project is no longer available to your account.",
  invalid_source: "Choose a supported video source and check its link again.",
  stale_connection:
    "Your Drive connection changed. Refresh its status before checking the video again.",
  drive_reconnect_required: "Reconnect Google Drive, then select this file in the Picker.",
  drive_invalid_response: "Google Drive returned an unexpected response. Please try again.",
  unsupported_video: "Choose a downloadable video outside the trash.",
  invalid_video: "This file is not a valid video Riflo can process. Choose another video.",
  source_decode_limits_exceeded:
    "This video could not be processed within Riflo’s video limits. Try exporting a standard video file and importing it again.",
  source_processing_timeout:
    "Processing this video took too long. Try again or choose a shorter video.",
  import_interrupted:
    "This import was interrupted before it finished. Retry the import to continue.",
  worker_interrupted:
    "Processing was interrupted before it finished. Please try again.",
  import_expired:
    "This import timed out before finishing. Retry the import or start a new one.",
  source_too_large: "This video exceeds your source limits. Choose a smaller video.",
  source_too_long: "This video exceeds your source limits. Choose a shorter video.",
  drive_file_unavailable:
    "This Drive video is unavailable. Check its access or choose another video.",
  invalid_youtube_link:
    "Use a link to one YouTube video or Short, without a playlist.",
  youtube_video_restricted:
    "Choose a public or unlisted video without age, sign-in or live restrictions.",
  youtube_video_unavailable:
    "This YouTube video is unavailable. Check the link or choose another video.",
  youtube_verification_required:
    "YouTube could not verify access to this video. Riflo could not import it.",
  youtube_download_failed:
    "YouTube could not provide this video to Riflo.",
  youtube_invalid_response:
    "YouTube returned an unexpected response. Please try again.",
  youtube_not_configured:
    "YouTube imports are awaiting setup. Please try again later.",
};

export type RetryAllowance = { requiredSeconds: number; remainingSeconds: number };
export function readRetryAllowance(value: unknown): RetryAllowance | null {
  if (!isRecord(value)) return null;
  const { requiredSeconds, remainingSeconds } = value;
  if (![requiredSeconds, remainingSeconds].every(seconds => isNonNegativeNumber(seconds) && seconds <= Number.MAX_SAFE_INTEGER)) return null;
  return { requiredSeconds: requiredSeconds as number, remainingSeconds: remainingSeconds as number };
}

export class ApiError extends Error {
  status: number;
  code: string;
  retryAfterSeconds: number | null;
  allowance: RetryAllowance | null;
  readonly idempotencyNotCommitted?: boolean;
  acceptedOperation?: Operation;
  constructor(status: number, code: string, message: string, retryAfterSeconds: number | null = null, allowance: RetryAllowance | null = null, idempotencyNotCommitted?: boolean) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.allowance = allowance;
    this.idempotencyNotCommitted = idempotencyNotCommitted;
  }
}

export const isAccessDenied = (cause: unknown) =>
  cause instanceof ApiError && [401, 403, 404].includes(cause.status);

export const isUnauthorized = (cause: unknown) =>
  cause instanceof ApiError && cause.status === 401;

export const isAbortError = (cause: unknown, signal?: AbortSignal) =>
  Boolean(signal?.aborted) || ((cause instanceof Error || cause instanceof DOMException) && cause.name === "AbortError");

export const isNetworkError = (cause: unknown): cause is NetworkError =>
  cause instanceof NetworkError;

type TokenSession = {
  getToken: (forceRefresh?: boolean) => Promise<string>;
  isCurrent: () => boolean;
};
const thumbnailPath = /^\/v1\/projects\/[A-Za-z0-9_-]{1,128}\/thumbnail(?:\?v=\d{1,9})?$/;
const outputDownloadPath = /^\/v1\/projects\/[A-Za-z0-9_-]{1,128}\/outputs\/[A-Za-z0-9_-]{1,128}\/download$/;
const assetDownloadPath = /^\/v1\/projects\/[A-Za-z0-9_-]{1,128}\/outputs\/[A-Za-z0-9_-]{1,128}\/assets\/[A-Za-z0-9_-]{1,128}\/download$/;
const assetFilePath = /^\/v1\/projects\/[A-Za-z0-9_-]{1,128}\/outputs\/[A-Za-z0-9_-]{1,128}\/assets\/[A-Za-z0-9_-]{1,128}\/file$/;

const signedAssetOrigin = "https://storage.googleapis.com";

function isSignedAssetUrl(value: string) {
  if (!value.startsWith("https://") || value.includes("\\")) return false;
  if (value.slice(8).split(/[/?#]/, 1)[0]!.includes("@")) return false;
  try {
    const url = new URL(value);
    return url.origin === signedAssetOrigin && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function createApi(
  session: TokenSession,
  fetcher: typeof fetch = fetch,
  baseUrl: string = import.meta.env?.VITE_API_BASE_URL ?? "",
  allowLocalAssetFile: boolean = import.meta.env?.DEV ?? false,
) {
  if (baseUrl) {
    const url = new URL(baseUrl);
    if (url.protocol !== "https:" || url.origin !== baseUrl || url.username || url.password) throw new Error("API base URL must be an HTTPS origin.");
  }
  // Snapshots last only as long as this signed-in studio. Every visit still reads the server.
  const snapshots = new Map<string, unknown>();
  const reads = new Map<string, number>();
  let readSeq = 0;
  let revision = 0;
  // Passive listeners (the app shell) re-read snapshots after they change; they never trigger reads.
  const snapshotListeners = new Set<() => void>();
  const notify = () => { for (const listener of snapshotListeners) listener(); };
  const invalidate = () => { revision++; snapshots.clear(); notify(); };
  const operationKey = (operation: Operation) => `${operation.projectId}/${operation.kind}/${operation.id}`;
  const commands = new Map<string, { listeners: Set<(event: OperationEvent) => void>; latest?: OperationEvent; done: Promise<void>; abort: () => void }>();
  const check = (signal?: AbortSignal) => {
    signal?.throwIfAborted();
    if (!session.isCurrent()) {
      throw new DOMException("The signed-in account changed.", "AbortError");
    }
  };
  // Library posters match the backend's 4-per-account thumbnail cap.
  const createSlots = (limit: number) => {
    let active = 0;
    const waiters: Array<() => void> = [];
    return {
      acquire(signal?: AbortSignal) {
        check(signal);
        if (active < limit) { active++; return Promise.resolve(); }
        return new Promise<void>((resolve, reject) => {
          const wake = () => { signal?.removeEventListener("abort", onAbort); active++; resolve(); };
          const onAbort = () => {
            const index = waiters.indexOf(wake);
            if (index !== -1) waiters.splice(index, 1);
            try { signal!.throwIfAborted(); } catch (cause) { reject(cause); }
          };
          waiters.push(wake);
          signal?.addEventListener("abort", onAbort, { once: true });
        });
      },
      release() {
        active--;
        waiters.shift()?.();
      },
    };
  };
  const thumbnailSlots = createSlots(4);
  const parseRetryAfter = (response: Response) => {
    const header = response.headers.get("Retry-After");
    const seconds = header && /^\d+$/.test(header) ? Number(header) : null;
    return seconds !== null && Number.isSafeInteger(seconds) ? seconds : null;
  };
  const statusFallback = (status: number, code: string, fallback: string) =>
    status === 401
      ? "Your sign-in could not be verified. Sign out and try again."
      : status === 403
        ? "Your account does not have access to this action."
        : status === 503
          ? code.endsWith("_not_configured")
            ? "This service is awaiting setup. Please try again later."
            : "Riflo is temporarily unavailable. Please try again in a moment."
          : fallback;
  const wrapTokenError = (cause: unknown) =>
    isRecord(cause) && cause.code === "auth/network-request-failed"
      ? new NetworkError(undefined, { cause })
      : cause;
  const wrapFetchError = (cause: unknown, signal?: AbortSignal) =>
    cause instanceof NetworkError
      ? cause
      : cause instanceof TypeError && !signal?.aborted
        ? new NetworkError(undefined, { cause })
        : cause;
  async function request<T>(
    path: string,
    signal?: AbortSignal,
    options?: { method: "POST" | "DELETE" | "GET" | "PUT"; body?: unknown; key?: string; onEvent?: (event: OperationEvent) => void },
  ): Promise<T> {
    if (!/^\/v1\/[a-zA-Z0-9_/-]+$/.test(path)) {
      throw new Error("Invalid API path.");
    }
    const requestRevision = revision;
    const isRead = !options || options.method === "GET";
    const read = isRead ? ++readSeq : 0;
    if (isRead) {
      reads.set(path, read);
    } else {
      invalidate();
    }
    try {
    let response!: Response;
    for (let attempt = 0; ; attempt++) {
      let token: string;
      try {
        token = await session.getToken(attempt > 0);
      } catch (cause) {
        throw wrapTokenError(cause);
      }
      check(signal);
      try {
        response = await fetcher(`${baseUrl}${path}`, {
          method: options?.method ?? "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            ...(options?.onEvent ? { Accept: "text/event-stream" } : {}),
            ...(options?.body !== undefined
              ? { "Content-Type": "application/json" }
              : {}),
            ...(options?.key ? { "Idempotency-Key": options.key } : {}),
          },
          body:
            options?.body === undefined ? undefined : JSON.stringify(options.body),
          credentials: "same-origin",
          cache: "no-store",
          signal,
        });
      } catch (cause) {
        throw wrapFetchError(cause, signal);
      }
      check(signal);
      if (response.status === 401 && attempt === 0) {
        await response.body?.cancel().catch(() => {});
        continue;
      }
      break;
    }
    if (response.ok && options?.onEvent) {
      await consumeOperation(response, event => { check(signal); options.onEvent!(event); }, () => check(signal));
      return undefined as T;
    }
    const body: unknown = await response.json().catch(() => null);
    check(signal);
    if (!response.ok) {
      if ([401, 403].includes(response.status)) {
        invalidate();
      } else if (response.status === 404) {
        snapshots.delete(path);
      }
      const detail = isRecord(body) && isRecord(body.error) ? body.error : null;
      const code = detail && "code" in detail ? String(detail.code) : "request_failed";
      const allowanceAction = response.status === 403 && code === "allowance_exceeded" && options?.method === "POST"
        ? path === "/v1/projects"
          ? "import this video"
          : /^\/v1\/projects\/[A-Za-z0-9_-]+\/restore-source$/.test(path)
            ? "restore this source"
            : /^\/v1\/projects\/[A-Za-z0-9_-]+\/retry-import$/.test(path)
              ? "retry this import"
              : null
        : null;
      const allowance = allowanceAction && detail ? readRetryAllowance(detail.allowance) : null;
      const error = new ApiError(
        response.status,
        code,
        (allowanceAction
          ? `Not enough source video allowance remains to ${allowanceAction}. Other imported videos may have allowance reserved.`
          : sourceMessages[code]) ?? statusFallback(response.status, code, "The request did not finish. Please try again."),
        parseRetryAfter(response),
        allowance,
        typeof detail?.idempotencyNotCommitted === "boolean" ? detail.idempotencyNotCommitted : undefined,
      );
      if (response.status === 409 && code === "operation_superseded" && detail?.accepted === true) {
        error.acceptedOperation = readOperation(detail.operation);
      }
      throw error;
    }
    if (!isRecord(body) || !("data" in body)) {
      throw new ApiError(
        502,
        "invalid_response",
        "The server returned an unexpected response.",
      );
    }
    if (!options && revision === requestRevision && reads.get(path) === read) {
      snapshots.delete(path);
      snapshots.set(path, body.data);
      if (snapshots.size > 50) {
        snapshots.delete(snapshots.keys().next().value!);
      }
      notify();
    }
    if (options && options.method !== "GET") {
      invalidate();
      if (options.method === "PUT" && (path === "/v1/brand" || path === "/v1/generation-defaults")) {
        snapshots.set(path, body.data);
        notify();
      }
    }
    return body.data as T;
    } finally {
      if (isRead && reads.get(path) === read) reads.delete(path);
    }
  }
  async function assetUrl(path: string, signal?: AbortSignal): Promise<{ url: string; expiresAt: string }> {
    if (!assetDownloadPath.test(path)) throw new Error("Invalid download path.");
    const data = await request<unknown>(path, signal, { method: "GET" });
    if (
      !isRecord(data) ||
      typeof data.url !== "string" ||
      (!isSignedAssetUrl(data.url) && !(allowLocalAssetFile && assetFilePath.test(data.url))) ||
      !isDate(data.expiresAt)
    ) {
      throw new ApiError(502, "invalid_response", "The server returned an unexpected response.");
    }
    return { url: data.url, expiresAt: data.expiresAt };
  }
  return Object.assign(request, {
    submit(path: string, signal: AbortSignal, command: { body?: unknown; key: string }, accepted: (operation: Operation) => void, keepOpen = false): Promise<Operation> {
      const controller = new AbortController();
      const abort = () => controller.abort();
      signal.addEventListener("abort", abort, { once: true });
      let resolved: Operation | undefined;
      const visibilityChanged = () => { if (resolved && document.hidden) abort(); };
      if (typeof document !== "undefined") document.addEventListener("visibilitychange", visibilityChanged);
      if (signal.aborted) abort();
      return new Promise((resolve, reject) => {
        let done!: Promise<void>;
        let entry: { listeners: Set<(event: OperationEvent) => void>; latest?: OperationEvent; done: Promise<void>; abort: () => void } | undefined;
        const listeners = new Set<(event: OperationEvent) => void>();
        const accept = (operation: Operation) => {
          signal.throwIfAborted();
          const expected = path === "/v1/projects" ? null : path.split("/")[3];
          if (operation.kind !== ((path.endsWith("/generate") || path.endsWith("/retry-transcription")) ? "generation" : "import") || (expected && operation.projectId !== expected)) throw new Error("Unexpected accepted operation.");
          resolved = operation;
          const keep = keepOpen && !(typeof document !== "undefined" && document.hidden);
          if (keep) {
            entry = { listeners, done, abort };
            commands.set(operationKey(operation), entry);
          }
          try { accepted(operation); resolve(operation); } catch (cause) { reject(cause); abort(); }
          if (!keep) abort();
        };
        done = request<void>(path, controller.signal, { method: "POST", ...command, onEvent: event => {
          if (event.event === "accepted" && !resolved) accept(event.operation);
          if (entry) entry.latest = event;
          for (const listener of listeners) listener(event);
          if (event.event === "terminal") abort();
        } }).catch(cause => {
          if (!resolved && cause instanceof ApiError && cause.acceptedOperation) {
            try { accept(cause.acceptedOperation); } catch (error) { reject(error); }
          } else if (!resolved) reject(controller.signal.aborted && !signal.aborted && session.isCurrent()
            ? new Error(path.endsWith("/restore-source")
              ? "We could not confirm whether restoration started. Check its status before trying again."
              : "We could not confirm whether this request started. Check its status before trying again.")
            : cause);
          else if (!controller.signal.aborted) for (const listener of listeners) listener({ event: "stream_error", operation: resolved, code: cause instanceof ApiError && cause.status === 401 ? "authentication_required" : "observation_unavailable" });
        }).finally(() => {
          if (!resolved) reject(new Error("The request ended before acceptance could be confirmed."));
          if (resolved && entry && commands.get(operationKey(resolved)) === entry) commands.delete(operationKey(resolved));
          signal.removeEventListener("abort", abort);
          if (typeof document !== "undefined") document.removeEventListener("visibilitychange", visibilityChanged);
        });
      });
    },
    async stream(path: string, signal: AbortSignal, onEvent: (event: OperationEvent) => void) {
      const match = /^\/v1\/projects\/([A-Za-z0-9_-]+)\/operations\/(import|generation)\/([A-Za-z0-9_-]+)\/events$/.exec(path);
      if (!match) throw new Error("Invalid stream path.");
      const active = commands.get(`${match[1]}/${match[2]}/${match[3]}`);
      if (!active) return request<void>(path, signal, { method: "GET", onEvent });
      check(signal);
      active.listeners.add(onEvent);
      let finish!: () => void;
      const detached = new Promise<void>(resolve => { finish = resolve; });
      const onAbort = () => {
        active.listeners.delete(onEvent);
        if (active.listeners.size === 0) active.abort();
        finish();
      };
      signal.addEventListener("abort", onAbort, { once: true });
      try {
        if (active.latest) onEvent(active.latest);
        await Promise.race([active.done, detached]);
      } finally {
        active.listeners.delete(onEvent);
        signal.removeEventListener("abort", onAbort);
      }
    },
    onSnapshot(listener: () => void) {
      snapshotListeners.add(listener);
      return () => { snapshotListeners.delete(listener); };
    },
    snapshot<T>(path: string, parse: (value: unknown) => T): T | null {
      if (!session.isCurrent()) {
        snapshots.clear();
        return null;
      }
      if (!snapshots.has(path)) return null;
      try {
        return parse(snapshots.get(path));
      } catch {
        snapshots.delete(path);
        return null;
      }
    },
    assetUrl,
    async blob(path: string, contentType: string, signal?: AbortSignal) {
      const readBlob = async (response: Response) => {
        if (response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== contentType.toLowerCase()) {
          await response.body?.cancel().catch(() => {});
          throw new Error("Unexpected file type.");
        }
        let blob: Blob;
        try {
          blob = await response.blob();
        } catch (cause) {
          throw wrapFetchError(cause, signal);
        }
        check(signal);
        return blob;
      };
      let targetPath = path;
      if (assetDownloadPath.test(path)) {
        const link = await assetUrl(path, signal);
        if (!link.url.startsWith("/v1/")) {
          check(signal);
          let response: Response;
          try {
            response = await fetcher(link.url, {
              credentials: "omit",
              cache: "no-store",
              redirect: "error",
              signal,
            });
          } catch (cause) {
            throw wrapFetchError(cause, signal);
          }
          check(signal);
          if (!response.ok) {
            await response.body?.cancel().catch(() => {});
            throw new ApiError(
              response.status,
              "download_failed",
              "This file could not be opened. It may have expired. Try again.",
            );
          }
          return readBlob(response);
        }
        targetPath = link.url;
      }
      const thumbnail = thumbnailPath.test(targetPath);
      if (!thumbnail && !outputDownloadPath.test(targetPath) && !(allowLocalAssetFile && assetFilePath.test(targetPath))) {
        throw new Error("Invalid download path.");
      }
      if (thumbnail) await thumbnailSlots.acquire(signal);
      try {
        check(signal);
        let response!: Response;
        for (let attempt = 0; ; attempt++) {
          let token: string;
          try {
            token = await session.getToken(attempt > 0);
          } catch (cause) {
            throw wrapTokenError(cause);
          }
          check(signal);
          try {
            response = await fetcher(`${baseUrl}${targetPath}`, {
              headers: { Authorization: `Bearer ${token}` },
              credentials: "same-origin",
              // Versioned posters are immutable on the server, so let the browser cache keep them.
              cache: thumbnail ? "default" : "no-store",
              redirect: "error",
              signal,
            });
          } catch (cause) {
            throw wrapFetchError(cause, signal);
          }
          check(signal);
          if (response.status === 401 && attempt === 0) {
            await response.body?.cancel().catch(() => {});
            continue;
          }
          break;
        }
        if (!response.ok) {
          if ([401, 403].includes(response.status)) invalidate();
          const body: unknown = await response.json().catch(() => null);
          check(signal);
          const detail = isRecord(body) && isRecord(body.error) ? body.error : null;
          const code = detail && "code" in detail ? String(detail.code) : "download_failed";
          const fallback = "This file could not be opened. It may have expired. Try again.";
          throw new ApiError(
            response.status,
            code,
            sourceMessages[code] ?? (detail || [401, 403].includes(response.status) ? statusFallback(response.status, code, fallback) : fallback),
            parseRetryAfter(response),
          );
        }
        return await readBlob(response);
      } finally {
        if (thumbnail) thumbnailSlots.release();
      }
    },
    fontUrl(family: string, weight: 400 | 700) {
      const slug = family.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      if (!slug) throw new Error("Invalid font family.");
      return `${baseUrl}/v1/brand/fonts/${slug}/${weight}.ttf`;
    },
  });
}

export type StudioApi = ReturnType<typeof createApi>;
export function errorMessage(error: unknown) {
  if (error instanceof ApiError && !(error.message && ["allowance_exceeded", "trial_rate_limited", "observation_unavailable"].includes(error.code)) && sourceMessages[error.code]) return sourceMessages[error.code];
  if (error instanceof ApiError && error.code === "trial_rate_limited" && isPositiveInt(error.retryAfterSeconds)) {
    return `${error.message} Try again in ${error.retryAfterSeconds} ${error.retryAfterSeconds === 1 ? "second" : "seconds"}.`;
  }
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

export function restorationErrorMessage(code: string) {
  return code === "allowance_exceeded"
    ? "Restoration could not finish because source video allowance was unavailable. Check usage and available source-processing minutes before trying again."
    : sourceMessages[code] ?? "Restoration could not finish. Check the original video and try again when available.";
}

export function importErrorMessage(code: string | null) {
  return code === "allowance_exceeded"
    ? "This import exceeds your source video allowance. Check usage or choose a shorter video."
    : (code && sourceMessages[code]) || "The import could not finish. Check that the original video is accessible, then retry when available or choose another source.";
}
