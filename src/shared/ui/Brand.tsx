import { Feather } from "lucide-react";
import { cn } from "@/lib/utils";

/** Standalone wordmark for system pages (splash, ErrorBoundary): bare feather + Calistoga; size via font-size class. */
export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-display leading-none text-ink", className)}>
      <Feather size="0.93em" strokeWidth={1.75} className="text-[var(--brand-mark)]" aria-hidden="true" />
      Riflo
    </span>
  );
}

/** App shell lockup: feather mark tile + Calistoga wordmark (Figma 04 App Shell). markOnly keeps the wordmark mounted and fades it, so the rail can slide. */
export function BrandLockup({ markOnly = false }: { markOnly?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-ink">
      {/* -mx-px keeps the 28px rail tile centred on the 26px lockup tile. */}
      <span aria-hidden="true" className={cn("grid shrink-0 place-items-center rounded-sm bg-primary text-primary-foreground transition-[width,height,margin] duration-[var(--motion-content-t)] ease-[var(--ease-in-out)] motion-reduce:transition-none", markOnly ? "-mx-px size-7" : "size-[26px]")}>
        <Feather size="54%" strokeWidth={1.75} />
      </span>
      <span className={cn("font-display text-[18px] leading-[22px] transition-opacity duration-[var(--motion-content-t)] ease-[var(--ease-out)] motion-reduce:transition-none", markOnly && "opacity-0")}>Riflo</span>
    </span>
  );
}
