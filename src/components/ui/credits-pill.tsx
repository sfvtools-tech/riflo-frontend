import { cn } from "@/lib/utils"
import { tapArea } from "./button"
import { Icon } from "../../shared/ui/Icon"

export function CreditsPill({ credits, low = false, className }: { credits: number; low?: boolean; className?: string }) {
  return (
    <a
      href="/usage"
      data-slot="credits-pill"
      aria-label={`${credits} ${credits === 1 ? "credit" : "credits"} left. View usage`}
      className={cn(
        tapArea,
        "inline-flex h-7 w-fit shrink-0 items-center gap-1.5 rounded-full border border-solid px-2.5 font-mono text-mono font-medium slashed-zero tabular-nums whitespace-nowrap no-underline outline-none transition-[color,background-color,border-color,box-shadow,transform,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] hover:border-border-hover hover:shadow-[var(--elev-1)] focus-visible:ring-2 focus-visible:ring-ring active:scale-[var(--press-scale)] motion-reduce:transition-none motion-reduce:active:scale-100",
        low ? "border-warning-border bg-warning-bg text-warning" : "border-border-soft bg-subtle text-muted-foreground",
        className,
      )}
    >
      <Icon name="sparkles" size={12} />
      {credits} {credits === 1 ? "credit" : "credits"}
    </a>
  )
}
