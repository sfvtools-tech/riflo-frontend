import * as React from "react"
import { Button } from "./button"
import { backdropDismiss } from "../../shared/ui/backdrop"

// Desktop: 420px centred modal. Mobile: bottom sheet with a grabber and stacked full-width actions.
export function ConfirmDialog({ open, title, description, confirmLabel, cancelLabel = "Keep editing", destructive = false, busy = false, canConfirm = true, onConfirm, onCancel }: {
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
  const cancel = React.useRef<HTMLButtonElement>(null)
  const confirm = React.useRef<HTMLButtonElement>(null)
  const wasBusy = React.useRef(false)
  React.useEffect(() => {
    const node = dialog.current
    if (!node) return
    if (open && !node.open) node.showModal()
    if (!open && node.open) node.close()
  }, [open])
  // Disabled actions drop focus; hold it on the modal while busy, then hand it to the next useful action.
  React.useEffect(() => {
    if (busy) dialog.current?.focus()
    else if (wasBusy.current && dialog.current?.open) (canConfirm ? confirm : cancel).current?.focus()
    wasBusy.current = busy
    if (!busy) return
    // A second Escape bypasses a prevented cancel event; block the key itself while the action is pending.
    const holdEscape = (event: KeyboardEvent) => { if (event.key === "Escape") event.preventDefault() }
    document.addEventListener("keydown", holdEscape)
    return () => document.removeEventListener("keydown", holdEscape)
  }, [busy, canConfirm])
  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); if (!busy) onCancel() }}
      {...backdropDismiss(() => { if (!busy) onCancel() })}
      className="confirm-dialog outline-none m-auto w-[420px] max-w-[calc(100vw-32px)] rounded-xl border border-solid border-border bg-surface p-[22px] text-ink shadow-[var(--shadow-dialog)] backdrop:bg-[var(--scrim)] max-md:mb-0 max-md:w-full max-md:max-w-none max-md:rounded-none max-md:rounded-t-sheet max-md:px-[22px] max-md:pt-3 max-md:pb-[max(28px,env(safe-area-inset-bottom))]"
    >
      <div className="flex flex-col gap-4">
        <span aria-hidden="true" className="mx-auto h-1 w-9 rounded-full bg-border md:hidden" />
        <div className="flex flex-col gap-1.5">
          <h2 id={titleId} className="m-0 text-heading-lg font-semibold">{title}</h2>
          {description && <div className="m-0 text-ui text-muted-foreground">{description}</div>}
        </div>
        <div className="flex flex-col-reverse gap-2.5 md:flex-row md:justify-end">
          <Button ref={cancel} variant="outline" className="max-md:w-full md:max-lg:h-11" disabled={busy} onClick={onCancel}>{cancelLabel}</Button>
          {canConfirm && <Button ref={confirm} variant={destructive ? "destructive" : "default"} className="max-md:w-full md:max-lg:h-11" disabled={busy} onClick={onConfirm}>{confirmLabel}</Button>}
        </div>
      </div>
    </dialog>
  )
}
