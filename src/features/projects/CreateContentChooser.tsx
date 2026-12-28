import { Button } from "@/components/ui/button";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { Icon } from "../../shared/ui/Icon";
import { useContentMotion, useHeightMotion } from "../../shared/ui/motion";
import type { Format } from "./generation-response";

// Figma H1-C2 art is drawn on a 200x100 canvas; mobile cards scale it to 144x72.
const sheet = "absolute rounded-sm border border-solid border-border bg-surface shadow-[var(--elev-1)]";
const back = "absolute rounded-sm border border-solid border-border-soft bg-paper";
const bar = "absolute rounded-full";
const avatar = "absolute rounded-full border border-solid";
/** Mini editorial previews for H1-C2 cards; copper marks the accent. */
function FormatPreview({ format }: { format: Format }) {
  switch (format) {
    case "x_posts": return <span className={cn(sheet, "top-3 left-7 h-[78px] w-36")}>
      <span className={cn(avatar, "top-2.5 left-2.5 size-2.5 border-editorial bg-editorial/15")} /><span className="absolute top-[22px] left-[14px] h-6 w-px bg-editorial/40" /><span className={cn(avatar, "top-12 left-2.5 size-2.5 border-border-hover bg-subtle")} />
      <span className={cn(bar, "top-[11px] left-8 h-1 w-10 bg-ink/80")} /><span className={cn(bar, "top-5 left-8 h-[3px] w-[94px] bg-muted-foreground/35")} /><span className={cn(bar, "top-[27px] left-8 h-[3px] w-[76px] bg-muted-foreground/25")} />
      <span className="absolute top-[39px] left-8 h-px w-[100px] bg-editorial/25" />
      <span className={cn(bar, "top-[49px] left-8 h-1 w-[34px] bg-ink/45")} /><span className={cn(bar, "top-[58px] left-8 h-[3px] w-[88px] bg-muted-foreground/30")} />
    </span>;
    case "linkedin_posts": return <span className={cn(sheet, "top-3 left-7 h-[78px] w-36")}>
      <span className={cn(avatar, "top-2 left-2.5 size-3.5 border-editorial bg-editorial/15")} /><span className={cn(bar, "top-2.5 left-[30px] h-1 w-[46px] bg-ink/80")} /><span className={cn(bar, "top-[17px] left-[30px] h-[3px] w-[30px] bg-muted-foreground/30")} />
      <span className={cn(bar, "top-[30px] left-2.5 h-[3px] w-[122px] bg-ink/60")} />
      <span className="absolute top-[39px] left-2.5 h-[18px] w-[122px] overflow-hidden rounded-xs bg-subtle"><span className="absolute inset-y-0 left-0 w-[3px] bg-editorial" /><span className={cn(bar, "top-1 left-2 h-[3px] w-[86px] bg-muted-foreground/35")} /><span className={cn(bar, "top-[11px] left-2 h-[3px] w-[60px] bg-muted-foreground/25")} /></span>
      <span className={cn(bar, "top-[64px] left-2.5 h-0.5 w-5 bg-muted-foreground/25")} /><span className={cn(bar, "top-[64px] left-[38px] h-0.5 w-5 bg-muted-foreground/25")} /><span className={cn(bar, "top-[64px] left-[66px] h-0.5 w-5 bg-muted-foreground/25")} />
    </span>;
    case "blogs": return <>
      <span className={cn(back, "top-2 left-11 h-[82px] w-28")} />
      <span className={cn(sheet, "top-[13px] left-9 h-[79px] w-32")}>
        <span className={cn(bar, "top-[11px] left-3 h-0.5 w-[18px] bg-editorial")} /><span className="absolute top-[18px] left-3 h-[5.5px] w-[92px] rounded-xs bg-ink/80" /><span className="absolute top-[27px] left-3 h-[5.5px] w-16 rounded-xs bg-ink/80" />
        <span className="absolute top-[39px] left-3 h-px w-[100px] bg-border-soft" />
        <span className={cn(bar, "top-[46px] left-3 h-[3px] w-[98px] bg-muted-foreground/35")} /><span className={cn(bar, "top-[53px] left-3 h-[3px] w-[88px] bg-muted-foreground/30")} /><span className={cn(bar, "top-[60px] left-3 h-[3px] w-[94px] bg-muted-foreground/25")} /><span className={cn(bar, "top-[67px] left-3 h-[3px] w-[58px] bg-muted-foreground/20")} />
      </span>
    </>;
    case "newsletters": return <>
      <span className={cn(sheet, "top-3 left-8 h-[22px] w-34")}>
        <span className={cn(bar, "top-[5px] left-2 h-[2.5px] w-3.5 bg-muted-foreground/30")} /><span className={cn(bar, "top-[11px] left-2 h-[2.5px] w-3.5 bg-muted-foreground/30")} />
        <span className={cn(bar, "top-1 left-7 h-[3px] w-[62px] bg-ink/70")} /><span className={cn(bar, "top-[11px] left-7 h-[2.5px] w-10 bg-muted-foreground/30")} />
        <span className={cn(avatar, "top-[5px] right-2 grid size-2.5 place-items-center border-editorial")}><span className="size-1 rounded-full bg-editorial" /></span>
      </span>
      <span className={cn(sheet, "top-[39px] left-8 h-[49px] w-34")}>
        <span className={cn(bar, "top-2 left-2 h-1 w-[42px] bg-ink/70")} /><span className={cn(bar, "top-[17px] left-2 h-[3px] w-[114px] bg-muted-foreground/35")} /><span className={cn(bar, "top-6 left-2 h-[3px] w-[98px] bg-muted-foreground/25")} />
        <span className="absolute top-[33px] left-2 h-1.5 w-[34px] rounded-xs bg-editorial" />
      </span>
    </>;
    case "carousels": return <>
      {["left-7", "left-30"].map(left => <span key={left} className={cn(back, "top-[19px] size-13", left)}>
        <span className={cn(bar, "top-3 h-[3.5px] w-6 bg-muted-foreground/35", left === "left-7" ? "left-1.5" : "right-1.5")} /><span className={cn(bar, "top-5 h-[2.5px] w-[18px] bg-muted-foreground/20", left === "left-7" ? "left-1.5" : "right-1.5")} /><span className={cn(bar, "top-[26px] h-[2.5px] w-[22px] bg-muted-foreground/20", left === "left-7" ? "left-1.5" : "right-1.5")} />
      </span>)}
      <span className={cn(sheet, "top-3 left-17 size-16")}>
        <span className={cn(bar, "top-2 left-2 h-0.5 w-4 bg-editorial")} /><span className={cn(bar, "top-[17px] left-2 h-[4.5px] w-11 bg-ink/80")} /><span className={cn(bar, "top-[25px] left-2 h-[4.5px] w-8 bg-ink/80")} />
        <span className={cn(bar, "top-9 left-2 h-[2.5px] w-[46px] bg-muted-foreground/35")} /><span className={cn(bar, "top-[42px] left-2 h-[2.5px] w-[34px] bg-muted-foreground/25")} /><span className={cn(bar, "top-[51px] left-2 h-0.5 w-2.5 bg-editorial/45")} />
      </span>
      <span className={cn(bar, "top-[84px] left-22 size-[3px] bg-border")} /><span className={cn(bar, "top-[84px] left-[95px] h-[3px] w-2.5 bg-editorial")} /><span className={cn(bar, "top-[84px] left-[109px] size-[3px] bg-border")} />
    </>;
    case "short_videos": return <>
      <span className={cn(back, "top-[18px] left-9 h-[46px] w-32")}>
        <span className="absolute top-1.5 left-1.5 size-[5px] border-0 border-t border-l border-solid border-border-hover" /><span className="absolute bottom-1.5 left-1.5 size-[5px] border-0 border-b border-l border-solid border-border-hover" />
        <span className="absolute top-1.5 right-1.5 size-[5px] border-0 border-t border-r border-solid border-border-hover" /><span className="absolute right-1.5 bottom-1.5 size-[5px] border-0 border-r border-b border-solid border-border-hover" />
      </span>
      <span className={cn(sheet, "top-[9px] left-[79px] h-[66px] w-[42px] p-0.5")}>
        <span className="relative block h-[60px] w-9 rounded-xs bg-editorial text-surface">
          <span className="absolute top-4 left-[9px] grid size-[18px] place-items-center rounded-full border border-solid border-surface/70"><Icon name="play" size={8} /></span>
          <span className="absolute top-12 left-1.5 h-[5px] w-6 rounded-full bg-surface/90" /><span className="absolute top-[50px] left-[9px] h-[1.5px] w-2.5 rounded-full bg-editorial" /><span className="absolute top-[50px] left-[21px] h-[1.5px] w-1.5 rounded-full bg-ink/55" />
        </span>
      </span>
      <span className="absolute top-[81px] left-[54px] flex h-2.5 w-[92px] items-center gap-1 rounded-full border border-solid border-border bg-surface px-1">
        <span className="size-1 shrink-0 rounded-full bg-editorial" /><span className="h-0.5 flex-1 rounded-full bg-border"><span className="block h-full w-2/5 rounded-full bg-editorial" /></span>
      </span>
    </>;
  }
}

/** H1-C2 format card: preview, title, credit cost, and one quiet line. */
export function FormatChoiceCard({ format, title, description, cost, reason, onChoose }: {
  format: Format; title: string; description: string; cost: string; reason?: string; onChoose: () => void;
}) {
  const restricted = !!reason;
  const costClass = cn("shrink-0 font-mono text-mono font-medium", restricted ? "text-warning" : "text-text-subtle");
  return (
    <button type="button" data-format={format} aria-label={`Choose ${title}`} onClick={onChoose}
      className={cn("group flex min-w-0 cursor-pointer flex-col gap-2.5 rounded-lg border border-solid border-border bg-surface p-2 pb-3 text-left font-[inherit] outline-none transition-[border-color,box-shadow,background-color,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] focus-visible:ring-[3px] focus-visible:ring-ring",
        "max-sm:gap-2 max-sm:rounded-md max-sm:border-border-soft max-sm:bg-paper max-sm:p-2.5 max-sm:pb-3",
        restricted ? "opacity-[.56]" : "hover:border-primary hover:shadow-[var(--elev-2)] motion-safe:active:scale-[0.985]")}>
      <span aria-hidden="true" className="relative h-[100px] overflow-hidden rounded-sm bg-subtle max-sm:h-[72px] max-sm:rounded-md max-sm:border max-sm:border-solid max-sm:border-border-soft">
        {/* Desktop hover: the art leans in a touch inside its clipped box. */}
        <span className={cn("absolute top-1/2 left-1/2 h-[100px] w-[200px] -translate-1/2 transition-[scale] duration-[var(--motion-content-t)] ease-[var(--ease-out)] max-sm:scale-[.72]", !restricted && "motion-safe:sm:group-hover:scale-[1.03]")}><FormatPreview format={format} /></span>
      </span>
      <span className="flex flex-col gap-1 px-1.5 max-sm:gap-0.5 max-sm:px-0">
        <span className="flex items-center justify-between gap-1.5">
          <strong className="text-body font-medium text-ink">{title}</strong>
          <span className={cn(costClass, "max-sm:hidden")}>{restricted ? reason : cost}</span>
        </span>
        <span className="text-label text-muted-foreground max-sm:text-caption max-sm:font-medium">{description}</span>
        <span className={cn(costClass, "sm:hidden")}>{restricted ? reason : cost}</span>
      </span>
    </button>
  );
}

export function CreateContentChooser({ children, footer, title, subtitle, credits, open, onOpenChange, onBack, onOpen, onCloseAutoFocus, triggerMount, triggerDisabled = false }: {
  children: ReactNode;
  triggerMount?: HTMLElement | null;
  triggerDisabled?: boolean;
  footer?: ReactNode;
  title: string;
  subtitle?: string;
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
  // Step 1 (formats) <-> Step 2 (a format's options) settles in rather than hard-swapping.
  const stepMotion = useContentMotion<HTMLDivElement>(onBack ? title : "");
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
  const launcher = <div className="create-content-chooser"><Button ref={trigger} size="compact" className="gap-1.5 max-md:size-9 max-md:rounded-md max-md:px-0" aria-haspopup="dialog" aria-label="Create content" disabled={triggerDisabled} onClick={() => { onOpen?.(); onOpenChange(true); }}>
      <Icon name="plus" size={14} /><span className="max-md:sr-only">Create content</span>
    </Button></div>;
  return <>
    {triggerMount ? createPortal(launcher, triggerMount) : triggerMount === undefined ? launcher : null}
    {createPortal(<dialog ref={dialog} aria-labelledby={`${id}-title`}
      className={cn("create-content-dialog box-border flex-col overflow-hidden border border-solid border-border bg-surface p-0 text-ink shadow-[var(--shadow-dialog)] backdrop:bg-[var(--scrim)] open:flex",
        "m-auto w-[720px] max-w-[calc(100vw-32px)] max-h-[85svh] rounded-lg",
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
      <span aria-hidden="true" className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-border sm:hidden" />
      <header className="flex shrink-0 items-start gap-2 px-6 pt-6 pb-5 max-sm:px-[18px] max-sm:pt-4 max-sm:pb-4">
        {onBack && <Button variant="ghost" size="icon-sm" className="-ml-1.5 shrink-0" aria-label="Change format" onClick={onBack}><Icon name="arrow-left" /></Button>}
        <div className="flex min-w-0 flex-1 flex-col gap-1 pt-1">
          <h2 ref={heading} tabIndex={-1} id={`${id}-title`} className="m-0 truncate font-sans text-heading-md font-semibold outline-none">{title}</h2>
          {subtitle && <p className="m-0 text-ui text-muted-foreground max-md:hidden">{subtitle}</p>}
          {/* Mobile Step 1 stacks credits under the title; Step 2 keeps Back · Title · credits on one row. */}
          {credits && !onBack && <p className="m-0 font-mono text-mono font-medium text-text-subtle sm:hidden">{credits}</p>}
        </div>
        {credits && <p className={cn("m-0 shrink-0 pt-1.5 font-mono text-mono font-medium text-text-subtle", !onBack && "max-sm:hidden")}>{credits}</p>}
        <Button variant="ghost" size="icon-sm" className={cn("shrink-0", onBack && "max-sm:hidden")} aria-label="Close creation" onClick={() => onOpenChange(false)}><Icon name="close" className="max-sm:size-[18px]" /></Button>
      </header>
      {onBack && <hr aria-hidden="true" className="mx-6 mt-0 mb-5 h-0 shrink-0 border-0 border-t border-solid border-border-soft max-sm:hidden" />}
      <div ref={body} className={cn("create-content-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6 max-sm:px-[18px] max-sm:pb-5", footer && "pb-5")} onClickCapture={event => {
        const tile = (event.target as HTMLElement).closest<HTMLElement>("[data-format]");
        if (tile) lastFormat.current = tile.dataset.format ?? null;
      }}>
        <div ref={contentMotion}><div ref={stepMotion}>{children}</div></div>
      </div>
      {footer && <footer className="mx-6 flex shrink-0 items-center justify-between gap-4 border-0 border-t border-solid border-border-soft pt-4 pb-6 max-sm:mx-0 max-sm:px-[18px] max-sm:pt-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-2 max-sm:pb-[max(16px,env(safe-area-inset-bottom))]">{footer}</footer>}
    </dialog>, document.body)}
  </>;
}
