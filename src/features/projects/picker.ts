import { isDate, isDriveId, isRecord } from "../../shared/lib/validate.ts";
import { readVideo, type DriveFile, type VideoDetails } from "./project-response.ts";

export type PickerSession = { accessToken: string; expiresAt: string };
export function readPickerSession(value: unknown): PickerSession {
  if (
    !isRecord(value) ||
    typeof value.accessToken !== "string" ||
    !value.accessToken.trim() ||
    !isDate(value.expiresAt)
  ) {
    throw new Error("The server returned an unexpected Google Picker session.");
  }
  return { accessToken: value.accessToken, expiresAt: value.expiresAt };
}

type Picker = { setVisible: (visible: boolean) => void; dispose: () => void };
type Builder = {
  addView: (view: unknown) => Builder;
  setOAuthToken: (token: string) => Builder;
  setDeveloperKey: (key: string) => Builder;
  setAppId: (id: string) => Builder;
  setOrigin: (origin: string) => Builder;
  setCallback: (
    callback: (value: {
      action: string;
      docs?: { id?: string; resourceKey?: string; name?: string; mimeType?: string; sizeBytes?: number | string }[];
    }) => void,
  ) => Builder;
  build: () => Picker;
};
type GoogleSdk = {
  gapi?: {
    load: (
      name: string,
      options: {
        callback: () => void;
        onerror: () => void;
        timeout: number;
        ontimeout: () => void;
      },
    ) => void;
  };
  google?: {
    picker: {
      PickerBuilder: new () => Builder;
      DocsView: new (id: unknown) => { setMode: (mode: unknown) => unknown };
      DocsViewMode: { LIST: unknown };
      ViewId: { DOCS_VIDEOS: unknown };
    };
  };
};
const PICKER_LOAD_TIMEOUT_MS = 15_000;
const DRIVE_ACCESS_EXPIRED = "Drive access expired. Open the Picker again.";
const sdk = () => window as unknown as GoogleSdk;
let loading: Promise<void> | undefined;
function loadPicker() {
  if (sdk().google?.picker) return Promise.resolve();
  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const fail = (script?: HTMLScriptElement) => {
        script?.remove();
        reject(
          new Error(
            "Google Picker could not load. Check your connection and try again.",
          ),
        );
      };
      const loadLibrary = (script?: HTMLScriptElement) => {
        if (!sdk().gapi) {
          fail(script);
          return;
        }
        sdk().gapi!.load("picker", {
          callback: resolve,
          onerror: () => fail(script),
          timeout: PICKER_LOAD_TIMEOUT_MS,
          ontimeout: () => fail(script),
        });
      };
      if (sdk().gapi) {
        loadLibrary();
        return;
      }
      const script = document.createElement("script");
      const timer = window.setTimeout(() => fail(script), PICKER_LOAD_TIMEOUT_MS);
      script.src = "https://apis.google.com/js/api.js";
      script.async = true;
      script.onerror = () => {
        clearTimeout(timer);
        fail(script);
      };
      script.onload = () => {
        clearTimeout(timer);
        loadLibrary(script);
      };
      document.head.append(script);
    }).catch((error) => {
      loading = undefined;
      throw error;
    });
  }
  return loading;
}
export const pickerConfigured = () =>
  Boolean(
    import.meta.env.VITE_GOOGLE_PICKER_API_KEY &&
      /^\d+$/.test(import.meta.env.VITE_GOOGLE_PROJECT_NUMBER ?? ""),
  );
export async function chooseDriveVideo(
  access: PickerSession,
  signal: AbortSignal,
): Promise<(DriveFile & { details: VideoDetails | null; name?: string }) | null> {
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const onAbort = () =>
      reject(new DOMException("Selection cancelled.", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    loadPicker().then(
      () => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      },
      (cause) => {
        signal.removeEventListener("abort", onAbort);
        reject(cause);
      },
    );
  });
  signal.throwIfAborted();
  const expires = Date.parse(access.expiresAt);
  if (
    typeof access.accessToken !== "string" ||
    !Number.isFinite(expires) ||
    expires <= Date.now()
  ) {
    throw new Error(DRIVE_ACCESS_EXPIRED);
  }
  const library = sdk().google?.picker;
  if (!library) {
    throw new Error("Google Picker is unavailable.");
  }
  return new Promise((resolve, reject) => {
    let picker: Picker | undefined;
    let settled = false;
    const finish = (file: (DriveFile & { details: VideoDetails | null }) | null, error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      try { picker?.setVisible(false); } catch { /* ignore cleanup errors */ }
      try { picker?.dispose(); } catch { /* ignore cleanup errors */ }
      if (error) {
        reject(error);
      } else {
        resolve(file);
      }
    };
    const abort = () =>
      finish(null, new DOMException("Selection cancelled.", "AbortError"));
    const timer = window.setTimeout(
      () =>
        finish(null, new Error(DRIVE_ACCESS_EXPIRED)),
      Math.min(expires - Date.now(), 10 * 60 * 1000),
    );
    signal.addEventListener("abort", abort, { once: true });
    try {
      picker = new library.PickerBuilder()
        .addView(
          new library.DocsView(library.ViewId.DOCS_VIDEOS).setMode(
            library.DocsViewMode.LIST,
          ),
        )
        .setOAuthToken(access.accessToken)
        .setDeveloperKey(import.meta.env.VITE_GOOGLE_PICKER_API_KEY)
        .setAppId(import.meta.env.VITE_GOOGLE_PROJECT_NUMBER)
        .setOrigin(window.location.origin)
        .setCallback((data) => {
          if (data.action === "cancel") {
            finish(null);
          } else if (data.action === "error") {
            finish(
              null,
              new Error("Google Picker encountered an error. Please try again."),
            );
          } else if (data.action === "picked") {
            const doc = data.docs?.[0];
            if (
              !isDriveId(doc?.id) ||
              (doc.resourceKey && !isDriveId(doc.resourceKey))
            ) {
              finish(
                null,
                new Error("Google returned an unexpected file selection."),
              );
              return;
            }
            let details: VideoDetails | null = null;
            // Picker metadata only labels the saved-import card; anything unexpected falls back to no title.
            try { details = readVideo({ fileId: doc.id, name: doc.name, mimeType: doc.mimeType, bytes: Number(doc.sizeBytes), durationSeconds: null }); } catch { /* label only */ }
            finish({
              fileId: doc.id,
              ...(doc.resourceKey ? { resourceKey: doc.resourceKey } : {}),
              details,
              // Picker can omit size or type; its title still labels the selected-video card.
              ...(typeof doc.name === "string" && doc.name ? { name: doc.name } : {}),
            });
          }
        })
        .build();
      picker.setVisible(true);
    } catch {
      finish(
        null,
        new Error(
          "Google Picker could not open. Check its setup and try again.",
        ),
      );
    }
  });
}
