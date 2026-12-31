import { isDriveId, isKey, isRecord, isYouTubeId } from "../../shared/lib/validate.ts";
import {
  importIntentKey,
  parseDriveLink,
  readVideo,
  type SourceInput,
  type VideoDetails,
} from "./project-response.ts";

export type PendingImport = {
  input: SourceInput;
  details: VideoDetails | null;
  key: string;
  submittedURL?: string;
};
type SavedImport = PendingImport | { invalid: true };
function readInput(value: unknown): SourceInput {
  if (!isRecord(value)) {
    throw new Error("Invalid saved import input.");
  }
  if (value.source === "youtube" && Object.keys(value).length === 2 && typeof value.url === "string" && value.url.length > 0) {
    return { source: "youtube", url: value.url };
  }
  if (
    value.source === "youtube" &&
    Object.keys(value).length === 2 &&
    isYouTubeId(value.videoId)
  ) {
    return { source: "youtube", videoId: value.videoId };
  }
  if (
    Object.keys(value).some(
      (key) => !["fileId", "resourceKey"].includes(key),
    ) ||
    !isDriveId(value.fileId) ||
    (value.resourceKey !== undefined && !isDriveId(value.resourceKey))
  ) {
    throw new Error("Invalid saved Drive import input.");
  }
  return {
    fileId: value.fileId,
    ...(value.resourceKey ? { resourceKey: value.resourceKey as string } : {}),
  };
}
function readIntent(value: unknown): PendingImport {
  if (
    !isRecord(value) ||
    Object.keys(value).some(
      (key) => !["input", "details", "key", "submittedURL"].includes(key),
    ) ||
    (value.submittedURL !== undefined && typeof value.submittedURL !== "string") ||
    !isKey(value.key)
  ) {
    throw new Error("Invalid saved import request.");
  }
  const input = readInput(value.input);
  const details = value.details === null ? null : readVideo(value.details);
  if (
    details &&
    ("source" in input
      ? details.source !== "youtube" || !("videoId" in input) || details.videoId !== input.videoId
      : details.source === "youtube" || details.fileId !== input.fileId)
  ) {
    throw new Error("Saved import details do not match input.");
  }
  if ("source" in input && "url" in input && value.submittedURL !== input.url) throw new Error("Saved YouTube URL does not match input.");
  if (!("source" in input) && typeof value.submittedURL === "string") {
    const submitted = parseDriveLink(value.submittedURL);
    if (submitted.fileId !== input.fileId || submitted.resourceKey !== input.resourceKey) throw new Error("Saved Drive URL does not match input.");
  }
  return { input, details, key: value.key, ...(value.submittedURL !== undefined ? { submittedURL: value.submittedURL as string } : {}) };
}

export { readSessionStorage } from "./pending-retry.ts";

export function pendingImport(storage: Storage | null, uid: string) {
  const envelopeKey = `riflo:import:${uid}`;
  return {
    read(): SavedImport | null {
      if (!storage) return null;
      try {
        const saved = storage.getItem(envelopeKey);
        if (saved !== null) {
          return readIntent(JSON.parse(saved));
        }
        // Old markers encode the original input; restore it rather than ask for a new selection.
        for (let index = 0; index < storage.length; index++) {
          const name = storage.key(index)!;
          const key = storage.getItem(name);
          if (!isKey(key)) {
            continue;
          }
          if (name.startsWith(`riflo-import:${uid}:`)) {
            const parts = name.slice(`riflo-import:${uid}:`.length).split(":");
            if (parts.length !== 2) {
              return { invalid: true };
            }
            const [fileId, resourceKey] = parts;
            return {
              input: readInput({
                fileId,
                ...(resourceKey ? { resourceKey } : {}),
              }),
              details: null,
              key,
            };
          }
          if (name.startsWith(`riflo-youtube-import:${uid}:`)) {
            return {
              input: readInput({
                source: "youtube",
                videoId: name.slice(`riflo-youtube-import:${uid}:`.length),
              }),
              details: null,
              key,
            };
          }
        }
        return null;
      } catch {
        return { invalid: true };
      }
    },
    save(intent: PendingImport) {
      if (!storage) throw new Error("Browser storage is unavailable.");
      storage.setItem(envelopeKey, JSON.stringify(readIntent(intent)));
    },
    /** Drops every saved import marker for this user; only for unreadable state the user chose to discard. */
    clearCorrupted() {
      if (!storage) return;
      for (let index = storage.length - 1; index >= 0; index--) {
        const name = storage.key(index)!;
        if (name === envelopeKey || name.startsWith(`riflo-import:${uid}:`) || name.startsWith(`riflo-youtube-import:${uid}:`)) storage.removeItem(name);
      }
    },
    clear(intent: PendingImport) {
      if (!storage) return;
      const saved = storage.getItem(envelopeKey);
      if (saved) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(saved);
        } catch {
          parsed = null;
        }
        if (isRecord(parsed) && parsed.key === intent.key) {
          storage.removeItem(envelopeKey);
        }
      }
      const legacyKey = importIntentKey(uid, intent.input);
      if (storage.getItem(legacyKey) === intent.key) {
        storage.removeItem(legacyKey);
      }
    },
  };
}
