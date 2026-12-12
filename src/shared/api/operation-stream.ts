import { isId, isNonNegativeInt, isOneOf, isRecord } from "../lib/validate.ts";
import { readImportProgress, type ImportProgress } from "./import-progress.ts";
import { createParser } from "eventsource-parser";

export class NetworkError extends TypeError {
  constructor(
    message = "We couldn’t connect to Riflo. Check your connection and try again.",
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "NetworkError";
  }
}

export const transcriptionStages = ["preparing_audio", "transcribing"] as const;
export type TranscriptionStage = (typeof transcriptionStages)[number];
export const isTranscriptionStage = (value: unknown): value is TranscriptionStage => isOneOf(value, transcriptionStages);
export const preparationStates = ["pending", "transcribing", "ready", "failed"] as const;
export type PreparationState = (typeof preparationStates)[number];
export const isPreparationState = (value: unknown): value is PreparationState => isOneOf(value, preparationStates);
export const generationStatuses = ["queued", "transcribing", "generating", "completed", "partial", "failed"] as const;

const eventKinds = ["accepted", "changed", "terminal", "stream_error"] as const;
const operationKinds = ["import", "generation"] as const;
const importStatuses = ["queued", "importing"] as const;

export type Operation = { projectId: string; kind: (typeof operationKinds)[number]; id: string };
type OperationProgress = { transcriptReady?: boolean; transcriptionStage?: TranscriptionStage; status: string; ready: number; failed: number };
type ImportNotice = { transcriptionStage?: TranscriptionStage; preparation?: PreparationState; status: (typeof importStatuses)[number]; attempt: number; updatedAt: number; progress: ImportProgress | null };
export type OperationEvent = { importState?: ImportNotice; refresh?: true; progress?: OperationProgress; event: (typeof eventKinds)[number]; operation: Operation; code?: string };

export function readOperation(value: unknown): Operation {
  if (!isRecord(value) || ![value.id, value.projectId].every(isId) || !isOneOf(value.kind, operationKinds)) throw new Error("Unexpected operation identity.");
  return { projectId: value.projectId as string, kind: value.kind, id: value.id as string };
}
export async function consumeOperation(response: Response, notify: (event: OperationEvent) => void, check: () => void) {
  if (response.headers.get("content-type")?.split(";")[0].trim() !== "text/event-stream" || !response.body) throw new Error("Unexpected progress response.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = createParser({ maxBufferSize: 65_536, onError(error) { if (error.type === "max-buffer-size-exceeded") throw error; }, onEvent(message) {
    if (!isOneOf(message.event, eventKinds)) return;
    const value: unknown = JSON.parse(message.data);
    if (!isRecord(value) || value.version !== 1) throw new Error("Unexpected progress version.");
    const operation = readOperation(value.operation);
    if (message.event === "stream_error" && typeof value.code !== "string") throw new Error("Unexpected observation error.");
    let progress: OperationProgress | undefined;
    if (operation.kind === "generation" && value.status === "superseded") {
      if (message.event !== "terminal") throw new Error("Unexpected generation notice.");
    } else if (operation.kind === "generation" && value.status !== undefined) {
      if (!isOneOf(value.status, generationStatuses) || ![value.ready, value.failed].every(isNonNegativeInt)) {
        throw new Error("Unexpected generation notice.");
      }
      progress = {
        status: value.status,
        ready: value.ready as number,
        failed: value.failed as number,
        ...(typeof value.transcriptReady === "boolean" ? { transcriptReady: value.transcriptReady } : {}),
        ...(isTranscriptionStage(value.transcriptionStage) ? { transcriptionStage: value.transcriptionStage } : {}),
      };
    }
    // Missing or malformed optional telemetry falls back to a canonical project read.
    // Terminal events always reconcile, even if their telemetry is malformed.
    let importState: ImportNotice | undefined;
    if (operation.kind === "import" && message.event === "changed" &&
        isOneOf(value.status, importStatuses) &&
        isNonNegativeInt(value.importAttempt) &&
        isNonNegativeInt(value.importUpdatedAt)) {
      const importProgress = readImportProgress(value.importProgress);
      if ((value.importProgress == null || importProgress?.attempt === value.importAttempt) &&
          (value.status !== "queued" || !importProgress)) {
        importState = {
          ...(isTranscriptionStage(value.transcriptionStage) ? { transcriptionStage: value.transcriptionStage } : {}),
          ...(isPreparationState(value.preparation) ? { preparation: value.preparation } : {}),
          status: value.status,
          attempt: value.importAttempt,
          updatedAt: value.importUpdatedAt,
          progress: importProgress,
        };
      }
    }
    notify({ ...(importState ? { importState } : {}), event: message.event, operation, code: value.code as string | undefined, ...(value.refresh === true ? { refresh: true as const } : {}), ...(progress ? { progress } : {}) });
  } });
  try {
    for (;;) {
      const { done, value } = await reader.read().catch(cause => {
        throw cause instanceof TypeError ? new NetworkError(undefined, { cause }) : cause;
      });
      check();
      if (done) { parser.feed(decoder.decode()); break; }
      parser.feed(decoder.decode(value, { stream: true }));
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
