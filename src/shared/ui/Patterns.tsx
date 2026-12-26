import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./Icon";
import { Button, tapArea } from "@/components/ui/button";

// Figma 03 Riflo Patterns. Phase 4 wires these into the project workspace.

/** H1c borderless tab: padded underline when active. Place inside a role="tablist". */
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
        "relative inline-flex h-[35px] cursor-pointer items-start gap-[7px] rounded-sm border-0 bg-transparent px-2.5 pt-2 font-[inherit] text-ui whitespace-nowrap outline-none transition-colors duration-[var(--motion-control)] ease-[var(--ease)] focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? "font-medium text-ink after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-full after:bg-ink after:content-['']"
          : "text-muted-foreground hover:bg-subtle hover:text-ink",
        className,
      )}
      {...props}
    >
      {label}
      {count !== undefined && <span className="font-mono text-mono slashed-zero tabular-nums text-text-subtle">{count}</span>}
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
  return (
    <button
      type="button"
      aria-current={state === "selected" ? "true" : undefined}
      aria-busy={state === "generating" || undefined}
      className={cn(
        "flex w-full cursor-pointer flex-col items-start gap-1 rounded-md border border-solid border-transparent px-3 py-[9px] text-left font-[inherit] outline-none transition-[background-color,box-shadow] duration-[var(--motion-control)] ease-[var(--ease)] focus-visible:ring-2 focus-visible:ring-ring",
        state === "selected" && "border-border-soft bg-surface shadow-[var(--elev-1)]",
        state === "generating" && "bg-subtle",
        state === "default" && "bg-transparent hover:bg-subtle",
        className,
      )}
      {...props}
    >
      <span className={cn(
        "block w-full truncate font-medium",
        state === "selected" ? "text-body-sm text-ink" : "text-ui",
        state === "generating" ? "text-muted-foreground" : "text-ink",
      )}>{title}</span>
      <span className={cn("flex w-full items-center gap-1 truncate text-label", state === "generating" ? "text-primary" : "text-muted-foreground")}>
        {state === "generating" && <Icon name="loader" size={12} className="animate-spin motion-reduce:animate-none" />}
        {meta}
      </span>
    </button>
  );
}

export type FloatingStatus = "generating" | "ready" | "failed";

/** Elevated bottom-centre pill for background work. */
export function FloatingStatusPill({ status, label, action, onDismiss, className }: {
  status: FloatingStatus;
  label: ReactNode;
  action?: { label: string; onClick: () => void };
  onDismiss?: () => void;
  className?: string;
}) {
  return (
    <div
      role={status === "failed" ? "alert" : "status"}
      className={cn(
        "inline-flex min-h-10 w-fit max-w-full items-center gap-2.5 rounded-full border border-solid bg-surface py-2 pr-3 pl-3.5 text-ui font-medium text-ink shadow-[var(--elev-2)]",
        status === "failed" ? "border-destructive-border" : "border-border-soft",
        className,
      )}
    >
      {status === "generating" && <Icon name="loader" className="animate-spin text-primary motion-reduce:animate-none" />}
      {status === "ready" && <Icon name="circle-check" className="text-success" />}
      {status === "failed" && <Icon name="circle-alert" className="text-destructive" />}
      <span className="min-w-0">{label}</span>
      {action && (
        <>
          <span aria-hidden="true" className="h-4 w-px bg-border" />
          <button type="button" onClick={action.onClick} className="relative cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-ui font-medium text-primary outline-none after:absolute after:-inset-3 after:content-[''] hover:text-primary-hover focus-visible:ring-2 focus-visible:ring-ring">
            {action.label}
          </button>
        </>
      )}
      {onDismiss && (
        <button type="button" aria-label="Dismiss" onClick={onDismiss} className="relative grid size-5 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 text-muted-foreground outline-none after:absolute after:-inset-3 after:content-[''] hover:text-ink focus-visible:ring-2 focus-visible:ring-ring">
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  );
}

/** Page title row shared by Settings, Brand, Usage and Connections. */
export function PageHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="m-0 font-sans text-page font-semibold text-ink">{title}</h1>
        {subtitle && <p className="mt-1 mb-0 text-ui text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

/** Figma system state button: 46h full-width stacked on mobile, 38h inline on desktop (44px tap area kept). */
export const systemActionClass = `h-[46px] w-full rounded-md text-body md:h-[38px] md:w-auto md:rounded-sm md:px-[18px] md:text-body-sm ${tapArea}`;

/** Figma system state (404, account/load errors, ErrorBoundary): icon tile, title, copy, primary + optional outline. */
export function LoadErrorState({ title, detail, onRetry, busy = false, icon = "cloud-alert", tone = "neutral", actions, heading: Heading = "h2", alert = true }: {
  title: string;
  detail: ReactNode;
  onRetry?: () => void;
  busy?: boolean;
  icon?: IconName;
  tone?: "neutral" | "error";
  /** Extra actions after the retry button (or the primary action when there is no retry). */
  actions?: ReactNode;
  heading?: "h1" | "h2";
  alert?: boolean;
}) {
  return (
    <section role={alert ? "alert" : undefined} className="mx-auto flex w-full flex-col items-center py-20 text-center">
      <span className={cn("grid size-[52px] place-items-center rounded-md border border-solid md:size-16", tone === "error" ? "border-destructive-border bg-destructive-bg text-destructive" : "border-border-soft bg-subtle text-muted-foreground")}>
        <Icon name={icon} size={24} className="md:size-7" />
      </span>
      <Heading className="mt-5 mb-0 font-sans text-heading-lg font-semibold text-ink md:text-page">{title}</Heading>
      <div className="mt-2 max-w-[380px] text-body text-muted-foreground">{detail}</div>
      <div className="mt-5 flex w-full flex-col gap-2.5 md:mt-6 md:w-auto md:flex-row md:justify-center">
        {onRetry && <Button className={systemActionClass} onClick={onRetry} disabled={busy}><Icon name="rotate-cw" className="size-3.5" />Try again</Button>}
        {actions}
      </div>
    </section>
  );
}

/** Figma settings card surface. */
export const panelClass = "rounded-lg border border-solid border-border bg-surface p-5";
