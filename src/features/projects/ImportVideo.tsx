import { createId } from "../../shared/lib/id";
import { Button, tapArea } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Icon } from "../../shared/ui/Icon";
import { indicatorClass, useActiveIndicator, useContentMotion, useExitPresence, useHeightGlide } from "../../shared/ui/motion";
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
import { readUsage, sourceAllowanceSummary } from "../account/usage-response";
import { chooseDriveVideo, pickerConfigured, readPickerSession } from "./picker";
import {
  driveFileUrl,
  normalizeSourceLink,
  parseDriveLink,
  youtubeVideoUrl,
  type DriveFile,
  videoDuration,
  videoSize,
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
  onSubmittingChange,
  onCancel,
}: {
  api: StudioApi;
  capabilities: Capabilities;
  checkingAccess?: boolean;
  checkingConnection?: boolean;
  connectionError?: string;
  containerRef?: RefObject<HTMLElement | null>;
  onDriveRecoveryChange: (visible: boolean) => void;
  /** The Google Picker opens outside this tree; the host dialog must stop being modal meanwhile. */
  onPicking?: (picking: boolean) => void;
  /** True while POST /v1/projects is in flight; the host dialog must not dismiss meanwhile. */
  onSubmittingChange?: (submitting: boolean) => void;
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
  const [restored, setRestored] = useState(() => pending.read());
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
  const [pickedFile, setPickedFile] = useState<(DriveFile & { details: VideoDetails | null; name?: string }) | null>(null);
  const [activity, setActivity] = useState<null | "picking" | "submitting" | "confirming">(null);
  const busy = activity !== null;
  const confirming = activity === "confirming";
  const submitting = busy && activity !== "picking";
  const [error, setError] = useState("");
  const [invalidLink, setInvalidLink] = useState(false);
  const [quota, setQuota] = useState<RetryAllowance | true | null>(null);
  // The banner holds its last message while it folds away after the error clears.
  const errorShown = useExitPresence(!!error, "content");
  const [lastError, setLastError] = useState(error);
  if (error && error !== lastError) setLastError(error);
  const [uncertain, setUncertain] = useState(Boolean(restored));
  const operation = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  // After the Picker returns a file, land focus on Create instead of the host dialog's Close.
  const createButton = useRef<HTMLButtonElement>(null);
  const focusCreate = useRef(false);
  useEffect(() => {
    if (pickedFile && focusCreate.current) createButton.current?.focus();
    focusCreate.current = false;
  }, [pickedFile]);
  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => {
    onSubmittingChange?.(submitting);
    return () => onSubmittingChange?.(false);
  }, [submitting, onSubmittingChange]);
  // The indicator lives in a plain grid, not the fieldset: Chrome offsets a fieldset's anonymous content box next to its legend.
  const tabs = useActiveIndicator<HTMLDivElement>(source);
  const panel = useContentMotion<HTMLDivElement>(`${source}:${pickedFile ? "picked" : "ready"}`);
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
    setActivity("picking");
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
        focusCreate.current = true;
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
        setActivity(null);
      }
    }
  }
  async function submit() {
    if (inFlight.current || (uncertain && !selection) || (!uncertain && !canImport)) {
      return;
    }
    // A stale limit rejection must not decorate this attempt's errors.
    setQuota(null);
    let draft = selection;
    if (!uncertain) {
      const { url } = normalizeSourceLink(link);
      try {
        // A picked file's link encodes its id and resource key, so parsing it rebuilds the exact input.
        const { details, ...input } = source === "youtube" ? { source: "youtube" as const, url, details: null } : { ...parseDriveLink(url), details: pickedFile?.details ?? null };
        draft = { input, details, key: createId(), submittedURL: url };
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
    setActivity(uncertain ? "confirming" : "submitting");
    setInvalidLink(false);
    setError("");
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
        setActivity(null);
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
    setSelection(null);
    setError("");
    setInvalidLink(false);
    setQuota(null);
  }
  async function clearCorrupted() {
    if (busy || !await confirmDiscardPending("import")) return;
    try {
      pending.clearCorrupted();
    } catch {
      setError("We could not clear the saved request in this browser. Check its status before choosing another video.");
      return;
    }
    setRestored(null);
    setUncertain(false);
    setSelection(null);
    setError("");
  }
  // Pasting a link for the other configured source switches to it instead of failing validation.
  function changeLink(value: string) {
    const other = normalizeSourceLink(value).source;
    if (other && other !== source && available[other].configured && (other === "youtube" || connection?.connected)) choose(other);
    else setPickedFile(null);
    setLink(value);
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
  const ownSection = useRef<HTMLElement>(null);
  const section = containerRef ?? ownSection;
  useHeightGlide(section, `${source}:${Boolean(pickedFile)}:${showForm}:${savedCheck}`);
  const limits = capabilities.operationalLimits;
  const maxMinutes = limits ? Math.floor(limits.maxSourceSeconds / 60) : 0;
  const maxLength = limits && `Up to ${maxMinutes % 60 === 0 ? pluralize(maxMinutes / 60, "hour") : pluralize(maxMinutes, "minute")}`;
  const helpText = source === "drive"
    ? hasPicker
      ? "If Riflo cannot open the link, choose the video with Browse."
      : "Use a video already shared with Riflo. If access fails, check the file's permissions or choose another source."
    : `${maxLength ? `${maxLength} · ` : ""}Public or unlisted videos you have permission to use`;
  const access = !intakeAvailable(capabilities) ? accessMessage(capabilities.subscription, capabilities.lifecycle, capabilities.intake) : null;
  // Limit rejections mark the link invalid and drop the limits line (Figma 262:7360).
  const overLimit = Boolean(quota && error);
  const linkInvalid = invalidLink || overLimit;
  const limitsLine = limits && `${maxLength} · ${(limits.maxSourceBytes / 1e9).toLocaleString()} GB · MP4, MOV, WebM`;
  const cardButton = cn("h-11 md:h-8 md:rounded-sm md:px-3 md:text-ui", tapArea);
  const pickerLabel = (label: string) => activity === "picking" ? <><Icon name="loader" className="animate-spin motion-reduce:animate-none" />Opening Drive...</> : label;
  const cardAction = "h-11 md:h-9 md:rounded-sm";
  const card = "rounded-md border border-solid border-border-soft bg-paper";
  const sources = [
    ["drive", "Google Drive", "drive"],
    ["youtube", "YouTube", "youtube"],
  ] as const;
  return (
    <section ref={section} id="project-import" className="flex min-h-0 flex-1 flex-col" aria-label="Import a video">
      <div className="flex min-h-0 flex-col gap-4 md:gap-5 overflow-y-auto px-5 pt-1 pb-4 md:px-6 md:pb-5">
        {access && <AccessBanner>{access.banner}</AccessBanner>}
        {invalidPending && (
          <InlineNoticeBanner tone="danger" className="items-center" action={<Button variant="outline" size="sm" className={tapArea} disabled={busy} onClick={clearCorrupted}>Clear saved import</Button>}>
            <span className="text-destructive md:font-medium">A saved import could not be read. New imports are paused because we cannot safely confirm whether it already started.</span>
          </InlineNoticeBanner>
        )}
        {uncertain && !busy && !invalidPending && (
          <InlineNoticeBanner tone="warning" icon="clock">
            <span className="md:font-medium">Your last import didn't finish confirming. Check its status before starting another.</span>
          </InlineNoticeBanner>
        )}
        {!savedCheck && (
          <fieldset className="source-choice m-0 min-w-0 border-0 p-0" disabled={busy || uncertain}>
            <legend className="sr-only">Video source</legend>
            <div ref={tabs} className="relative grid min-w-0 grid-cols-2 gap-1.5 rounded-lg bg-subtle p-1.5 dark:bg-paper">
            <span aria-hidden="true" data-indicator className={cn(indicatorClass, "box-border rounded-md border border-solid border-border-soft bg-surface shadow-[0_1px_2px_var(--orbit-soft)] dark:border-border dark:bg-subtle dark:shadow-none")} />
            {sources.map(([key, label, icon]) => (
              <label
                key={key}
                data-selected={source === key}
                className="relative z-10 flex h-10 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-solid border-transparent px-4 text-body-sm font-medium text-muted-foreground transition-[color,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-safe:not-has-[:disabled]:active:scale-[var(--press-scale)] hover:text-ink has-[:checked]:text-ink has-[:disabled]:cursor-not-allowed has-[:disabled]:text-text-disabled has-focus-visible:ring-2 has-focus-visible:ring-ring md:h-10 md:text-body-sm motion-reduce:transition-none"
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
            </div>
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
          <div className={cn("flex flex-col gap-1 p-4", card)}>
            <strong className="text-body font-medium text-ink">Connect your Google Drive first</strong>
            <p className="text-ui text-muted-foreground">A shared link alone doesn't grant access to private files.</p>
            <div className="mt-3 flex gap-2 max-md:flex-col">
              <Button asChild size="sm" className={cn("max-md:w-full md:px-4", cardAction)}><a href="/connections?return=import">Go to connections</a></Button>
              {available.youtube.configured && (
                <Button variant="outline" size="sm" className={cn("max-md:w-full md:px-3", cardAction)} onClick={() => choose("youtube")}>Use YouTube instead</Button>
              )}
            </div>
          </div>
        ) : (
          <form
            id="import-form"
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            {source === "drive" && pickedFile ? (
              // Desktop: one row. Mobile (Figma 495:2155): file + × on top, Change full-width below.
              <div className={cn("flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:flex-nowrap md:gap-4", card, overLimit && "border-[1.5px] border-destructive-fill")}>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Icon name="film" className="shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <strong className="block truncate text-body font-medium text-ink">{pickedFile.details?.name ?? pickedFile.name ?? "Google Drive video"}</strong>
                    <p className="truncate text-label text-text-subtle tabular-nums">
                      {[pickedFile.details?.durationSeconds ? videoDuration(pickedFile.details.durationSeconds) : null, pickedFile.details?.bytes ? videoSize(pickedFile.details.bytes) : null, "Google Drive"].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2 max-md:contents">
                  <Button type="button" variant="outline" className={cn("max-md:order-last max-md:w-full", cardButton)} disabled={busy || uncertain || !canImport} onClick={pick}>{pickerLabel("Change")}</Button>
                  <Button type="button" variant="ghost" size="icon-sm" className="md:size-7" aria-label="Remove selected video" disabled={busy || uncertain} onClick={() => choose("drive")}>
                    <Icon name="close" />
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {hasPicker && (
                  <>
                    <div className={cn("flex items-center justify-between gap-4 px-4 py-3 max-md:flex-col max-md:items-stretch max-md:gap-3", card)}>
                      <div className="min-w-0">
                        <p className="text-body font-medium text-ink">Choose from Google Drive</p>
                        {limitsLine && !overLimit && <p className="text-label text-text-subtle tabular-nums">{limitsLine}</p>}
                      </div>
                      <Button type="button" variant="outline" className={cn("max-md:w-full", cardButton)} disabled={busy || uncertain || !canImport} onClick={pick}>{pickerLabel("Browse")}</Button>
                    </div>
                    <div className="flex items-center gap-3 text-label text-text-subtle">
                      <span aria-hidden="true" className="h-px flex-1 bg-border-soft" />
                      or paste a link
                      <span aria-hidden="true" className="h-px flex-1 bg-border-soft" />
                    </div>
                  </>
                )}
                <label className="sr-only" htmlFor={source === "drive" ? "drive-link" : "youtube-link"}>
                  {source === "drive" ? "Google Drive link" : "YouTube link"}
                </label>
                <div className="group relative min-w-0">
                  <Icon name="link" className={cn("pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 transition-colors duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-reduce:transition-none", linkInvalid ? "text-destructive" : "text-text-subtle group-focus-within:text-ink")} />
                  <Input
                    className={cn("h-11 rounded-md border-border bg-surface pr-10 pl-9 shadow-none placeholder:text-text-subtle aria-invalid:border-[1.5px] aria-invalid:border-destructive-fill max-md:text-base md:text-body-sm dark:bg-paper", submitting && "border-[1.5px] border-primary")}
                    id={source === "drive" ? "drive-link" : "youtube-link"}
                    type="url"
                    value={link}
                    disabled={!busy && (uncertain || !canImport)}
                    readOnly={busy}
                    aria-invalid={linkInvalid || undefined}
                    onChange={(event) => changeLink(event.target.value)}
                    placeholder={source === "drive" ? "Paste a Google Drive link" : "Paste a YouTube link"}
                    aria-describedby={linkInvalid ? "source-link-help source-link-error" : "source-link-help"}
                  />
                  {link && !busy && !uncertain && canImport && (
                    <button
                      type="button"
                      aria-label="Clear link"
                      className={cn(
                        tapArea, // first: its `relative` must not override `absolute`
                        "absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-sm border-0 bg-transparent p-0 text-muted-foreground outline-none transition-[color,background-color,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] hover:bg-subtle hover:text-ink focus-visible:ring-2 focus-visible:ring-ring motion-safe:active:scale-[var(--press-scale)] motion-reduce:transition-none",
                      )}
                      // Keep focus on the input through a pointer press.
                      onMouseDown={event => event.preventDefault()}
                      onClick={event => { changeLink(""); (event.currentTarget.previousElementSibling as HTMLElement | null)?.focus(); }}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  )}
                </div>
                <p id="source-link-help" className="text-label text-text-subtle tabular-nums">{helpText}</p>
                {source === "drive" && !hasPicker && limitsLine && !overLimit && (
                  <p className="text-label text-text-subtle tabular-nums">{limitsLine}</p>
                )}
              </>
            )}
          </form>
        )}</div>}
        {savedCheck && selection && (
          // Web: one card with the actions inside. Mobile (Figma 495:2929): text-only card, full-width actions below.
          <div className="flex items-center gap-4 rounded-md border border-solid border-border-soft bg-paper px-4 py-3 max-md:flex-col max-md:items-stretch max-md:border-0 max-md:bg-transparent max-md:p-0">
            <div className="min-w-0 flex-1 max-md:rounded-md max-md:border max-md:border-solid max-md:border-border-soft max-md:bg-paper max-md:px-4 max-md:py-3">
              <p className="text-caption font-medium text-text-subtle">{source === "youtube" ? "YouTube" : "Google Drive"}</p>
              <strong className="mt-0.5 block truncate text-body font-medium text-ink">{selection.details?.name ?? "Your saved video"}</strong>
              <p className="mt-0.5 truncate font-mono text-mono text-muted-foreground">{link.replace(/^https:\/\//, "")}</p>
            </div>
            <div className="flex shrink-0 flex-col items-center gap-2 max-md:items-stretch">
              <Button className={cardAction} disabled={busy} onClick={submit}>
                {busy ? "Checking import status..." : "Check import status"}
              </Button>
              {!busy && (
                <Button type="button" variant="outline" className={cn(tapArea, "text-destructive hover:text-destructive max-md:bg-paper md:h-auto md:border-transparent md:bg-transparent md:p-0 md:text-label md:hover:border-transparent md:hover:bg-transparent md:hover:underline")} onClick={discard}>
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
              : "Opening Drive..."
            : ""}
        </p>
        {errorShown && (
          // Unfolds in and folds out with its column gap so the footer glides; closing, it is no longer an alert.
          <InlineNoticeBanner tone="danger" id={linkInvalid ? "source-link-error" : undefined} data-unfold className="[--notice-collapse:-1rem] md:[--notice-collapse:-1.25rem]" {...(!error && { role: undefined, "aria-hidden": true, "data-closing": "true" })}>
            <span className="text-destructive md:font-medium">
              {error || lastError}
              {quota && typeof quota === "object" && ` ${sourceAllowanceSummary(quota)}`}
              {quota && <> <a className={cn("font-medium", tapArea)} href="/usage">Check usage</a></>}
            </span>
          </InlineNoticeBanner>
        )}
      </div>
      {/* No slab, no divider: the footer sits on the dialog surface. */}
      {showForm && <div className="flex shrink-0 items-center gap-3 px-5 pt-1 pb-[max(24px,env(safe-area-inset-bottom))] md:px-6 md:pb-5 max-md:flex-col-reverse max-md:items-stretch">
        <p className={leftSeconds === undefined ? "sr-only" : cn("text-label tabular-nums max-md:text-center", quota ? "font-medium text-destructive" : "text-text-subtle")}>
          {leftSeconds !== undefined && `${leftSeconds > 0 && leftSeconds < 60 ? "< 1" : Math.floor(leftSeconds / 60)} min remaining`}
        </p>
        <div className="flex items-center gap-2 md:ml-auto">
              <Button type="button" variant="ghost" className="h-9 rounded-sm px-3 text-ui max-md:hidden" disabled={busy} onClick={onCancel}>Cancel</Button>
              <Button
                ref={createButton}
                type="submit"
                form="import-form"
                className="h-11 rounded-sm max-md:w-full md:h-9 md:px-4 md:text-ui"
                // A limit rejection keeps Create off until the link or source changes (both clear the error).
                disabled={activity === "picking" || (!submitting && (uncertain || !canImport || !link.trim() || overLimit))}
                aria-disabled={submitting || undefined}
                aria-busy={submitting || undefined}
              >
                {activity === "submitting" && <Icon name="loader" className="animate-spin motion-reduce:animate-none" />}
                {activity === "submitting" ? "Checking video..." : "Create project"}
              </Button>
        </div>
      </div>}
    </section>
  );
}
