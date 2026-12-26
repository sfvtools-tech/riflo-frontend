import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { ProjectDetailsCards, DeleteZone } from "./ProjectSettings";
import { LoadErrorState, StepTracker, systemActionClass } from "../../shared/ui/Patterns";
import { useContentMotion, useHeightMotion, useReadyMotion } from "../../shared/ui/motion";
import { PageSkeleton } from "../../shared/ui/PageSkeleton";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Icon } from "../../shared/ui/Icon";
import { importErrorMessage, restorationErrorMessage, errorMessage, type StudioApi } from "../../shared/api/client";
import { isOneOf } from "../../shared/lib/validate";
import { ImportRetry } from "./ImportRetry";
import { driveReconnectCodes } from "./submission-response";
import { pollProject } from "./project-poll";
import { retentionRefreshDelay } from "./retention";
import {
  importPending,
  importProgressView,
  projectLabels,
  readProject,
  videoDuration,
  type Project,
} from "./project-response";

export function LiveProjectDetail({
  api,
  projectId: id,
  children,
}: {
  api: StudioApi;
  projectId: string;
  children?: (project: Project, createMount: HTMLElement | null) => ReactNode;
}) {
  const [project, setProject] = useState<Project | null>(() => api.snapshot(`/v1/projects/${id}`, readProject));
  const [createMount, setCreateMount] = useState<HTMLDivElement | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const initial = api.snapshot(`/v1/projects/${id}`, readProject);
    setProject(current => current?.id === id ? initial ?? current : initial);
    setError("");
    return pollProject(api, id, initial, setProject, (cause, retrying) => {
      setError(cause === null ? "" : `${errorMessage(cause)}${retrying
        ? " Showing the last update. Checking import progress again automatically."
        : ""}`);
    });
  }, [api, id, attempt]);
  useEffect(() => {
    if (project?.status !== "source_ready") return;
    const delay = retentionRefreshDelay([project.sourceExpiresAt], Date.now());
    if (delay === null) return;
    const timer = setTimeout(() => setAttempt(value => value + 1), delay);
    return () => clearTimeout(timer);
  }, [project?.sourceExpiresAt, project?.status, attempt]);
  const refreshProject = useCallback(() => setAttempt(value => value + 1), []);
  const motion = useReadyMotion(project !== null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const badge = project && projectBadge(project);
  const duration = project?.source.durationSeconds != null ? videoDuration(project.source.durationSeconds) : null;
  const origin = project?.source.source === "youtube" ? "YouTube" : "Drive";
  // Expired sources keep restoration in the Details drawer so saved drafts own the page.
  const source = project && <SourceActivity api={api} project={project} onRetried={next => { setProject(next); refreshProject(); }} onRefresh={refreshProject} />;
  return (
    <div ref={motion} className="project-workspace-page flex min-h-svh flex-col">
      <header className="sticky top-0 z-30 flex h-[60px] shrink-0 items-center gap-3 border-0 border-b border-solid border-border-soft bg-paper/95 px-6 py-2.5 backdrop-blur max-md:h-[54px] max-md:gap-2 max-md:px-4">
        <Button asChild variant="ghost" size="icon-sm" className="lg:hidden max-md:size-9 max-md:rounded-md md:w-auto md:gap-1.5 md:bg-subtle md:px-2.5"><a href="/projects" aria-label="Back to projects"><Icon name="arrow-left" /><span aria-hidden="true" className="max-md:hidden">Projects</span></a></Button>
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-ui text-muted-foreground max-lg:hidden">
          <a href="/projects" className="text-muted-foreground no-underline hover:text-ink">Projects</a><span aria-hidden="true" className="text-text-subtle">/</span>
        </nav>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="flex min-w-0 flex-col">
            <h1 className="project-title m-0 truncate font-sans text-heading-md font-semibold text-ink max-lg:text-body max-lg:font-medium">{project?.source.name ?? (error ? "Project" : "Loading project…")}</h1>
            {(project || !error) && <p className="m-0 truncate text-caption text-muted-foreground lg:hidden">{project ? [badge?.label, origin, duration].filter(Boolean).join(" · ") : "Please wait"}</p>}
          </div>
          {badge && <StatusBadge tone={badge.tone} className="max-lg:hidden">{badge.label}{badge.tone === "success" && duration ? ` · ${duration}` : ""}</StatusBadge>}
        </div>
        <div ref={setCreateMount} id="project-create-content" className="project-create-content flex items-center" />
        {project && project.status !== "deleted" && <Button variant="outline" size="compact" className="max-lg:size-8 max-lg:px-0 max-lg:[&_svg]:size-4 max-md:size-9 max-md:rounded-md" aria-label="Project details" aria-haspopup="dialog" aria-expanded={detailsOpen} onClick={() => setDetailsOpen(true)}>
          <Icon name="sliders" /><span className="max-lg:hidden">Details</span>
        </Button>}
      </header>
      {error && !project && <div className="flex flex-1 flex-col justify-center px-6 max-md:px-4"><LoadErrorState title="Couldn't load this project" detail="Check your connection and try again. Your saved drafts are safe." onRetry={() => setAttempt(attempt + 1)}
        actions={<Button asChild variant="outline" className={systemActionClass}><a href="/projects">Back to projects</a></Button>} /></div>}
      {error && project && (
        <div className="inline-notice mx-6 mt-4 max-md:mx-4" role="alert">
          <p>{error}</p>
          <Button variant="outline" size="sm" onClick={() => setAttempt(attempt + 1)}>
            Refresh project
          </Button>
        </div>
      )}
      {!project && !error && <PageSkeleton kind="project" />}
      {project && (project.status === "deleted" ? (
        <section role="status" className="px-6 py-10 max-md:px-3">
          <h2 className="m-0 font-sans text-heading-lg font-semibold tracking-normal">This project is no longer available</h2>
          <p className="mt-3 text-sm text-muted-foreground">It may have been deleted, or you may not have access to it.</p>
        </section>
      ) : (
        <>
          {project.status !== "source_expired" && <div className="project-source-summary project-source-footer mb-0 block px-6 max-md:px-3 [&:has(.source-activity-ready_.source-activity-copy:empty)]:hidden">
            {source}
          </div>}
          {children?.(project, createMount)}
          <Sheet open={detailsOpen} onClose={() => setDetailsOpen(false)} label="Project details">
            <div className="flex shrink-0 items-center justify-between px-5 pt-4 pb-2 max-md:pt-2 md:h-14 md:border-0 md:border-b md:border-solid md:border-border-soft md:py-0">
              <h2 className="m-0 font-sans text-body font-medium tracking-normal max-md:text-heading-md">Project details</h2>
              <Button variant="ghost" size="icon-sm" aria-label="Close project details" onClick={() => setDetailsOpen(false)}><Icon name="close" /></Button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 pt-2 pb-5 md:pt-4">
              {detailsOpen && <ProjectDetailsCards api={api} project={project} />}
              {project.status === "source_expired" && <div className="project-source-summary mb-0 block rounded-lg bg-subtle p-4 [&_.source-activity_p]:text-label">{source}</div>}
              <div className="mt-auto pt-3"><DeleteZone api={api} project={project} /></div>
            </div>
          </Sheet>
        </>
      ))}
    </div>
  );
}

function projectBadge(project: Project): { label: string; tone: StatusTone } {
  if (project.importIntent === "source_restore" && importPending(project)) return { label: "Restoring", tone: "primary" };
  if (importPending(project)) return { label: "Importing", tone: "primary" };
  if (project.status === "source_ready" && project.preparation === "failed") return { label: "Transcription failed", tone: "danger" };
  if (project.status === "source_ready" && project.transcriptionStage) return { label: "Transcribing", tone: "primary" };
  const tones: Record<Project["status"], StatusTone> = { queued: "primary", importing: "primary", source_ready: "success", source_expired: "warning", failed: "danger", deleted: "neutral" };
  return { label: projectLabels[project.status], tone: tones[project.status] };
}

function SourceActivity({ api, project, onRetried, onRefresh }: {
  api: StudioApi; project: Project; onRetried: (project: Project) => void; onRefresh: () => void;
}) {
  const ready = project.status === "source_ready";
  const failed = project.status === "failed";
  const restoring = project.importIntent === "source_restore";
  const transfer = importProgressView(project);
  const motion = useContentMotion(transfer.label);
  const primary = importPending(project) || failed;
  const heightMotion = useHeightMotion();
  const restoreFirst = restoring || project.status === "source_expired";
  const original = (failed || restoring && project.errorCode || (project.sourceRestore?.reason === "source_access_required" || project.importRetry?.reason === "source_access_required")) && (project.sourceUrl ? <a className="text-link source-recovery-link" href={project.sourceUrl} target="_blank" rel="noopener noreferrer">Open original video <span className="sr-only">(opens in a new tab)</span><Icon name="external" size={12} /></a> : <a className="text-link source-recovery-link" href={`/projects/${project.id}/settings`}>View source in project settings</a>);
  const reconnect = (failed || project.status === "source_expired") && project.source.source !== "youtube" && (isOneOf(project.errorCode, driveReconnectCodes) || (restoreFirst ? project.sourceRestore : project.importRetry)?.reason === "source_access_required") && <Button asChild variant="outline" className={systemActionClass}><a href="/connections">Reconnect Google Drive</a></Button>;
  return (
    <div ref={heightMotion} className="source-stage-motion"><section className={`source-band source-activity${ready ? " source-activity-ready" : primary ? " source-activity-main" : ""}`} aria-labelledby={ready ? undefined : "source-activity-heading"}>
      {!ready && <span className={`source-band-icon${failed ? " source-activity-error" : ""}`}>
        <Icon name={failed ? "close" : "video"} size={24} />
      </span>}
      <div className="source-activity-copy">
        {primary && <p className="source-activity-eyebrow">{restoring ? "Restoring your source" : "Video import"}</p>}
        {!ready && <h2 ref={node => { motion.current = node; }} id="source-activity-heading" aria-live="polite">{restoring && failed ? "Restoration failed" : transfer.label}</h2>}

        {importPending(project) && <StepTracker current={0} />}
        {project.status === "importing" && <div className="import-transfer" data-meter={transfer.percent !== null}>
          <div className="import-transfer-meter">
            {transfer.percent !== null && <div className="import-transfer-track" role="progressbar" aria-label="Video upload"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={transfer.percent ?? undefined}
              aria-valuetext={`${transfer.percent}%. ${transfer.detail}`}>
              <span style={{ transform: `scaleX(${transfer.percent / 100})` }} />
            </div>}
          </div>
          <p className="import-transfer-detail"><span className="generation-spinner" aria-hidden="true" />{transfer.detail}{transfer.percent !== null && ` · ${transfer.percent}%`}</p>
        </div>}
        {importPending(project) && <p>
          {project.status === "queued" && <span className="import-queue-status"><span className="generation-spinner" aria-hidden="true" />Your video is in the queue.</span>}
          {restoring ? "You can leave this page; restoration continues in the background." : "You can leave this page; the import continues in the background."} This page updates automatically.
        </p>}
        {failed && <p>{restoring ? (project.errorCode ? "Restoration could not finish. Check the original video and the reason below before trying again." : "Restoration could not finish. Check the original video before trying again.") : importErrorMessage(project.errorCode)}</p>}
        {project.status === "source_expired" && <p>Your stored video copy has expired. Saved transcripts and outputs follow their own expiry dates.</p>}
        {restoring && project.errorCode && <p className="state-error" role="alert">{restorationErrorMessage(project.errorCode)}</p>}
        <ImportRetry restore api={api} project={project} onRetried={onRetried} onRefresh={onRefresh} actions={restoreFirst && reconnect} />
        <ImportRetry api={api} project={project} onRetried={onRetried} onRefresh={onRefresh} actions={!restoreFirst && reconnect} />
        {(original || failed) && <div className="source-recovery-links">
          {original}
          {failed && <details className="source-error-details"><summary>Error details</summary><p>Error reference: {project.errorCode ?? "unknown"}</p></details>}
        </div>}
      </div>
    </section></div>
  );
}
