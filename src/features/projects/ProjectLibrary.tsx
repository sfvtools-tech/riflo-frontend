import { Button } from "@/components/ui/button";
import { useHeightMotion, useReadyMotion } from "../../shared/ui/motion";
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
  projectLabels,
  videoDuration,
  sourceLabel,
  type Project,
} from "./project-response";
import { ImportVideo } from "./ImportVideo";
import { useSession } from "../../shared/auth/session";
import { observeOperation } from "./observe-operation";
import { pendingImport, readSessionStorage } from "./pending-import";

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
  const importToggle = useRef<HTMLButtonElement>(null);
  const importRegion = useRef<HTMLElement>(null);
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
  const importMotion = useHeightMotion(capabilities !== null);
  const canImport =
    !!capabilities && !checkingAccess && intakeAvailable(capabilities) &&
    capabilities.services?.intake.configured === true;
  // Saved projects do not depend on account or source availability checks.
  return (
    <div ref={motion} className={adding ? "project-library import-open" : "project-library"} onKeyDown={event => {
      if (adding && event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        setAdding(false);
        importToggle.current?.focus();
      }
    }}>
      <div className="library-heading">
        <div className="library-heading-copy">
          <h1>{adding ? "Import a video" : "All projects"}</h1>
          <p>{adding ? "Bring your original from Google Drive or YouTube" : "Your videos and everything you create from them"}</p>
        </div>
        <Button
          ref={importToggle}
          variant={adding ? "outline" : "default"}
          className={hasPendingImport ? "library-pending max-[360px]:px-2 max-[360px]:has-[>svg]:px-2" : "max-[360px]:px-2 max-[360px]:has-[>svg]:px-2"}
          aria-expanded={adding}
          aria-controls="project-import"
          disabled={!adding && (!capabilities || (!canImport && !hasPendingImport))}
          onClick={event => { setFocusImport(!adding && event.detail === 0); setAdding(!adding); }}
        >
          <Icon name={adding ? "close" : "plus"} size={16} />
          {adding ? "Close import" : hasPendingImport ? "Check import status" : "Import a video"}
        </Button>
      </div>
      {capabilities && !canImport && !checkingAccess && (
        <p className="inline-notice">
          {intakeAvailable(capabilities)
            ? "Video importing is awaiting setup. Your existing projects remain available."
            : "Active account access is needed to import a new video."}
        </p>
      )}
      <div ref={importMotion} className="import-region"><div className="import-region-content">
      {adding && (capabilities ? (
        <ImportVideo
          api={api}
          containerRef={importRegion}
          onDriveRecoveryChange={onDriveRecoveryChange}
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
        <section ref={importRegion} id="project-import" className="import-sheet" aria-label="Import a video" role="status">
          <p className="inline-notice">Checking import availability…</p>
        </section>
      ))}
      </div></div>
      {error && (
        <div className="inline-notice library-error" role="alert">
          <p>{error}</p>
          <Button variant="outline" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </Button>
        </div>
      )}
      {!projects && !error ? (
        <PageSkeleton kind="projects" contentOnly />
      ) : projects?.length === 0 ? (!adding && (
        <div className="empty-panel">
          <Sheets compact />
          <h2>No projects yet</h2>
          <p>
            Import one video from Google Drive or YouTube, then create posts,
            articles and clips from it
          </p>
          {canImport && (
            <Button
              onClick={(event) => { setFocusImport(event.detail === 0); setAdding(true); }}
            >
              Import a video
            </Button>
          )}
        </div>
      )) : (
        projects && (
          <section className="project-ledger library-ledger" aria-label="All projects">
            <div className="library-columns" aria-hidden="true">
              <span>Name</span><span>Source</span><span>Duration</span><span>Added</span>
            </div>
            <ul className="library-list">
              {projects.map((project) => {
                // Only a project that still needs something shows a status.
                const status = importProgressView(project).label;
                const failed = project.status === "failed" || project.preparation === "failed";
                return (
                <li key={project.id}>
                  <a className="project-row library-row" href={`/projects/${project.id}`}>
                    <span className="library-name">
                      <strong>{project.source.name}</strong>
                      {status !== projectLabels.source_ready && <span className={failed ? "library-status state-error" : "library-status"}>{status}</span>}
                    </span>
                    <span>{sourceLabel(project.source)}</span>
                    <span className="library-figure">{videoDuration(project.source.durationSeconds)}</span>
                    <span className="library-figure">{formatDate(project.createdAt)}</span>
                  </a>
                </li>
                );
              })}
            </ul>
          </section>
        )
      )}
    </div>
  );
}
