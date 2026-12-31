import { useEffect, useState } from "react";
import { readLocation } from "./routes";

// Detail copy of the mounted unsaved-changes guard; the app-root dialog asks before leaving it.
let unsaved: string | null = null;
export type DiscardPrompt = { title: string; description: string; confirmLabel: string; cancelLabel?: string };
const unsavedPrompt = (description: string): DiscardPrompt => ({ title: "Discard unsaved changes?", description, confirmLabel: "Discard changes" });
let confirmDiscard: (prompt: DiscardPrompt) => Promise<boolean> = () => Promise.resolve(true);
let shown = window.location.href;

/** Runs `action` now, or after the user confirms discarding the mounted unsaved edits. */
export function confirmIfUnsaved(action: () => void) {
  if (!unsaved) return action();
  void confirmDiscard(unsavedPrompt(unsaved)).then(ok => { if (ok) { unsaved = null; action(); } });
}

export function navigate(path: string, replace = false) {
  const url = new URL(path, window.location.href);
  if (url.origin !== window.location.origin) {
    throw new Error("Navigation must stay within Riflo.");
  }
  if (unsaved && url.href !== window.location.href) return confirmIfUnsaved(() => navigate(path, replace));
  window.history[replace ? "replaceState" : "pushState"](null, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function clickedLink(event: MouseEvent): URL | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return null;
  }
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (!link || !link.href || link.hasAttribute("download") || (link.target && link.target !== "_self")) {
    return null;
  }
  const url = new URL(link.href);
  return url.hash ? null : url;
}

const isSpaUrl = (url: URL) =>
  url.origin === window.location.origin && readLocation(url).route !== "missing";

export function useLocation() {
  const [href, setHref] = useState(window.location.href);
  useEffect(() => {
    const changed = () => {
      const target = window.location.href;
      if (unsaved && target !== shown) {
        // Browser back/forward already moved; restore the dirty page until the user decides,
        // then step back onto the real entry instead of rewriting this one into a duplicate.
        window.history.pushState(null, "", shown);
        confirmIfUnsaved(() => window.history.back());
        return;
      }
      shown = target;
      setHref(target);
    };
    const clicked = (event: MouseEvent) => {
      const url = clickedLink(event);
      if (!url || !isSpaUrl(url)) {
        return;
      }
      event.preventDefault();
      if (url.href !== window.location.href) {
        navigate(url.href);
      }
    };
    window.addEventListener("popstate", changed);
    document.addEventListener("click", clicked);
    return () => {
      window.removeEventListener("popstate", changed);
      document.removeEventListener("click", clicked);
    };
  }, []);
  return new URL(href);
}

export function useUnsavedGuard(active: boolean, detail: string) {
  useEffect(() => {
    if (!active) return;
    unsaved = detail;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", unload);
    return () => { if (unsaved === detail) unsaved = null; window.removeEventListener("beforeunload", unload); };
  }, [active, detail]);
}

/** Saved import/generation requests: only discard once the user confirms no new work started. */
export const confirmDiscardPending = (what: "import" | "request" = "request") => confirmDiscard({
  title: `Discard saved ${what}?`,
  description: "Only discard this saved request if you confirmed no new work started.",
  confirmLabel: `Discard saved ${what}`,
  cancelLabel: "Keep",
});

/** App-root bridge: renders the shared discard dialog for guarded navigation and saved requests. */
export function useDiscardPrompt() {
  const [pending, setPending] = useState<{ prompt: DiscardPrompt; resolve: (ok: boolean) => void } | null>(null);
  useEffect(() => {
    confirmDiscard = prompt => new Promise(resolve => setPending({ prompt, resolve }));
    return () => { confirmDiscard = () => Promise.resolve(true); };
  }, []);
  return { prompt: pending?.prompt, settle: (ok: boolean) => { pending?.resolve(ok); setPending(null); } };
}

// "New project" in the shell opens the import panel on /projects, even when the library mounts later.
let importRequested = false;
export function requestImport() {
  if (unsaved) return confirmIfUnsaved(requestImport);
  importRequested = true;
  navigate("/projects", window.location.pathname === "/projects");
  window.dispatchEvent(new Event("riflo:import"));
}
export function takeImportRequest() {
  const url = new URL(window.location.href);
  const linked = url.searchParams.has("import");
  if (linked) {
    // /projects?import=1 deep-links the import dialog; drop the flag so a reload does not reopen it.
    url.searchParams.delete("import");
    window.history.replaceState(null, "", url);
  }
  const requested = importRequested || linked;
  importRequested = false;
  return requested;
}
