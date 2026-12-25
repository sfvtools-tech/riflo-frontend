import * as React from "react"
import { cn } from "@/lib/utils"

export type StatusTone = "neutral" | "primary" | "success" | "warning" | "danger"

const tones: Record<StatusTone, string> = {
  neutral: "border-border-soft bg-subtle text-muted-foreground",
  primary: "border-primary/20 bg-primary-tint text-primary",
  success: "border-success-border bg-success-bg text-success",
  warning: "border-warning-border bg-warning-bg text-warning",
  danger: "border-destructive-border bg-destructive-bg text-destructive",
}

export function StatusBadge({ tone = "neutral", className, ...props }: React.ComponentProps<"span"> & { tone?: StatusTone }) {
  return (
    <span
      data-slot="status-badge"
      className={cn("inline-flex h-5 w-fit shrink-0 items-center gap-1 rounded-xs border border-solid px-2 text-caption font-medium whitespace-nowrap", tones[tone], className)}
      {...props}
    />
  )
}
