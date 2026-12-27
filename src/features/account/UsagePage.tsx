import { Button } from "@/components/ui/button";
import { useReadyMotion } from "../../shared/ui/motion";
import { PageSkeleton } from "../../shared/ui/PageSkeleton";
import { useEffect, useState, type ReactNode } from "react";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { Icon, type IconName } from "../../shared/ui/Icon";
import { cn } from "@/lib/utils";
import { LoadErrorState, PageHeader, panelClass } from "../../shared/ui/Patterns";
import { errorMessage, isAbortError, isAccessDenied, type StudioApi } from "../../shared/api/client";
import { formatDateTime } from "../../shared/lib/format";
import type { Capabilities } from "./account-response";
import { accessMessage } from "./access-message";
import { formatMeta, formats, isFormat } from "../projects/generation-response";
import {
  allowanceAmount,
  usageLabels,
  readUsage,
  type Usage,
} from "./usage-response";

// Bar share of an allowance; anything used stays visible as at least a sliver.
const share = (amount: number, limit: number) => limit > 0 && amount > 0 ? `max(2px, ${Math.min(100, amount / limit * 100)}%)` : "0";
const date = (value: string | null) => value === null ? "Not started" : formatDateTime(value);
const statusTones = { Active: "success", Scheduled: "primary", Withdrawn: "warning", Unavailable: "warning", Expired: "neutral" } as const satisfies Record<string, StatusTone>;
const unit = (key: string) => key === "sourceSeconds" ? "" : key === "creationCredits" ? " credits" : " outputs";
const metricIcon = (key: string): IconName => key === "sourceSeconds" ? "clock" : isFormat(key) ? formatMeta[key].icon : "sparkles";
// Figma 273:6841 / 505:1308: period and access cards are radius-md on the soft border.
const cardClass = "rounded-md border border-solid border-border-soft bg-surface p-4 md:px-6 md:py-5";

function AccessCard({ access, children }: { access: { title: string; detail: string; label: string }; children?: ReactNode }) {
  return <section aria-labelledby="access-heading" className="flex flex-wrap items-center gap-4 rounded-md border border-solid border-warning-border bg-warning-bg p-4 md:px-6 md:py-5">
    <div className="min-w-0 flex-1 basis-64">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="access-heading" className="m-0 font-sans text-body font-medium tracking-normal text-ink">{access.title}</h2>
        <StatusBadge tone="warning" className="rounded-full bg-surface">{access.label}</StatusBadge>
      </div>
      <p className="mt-1 mb-0 text-body-sm font-medium text-muted-foreground">{access.detail}</p>
      {children}
    </div>
    <Button asChild variant="outline" className="text-body-sm max-sm:w-full"><a href="/projects">View projects</a></Button>
  </section>;
}

function UsageMetricCard({ id, label, metric, period, active }: { id: string; label: string; metric: string; period: Usage; active: boolean }) {
  const limit = period.limits[metric];
  const reserved = period.reserved[metric];
  return <article className="flex flex-col gap-3 rounded-lg border border-solid border-border-soft bg-surface p-4 md:gap-[18px] md:px-6 md:py-[22px]" aria-labelledby={id}>
    <div className="flex items-center justify-between gap-3">
      <h3 id={id} className="m-0 flex items-center gap-2 font-sans text-body-sm font-medium tracking-normal text-ink md:text-body"><Icon name={metricIcon(metric)} className="text-muted-foreground" />{label}</h3>
      <span className="font-mono text-mono slashed-zero text-text-subtle">{allowanceAmount(metric, limit)}{unit(metric)}</span>
    </div>
    <p className="m-0 flex items-baseline gap-1.5">
      <strong className={cn("font-sans text-[22px] leading-7 font-semibold tabular-nums md:font-display md:text-hero md:font-normal md:tracking-[-0.015em]", active ? "text-ink" : "text-muted-foreground")}>{allowanceAmount(metric, period.remaining[metric])}</strong>
      <span className="text-body-sm font-medium text-muted-foreground md:text-body md:font-normal">left</span>
    </p>
    <div className="flex h-[7px] gap-0.5 overflow-hidden rounded-full bg-subtle md:h-[9px]" aria-hidden="true">
      <span className={active ? "bg-primary" : "bg-text-subtle/55"} style={{ width: share(period.consumed[metric], limit) }} />
      {reserved > 0 && <span className="bg-editorial" style={{ width: share(reserved, limit) }} />}
    </div>
    <p className="m-0 flex flex-wrap gap-x-3.5 gap-y-1 text-label text-muted-foreground tabular-nums md:gap-x-[18px]">
      <span className="inline-flex items-center gap-1.5">{active && <span aria-hidden="true" className="size-1.5 rounded-full bg-primary md:size-[7px]" />}{allowanceAmount(metric, period.consumed[metric])} used</span>
      {reserved > 0 && <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-1.5 rounded-full bg-editorial md:size-[7px]" />{allowanceAmount(metric, reserved)} in progress</span>}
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
    setError("");
    setPending(true);
    api("/v1/usage", controller.signal)
      .then((value) => { if (!controller.signal.aborted) setUsage(readUsage(value)); })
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
  const motion = useReadyMotion(usage !== null || !active);
  const access = accessMessage(capabilities.subscription, usage?.lifecycle ?? capabilities.lifecycle, capabilities.intake);
  const trialActive = !!usage?.periods?.some(period => period.kind === "trial" && period.active);
  const refresh = () => {
    if (busy) return;
    setPending(true);
    onAccessRefresh();
    setAttempt((value) => value + 1);
  };
  const refreshButton = <Button variant="outline" size="compact" onClick={refresh} disabled={busy} aria-busy={busy}>
    <Icon name="rotate-cw" className={busy ? "animate-spin motion-reduce:animate-none" : undefined} />
    {busy ? active ? "Refreshing usage..." : "Refreshing access..." : active ? "Refresh usage" : "Refresh access"}
  </Button>;
  return (
    <div ref={motion} className="w-full max-w-[860px]" aria-busy={busy}>
      <PageHeader title="Usage" subtitle="What you've used, what's in progress and what's left" action={!(error && !usage && active) && refreshButton} />
      {error && usage && <InlineNoticeBanner tone="danger" className="mb-4" action={<Button variant="outline" size="compact" onClick={refresh} disabled={busy}>Try again</Button>}>{error} Showing the last loaded allowance.</InlineNoticeBanner>}
      {error && !usage && active ? (
        <LoadErrorState title="Couldn't load your usage" busy={busy} onRetry={refresh} detail={<>Your allowance and credits are safe. Try again in a moment.<span className="mt-1 block text-destructive">{error}</span></>} />
      ) : !active && !usage ? (
        <AccessCard access={access!}>
          {error && <p className="mt-1 mb-0 text-label text-destructive" role="alert">{error}</p>}
          {!pending && <p className="mt-1 mb-0 text-label text-muted-foreground">Contact the Riflo team to arrange access.</p>}
        </AccessCard>
      ) : !usage ? (
        <PageSkeleton kind="usage" contentOnly />
      ) : (
        <div className="flex flex-col gap-3.5 md:gap-5">
          {!active && <AccessCard access={access!} />}
          {usage.lifecycle && trialActive && <InlineNoticeBanner>Your trial allowance is used before your paid one, until the trial ends.</InlineNoticeBanner>}
          {usage.lifecycle?.paid.cancelAtPeriodEnd && <InlineNoticeBanner tone="warning">Cancellation is scheduled. Paid access continues until {date(usage.lifecycle.paid.expiresAt)}.</InlineNoticeBanner>}
          {usage.lifecycle?.paid.nextPlan && <InlineNoticeBanner>Your {usage.lifecycle.paid.nextPlan} plan takes effect at renewal.</InlineNoticeBanner>}
          {(usage.periods ?? [usage]).map((period, periodIndex) => {
            const periodActive = "active" in period ? period.active : active;
            const periodKind = "kind" in period ? period.kind : undefined;
            const paidState = usage.lifecycle?.paid.state;
            const periodStatus = periodActive
              ? "Active"
              : periodKind === "paid" && paidState === "scheduled"
                ? "Scheduled"
                : periodKind === "paid" && paidState === "withdrawn"
                  ? "Withdrawn"
                  : periodKind === "trial" && paidState === "withdrawn" && period.expiresAt !== null && Date.parse(period.expiresAt) > Date.now()
                    ? "Unavailable"
                    : "Expired";
            const daysLeft = periodActive && period.expiresAt ? Math.ceil((Date.parse(period.expiresAt) - Date.now()) / 86_400_000) : 0;
            const headingId = `period-${periodIndex}`;
            return <div key={period.accounting?.periodId ?? periodIndex} className="flex flex-col gap-3.5 md:gap-5">
              <section className={cardClass} aria-labelledby={headingId}>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id={headingId} className="m-0 font-sans text-body font-medium tracking-normal text-ink">
                    {periodKind ? `${periodKind[0].toUpperCase()}${periodKind.slice(1)} period` : "Current period"}
                  </h2>
                  <StatusBadge tone={statusTones[periodStatus]}>{periodStatus}</StatusBadge>
                  {daysLeft > 0 && <span className="text-body-sm font-medium text-primary">{daysLeft} {daysLeft === 1 ? "day" : "days"} left</span>}
                </div>
                <p className="mt-1 mb-0 text-ui text-muted-foreground tabular-nums">{date(period.startsAt)} - {date(period.expiresAt)}</p>
                <p className="mt-0.5 mb-0 text-caption text-text-subtle">
                  Dates and times shown in your local timezone{"active" in period && !period.active && ". This allowance can't be used for new work."}
                </p>
              </section>
              <div className="grid gap-3.5 sm:grid-cols-2 md:gap-6" aria-label="Allowance breakdown" role="group">
                {usageLabels(period).map(([key, label]) => <UsageMetricCard key={key} id={`allowance-${periodIndex ? `${periodIndex}-` : ""}${key}`} label={label} metric={key} period={period} active={periodActive} />)}
              </div>
            </div>;
          })}
          {usage.periods?.length === 0 && <p className="m-0 text-ui text-muted-foreground">No allowance period has started. Viewing this page does not start a trial.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <section className={panelClass} aria-labelledby="usage-counted-heading">
              <h3 id="usage-counted-heading" className="m-0 font-sans text-ui font-medium tracking-normal text-ink">How usage is counted</h3>
              <p className="mt-1.5 mb-0 text-label text-muted-foreground">
                {usage.accounting ? "A creation credit is counted when a piece is delivered." : "A piece is counted when it is delivered."} Amounts in progress are set aside
                while work runs. Source video time is counted once, when an import succeeds.
              </p>
            </section>
            <section className={panelClass} aria-labelledby="usage-formats-heading">
              <h3 id="usage-formats-heading" className="m-0 font-sans text-ui font-medium tracking-normal text-ink">Formats included</h3>
              <p className="mt-1.5 mb-0 text-label text-muted-foreground">{formats.filter(([key]) => ["available", "not_implemented"].includes(capabilities.features[key]?.reason)).map(([, label]) => label).join(" · ") || "No formats are included"}</p>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
