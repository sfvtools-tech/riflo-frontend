import { isKey } from "../../shared/lib/validate.ts";

export function readSessionStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function pendingRetry(storage: Storage | null, account: string, project: string, kind: "import" | "transcription" | "restoration" = "import") {
  const name = `riflo:${kind}-retry:${account}:${project}`;
  return {
    read(): string | null {
      if (!storage) return null;
      try {
        const value = storage.getItem(name);
        return isKey(value) ? value : null;
      } catch { return null; }
    },
    save(key: string) {
      if (!storage) throw new Error("Browser storage is unavailable.");
      storage.setItem(name, key);
    },
    clear(key?: string) {
      if (!storage) return;
      if (!key || storage.getItem(name) === key) storage.removeItem(name);
    },
  };
}
