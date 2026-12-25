import * as React from "react"
import { cn } from "@/lib/utils"

export type SegmentedOption<T extends string> = { value: T; label: React.ReactNode }

export function SegmentedControl<T extends string>({ options, value, onChange, label, disabled, className }: {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  disabled?: boolean
  className?: string
}) {
  const group = React.useRef<HTMLDivElement>(null)
  function move(event: React.KeyboardEvent, index: number) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const next = (index + step + options.length) % options.length
    onChange(options[next].value)
    group.current?.querySelectorAll<HTMLButtonElement>("[role=radio]")[next]?.focus()
  }
  return (
    <div
      ref={group}
      role="radiogroup"
      aria-label={label}
      data-slot="segmented-control"
      className={cn("inline-flex h-[38px] w-fit items-stretch gap-[3px] rounded-md border border-solid border-border-soft bg-subtle p-[3px]", className)}
    >
      {options.map((option, index) => {
        const checked = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            onKeyDown={event => move(event, index)}
            className={cn(
              "cursor-pointer whitespace-nowrap rounded-[7px] border-0 px-3 [font-family:inherit] text-ui transition-[color,background-color,box-shadow] duration-[var(--motion-control)] ease-[var(--ease)] outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:text-text-disabled",
              checked ? "bg-surface font-medium text-ink shadow-[var(--elev-1)]" : "bg-transparent text-muted-foreground hover:text-ink",
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
