import * as React from "react"
import { cn } from "@/lib/utils"
import { tapArea } from "@/components/ui/button"
import { indicatorClass, useActiveIndicator } from "@/shared/ui/motion"

export type SegmentedOption<T extends string> = { value: T; label: React.ReactNode }

export function SegmentedControl<T extends string>({ options, value, onChange, label, disabled, className }: {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  disabled?: boolean
  className?: string
}) {
  const group = useActiveIndicator<HTMLDivElement>(value)
  function move(event: React.KeyboardEvent, index: number) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const next = (index + step + options.length) % options.length
    onChange(options[next].value)
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role=radio]")[next]?.focus()
  }
  return (
    <div
      ref={group}
      role="radiogroup"
      aria-label={label}
      data-slot="segmented-control"
      className={cn("relative inline-flex h-[38px] w-fit items-stretch gap-0.5 rounded-sm bg-subtle p-[3px]", className)}
    >
      <span aria-hidden="true" data-indicator className={cn(indicatorClass, "box-border rounded-sm border border-solid border-border-soft bg-surface shadow-[var(--elev-1)]")} />
      {options.map((option, index) => {
        const checked = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            // With nothing chosen yet (value ""), the first option takes focus.
            tabIndex={checked || (index === 0 && !options.some(item => item.value === value)) ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            onKeyDown={event => move(event, index)}
            className={cn(
              "cursor-pointer whitespace-nowrap rounded-sm border border-solid border-transparent bg-transparent px-2.5 [font-family:inherit] text-ui transition-[color,box-shadow,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-default disabled:text-text-disabled motion-safe:not-disabled:active:scale-[0.98]",
              tapArea,
              checked ? "font-medium text-ink" : "text-muted-foreground hover:text-ink",
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
