import { createId } from "../../shared/lib/id";
import { Button, tapArea } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { useEffect, useMemo, useRef, useState, type Ref } from "react";
import { Icon } from "../../shared/ui/Icon";
import { indicatorClass, useActiveIndicator, useContentMotion, useExitPresence } from "../../shared/ui/motion";
import { ApiError, errorMessage, isAbortError, type StudioApi, type RetryAllowance } from "../../shared/api/client";
import { pluralize } from "../../shared/lib/format";
import { pendingImport, readSessionStorage, type PendingImport } from "./pending-import";
import { canReleaseSubmission, submitProjectCommand } from "./submission-response";
import { confirmDiscardPending } from "../../app/navigation";
import { AccessBanner } from "../../shared/ui/Patterns";
import { accessMessage } from "../account/access-message";
import { useSession } from "../../shared/auth/session";
import {
  sourceAvailability, intakeAvailable,
  type Capabilities,
  type Connection,
} from "../account/account-response";
import { readUsage } from "../account/usage-response";
import { chooseDriveVideo, pickerConfigured, readPickerSession } from "./picker";
import {
  driveFileUrl,
  parseDriveLink,
  youtubeVideoUrl,
  type DriveFile,
  type VideoDetails,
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
  const [pickedFile, setPickedFile] = useState<(DriveFile & { details: VideoDetails | null }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invalidLink, setInvalidLink] = useState(false);
  const [quota, setQuota] = useState<RetryAllowance | true | null>(null);
  // The banner holds its last message while it folds away after the error clears.
  const errorShown = useExitPresence(!!error, "content");
  const [lastError, setLastError] = useState(error);
  if (error && error !== lastError) setLastError(error);
  const [confirming, setConfirming] = useState(false);
  const [uncertain, setUncertain] = useState(Boolean(restored));
  const operation = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  useEffect(() => () => operation.current?.abort(), []);
  const tabs = useActiveIndicator<HTMLFieldSetElement>(source);
  const panel = useContentMotion<HTMLDivElement>(source);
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
        const { details, ...input } = source === "youtube" ? { source: "youtube" as const, url: link, details: null } : pickedFile ?? { ...parseDriveLink(link), details: null };
        draft = { input, details, key: createId(), submittedURL: link };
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
  async function discard() {
    if (inFlight.current || busy || !selection || !await confirmDiscardPending("import")) return;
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
  const maxLength = limits && `Up to ${maxMinutes % 60 === 0 ? pluralize(maxMinutes / 60, "hour") : pluralize(maxMinutes, "minute")}`;
  // Drive keeps its access hint for screen readers; YouTube shows one calm line (Figma 600:1667).
  const helpText = source === "drive"
    ? hasPicker
      ? "If Riflo cannot open the link, use Choose from Drive."
      : "Use a video already shared with Riflo. If access fails, check the file's permissions or choose another source."
    : `${maxLength ? `${maxLength} · ` : ""}Public or unlisted videos you have permission to use`;
  const formats = "MP4, MOV, WebM";
  const access = !intakeAvailable(capabilities) ? accessMessage(capabilities.subscription, capabilities.lifecycle, capabilities.intake) : null;
  // Limit rejections mark the link invalid and drop the limits line (Figma 262:7360).
  const overLimit = Boolean(quota && error);
  const linkInvalid = invalidLink || overLimit;
  // Figma web buttons are 38px, r8, 13.5px; mobile keeps the shared touch heights.
  const webButton = "md:h-[38px] md:rounded-sm md:text-body-sm";
  const sources = [
    ["drive", "Google Drive", "hard-drive"],
    ["youtube", "YouTube", "youtube"],
  ] as const;
  return (
    <section ref={containerRef} id="project-import" className="flex min-h-0 flex-1 flex-col" aria-label="Import a video">
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pt-1 pb-4 md:gap-3.5 md:px-6 md:pb-[22px]">
        {access && <AccessBanner>{access.banner}</AccessBanner>}
        {invalidPending && (
          <InlineNoticeBanner tone="danger">
            <span className="text-destructive md:font-medium">A saved import could not be read. New imports are paused because we cannot safely confirm whether it already started.</span>
          </InlineNoticeBanner>
        )}
        {uncertain && !busy && !invalidPending && (
          <InlineNoticeBanner tone="warning" icon="clock">
            <span className="md:font-medium">Your last import didn't finish confirming. Check its status before starting another.</span>
          </InlineNoticeBanner>
        )}
        {!savedCheck && (
          <fieldset ref={tabs} className="source-choice relative m-0 grid min-w-0 grid-cols-2 gap-1 rounded-md border-0 bg-subtle p-1 md:flex md:w-fit" disabled={busy || uncertain}>
            <legend className="sr-only">Video source</legend>
            <span aria-hidden="true" data-indicator className={cn(indicatorClass, "box-border rounded-sm border border-solid border-border-soft bg-surface")} />
            {sources.map(([key, label, icon]) => (
              <label
                key={key}
                data-selected={source === key}
                className="relative z-10 flex h-9 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-sm border border-solid border-transparent px-3 text-body-sm font-medium text-muted-foreground transition-[color,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-safe:not-has-[:disabled]:active:scale-[var(--press-scale)] hover:text-ink has-[:checked]:text-ink has-[:disabled]:cursor-not-allowed has-[:disabled]:text-text-disabled has-focus-visible:ring-2 has-focus-visible:ring-ring md:h-8 md:gap-[7px] md:pr-3.5 md:pl-3 md:text-ui motion-reduce:transition-none"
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
                <Icon name={icon} size={15} />
                {label}
                {!available[key].configured && <span className="sr-only"> (awaiting setup)</span>}
              </label>
            ))}
          </fieldset>
        )}
        {!savedCheck && <div ref={panel}>{!available[source].configured ? (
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
          <div className="flex flex-col gap-1 rounded-md border border-solid border-border-soft bg-paper p-4 max-md:rounded-lg md:p-[18px]">
            <strong className="text-body font-medium text-ink">Connect your Google Drive first</strong>
            <p className="text-ui text-muted-foreground">A shared link alone doesn't grant access to private files.</p>
            <div className="mt-3.5 flex gap-2 max-md:flex-col md:gap-2.5">
              <Button asChild size="sm" className={cn("max-md:w-full md:px-4", webButton)}><a href="/connections">Go to connections</a></Button>
              {available.youtube.configured && (
                <Button variant="outline" size="sm" className={cn("max-md:w-full md:px-3.5", webButton)} onClick={() => choose("youtube")}>Use YouTube instead</Button>
              )}
            </div>
          </div>
        ) : (
          <form
            id="import-form"
            // Field + gap + one hint line: Drive without a limits line keeps YouTube's height, so the switcher never jumps.
            className="flex min-h-[calc(2.75rem+0.625rem+var(--text-label--line-height))] flex-col gap-2.5 md:min-h-[calc(46px+0.875rem+var(--text-label--line-height))] md:gap-3.5"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <label className="sr-only" htmlFor={source === "drive" ? "drive-link" : "youtube-link"}>
              {source === "drive" ? "Google Drive link" : "YouTube link"}
            </label>
            <div className="flex gap-2.5 max-md:flex-col">
              <div className="group relative min-w-0 flex-1">
                <Icon name="link" size={15} className={cn("pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 transition-colors duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-reduce:transition-none", linkInvalid ? "text-destructive" : "text-text-subtle group-focus-within:text-ink")} />
                <Input
                  className={cn("h-[46px] rounded-md border-border bg-paper pl-9 max-md:h-11 shadow-none placeholder:text-text-subtle aria-invalid:border-[1.5px] aria-invalid:border-destructive-fill max-md:text-base md:font-medium md:text-body-sm dark:bg-paper", busy && "border-[1.5px] border-primary")}
                  id={source === "drive" ? "drive-link" : "youtube-link"}
                  type="url"
                  value={link}
                  disabled={!busy && (uncertain || !canImport)}
                  readOnly={busy}
                  aria-invalid={linkInvalid || undefined}
                  onChange={(event) => {
                    setLink(event.target.value);
                    setPickedFile(null);
                    setSelection(null);
                    setError("");
                    setInvalidLink(false);
                  }}
                  placeholder={source === "drive" ? "Paste a Google Drive video link" : "Paste a YouTube link"}
                  required
                  aria-describedby={linkInvalid ? "source-link-help source-link-error" : "source-link-help"}
                />
              </div>
              {hasPicker && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-[46px] px-3.5 text-body-sm disabled:border-border disabled:bg-surface disabled:text-muted-foreground max-md:h-11 max-md:bg-paper max-md:text-body max-md:disabled:bg-paper md:h-[46px]"
                  disabled={busy || uncertain || !canImport}
                  onClick={pick}
                >
                  <Icon name="projects" className="size-[15px]" />
                  Choose from Drive
                </Button>
              )}
            </div>
            <p id="source-link-help" className={source === "drive" ? "sr-only" : "text-label text-text-subtle tabular-nums"}>{helpText}</p>
            {source === "drive" && limits && !overLimit && (
              <p className="text-label text-text-subtle tabular-nums">
                {maxLength} · {(limits.maxSourceBytes / 1e9).toLocaleString()} GB<span className="max-md:hidden"> · {formats}</span>
              </p>
            )}
          </form>
        )}</div>}
        {savedCheck && selection && (
          // Web: one card with the actions inside. Mobile (Figma 495:2929): text-only card, full-width actions below.
          <div className="flex items-center gap-4 rounded-md border border-solid border-border-soft bg-paper px-4 py-3.5 max-md:flex-col max-md:items-stretch max-md:border-0 max-md:bg-transparent max-md:p-0">
            <div className="min-w-0 flex-1 max-md:rounded-md max-md:border max-md:border-solid max-md:border-border-soft max-md:bg-paper max-md:px-3.5 max-md:py-3">
              <p className="text-caption font-medium text-text-subtle">{source === "youtube" ? "YouTube" : "Google Drive"}</p>
              <strong className="mt-0.5 block truncate text-body font-medium text-ink">{selection.details?.name ?? "Your saved video"}</strong>
              <p className="mt-0.5 truncate font-mono text-mono text-muted-foreground">{link.replace(/^https:\/\//, "")}</p>
            </div>
            <div className="flex shrink-0 flex-col items-center gap-2 max-md:items-stretch max-md:gap-2.5">
              <Button className={cn("h-[46px]", webButton)} disabled={busy} onClick={submit}>
                {busy ? "Checking import status..." : "Check import status"}
              </Button>
              {!busy && (
                <Button type="button" variant="outline" className="text-destructive hover:text-destructive max-md:bg-paper md:h-auto md:border-transparent md:bg-transparent md:p-0 md:text-label md:hover:border-transparent md:hover:bg-transparent md:hover:underline" onClick={discard}>
                  <span className="md:hidden">Discard saved import</span><span className="max-md:hidden">Discard</span>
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
        {errorShown && (
          // Unfolds in and folds out with its column gap so the footer glides; closing, it is no longer an alert.
          <InlineNoticeBanner tone="danger" id={linkInvalid ? "source-link-error" : undefined} data-unfold className="[--notice-collapse:-1rem] md:[--notice-collapse:-0.875rem]" {...(!error && { role: undefined, "aria-hidden": true, "data-closing": "true" })}>
            <span className="text-destructive md:font-medium">
              {error || lastError}
              {quota && <> <a className={cn("font-medium", tapArea)} href="/usage">Check usage</a></>}
            </span>
          </InlineNoticeBanner>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3 border-0 border-t border-solid border-border-soft bg-paper px-5 py-[13px] md:pl-6 max-md:flex-col-reverse max-md:items-stretch max-md:gap-[18px] max-md:border-t-0 max-md:bg-transparent max-md:pt-0 max-md:pb-[max(34px,env(safe-area-inset-bottom))]">
        {/* Mobile Drive footer pairs time left with accepted formats (Figma 495:2153). */}
        <div className="flex items-center justify-between gap-3">
          <p className={leftSeconds === undefined ? "sr-only" : cn("text-label font-medium max-md:font-mono max-md:text-mono", quota ? "text-destructive" : "text-muted-foreground max-md:text-text-subtle")}>
            {leftSeconds !== undefined && `${Math.floor(leftSeconds / 60)} min left`}
          </p>
          {source === "drive" && showForm && <span className="font-mono text-mono text-text-subtle md:hidden">{formats}</span>}
        </div>
        <div className="flex items-center gap-2 md:ml-auto">
          {showForm ? (
            <>
              <Button type="button" variant="ghost" className={cn("max-md:hidden md:px-3", webButton)} disabled={busy} onClick={onCancel}>Cancel</Button>
              <Button
                type="submit"
                form="import-form"
                className={cn("h-[46px] max-md:w-full", webButton)}
                // A limit rejection keeps Create off until the link or source changes (both clear the error).
                disabled={!busy && (uncertain || !canImport || !link || overLimit)}
                aria-disabled={busy || undefined}
                aria-busy={busy || undefined}
              >
                {busy && !confirming && <Icon name="loader" className="animate-spin motion-reduce:animate-none md:size-3.5" />}
                {busy && !confirming ? "Checking video..." : "Create project"}
              </Button>
            </>
          ) : (
            <Button type="button" variant="ghost" className={cn("max-md:hidden md:px-3", webButton)} onClick={onCancel}>Close</Button>
          )}
        </div>
      </div>
    </section>
  );
}
