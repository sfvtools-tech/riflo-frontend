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

/** App shell lockup: feather mark tile + Calistoga wordmark (Figma 04 App Shell). */
export function BrandLockup({ markOnly = false }: { markOnly?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-ink">
      <span aria-hidden="true" className={cn("grid shrink-0 place-items-center rounded-sm bg-primary text-primary-foreground", markOnly ? "size-7" : "size-[26px]")}>
        <Feather size={markOnly ? 15 : 14} strokeWidth={1.75} />
      </span>
      {!markOnly && <span className="font-display text-[18px] leading-[22px]">Riflo</span>}
    </span>
  );
}
