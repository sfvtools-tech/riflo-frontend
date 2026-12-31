import { Button, tapArea } from "@/components/ui/button";
import { useExitPresence, useReadyMotion } from "../../shared/ui/motion";
import { PageSkeleton } from "../../shared/ui/PageSkeleton";
import { useEffect, useState, type ReactNode } from "react";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { Icon, type IconName } from "../../shared/ui/Icon";
import { cn } from "@/lib/utils";
import { LoadErrorState, PageHeader } from "../../shared/ui/Patterns";
import { errorMessage, isAbortError, isAccessDenied, type StudioApi } from "../../shared/api/client";
import { formatDate, formatDateRange, formatShortDate } from "../../shared/lib/format";
import { requestImport } from "../../app/navigation";
import type { Capabilities } from "./account-response";
import { accessMessage } from "./access-message";
import { planNames } from "./lifecycle-response";
import { formatMeta, formats, isFormat } from "../projects/generation-response";
import { allowanceAmount, usageLabels, readUsage, type Usage } from "./usage-response";

// Bar share of an allowance; anything used stays visible as at least a sliver.
const share = (amount: number, limit: number) => limit > 0 && amount > 0 ? `max(2px, ${Math.min(100, amount / limit * 100)}%)` : "0";
const unit = (key: string) => key === "sourceSeconds" ? "" : key === "creationCredits" ? " credits" : " outputs";
const metricIcon = (key: string): IconName => key === "sourceSeconds" ? "clock" : isFormat(key) ? formatMeta[key].icon : "sparkles";
// Figma 273:6841 / 505:1308: plan cards are radius-lg on mobile, radius-md on desktop.
const cardClass = "flex flex-wrap items-center gap-4 rounded-lg border border-solid p-4 md:rounded-md md:px-6 md:py-5";
const neutralCard = `${cardClass} border-border-soft bg-surface`;
const warningCard = `${cardClass} border-warning-border bg-warning-bg`;
const meterClass = "shrink-0 transition-[width,margin] duration-[var(--motion-content-t)] ease-[var(--ease-in-out)] motion-reduce:transition-none";
const titleClass = "m-0 font-sans text-body font-medium tracking-normal text-ink";
const detailClass = "mt-1 mb-0 text-label text-text-subtle tabular-nums md:text-ui md:text-muted-foreground";

function PlanCard({ className, title, badge, detail, action }: { className: string; title: string; badge?: ReactNode; detail: ReactNode; action?: ReactNode }) {
  return <section aria-labelledby="plan-heading" className={className}>
    <div className="min-w-0 flex-1 basis-64">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="plan-heading" className={titleClass}>{title}</h2>
        {badge}
      </div>
      <p className={detailClass}>{detail}</p>
    </div>
    {action}
  </section>;
}

function UsageMetricCard({ label, metric, period }: { label: string; metric: string; period: Usage }) {
  const id = `allowance-${metric}`;
  const limit = period.limits[metric];
  const reserved = period.reserved[metric];
  const remaining = period.remaining[metric];
  // Same direction and low threshold as the sidebar credits meter: the bar fills with what is left.
  const low = remaining <= Math.max(1, limit * 0.2);
  return <article className="flex flex-col gap-3 rounded-lg border border-solid border-border-soft bg-surface p-4 md:gap-[18px] md:px-6 md:py-[22px]" aria-labelledby={id}>
    <div className="flex items-center justify-between gap-3">
      <h3 id={id} className="m-0 flex items-center gap-1.5 font-sans text-body-sm font-medium tracking-normal text-ink md:gap-2 md:text-body"><Icon name={metricIcon(metric)} className="text-muted-foreground max-md:size-[15px]" />{label}</h3>
      <span className="font-mono text-mono slashed-zero text-text-subtle">{allowanceAmount(metric, limit)}{unit(metric)}</span>
    </div>
    <p className="m-0 flex items-end gap-[7px]">
      <strong className={cn("font-sans text-[22px] leading-7 font-semibold tracking-[-0.015em] tabular-nums md:font-display md:text-hero md:font-normal", low ? "text-warning" : "text-ink")}>{allowanceAmount(metric, remaining)}</strong>
      <span className="text-body-sm font-medium text-muted-foreground md:pb-[3px] md:text-body md:font-normal">left</span>
    </p>
    {/* Left fills first, in-progress follows as its own slice, the empty track is what was used. Both segments stay mounted so refreshes glide; the 2px divider is a margin that folds with the reserved segment. */}
    <div className="flex h-[7px] overflow-hidden rounded-full bg-subtle md:h-[9px]" aria-hidden="true">
      <span className={cn(meterClass, low ? "bg-warning" : "bg-primary")} style={{ width: share(remaining, limit) }} />
      <span className={cn(meterClass, "bg-editorial")} style={{ width: share(reserved, limit), marginLeft: reserved > 0 ? 2 : 0 }} />
    </div>
    <p className="m-0 flex flex-wrap gap-x-3.5 gap-y-1 text-label text-muted-foreground tabular-nums md:gap-x-[18px]">
      <span className="inline-flex items-center gap-[5px] md:gap-1.5"><span aria-hidden="true" className="size-1.5 rounded-full border border-solid border-border bg-subtle md:size-[7px]" />{allowanceAmount(metric, period.consumed[metric])} used</span>
      {reserved > 0 && <span className="inline-flex items-center gap-[5px] md:gap-1.5"><span aria-hidden="true" className="size-1.5 rounded-full bg-editorial md:size-[7px]" />{allowanceAmount(metric, reserved)} in progress</span>}
    </p>
  </article>;
}

export function UsagePage({
  api,
  capabilities,
  onAccessRefresh,
  checkingAccess = false,
}: {
  api: StudioApi;
  capabilities: Capabilities;
  onAccessRefresh: () => void;
  checkingAccess?: boolean;
}) {
  const [usage, setUsage] = useState<Usage | null>(() => api.snapshot("/v1/usage", readUsage));
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(true);
  const active = capabilities.subscription.active;
  useEffect(() => {
    const controller = new AbortController();
    // The error clears on success, so a retry keeps the stale-data notice up instead of folding and re-unfolding it.
    setPending(true);
    api("/v1/usage", controller.signal)
      .then((value) => { if (!controller.signal.aborted) { setUsage(readUsage(value)); setError(""); } })
      .catch((cause: unknown) => {
        if (!isAbortError(cause, controller.signal)) {
          if (isAccessDenied(cause)) {
            setUsage(null);
          }
          setError(errorMessage(cause));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPending(false);
      });
    return () => controller.abort();
  }, [api, active, capabilities.lifecycle?.nextChangeAt, attempt]);

  const busy = pending || checkingAccess;
  const staleError = usage ? error : "";
  const staleShown = useExitPresence(Boolean(staleError), "content");
  const [lastError, setLastError] = useState(staleError);
  if (staleError && staleError !== lastError) setLastError(staleError);
  const motion = useReadyMotion(usage !== null || !active);
  const lifecycle = usage?.lifecycle ?? capabilities.lifecycle;
  const access = accessMessage(capabilities.subscription, lifecycle, capabilities.intake);
  const retry = () => {
    if (busy) return;
    setPending(true);
    onAccessRefresh();
    setAttempt((value) => value + 1);
  };
  // Trial allowance is spent first, so an overlapping active trial is the primary period.
  const period = usage?.periods
    ? usage.periods.find(p => p.kind === "trial" && p.active) ?? usage.periods.find(p => p.active)
    : usage ?? undefined;
  const kind = period && "kind" in period ? period.kind : undefined;
  const paid = lifecycle?.paid;
  const planName = paid?.plan ? planNames[paid.plan] : "Paid plan";
  const daysLeft = period?.expiresAt ? Math.ceil((Date.parse(period.expiresAt) - Date.now()) / 86_400_000) : 0;
  const endedAt = lifecycle?.trial.expiresAt ?? capabilities.subscription.expiresAt;
  // Scheduled paid plans and plan switches the lifecycle already reports.
  const planNote = [
    paid?.state === "scheduled" && paid.plan && paid.startsAt && `${planNames[paid.plan]} starts ${formatShortDate(paid.startsAt)}`,
    paid?.nextPlan && paid.nextPlan !== paid.plan && `Switches to ${planNames[paid.nextPlan]} at renewal`,
  ].filter(Boolean).join(" · ");
  const creditCosts = capabilities.accounting?.creditCosts;

  let content: ReactNode;
  if (!active && access?.label === "Trial not started") {
    content = <PlanCard className={neutralCard} title={access.title} detail={access.detail}
      action={<Button className="text-body-sm max-sm:w-full" onClick={requestImport}><Icon name="plus" />New project</Button>} />;
  } else if (!active) {
    const ended = access?.label === "Trial ended" && endedAt;
    content = <PlanCard className={warningCard} title={access!.title} detail={access!.detail}
      badge={<span className="rounded-full bg-surface px-2 py-0.5 text-caption font-medium text-warning md:border md:border-solid md:border-warning-border">
        {ended ? <><span className="max-md:hidden">Ended {formatDate(endedAt)}</span><span className="md:hidden">Ended {formatShortDate(endedAt)}</span></> : access!.label}
      </span>}
      action={<Button asChild variant="outline" className="text-body-sm max-sm:w-full"><a href="/projects">View projects</a></Button>} />;
  } else if (error && !usage) {
    content = <LoadErrorState inline icon="cloud-off" title="Couldn't load your usage" detail="Your allowance and credits are safe. Try again in a moment."
      actions={<Button variant="outline" className={cn("h-11 w-auto px-[18px] md:h-9 md:px-4 md:text-ui", tapArea)} onClick={retry} disabled={busy}><Icon name="rotate-cw" className="size-3.5" />Try again</Button>} />;
  } else if (!usage) {
    content = <PageSkeleton kind="usage" contentOnly />;
  } else {
    const range = period?.startsAt && period.expiresAt ? formatDateRange(period.startsAt, period.expiresAt) : null;
    content = <div className="flex flex-col gap-3.5 md:gap-5">
      {staleShown && <InlineNoticeBanner tone="danger" data-unfold className="min-h-0 [--notice-collapse:-0.875rem] md:[--notice-collapse:-1.25rem]"
        {...(!staleError && { role: undefined, "aria-hidden": true, inert: true, "data-closing": "true" })}
        action={<Button variant="outline" size="compact" onClick={retry} disabled={busy}>Try again</Button>}>{staleError || lastError} Showing the last loaded allowance.</InlineNoticeBanner>}
      {kind === "paid" && paid?.cancelAtPeriodEnd && paid.expiresAt ? (
        <PlanCard className={warningCard} title={planName} detail={`Your paid access continues until ${formatDate(paid.expiresAt)}.`}
          badge={<span className="rounded-full border border-solid border-warning-border px-2 py-0.5 text-caption font-medium text-warning">Cancels {formatShortDate(paid.expiresAt)}</span>} />
      ) : kind === "paid" && period ? (
        <PlanCard className={neutralCard} title={planName}
          badge={<span className="rounded-full border border-solid border-border-soft bg-paper px-2 py-0.5 text-caption font-medium text-success">Active</span>}
          detail={[`Renews ${formatDate(period.expiresAt!)} · ${allowanceAmount("sourceSeconds", period.limits.sourceSeconds)} video & ${period.limits.creationCredits.toLocaleString()} credits / month`, planNote].filter(Boolean).join(" · ")} />
      ) : (
        <PlanCard className={neutralCard} title={kind === "trial" ? "Free trial" : "Current period"} detail={[range, planNote].filter(Boolean).join(" · ")}
          badge={daysLeft > 0 && <>
            <span aria-hidden="true" className="text-text-subtle max-md:hidden">·</span>
            <span className="max-md:rounded-full max-md:bg-primary-tint max-md:px-[7px] max-md:py-0.5 max-md:text-caption max-md:font-medium max-md:text-primary md:text-body-sm md:font-medium md:text-primary">{daysLeft} {daysLeft === 1 ? "day" : "days"} left</span>
          </>} />
      )}
      {period && <div className="grid gap-3.5 sm:grid-cols-2 md:gap-6" aria-label="Allowance breakdown" role="group">
        {usageLabels(period).map(([key, label]) => <UsageMetricCard key={key} label={label} metric={key} period={period} />)}
      </div>}
      {creditCosts && <p className="m-0 flex flex-wrap gap-x-3.5 gap-y-1 text-label text-muted-foreground tabular-nums md:gap-x-[18px]">
        <span className="font-medium text-ink">Credit costs</span>
        {formats.map(([format]) => <span key={format}>{formatMeta[format].singularLabel} · {creditCosts[format]}</span>)}
      </p>}
    </div>;
  }
  return (
    <div ref={motion} className="usage-page w-full max-w-[920px]" aria-busy={busy}>
      <PageHeader title="Usage" titleClassName="max-md:text-heading-lg" className="max-md:mb-3.5 md:mb-7" />
      {content}
    </div>
  );
}
