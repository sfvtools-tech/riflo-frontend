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
        "relative inline-flex h-6 w-[42px] shrink-0 cursor-pointer items-center rounded-full border-0 p-0.5 transition-colors duration-[var(--motion-control)] ease-[var(--ease)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-default disabled:bg-disabled",
        "after:absolute after:-inset-y-2.5 after:inset-x-0 after:content-['']",
        checked ? "bg-primary" : "bg-border-hover",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-5 rounded-full bg-surface shadow-[var(--elev-1)] transition-transform duration-[var(--motion-control)] ease-[var(--ease)] motion-reduce:transition-none",
          checked && "translate-x-[18px]",
        )}
      />
    </button>
  )
}
