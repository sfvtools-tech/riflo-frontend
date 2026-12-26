import { ChevronLeft } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Button, tapArea } from "@/components/ui/button";
import { ApiError, errorMessage, isAbortError, isAccessDenied, type StudioApi } from "../../shared/api/client";
import { formatDateTime } from "../../shared/lib/format";
import { Icon } from "../../shared/ui/Icon";
import { retentionRefreshDelay } from "./retention";
import { DeleteProject } from "./DeleteProject";
import { readProject, sourceLabel, videoDuration, videoSize, type Project } from "./project-response";
import { readAvailability, type Availability } from "./generation-response";

const cardClass = "rounded-lg border border-solid border-border-soft bg-paper px-4 py-3.5";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-4 py-1.5 text-label">
    <dt className="shrink-0 text-text-subtle">{label}</dt>
    <dd className="m-0 min-w-0 text-right font-medium text-ink tabular-nums [overflow-wrap:anywhere]">{children}</dd>
  </div>;
}

/** Source and storage cards shared by the Details drawer and /projects/:id/settings. */
export function ProjectDetailsCards({ api, project }: { api: StudioApi; project: Project }) {
  const id = useId();
  return <>
    <section className={cardClass} aria-labelledby={`${id}-source`}>
      <div className="flex items-center justify-between gap-3">
        <h3 id={`${id}-source`} className="m-0 font-sans text-body-sm font-medium tracking-normal">Source video</h3>
        {project.sourceUrl && <a className={`inline-flex items-center gap-1 text-label font-medium text-primary no-underline hover:underline ${tapArea}`} href={project.sourceUrl} target="_blank" rel="noopener noreferrer" aria-label="Open original video (opens in a new tab)">Open original <Icon name="external" size={12} /></a>}
      </div>
      <p className="mt-2 mb-1 text-ui font-medium break-words text-ink">{project.source.name}</p>
      <dl className="m-0">
        <Row label="Source">{sourceLabel(project.source)}</Row>
        {project.source.durationSeconds !== null && <Row label="Duration"><span className="font-mono text-mono">{videoDuration(project.source.durationSeconds)}</span></Row>}
        {project.source.bytes !== null && <Row label="File size"><span className="font-mono text-mono">{videoSize(project.source.bytes)}</span></Row>}
        <Row label="Added">{formatDateTime(project.createdAt)}</Row>
      </dl>
    </section>
    <section className={cardClass} aria-labelledby={`${id}-retention`}>
      <h3 id={`${id}-retention`} className="m-0 mb-1 font-sans text-body-sm font-medium tracking-normal">Storage & availability</h3>
      <ProjectRetention api={api} id={project.id} />
    </section>
  </>;
}

export function DeleteZone({ api, project }: { api: StudioApi; project: Project }) {
  return <div className="flex flex-col gap-3 border-0 border-t border-solid border-border-soft pt-4">
    <p className="m-0 text-label text-muted-foreground">Removes this project and its saved drafts from Riflo. Your original video stays untouched in {sourceLabel(project.source)}.</p>
    <DeleteProject api={api} project={project} className="w-full" />
  </div>;
}

export function ProjectSettings({ api, projectId: id }: { api: StudioApi; projectId: string }) {
  const path = `/v1/projects/${id}`;
  const [project, setProject] = useState<Project | null>(() => api.snapshot(path, readProject));
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setMissing(false);
    api(path, controller.signal).then(readProject).then(value => {
      if (controller.signal.aborted) return;
      setProject(value.status === "deleted" ? null : value);
      setMissing(value.status === "deleted");
    }).catch(cause => {
      if (isAbortError(cause, controller.signal)) return;
      if (isAccessDenied(cause)) setProject(null);
      if (cause instanceof ApiError && cause.status === 404) setMissing(true);
      else setError(errorMessage(cause));
    });
    return () => controller.abort();
  }, [api, path, attempt]);
  return <div className="project-settings-page mx-auto max-w-[560px]">
    <a className="back-link" href={missing ? "/projects" : `/projects/${id}`}><ChevronLeft size={16} strokeWidth={1.5} aria-hidden="true" /><span className="truncate">{missing ? "All projects" : project?.source.name ?? "Project"}</span></a>
    <header className="mb-6">
      <h1>Project settings</h1>
    </header>
    {missing ? <section role="status"><h2 className="font-sans text-xl font-medium tracking-normal">This project is no longer available</h2><p className="mt-3 text-sm text-muted-foreground">It may have been deleted, or you may not have access to it.</p></section>
      : error && !project ? <section role="alert"><h2 className="font-sans text-xl font-medium tracking-normal">Could not load project settings</h2><p className="mt-3 mb-4 text-sm text-muted-foreground">{error}</p><Button variant="outline" onClick={() => setAttempt(value => value + 1)}>Try again</Button></section>
      : !project ? <div role="status" className="py-8 text-sm text-muted-foreground">Loading project settings...</div>
      : <>
        {error && <div className="inline-notice mb-6 flex flex-wrap items-center justify-between gap-4" role="alert"><p>{error}</p><Button variant="outline" onClick={() => setAttempt(value => value + 1)}>Try again</Button></div>}
        <div className="flex flex-col gap-3">
          <ProjectDetailsCards api={api} project={project} />
          <DeleteZone api={api} project={project} />
        </div>
      </>}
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
    {transcriptPending && <p className="m-0">A transcript is prepared during import for new projects. Older projects prepare it when you first generate eligible content.</p>}
    {!availability.sourceAvailable && availability.transcriptAvailable && <p className="m-0 rounded-md bg-subtle p-3">You can still create eligible formats from your transcript. New video clips require importing the original again.</p>}
  </div>;
}
