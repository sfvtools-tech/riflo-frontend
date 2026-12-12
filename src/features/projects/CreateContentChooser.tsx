import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../shared/ui/Icon";
import { useHeightMotion } from "../../shared/ui/motion";
import { formatMeta, type Format } from "./generation-response";

export function ContentFormatIcon({ format }: { format: Format }) {
  return <span className="generation-format-icon"><Icon name={formatMeta[format].icon} size={18} /></span>;
}

export function CreateContentChooser({ children, footer, title, open, onOpenChange, onBack, onOpen, onCloseAutoFocus, triggerMount }: {
  children: ReactNode;
  triggerMount?: HTMLElement | null;
  footer?: ReactNode;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onBack?: () => void;
  onOpen?: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const id = useId();
  const contentMotion = useHeightMotion();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const lastFormat = useRef<string | null>(null);
  const wasOptions = useRef(false);
  const pointerDownOnBackdrop = useRef(false);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
    if (!open) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, [open]);
  useLayoutEffect(() => {
    if (!open) {
      wasOptions.current = false;
      return;
    }
    body.current?.scrollTo({ top: 0 });
    const tile = !onBack && wasOptions.current && lastFormat.current
      ? body.current?.querySelector<HTMLButtonElement>(`[data-format="${lastFormat.current}"]`)
      : null;
    (tile ?? heading.current)?.focus({ preventScroll: true });
    wasOptions.current = !!onBack;
  }, [open, title, !!onBack]);
  const launcher = <div className="create-content-chooser"><Button ref={trigger} className="min-h-11 gap-2 rounded-lg px-5 has-[>svg]:px-5 whitespace-nowrap" aria-haspopup="dialog" onClick={() => { onOpen?.(); onOpenChange(true); }}>
      <Icon name="plus" size={16} /> Create content
    </Button></div>;
  return <>
    {triggerMount ? createPortal(launcher, triggerMount) : triggerMount === undefined ? launcher : null}
    {createPortal(<dialog ref={dialog} className="create-content-dialog" aria-labelledby={`${id}-title`}
      onPointerDown={event => { pointerDownOnBackdrop.current = event.target === event.currentTarget; }}
      onMouseDown={event => { pointerDownOnBackdrop.current = event.target === event.currentTarget; }}
      onClick={event => {
        const fromBackdrop = pointerDownOnBackdrop.current;
        pointerDownOnBackdrop.current = false;
        if (fromBackdrop && event.target === event.currentTarget) onOpenChange(false);
      }}
      onCancel={event => { event.preventDefault(); onOpenChange(false); }}
      onClose={() => {
        pointerDownOnBackdrop.current = false;
        const event = new Event("closeAutoFocus", { cancelable: true });
        onCloseAutoFocus?.(event);
        if (!event.defaultPrevented && trigger.current?.isConnected) trigger.current.focus();
      }}>
      <div className="create-content-top">
        <ol className="create-content-steps" aria-label="Creation steps">
          <li aria-current={!onBack ? "step" : undefined}><span>1</span> Format</li>
          <li aria-current={onBack ? "step" : undefined}><span>2</span> Options</li>
        </ol>
        <Button variant="ghost" size="icon" className="create-content-close size-11 shrink-0 rounded-lg p-0 text-muted-foreground" aria-label="Close creation" onClick={() => onOpenChange(false)}><Icon name="close" size={16} /></Button>
      </div>
      <div ref={body} className="create-content-body" onClickCapture={event => {
        const tile = (event.target as HTMLElement).closest<HTMLElement>("[data-format]");
        if (tile) lastFormat.current = tile.dataset.format ?? null;
      }}>
        {onBack && <button type="button" className="back-link create-content-back" onClick={onBack}><ChevronLeft size={16} strokeWidth={1.5} aria-hidden="true" />Change format</button>}
        <h2 ref={heading} tabIndex={-1} id={`${id}-title`}>{title}</h2>
        <div ref={contentMotion}><div>{children}</div></div>
      </div>
      {footer && <div className="create-content-footer">{footer}</div>}
    </dialog>, document.body)}
  </>;
}
