import { cn } from "@/lib/utils"
import { Icon } from "../../shared/ui/Icon"

export function CreditsPill({ credits, low = false, className }: { credits: number; low?: boolean; className?: string }) {
  return (
    <span
      data-slot="credits-pill"
      className={cn(
        "inline-flex h-[26px] w-fit shrink-0 items-center gap-1.5 rounded-full border border-solid px-2.5 font-mono text-mono font-medium slashed-zero tabular-nums whitespace-nowrap",
        low ? "border-warning-border bg-warning-bg text-warning" : "border-border-soft bg-subtle text-muted-foreground",
        className,
      )}
    >
      <Icon name="sparkles" size={12} />
      {credits} {credits === 1 ? "credit" : "credits"}
    </span>
  )
}
