import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

const entrances = new WeakMap<Element, Animation>();

/** A motion token (--motion-<name>) in ms, stretched by --motion-scale; 0 under reduced motion or without a DOM. */
function motionMs(name: string) {
  if (typeof document === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) return 0;
  const tokens = getComputedStyle(document.documentElement);
  const raw = tokens.getPropertyValue(`--motion-${name}`).trim();
  const scale = parseFloat(tokens.getPropertyValue("--motion-scale"));
  const ms = parseFloat(raw) * (/^(?:\d+\.?\d*|\.\d+)s$/i.test(raw) ? 1000 : 1) * (scale >= 0 ? scale : 1);
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

/** Native entrances only; content and focus never wait for animation completion. */
// swap: a filtered result set replacing the last one fades up from nothing, so the change reads as a change, not a flicker.
type Entrance = "route" | "content" | "swap";
function enter(element: HTMLElement, kind: Entrance) {
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  if (media.matches || typeof element.animate !== "function") return;
  // A loading boundary may resolve while its route/ancestor is still entering. A frame gliding its max-width is a layout change, not an entrance.
  if (kind !== "route" && [element, ...ancestors(element)].some(node => node.getAnimations().some(animation => animation.playState === "running" && (animation as CSSTransition).transitionProperty !== "max-width" && animation.id !== "height-glide"))) return;
  const duration = motionMs(kind === "swap" ? "content" : kind);
  const easing = getComputedStyle(document.documentElement).getPropertyValue("--ease").trim();
  if (!duration || !easing) return;
  element.querySelectorAll("*").forEach(child => entrances.get(child)?.cancel());
  const animation = element.animate([
    kind === "swap" ? { opacity: 0, transform: "translateY(8px)" } : { opacity: kind === "route" ? .65 : .72, transform: "translateY(4px)" },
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

function useChangeMotion<T extends HTMLElement>(route: string, kind: Entrance) {
  const ref = useRef<T>(null);
  const previous = useRef(route);
  useLayoutEffect(() => {
    const changed = previous.current !== route;
    previous.current = route;
    if (changed && ref.current) return enter(ref.current, kind);
  }, [route, kind]);
  return ref;
}

export const useRouteMotion = (route: string) => useChangeMotion<HTMLElement>(route, "route");
export const useContentMotion = <T extends HTMLElement = HTMLElement>(selection: string) => useChangeMotion<T>(selection, "content");
export const useSwapMotion = <T extends HTMLElement = HTMLElement>(selection: string) => useChangeMotion<T>(selection, "swap");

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
      // A child already folding/unfolding its own height (e.g. a dismissed inline notice) is the smooth change; don't dim and re-drop everything.
      const gliding = content.getAnimations({ subtree: true }).some(animation => animation.playState === "running" && (animation as CSSTransition).transitionProperty === "height");
      if (still || gliding) return;
      stop?.();
      stop = enter(element, "content");
    });
    observer.observe(content);
    return () => { observer.disconnect(); stop?.(); };
  }, [ready]);
  return ref;
}

/** Glides an element's height from its last rendered size when `key` changes; first paint and reduced motion snap. */
export function useHeightGlide(ref: RefObject<HTMLElement | null>, key: string) {
  const last = useRef(0);
  const glide = useRef<Animation>(undefined);
  const previous = useRef(key);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    last.current = element.getBoundingClientRect().height;
    // Idle resizes (an inline error, the viewport) keep the next glide's start honest.
    const observer = new ResizeObserver(() => { if (glide.current?.playState !== "running") last.current = element.getBoundingClientRect().height; });
    observer.observe(element);
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const changed = () => { if (media.matches) glide.current?.cancel(); };
    media.addEventListener("change", changed);
    return () => { observer.disconnect(); media.removeEventListener("change", changed); glide.current?.cancel(); };
  }, [ref]);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || previous.current === key) return;
    previous.current = key;
    // Interrupted mid-glide: start from where it visually is, not where it was headed.
    const from = glide.current?.playState === "running" ? element.getBoundingClientRect().height : last.current;
    glide.current?.cancel();
    const to = last.current = element.getBoundingClientRect().height;
    const duration = motionMs("content");
    const easing = getComputedStyle(document.documentElement).getPropertyValue("--ease-out").trim();
    if (!duration || !easing || Math.abs(from - to) < 1 || typeof element.animate !== "function") return;
    // Clip only while moving so focus rings are never cut at rest; flex-basis too, since a flex item ignores height otherwise.
    glide.current = element.animate([
      { height: `${from}px`, flexBasis: `${from}px`, overflow: "clip" },
      { height: `${to}px`, flexBasis: `${to}px`, overflow: "clip" },
    ], { duration, easing, id: "height-glide" });
  }, [ref, key]);
}

/** Keeps closing content mounted until its container's exit transition (a motion token) has played. */
export function useExitPresence(open: boolean, token: string) {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open || !mounted) return;
    const timer = setTimeout(() => setMounted(false), motionMs(token));
    return () => clearTimeout(timer);
  }, [open, mounted, token]);
  return open || mounted;
}

const activeItem = ":scope > :is([aria-current=page], [aria-selected=true], [aria-checked=true], [aria-pressed=true], label:has(:checked))";
/** The one sliding selection mark: render <span aria-hidden data-indicator className={indicatorClass} /> first in a `relative` row.
 *  A vertical list uses data-indicator="y" plus right-0: the bar stays full row width from CSS and only glides Y/height. */
export const indicatorClass = "pointer-events-none absolute top-0 left-0 transition-[transform,width,height,opacity] duration-[var(--motion-control-t)] ease-[var(--ease-in-out)]";
/** Glides the row's indicator onto its selected item; it lands without motion on first paint. */
export function useActiveIndicator<T extends HTMLElement>(active: string) {
  // A callback ref: a row that mounts after a loading state still gets placed (an object ref would be missed).
  const [row, ref] = useState<T | null>(null);
  useLayoutEffect(() => {
    const bar = row?.querySelector<HTMLElement>(":scope > [data-indicator]");
    if (!row || !bar) return;
    const place = () => {
      const item = row.querySelector<HTMLElement>(activeItem);
      if (item && !item.offsetWidth) return; // hidden (e.g. a closed drawer): place on first real layout, without a glide from 0
      const vertical = bar.dataset.indicator === "y";
      const first = !bar.style.height;
      if (first) bar.style.transition = "none";
      bar.style.opacity = item ? "1" : "0";
      if (item) Object.assign(bar.style, vertical
        ? { height: `${item.offsetHeight}px`, transform: `translateY(${item.offsetTop}px)` }
        : { width: `${item.offsetWidth}px`, height: `${item.offsetHeight}px`, transform: `translate(${item.offsetLeft}px, ${item.offsetTop}px)` });
      if (first) { void bar.offsetWidth; bar.style.transition = ""; }
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(place);
    for (const node of [row, ...row.children]) if (node !== bar) observer.observe(node);
    return () => observer.disconnect();
  }, [active, row]);
  return ref;
}
