import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { errorMessage, isAbortError, type StudioApi } from "../../../shared/api/client";
import { useSession } from "../../../shared/auth/session";
import { formatDateTime } from "../../../shared/lib/format";
import { Icon } from "../../../shared/ui/Icon";
import type { Output } from "../generation-response";

export type ViewerProps = { api: StudioApi; projectId: string; output: Output };
export type Notice = { message: string; tone: "success" | "error" } | null;

/** Copy and TXT download for one output. Aborts and revokes on output change or unmount. */
export function useTextActions(api: StudioApi, projectId: string, output: Output) {
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const downloadOperation = useRef<AbortController | null>(null);
  const downloadTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copyVersion = useRef(0);
  useEffect(() => () => {
    downloadOperation.current?.abort();
    downloadOperation.current = null;
  }, [api, output.id, output.expiresAt]);
  useEffect(() => () => {
    copyVersion.current++;
    clearTimeout(copyTimer.current);
    downloadTimers.current.forEach((timer, url) => { clearTimeout(timer); URL.revokeObjectURL(url); });
    downloadTimers.current.clear();
  }, []);
  useEffect(() => { copyVersion.current++; clearTimeout(copyTimer.current); setBusy(false); setNotice(null); }, [api, output.id, output.expiresAt]);
  async function copy(text: string, message = "Copied") {
    const version = ++copyVersion.current;
    clearTimeout(copyTimer.current);
    setNotice(null);
    try {
      await navigator.clipboard.writeText(text);
      if (copyVersion.current !== version) return;
      setNotice({ message, tone: "success" });
      copyTimer.current = setTimeout(() => setNotice(current => current?.tone === "success" ? null : current), 2000);
    } catch {
      if (copyVersion.current !== version) return;
      setNotice({ message: "Copy was unavailable. Select the text to copy it.", tone: "error" });
    }
  }
  async function download() {
    if (downloadOperation.current || Date.parse(output.expiresAt) <= Date.now()) return;
    const controller = new AbortController();
    downloadOperation.current = controller;
    setBusy(true);
    setNotice(null);
    try {
      const blob = await api.blob(`/v1/projects/${projectId}/outputs/${output.id}/download`, "text/plain", controller.signal);
      if (controller.signal.aborted || Date.parse(output.expiresAt) <= Date.now()) return;
      saveBlob(blob, `${output.feature}.txt`, downloadTimers.current);
    } catch (cause) {
      if (!isAbortError(cause, controller.signal)) setNotice({ message: errorMessage(cause), tone: "error" });
    } finally {
      if (downloadOperation.current === controller) {
        downloadOperation.current = null;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }
  return { notice, setNotice, busy, copy, download, timers: downloadTimers.current };
}

/** Clicks a temporary object URL and revokes it shortly after. */
export function saveBlob(blob: Blob, name: string, timers?: Map<string, ReturnType<typeof setTimeout>>) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  const timer = setTimeout(() => { URL.revokeObjectURL(url); timers?.delete(url); }, 1000);
  timers?.set(url, timer);
}

/** Fetches a private asset as a blob and owns its object URL. */
export function usePrivateAsset(api: StudioApi, path: string, contentType: string, expiresAt: string) {
  const [state, setState] = useState<{ url: string; blob: Blob | null; error: string }>({ url: "", blob: null, error: "" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let ownedUrl = "";
    setState({ url: "", blob: null, error: "" });
    api.blob(path, contentType, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      if (Date.parse(expiresAt) <= Date.now()) {
        setState({ url: "", blob: null, error: "This file has expired and is no longer available." });
        return;
      }
      ownedUrl = URL.createObjectURL(blob);
      setState({ url: ownedUrl, blob, error: "" });
    }).catch(cause => {
      if (!isAbortError(cause, controller.signal)) setState({ url: "", blob: null, error: errorMessage(cause) });
    });
    return () => {
      controller.abort();
      if (ownedUrl) URL.revokeObjectURL(ownedUrl);
    };
  }, [api, path, contentType, expiresAt, attempt]);
  return { ...state, retry: () => setAttempt(value => value + 1) };
}

export function useAuthor() {
  const { user } = useSession();
  const name = user?.displayName || user?.email?.replace(/@.*/, "") || "You";
  const handle = (user?.email?.replace(/@.*/, "") || name).toLowerCase().replace(/[^a-z0-9_]/g, "");
  const words = name.split(/[\s._-]+/).filter(Boolean);
  const initials = (words.length > 1 ? words[0]![0]! + words[1]![0]! : name.slice(0, 2)).toUpperCase();
  return { name, handle, initials, photo: user?.photoURL ?? null };
}

export function Avatar({ size = "md", className }: { size?: "sm" | "md"; className?: string }) {
  const { initials, photo } = useAuthor();
  return (
    <span aria-hidden="true" className={cn("relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-primary font-semibold text-primary-foreground", size === "md" ? "size-10 text-label" : "size-8 text-caption", className)}>
      {initials}
      {photo && <img src={photo} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={event => { event.currentTarget.style.display = "none"; }} />}
    </span>
  );
}

export function ActionButton({ icon, label, onClick, primary = false, disabled, className }: {
  icon: "copy" | "download"; label: string; onClick: () => void; primary?: boolean; disabled?: boolean; className?: string;
}) {
  return (
    <Button size="compact" variant="outline" disabled={disabled} onClick={onClick}
      className={cn(primary && "border-primary/40 bg-primary-tint text-primary hover:border-primary hover:bg-primary-tint max-md:border-transparent max-md:bg-primary max-md:text-primary-foreground max-md:hover:bg-primary-hover", "max-md:h-10 max-md:flex-1 max-md:text-ui", className)}>
      <Icon name={icon} />{label}
    </Button>
  );
}

/**
 * Viewer chrome: label + meta + actions in a top bar (tablet and desktop),
 * actions stacked under the card on mobile.
 */
export function ViewerFrame({ label, meta, actions, notice, output, children, wide = false }: {
  label: string;
  meta?: ReactNode;
  actions?: ReactNode;
  notice: Notice;
  output: Output;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="flex min-h-full min-w-0 flex-col">
      <header className="flex min-h-[52px] items-center gap-3 border-0 border-b border-solid border-border-soft px-5 py-2.5 max-lg:gap-2 max-lg:px-4 max-md:hidden">
        <p className="m-0 flex min-w-0 flex-1 items-baseline gap-2 truncate text-ui">
          <span className="font-medium text-editorial">{label}</span>
          {meta && <><span aria-hidden="true" className="text-text-subtle">·</span><span className="truncate font-mono text-mono text-muted-foreground max-lg:font-sans max-lg:text-label">{meta}</span></>}
        </p>
        <p className={notice?.tone === "success" ? "m-0 shrink-0 text-label text-success" : "sr-only"} role="status">{notice?.tone === "success" ? notice.message : ""}</p>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
      <div className={cn("mx-auto flex w-full flex-1 flex-col gap-4 px-6 py-10 max-md:px-0 max-md:py-0", wide ? "max-w-[920px]" : "max-w-[620px]")}>
        {children}
        {notice?.tone === "error" && <p className="m-0 text-ui text-destructive" role="alert">{notice.message}</p>}
        {actions && <div className="flex gap-2 md:hidden">{actions}</div>}
        {notice?.tone === "success" && <p className="m-0 text-center text-label text-success md:hidden" role="status">{notice.message}</p>}
        <p className="m-0 text-center text-label text-text-subtle">
          {output.retentionMode === "while_paid" ? "Available while your paid access continues." : `Available until ${formatDateTime(output.expiresAt)}.`} Review the content before sharing it.
        </p>
      </div>
    </div>
  );
}

export const card = "rounded-xl border border-solid border-border-soft bg-surface shadow-[var(--elev-1)]";
