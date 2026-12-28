import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { tapArea } from "@/components/ui/button";
import { Icon } from "./Icon";
import { settingsPanelClass } from "./Patterns";
import { indicatorClass, useActiveIndicator } from "./motion";

const storageKey = "riflo:appearance";
const preferences = ["system", "light", "dark"] as const;
type Preference = (typeof preferences)[number];
export function useAppearanceTheme() {
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const root = document.documentElement;
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let initialized = false;
    let revision = 0;
    let transition: ViewTransition | undefined;
    let effectiveTheme = root.dataset.theme;
    const apply = () => {
      const current = ++revision;
      const preference = (root.dataset.appearance as Preference) || "system";
      const theme = preference === "system" ? (media.matches ? "dark" : "light") : preference;
      const changed = effectiveTheme !== theme;
      effectiveTheme = theme;
      const update = () => {
        if (current !== revision) return;
        root.dataset.appearance = preference;
        root.dataset.theme = theme;
        root.style.colorScheme = theme;
        root.style.backgroundColor = "var(--paper)";
        document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#171614" : "#F8F6F2");
      };
      if (initialized && changed) {
        transition?.skipTransition();
        if (!reducedMotion.matches && document.startViewTransition) {
          transition = document.startViewTransition(update);
          // Rendering and appearance state never depend on the snapshot succeeding.
          void transition.finished.catch(() => undefined);
        } else update();
      } else update();
      initialized = true;
    };
    apply();
    const motionChanged = () => { if (reducedMotion.matches) transition?.skipTransition(); };
    reducedMotion.addEventListener("change", motionChanged);
    media.addEventListener("change", apply);
    window.addEventListener(storageKey, apply);
    return () => {
      revision++;
      transition?.skipTransition();
      reducedMotion.removeEventListener("change", motionChanged);
      media.removeEventListener("change", apply);
      window.removeEventListener(storageKey, apply);
    };
  }, []);
}

const icons = { system: "monitor", light: "sun", dark: "moon" } as const;

// Native radios keep arrow-key selection; the labels wear the SegmentedControl look.
export function Appearance() {
  const [preference, setPreference] = useState<Preference>(() => (document.documentElement.dataset.appearance as Preference) || "system");
  const track = useActiveIndicator<HTMLDivElement>(preference);
  const choose = (value: Preference) => {
    try { localStorage.setItem(storageKey, value); } catch { /* Keep working without storage. */ }
    document.documentElement.dataset.appearance = value;
    window.dispatchEvent(new Event(storageKey));
    setPreference(value);
  };
  // Mobile: "Appearance" with a right-aligned "This device", full-width control below. Desktop: stacked copy, control right.
  return <section className={cn(settingsPanelClass, "flex flex-wrap items-center justify-between gap-4 max-md:gap-3 md:rounded-md")} aria-labelledby="appearance-heading">
    <div className="min-w-0 max-md:flex max-md:w-full max-md:items-center max-md:justify-between max-md:gap-3">
      <h2 id="appearance-heading" className="m-0 font-sans text-body font-medium tracking-normal text-ink">Appearance</h2>
      <p id="appearance-description" className="mt-0.5 mb-0 text-ui text-muted-foreground max-md:mt-0 max-md:text-caption max-md:font-medium max-md:text-text-subtle"><span className="md:hidden">This device</span><span className="max-md:hidden">Applies to this device</span></p>
    </div>
    <div ref={track} role="radiogroup" aria-labelledby="appearance-heading" aria-describedby="appearance-description" className="relative inline-flex h-[42px] items-stretch gap-1 rounded-md bg-subtle p-1 max-md:w-full">
      <span aria-hidden="true" data-indicator className={cn(indicatorClass, "box-border rounded-sm border border-solid border-border-soft bg-surface")} />
      {preferences.map(value =>
      <label key={value} className={cn(tapArea, "group min-w-0 cursor-pointer max-md:flex-1")}>
        <input className="peer sr-only" type="radio" name="appearance" value={value} checked={preference === value} onChange={() => choose(value)} />
        <span className="flex h-full items-center justify-center gap-1.5 rounded-sm border border-solid border-transparent px-3 text-ui font-medium whitespace-nowrap text-muted-foreground transition-[color,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-safe:group-active:scale-[0.98] max-md:font-normal max-md:peer-checked:font-medium md:pr-3.5 md:pl-[13px] group-hover:text-ink peer-checked:text-ink peer-focus-visible:ring-2 peer-focus-visible:ring-ring forced-colors:peer-focus-visible:outline-2 forced-colors:peer-focus-visible:outline-solid forced-colors:peer-focus-visible:outline-[Highlight]"><Icon name={icons[value]} size={14} />{value[0].toUpperCase() + value.slice(1)}</span>
      </label>
    )}</div>
  </section>;
}
