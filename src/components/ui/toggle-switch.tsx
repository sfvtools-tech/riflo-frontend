import * as React from "react"
import { cn } from "@/lib/utils"

export function ToggleSwitch({ checked, onCheckedChange, className, ...props }: Omit<React.ComponentProps<"button">, "onChange"> & {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-slot="toggle-switch"
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-0 p-0.5 transition-colors duration-[var(--motion-control-t)] ease-[var(--ease-hover)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-default disabled:bg-disabled",
        "after:absolute after:-inset-x-1 after:-inset-y-3 after:content-['']",
        checked ? "bg-primary" : "bg-border-hover",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-4 rounded-full bg-surface shadow-[var(--elev-1)] transition-transform duration-[var(--motion-control-t)] ease-[var(--ease-in-out)] motion-reduce:transition-none",
          checked && "translate-x-4",
        )}
      />
    </button>
  )
}
