import { cloneElement, isValidElement, useState, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./Icon";
import { Brand } from "./Brand";
import { Button, tapArea } from "@/components/ui/button";
import { useExitPresence } from "./motion";

// Figma 03 Riflo Patterns. Phase 4 wires these into the project workspace.

/** H1c tab: the row's shared sliding indicator (useActiveIndicator) draws the underline below 1024px and the pill above. Place inside a role="tablist". */
export function FormatSwitcherTab({ label, count, active = false, className, ...props }: ComponentProps<"button"> & {
  label: ReactNode;
  count?: number;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={cn(
        "relative z-10 inline-flex h-[30px] shrink-0 cursor-pointer items-center gap-[5px] rounded-sm border-0 bg-transparent px-3 font-[inherit] text-ui whitespace-nowrap outline-none transition-[color,background-color,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-safe:active:scale-[var(--press-scale)] focus-visible:ring-2 focus-visible:ring-ring max-lg:h-11 max-lg:min-w-11 max-lg:items-start max-lg:justify-center max-lg:px-2.5 max-lg:pt-2",
        active
          ? "font-medium text-ink"
          : "text-muted-foreground hover:text-ink max-lg:hover:bg-subtle",
        className,
      )}
      {...props}
    >
      {label}
      {count !== undefined && <span className={cn("font-mono text-mono slashed-zero tabular-nums transition-colors duration-[var(--motion-control-t)] ease-[var(--ease-hover)]", active ? "text-muted-foreground" : "text-text-subtle")}>{count}</span>}
    </button>
  );
}

export type DraftCardState = "default" | "selected" | "generating";

/** M2 two-line quiet row for the draft rail. */
export function DraftCard({ title, meta, state = "default", className, ...props }: ComponentProps<"button"> & {
  title: ReactNode;
  meta: ReactNode;
  state?: DraftCardState;
}) {
  // A generating draft is a status row, not something to click.
  const Row = (state === "generating" ? "div" : "button") as "button";
  return (
    <Row
      {...(state === "generating" ? { role: "status" } : { type: "button" })}
      aria-current={state === "selected" ? "true" : undefined}
      aria-busy={state === "generating" || undefined}
      className={cn(
        "flex w-full cursor-pointer flex-col items-start gap-1 rounded-md border border-solid border-transparent px-3 py-2 text-left font-[inherit] outline-none transition-[background-color,border-color,color,box-shadow,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-safe:active:scale-[0.99] motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring",
        state === "selected" && "border-border-soft bg-surface",
        state === "generating" && "cursor-default border-border-soft bg-subtle motion-safe:active:scale-100",
        state === "default" && "bg-transparent hover:bg-subtle",
        className,
      )}
      {...props}
    >
      <span className={cn(
        "block w-full truncate transition-colors duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-reduce:transition-none",
        state === "selected" ? "text-body-sm font-medium text-ink" : "text-ui",
        state === "generating" ? "text-muted-foreground" : "text-ink",
      )}>{title}</span>
      <span className={cn("flex w-full items-center gap-1 truncate text-label transition-colors duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-reduce:transition-none", state === "generating" ? "text-primary" : "text-muted-foreground")}>
        {state === "generating" && <Icon name="loader" size={12} className="animate-spin motion-reduce:animate-none" />}
        {meta}
      </span>
    </Row>
  );
}

export type FloatingStatus = "generating" | "ready" | "failed" | "warning";
type PillAction = { label: string; onClick: () => void; arrow?: boolean };

/** Elevated bottom-centre pill for background work: label │ detail or actions (· separated), optional dismiss. */
export function FloatingStatusPill({ status, label, detail, actions = [], onDismiss, className, closing }: {
  status: FloatingStatus;
  label: ReactNode;
  detail?: ReactNode;
  actions?: PillAction[];
  onDismiss?: () => void;
  className?: string;
  /** Set by FloatingPillExit while the pill fades and sinks out. */
  closing?: boolean;
}) {
  return (
    <div
      role={status === "failed" ? "alert" : "status"}
      data-motion="float"
      data-closing={closing || undefined}
      inert={closing || undefined}
      className={cn(
        "inline-flex min-h-9 w-fit max-w-full items-center gap-2.5 rounded-full border border-solid bg-surface py-[7px] pr-4 pl-3.5 text-ui font-medium text-ink shadow-[var(--elev-2)]",
        status === "failed" ? "border-destructive-border" : "border-border",
        className,
      )}
    >
      {status === "generating" && <Icon name="loader" size={15} className="animate-spin text-primary motion-reduce:animate-none" />}
      {status === "ready" && <Icon name="check" size={15} className="text-success" />}
      {status === "failed" && <Icon name="circle-alert" size={15} className="text-destructive" />}
      {status === "warning" && <Icon name="triangle-alert" size={15} className="text-warning" />}
      <span className="min-w-0">{label}</span>
      {(detail || actions.length > 0) && <span aria-hidden="true" className="h-3.5 w-px shrink-0 bg-border" />}
      {detail && <span className="min-w-0 font-normal text-muted-foreground">{detail}</span>}
      {actions.map((action, index) => <span key={action.label} className="inline-flex items-center gap-2.5">
        {index > 0 && <span aria-hidden="true" className="text-text-subtle">·</span>}
        <button type="button" onClick={action.onClick} className={cn("inline-flex cursor-pointer items-center gap-1 rounded-xs border-0 bg-transparent p-0 font-[inherit] text-ui font-medium text-primary outline-none hover:text-primary-hover focus-visible:ring-2 focus-visible:ring-ring", pillPress, tapArea)}>
          {action.label}{action.arrow && <Icon name="arrow-right" size={14} />}
        </button>
      </span>)}
      {onDismiss && (
        <button type="button" aria-label="Dismiss" onClick={onDismiss} className={cn("grid size-5 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-subtle hover:text-ink focus-visible:ring-2 focus-visible:ring-ring", pillPress, tapArea)}>
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  );
}

const pillPress = "transition-[color,background-color,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-safe:active:scale-[var(--press-scale)] motion-reduce:transition-none";

/** Holds the last floating pill mounted while it fades and sinks out, so a dismissed or cleared pill never blinks away. */
export function FloatingPillExit({ children }: { children: ReactNode }) {
  const [last, setLast] = useState(children);
  if (children && children !== last) setLast(children);
  const shown = useExitPresence(!!children, "content");
  if (children || !shown) return children || null;
  return isValidElement(last) ? cloneElement(last as ReactElement<{ closing?: boolean }>, { closing: true }) : null;
}

/** Import › Transcribe › Ready lifecycle tracker for project preparation states. */
export function StepTracker({ current }: { current: number }) {
  return (
    <ol aria-label="Project progress" className="m-0 flex list-none flex-wrap items-center justify-center gap-x-2 gap-y-1 p-0 text-label text-text-subtle">
      {["Import", "Transcribe", "Ready"].map((step, index) => (
        <li key={step} aria-current={index === current ? "step" : undefined} className={cn("flex items-center gap-1.5 transition-colors duration-[var(--motion-content-t)] ease-[var(--ease-out)] motion-reduce:transition-none", index === current && "font-medium text-ink", index < current && "text-success")}>
          {index > 0 && <span aria-hidden="true" className="mr-0.5 h-px w-5 bg-border md:w-8" />}
          <span aria-hidden="true" className={cn("grid size-4 place-items-center rounded-full border border-solid font-mono text-caption transition-colors duration-[var(--motion-content-t)] ease-[var(--ease-out)] motion-reduce:transition-none", index < current ? "border-success-border" : index === current ? "border-transparent text-primary" : "border-border")}>
            {index < current ? <Icon name="check" size={10} /> : index === current ? <Icon name="loader" size={14} className="animate-spin motion-reduce:animate-none" /> : index + 1}
          </span>
          {step}
        </li>
      ))}
    </ol>
  );
}

/** Page title row shared by Settings, Brand, Usage and Connections. */
export function PageHeader({ title, subtitle, action, titleClassName, className }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; titleClassName?: string; className?: string }) {
  return (
    <header className={cn("mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3", className)}>
      <div className="min-w-0">
        <h1 className={cn("m-0 font-sans text-page font-semibold text-ink", titleClassName)}>{title}</h1>
        {subtitle && <p className="mt-1 mb-0 text-ui text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

/** Figma system state button: 46h full-width stacked on mobile, 38h inline on desktop (44px tap area kept). */
export const systemActionClass = `h-[46px] w-full rounded-md text-body md:h-[38px] md:w-auto md:rounded-sm md:px-[18px] md:text-body-sm ${tapArea}`;

/** Figma system state (404, account/load errors, ErrorBoundary): icon tile, title, copy, primary + optional outline. */
export function LoadErrorState({ title, detail, onRetry, busy = false, icon = "cloud-alert", tone = "neutral", actions, caption, heading: Heading = "h2", alert = true, inline = false, className }: {
  title: string;
  detail: ReactNode;
  onRetry?: () => void;
  busy?: boolean;
  icon?: IconName;
  tone?: "neutral" | "error";
  /** Extra actions after the retry button (or the primary action when there is no retry). */
  actions?: ReactNode;
  /** Quiet line under the actions (e.g. signed-in account). */
  caption?: ReactNode;
  heading?: "h1" | "h2";
  alert?: boolean;
  /** In-page stage (Figma 251:7104, 495:1824): centred in the remaining height, display title, 14px rhythm. */
  inline?: boolean;
  className?: string;
}) {
  return (
    <section role={alert ? "alert" : undefined} className={cn("mx-auto flex w-full flex-col items-center py-20 text-center", inline && "min-h-[60vh] flex-1 justify-center", className)}>
      <span className={cn("grid size-[52px] place-items-center rounded-md border border-solid", inline ? "md:size-[72px]" : "md:size-16", tone === "error" ? "border-destructive-border bg-destructive-bg text-destructive" : "border-border-soft bg-subtle text-muted-foreground")}>
        <Icon name={icon} size={24} className="md:size-7" />
      </span>
      <Heading className={cn("mt-5 mb-0 font-sans text-heading-lg font-semibold text-ink", inline ? "md:mt-3.5 md:font-display md:text-[22px] md:leading-7 md:font-normal" : "md:text-page")}>{title}</Heading>
      <div className={cn("mt-2 max-w-[380px] text-body text-muted-foreground", inline && "md:mt-3.5")}>{detail}</div>
      <div className={cn("mt-5 flex flex-col gap-2.5 md:flex-row md:justify-center", inline ? "w-auto md:mt-[22px]" : "w-full md:mt-6 md:w-auto")}>
        {onRetry && <Button className={systemActionClass} onClick={onRetry} disabled={busy}><Icon name="rotate-cw" className="size-3.5" />Try again</Button>}
        {actions}
      </div>
      {caption && <p className="mt-4 mb-0 text-label text-text-subtle">{caption}</p>}
    </section>
  );
}

/** Figma 298:6589 (desktop row) / 491:1080 (mobile card): blocked-access notice linking to the plan. */
export function AccessBanner({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="status" className={cn("flex flex-col items-start gap-2 rounded-lg border border-solid border-warning-border bg-warning-bg px-3.5 py-3 md:min-h-[46px] md:flex-row md:items-center md:gap-4 md:rounded-md md:px-[18px]", className)}>
      <p className="m-0 flex min-w-0 flex-1 items-start gap-2 text-ui text-ink md:items-center md:gap-2.5 md:text-body-sm md:font-medium">
        <Icon name="circle-alert" size={16} className="mt-0.5 shrink-0 text-warning md:mt-0" />
        {children}
      </p>
      <a href="/usage" className={cn(tapArea, "shrink-0 rounded-sm border border-solid border-warning-border bg-surface px-3 py-1.5 text-label font-medium text-warning no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring md:border-0 md:bg-transparent md:p-0 md:text-body-sm md:hover:underline")}>View usage</a>
    </div>
  );
}

/** Bare system page (404, account load error, ErrorBoundary): wordmark top-left, state centred, no shell. */
export function StandalonePage({ children }: { children: ReactNode }) {
  return (
    <main id="main" className="flex min-h-svh flex-col">
      <a href="/projects" aria-label="Riflo projects" className="flex h-14 items-center self-start px-5 no-underline md:absolute md:top-5 md:left-10 md:h-11 md:p-0">
        <Brand className="text-[22px] md:text-[20px]" />
      </a>
      <div className="flex flex-1 items-center justify-center px-7 pb-14 md:pb-0">{children}</div>
    </main>
  );
}

/** Figma settings card surface. */
export const panelClass = "rounded-lg border border-solid border-border bg-surface p-5";
/** Settings/Appearance/Generation defaults cards (Figma 485:6182). */
export const settingsPanelClass = cn(panelClass, "border-border-soft max-md:p-3.5 md:px-6");
