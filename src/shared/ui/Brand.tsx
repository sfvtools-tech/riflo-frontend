import { Feather } from "lucide-react";

export function Brand() {
  return (
    <span className="brand">
      <svg
        viewBox="0 0 32 32"
        width="32"
        height="32"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M7 25V14a7 7 0 0 1 14 0v2H11m10-2a5 5 0 0 1 5 5v6M11 14v11"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
      riflo<span className="brand-dot">.</span>
    </span>
  );
}

/** App shell lockup: feather mark tile + Calistoga wordmark (Figma 04 App Shell). */
export function BrandLockup({ markOnly = false }: { markOnly?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-ink">
      <span aria-hidden="true" className="grid size-[22px] shrink-0 place-items-center rounded-xs bg-primary text-primary-foreground">
        <Feather size={13} strokeWidth={1.75} />
      </span>
      {!markOnly && <span className="font-display text-[18px] leading-none">Riflo</span>}
    </span>
  );
}
