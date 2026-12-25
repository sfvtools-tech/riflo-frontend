import { createId } from "../../shared/lib/id";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { useEffect, useMemo, useRef, useState, type Ref } from "react";
import { Icon } from "../../shared/ui/Icon";
import { ApiError, errorMessage, isAbortError, type StudioApi, type RetryAllowance } from "../../shared/api/client";
import { pluralize } from "../../shared/lib/format";
import { pendingImport, readSessionStorage, type PendingImport } from "./pending-import";
import { canReleaseSubmission, confirmDiscardPending, submitProjectCommand } from "./submission-response";
import { useSession } from "../../shared/auth/session";
import {
  sourceAvailability, intakeAvailable,
  type Capabilities,
  type Connection,
} from "../account/account-response";
import { readUsage, sourceAllowanceSummary } from "../account/usage-response";
import { chooseDriveVideo, pickerConfigured, readPickerSession } from "./picker";
import {
  driveFileUrl,
  parseDriveLink,
  youtubeVideoUrl,
  type DriveFile,
} from "./project-response";

export function ImportVideo({
  api,
  capabilities,
  connection,
  onComplete,
  onAccessChange,
  onConnectionRefresh,
  checkingAccess = false,
  checkingConnection = false,
  connectionError = "",
  containerRef,
  onDriveRecoveryChange,
  onPicking,
  onCancel,
}: {
  api: StudioApi;
  capabilities: Capabilities;
  checkingAccess?: boolean;
  checkingConnection?: boolean;
  connectionError?: string;
  containerRef?: Ref<HTMLElement>;
  onDriveRecoveryChange: (visible: boolean) => void;
  /** The Google Picker opens outside this tree; the host dialog must stop being modal meanwhile. */
  onPicking?: (picking: boolean) => void;
  onCancel: () => void;
  connection: Connection | null;
  onComplete: (projectId: string) => void;
  onAccessChange: () => void;
  onConnectionRefresh: () => void;
}) {
  const { user } = useSession();
  const available = sourceAvailability(capabilities);
  const pending = useMemo(
    () => pendingImport(readSessionStorage(), user!.uid),
    [user],
  );
  const [restored] = useState(() => pending.read());
  const restoredIntent = restored && !("invalid" in restored) ? restored : null;
  const invalidPending = restored !== null && "invalid" in restored;
  const [source, setSource] = useState<"drive" | "youtube">(() =>
    restoredIntent
      ? "source" in restoredIntent.input
        ? "youtube"
        : "drive"
      : available.drive.configured
        ? "drive"
        : "youtube",
  );
  const [link, setLink] = useState(() => restoredIntent
    ? restoredIntent.submittedURL ?? ("source" in restoredIntent.input
      ? "url" in restoredIntent.input ? restoredIntent.input.url : youtubeVideoUrl(restoredIntent.input.videoId)
      : driveFileUrl(restoredIntent.input.fileId, restoredIntent.input.resourceKey))
    : "");
  const [selection, setSelection] = useState<PendingImport | null>(restoredIntent);
  const [pickedFile, setPickedFile] = useState<DriveFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invalidLink, setInvalidLink] = useState(false);
  const [quota, setQuota] = useState<RetryAllowance | true | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [uncertain, setUncertain] = useState(Boolean(restored));
  const operation = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  useEffect(() => () => operation.current?.abort(), []);
  const canImport =
    !checkingAccess &&
    intakeAvailable(capabilities) &&
    capabilities.services?.intake.configured === true &&
    available[source].configured &&
    (source === "youtube" || (Boolean(connection?.connected) && !checkingConnection && !connectionError));

  useEffect(() => {
    onDriveRecoveryChange(source === "drive" && available.drive.configured && (Boolean(connectionError) || !connection));
    return () => onDriveRecoveryChange(false);
  }, [source, available.drive.configured, connection, connectionError, onDriveRecoveryChange]);

  async function pick() {
    if (inFlight.current || uncertain || !canImport) return;
    inFlight.current = true;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError("");
    setInvalidLink(false);
    setQuota(null);
    setSelection(null);
    try {
      const access = readPickerSession(
        await api("/v1/drive/picker-session", controller.signal),
      );
      onPicking?.(true);
      let file;
      try {
        file = await chooseDriveVideo(access, controller.signal);
      } finally {
        if (!controller.signal.aborted) onPicking?.(false);
      }
      if (file) {
        setPickedFile(file);
        setLink(driveFileUrl(file.fileId, file.resourceKey));
      }
    } catch (cause) {
      if (!isAbortError(cause, controller.signal)) {
        setError(errorMessage(cause));
      }
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        inFlight.current = false;
      }
      if (!controller.signal.aborted) {
        setBusy(false);
      }
    }
  }
  async function submit() {
    if (inFlight.current || (uncertain && !selection) || (!uncertain && !canImport)) {
      return;
    }
    let draft = selection;
    if (!uncertain) {
      try {
        draft = { input: source === "youtube" ? { source: "youtube", url: link } : pickedFile ?? parseDriveLink(link), details: null, key: createId(), submittedURL: link };
      } catch (cause) {
        setError(errorMessage(cause));
        setInvalidLink(true);
        return;
      }
    }
    if (!draft) return;
    const saved = pending.read();
    if (saved && "invalid" in saved) {
      setError("The saved import could not be read. Refresh before trying again.");
      return;
    }
    const hadPending = uncertain || saved !== null;
    const intent = saved ?? draft;
    let persisted = false;
    inFlight.current = true;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setInvalidLink(false);
    setConfirming(uncertain);
    setError("");
    setQuota(null);
    setUncertain(true);
    try {
      // Restore the complete request; a new Picker selection could omit its resource key.
      pending.save(intent);
      persisted = true;
      setSelection(intent);
      await submitProjectCommand(
        api,
        "/v1/projects",
        controller.signal,
        { body: intent.input, key: intent.key },
        accepted => {
          try {
            pending.clear(intent);
          } catch {
            // The server already accepted the import; do not abort acceptance on storage failure.
          }
          onComplete(accepted.projectId);
        },
        saved => {
          try {
            pending.clear(intent);
          } catch {
            // The server already created the project; proceed even if storage cleanup fails.
          }
          onComplete(saved.id);
        },
      );
    } catch (cause) {
      if (!isAbortError(cause, controller.signal)) {
        const exceeded = cause instanceof ApiError && cause.status === 403 && cause.code === "allowance_exceeded";
        setQuota(exceeded ? cause.allowance ?? true : null);
        setError(cause instanceof ApiError ? errorMessage(cause) : "We could not confirm whether your import started.");
        if (!persisted) {
          if (!hadPending) setUncertain(false);
          setError("We could not save your import request in this browser. Free up browser storage, then try again.");
        } else if (canReleaseSubmission(cause, "import", hadPending)) {
          try {
            pending.clear(intent);
          } catch {
            setError("We could not clear the saved request in this browser. Check its status before choosing another video.");
            return;
          }
          setUncertain(false);
          setError(errorMessage(cause));
          setInvalidLink(cause instanceof ApiError && ["invalid_youtube_link", "invalid_source", "drive_file_unavailable", "youtube_video_unavailable"].includes(cause.code));
          setSelection(null);
          onAccessChange();
        }
      }
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        inFlight.current = false;
      }
      if (!controller.signal.aborted) {
        setBusy(false);
      }
    }
  }
  function choose(next: "drive" | "youtube") {
    if (inFlight.current || uncertain) return;
    setPickedFile(null);
    setSource(next);
    setLink("");
    setSelection(null);
    setError("");
    setInvalidLink(false);
    setQuota(null);
  }
  function discard() {
    if (inFlight.current || busy || !selection || !confirmDiscardPending()) return;
    try {
      pending.clear(selection);
    } catch {
      setError("We could not clear the saved request in this browser. Check its status before choosing another video.");
      return;
    }
    setUncertain(false);
    setConfirming(false);
    setSelection(null);
    setError("");
    setInvalidLink(false);
    setQuota(null);
  }
  const hasPicker = source === "drive" && pickerConfigured();
  // A request we cannot confirm replaces the form with its own check card (Figma: Saved import check).
  const savedCheck = Boolean(selection && uncertain && (!busy || confirming));
  const sourceReady = available[source].configured &&
    (source === "youtube" || (Boolean(connection?.connected) && !connectionError));
  const showForm = sourceReady && !savedCheck;
  // Cached snapshot only: the dialog never fetches usage itself.
  const usage = api.snapshot("/v1/usage", readUsage);
  const leftSeconds = quota && typeof quota === "object" ? quota.remainingSeconds : usage?.remaining.sourceSeconds;
  const limits = capabilities.operationalLimits;
  const maxMinutes = limits ? Math.floor(limits.maxSourceSeconds / 60) : 0;
  const helpText = source === "drive"
    ? hasPicker
      ? "If Riflo cannot open the link, use Choose from Drive."
      : "Use a video already shared with Riflo. If access fails, check the file's permissions or choose another source."
    : "Use a video you own or have permission to reuse. Public or unlisted videos only; no sign-in, live or age-restricted videos.";
  const sources = [
    ["drive", "Google Drive", "hard-drive"],
    ["youtube", "YouTube", "youtube"],
  ] as const;
  return (
    <section ref={containerRef} id="project-import" className="flex min-h-0 flex-1 flex-col" aria-label="Import a video">
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-5 pt-1 pb-5">
        {invalidPending && (
          <InlineNoticeBanner tone="danger">
            <span className="text-destructive">A saved import could not be read. New imports are paused because we cannot safely confirm whether it already started.</span>
          </InlineNoticeBanner>
        )}
        {uncertain && !busy && !invalidPending && (
          <InlineNoticeBanner tone="warning">
            <span className="text-warning">Your last import didn't finish confirming. Check its status before starting another.</span>
          </InlineNoticeBanner>
        )}
        {!savedCheck && (
          <fieldset className="source-choice m-0 grid min-w-0 grid-cols-2 gap-[3px] rounded-md border border-solid border-border-soft bg-subtle p-[3px] sm:w-fit" disabled={busy || uncertain}>
            <legend className="sr-only">Video source</legend>
            {sources.map(([key, label, icon]) => (
              <label
                key={key}
                data-selected={source === key}
                className="flex h-9 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] px-3 text-ui text-muted-foreground transition-[color,background-color,box-shadow] duration-[var(--motion-control)] ease-[var(--ease)] hover:text-ink has-[:checked]:bg-surface has-[:checked]:font-medium has-[:checked]:text-ink has-[:checked]:shadow-[var(--elev-1)] has-[:disabled]:cursor-not-allowed has-[:disabled]:text-text-disabled has-focus-visible:ring-2 has-focus-visible:ring-ring sm:h-[30px] motion-reduce:transition-none"
              >
                <input
                  className="sr-only"
                  type="radio"
                  name="video-source"
                  value={key}
                  checked={source === key}
                  disabled={!available[key].configured}
                  onChange={() => choose(key)}
                />
                <Icon name={icon} />
                {label}
                {!available[key].configured && <span className="sr-only"> (awaiting setup)</span>}
              </label>
            ))}
          </fieldset>
        )}
        {savedCheck ? null : !available[source].configured ? (
          <InlineNoticeBanner>This video source is awaiting setup. Choose another available source.</InlineNoticeBanner>
        ) : source === "drive" && checkingConnection && !connection ? (
          <InlineNoticeBanner>Checking Google Drive connection...</InlineNoticeBanner>
        ) : source === "drive" && (connectionError || !connection) ? (
          <InlineNoticeBanner
            tone="warning"
            className="items-center"
            action={
              <Button variant="outline" size="sm" disabled={checkingConnection || checkingAccess} onClick={onConnectionRefresh}>
                {checkingConnection || checkingAccess ? "Checking connection..." : "Try again"}
              </Button>
            }
          >
            Google Drive status is unavailable. Check it again or choose YouTube.
          </InlineNoticeBanner>
        ) : source === "drive" && !connection?.connected ? (
          <div className="flex flex-col gap-1 rounded-md border border-solid border-border-soft bg-paper p-4">
            <strong className="text-ui font-medium text-ink">Connect your Google Drive first</strong>
            <p className="text-label text-muted-foreground">A shared link alone doesn't grant access to private files.</p>
            <div className="mt-3 flex gap-2 max-sm:flex-col">
              <Button asChild size="sm" className="max-sm:w-full"><a href="/connections">Go to connections</a></Button>
              {available.youtube.configured && (
                <Button variant="outline" size="sm" className="max-sm:w-full" onClick={() => choose("youtube")}>Use YouTube instead</Button>
              )}
            </div>
          </div>
        ) : (
          <form
            id="import-form"
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <label className="sr-only" htmlFor={source === "drive" ? "drive-link" : "youtube-link"}>
              {source === "drive" ? "Google Drive link" : "YouTube link"}
            </label>
            <div className="flex gap-2 max-sm:flex-col">
              <div className="relative min-w-0 flex-1">
                <Icon name="link" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-subtle" />
                <Input
                  className="h-11 rounded-md border-border pl-9 shadow-none max-[760px]:text-base sm:h-10"
                  id={source === "drive" ? "drive-link" : "youtube-link"}
                  type="url"
                  value={link}
                  disabled={uncertain || !canImport}
                  readOnly={busy}
                  aria-invalid={invalidLink || undefined}
                  onChange={(event) => {
                    setLink(event.target.value);
                    setPickedFile(null);
                    setSelection(null);
                    setError("");
                    setInvalidLink(false);
                  }}
                  placeholder={source === "drive" ? "Paste a Google Drive video link" : "Paste a YouTube link"}
                  required
                  aria-describedby={invalidLink ? "source-link-help source-link-error" : "source-link-help"}
                />
              </div>
              {hasPicker && (
                <Button
                  type="button"
                  variant="outline"
                  className="sm:h-10"
                  aria-label="Choose from Google Drive"
                  disabled={busy || uncertain || !canImport}
                  onClick={pick}
                >
                  <Icon name="projects" />
                  Choose from Drive
                </Button>
              )}
            </div>
            <p id="source-link-help" className={source === "drive" ? "sr-only" : "text-label text-muted-foreground"}>{helpText}</p>
            {limits && (
              <p className="text-label text-text-subtle tabular-nums">
                Up to {maxMinutes % 60 === 0 ? pluralize(maxMinutes / 60, "hour") : pluralize(maxMinutes, "minute")} · {(limits.maxSourceBytes / 1e9).toLocaleString()} GB
              </p>
            )}
          </form>
        )}
        {savedCheck && selection && (
          <div className="flex items-center gap-4 rounded-md border border-solid border-border-soft bg-paper p-3.5 max-sm:flex-col max-sm:items-stretch">
            <div className="min-w-0 flex-1">
              <p className="text-caption text-text-subtle">{source === "youtube" ? "YouTube" : "Google Drive"}</p>
              <strong className="mt-0.5 block truncate text-ui font-medium text-ink">{selection.details?.name ?? "Your saved video"}</strong>
              <p className="mt-0.5 font-mono text-mono break-all text-muted-foreground">{link.replace(/^https:\/\//, "")}</p>
            </div>
            <div className="flex shrink-0 flex-col items-center gap-1 max-sm:items-stretch max-sm:gap-2">
              <Button size="sm" disabled={busy} onClick={submit}>
                {busy ? "Checking import status..." : "Check import status"}
              </Button>
              {!busy && (
                <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive max-sm:border-border" onClick={discard}>
                  Discard saved request
                </Button>
              )}
            </div>
          </div>
        )}
        <p role="status" className="sr-only">
          {busy
            ? uncertain
              ? confirming ? "Checking import status..." : "Checking video..."
              : "Checking with Google Drive..."
            : ""}
        </p>
        {error && (
          <InlineNoticeBanner tone="danger" id={invalidLink ? "source-link-error" : undefined}>
            <span className="text-destructive">
              {error}
              {quota && typeof quota === "object" && ` ${sourceAllowanceSummary(quota)}`}
              {quota && <> <a className="font-medium underline underline-offset-2" href="/usage">Check usage</a></>}
            </span>
          </InlineNoticeBanner>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3 border-0 border-t border-solid border-border-soft bg-paper px-5 py-3 max-sm:flex-col-reverse max-sm:items-stretch max-sm:border-t-0 max-sm:bg-transparent max-sm:pt-0 max-sm:pb-6">
        <p className={leftSeconds === undefined ? "sr-only" : quota ? "text-label text-destructive max-sm:font-mono" : "text-label text-muted-foreground max-sm:font-mono"}>
          {leftSeconds !== undefined && `${Math.floor(leftSeconds / 60)} min left`}
        </p>
        <div className="flex items-center gap-2 sm:ml-auto">
          {showForm ? (
            <>
              <Button type="button" variant="ghost" className="max-sm:hidden" disabled={busy} onClick={onCancel}>Cancel</Button>
              <Button
                type="submit"
                form="import-form"
                className="max-sm:w-full"
                disabled={!busy && (uncertain || !canImport || !link)}
                aria-disabled={busy || undefined}
                aria-busy={busy || undefined}
              >
                {busy && !confirming && <Icon name="loader" className="animate-spin motion-reduce:animate-none" />}
                {busy && !confirming ? "Checking video..." : "Create project"}
              </Button>
            </>
          ) : (
            <Button type="button" variant="ghost" className="max-sm:hidden" onClick={onCancel}>Close</Button>
          )}
        </div>
      </div>
    </section>
  );
}
