import { CircleAlert, RotateCcw } from "lucide-react";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { AccessBanner, FloatingStatusPill, StepTracker, systemActionClass } from "../../shared/ui/Patterns";
import { Icon } from "../../shared/ui/Icon";
import { Sheets } from "../../shared/ui/Sheets";
import { CreationOptions, CreationControlsSummary } from './GenerationControls';
import { buildControls, controlErrorField, resolvedFields, threadMaximum, type GenerationDefaults, type GenerationControls, type SourceDraft } from './generation-controls';
import { retentionRefreshDelay } from "./retention";
import { createId } from "../../shared/lib/id";
import { pluralize } from "../../shared/lib/format";
import { Button, tapArea } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { pendingRetry, readSessionStorage } from "./pending-retry";
import { createPortal } from "react-dom";
import { CreateContentChooser, FormatChoiceCard } from "./CreateContentChooser";
import { useExitPresence, useReadyMotion } from "../../shared/ui/motion";
import { PageSkeleton } from "../../shared/ui/PageSkeleton";
import { SkeletonBlock } from "@/components/ui/skeleton";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  errorMessage,
  isAbortError,
  isAccessDenied,
  type StudioApi,
} from "../../shared/api/client";
import { useSession } from "../../shared/auth/session";
import { importPending, transcriptionStageMessages, type Project } from "./project-response";
import {
  batchActive,
  formatMeta,
  formatSingularLabel,
  formats,
  generationHeadline,
  generationWasReset,
  generationFailureMessage,
  isTranscriptionBatch,
  pendingBatch,
  readGenerationResults,
  readBatch,
  readAvailability,
  availabilityMessages,
  type Availability,
  readOutputs,
  type Batch,
  type Output,
  type Format,
} from "./generation-response";
import { observeOperation } from "./observe-operation";
import { canReleaseSubmission } from "./submission-response";
import { confirmDiscardPending } from "../../app/navigation";
import { OutputReader, tabFormats } from "./OutputReader";
import { WritingPreferences } from "../brand/WritingPreferences";
import { emptyWritingPreference, readBrand, writingBrand, type WritingPreferenceDraft } from "../brand/brand-response";
import { accessMessage } from "../account/access-message";

const emptyTextControls: SourceDraft = { focus: "", start: "", end: "" };
const missingThreadChoice = "Choose maximum posts and numbering before generating.";
export function GenerationPanel({
  api,
  project,
  createMount = null,
  onOpenDetails,
}: {
  api: StudioApi;
  project: Project;
  createMount?: HTMLElement | null;
  /** Opens Project details, where the expired-video Restore callout lives. */
  onOpenDetails: () => void;
}) {
  const { user } = useSession();
  const creationFormId = useId();
  const [controlEdits, setControlEdits] = useState<GenerationDefaults>({});
  const [sourceDrafts, setSourceDrafts] = useState<Partial<Record<Format, SourceDraft>>>({});
  // Field errors (focus, source window) render inline under that field; anything else stays at the top of Step 2.
  const [controlError, setControlError] = useState<{ message: string; field?: "focus" | "window" } | null>(null);
  const controlErrorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!controlError) return;
    const field = controlError.field === "focus" ? `focus-${selectedFormat}` : controlError.field === "window" ? `${selectedFormat}-start` : null;
    const target = field ? document.getElementById(field) : controlErrorRef.current;
    // A field revealed in this commit (the opening Source range <details>) is only focusable once a frame has rendered.
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => target?.focus()); });
    return () => cancelAnimationFrame(frame);
  }, [controlError]);
  const [creationOpen, setCreationOpen] = useState(false);
  const [selectedFormat, setSelectedFormat] = useState<Format | null>(null);
  // "format:cost" of a dismissed low-credits notice; a new format or cost shows it again.
  const [lowDismissed, setLowDismissed] = useState<string | null>(null);
  const [writingDrafts, setWritingDrafts] = useState<Partial<Record<Format, WritingPreferenceDraft>>>({});
  const [accessRefresh, setAccessRefresh] = useState(0);
  const [clock, setClock] = useState(Date.now);
  const storage = useMemo(readSessionStorage, []);
  const pending = useMemo(
    () => pendingBatch(storage, user!.uid, project.id),
    [storage, user, project.id],
  );
  const transcriptPending = useMemo(() => pendingRetry(storage, user!.uid, project.id, "transcription"), [storage, user, project.id]);
  const [transcriptRequest, setTranscriptRequest] = useState(() => transcriptPending.read());
  const submitting = useRef(false);
  const transcriptSubmitting = useRef(false);
  const focusCreationFeedback = useRef(false);
  const handoffCreationFocus = useRef(false);
  const [acceptedCreationId, setAcceptedCreationId] = useState<string | null>(null);
  const [acceptedTranscriptId, setAcceptedTranscriptId] = useState<string | null>(null);
  const [request, setRequest] = useState(() => pending.read());
  const [batch, setBatch] = useState<Batch | null>(() => api.snapshot(`/v1/projects/${project.id}/generation`, readBatch));
  const [initialOutputs] = useState(() => api.snapshot(`/v1/projects/${project.id}/outputs`, value => readOutputs(value, project.id)));
  const [savedOutputs, setOutputs] = useState<Output[]>(() => initialOutputs ?? []);
  const outputs = useMemo(() => {
    const now = Math.max(clock, Date.now());
    return savedOutputs.filter(output => Date.parse(output.expiresAt) > now);
  }, [savedOutputs, clock]);
  const [availability, setAvailability] = useState<Availability | null>(() => api.snapshot(`/v1/projects/${project.id}/generation/availability`, readAvailability));
  const availabilityOperation = useRef<AbortController | null>(null);
  const availabilityCheckedAt = useRef(0);
  const [availabilityError, setAvailabilityError] = useState("");
  const [checkingAvailability, setCheckingAvailability] = useState(true);
  const [loaded, setLoaded] = useState(() => initialOutputs !== null);
  const [outputsKnown, setOutputsKnown] = useState(loaded);
  const [error, setError] = useState("");
  const [observationRetrying, setObservationRetrying] = useState(false);
  const [submissionError, setSubmissionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [transcriptError, setTranscriptError] = useState("");
  const [transcriptBusy, setTranscriptBusy] = useState(false);
  const [acceptedBatchId, setAcceptedBatchId] = useState<string | null>(() => batchActive(batch) ? batch!.id : null);
  const [refresh, setRefresh] = useState(0);
  const latestRefresh = useRef(refresh);
  latestRefresh.current = refresh;
  const minAcceptedRefresh = useRef(0);
  const [dismissedFailure, setDismissedFailure] = useState<string | null>(null);
  const [viewRequest, setViewRequest] = useState<{ feature: Format; sequence: number } | null>(null);
  const operation = useRef<AbortController | null>(null);
  const transcriptOperation = useRef<AbortController | null>(null);
  useEffect(() => () => {
    operation.current?.abort();
    transcriptOperation.current?.abort();
  }, []);
  useEffect(() => {
    let snapshot = { batch, outputs, known: outputsKnown };
    return observeOperation(api, async (signal, notice) => {
      const [progress, saved] = await readGenerationResults(api, project.id, signal, snapshot, notice);
      const failures = [progress, saved].filter(result => result.status === "rejected");
      const denial = failures.find(result => isAccessDenied(result.reason));
      if (denial) { setBatch(null); setOutputs([]); setOutputsKnown(false); setAvailability(null); setAcceptedCreationId(null); setAcceptedTranscriptId(null); throw denial.reason; }
      if (saved.status === "fulfilled") { setOutputs(saved.value); setOutputsKnown(true); }
      if (progress.status === "fulfilled") {
        setBatch(progress.value);
        if (batchActive(progress.value)) setAcceptedBatchId(progress.value!.id);
        if (refresh >= minAcceptedRefresh.current) {
          setAcceptedCreationId(null);
          setAcceptedTranscriptId(current => current && progress.value?.id === current && !batchActive(progress.value) ? current : null);
        }
      }
      snapshot = {
        batch: progress.status === "fulfilled" ? progress.value : snapshot.batch,
        outputs: saved.status === "fulfilled" ? saved.value : snapshot.outputs,
        known: saved.status === "fulfilled" || snapshot.known,
      };
      setLoaded(true);
      if (failures.length) throw failures[0]!.reason;
      const next = progress.status === "fulfilled" ? progress.value : null;
      return batchActive(next)
        ? { projectId: project.id, kind: "generation", id: next!.id } : null;
    }, (cause, retrying) => {
      setError(cause === null ? "" : `${errorMessage(cause)}${retrying ? " Checking progress again automatically." : ""}`);
      setObservationRetrying(retrying);
      if (cause && !retrying) { setAcceptedCreationId(null); setAcceptedTranscriptId(null); }
      if (cause) setLoaded(true);
    });
  }, [api, project.id, refresh, project.status]);
  const refreshAll = () => { setAccessRefresh(value => value + 1); setRefresh(value => value + 1); };
  const availabilityDeadlines = [
    availability?.lifecycle?.nextChangeAt,
    availability?.lifecycle?.trial.expiresAt,
    availability?.sourceExpiresAt,
    availability?.transcriptExpiresAt,
    availability?.access.active ? availability.access.expiresAt : null,
  ];
  const availabilityExpired = () => {
    const now = Math.max(clock, Date.now());
    return availabilityDeadlines.some(value => {
      const time = value ? Date.parse(value) : NaN;
      return time > availabilityCheckedAt.current && time <= now;
    });
  };
  const refreshAvailability = useCallback((blocking: boolean) => {
    // Focus and visibility can arrive together; keep the current read in flight.
    if (!blocking && availabilityOperation.current) return;
    availabilityOperation.current?.abort();
    const controller = new AbortController();
    availabilityOperation.current = controller;
    const checkedAt = Date.now();
    if (blocking) setCheckingAvailability(true);
    api(`/v1/projects/${project.id}/generation/availability`, controller.signal)
      .then(readAvailability)
      .then(value => { if (!controller.signal.aborted) { availabilityCheckedAt.current = checkedAt; setAvailability(value); setAvailabilityError(""); setCheckingAvailability(false); } })
      .catch(cause => {
        if (!isAbortError(cause, controller.signal)) {
          if (isAccessDenied(cause)) setAvailability(null);
          setAvailabilityError(errorMessage(cause));
          setCheckingAvailability(false);
        }
      })
      .finally(() => { if (availabilityOperation.current === controller) availabilityOperation.current = null; });
  }, [api, project.id]);
  useEffect(() => {
    refreshAvailability(true);
    return () => availabilityOperation.current?.abort();
  }, [refreshAvailability, project.status, accessRefresh, refresh]);
  useEffect(() => {
    const visible = () => {
      if (!document.hidden) {
        setClock(Date.now());
        refreshAvailability(false);
      }
    };
    window.addEventListener("focus", visible);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("focus", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refreshAvailability]);
  useEffect(() => {
    if (checkingAvailability) return;
    // A response may cross its own deadline in flight; revalidate once after that boundary.
    const delay = availabilityExpired() && !availabilityError ? 0 : retentionRefreshDelay([...availabilityDeadlines, ...savedOutputs.map(output => output.expiresAt)], Date.now());
    if (delay === null) { return; }
    const timer = setTimeout(() => {
      setClock(Date.now());
      setCheckingAvailability(true);
      // A retention boundary can change saved outputs too (while-paid access, expiry).
      refreshAll();
    }, delay);
    return () => clearTimeout(timer);
  }, [availability, savedOutputs, accessRefresh, checkingAvailability, availabilityError]);
  const observedActive = useRef<string | null>(null);
  const settled = useRef<string | null>(null);
  useEffect(() => {
    if (!batch) return;
    if (batchActive(batch)) {
      observedActive.current = batch.id;
    } else if (settled.current !== batch.id && (observedActive.current === batch.id || acceptedBatchId === batch.id || availability?.activeBatch)) {
      settled.current = batch.id;
      setAccessRefresh(value => value + 1);
    }
  }, [batch, acceptedBatchId, availability?.activeBatch]);
  async function start(feature?: Format) {
    if (busy || submitting.current || transcriptBusy || transcriptSubmitting.current) { return; }
    const savedPending = request ?? pending.read();
    if (!savedPending && (!feature || availabilityExpired() || !canGenerate || active || !availableFor(feature))) { return; }
    let controls: GenerationControls | undefined;
    if (!savedPending && availability?.controls?.available && feature) {
      try {
        controls = buildControls(feature, controlEdits, sourceDrafts[feature] ?? emptyTextControls, project.source.durationSeconds, availability.controls);
      } catch (cause) {
        setControlError({ message: errorMessage(cause), field: controlErrorField(cause) });
        return;
      }
    }
    const writingDraft = feature && feature !== "short_videos" ? writingDrafts[feature] : undefined;
    const brand = writingDraft ? writingBrand(writingDraft.mode, writingDraft.edits) : undefined;
    const next = savedPending ?? { key: createId(), selection: { [feature!]: 1 }, ...(controls ? { controls } : {}), ...(brand ? { brand } : {}) };
    try {
      // Keep the same request when a response is lost, including after a reload.
      pending.save(next);
    } catch {
      setSubmissionError("We could not save your request in this browser. Free up browser storage, then try again.");
      return;
    }
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    const { signal } = controller;
    submitting.current = true;
    setBusy(true);
    setSubmissionError(""); setControlError(null);
    try {
      setRequest(next);
      await api.submit(`/v1/projects/${project.id}/generate`, signal, {
        key: next.key, body: { outputs: next.selection, ...(next.controls ? { controls: next.controls } : {}), ...(next.brand ? { brand: next.brand } : {}) },
      }, accepted => {
        // The chooser shows "Starting..." until here, so a rejection stays inline beside the untouched inputs.
        focusCreationFeedback.current = outputs.length === 0;
        handoffCreationFocus.current = focusCreationFeedback.current;
        setCreationOpen(false);
        minAcceptedRefresh.current = latestRefresh.current + 1;
        setAcceptedCreationId(accepted.id);
        setAcceptedBatchId(accepted.id);
        setCheckingAvailability(true);
        try { pending.clear(next.key); } catch { /* Already accepted on server. */ }
        setRequest(null);
        setWritingDrafts({});
        setControlEdits({}); setSourceDrafts({}); setControlError(null);
        refreshAll();
      }, true);
    } catch (cause) {
      if (!isAbortError(cause, signal)) {
        setSubmissionError(errorMessage(cause));
        if (canReleaseSubmission(cause, "generation", savedPending !== null)) {
          try {
            pending.clear(next.key);
          } catch {
            setSubmissionError("We could not clear the saved request in this browser. Check its status before trying again.");
            return;
          }
          setRequest(null);
          refreshAll();
        } else {
          // Still pending: the workspace owns Retry / Discard for the saved request.
          setCreationOpen(false);
          if (cause instanceof ApiError && cause.status === 409 && ["generation_exists", "generation_in_progress"].includes(cause.code)) setRefresh((value) => value + 1);
        }
      }
    } finally {
      if (operation.current === controller) operation.current = null;
      if (!signal.aborted) { setBusy(false); submitting.current = false; }
    }
  }
  async function retryTranscript() {
    if (transcriptSubmitting.current || transcriptBusy || busy || submitting.current || (!transcriptRequest && !availability?.transcription?.retryAvailable)) return;
    const savedPending = transcriptPending.read();
    const key = transcriptRequest ?? savedPending ?? createId();
    try {
      transcriptPending.save(key);
    } catch {
      setTranscriptError("We could not save your request in this browser. Free up browser storage, then try again.");
      return;
    }
    const controller = new AbortController();
    transcriptOperation.current?.abort();
    transcriptOperation.current = controller;
    const { signal } = controller;
    transcriptSubmitting.current = true;
    setTranscriptBusy(true);
    setTranscriptError("");
    try {
      setTranscriptRequest(key);
      await api.submit(`/v1/projects/${project.id}/retry-transcription`, signal, { key, body: {} }, accepted => {
        minAcceptedRefresh.current = latestRefresh.current + 1;
        setAcceptedTranscriptId(accepted.id);
        setAcceptedBatchId(accepted.id);
        setCheckingAvailability(true);
        try { transcriptPending.clear(key); } catch { /* Already accepted on server. */ }
        setTranscriptRequest(null);
        refreshAll();
      }, true);
    } catch (cause) {
      if (!isAbortError(cause, signal)) {
        setTranscriptError(errorMessage(cause));
        if (canReleaseSubmission(cause, "transcription", savedPending !== null)) {
          try {
            transcriptPending.clear(key);
          } catch {
            setTranscriptError("We could not clear the saved request in this browser. Check its status before trying again.");
            return;
          }
          setTranscriptRequest(null);
        }
        refreshAll();
      }
    } finally {
      if (transcriptOperation.current === controller) transcriptOperation.current = null;
      if (!signal.aborted) { setTranscriptBusy(false); transcriptSubmitting.current = false; }
    }
  }
  async function discardRequest() {
    if (submitting.current || busy || transcriptBusy || !request || !await confirmDiscardPending()) return;
    try {
      pending.clear(request.key);
    } catch {
      setSubmissionError("We could not clear the saved request in this browser. Check its status before trying again.");
      return;
    }
    setRequest(null);
    setSubmissionError("");
  }
  async function discardTranscriptRequest() {
    if (transcriptSubmitting.current || transcriptBusy || busy || !transcriptRequest || !await confirmDiscardPending()) return;
    try {
      transcriptPending.clear(transcriptRequest);
    } catch {
      setTranscriptError("We could not clear the saved request in this browser. Check its status before trying again.");
      return;
    }
    setTranscriptRequest(null);
    setTranscriptError("");
  }
  const canGenerate = !availabilityExpired() && !availabilityError && !checkingAvailability && availability !== null && !availability.activeBatch;
  const active = batchActive(batch);
  const maximumFor = (key: Format) => threadMaximum(key, availability?.controls, controlEdits);
  const costFor = (key: Format) => (availability?.credits?.costs[key] ?? 0) * (maximumFor(key) ?? 1);
  const isThread = (key: Format) => key === "x_posts" && !!availability?.controls?.available && resolvedFields(key, availability.controls, controlEdits).mode === "thread";
  const threadUnavailable = (key: Format) => isThread(key) && availability?.controls?.threadAvailable === false;
  const availableFor = (key: Format) => !threadUnavailable(key) && maximumFor(key) !== null && availability?.outputs[key].available === true &&
    (!availability.credits || costFor(key) <= availability.credits.remaining);
  const selectedSummary = formats.filter(([key]) => (request?.selection[key] ?? 0) > 0)
    .map(([key]) => `${request!.selection[key]} × ${formatSingularLabel(key)}`).join(" · ");
  const latestFormats = batch ? [...new Set(batch.slots.map(slot => formatSingularLabel(slot.feature)))].join(" · ") : "";
  const readyBatch = !busy && !transcriptBusy && !request && !active && !availability?.activeBatch && batch && batch.id === acceptedBatchId && ["completed", "partial"].includes(batch.status) && batch.slots.some(slot => slot.status === "ready" && outputs.some(output => output.id === slot.id)) ? batch : null;
  const transcriptJob = isTranscriptionBatch(batch);
  const transcriptionConfigFailed =
    availability?.transcription?.errorCode === "transcription_configuration_failed" ||
    (transcriptJob && batch?.status === "failed" && batch.errorCode === "transcription_configuration_failed");
  const confirmingTranscript = acceptedTranscriptId !== null && acceptedTranscriptId === acceptedBatchId && (batch?.id !== acceptedBatchId || checkingAvailability);
  const transcriptRecovery = !!transcriptRequest || transcriptBusy || confirmingTranscript || transcriptJob && active || !request && !busy && !active && ["processing", "failed"].includes(availability?.transcription?.status ?? "");
  const confirmingGeneration = acceptedCreationId !== null && acceptedCreationId === acceptedBatchId && batch?.id !== acceptedBatchId;
  const temporary = busy || transcriptBusy || confirmingTranscript || !!transcriptRequest || !!request || active || !!availability?.activeBatch || confirmingGeneration;
  const reset = !temporary && generationWasReset(batch);
  const resetMessage = canGenerate && formats.some(([key]) => availableFor(key))
    ? "Previous generation was reset. You can create again."
    : "Previous generation was reset";
  const checking = !availability;
  const access = availability && accessMessage(availability.access, availability.lifecycle);
  const exhausted = formats.filter(([key]) => availability?.outputs[key].reason === "allowance_exceeded");
  const activeFormats = request ? formats.filter(([key]) => (request.selection[key] ?? 0) > 0).map(([key]) => formatSingularLabel(key)).join(" · ")
    : batch?.id === acceptedBatchId ? latestFormats : "";
  const sharedMessage = request && !busy ? "Confirm the pending request before creating more content."
    : transcriptRecovery && temporary ? "Preparing transcript. You can create content when it is ready."
    : temporary ? `${activeFormats || "Content"} ${!request && active && batch?.status === "queued" ? "is waiting to start" : "is being created"}. You can create more when it finishes.`
    : exhausted.length === formats.length ? "An allowance limit prevents new creation. Your saved content is still available."
    : exhausted.length ? "An allowance limit affects some formats. You can still create available formats and open saved content." : "";
  const checked = !checkingAvailability && !checking && !availabilityError;
  const sourceBlocked = checked && Object.values(availability!.outputs).some(item => item.reason === "requires_reimport");
  const excluded = checked && Object.values(availability!.outputs).some(item => item.reason === "feature_not_in_plan");
  const restriction = !temporary && checked ? access ? {
    ...access, href: "/usage", action: "View access details",
  } : exhausted.length ? {
    title: "Allowance limit reached", detail: sharedMessage, href: "/usage", action: "View usage",
  } : sourceBlocked ? {
    // No href: the action opens Project details, where the Restore callout lives.
    title: "Stored video expired. Written formats still work", detail: "", href: null, action: "Restore video",
  } : excluded ? {
    title: "Some formats aren't included in your access", detail: "You can create the available formats and open any saved content.", href: "/usage", action: "View access details",
  } : null : null;
  function viewSaved(feature: Format) {
    setViewRequest(current => ({ feature, sequence: (current?.sequence ?? 0) + 1 }));
  }
  const sourceNeedsAttention = importPending(project) || project.status === "failed";
  const motion = useReadyMotion(loaded && (!sourceNeedsAttention || outputs.length > 0 || temporary));
  const generationFeedback = !importPending(project) && !transcriptRecovery && (busy || request || confirmingGeneration || !transcriptJob && (active || availability?.activeBatch || batch?.status === "failed" || (batch?.status === "partial" && !readyBatch)));
  useLayoutEffect(() => {
    if (!focusCreationFeedback.current) return;
    focusCreationFeedback.current = false;
    // The first creation replaces its chooser; retain focus only for this user action.
    motion.current?.querySelector<HTMLElement>(".generation-feedback")?.focus();
  }, [generationFeedback, busy, creationOpen, motion]);
  const empty = (!project.preparation || availability?.transcriptAvailable === true) && loaded && outputsKnown && outputs.length === 0 && !temporary && !transcriptRecovery && !generationFeedback && !transcriptionConfigFailed && availability?.transcription?.reason !== "transcription_not_retryable";
  const descriptions: Record<Format, string> = {
    x_posts: "Single post or thread", linkedin_posts: "A post written for LinkedIn",
    blogs: "A long-form editorial article", newsletters: "The highlights as an email",
    carousels: "Slides as square images", short_videos: "A vertical clip cut from video",
  };
  const lowCredits = (key: Format) => !temporary && !!availability?.credits && costFor(key) > availability.credits.remaining;
  // Short card copy for H1-C2; the full reason shows in Step 2.
  function cardRestriction(key: Format): { reason: string; detail: string } | null {
    if (!formatReason(key)) return null;
    if (availability?.outputs[key].reason === "requires_reimport") return { reason: "Video expired", detail: "Restore video to cut clips" };
    if (lowCredits(key)) return { reason: "Low credits", detail: `Needs ${pluralize(costFor(key), "credit")}` };
    return access && formatReason(key) === access.label ? { reason: access.label, detail: descriptions[key] } : { reason: "Unavailable", detail: formatReason(key) };
  }
  // Mobile CTA suffix: "Up to 5 cr" for threads, "2 credits" otherwise.
  function mobileCost(key: Format) {
    if (!availability?.credits || maximumFor(key) === null) return null;
    return (maximumFor(key) ?? 1) > 1 ? `Up to ${costFor(key)} cr` : pluralize(costFor(key), "credit");
  }
  function formatReason(key: Format) {
    const reason = availability?.outputs[key].reason;
    return availabilityError ? "Availability could not be checked"
      : threadUnavailable(key) ? "Threads are unavailable for this account. Choose Single post."
      : maximumFor(key) === null ? missingThreadChoice
      : access ? access.label
      : !temporary && availability?.credits && costFor(key) > availability.credits.remaining ? "Not enough creation credits"
      : reason && !["available", "generation_in_progress"].includes(reason) ? availabilityMessages[reason]
      : "";
  }
  function costLabel(key: Format) {
    if (availabilityError) return "Cost unavailable";
    if (!availability) return "Loading cost";
    if (!availability.credits) return "Cost unavailable";
    if (maximumFor(key) === null) return "Choose thread options to see cost";
    const cost = costFor(key);
    return `${(maximumFor(key) ?? 1) > 1 ? "Up to " : ""}${pluralize(cost, "credit")}`;
  }
  const lowKey = selectedFormat && `${selectedFormat}:${costFor(selectedFormat)}`;
  // Dismissing the low-credits notice fades and folds it away so the controls below glide up instead of jumping.
  // Missing thread choices stay with the quiet inline hints and the disabled CTA, not an amber banner.
  const showNotice = !!selectedFormat && !!formatReason(selectedFormat) && formatReason(selectedFormat) !== missingThreadChoice && !(lowCredits(selectedFormat) && lowDismissed === lowKey);
  const noticeShown = useExitPresence(showNotice, "content");
  // Continue observing saved outputs and pending operations while import owns the page (after every hook).
  if (sourceNeedsAttention && outputs.length === 0 && !temporary) {
    return loaded && !outputsKnown && error ? <InlineNoticeBanner tone="danger" className="mx-6 mt-4 max-md:mx-4" action={<Button variant="outline" size="sm" onClick={() => setRefresh(value => value + 1)}>Refresh results</Button>}>
      Saved content could not be checked. Your import status is shown above.
    </InlineNoticeBanner> : null;
  }
  // Cached only: Settings > Brand fills this; a cold project page never reads /v1/brand.
  const savedBrand = api.snapshot("/v1/brand", readBrand);
  // Figma notice: px12/py10, 16px icon, one 12px line.
  const notice = "px-3 py-2.5 [&>div]:text-label [&>span]:h-4 [&>span>svg]:size-4";
  const restoreAction = <button type="button" className={cn("inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 font-[inherit] text-warning hover:underline", tapArea)} onClick={() => { setCreationOpen(false); onOpenDetails(); }}>Restore video<Icon name="arrow-right" size={12} /></button>;
  const choices = <div className="generation-options flex flex-col gap-3">
    {restriction ? <InlineNoticeBanner tone="warning" className={notice} icon={restriction.href === null ? "triangle-alert" : undefined}
      action={restriction.href === null
        ? restoreAction
        : <a className={cn("inline-flex items-center gap-1 text-warning no-underline hover:underline", tapArea)} href={restriction.href}>{restriction.action}<Icon name="arrow-right" size={12} /></a>}>
      {restriction.detail ? <><strong className="font-medium">{restriction.title}</strong>. {restriction.detail}</> : restriction.title}
    </InlineNoticeBanner> : sharedMessage && <p className="m-0 rounded-md bg-subtle px-3 py-2 text-label text-muted-foreground" role="status">{sharedMessage}</p>}
    {availabilityError && <InlineNoticeBanner tone="warning" className={notice} action={<Button variant="link" size="xs" className={cn("h-auto px-0 text-label text-warning", tapArea)} onClick={() => setAccessRefresh(value => value + 1)}>Retry availability check</Button>}>
      <strong className="font-medium">Availability couldn't be checked</strong>. Retry to see the available formats and costs.
    </InlineNoticeBanner>}
    {!selectedFormat ? <div className="grid grid-cols-3 gap-3 max-md:grid-cols-2 max-sm:gap-2.5">
      {tabFormats.map(([key]) => {
        const limited = cardRestriction(key);
        return <FormatChoiceCard key={key} format={key} title={formatSingularLabel(key)} cost={key === "x_posts" && availability?.credits && (maximumFor(key) ?? 1) === 1 ? `From ${costLabel(key)}` : costLabel(key)}
          description={limited?.detail ?? descriptions[key]} reason={limited?.reason}
          onChoose={() => chooseFormat(key)} />;
      })}
    </div> : <>
      <form id={creationFormId} className="flex flex-col gap-3" onSubmit={event => { event.preventDefault(); void start(selectedFormat); }}>
        {availability?.controls?.available && availability.controls.defaultsStatus === "unavailable" && <p role="status" className="m-0 text-label text-warning">Saved defaults could not be loaded. Built-in defaults and your explicit choices will be used.</p>}
        {controlError && !controlError.field && <p ref={controlErrorRef} id="generation-control-error" role="alert" tabIndex={-1} className="m-0 text-ui text-destructive">{controlError.message}</p>}
        {submissionError && !request && <p role="alert" className="m-0 text-ui text-destructive">{submissionError}</p>}
        {noticeShown && <InlineNoticeBanner tone="warning" className={cn(notice, "[--notice-collapse:-0.75rem]")} data-unfold {...(!showNotice && { role: undefined, "aria-hidden": true, "data-closing": "true" })}
          action={availability?.outputs[selectedFormat].reason === "requires_reimport" ? restoreAction : lowCredits(selectedFormat) ? <span className="flex items-center gap-3">
            <a className={cn("inline-flex items-center gap-1 text-warning no-underline hover:underline", tapArea)} href="/usage">View usage<Icon name="arrow-right" size={12} /></a>
            <Button type="button" variant="ghost" size="icon-xs" className={cn("text-warning hover:bg-warning-border hover:text-warning", tapArea)} aria-label="Dismiss credits notice" onClick={() => setLowDismissed(lowKey)}><Icon name="close" /></Button>
          </span> : undefined}>
          {lowCredits(selectedFormat) && availability?.credits
            ? `Not enough credits${isThread(selectedFormat) ? ` for up to ${maximumFor(selectedFormat)} posts` : ""} (${availability.credits.remaining} left, needs ${costFor(selectedFormat)})`
            : formatReason(selectedFormat)}
        </InlineNoticeBanner>}
        {/* Cold Step 2: compact rows hold the space until availability lands. */}
        {!availability && !availabilityError && <div className="grid gap-3" aria-hidden="true">{[0, 1, 2].map(row => <SkeletonBlock key={row} className="h-11 rounded-sm" />)}</div>}
        {availability?.controls?.available && <CreationOptions format={selectedFormat} options={availability.controls} value={controlEdits} duration={project.source.durationSeconds} error={controlError} onChange={value => { setControlEdits(value); setControlError(null); }} source={sourceDrafts[selectedFormat] ?? emptyTextControls} onSourceChange={value => { setSourceDrafts(current => ({...current, [selectedFormat]: value})); setControlError(null); }} moments={selectedFormat === "short_videos" ? availability.moments : undefined} disabled={temporary} />}
        {/* Inside the form so Enter in its fields submits. */}
        {selectedFormat !== "short_videos" && (
          <WritingPreferences
            key={selectedFormat}
            prefix={`creation-${selectedFormat}`}
            options={availability?.preferences ?? null}
            saved={savedBrand}
            disabled={temporary}
            value={writingDrafts[selectedFormat] ?? emptyWritingPreference}
            onChange={value => setWritingDrafts(current => ({ ...current, [selectedFormat]: value }))}
          />
        )}
      </form>
      {outputs.some(output => output.feature === selectedFormat) && <Button type="button" variant="link" size="xs" className={cn("h-auto w-fit px-0", tapArea)} onClick={() => { handoffCreationFocus.current = true; viewSaved(selectedFormat); setCreationOpen(false); }}>View saved {formatSingularLabel(selectedFormat)}</Button>}
    </>}
  </div>;
  const creditsLeft = availability?.credits ? <span className={(selectedFormat ? lowCredits(selectedFormat) : formats.some(([key]) => lowCredits(key))) ? "text-warning" : undefined}>{pluralize(availability.credits.remaining, "credit")} left</span> : undefined;
  // With saved outputs on screen, simple progress and failure move into the floating pill.
  const failedFeature = batch?.slots.find(slot => slot.status === "failed")?.feature ?? null;
  const failureKey = batch?.id ?? "";
  const failedCount = batch?.slots.filter(slot => slot.status === "failed").length ?? 0;
  const readyFeature = batch?.slots.find(slot => slot.status === "ready" && outputs.some(output => output.id === slot.id))?.feature;
  const restoringDrafts = outputs.length > 0 && project.importIntent === "source_restore" && importPending(project);
  const pill = restoringDrafts ? <FloatingStatusPill status="generating" label="Restoring source video..." detail="Drafts stay available" />
    : outputs.length > 0 && generationFeedback && request && !busy ? <FloatingStatusPill status="warning" label="Couldn't confirm request" actions={[{ label: "Check status", onClick: () => void start() }, { label: "Discard", onClick: () => void discardRequest() }]} />
    : outputs.length > 0 && generationFeedback && !(error && observationRetrying)
    ? temporary
      ? <FloatingStatusPill status="generating" label={request ? `Starting ${activeFormats || "your content"}...` : active ? generationHeadline(batch!, latestFormats) : "Generating content..."} detail="Updates automatically" />
      : reset ? <FloatingStatusPill status="failed" label={resetMessage} onDismiss={() => setDismissedFailure(failureKey)} />
      : batch?.status === "partial" ? <FloatingStatusPill status="warning" label={`${batch.slots.length - failedCount} of ${batch.slots.length} ready · ${failedCount} couldn't finish`}
          actions={readyFeature ? [{ label: "View", arrow: true, onClick: () => viewSaved(readyFeature) }] : []} onDismiss={() => setDismissedFailure(failureKey)} />
      : <FloatingStatusPill status="failed" label={`${failedFeature ? formatSingularLabel(failedFeature) : "Content"} couldn't finish · 0 credits`}
          actions={failedFeature ? [{ label: "Adjust options", onClick: () => openCreate(failedFeature) }] : []} onDismiss={() => setDismissedFailure(failureKey)} />
    : null;
  const generatingFormats = active && batch ? [...new Set(batch.slots.filter(slot => slot.status === "pending").map(slot => slot.feature))] : [];
  function chooseFormat(format: Format | null) {
    setSelectedFormat(format); setControlError(null); setSubmissionError(""); setLowDismissed(null);
  }
  function openCreate(format: Format) {
    chooseFormat(format); setCreationOpen(true);
  }
  // Create content waits for import/transcription and is disabled while a batch runs.
  const preparing = importPending(project) && project.importIntent !== "source_restore" || project.status === "source_ready" && (project.preparation === "pending" || project.preparation === "transcribing");
  const chooser = <CreateContentChooser triggerMount={preparing ? null : createMount} triggerDisabled={active || !!availability?.activeBatch || busy} open={creationOpen} onOpenChange={setCreationOpen}
    onCloseAutoFocus={event => { if (handoffCreationFocus.current) { event.preventDefault(); handoffCreationFocus.current = false; } }}
    onOpen={() => chooseFormat(null)}
    title={selectedFormat ? formatSingularLabel(selectedFormat) : "Create content"}
    subtitle={selectedFormat ? undefined : "Choose a format for this video"}
    credits={creditsLeft}
    onBack={selectedFormat ? () => chooseFormat(null) : undefined}
    footer={selectedFormat ? <>
      {/* Mobile merges the cost into the CTA label instead. */}
      <p role="status" className="m-0 min-w-0 font-mono text-mono font-medium text-text-subtle max-sm:hidden">{lowCredits(selectedFormat) ? `${pluralize(costFor(selectedFormat), "credit")} required` : costLabel(selectedFormat)}</p>
      <Button type="submit" form={creationFormId} className="h-11 shrink-0 rounded-sm px-4 text-ui disabled:bg-subtle disabled:text-text-subtle md:h-11 min-[835px]:h-9 max-sm:w-full" disabled={!canGenerate || temporary || !availableFor(selectedFormat)}>
        {busy ? "Starting..." : checkingAvailability && !temporary ? "Checking availability..." : <>
          Create {isThread(selectedFormat) ? "thread" : formatSingularLabel(selectedFormat).replace(/^(?!LinkedIn|X)./, letter => letter.toLowerCase())}
          {mobileCost(selectedFormat) && <span className="sm:hidden">· {mobileCost(selectedFormat)}</span>}
        </>}
      </Button>
    </> : undefined}>{choices}</CreateContentChooser>;
  const transcriptFeedback = !importPending(project) && (transcriptRecovery || transcriptionConfigFailed || !!transcriptError || transcriptJob && availability?.transcriptAvailable === true && batch?.status === "completed" && batch.id === acceptedBatchId && !temporary && !transcriptError || availability?.transcription?.reason === "transcription_not_retryable");
  // Import, transcription and first-generation states own the stage; the workspace skeleton never stacks under them.
  const loadError = error && (!temporary || !observationRetrying) ? error : "";
  const stageOwned = sourceNeedsAttention || transcriptFeedback || generationFeedback && !pill;
  return (
    <div ref={motion} className={`project-workspace${empty ? " project-generation-empty" : ""}`}>
      {loaded && chooser}
      {createMount && !loaded && !preparing && createPortal(<span className="skeleton skeleton-button" aria-hidden="true" />, createMount)}
      {!temporary && checked && access && <AccessBanner className="mb-6">{access.banner}</AccessBanner>}
      {/* Results and availability load errors share one banner and one Retry. */}
      {(loadError || availabilityError) && <InlineNoticeBanner tone="danger" className="mb-4"
        action={loadError ? <Button variant="outline" size="sm" onClick={refreshAll}>Refresh results</Button> : <Button variant="outline" size="sm" onClick={() => setAccessRefresh(value => value + 1)}>Retry availability check</Button>}>
        {loadError || "We could not check which formats are available. Saved results remain available."}
      </InlineNoticeBanner>}

      {batch?.id === acceptedBatchId && batch.brand?.status === "unavailable" && <p className="quiet-note" role="status">Saved brand preferences couldn't be loaded for this creation. Any changes you supplied for this creation were kept.</p>}
      {submissionError && !request && !creationOpen && <InlineNoticeBanner tone="danger" className="mb-4">{submissionError}</InlineNoticeBanner>}
      {transcriptFeedback && <div className={`generation-status generation-feedback generation-transcription-feedback${outputs.length === 0 ? " project-first-generation" : ""}${(availability?.transcription?.status === "failed" || transcriptionConfigFailed) && !temporary ? " generation-feedback-warning" : ""}`} role="status" tabIndex={-1} aria-busy={!transcriptRequest && (transcriptBusy || confirmingTranscript || active || availability?.transcription?.status === "processing")}>
        {transcriptRequest && !transcriptBusy ? <CircleAlert className="generation-feedback-symbol" size={16} strokeWidth={1.5} aria-hidden="true" /> : !transcriptRequest && (transcriptBusy || confirmingTranscript || active || availability?.transcription?.status === "processing") && <span className="generation-spinner" aria-hidden="true" />}
        <div className="generation-feedback-copy"><p>{transcriptRequest ? transcriptBusy ? "Starting transcript retry..." : "We couldn't confirm whether the transcript retry started" : transcriptBusy || confirmingTranscript || active && transcriptJob || availability?.transcription?.status === "processing" ? outputs.length === 0 ? "Transcribing your video" : "Preparing transcript…" : transcriptionConfigFailed ? "Transcription is awaiting setup" : availability?.transcription?.reason === "transcription_not_retryable" ? "This video could not be transcribed" : availability?.transcription?.status === "failed" ? "Couldn't transcribe this video" : "Transcript ready"}</p>
          <small>{transcriptRequest && !transcriptBusy ? "Check this request again safely; it won't start a duplicate." : temporary && transcriptJob && batch?.status === "queued" ? "Your transcript is in the queue." : temporary && transcriptJob && batch?.transcriptionStage ? transcriptionStageMessages[batch.transcriptionStage] : temporary ? outputs.length ? "You can keep reading saved content. This page updates automatically." : "Preparing your transcript · Safe to leave, updates live" : transcriptionConfigFailed ? "Transcription isn't configured right now. Your saved content is still available; try again later." : availability?.transcription?.reason === "transcription_not_retryable" ? "Open the original to check the video, or import another source." : availability?.transcription?.reason === "generation_not_configured" ? "Transcription is currently unavailable. Your saved content is still available." : availability?.transcription?.status === "failed" ? "Transcription was interrupted before it finished. Retrying uses your imported video, with no extra minutes or credits." : "Choose a format in Create content when you're ready."}</small>
          {outputs.length === 0 && (project.preparation === "pending" || project.preparation === "transcribing") && <><StepTracker current={1} /><span className="progress-indeterminate" aria-hidden="true"><span /></span></>}
          {transcriptError && <small className="state-error">{transcriptError}</small>}
          {availability?.transcription?.status === "failed" && !transcriptionConfigFailed && availability.transcription.reason !== "transcription_not_retryable" && !temporary && <div className="source-recovery-links">
            {project.sourceUrl && <><a className="text-link source-recovery-link" href={project.sourceUrl} target="_blank" rel="noopener noreferrer">Open original video <span className="sr-only">(opens in a new tab)</span><Icon name="external" size={12} /></a><span aria-hidden="true" className="text-text-subtle">·</span></>}
            <details className="source-error-details"><summary>Error details</summary><p>Error reference: {availability.transcription.errorCode ?? "unknown"}</p></details>
          </div>}
          {!transcriptionConfigFailed && availability?.transcription?.reason === "transcription_not_retryable" && (project.sourceUrl ? <a className="text-link source-recovery-link" href={project.sourceUrl} target="_blank" rel="noopener noreferrer">Open original video <span className="sr-only">(opens in a new tab)</span><Icon name="external" size={16} /></a> : <a className="text-link source-recovery-link" href={`/projects/${project.id}/settings`}>View source in project settings</a>)}
          {error && observationRetrying && <small className="state-warning">Progress could not be updated. Reconnecting to check progress.</small>}
        </div>
        {(transcriptRequest || (!transcriptionConfigFailed && availability?.transcription?.retryAvailable)) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button size="sm" variant={outputs.length === 0 ? "default" : "outline"} className={outputs.length === 0 ? systemActionClass : undefined} disabled={transcriptBusy || confirmingTranscript || busy || active || checkingAvailability} onClick={() => void retryTranscript()}>
              {!transcriptBusy && !transcriptRequest && <Icon name="rotate-cw" className="size-3.5" />}{transcriptBusy ? "Starting retry..." : transcriptRequest ? "Check retry status" : "Retry transcription"}
            </Button>
            {transcriptRequest && !transcriptBusy && (
              <Button type="button" size="sm" variant="link" className="h-auto px-1" onClick={discardTranscriptRequest}>
                Discard saved request
              </Button>
            )}
          </div>
        )}
        {!transcriptionConfigFailed && availability?.transcription?.reason === "transcription_not_retryable" && <Button asChild size="sm" variant="outline"><a href="/projects">Choose another source</a></Button>}
      </div>}
      {generationFeedback && !pill && <div className={`generation-status generation-feedback${outputs.length === 0 ? " project-first-generation" : ""}${request && !busy ? " generation-feedback-warning" : reset ? " generation-feedback-reset" : batch?.status === "failed" && !temporary ? " generation-feedback-error" : ""}`} role="status" tabIndex={-1} aria-live="polite">
        {temporary && !(request && !busy) ? <span className="generation-spinner" aria-hidden="true" />
          : reset ? <RotateCcw className="generation-feedback-symbol" size={16} strokeWidth={1.5} aria-hidden="true" />
          : <CircleAlert className="generation-feedback-symbol" size={16} strokeWidth={1.5} aria-hidden="true" />}
        <div className="generation-feedback-copy"><p>{request ? busy ? `Starting ${activeFormats || "your content"}...` : "We couldn't confirm whether it started"
          : active ? generationHeadline(batch!, latestFormats)
          : busy || availability?.activeBatch || confirmingGeneration ? "Generating content..." : reset ? resetMessage : batch?.status === "partial" ? "Some content could not finish" : generationFailureMessage(batch)}</p>
          <small>{request && !busy ? "Retrying this request won't create a duplicate"
            : active ? batch?.status === "queued" ? "Waiting to start" : batch?.status === "transcribing" ? "Preparing transcript" : outputs.length ? "You can keep reading your saved content" : "Your first draft will appear here automatically. Safe to leave."
            : busy || availability?.activeBatch || confirmingGeneration ? "Checking its progress" : reset ? "Your video and saved content are unchanged" : outputs.length ? "Your saved content is still available. You can choose a format to try a new request." : "Choose a format in Create content to try again"}</small>
          {outputs.length === 0 && temporary && !(request && !busy) && <><span className="progress-indeterminate" aria-hidden="true"><span /></span><small>Updates live · Usually under 30 seconds</small></>}
          {error && temporary && observationRetrying && <small className="state-warning">Progress or results could not be updated. Reconnecting to check progress.</small>}
          {request && !busy && <small>{selectedSummary}{submissionError ? ` · ${submissionError}` : ""}</small>}
        </div>
        {outputs.length === 0 && !temporary && !reset && !request && batch?.status === "failed" && (
          <Button size="sm" className={cn("shrink-0", systemActionClass)} onClick={() => failedFeature ? openCreate(failedFeature) : (chooseFormat(null), setCreationOpen(true))}>
            {failedFeature ? "Adjust options" : "Choose a format"}
          </Button>
        )}
        {request && !busy && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={() => void start()}>Retry request</Button>
            <Button type="button" variant="link" size="sm" className="h-auto px-1" onClick={discardRequest}>Discard saved request</Button>
          </div>
        )}
      </div>}
      {request?.controls && <CreationControlsSummary controls={request.controls} selection={request.selection} />}
      {availability && outputs.length === 0 && Object.values(availability.outputs).some(item => item.reason === "requires_reimport") && <p className="quiet-note">New video clips require the original video. <Button variant="link" size="xs" className={cn("h-auto px-0 align-baseline text-[length:inherit]", tapArea)} onClick={onOpenDetails}>Restore video</Button></p>}
      {!loaded && outputs.length === 0 && !stageOwned && <PageSkeleton kind="project" label="Loading saved content" />}
      <OutputReader
        api={api}
        projectId={project.id}
        outputs={outputs}
        readyBatch={readyBatch}
        viewRequest={viewRequest}
        generating={generatingFormats}
        status={!restoringDrafts && !temporary && dismissedFailure === failureKey ? null : pill}
        onCreate={loaded ? openCreate : undefined}
      />
      {loaded && !outputsKnown && <section className="results-section" aria-labelledby="saved-content-heading">
        <div className="section-heading"><h2 id="saved-content-heading" tabIndex={-1}>Saved content</h2></div>
        <p className="quiet-note">Saved content could not be loaded. Refresh results to try again.</p>
      </section>}
      {empty && <section className="workspace-empty" aria-labelledby="saved-content-heading">
        <div className="workspace-empty-paper">
          <Sheets compact />
          <div className="workspace-empty-intro"><h2 id="saved-content-heading" tabIndex={-1}>What would you like to create first?</h2>
            <p>Choose a format to create your first draft</p></div>
          <div className="flex max-w-[460px] flex-wrap justify-center gap-2">
            {tabFormats.map(([key]) => <Button key={key} variant="outline" size="sm" className={cn("rounded-full hover:shadow-[var(--elev-1)] md:max-lg:h-11", cardRestriction(key) && "text-muted-foreground opacity-70")} onClick={() => openCreate(key)}>
              <Icon name={formatMeta[key].icon} />{formatSingularLabel(key)}
              {mobileCost(key) && <span className="font-mono text-mono text-text-subtle">· {mobileCost(key)}</span>}
            </Button>)}
          </div>
          {availability?.credits && <p className="mt-4 mb-0 font-mono text-mono text-text-subtle">{pluralize(availability.credits.remaining, "credit")} remaining</p>}
        </div>
      </section>}
    </div>
  );
}
