import { Button, tapArea } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import { indicatorClass, useActiveIndicator, useExitPresence, useReadyMotion, useSwapMotion } from "../../shared/ui/motion";
import { PageSkeleton } from "../../shared/ui/PageSkeleton";
import { LoadErrorState } from "../../shared/ui/Patterns";
import { navigate, takeImportRequest } from "../../app/navigation";
import { backdropDismiss } from "../../shared/ui/backdrop";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../../shared/ui/Icon";
import { Sheets } from "../../shared/ui/Sheets";
import { ApiError, errorMessage, isAccessDenied, type StudioApi } from "../../shared/api/client";
import { intakeAvailable, type Capabilities, type Connection } from "../account/account-response";
import {
  readProjects,
  importProgressView,
  projectFilter,
  videoDuration,
  projectCardMeta,
  readImportProgress,
  videoSize,
  type Project,
} from "./project-response";
import { ImportVideo } from "./ImportVideo";
import { deletedProjectKey } from "./DeleteProject";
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
// Figma 302:6759 covers Needs attention; the other filters follow the same shape.
const emptyFilter: Record<Exclude<Filter, "all">, readonly [string, string]> = {
  ready: ["No projects are ready yet", "Projects show up here once their transcript is ready."],
  progress: ["No projects in progress", "Nothing is importing or transcribing right now."],
  attention: ["No projects need attention", "All of your projects are ready or in progress."],
};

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
  // An in-flight POST /v1/projects keeps the dialog open: closing would hide whether the import started.
  const [submitting, setSubmitting] = useState(false);
  const [focusImport, setFocusImport] = useState(false);
  const [query, setQuery] = useState("");
  // One-shot confirmation after DeleteProject navigates here; cleared after a moment.
  const [deleted, setDeleted] = useState(() => readSessionStorage()?.getItem(deletedProjectKey) ?? null);
  useEffect(() => {
    try { readSessionStorage()?.removeItem(deletedProjectKey); } catch { /* Feedback only. */ }
    if (!deleted) return;
    const timer = setTimeout(() => setDeleted(null), 5000);
    return () => clearTimeout(timer);
  }, [deleted]);
  // The clear button outlives an emptied query until its fade/scale exit has played.
  const clearShown = useExitPresence(!!query, "control");
  const searchInput = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const filterRow = useActiveIndicator<HTMLDivElement>(filter);
  // The dialog body outlives `adding` until the close transition has played.
  const importShown = useExitPresence(adding, "overlay-exit");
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
      // First form control, whatever opened the dialog: the chosen source tab, else the first live control.
      importRegion.current?.querySelector<HTMLElement>("input:checked:not(:disabled), input:not([type=radio]):not(:disabled), a, button:not(:disabled)")?.focus();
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
    }, cause => setError(cause === null ? "" : errorMessage(cause)), () => !!known?.some(project => projectFilter(project) === "progress"));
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
  const matches = projects?.filter(project => !needle || project.source.name.toLocaleLowerCase().includes(needle)) ?? [];
  const counts = (key: Filter) => key === "all" ? matches.length : matches.filter(project => projectFilter(project) === key).length;
  const visible = filter === "all" ? matches : matches.filter(project => projectFilter(project) === filter);
  // A search that only misses in this filter offers its matches elsewhere instead of a dead end.
  const elsewhere = filter !== "all" && needle ? matches.length : 0;
  const filterLabel = filters.find(([key]) => key === filter)![1];
  // Re-enter on a filter switch or a grid/empty swap (e.g. Clear search); plain typing stays still.
  const results = useSwapMotion<HTMLDivElement>(`${filter}:${visible.length === 0}`);
  const emptyLibrary = projects?.length === 0;
  const loadFailed = !projects && !!error;
  const launcher = (className?: string) => (
    <Button
      ref={importToggle}
      className={className}
      aria-expanded={adding}
      aria-controls="project-import"
      disabled={!capabilities || (!canImport && !hasPendingImport)}
      onClick={() => { setFocusImport(true); setAdding(true); }}
    >
      <Icon name="plus" />
      {hasPendingImport ? "Check import status" : "New project"}
    </Button>
  );
  // Saved projects do not depend on account or source availability checks.
  return (
    <div ref={motion} className="project-library">
      <div className="mb-3.5 flex items-center justify-between gap-4 md:mb-6 lg:min-h-10">
        <h1 className="font-sans text-[18px] leading-6 font-semibold tracking-[-0.01em] text-ink md:text-page">Projects</h1>
        {/* Empty and failed libraries carry their own centred action (Figma 105:3122, 251:7104). */}
        {(hasPendingImport || !(emptyLibrary || loadFailed)) && launcher(hasPendingImport ? undefined : "max-lg:hidden")}
      </div>
      {deleted && <p role="status" className="mb-5 flex items-center gap-2 text-ui text-muted-foreground"><Icon name="check" className="text-success" />Project deleted · <span className="min-w-0 truncate">{deleted}</span></p>}
      {/* Inactive subscriptions already get the workspace AccessBanner; only say what it doesn't. */}
      {capabilities && !canImport && !checkingAccess && (intakeAvailable(capabilities) || capabilities.subscription.active) && (
        <InlineNoticeBanner className="mb-5">
          {intakeAvailable(capabilities)
            ? "Video importing is awaiting setup. Your existing projects remain available."
            : "Active account access is needed to import a new video."}
        </InlineNoticeBanner>
      )}
      {error && projects && (
        <InlineNoticeBanner
          tone="danger"
          className="mb-5 items-center"
          action={<Button variant="outline" size="sm" onClick={() => setAttempt(attempt + 1)}>Try again</Button>}
        >
          <span className="text-destructive">{error}</span>
        </InlineNoticeBanner>
      )}
      {loadFailed ? (
        <LoadErrorState
          inline
          icon="cloud-off"
          title="Couldn't load your projects"
          detail="Your projects are safe. Try again in a moment."
          actions={<Button variant="outline" className={cn("h-11 w-auto px-[18px] md:h-9 md:px-4 md:text-ui", tapArea)} onClick={() => setAttempt(attempt + 1)}><Icon name="rotate-cw" className="size-3.5" />Try again</Button>}
        />
      ) : !projects ? (
        <PageSkeleton kind="projects" contentOnly />
      ) : emptyLibrary ? (
        <div className="mx-auto flex max-w-[456px] flex-col items-center pt-12 pb-12 text-center md:pt-[120px]">
          <span aria-hidden="true" className="mb-[18px] grid size-[52px] place-items-center rounded-md border border-solid border-border-soft bg-subtle text-muted-foreground md:hidden">
            <Icon name="clapperboard" size={24} />
          </span>
          <span className="max-md:hidden"><Sheets compact /></span>
          <h2 className="m-0 font-display text-[24px] leading-[30px] font-normal text-ink max-md:font-sans max-md:text-heading-lg max-md:font-semibold">No projects yet</h2>
          <p className="mt-2 mb-0 text-body text-muted-foreground text-pretty">
            Pick a video from Google Drive or YouTube. Riflo drafts posts, articles, carousels and clips from it.
          </p>
          {!hasPendingImport && launcher("mt-[18px] md:mt-6")}
        </div>
      ) : projects && (
        <>
          <div className="mb-3.5 flex flex-col gap-3 md:mb-6 md:flex-row md:items-center">
            <div className="group relative md:w-[min(100%,280px)] md:shrink-0">
              <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-subtle transition-colors duration-[var(--motion-control-t)] ease-[var(--ease-hover)] group-focus-within:text-ink motion-reduce:transition-none md:left-[15px] md:size-3.5" />
              <Input
                ref={searchInput}
                type="search"
                aria-label="Search projects"
                placeholder="Search projects"
                value={query}
                onChange={event => setQuery(event.target.value)}
                className="h-10 rounded-md border-border pr-10 pl-9 shadow-none placeholder:text-text-subtle md:h-[38px] md:rounded-full md:pl-[37px] md:text-ui [&::-webkit-search-cancel-button]:appearance-none"
              />
              {clearShown && (
                <button
                  type="button"
                  aria-label="Clear search"
                  aria-hidden={!query || undefined}
                  tabIndex={query ? undefined : -1}
                  data-open={!!query}
                  className={cn(
                    tapArea, // first: its `relative` must not override `absolute`
                    "absolute top-1/2 right-1 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-sm border-0 md:rounded-full bg-transparent p-0 text-muted-foreground outline-none transition-[color,background-color,opacity,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] hover:bg-subtle hover:text-ink focus-visible:ring-2 focus-visible:ring-ring motion-safe:active:scale-[var(--press-scale)] motion-reduce:transition-none",
                    "starting:scale-[.85] starting:opacity-0 data-[open=false]:pointer-events-none data-[open=false]:scale-[.85] data-[open=false]:opacity-0",
                  )}
                  // Keep focus (and its ring) on the input through a pointer press.
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => { setQuery(""); searchInput.current?.focus(); }}
                >
                  <Icon name="close" size={14} />
                </button>
              )}
            </div>
            <div ref={filterRow} role="group" aria-label="Filter by status" className="relative isolate -mx-1 -my-[5px] flex gap-1.5 overflow-x-auto px-1 py-[7px] md:m-0 md:gap-0.5 md:overflow-visible md:rounded-full md:bg-subtle md:p-[3px]">
              <span aria-hidden="true" data-indicator className={cn(indicatorClass, "rounded-full bg-ink md:bg-surface md:shadow-[0_1px_3px_var(--orbit-soft)]")} />
              {filters.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  className={cn(
                    "h-7 shrink-0 cursor-pointer rounded-full border border-solid border-transparent bg-transparent px-[11px] font-[inherit] text-label font-medium whitespace-nowrap outline-none transition-[color,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] focus-visible:ring-2 focus-visible:ring-ring motion-safe:active:scale-[var(--press-scale)] motion-reduce:transition-none md:px-3",
                    tapArea,
                    // Mobile: separate pills whose surface sits behind the sliding indicator (-z), so the glide is never covered.
                    // Desktop/tablet: segmented track (Figma Projects).
                    "max-md:before:absolute max-md:before:-inset-px max-md:before:-z-10 max-md:before:rounded-full max-md:before:border max-md:before:border-solid max-md:before:border-border-soft max-md:before:bg-surface max-md:before:transition-[opacity,border-color] max-md:before:duration-[var(--motion-control-t)] max-md:before:ease-[var(--ease-hover)] max-md:before:content-['']",
                    filter === key ? "text-paper max-md:before:opacity-0 md:text-ink" : "text-muted-foreground hover:text-ink max-md:hover:before:border-border-hover",
                  )}
                >
                  {label}
                  {projects.length > 0 && counts(key) > 0 && <span className={cn("ml-1.5 font-mono text-mono slashed-zero tabular-nums", filter === key ? "opacity-70" : "text-text-subtle")}>{counts(key)}</span>}
                </button>
              ))}
            </div>
          </div>
          <div ref={results}>
          {visible.length === 0 ? (
            <div className="flex flex-col items-center px-4 pt-12 pb-12 text-center md:pt-[120px]" role="status">
              <span aria-hidden="true" className="mb-[18px] grid size-[52px] place-items-center rounded-md border border-solid border-border-soft bg-subtle text-muted-foreground md:size-16 md:border-0 md:bg-transparent">
                {needle ? <Icon name="search-x" size={24} className="md:size-11" /> : <>
                  {/* Green check only where an empty list is good news. */}
                  {filter === "attention" ? <Icon name="circle-check" size={24} className="text-success md:hidden" /> : <Icon name={filter === "ready" ? "folder-check" : "clapperboard"} size={24} className="md:hidden" />}
                  <Icon name="folder-check" size={44} className="max-md:hidden" />
                </>}
              </span>
              <h2 className="m-0 text-heading-lg font-semibold text-ink">{elsewhere ? `No results in ${filterLabel}` : needle ? "No results found" : emptyFilter[filter as Exclude<Filter, "all">][0]}</h2>
              <p className="mt-1.5 mb-0 max-w-[480px] text-body text-muted-foreground text-pretty">
                {elsewhere ? `No projects in ${filterLabel} match "${query.trim()}".` : needle ? `No projects match "${query.trim()}". Try another term or clear search.` : emptyFilter[filter as Exclude<Filter, "all">][1]}
              </p>
              <Button variant="outline" className="mt-[22px] md:rounded-sm" onClick={() => needle && !elsewhere ? setQuery("") : setFilter("all")}>
                {elsewhere ? `Show ${elsewhere} in All projects` : needle ? "Clear search" : "Show all projects"}
              </Button>
            </div>
          ) : (
            <ul aria-label="All projects" className="project-grid m-0 grid list-none grid-cols-1 gap-2.5 p-0 md:grid-cols-2 md:gap-4 lg:grid-cols-3 lg:gap-6 xl:in-[.workspace:has(>.sidebar[data-collapsed])]:grid-cols-4">
              {visible.map(project => <li key={project.id} className="min-w-0"><ProjectCard api={api} project={project} /></li>)}
            </ul>
          )}
          </div>
        </>
      )}
      <dialog
        ref={dialog}
        className="import-dialog fixed inset-0 z-40 m-auto max-h-[calc(100svh-48px)] w-[560px] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-xl border border-solid border-border bg-surface p-0 text-ink shadow-[var(--shadow-dialog)] dark:shadow-none backdrop:bg-[var(--scrim)] open:flex max-md:mb-0 max-md:max-h-[90svh] max-md:w-full max-md:max-w-none max-md:rounded-none max-md:rounded-t-sheet max-md:border-x-0 max-md:border-b-0"
        aria-labelledby="import-title"
        onClose={() => { if (ownCloses.current) ownCloses.current--; else setAdding(false); }}
        onCancel={event => { if (submitting) event.preventDefault(); }}
        {...backdropDismiss(event => {
          if (submitting) return;
          // Only a press on the backdrop (outside the panel box) dismisses.
          const box = event.currentTarget.getBoundingClientRect();
          if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) setAdding(false);
        })}
      >
        {importShown && (
          <>
            <span aria-hidden="true" className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-border md:hidden" />
            <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4 pb-3 md:px-6 md:pt-5 md:pb-4">
              <h2 id="import-title" className="text-heading-md font-semibold text-ink">New project</h2>
              <Button variant="ghost" size="icon-sm" className="size-7" aria-label="Close" disabled={submitting} onClick={() => setAdding(false)}>
                <Icon name="close" />
              </Button>
            </div>
            {capabilities ? (
              <ImportVideo
                api={api}
                containerRef={importRegion}
                onDriveRecoveryChange={onDriveRecoveryChange}
                onPicking={onPicking}
                onSubmittingChange={setSubmitting}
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

// Copper marks Transcribing and blue marks Importing, so ready posters stay calm.
const posterTones = ["navy", "green"] as const;
// Figma waveform heights in tenths of the 10px desktop em (6px bars, 8px gaps, up to 56px).
const bars = [1.8, 3.2, 5.6, 4.3, 2.8, 5, 3.4, 2.4, 1.6];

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
        ? { label: "Transcribing", tone: "neutral", poster: "copper" }
        : { label: view.percent !== null ? `Importing · ${view.percent}%` : view.label, tone: "primary", poster: "blue" };
    default:
      return { label: view.label, tone: "neutral", poster: "muted" };
  }
}

// Object URLs per signed-in api, kept across filter switches and remounts so posters never refetch or flicker.
// ponytail: FIFO cap of 100 (≤256 KB each); switch to LRU if libraries routinely outgrow it.
const thumbnails = new WeakMap<StudioApi, Map<string, string | null | Promise<string | null>>>();
function loadThumbnail(api: StudioApi, path: string) {
  let cache = thumbnails.get(api);
  if (!cache) thumbnails.set(api, cache = new Map());
  const hit = cache.get(path);
  if (hit !== undefined) return hit;
  const pending = api.blob(path, "image/jpeg").then(
    blob => URL.createObjectURL(blob),
    // A missing poster stays missing for this version; other failures retry on the next mount.
    cause => { if (!(cause instanceof ApiError && cause.status === 404)) cache.delete(path); return null; },
  ).then(url => {
    if (cache.get(path) === pending) cache.set(path, url);
    return url;
  });
  cache.set(path, pending);
  for (const [key, value] of cache) {
    if (cache.size <= 100) break;
    cache.delete(key);
    if (typeof value === "string") URL.revokeObjectURL(value);
  }
  return pending;
}

function useThumbnail(api: StudioApi, path: string | null) {
  const cached = path ? thumbnails.get(api)?.get(path) : null;
  const [url, setUrl] = useState(typeof cached === "string" ? cached : null);
  useEffect(() => {
    if (!path) return setUrl(null);
    let live = true;
    void Promise.resolve(loadThumbnail(api, path)).then(next => { if (live) setUrl(next); });
    return () => { live = false; };
  }, [api, path]);
  // Already-decoded posters appear at once; fresh ones fade in after they load.
  return [url, typeof cached === "string"] as const;
}

function ProjectCard({ api, project }: { api: StudioApi; project: Project }) {
  const [thumbnail, instant] = useThumbnail(api, project.thumbnailPath);
  const [thumbnailLoaded, setThumbnailLoaded] = useState(instant);
  const status = cardStatus(project);
  const failed = status?.tone === "danger";
  const percent = project.status === "importing" ? importProgressView(project).percent : null;
  // Ready projects get a stable per-project tint so the grid does not read as one colour.
  const poster = status?.poster ?? posterTones[[...project.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % posterTones.length];
  const progress = project.status === "importing" ? readImportProgress(project.importProgress) : null;
  const pending = projectFilter(project) === "progress";
  // In-progress cards show live progress instead of drafts and date.
  const meta = !pending ? projectCardMeta(project)
    : progress?.totalBytes ? `${videoSize(progress.transferredBytes)} of ${videoSize(progress.totalBytes)}` : (({ detail, label }) => detail || label)(importProgressView(project));
  const badge = status && <StatusBadge tone={status.tone} className="h-[18px] border-0 px-1.5">{status.label}</StatusBadge>;
  const darkPoster = status?.poster === "blue" || status?.poster === "copper";
  const posterBadge = status && (darkPoster
    ? <span className="poster-chip inline-flex h-[22px] items-center gap-1.5 rounded-full pr-2.5 pl-[9px] text-caption font-medium whitespace-nowrap"><span aria-hidden="true" className="size-1.5 rounded-full bg-[color-mix(in_srgb,var(--primary)_55%,white)]" />{status.label}</span>
    : <StatusBadge tone={status.tone} className={cn("h-[22px] gap-1.5 rounded-full bg-surface pr-2.5 pl-[9px]", project.status === "source_expired" && "border-border-soft")}><span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{status.label}</StatusBadge>);
  return (
    <a
      href={`/projects/${project.id}`}
      className={cn(
        "group flex h-full gap-3 rounded-md border border-solid bg-surface py-2.5 pr-3 pl-2.5 text-ink no-underline transition-[border-color,box-shadow,scale,background-color] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] hover:shadow-[var(--elev-2)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-[0.99] motion-reduce:active:scale-100 md:flex-col md:gap-0 md:overflow-hidden md:rounded-[12px] md:p-0",
        failed ? "border-destructive-border hover:border-destructive" : "border-border-soft hover:border-border-hover",
      )}
    >
      <span data-tone={poster} className="poster relative grid h-[60px] w-24 shrink-0 place-items-center overflow-hidden rounded-sm text-[4.4px] md:h-[184px] md:w-full md:rounded-none md:text-[10px]">
        {failed ? (
          <Icon name="circle-alert" size={18} className="md:size-7" />
        ) : (
          <span aria-hidden="true" className="flex items-center gap-[0.8em] transition-[scale] duration-[var(--motion-content-t)] ease-[var(--ease-out)] group-hover:scale-[1.03] motion-reduce:transition-none">
            {bars.map((height, index) => <i key={index} className="block w-[0.6em] rounded-full bg-current" style={{ height: `${height}em` }} />)}
          </span>
        )}
        {thumbnail && (
          <img
            src={thumbnail}
            alt=""
            onLoad={() => setThumbnailLoaded(true)}
            className={cn(
              "absolute inset-0 size-full object-cover transition-[opacity,scale] duration-[var(--motion-content-t)] ease-[var(--ease-out)] group-hover:scale-[1.03] motion-reduce:transition-none",
              thumbnailLoaded ? "opacity-100" : "opacity-0",
            )}
          />
        )}
        {posterBadge && <span className="absolute top-2.5 left-2.5 flex max-md:hidden">{posterBadge}</span>}
        {project.source.durationSeconds !== null && (
          <span className="poster-chip absolute right-1 bottom-1 rounded-xs px-1 font-mono text-mono slashed-zero tabular-nums md:right-2 md:bottom-2.5 md:rounded-[5px] md:px-[7px] md:py-[3px] md:text-caption md:font-medium md:tracking-normal">
            {videoDuration(project.source.durationSeconds)}
          </span>
        )}
        {percent !== null && (
          <span className="poster-progress absolute inset-x-0 bottom-0 h-[3px] md:h-1">
            <span className="block h-full bg-primary transition-[width] duration-[var(--motion-content-t)] ease-[var(--ease-in-out)] motion-reduce:transition-none" style={{ width: `${percent}%` }} />
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-1 md:justify-between md:gap-2.5 md:px-4 md:py-3.5">
        {badge && <span className="flex md:hidden">{badge}</span>}
        <strong title={project.source.name} className="truncate text-body-sm font-medium md:line-clamp-2 md:h-10 md:text-body md:leading-5 md:font-semibold md:whitespace-normal">{project.source.name}</strong>
        <span className={cn("truncate text-label md:text-[12.5px] md:leading-[18px]", projectFilter(project) === "attention" && "max-md:line-clamp-2 max-md:whitespace-normal", failed ? "text-destructive" : "text-muted-foreground")}>
          {meta}
        </span>
      </span>
    </a>
  );
}
