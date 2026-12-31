import { Button } from "@/components/ui/button";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { Sheet } from "@/components/ui/sheet";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { ProjectDetailsCards, DeleteZone } from "./ProjectSettings";
import { LoadErrorState, StepTracker, systemActionClass } from "../../shared/ui/Patterns";
import { useContentMotion, useExitPresence, useHeightMotion, useReadyMotion } from "../../shared/ui/motion";
import { PageSkeleton } from "../../shared/ui/PageSkeleton";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { SkeletonBlock } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { navigate } from "../../app/navigation";
import { useSession } from "../../shared/auth/session";
import { Icon } from "../../shared/ui/Icon";
import { ApiError, importErrorMessage, restorationErrorMessage, errorMessage, type StudioApi } from "../../shared/api/client";
import { isOneOf } from "../../shared/lib/validate";
import { ImportRetry } from "./ImportRetry";
import { driveReconnectCodes } from "./submission-response";
import { pollProject } from "./project-poll";
import { retentionRefreshDelay } from "./retention";
import {
  importPending,
  importProgressView,
  projectLabels,
  readImportProgress,
  readProject,
  readProjects,
  videoDuration,
  videoSize,
  type Project,
} from "./project-response";

export function LiveProjectDetail({
  api,
  projectId: id,
  initialDetailsOpen = false,
  children,
}: {
  api: StudioApi;
  projectId: string;
  /** /projects/:id/settings opens Details; closing returns to /projects/:id. */
  initialDetailsOpen?: boolean;
  children?: (project: Project, createMount: HTMLElement | null, openDetails: () => void) => ReactNode;
}) {
  const { user, logout } = useSession();
  const [project, setProject] = useState<Project | null>(() => cachedProject(api, id));
  const [createMount, setCreateMount] = useState<HTMLDivElement | null>(null);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const initial = cachedProject(api, id);
    setProject(current => current?.id === id ? initial ?? current : initial);
    setError("");
    return pollProject(api, id, initial, setProject, (cause, retrying) => {
      setMissing(cause instanceof ApiError && (cause.status === 403 || cause.status === 404));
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
  const desktop = useDesktop();
  const [detailsOpen, setDetailsOpen] = useState(initialDetailsOpen);
  useEffect(() => { if (initialDetailsOpen) setDetailsOpen(true); }, [initialDetailsOpen]);
  const openDetails = useCallback(() => setDetailsOpen(true), []);
  // Details content stays mounted until the inspector/sheet has finished closing.
  const detailsShown = useExitPresence(detailsOpen, desktop ? "content" : "overlay-exit");
  const closeDetails = () => {
    setDetailsOpen(false);
    if (initialDetailsOpen) navigate(`/projects/${id}`, true);
  };
  if (missing || project?.status === "deleted") {
    // Figma 307:6780: no workspace header for a missing, deleted or other-account project.
    return <div className="project-workspace-page flex min-h-svh flex-col justify-center px-6 max-md:px-4">
      <LoadErrorState heading="h1" alert={false} icon="file-question" title="This project isn't available"
        detail="It may have been deleted, or it's in a different Google account."
        actions={<><Button asChild className={systemActionClass}><a href="/projects">Back to projects</a></Button>
          <Button variant="outline" className={systemActionClass} onClick={() => void logout()}>Switch account</Button></>}
        caption={user?.email && `Signed in as ${user.email}`} />
    </div>;
  }
  if (error && !project) {
    return <div className="project-workspace-page flex min-h-svh flex-col justify-center px-6 max-md:px-4">
      <LoadErrorState title="Couldn't load this project" detail="Check your connection and try again. Your saved drafts are safe." onRetry={() => setAttempt(attempt + 1)}
        actions={<Button asChild variant="outline" className={systemActionClass}><a href="/projects">Back to projects</a></Button>} />
    </div>;
  }
  const badge = project && projectBadge(project);
  const duration = project?.source.durationSeconds != null ? videoDuration(project.source.durationSeconds) : null;
  const origin = project?.source.source === "youtube" ? "YouTube" : "Drive";
  const restoring = project?.importIntent === "source_restore" && importPending(project);
  const retried = (next: Project) => { setProject(next); refreshProject(); };
  // Expired sources keep restoration in the Details Storage section so saved drafts own the page.
  const source = project && <SourceActivity api={api} project={project} onRetried={retried} onRefresh={refreshProject} />;
  const details = project && detailsShown && <>
    <div className="flex shrink-0 items-center justify-between px-5 pt-4 pb-2 max-md:pt-2 md:h-14 md:py-0">
      <h2 className="m-0 font-sans text-body font-medium tracking-normal max-md:text-heading-md">Project details</h2>
      <Button variant="ghost" size="icon-sm" aria-label="Close project details" onClick={closeDetails}><Icon name="close" /></Button>
    </div>
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 pt-2 pb-[max(20px,env(safe-area-inset-bottom))] md:pt-4 lg:gap-0 lg:pt-0">
      <ProjectDetailsCards api={api} project={project}>
        {project.status === "source_expired" && <ImportRetry restore api={api} project={project} onRetried={retried} onRefresh={refreshProject} actions={reconnectAction(project, true)} />}
      </ProjectDetailsCards>
      <div className="mt-auto pt-3"><DeleteZone api={api} project={project} /></div>
    </div>
  </>;
  return (
    // Restoring with saved drafts moves to a floating pill; the band only shows when there is nothing to read.
    <div ref={motion} className="project-workspace-page flex min-h-svh flex-col [&:has(.output-workspace)_.source-restoring]:hidden">
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-0 border-b border-solid border-border-soft bg-paper/95 px-6 backdrop-blur max-md:gap-2.5 max-md:px-4 lg:px-7">
        <Button asChild variant="ghost" size="icon-sm" className="lg:hidden max-md:size-9 max-md:rounded-md md:w-auto md:gap-1.5 md:bg-subtle md:px-2.5"><a href="/projects" aria-label="Back to projects"><Icon name="arrow-left" /><span aria-hidden="true" className="max-md:hidden">Projects</span></a></Button>
        <span aria-hidden="true" className="hidden text-text-subtle md:max-lg:inline">/</span>
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-ui text-muted-foreground max-lg:hidden">
          <a href="/projects" className="text-muted-foreground no-underline transition-colors duration-[var(--motion-control-t)] ease-[var(--ease-hover)] hover:text-ink">Projects</a><span aria-hidden="true" className="text-text-subtle">/</span>
        </nav>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="flex min-w-0 flex-col">
            <h1 title={project?.source.name} className="project-title m-0 truncate font-sans text-heading-md font-semibold text-ink max-lg:text-body max-lg:font-medium">{project?.source.name ?? <><span className="sr-only">Loading project…</span><SkeletonBlock className="h-4 w-[276px] rounded-sm max-lg:w-40" /></>}</h1>
            {/* Below 1024px the badge is hidden, so its status leads this line in its tone. */}
            {project ? <p className="m-0 truncate text-caption text-muted-foreground lg:hidden">
              {badge && <span className={badge.tone === "danger" ? "text-destructive" : "text-warning"}>{badge.label}{(origin || duration) && " · "}</span>}
              {[origin, duration].filter(Boolean).join(" · ")}
            </p> : <SkeletonBlock className="mt-1 h-3 w-24 rounded-xs lg:hidden" />}
          </div>
          {badge && <StatusBadge tone={badge.tone} className="gap-1.5 max-lg:hidden"><span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{badge.label}</StatusBadge>}
        </div>
        <div ref={setCreateMount} id="project-create-content" className="project-create-content flex items-center" />
        {!project && <><SkeletonBlock className="h-8 w-[136px] rounded-sm max-lg:hidden" /><SkeletonBlock className="size-8 rounded-sm max-lg:hidden" /></>}
        {project && <Button variant="outline" size="compact" className="size-8 px-0 aria-expanded:bg-subtle [&_svg]:size-4 md:max-lg:size-9 max-md:size-[34px] max-md:rounded-md" aria-label="Project details" aria-haspopup={desktop ? undefined : "dialog"} aria-expanded={detailsOpen} onClick={() => detailsOpen ? closeDetails() : openDetails()}>
          <Icon name="sliders" className="lg:hidden" /><Icon name="panel-right" className="max-lg:hidden" />
        </Button>}
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          {error && project && (
            <InlineNoticeBanner tone="danger" className="mx-6 mt-4 max-md:mx-4" action={<Button variant="outline" size="sm" onClick={() => setAttempt(attempt + 1)}>Refresh project</Button>}>
              {error}
            </InlineNoticeBanner>
          )}
          {!project && <PageSkeleton kind="project" />}
          {project && project.status !== "source_expired" && <div className={cn("project-source-summary project-source-footer mb-0 block px-6 max-md:px-3 [&:has(.source-activity-ready_.source-activity-copy:empty)]:hidden", restoring && "source-restoring")}>
            {source}
          </div>}
          {project && children?.(project, createMount, openDetails)}
        </div>
        {/* Desktop: 304px push inspector beside the canvas, no scrim or modal. */}
        {desktop && details && <aside aria-label="Project details" data-open={detailsOpen} data-instant={initialDetailsOpen || undefined} inert={!detailsOpen || undefined} className="details-inspector sticky top-14 h-[calc(100svh-56px)] shrink-0 self-start overflow-hidden">
          <div className="flex h-full w-[304px] flex-col border-0 border-l border-solid border-border-soft bg-surface">{details}</div>
        </aside>}
      </div>
      {project && <Sheet open={detailsOpen && !desktop} onClose={closeDetails} label="Project details">{!desktop && details}</Sheet>}
    </div>
  );
}

/** Detail snapshot first, else the library row, so the header and every panel read start at once; pollProject still reads canonical state. */
function cachedProject(api: StudioApi, id: string) {
  return api.snapshot(`/v1/projects/${id}`, readProject) ?? api.snapshot("/v1/projects", readProjects)?.find(item => item.id === id) ?? null;
}

function useDesktop() {
  const query = "(min-width: 1024px)";
  const [desktop, setDesktop] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const change = () => setDesktop(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  return desktop;
}

/** Header badge only for states that need attention; progress lives in the canvas. */
function projectBadge(project: Project): { label: string; tone: StatusTone } | null {
  if (importPending(project)) return null;
  if (project.status === "source_ready" && project.preparation === "failed") return { label: "Transcription failed", tone: "danger" };
  if (project.status === "failed") return { label: projectLabels.failed, tone: "danger" };
  if (project.status === "source_expired") return { label: projectLabels.source_expired, tone: "warning" };
  return null;
}

function reconnectAction(project: Project, restoreFirst: boolean) {
  return (project.status === "failed" || project.status === "source_expired") && project.source.source !== "youtube" && (isOneOf(project.errorCode, driveReconnectCodes) || (restoreFirst ? project.sourceRestore : project.importRetry)?.reason === "source_access_required") && <Button asChild variant="outline" className={systemActionClass}><a href="/connections">Reconnect Google Drive</a></Button>;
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
  const reconnect = reconnectAction(project, restoreFirst);
  const progress = project.status === "importing" ? readImportProgress(project.importProgress) : null;
  const transcribing = progress?.stage === "transcribe";
  const importDetail = project.status === "queued" ? "Your video is in the queue"
    : progress?.stage === "upload" && progress.totalBytes ? `${videoSize(progress.transferredBytes)} of ${videoSize(progress.totalBytes)} uploaded`
    : transfer.detail.replace(/\.$/, "");
  const heading = restoring ? failed ? "Restoration failed" : transfer.label
    : failed ? "Video import couldn't finish"
    : importPending(project) ? transcribing ? "Transcribing your video" : "Importing your video"
    : transfer.label;
  return (
    <div ref={heightMotion} className="source-stage-motion"><section className={`source-band source-activity${ready ? " source-activity-ready" : primary ? " source-activity-main" : ""}`} aria-labelledby={ready ? undefined : "source-activity-heading"}>
      {!ready && <span className={`source-band-icon${failed ? " source-activity-error" : ""}`}>
        <Icon name={failed ? "close" : "video"} size={24} />
      </span>}
      <div className="source-activity-copy">
        {primary && restoring && <p className="source-activity-eyebrow">Restoring your source</p>}
        {!ready && <h2 ref={node => { motion.current = node; }} id="source-activity-heading" aria-live="polite">{heading}{importPending(project) && transfer.percent !== null && <span className="ml-2 inline-block rounded-xs bg-primary-tint px-1.5 align-middle font-mono text-mono font-medium text-primary">{transfer.percent}%</span>}</h2>}

        {importPending(project) && <StepTracker current={transcribing ? 1 : 0} />}
        {importPending(project) && <div className="import-transfer" data-meter="true">
          <div className="import-transfer-meter">
            {transfer.percent !== null ? <div className="import-transfer-track" role="progressbar" aria-label="Video upload"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={transfer.percent}
              aria-valuetext={`${transfer.percent}%. ${transfer.detail}`}>
              <span style={{ transform: `scaleX(${transfer.percent / 100})` }} />
            </div> : <div className="import-transfer-track progress-indeterminate" aria-hidden="true"><span /></div>}
          </div>
          <p className="import-transfer-detail">{restoring ? transfer.detail : `${importDetail} · ${transcribing ? "Safe to leave, updates live" : "Safe to leave, runs in background"}`}</p>
        </div>}
        {restoring && importPending(project) && <p>You can leave this page; restoration continues in the background. This page updates automatically.</p>}
        {failed && <p>{restoring ? (project.errorCode ? "Restoration could not finish. Check the original video and the reason below before trying again." : "Restoration could not finish. Check the original video before trying again.") : importErrorMessage(project.errorCode)}</p>}
        {project.status === "source_expired" && <p>Your stored video copy has expired. Saved transcripts and outputs follow their own expiry dates.</p>}
        {restoring && project.errorCode && <p className="state-error" role="alert">{restorationErrorMessage(project.errorCode)}</p>}
        <ImportRetry restore api={api} project={project} onRetried={onRetried} onRefresh={onRefresh} actions={restoreFirst && reconnect} />
        <ImportRetry api={api} project={project} onRetried={onRetried} onRefresh={onRefresh} actions={!restoreFirst && reconnect} />
        {(original || failed) && <div className="source-recovery-links">
          {original}
          {original && failed && <span aria-hidden="true" className="text-text-subtle">·</span>}
          {failed && <details className="source-error-details"><summary>Error details</summary><p>Error reference: {project.errorCode ?? "unknown"}</p></details>}
        </div>}
      </div>
    </section></div>
  );
}
