import { cn } from "@/lib/utils"

const kinds = {
  text: "h-3 w-full rounded-xs",
  heading: "h-5 w-1/2 rounded-sm",
  card: "h-24 w-full rounded-lg",
  circle: "size-9 rounded-full",
}

export function SkeletonBlock({ kind = "text", className }: { kind?: keyof typeof kinds; className?: string }) {
  return <span aria-hidden="true" data-slot="skeleton" className={cn("block bg-[var(--skeleton-base)]", kinds[kind], className)} />
}
