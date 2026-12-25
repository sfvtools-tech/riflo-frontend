import * as React from "react"
import { Button } from "./button"

// Desktop: 420px centred modal. Mobile: bottom sheet with a grabber and stacked full-width actions.
export function ConfirmDialog({ open, title, description, confirmLabel, cancelLabel = "Cancel", destructive = false, busy = false, canConfirm = true, onConfirm, onCancel }: {
  open: boolean
  title: string
  description?: React.ReactNode
  confirmLabel: string
  cancelLabel?: string
  destructive?: boolean
  busy?: boolean
  /** Hide the confirm action when it cannot succeed; cancel stays. */
  canConfirm?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const dialog = React.useRef<HTMLDialogElement>(null)
  const titleId = React.useId()
  React.useEffect(() => {
    const node = dialog.current
    if (!node) return
    if (open && !node.open) node.showModal()
    if (!open && node.open) node.close()
  }, [open])
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); if (!busy) onCancel() }}
      onClick={event => { if (event.target === event.currentTarget && !busy) onCancel() }}
      className="confirm-dialog m-auto w-[420px] max-w-[calc(100vw-32px)] rounded-xl border border-solid border-border-soft bg-surface p-[22px] text-ink shadow-[var(--shadow)] backdrop:bg-[var(--scrim)] max-md:mb-0 max-md:w-full max-md:max-w-none max-md:rounded-none max-md:rounded-t-sheet max-md:px-[22px] max-md:pt-3 max-md:pb-7"
    >
      <div className="flex flex-col gap-4">
        <span aria-hidden="true" className="mx-auto h-1 w-9 rounded-full bg-border-hover md:hidden" />
        <div className="flex flex-col gap-2">
          <h2 id={titleId} className="m-0 text-heading-lg font-semibold">{title}</h2>
          {description && <div className="m-0 text-body-sm text-muted-foreground">{description}</div>}
        </div>
        <div className="flex flex-col-reverse gap-2.5 md:flex-row md:justify-end">
          <Button variant="outline" className="max-md:w-full" disabled={busy} onClick={onCancel}>{cancelLabel}</Button>
          {canConfirm && <Button variant={destructive ? "destructive" : "default"} className="max-md:w-full" disabled={busy} onClick={onConfirm}>{confirmLabel}</Button>}
        </div>
      </div>
    </dialog>
  )
}
