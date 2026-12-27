import * as React from "react"
import { cn } from "@/lib/utils"
import { Icon, type IconName } from "../../shared/ui/Icon"

export type NoticeTone = "info" | "warning" | "danger"

const tones: Record<NoticeTone, { box: string; icon: IconName }> = {
  info: { box: "border-primary/20 bg-primary-tint text-primary", icon: "circle-alert" },
  warning: { box: "border-warning-border bg-warning-bg text-warning", icon: "circle-alert" },
  danger: { box: "border-destructive-border bg-destructive-bg text-destructive", icon: "circle-alert" },
}

export function InlineNoticeBanner({ tone = "info", action, children, className, ...props }: React.ComponentProps<"div"> & {
  tone?: NoticeTone
  action?: React.ReactNode
}) {
  const { box, icon } = tones[tone]
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      data-slot="inline-notice"
      className={cn("flex items-start gap-2.5 rounded-md border border-solid px-3.5 py-[11px]", box, className)}
      {...props}
    >
      <span className="flex h-[18px] items-center"><Icon name={icon} size={15} /></span>
      {/* The action wraps under the copy once the copy would drop below 12rem, instead of squeezing it into a column. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1.5">
        <div className="min-w-0 flex-1 basis-48 text-ui text-ink">{children}</div>
        {action && <div className="shrink-0 text-ui font-medium">{action}</div>}
      </div>
    </div>
  )
}
