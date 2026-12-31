import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { errorMessage, isAbortError, type StudioApi } from "../../../shared/api/client";
import { useSession } from "../../../shared/auth/session";
import { Icon } from "../../../shared/ui/Icon";
import type { Output } from "../generation-response";
import { textFileName } from "./export";

export type ViewerProps = { api: StudioApi; projectId: string; output: Output };
/** inline: the clicked button already shows the success, so ViewerFrame only announces it (sr-only). */
export type Notice = { message: string; tone: "success" | "error"; inline?: boolean } | null;

/** Copy and TXT download for one output. Aborts on output or api change; a started download survives unmount (api.blob rejects a changed account). */
export function useTextActions(api: StudioApi, projectId: string, output: Output) {
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  // The exact Copy button that succeeded swaps to "Copied" for 2s.
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const downloadOperation = useRef<AbortController | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copyVersion = useRef(0);
  useEffect(() => () => { copyVersion.current++; clearTimeout(copyTimer.current); }, []);
  useEffect(() => {
    downloadOperation.current?.abort();
    downloadOperation.current = null;
    copyVersion.current++; clearTimeout(copyTimer.current); setBusy(false); setNotice(null); setCopiedKey(null);
  }, [api, output.id, output.expiresAt]);
  function succeed(message: string, key: string | null = null) {
    setNotice({ message, tone: "success", inline: key !== null });
    setCopiedKey(key);
    copyTimer.current = setTimeout(() => { setNotice(current => current?.tone === "success" ? null : current); setCopiedKey(null); }, 2000);
  }
  async function copy(text: string, message = "Copied", key = "main") {
    const version = ++copyVersion.current;
    clearTimeout(copyTimer.current);
    setNotice(null); setCopiedKey(null);
    try {
      await navigator.clipboard.writeText(text);
      if (copyVersion.current !== version) return;
      succeed(message, key);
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
      saveBlob(blob, textFileName(output.feature));
      clearTimeout(copyTimer.current);
      succeed("Download started");
    } catch (cause) {
      if (!isAbortError(cause, controller.signal)) setNotice({ message: errorMessage(cause), tone: "error" });
    } finally {
      if (downloadOperation.current === controller) {
        downloadOperation.current = null;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }
  return { notice, setNotice, busy, copy, download, copiedKey };
}

/** Clicks a temporary object URL and revokes it shortly after, even if the caller unmounts. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Resolves a private asset URL; fetches bytes into a blob URL unless direct is true (signed https URLs are used directly; local /v1/ paths still fetch with Bearer auth). */
export function usePrivateAsset(api: StudioApi, path: string, contentType: string, expiresAt: string, direct = false) {
  const empty = { url: "", blob: null, linkExpiresAt: "", error: "" };
  const [state, setState] = useState<{ url: string; blob: Blob | null; linkExpiresAt: string; error: string }>(empty);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let ownedUrl = "";
    const expired = () => Date.parse(expiresAt) <= Date.now();
    setState(empty);
    (async () => {
      let blobPath = path;
      let linkExpiresAt = "";
      if (direct) {
        const link = await api.assetUrl(path, controller.signal);
        if (controller.signal.aborted) return;
        if (expired()) {
          setState({ ...empty, error: "This file has expired and is no longer available." });
          return;
        }
        if (!link.url.startsWith("/v1/")) {
          setState({ ...empty, url: link.url, linkExpiresAt: link.expiresAt });
          return;
        }
        blobPath = link.url;
        linkExpiresAt = link.expiresAt;
      }
      const blob = await api.blob(blobPath, contentType, controller.signal);
      if (controller.signal.aborted) return;
      if (expired()) {
        setState({ ...empty, error: "This file has expired and is no longer available." });
        return;
      }
      ownedUrl = URL.createObjectURL(blob);
      setState({ url: ownedUrl, blob, linkExpiresAt, error: "" });
    })().catch(cause => {
      if (!isAbortError(cause, controller.signal)) setState({ ...empty, error: errorMessage(cause) });
    });
    return () => {
      controller.abort();
      if (ownedUrl) URL.revokeObjectURL(ownedUrl);
    };
  }, [api, path, contentType, expiresAt, direct, attempt]);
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

export function ActionButton({ icon, label, onClick, primary = false, disabled, copied = false, className }: {
  icon: "copy" | "download"; label: string; onClick: () => void; primary?: boolean; disabled?: boolean; copied?: boolean; className?: string;
}) {
  return (
    <Button size="compact" variant="outline" disabled={disabled} onClick={onClick}
      className={cn(primary && "border-primary/40 bg-primary-tint text-primary hover:border-primary hover:bg-primary-tint max-md:border-transparent max-md:bg-primary max-md:text-primary-foreground max-md:hover:bg-primary-hover", "touch:h-11 max-md:text-ui", primary ? "max-md:flex-1" : "max-md:flex-none", className)}>
      {copied ? <><Icon name="check" />Copied</> : <><Icon name={icon} />{label}</>}
    </Button>
  );
}

/**
 * Viewer chrome: label + meta + actions in a top bar (tablet and desktop),
 * actions stacked under the card on mobile.
 */
export function ViewerFrame({ label, meta, actions, notice, children, wide = false, center = true }: {
  label: string;
  meta?: ReactNode;
  actions?: ReactNode;
  notice: Notice;
  children: ReactNode;
  wide?: boolean;
  /** Vertically centres short cards in the desktop stage; tall content still starts at the top. */
  center?: boolean;
}) {
  const success = notice?.tone === "success";
  const visibleSuccess = success && !notice.inline;
  // The visual label keeps its last message and box while it fades, so nothing reflows on exit; the sr-only region announces.
  const lastSuccess = useRef("");
  if (visibleSuccess) lastSuccess.current = notice.message;
  const successLabel = (className: string, placeholder = "") => (
    <p aria-hidden="true" className={className}>
      <span data-motion="float" className="inline-block" {...(!visibleSuccess && { "data-closing": "true" })}>{lastSuccess.current || placeholder}</span>
    </p>
  );
  return (
    <div className="flex min-h-full min-w-0 flex-col">
      <p className="sr-only" role="status">{success ? notice.message : ""}</p>
      <header className="flex min-h-[60px] flex-wrap items-center gap-3 border-0 border-b border-solid border-border-soft px-5 py-2.5 max-lg:gap-2 max-lg:px-4 max-md:hidden md:sticky md:top-14 md:z-10 md:bg-paper/95 lg:rounded-t-xl md:backdrop-blur-xs">
        <p className="m-0 flex min-w-0 grow items-baseline gap-2 truncate text-ui">
          <span className="font-medium text-editorial">{label}</span>
          {meta && <><span aria-hidden="true" className="text-text-subtle">·</span><span className="truncate font-mono text-mono text-muted-foreground tabular-nums max-lg:font-sans max-lg:text-label">{meta}</span></>}
        </p>
        {successLabel("m-0 shrink-0 text-label text-success")}
        {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
      <div className={cn("@container mx-auto flex w-full flex-1 flex-col gap-4 px-6 py-10 max-md:px-0 max-md:py-0", wide ? "max-w-[920px]" : "max-w-[620px]", center && "md:justify-center")}>
        {children}
        {notice?.tone === "error" && <p className="m-0 text-ui text-destructive" role="alert">{notice.message}</p>}
        {actions && <div className="flex gap-2 md:hidden">{actions}</div>}
        {/* Mobile reserves the line (nbsp) so the page never shrinks under a scrolled reader when the notice goes. */}
        {successLabel("m-0 text-center text-label text-success md:hidden", " ")}
      </div>
    </div>
  );
}

export const card = "rounded-xl border border-solid border-border-soft bg-surface shadow-[var(--elev-1)]";
