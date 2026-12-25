import { useEffect, useState } from "react";
import { readLocation } from "./routes";

export function navigate(path: string, replace = false) {
  const url = new URL(path, window.location.href);
  if (url.origin !== window.location.origin) {
    throw new Error("Navigation must stay within Riflo.");
  }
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
    const changed = () => setHref(window.location.href);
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

export function useUnsavedGuard(active: boolean, message: string) {
  useEffect(() => {
    if (!active) return;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    const leave = (event: MouseEvent) => {
      const url = clickedLink(event);
      if (!url || !isSpaUrl(url) || url.href === window.location.href) return;
      if (!window.confirm(message)) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", leave, true);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", leave, true); };
  }, [active, message]);
}

// "New project" in the shell opens the import panel on /projects, even when the library mounts later.
let importRequested = false;
export function requestImport() {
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
