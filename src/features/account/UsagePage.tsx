import { Button } from "@/components/ui/button";
import { useReadyMotion } from "../../shared/ui/motion";
import { PageSkeleton } from "../../shared/ui/PageSkeleton";
import { useEffect, useState } from "react";
import { errorMessage, isAbortError, isAccessDenied, type StudioApi } from "../../shared/api/client";
import { formatDateTime } from "../../shared/lib/format";
import type { Capabilities } from "./account-response";
import { accessMessage } from "./access-message";
import { formats } from "../projects/generation-response";
import {
  allowanceAmount,
  usageLabels,
  readUsage,
  type Usage,
} from "./usage-response";

const usageColumns = [
  ["consumed", "Used"],
  ["reserved", "In progress"],
  ["remaining", "Remaining"],
] as const;

// Bar share of an allowance; anything used stays visible as at least a sliver.
const share = (amount: number, limit: number) => limit > 0 && amount > 0 ? `max(2px, ${Math.min(100, amount / limit * 100)}%)` : "0";
const date = (value: string | null) => value === null ? "Not started" : formatDateTime(value);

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
  return (
    <div ref={motion} className="usage-page" aria-busy={busy}>
      <div className="page-heading">
        <div>
          <h1>Usage</h1>
          <p>What you’ve used, what’s in progress and what’s left</p>
        </div>
        {!(error && !usage && active) && (
          <Button variant="outline" className="mt-5 w-full min-[761px]:mt-0 min-[761px]:w-auto" onClick={refresh} disabled={busy} aria-busy={busy}>
            {busy ? active ? "Refreshing usage…" : "Refreshing access…" : active ? "Refresh usage" : "Refresh access"}
          </Button>
        )}
      </div>
      {error && usage && <div className="inline-notice mb-6 flex flex-wrap items-center justify-between gap-4" role="alert"><p>{error} Showing the last loaded allowance.</p><Button variant="outline" onClick={refresh} disabled={busy}>Try again</Button></div>}
      {error && !usage && active ? (
        <section className="empty-panel" role="alert">
          <h2>Riflo could not load your usage</h2>
          <p className="text-destructive">{error}</p>
          <Button onClick={refresh} disabled={busy}>Try again</Button>
        </section>
      ) : !active && !usage ? (
        <section className="content-panel">
          <p className="eyebrow text-warning">{access!.label}</p>
          <h2>{access!.title}</h2>
          <p>{access!.detail}</p>
          {error && <p className="text-destructive" role="alert">{error}</p>}
          {!pending && <p>Contact the Riflo team to arrange access.</p>}
          <Button asChild className="mt-4"><a href="/projects">View saved projects</a></Button>
        </section>
      ) : !usage ? (
        <PageSkeleton kind="usage" contentOnly />
      ) : (
        <>
          {!active && <section className="content-panel"><p className="eyebrow text-warning">{access!.label}</p><h2>{access!.title}</h2><p>{access!.detail}</p><Button asChild className="mt-4"><a href="/projects">View saved projects</a></Button></section>}
          {usage.lifecycle && (trialActive || usage.lifecycle.paid.cancelAtPeriodEnd || usage.lifecycle.paid.nextPlan) && <section className="allowance-notices">{trialActive && <p>Your trial allowance is used before your paid one, until the trial ends.</p>}{usage.lifecycle.paid.cancelAtPeriodEnd && <p>Cancellation is scheduled. Paid access continues until {date(usage.lifecycle.paid.expiresAt)}.</p>}{usage.lifecycle.paid.nextPlan && <p>Your {usage.lifecycle.paid.nextPlan} plan takes effect at renewal.</p>}</section>}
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
            return <div key={period.accounting?.periodId ?? periodIndex}>
              <section className="allowance-period flex-wrap">
                <div>
                  <p className="eyebrow">
                    {"kind" in period ? `${period.kind[0].toUpperCase()}${period.kind.slice(1)} period` : "Current period"}
                  </p>
                  <h2>
                    {date(period.startsAt)} <span>—</span> {date(period.expiresAt)}
                  </h2>
                  <p>
                    Dates and times shown in your local timezone{"active" in period && !period.active && ". This allowance can’t be used for new work."}
                  </p>
                </div>
                <span className={`connection-status ${periodActive ? "state-success" : "text-muted-foreground"} h-fit shrink-0 text-xs leading-4 font-medium`}>
                  {periodStatus}
                </span>
              </section>
              <section
                className="allowance-ledger"
                aria-label="Allowance breakdown"
              >
                <div className="allowance-head" aria-hidden="true">
                  <span>Allowance</span>
                  {usageColumns.map(([, label]) => <span key={label}>{label}</span>)}
                </div>
                {usageLabels(period).map(([key, label]) => {
                  const headingId = `allowance-${periodIndex ? `${periodIndex}-` : ""}${key}`;
                  return (
                    <article className="allowance-row" key={key} aria-labelledby={headingId}>
                      <div className="allowance-name">
                        <div>
                          <h3 id={headingId}>{label}</h3>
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
                      {usageColumns.map(([field, colLabel]) => (
                        <dl className={`allowance-count ${field} m-0 min-w-0`} key={field}>
                          <dt className="count-label block min-[701px]:sr-only">{colLabel}</dt>
                          <dd className="m-0">
                            <strong className="break-words">
                              {allowanceAmount(key, period[field][key])}
                            </strong>
                          </dd>
                        </dl>
                      ))}
                    </article>
                  );
                })}
              </section>
            </div>;
          })}
          {usage.periods?.length === 0 && <p className="quiet-note">No allowance period has started. Viewing this page does not start a trial.</p>}
          <div className="allowance-notes">
            <section>
              <h3>How usage is counted</h3>
              <p>
                {usage.accounting ? "A creation credit is counted when a piece is delivered." : "A piece is counted when it is delivered."} Amounts in progress are set aside
                while work runs. Source video time is counted once, when an import succeeds.
              </p>
            </section>
            <section>
              <h3>Formats included</h3>
              <p>{formats.filter(([key]) => ["available", "not_implemented"].includes(capabilities.features[key]?.reason)).map(([, label]) => label).join(" · ") || "No formats are included"}</p>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
