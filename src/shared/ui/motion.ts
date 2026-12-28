import { useLayoutEffect, useRef } from "react";

const entrances = new WeakMap<Element, Animation>();

/** Native entrances only; content and focus never wait for animation completion. */
function enter(element: HTMLElement, kind: "route" | "content") {
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  if (media.matches || typeof element.animate !== "function") return;
  // A loading boundary may resolve while its route/ancestor is still entering.
  if (kind === "content" && [element, ...ancestors(element)].some(node => node.getAnimations().some(animation => animation.playState === "running"))) return;
  const tokens = getComputedStyle(document.documentElement);
  const rawDuration = tokens.getPropertyValue(`--motion-${kind}`).trim();
  const scale = parseFloat(tokens.getPropertyValue("--motion-scale"));
  const duration = parseFloat(rawDuration) * (/^(?:\d+\.?\d*|\.\d+)s$/i.test(rawDuration) ? 1000 : 1) * (scale >= 0 ? scale : 1);
  const easing = tokens.getPropertyValue("--ease").trim();
  if (!Number.isFinite(duration) || duration <= 0 || !easing) return;
  element.querySelectorAll("*").forEach(child => entrances.get(child)?.cancel());
  const animation = element.animate([
    { opacity: kind === "route" ? .65 : .72, transform: "translateY(4px)" },
    { opacity: 1, transform: "translateY(0)" },
  ], {
    duration,
    easing,
  });
  entrances.set(element, animation);
  const stop = () => animation.cancel();
  const changed = () => { if (media.matches) stop(); };
  media.addEventListener("change", changed);
  void animation.finished.catch(() => undefined).finally(() => media.removeEventListener("change", changed));
  return stop;
}
function ancestors(element: HTMLElement) {
  const nodes: HTMLElement[] = [];
  for (let parent = element.parentElement; parent; parent = parent.parentElement) nodes.push(parent);
  return nodes;
}

function useChangeMotion(route: string, kind: "route" | "content") {
  const ref = useRef<HTMLElement>(null);
  const previous = useRef(route);
  useLayoutEffect(() => {
    const changed = previous.current !== route;
    previous.current = route;
    if (changed && ref.current) return enter(ref.current, kind);
  }, [route, kind]);
  return ref;
}

export const useRouteMotion = (route: string) => useChangeMotion(route, "route");
export const useContentMotion = (selection: string) => useChangeMotion(selection, "content");

/** Animate a real cold handoff once; cached mounts and later refreshes stay still. */
export function useReadyMotion(ready: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const wasReady = useRef(ready);
  useLayoutEffect(() => {
    if (!ready || wasReady.current) return;
    wasReady.current = true;
    if (ref.current) return enter(ref.current, "content");
  }, [ready]);
  return ref;
}

/** Content that changes height re-enters with the shared fade and rise; layout itself never animates. */
export function useHeightMotion(ready = true) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    const content = element?.firstElementChild;
    if (!element || !(content instanceof HTMLElement) || typeof ResizeObserver === "undefined") return;
    let { height, width } = content.getBoundingClientRect();
    let stop: (() => void) | undefined;
    const observer = new ResizeObserver(() => {
      const next = content.getBoundingClientRect();
      // A width change is a reflow of the page, not new content.
      const still = next.width !== width || Math.abs(next.height - height) < 1;
      ({ height, width } = next);
      if (still) return;
      stop?.();
      stop = enter(element, "content");
    });
    observer.observe(content);
    return () => { observer.disconnect(); stop?.(); };
  }, [ready]);
  return ref;
}
