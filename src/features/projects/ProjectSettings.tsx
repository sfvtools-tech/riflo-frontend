import { useEffect, useId, useState, type ReactNode } from "react";
import { Button, tapArea } from "@/components/ui/button";
import { errorMessage, isAbortError, isAccessDenied, type StudioApi } from "../../shared/api/client";
import { formatDate, formatDateTime } from "../../shared/lib/format";
import { Icon } from "../../shared/ui/Icon";
import { retentionRefreshDelay } from "./retention";
import { DeleteProject } from "./DeleteProject";
import { sourceLabel, videoDuration, videoSize, type Project } from "./project-response";
import { readAvailability, type Availability } from "./generation-response";

// Cards below 1024px; flat sections split by 1px dividers in the desktop inspector.
const cardClass = "rounded-lg border border-solid border-border-soft bg-paper px-4 py-3.5 lg:rounded-none lg:border-0 lg:border-b lg:bg-transparent lg:px-0 lg:py-5";
const labelClass = "m-0 font-sans text-body-sm font-medium tracking-normal lg:text-label lg:text-muted-foreground";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-4 py-1.5 text-label">
    <dt className="shrink-0 text-text-subtle">{label}</dt>
    <dd className="m-0 min-w-0 text-right font-medium text-ink tabular-nums [overflow-wrap:anywhere]">{children}</dd>
  </div>;
}

/** Source and storage sections of the Details inspector; children (restore callout) sit inside Storage. */
export function ProjectDetailsCards({ api, project, children }: { api: StudioApi; project: Project; children?: ReactNode }) {
  const id = useId();
  return <>
    <section className={cardClass} aria-labelledby={`${id}-source`}>
      <div className="flex items-center justify-between gap-3">
        <h3 id={`${id}-source`} className={labelClass}>Source video</h3>
        {project.sourceUrl && <a className={`inline-flex items-center gap-1 text-label font-medium text-primary underline decoration-transparent underline-offset-3 transition-colors duration-[var(--motion-control-t)] ease-[var(--ease-hover)] hover:decoration-current ${tapArea}`} href={project.sourceUrl} target="_blank" rel="noopener noreferrer" aria-label="Open original video (opens in a new tab)">Open original <Icon name="external" size={12} /></a>}
      </div>
      <dl className="mt-1.5 mb-0">
        <Row label="File">{project.source.name}</Row>
        <Row label="Origin">{sourceLabel(project.source)}</Row>
        {project.source.durationSeconds !== null && <Row label="Duration"><span className="font-mono text-mono">{videoDuration(project.source.durationSeconds)}</span></Row>}
        {project.source.bytes !== null && <Row label="File size"><span className="font-mono text-mono">{videoSize(project.source.bytes)}</span></Row>}
        <Row label="Added">{formatDate(project.createdAt)}</Row>
      </dl>
    </section>
    <section className={cardClass} aria-labelledby={`${id}-retention`}>
      <h3 id={`${id}-retention`} className={`${labelClass} mb-1`}>Storage & availability</h3>
      <ProjectRetention api={api} id={project.id} />
      <div className="mt-2 rounded-md bg-subtle p-3.5 text-label text-muted-foreground empty:hidden [&_.import-retry]:mt-0 [&_.import-retry>div]:justify-self-stretch">{children}</div>
    </section>
  </>;
}

export function DeleteZone({ api, project }: { api: StudioApi; project: Project }) {
  return <div className="flex flex-col gap-3 border-0 border-t border-solid border-border-soft pt-4">
    <p className="m-0 text-label text-muted-foreground">Removes this project and its saved drafts from Riflo. Your original video stays untouched in {sourceLabel(project.source)}.</p>
    <DeleteProject api={api} project={project} className="w-full" />
  </div>;
}

function ProjectRetention({ api, id }: { api: StudioApi; id: string }) {
  const path = `/v1/projects/${id}/generation/availability`;
  const [availability, setAvailability] = useState<Availability | null>(() => api.snapshot(path, readAvailability));
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    api(path, controller.signal).then(readAvailability).then(value => {
      if (!controller.signal.aborted) setAvailability(value);
    }).catch(cause => {
      if (isAbortError(cause, controller.signal)) return;
      if (isAccessDenied(cause)) setAvailability(null);
      setError(errorMessage(cause));
    });
    return () => controller.abort();
  }, [api, path, attempt]);
  useEffect(() => {
    const visible = () => { if (!document.hidden) setAttempt(value => value + 1); };
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, []);
  useEffect(() => {
    const delay = retentionRefreshDelay([availability?.sourceExpiresAt, availability?.transcriptExpiresAt, availability?.access.expiresAt, availability?.lifecycle?.nextChangeAt, availability?.lifecycle?.trial.expiresAt], Date.now());
    if (delay === null) return;
    const timer = setTimeout(() => setAttempt(value => value + 1), delay);
    return () => clearTimeout(timer);
  }, [availability, attempt]);
  if (error && !availability) return <div role="alert" className="text-label text-muted-foreground"><p className="m-0">Availability could not be checked. {error}</p><Button variant="outline" size="compact" className="mt-2" onClick={() => setAttempt(value => value + 1)}>Retry availability</Button></div>;
  if (!availability) return <p role="status" className="m-0 text-label text-muted-foreground">Checking availability</p>;
  const transcriptProcessing = !availability.transcriptAvailable && availability.transcription?.status === "processing";
  const transcriptPending = !availability.transcriptAvailable && availability.sourceAvailable && availability.transcription?.status === "not_started";
  return <div className="flex flex-col gap-2 text-label text-muted-foreground">
    {error && <div role="alert"><p className="m-0">Availability could not be checked. {error}</p><Button variant="outline" size="compact" className="mt-2" onClick={() => setAttempt(value => value + 1)}>Retry availability</Button></div>}
    <dl className="m-0">
      <Row label="Stored video">{availability.sourceAvailable ? availability.sourceExpiresAt ? `Until ${formatDateTime(availability.sourceExpiresAt)}` : "Available" : <span className="text-warning">Expired</span>}</Row>
      <Row label="Transcript">{availability.transcriptAvailable
        ? availability.transcriptRetentionMode === "while_paid" ? "While paid" : availability.transcriptExpiresAt ? `Until ${formatDateTime(availability.transcriptExpiresAt)}` : "Available"
        : transcriptProcessing ? "Preparing" : transcriptPending ? "Not prepared yet" : "Not available"}</Row>
    </dl>
  </div>;
}
