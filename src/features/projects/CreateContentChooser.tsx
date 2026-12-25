import { Button } from "@/components/ui/button";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { Icon } from "../../shared/ui/Icon";
import { useHeightMotion } from "../../shared/ui/motion";
import type { Format } from "./generation-response";

const line = "block h-[3px] rounded-full";
/** Mini editorial previews for H1-C2 cards; copper marks the accent. */
function FormatPreview({ format }: { format: Format }) {
  const sheet = "rounded-sm border border-solid border-border-soft bg-surface shadow-[var(--elev-1)]";
  switch (format) {
    case "x_posts": return <div className={cn(sheet, "flex w-[72%] gap-2 p-2.5")}>
      <span className="flex flex-col items-center gap-0.5"><span className="size-2 rounded-full bg-editorial" /><span className="w-px flex-1 bg-border" /><span className="size-2 rounded-full bg-border-hover" /></span>
      <span className="flex flex-1 flex-col gap-1"><span className={cn(line, "w-1/2 bg-ink")} /><span className={cn(line, "w-3/4 bg-border")} /><span className="h-2" /><span className={cn(line, "w-1/2 bg-ink")} /><span className={cn(line, "w-2/3 bg-border")} /></span>
    </div>;
    case "linkedin_posts": return <div className={cn(sheet, "flex w-[72%] flex-col gap-1 p-2.5")}>
      <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-border-hover" /><span className={cn(line, "w-1/3 bg-ink")} /></span>
      <span className={cn(line, "mt-1 w-full bg-editorial")} /><span className={cn(line, "w-5/6 bg-border")} /><span className={cn(line, "w-2/3 bg-border")} />
    </div>;
    case "blogs": return <div className={cn(sheet, "flex w-[72%] flex-col gap-1 p-2.5")}>
      <span className={cn(line, "w-1/5 bg-editorial")} /><span className={cn(line, "h-1 w-4/5 bg-ink")} /><span className={cn(line, "h-1 w-3/5 bg-ink")} />
      <span className={cn(line, "mt-1 w-full bg-border")} /><span className={cn(line, "w-full bg-border")} /><span className={cn(line, "w-2/3 bg-border")} />
    </div>;
    case "newsletters": return <div className={cn(sheet, "flex w-[72%] flex-col gap-1 overflow-hidden")}>
      <span className="flex items-center gap-1 bg-subtle px-2.5 py-1.5"><span className={cn(line, "w-3/5 bg-ink")} /><span className="ml-auto size-2 rounded-full border border-solid border-editorial" /></span>
      <span className="flex flex-col gap-1 px-2.5 pb-2"><span className={cn(line, "w-1/2 bg-ink")} /><span className={cn(line, "w-full bg-border")} /><span className={cn(line, "h-1 w-1/3 bg-editorial")} /></span>
    </div>;
    case "carousels": return <div className="flex items-center gap-1.5">
      <span className={cn(sheet, "flex size-9 flex-col gap-1 p-1.5 opacity-70")}><span className={cn(line, "w-full bg-border")} /><span className={cn(line, "w-2/3 bg-border")} /></span>
      <span className={cn(sheet, "flex size-12 flex-col justify-center gap-1 border-editorial p-1.5")}><span className={cn(line, "w-full bg-ink")} /><span className={cn(line, "w-3/4 bg-ink")} /><span className={cn(line, "mt-1 w-1/3 bg-editorial")} /></span>
      <span className={cn(sheet, "flex size-9 flex-col gap-1 p-1.5 opacity-70")}><span className={cn(line, "w-full bg-border")} /><span className={cn(line, "w-2/3 bg-border")} /></span>
    </div>;
    case "short_videos": return <div className="flex items-center gap-1.5">
      <span className="grid h-12 w-7 place-items-center rounded-sm bg-editorial text-surface"><Icon name="play" size={10} /></span>
    </div>;
  }
}

/** H1-C2 format card: preview, title, credit cost, and one quiet line. */
export function FormatChoiceCard({ format, title, description, cost, reason, onChoose }: {
  format: Format; title: string; description: string; cost: string; reason?: string; onChoose: () => void;
}) {
  const restricted = !!reason;
  return (
    <button type="button" data-format={format} aria-label={`Choose ${title}`} onClick={onChoose}
      className={cn("group flex min-w-0 cursor-pointer flex-col gap-2 rounded-lg border border-solid border-border-soft bg-surface p-1.5 pb-3 text-left font-[inherit] outline-none transition-[border-color,box-shadow,background-color] duration-[var(--motion-control)] ease-[var(--ease)] focus-visible:ring-[3px] focus-visible:ring-ring",
        restricted ? "bg-paper" : "hover:border-primary hover:shadow-[var(--elev-2)]")}>
      <span aria-hidden="true" className={cn("grid h-[76px] place-items-center rounded-md bg-subtle max-sm:h-16", restricted && "opacity-50 grayscale")}>
        <FormatPreview format={format} />
      </span>
      <span className="flex flex-col gap-0.5 px-1.5">
        <span className="flex items-baseline justify-between gap-2">
          <strong className={cn("text-ui font-medium", restricted ? "text-muted-foreground" : "text-ink")}>{title}</strong>
          <span className={cn("shrink-0 font-mono text-caption max-sm:hidden", restricted ? "text-warning" : "text-muted-foreground")}>{restricted ? reason : cost}</span>
        </span>
        <span className="text-label text-muted-foreground">{description}</span>
        <span className={cn("font-mono text-caption sm:hidden", restricted ? "text-warning" : "text-muted-foreground")}>{restricted ? reason : cost}</span>
      </span>
    </button>
  );
}

export function CreateContentChooser({ children, footer, title, subtitle, badge, credits, open, onOpenChange, onBack, onOpen, onCloseAutoFocus, triggerMount }: {
  children: ReactNode;
  triggerMount?: HTMLElement | null;
  footer?: ReactNode;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  /** Mono "N credits left" in the header. */
  credits?: ReactNode;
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
  const launcher = <div className="create-content-chooser"><Button ref={trigger} size="compact" className="gap-1.5 max-md:size-9 max-md:rounded-md max-md:px-0" aria-haspopup="dialog" aria-label="Create content" onClick={() => { onOpen?.(); onOpenChange(true); }}>
      <Icon name="plus" size={14} /><span className="max-md:sr-only">Create content</span>
    </Button></div>;
  return <>
    {triggerMount ? createPortal(launcher, triggerMount) : triggerMount === undefined ? launcher : null}
    {createPortal(<dialog ref={dialog} aria-labelledby={`${id}-title`}
      className={cn("create-content-dialog box-border flex-col overflow-hidden border border-solid border-border-soft bg-surface p-0 text-ink shadow-[var(--shadow)] backdrop:bg-[var(--scrim)] open:flex",
        "m-auto w-[600px] max-w-[calc(100vw-32px)] max-h-[85svh] rounded-xl",
        "max-sm:mx-0 max-sm:mt-auto max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:max-h-[92svh] max-sm:rounded-none max-sm:rounded-t-sheet max-sm:border-x-0 max-sm:border-b-0")}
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
      <span aria-hidden="true" className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-border-hover sm:hidden" />
      <header className="flex shrink-0 items-start gap-2 px-5 pt-4 pb-3 max-sm:pt-3">
        {onBack && <Button variant="ghost" size="icon-sm" className="-ml-1.5 shrink-0" aria-label="Change format" onClick={onBack}><Icon name="arrow-left" /></Button>}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-1">
          <div className="flex min-w-0 items-center gap-2">
            <h2 ref={heading} tabIndex={-1} id={`${id}-title`} className="m-0 truncate font-sans text-heading-md font-semibold tracking-normal outline-none">{title}</h2>
            {badge}
          </div>
          {subtitle && <p className="m-0 text-label text-muted-foreground">{subtitle}</p>}
          {credits && <p className="m-0 font-mono text-mono text-muted-foreground sm:hidden">{credits}</p>}
        </div>
        {credits && <p className="m-0 shrink-0 pt-1.5 font-mono text-mono text-muted-foreground max-sm:hidden">{credits}</p>}
        <Button variant="ghost" size="icon-sm" className="shrink-0" aria-label="Close creation" onClick={() => onOpenChange(false)}><Icon name="close" /></Button>
      </header>
      <div ref={body} className="create-content-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5" onClickCapture={event => {
        const tile = (event.target as HTMLElement).closest<HTMLElement>("[data-format]");
        if (tile) lastFormat.current = tile.dataset.format ?? null;
      }}>
        <div ref={contentMotion}><div>{children}</div></div>
      </div>
      {footer && <footer className="flex shrink-0 items-center justify-between gap-4 border-0 border-t border-solid border-border-soft px-5 py-3.5 max-sm:flex-col max-sm:items-stretch max-sm:gap-2 max-sm:pb-[max(16px,env(safe-area-inset-bottom))]">{footer}</footer>}
    </dialog>, document.body)}
  </>;
}
