import { Button } from "@/components/ui/button";
import { useReadyMotion } from "../../shared/ui/motion";
import { PageSkeleton } from "../../shared/ui/PageSkeleton";
import { useEffect, useState } from "react";
import { ApiError, errorMessage, type StudioApi } from "../../shared/api/client";
import type { Capabilities } from "./account-response";
import { accessMessage } from "./access-message";
import {
  allowanceAmount,
  allowanceLabels,
  usageLabels,
  readUsage,
  type Usage,
} from "./usage-response";

// Bar share of an allowance; anything used stays visible as at least a sliver.
const share = (amount: number, limit: number) => limit > 0 && amount > 0 ? `max(2px, ${Math.min(100, amount / limit * 100)}%)` : "0";
const date = (value: string | null) => value === null ? "Not started" :
  new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(value));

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
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setPending(true);
    api("/v1/usage", controller.signal)
      .then((value) => setUsage(readUsage(value)))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) {
            setUsage(null);
          }
          setError(errorMessage(cause));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPending(false);
      });
    return () => controller.abort();
  }, [api, capabilities.subscription.active, capabilities.lifecycle?.nextChangeAt, attempt]);
  return (
    <UsageView
      usage={usage}
      error={error}
      active={capabilities.subscription.active}
      subscription={capabilities.subscription}
      features={capabilities.features}
      pending={pending || checkingAccess}
      onRefresh={() => {
        if (checkingAccess || pending) return;
        setPending(true);
        onAccessRefresh();
        setAttempt((value) => value + 1);
      }}
    />
  );
}

export function UsageView({
  usage,
  error = "",
  active = true,
  subscription,
  features,
  onRefresh,
  pending = false,
}: {
  usage: Usage | null;
  error?: string;
  active?: boolean;
  subscription?: Capabilities["subscription"];
  features?: Capabilities["features"];
  onRefresh?: () => void;
  pending?: boolean;
}) {
  const motion = useReadyMotion(usage !== null || !active);
  const access = subscription && accessMessage(subscription, usage?.lifecycle);
  const trialActive = !!usage?.periods?.some(period => period.kind === "trial" && period.active);
  return (
    <div ref={motion} className="usage-page" aria-busy={pending}>
      <div className="page-heading">
        <div>
          <h1>Usage</h1>
          <p>What you’ve used, what’s in progress and what’s left</p>
        </div>
        {onRefresh && (
          <Button variant="outline" className="mt-5 w-full sm:mt-0 sm:w-auto" onClick={onRefresh} disabled={pending} aria-busy={pending}>
            {pending ? active ? "Refreshing usage…" : "Refreshing access…" : active ? "Refresh usage" : "Refresh access"}
          </Button>
        )}
      </div>
      {error && usage && <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-0 border-l-2 border-solid border-[var(--warning)] py-2 pl-4" role="alert"><p className="text-[var(--warning)]">{error} Showing the last loaded allowance.</p>{onRefresh && <Button variant="outline" onClick={onRefresh} disabled={pending}>Try again</Button>}</div>}
      {error && !usage && active ? (
        <section className="empty-panel" role="alert">
          <h2>Riflo could not load your usage</h2>
          <p className="text-[var(--error)]">{error}</p>
          {onRefresh && <Button onClick={onRefresh} disabled={pending}>Try again</Button>}
        </section>
      ) : !active && !usage ? (
        <section className="content-panel">
          <p className="eyebrow text-[var(--warning)]">Access paused</p>
          <h2>{access?.title ?? "No active allowance"}</h2>
          <p>
            {access?.detail ?? "There’s no active allowance for new processing. Saved projects remain available until their expiry date."}
          </p>
          {error && <p className="text-[var(--error)]" role="alert">{error}</p>}
          <p>Contact the Riflo team to arrange access.</p>
          <Button asChild className="mt-4"><a href="/projects">View saved projects</a></Button>
        </section>
      ) : !usage ? (
        <PageSkeleton kind="usage" contentOnly />
      ) : (
        <>
          {!active && <section className="content-panel"><p className="eyebrow text-[var(--warning)]">{usage.lifecycle?.trial.state === "eligible" ? "Trial not started" : "Access paused"}</p><h2>{access?.title ?? "No active allowance for new processing"}</h2><p>{access?.detail}</p><Button asChild className="mt-4"><a href="/projects">View saved projects</a></Button></section>}
          {usage.lifecycle && (trialActive || usage.lifecycle.paid.cancelAtPeriodEnd || usage.lifecycle.paid.nextPlan) && <section className="allowance-notices">{trialActive && <p>Your trial allowance is used before your paid one, until the trial ends.</p>}{usage.lifecycle.paid.cancelAtPeriodEnd && <p>Cancellation is scheduled. Paid access continues until {date(usage.lifecycle.paid.expiresAt)} (UTC).</p>}{usage.lifecycle.paid.nextPlan && <p>Your {usage.lifecycle.paid.nextPlan} plan takes effect at renewal.</p>}</section>}
          {(usage.periods ?? [usage]).map((period, periodIndex) => <div key={period.accounting?.periodId ?? periodIndex}>
          <section className="allowance-period flex-wrap">
            <div>
              <p className="eyebrow">
                {"kind" in period ? `${String(period.kind)[0].toUpperCase()}${String(period.kind).slice(1)} period` : "Current period"}
              </p>
              <h2>
                {date(period.startsAt)} <span>—</span> {date(period.expiresAt)}
              </h2>
              <p>
                Dates shown in UTC{"active" in period && !period.active && ". This allowance can’t be used for new work."}
              </p>
            </div>
            <span className="inline-flex h-fit shrink-0 items-center gap-2 rounded-md border border-solid border-border px-3 py-1.5 text-xs font-medium text-[var(--success)]">
              <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
              {("active" in period ? period.active : active) ? "Active" : "kind" in period && usage.lifecycle?.paid.state === "scheduled" && period.kind === "paid" ? "Scheduled" : "kind" in period && usage.lifecycle?.paid.state === "withdrawn" && period.kind === "paid" ? "Withdrawn" : "Expired"}
            </span>
          </section>
          <section
            className="allowance-ledger"
            aria-label="Allowance breakdown"
          >
            <div className="allowance-head" aria-hidden="true">
              <span>Allowance</span>
              <span>Used</span>
              <span>In progress</span>
              <span>Remaining</span>
            </div>
            {usageLabels(period).map(([key, label]) => (
              <article className="allowance-row" key={key} aria-labelledby={`allowance-${periodIndex ? `${periodIndex}-` : ""}${key}`}>
                <div className="allowance-name">
                  <div>
                    <h3 id={`allowance-${periodIndex ? `${periodIndex}-` : ""}${key}`}>{label}</h3>
                    <p>
                      {allowanceAmount(key, period.limits[key])}{" "}
                      {key === "sourceSeconds" || key === "creationCredits"
                        ? "included"
                        : "outputs included"}
                    </p>
                    <div className="allowance-meter" aria-hidden="true">
                      <span style={{ width: share(period.consumed[key], period.limits[key]) }} />
                      <span style={{ width: share(period.reserved[key], period.limits[key]) }} />
                    </div>
                  </div>
                </div>
                {(["consumed", "reserved", "remaining"] as const).map(
                  (field) => (
                    <dl className={`allowance-count ${field} m-0 min-w-0`} key={field}>
                      <dt className="count-label block min-[701px]:sr-only">
                        {field === "consumed"
                          ? "Used"
                          : field === "reserved"
                            ? "In progress"
                            : "Remaining"}
                      </dt>
                      <dd className="m-0">
                        <strong className="break-words"
                      >
                        {allowanceAmount(key, period[field][key])}
                        </strong>
                      </dd>
                    </dl>
                  ),
                )}
              </article>
            ))}
          </section>
          </div>)}
          {usage.periods?.length === 0 && <p className="quiet-note">No allowance period has started. Viewing this page does not start a trial.</p>}
          <div className="allowance-notes">
            <section>
              <h3>How usage is counted</h3>
              <p>
                {usage.accounting ? "A creation credit is counted when a piece is delivered." : "A piece is counted when it is delivered."} Amounts in progress are set aside
                while work runs. Source video time is counted once, when an import succeeds.
              </p>
            </section>
            {features && <section>
              <h3>Formats included</h3>
              <p>{allowanceLabels.filter(([key]) => key !== "sourceSeconds" && ["available", "not_implemented"].includes(features[key]?.reason)).map(([, label]) => label).join(" · ") || "No formats are included"}</p>
            </section>}
          </div>
        </>
      )}
    </div>
  );
}
