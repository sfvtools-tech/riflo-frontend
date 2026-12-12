import { ChevronLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ApiError, errorMessage, isAbortError, isAccessDenied, type StudioApi } from "../../shared/api/client";
import { formatDateTime } from "../../shared/lib/format";
import { Icon } from "../../shared/ui/Icon";
import { retentionRefreshDelay } from "./retention";
import { DeleteProject } from "./DeleteProject";
import { readProject, sourceLabel, videoDuration, videoSize, type Project } from "./project-response";
import { readAvailability, type Availability } from "./generation-response";

// Label and value rows shared by the source and storage sections.
const details = "grid grid-cols-[160px_minmax(0,1fr)] items-center gap-x-6 gap-y-4 text-sm leading-5 tabular-nums";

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
  return <div className="project-settings-page max-w-3xl">
    <a className="back-link" href={missing ? "/projects" : `/projects/${id}`}><ChevronLeft size={16} strokeWidth={1.5} aria-hidden="true" /><span className="truncate">{missing ? "All projects" : project?.source.name ?? "Project"}</span></a>
    <header className="mb-6">
      <h1>Project settings</h1>
    </header>
    {missing ? <section role="status"><h2 className="font-sans text-xl font-medium tracking-normal">This project is no longer available</h2><p className="mt-3 text-sm text-muted-foreground">It may have been deleted, or you may not have access to it.</p></section>
      : error && !project ? <section role="alert"><h2 className="font-sans text-xl font-medium tracking-normal">Could not load project settings</h2><p className="mt-3 mb-4 text-sm text-muted-foreground">{error}</p><Button variant="outline" onClick={() => setAttempt(value => value + 1)}>Try again</Button></section>
      : !project ? <div role="status" className="py-8 text-sm text-muted-foreground">Loading project settings…</div>
      : <>
        {error && <div className="inline-notice mb-6 flex flex-wrap items-center justify-between gap-4" role="alert"><p>{error}</p><Button variant="outline" onClick={() => setAttempt(value => value + 1)}>Try again</Button></div>}
        <section aria-labelledby="project-source-heading">
          <h2 id="project-source-heading" className="font-sans text-base font-medium tracking-normal">Source video</h2>
          <dl className={`mt-5 ${details}`}>
            <dt className="text-muted-foreground">Source</dt><dd className="m-0">{sourceLabel(project.source)}</dd>
            {project.source.durationSeconds !== null && <><dt className="text-muted-foreground">Duration</dt><dd className="m-0">{videoDuration(project.source.durationSeconds)}</dd></>}
            {project.source.bytes !== null && <><dt className="text-muted-foreground">File size</dt><dd className="m-0">{videoSize(project.source.bytes)}</dd></>}
            {project.sourceUrl && <><dt className="text-muted-foreground">Original video</dt><dd className="m-0"><a className="text-link -my-3 inline-flex items-center gap-2 py-3" href={project.sourceUrl} target="_blank" rel="noopener noreferrer" aria-label="Open original video (opens in a new tab)">Open original <Icon name="external" size={16} /></a></dd></>}
          </dl>
        </section>
        <section className="mt-8 border-0 border-t border-solid border-border pt-8" aria-labelledby="project-retention-heading">
          <h2 id="project-retention-heading" className="font-sans text-base font-medium tracking-normal">Storage & availability</h2>
          <div className="mt-5 space-y-4 text-sm leading-5 text-muted-foreground">
            <ProjectRetention api={api} id={id} />
          </div>
        </section>
        <section className="mt-8 flex flex-wrap items-center justify-between gap-5 border-0 border-t border-solid border-border pt-8" aria-labelledby="project-delete-heading">
          <div><h2 id="project-delete-heading" className="font-sans text-base font-medium tracking-normal">Delete project</h2><p className="mt-1 max-w-md text-sm leading-5 text-muted-foreground">Remove this project and its saved content from Riflo. Your original video stays unchanged.</p></div>
          <DeleteProject api={api} project={project} />
        </section>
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
  if (error && !availability) return <div role="alert"><p>Availability could not be checked. {error}</p><Button variant="outline" size="sm" className="mt-3" onClick={() => setAttempt(value => value + 1)}>Retry availability</Button></div>;
  if (!availability) return <p role="status">Checking availability…</p>;
  const transcriptProcessing = !availability.transcriptAvailable && availability.transcription?.status === "processing";
  const transcriptPending = !availability.transcriptAvailable && availability.sourceAvailable && availability.transcription?.status === "not_started";
  return <>
    {error && <div role="alert"><p>Availability could not be checked. {error}</p><Button variant="outline" size="sm" className="mt-3" onClick={() => setAttempt(value => value + 1)}>Retry availability</Button></div>}
    <dl className={details}>
      <dt>Stored video</dt>
      <dd className="m-0 text-foreground">{availability.sourceAvailable ? `Available${availability.sourceExpiresAt ? ` until ${formatDateTime(availability.sourceExpiresAt)}` : ""}` : "Not available"}</dd>
      <dt>Transcript</dt>
      <dd className="m-0 text-foreground">{availability.transcriptAvailable
        ? `Available${availability.transcriptRetentionMode === "while_paid" ? " while your paid access continues" : availability.transcriptExpiresAt ? ` until ${formatDateTime(availability.transcriptExpiresAt)}` : ""}`
        : transcriptProcessing ? "Preparing…" : transcriptPending ? "Not prepared yet" : "Not available"}</dd>
    </dl>
    {transcriptPending && <p>A transcript is prepared during import for new projects. Older projects prepare it when you first generate eligible content.</p>}
    {!availability.sourceAvailable && availability.transcriptAvailable && <p>You can still create eligible formats from your transcript. New video clips require importing the original again.</p>}
  </>;
}
