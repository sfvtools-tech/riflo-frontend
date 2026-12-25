import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import { useReadyMotion } from "../../shared/ui/motion";
import { PageSkeleton } from "../../shared/ui/PageSkeleton";
import { navigate, takeImportRequest } from "../../app/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../../shared/ui/Icon";
import { Sheets } from "../../shared/ui/Sheets";
import { errorMessage, isAccessDenied, type StudioApi } from "../../shared/api/client";
import { formatDate } from "../../shared/lib/format";
import { intakeAvailable, type Capabilities, type Connection } from "../account/account-response";
import {
  importPending,
  readProjects,
  importProgressView,
  projectFilter,
  videoDuration,
  sourceLabel,
  readImportProgress,
  videoSize,
  type Project,
} from "./project-response";
import { ImportVideo } from "./ImportVideo";
import { useSession } from "../../shared/auth/session";
import { observeOperation } from "./observe-operation";
import { pendingImport, readSessionStorage } from "./pending-import";

type Filter = "all" | NonNullable<ReturnType<typeof projectFilter>>;
const filters: readonly (readonly [Filter, string])[] = [
  ["all", "All"],
  ["ready", "Ready"],
  ["progress", "In progress"],
  ["attention", "Needs attention"],
];

export function ProjectLibrary({
  api,
  capabilities,
  connection,
  onAccessChange,
  onConnectionRefresh,
  checkingAccess = false,
  checkingConnection = false,
  connectionError = "",
  onDriveRecoveryChange,
}: {
  api: StudioApi;
  capabilities: Capabilities | null;
  connection: Connection | null;
  onAccessChange: () => void;
  onConnectionRefresh: () => void;
  checkingAccess?: boolean;
  checkingConnection?: boolean;
  connectionError?: string;
  onDriveRecoveryChange: (open: boolean) => void;
}) {
  const { user } = useSession();
  const [hasPendingImport, setHasPendingImport] = useState(
    () => !!user && pendingImport(readSessionStorage(), user.uid).read() !== null,
  );
  const [projects, setProjects] = useState<Project[] | null>(() => api.snapshot("/v1/projects", readProjects));
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState(false);
  const [focusImport, setFocusImport] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const importToggle = useRef<HTMLButtonElement>(null);
  const importRegion = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  // close() calls we make ourselves (Picker hand-off) must not end the import.
  const ownCloses = useRef(0);
  useEffect(() => {
    setHasPendingImport(!!user && pendingImport(readSessionStorage(), user.uid).read() !== null);
  }, [user, adding]);
  useEffect(() => {
    const open = () => { if (takeImportRequest()) { setFocusImport(true); setAdding(true); } };
    open();
    window.addEventListener("riflo:import", open);
    return () => window.removeEventListener("riflo:import", open);
  }, []);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (adding && !node.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      node.showModal();
    }
    if (!adding && node.open) {
      ownCloses.current++;
      node.close();
    }
    if (!adding && opener.current) {
      // Hand focus back to whichever launcher opened the dialog (page button or shell "New").
      const target = opener.current.isConnected && opener.current.offsetParent ? opener.current : importToggle.current;
      opener.current = null;
      target?.focus();
    }
  }, [adding]);
  useEffect(() => {
    if (focusImport && adding) {
      importRegion.current?.querySelector<HTMLElement>("input:not(:disabled), a, button:not(:disabled)")?.focus();
      setFocusImport(false);
    }
  }, [focusImport, adding]);
  useEffect(() => {
    let known = projects;
    return observeOperation(api, async signal => {
      try {
        const list = readProjects(await api("/v1/projects", signal));
        signal.throwIfAborted();
        known = list;
        setProjects(list);
        return null;
      } catch (cause) {
        if (!signal.aborted && isAccessDenied(cause)) setProjects(null);
        throw cause;
      }
    }, cause => setError(cause === null ? "" : errorMessage(cause)), () => !!known?.some(importPending));
  }, [api, attempt]);
  const motion = useReadyMotion(projects !== null);
  const canImport =
    !!capabilities && !checkingAccess && intakeAvailable(capabilities) &&
    capabilities.services?.intake.configured === true;
  // Google Picker renders outside the dialog; a modal dialog would make it inert.
  function onPicking(picking: boolean) {
    const node = dialog.current;
    if (!node?.open) return;
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ownCloses.current++;
    node.close();
    if (picking) node.show(); else node.showModal();
    focused?.focus();
  }
  const needle = query.trim().toLocaleLowerCase();
  const visible = projects?.filter(project =>
    (filter === "all" || projectFilter(project) === filter) &&
    (!needle || project.source.name.toLocaleLowerCase().includes(needle)),
  ) ?? [];
  // Saved projects do not depend on account or source availability checks.
  return (
    <div ref={motion} className="project-library">
      <div className="mb-5 flex min-h-10 items-center justify-between gap-4 md:mb-6">
        <h1 className="font-sans text-page font-semibold text-ink">Projects</h1>
        <Button
          ref={importToggle}
          className={hasPendingImport ? undefined : "max-lg:hidden"}
          aria-expanded={adding}
          aria-controls="project-import"
          disabled={!capabilities || (!canImport && !hasPendingImport)}
          onClick={event => { setFocusImport(event.detail === 0); setAdding(true); }}
        >
          <Icon name="plus" />
          {hasPendingImport ? "Check import status" : "New project"}
        </Button>
      </div>
      {capabilities && !canImport && !checkingAccess && (
        <InlineNoticeBanner className="mb-5">
          {intakeAvailable(capabilities)
            ? "Video importing is awaiting setup. Your existing projects remain available."
            : "Active account access is needed to import a new video."}
        </InlineNoticeBanner>
      )}
      {error && (
        <InlineNoticeBanner
          tone="danger"
          className="mb-5 items-center"
          action={<Button variant="outline" size="sm" onClick={() => setAttempt(attempt + 1)}>Try again</Button>}
        >
          <span className="text-destructive">{error}</span>
        </InlineNoticeBanner>
      )}
      {!projects && !error ? (
        <PageSkeleton kind="projects" contentOnly />
      ) : projects?.length === 0 ? (
        <div className="mx-auto flex max-w-[420px] flex-col items-center pt-[12vh] pb-12 text-center">
          <span aria-hidden="true" className="mb-5 grid size-12 place-items-center rounded-md bg-subtle text-muted-foreground md:hidden">
            <Icon name="clapperboard" size={22} />
          </span>
          <span className="max-md:hidden"><Sheets compact /></span>
          <h2 className="font-display text-heading-lg font-normal text-ink max-md:font-sans max-md:font-semibold">No projects yet</h2>
          <p className="mt-2 text-body-sm text-muted-foreground text-pretty">
            Pick a video from Google Drive or YouTube. Riflo drafts posts, articles, carousels and clips from it.
          </p>
          {canImport && (
            <Button className="mt-5" onClick={event => { setFocusImport(event.detail === 0); setAdding(true); }}>
              <Icon name="plus" />New project
            </Button>
          )}
        </div>
      ) : projects && (
        <>
          <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative md:w-[min(100%,360px)] md:shrink-0">
              <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-subtle" />
              <Input
                type="search"
                aria-label="Search projects"
                placeholder="Search projects"
                value={query}
                onChange={event => setQuery(event.target.value)}
                className="h-10 rounded-md border-border pr-10 pl-9 shadow-none md:h-9 md:rounded-full [&::-webkit-search-cancel-button]:appearance-none"
              />
              {query && (
                <Button variant="ghost" size="icon-sm" aria-label="Clear search" className="absolute top-1/2 right-1 -translate-y-1/2" onClick={() => setQuery("")}>
                  <Icon name="close" size={14} />
                </Button>
              )}
            </div>
            <div role="group" aria-label="Filter by status" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 py-0.5 md:mx-0 md:gap-0.5 md:rounded-full md:bg-subtle md:p-1">
              {filters.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  className={cn(
                    "h-8 shrink-0 cursor-pointer rounded-full border border-solid px-3 font-[inherit] text-ui whitespace-nowrap outline-none transition-colors duration-[var(--motion-control)] ease-[var(--ease)] focus-visible:ring-2 focus-visible:ring-ring md:h-7 md:border-transparent md:text-label",
                    // Mobile: separate pills; desktop/tablet: segmented track (Figma Projects).
                    filter === key ? "border-ink bg-ink font-medium text-paper md:bg-surface md:text-ink md:shadow-[var(--elev-1)]" : "border-border bg-surface text-muted-foreground hover:border-border-hover hover:text-ink md:bg-transparent",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {visible.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-16 text-center" role="status">
              <h2 className="text-heading-md font-semibold text-ink">No matching projects</h2>
              <p className="text-body-sm text-muted-foreground">
                {needle ? `Nothing matches "${query.trim()}".` : `No projects are ${filters.find(([key]) => key === filter)![1].toLowerCase()} right now.`}
              </p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => needle ? setQuery("") : setFilter("all")}>
                {needle ? "Clear search" : "Reset filter"}
              </Button>
            </div>
          ) : (
            <ul aria-label="All projects" className="m-0 grid list-none grid-cols-1 gap-2.5 p-0 md:grid-cols-2 md:gap-4 lg:grid-cols-3 lg:gap-5">
              {visible.map(project => <li key={project.id} className="min-w-0"><ProjectCard project={project} /></li>)}
            </ul>
          )}
        </>
      )}
      <dialog
        ref={dialog}
        className="import-dialog fixed inset-0 z-40 m-auto max-h-[calc(100svh-48px)] w-[560px] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-xl border border-solid border-border bg-surface p-0 text-ink shadow-[var(--shadow)] backdrop:bg-[var(--scrim)] open:flex max-sm:mb-0 max-sm:max-h-[90svh] max-sm:w-full max-sm:max-w-none max-sm:rounded-none max-sm:rounded-t-sheet max-sm:border-x-0 max-sm:border-b-0"
        aria-labelledby="import-title"
        onClose={() => { if (ownCloses.current) ownCloses.current--; else setAdding(false); }}
        onClick={event => {
          // Only a click on the backdrop (outside the panel box) dismisses.
          const box = event.currentTarget.getBoundingClientRect();
          if (event.target === event.currentTarget && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) setAdding(false);
        }}
      >
        {adding && (
          <>
            <span aria-hidden="true" className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-border-hover sm:hidden" />
            <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4 pb-3 sm:pt-5">
              <h2 id="import-title" className="text-heading-md font-semibold text-ink">New project</h2>
              <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={() => setAdding(false)}>
                <Icon name="close" />
              </Button>
            </div>
            {capabilities ? (
              <ImportVideo
                api={api}
                containerRef={importRegion}
                onDriveRecoveryChange={onDriveRecoveryChange}
                onPicking={onPicking}
                onCancel={() => setAdding(false)}
                capabilities={capabilities}
                checkingAccess={checkingAccess}
                checkingConnection={checkingConnection}
                connectionError={connectionError}
                connection={connection}
                onAccessChange={onAccessChange}
                onConnectionRefresh={onConnectionRefresh}
                onComplete={(projectId) => {
                  navigate(`/projects/${projectId}`);
                }}
              />
            ) : (
              <section ref={importRegion} id="project-import" className="px-5 pb-5" aria-label="Import a video">
                <InlineNoticeBanner>Checking import availability...</InlineNoticeBanner>
              </section>
            )}
          </>
        )}
      </dialog>
    </div>
  );
}

const posterTones = ["blue", "copper", "green"] as const;
const bars = [1, 1.8, 1.2, 2.6, 1.6, 3.2, 2.2, 2.8, 1.4, 2, 1];

function cardStatus(project: Project): { label: string; tone: StatusTone; poster: string } | null {
  const view = importProgressView(project);
  switch (projectFilter(project)) {
    case "ready":
      return null;
    case "attention":
      return project.status === "source_expired"
        ? { label: view.label, tone: "warning", poster: "muted" }
        : { label: view.label, tone: "danger", poster: "danger" };
    case "progress":
      return project.status === "source_ready"
        ? { label: "Transcribing", tone: "primary", poster: "copper" }
        : { label: view.percent !== null ? `Importing · ${view.percent}%` : view.label, tone: "primary", poster: "blue" };
    default:
      return { label: view.label, tone: "neutral", poster: "muted" };
  }
}

function ProjectCard({ project }: { project: Project }) {
  const status = cardStatus(project);
  const failed = status?.tone === "danger";
  const percent = project.status === "importing" ? importProgressView(project).percent : null;
  // Ready projects get a stable per-project tint so the grid does not read as one colour.
  const poster = status?.poster ?? posterTones[[...project.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % posterTones.length];
  const progress = project.status === "importing" ? readImportProgress(project.importProgress) : null;
  const pending = projectFilter(project) === "progress";
  const next = project.status === "failed" ? "Open to try again" : project.status === "source_expired" ? "Restore video for clips" : formatDate(project.createdAt);
  // In-progress cards show live progress instead of the source and date.
  const meta = !pending ? `${sourceLabel(project.source)} · ${next}`
    : progress?.totalBytes ? `${videoSize(progress.transferredBytes)} of ${videoSize(progress.totalBytes)}` : importProgressView(project).label;
  const badge = status && <StatusBadge tone={status.tone}>{status.label}</StatusBadge>;
  const darkPoster = status?.poster === "blue" || status?.poster === "copper";
  const posterBadge = status && (darkPoster
    ? <span className="poster-chip inline-flex h-5 items-center gap-1.5 rounded-full px-2 text-caption font-medium whitespace-nowrap"><span aria-hidden="true" className="size-1.5 rounded-full bg-[color-mix(in_srgb,var(--primary)_55%,white)]" />{status.label}</span>
    : <StatusBadge tone={status.tone} className="gap-1.5 rounded-full bg-surface"><span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{status.label}</StatusBadge>);
  return (
    <a
      href={`/projects/${project.id}`}
      className={cn(
        "group flex h-full gap-3 rounded-md border border-solid bg-surface p-3 text-ink no-underline shadow-[var(--elev-1)] transition-[border-color,box-shadow] duration-[var(--motion-control)] ease-[var(--ease)] hover:shadow-[var(--elev-2)] md:flex-col md:gap-0 md:overflow-hidden md:rounded-lg md:p-0",
        failed ? "border-destructive-border" : "border-border hover:border-border-hover",
      )}
    >
      <span data-tone={poster} className="poster relative grid h-[60px] w-24 shrink-0 place-items-center overflow-hidden rounded-sm text-[6px] md:aspect-video md:h-auto md:w-full md:rounded-none md:text-[11px]">
        {failed ? (
          <Icon name="circle-alert" size={20} />
        ) : (
          <span aria-hidden="true" className="flex items-center gap-[0.45em]">
            {bars.map((height, index) => <i key={index} className="block w-[0.28em] min-w-0.5 rounded-full bg-current" style={{ height: `${height}em` }} />)}
          </span>
        )}
        {posterBadge && <span className="absolute top-2.5 left-2.5 max-md:hidden">{posterBadge}</span>}
        {project.source.durationSeconds !== null && (
          <span className="poster-chip absolute right-1 bottom-1 rounded-xs px-1 font-mono text-mono slashed-zero tabular-nums md:right-2 md:bottom-2 md:px-1.5">
            {videoDuration(project.source.durationSeconds)}
          </span>
        )}
        {percent !== null && (
          <span className="poster-progress absolute inset-x-0 bottom-0 h-[3px]">
            <span className="block h-full bg-primary" style={{ width: `${percent}%` }} />
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-1 md:justify-start md:px-3.5 md:pt-3 md:pb-3.5">
        {badge && <span className="md:hidden">{badge}</span>}
        <strong className="truncate text-body-sm font-medium md:line-clamp-2 md:text-body md:whitespace-normal">{project.source.name}</strong>
        <span className={cn("truncate text-label", failed ? "text-destructive" : "text-muted-foreground")}>
          {meta}
        </span>
      </span>
    </a>
  );
}
