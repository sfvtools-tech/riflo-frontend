import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import * as Slot from "@radix-ui/react-slot"

// Small visual controls keep a 44px tap area through an invisible ::after.
export const tapArea = "relative after:absolute after:left-1/2 after:top-1/2 after:size-full after:min-h-11 after:min-w-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-['']"

const buttonVariants = cva(
  "box-border border border-solid border-transparent forced-colors:border-[ButtonText] bg-transparent font-[inherit] text-foreground cursor-pointer motion-reduce:transition-none forced-colors:focus-visible:outline-solid forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-body font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,opacity,transform] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring disabled:pointer-events-none disabled:text-text-disabled aria-invalid:border-destructive aria-invalid:ring-destructive/50 aria-invalid:focus-visible:border-destructive aria-invalid:focus-visible:ring-destructive/50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed focus-visible:ring-offset-2 focus-visible:ring-offset-paper disabled:bg-primary/45 disabled:text-primary-foreground",
        destructive:
          "bg-destructive-fill text-destructive-foreground hover:bg-destructive-hover active:bg-destructive-pressed focus-visible:border-destructive focus-visible:ring-destructive/50 disabled:bg-disabled",
        "destructive-subtle":
          "border-destructive-border bg-destructive-bg text-destructive hover:bg-destructive-subtle-hover active:bg-destructive-subtle-hover focus-visible:border-destructive focus-visible:ring-destructive/50 disabled:border-transparent disabled:bg-disabled",
        outline:
          "border-border bg-surface text-ink hover:border-border-hover hover:bg-surface-hover active:bg-subtle disabled:border-transparent disabled:bg-disabled",
        secondary:
          "border-border bg-surface text-ink hover:border-border-hover hover:bg-surface-hover active:bg-subtle disabled:border-transparent disabled:bg-disabled",
        subtle: "bg-subtle text-ink hover:bg-subtle-hover active:bg-subtle-hover disabled:bg-disabled",
        ghost: "text-muted-foreground hover:bg-subtle hover:text-ink active:bg-subtle-hover",
        link: "text-muted-foreground hover:text-primary underline-offset-4 hover:underline data-[added]:text-foreground",
      },
      size: {
        default: "h-11 px-4 py-2 md:h-10 touch:h-11",
        compact: `h-8 w-fit gap-1.5 rounded-sm px-3 text-label [&_svg:not([class*='size-'])]:size-3.5 ${tapArea}`,
        xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-11 gap-2 rounded-md px-3 md:h-9 touch:h-11",
        lg: "h-12 rounded-md px-6 has-[>svg]:px-4",
        icon: `size-9 ${tapArea}`,
        "icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": `size-8 rounded-sm ${tapArea}`,
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
