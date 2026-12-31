import * as React from "react"
import { cn } from "@/lib/utils"
import { backdropDismiss } from "../../shared/ui/backdrop"

// "drawer": 360px right slide-over from md up, bottom sheet below. "bottom": always a bottom sheet.
export function Sheet({ open, onClose, label, variant = "drawer", className, children }: {
  open: boolean
  onClose: () => void
  label: string
  variant?: "drawer" | "bottom"
  className?: string
  children: React.ReactNode
}) {
  const dialog = React.useRef<HTMLDialogElement>(null)
  React.useEffect(() => {
    const node = dialog.current
    if (!node) return
    if (open && !node.open) node.showModal()
    if (!open && node.open) node.close()
  }, [open])
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      data-variant={variant}
      // React re-dispatches a nested dialog's cancel/close (e.g. Delete confirm) up the tree; only our own dismisses the sheet.
      onCancel={event => { if (event.target !== event.currentTarget) return; event.preventDefault(); onClose() }}
      // Programmatic close (open turned false, e.g. Details moving inline at 1024px) is not a user dismissal.
      onClose={event => { if (open && event.target === event.currentTarget) onClose() }}
      {...backdropDismiss(onClose)}
      className={cn(
        "sheet-panel box-border flex-col overflow-hidden border-solid border-border bg-surface p-0 text-ink shadow-[var(--shadow)] backdrop:bg-[var(--scrim)] open:flex",
        "mx-0 mt-auto mb-0 max-h-[85svh] w-full max-w-none rounded-t-sheet border-x-0 border-t border-b-0",
        variant === "drawer" && "md:mt-0 md:mr-0 md:ml-auto md:h-svh md:max-h-none md:w-[360px] md:rounded-none md:border-y-0 md:border-r-0 md:border-l",
        className,
      )}
    >
      <span aria-hidden="true" className={cn("mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-border", variant === "drawer" && "md:hidden")} />
      {children}
    </dialog>
  )
}
