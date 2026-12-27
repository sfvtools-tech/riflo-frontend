import { createId } from "../../shared/lib/id";
import { Button } from "@/components/ui/button";
import { systemActionClass } from "../../shared/ui/Patterns";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, errorMessage, isAbortError, type StudioApi, type RetryAllowance } from "../../shared/api/client";
import { pluralize } from "../../shared/lib/format";
import { useSession } from "../../shared/auth/session";
import { type Project } from "./project-response";
import { canReleaseSubmission, submitProjectCommand } from "./submission-response";
import { confirmDiscardPending } from "../../app/navigation";
import { sourceAllowanceSummary } from "../account/usage-response";
import { pendingRetry, readSessionStorage } from "./pending-retry";
import { retentionRefreshDelay } from "./retention";

export function ImportRetry({ api, project, onRetried, onRefresh, restore = false, actions }: {
  api: StudioApi; project: Project; restore?: boolean; onRetried: (project: Project) => void; onRefresh: () => void;
  /** Secondary recovery action shown beside the retry button. */
  actions?: ReactNode;
}) {
  const { user } = useSession();
  const pending = useMemo(() => pendingRetry(readSessionStorage(), user!.uid, project.id, restore ? "restoration" : "import"), [user, project.id, restore]);
  const [request, setRequest] = useState(() => pending.read());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; quota: boolean; noImport: boolean; allowance: RetryAllowance | null } | null>(null);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const operation = useRef<AbortController | null>(null);
  const refreshedExpiredDeadline = useRef<number | null>(null);
  useEffect(() => () => operation.current?.abort(), []);
  const availability = restore ? project.sourceRestore : project.importRetry;
  const endpoint = `/v1/projects/${project.id}/${restore ? "restore-source" : "retry-import"}`;
  const serverDeadline = availability?.reason === "retry_cooldown" ? Date.parse(availability.availableAt ?? "") || 0 : 0;
  const deadline = Math.max(retryAt ?? 0, serverDeadline);
  const deadlineIso = deadline > 0 ? new Date(deadline).toISOString() : null;
  useEffect(() => {
    if (serverDeadline <= 0 || refreshedExpiredDeadline.current !== serverDeadline) {
      refreshedExpiredDeadline.current = null;
    }
    const now = Date.now();
    const remaining = retentionRefreshDelay([deadlineIso], now);
    if (remaining === null) {
      if (retryAt !== null) {
        if (serverDeadline > 0 && serverDeadline <= now) refreshedExpiredDeadline.current = serverDeadline;
        setRetryAt(null);
        onRefresh();
      } else if (serverDeadline > 0 && serverDeadline <= now && refreshedExpiredDeadline.current !== serverDeadline) {
        refreshedExpiredDeadline.current = serverDeadline;
        onRefresh();
      }
      return;
    }
    const timer = setTimeout(() => {
      if (Date.now() >= deadline) {
        if (serverDeadline > 0 && serverDeadline <= Date.now()) refreshedExpiredDeadline.current = serverDeadline;
        setRetryAt(null);
        onRefresh();
      }
      setTick(value => value + 1);
    }, Math.min(remaining, remaining <= 60_000 ? 1_000 : 60_000));
    return () => clearTimeout(timer);
  }, [serverDeadline, deadline, deadlineIso, retryAt, tick, onRefresh]);
  useEffect(() => {
    if (deadline <= 0) return;
    const visible = () => { if (!document.hidden) setTick(value => value + 1); };
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, [deadline]);
  async function retry() {
    if (operation.current && !operation.current.signal.aborted) { return; }
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError(null);
    const hadPending = pending.read() !== null;
    const key = request ?? pending.read() ?? createId();
    try {
      try {
        pending.save(key);
      } catch {
        setError({
          message: "We could not save your request in this browser. Free up browser storage, then try again.",
          quota: false,
          noImport: false,
          allowance: null,
        });
        return;
      }
      setRequest(key);
      await submitProjectCommand(
        api,
        endpoint,
        controller.signal,
        { key },
        () => {
          try { pending.clear(key); } catch { /* Already accepted on server. */ }
          setRequest(null);
          onRefresh();
        },
        next => {
          try { pending.clear(key); } catch { /* Already accepted on server. */ }
          setRequest(null);
          onRetried(next);
        },
      );
    } catch (cause) {
      if (isAbortError(cause, controller.signal)) { return; }
      const release = canReleaseSubmission(cause, restore ? "restoration" : "retry", hadPending);
      const quota = cause instanceof ApiError && cause.status === 403 && cause.code === "allowance_exceeded";
      setError({ message: errorMessage(cause), quota, noImport: quota && release, allowance: cause instanceof ApiError ? cause.allowance : null });
      if (release) {
        try {
          pending.clear(key);
          setRequest(null);
        } catch {
          setError({
            message: "We could not clear the saved request in this browser. Check its status before trying again.",
            quota: false,
            noImport: false,
            allowance: null,
          });
          return;
        }
      }
      if (cause instanceof ApiError && cause.retryAfterSeconds !== null) {
        setRetryAt(Date.now() + cause.retryAfterSeconds * 1000);
      } else { onRefresh(); }
    } finally {
      if (!controller.signal.aborted) { setBusy(false); operation.current = null; }
    }
  }
  async function discard() {
    if (busy || !request || !await confirmDiscardPending()) return;
    try {
      pending.clear(request);
    } catch {
      setError({
        message: "We could not clear the saved request in this browser. Check its status before trying again.",
        quota: false,
        noImport: false,
        allowance: null,
      });
      return;
    }
    setRequest(null);
    setError(null);
  }
  const showRestore = project.status === "source_expired" || (project.importIntent === "source_restore" && project.status === "failed") || (project.sourceRestore !== undefined && project.sourceRestore.reason !== "source_restore_not_available");
  if (!request && (restore ? !showRestore : project.status !== "failed" || project.importIntent === "source_restore")) { return null; }
  const remainingMs = deadline - Date.now();
  const seconds = remainingMs > 0 ? Math.max(1, Math.ceil(remainingMs / 1000)) : 0;
  const waitLabel = seconds === 0 ? "" : seconds < 60 ? pluralize(seconds, "second") : pluralize(Math.ceil(seconds / 60), "minute");
  return <div className="import-retry">
    {restore && <p>Restore a private Riflo copy from the original link. Successful restoration uses source-processing minutes. Your original Drive or YouTube video stays unchanged.</p>}
    {restore && !project.sourceRestore && <p className="state-warning">Restoration is unavailable for this project. Import the original video as a new project.</p>}
    {restore && availability?.reason === "source_restore_not_available" && <p className="state-warning">This source cannot currently be restored. Refresh its status or import the video as a new project.</p>}
    {restore && availability?.reason === "source_access_required" && <p>Check that the original video is accessible. For Drive, reconnect or update file access before retrying.</p>}
    {availability?.reason === "allowance_exceeded" && <p className="state-warning" role="status">Not enough source video allowance remains.{!restore && project.importRetry?.allowance && ` ${sourceAllowanceSummary(project.importRetry.allowance)}`} Other imported videos may have allowance reserved. Open an existing ready project or <a className="text-link" href="/usage">check usage</a>.</p>}
    {availability?.reason === "subscription_required" && <p className="state-warning">{restore ? "Active paid access is required to restore this source." : "Active account access is required to retry this import."}</p>}
    {waitLabel && <p className="state-warning" role="status">Try again in about {waitLabel}.</p>}
    {error && <p className="state-error" role="alert">{error.message}{error.allowance && ` ${sourceAllowanceSummary(error.allowance)}`}{error.noImport && (restore ? " No restoration was started." : " No new import was started.")}{error.quota && <> Open an existing ready project or <a className="text-link" href="/usage">check usage</a>.</>}</p>}
    {request && !busy && !error && <p>{restore ? "We could not confirm whether restoration started. Check its status before trying again." : "We could not confirm whether your retry started. Check its status before trying again."}</p>}
    <p role="status" className={busy ? undefined : "sr-only"}>{busy ? (restore ? "Checking restoration status..." : "Checking import status...") : ""}</p>
    <div className="flex flex-wrap items-center gap-3">
      <Button className={systemActionClass} disabled={busy || remainingMs > 0 || (!request && !availability?.available)} onClick={() => void retry()}>{busy ? restore ? "Checking restoration status..." : "Checking import status..." : request ? restore ? "Check restoration status" : "Check import status" : restore ? "Restore source" : "Retry import"}</Button>
      {actions}
      {request && !busy && <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={discard}>Discard saved request</Button>}
    </div>
    <p className="quiet-note">{restore ? "Restoration starts only when you choose Restore source. It does not start content generation or recover expired transcripts." : "We'll check the original link again. This does not start content generation."}</p>
    <a className="text-link" href="/projects">{restore ? "Import as a new project" : "Choose another source"}</a>
  </div>;
}
