import { Check, ChevronRight, Download, Scan } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useContentMotion } from "../../shared/ui/motion";
import { useEffect, useRef, useState } from "react";
import { errorMessage, isAbortError, type StudioApi } from "../../shared/api/client";
import { formatDateTime, pluralize } from "../../shared/lib/format";
import { formatLabel, outputThread, threadPostText, type Batch, type Format, type Output } from "./generation-response";
import { VideoSafeZones } from "./VideoSafeZones";

function PrivateAsset({
  api,
  asset,
  index,
  total,
  expiresAt,
}: {
  api: StudioApi;
  expiresAt: string;
  asset: NonNullable<Output["assets"]>[number];
  index: number;
  total: number;
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [showSafeZones, setShowSafeZones] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let ownedUrl = "";
    setUrl("");
    setError("");
    api
      .blob(asset.downloadPath, asset.contentType, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) { return; }
        if (Date.parse(expiresAt) <= Date.now()) {
          setError("This file has expired and is no longer available.");
          return;
        }
        ownedUrl = URL.createObjectURL(blob);
        setUrl(ownedUrl);
      })
      .catch((cause) => {
        if (!isAbortError(cause, controller.signal)) setError(errorMessage(cause));
      });
    return () => {
      controller.abort();
      if (ownedUrl) URL.revokeObjectURL(ownedUrl);
    };
  }, [api, asset.downloadPath, asset.contentType, expiresAt, attempt]);
  const isImage = asset.contentType === "image/png";
  return (
    <div className={isImage ? "slide-preview" : "clip-preview"}>
      {error ? (
        <div role="alert">
          <p>{error}</p>
          <Button variant="outline" size="sm"
            onClick={() => setAttempt((v) => v + 1)}
          >
            Retry
          </Button>
        </div>
      ) : !url ? (
        <p role="status">Opening private file…</p>
      ) : (
        <>
          {isImage ? (
            <>
              <img src={url} alt={`Slide ${index + 1} of ${total}`} />
              <Button asChild variant="outline" size="sm"><a
                href={url}
                download={`${asset.id}.png`}
              >
                Download PNG <Download size={16} strokeWidth={1.5} aria-hidden="true" />
              </a></Button>
            </>
          ) : (
            <>
              <div className="clip-frame">
                <video src={url} controls preload="metadata" playsInline aria-label="Short video preview" />
                {showSafeZones && <VideoSafeZones />}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button asChild variant="outline" size="sm"><a
                  href={url}
                  download={`${asset.id}.mp4`}
                >
                  Download MP4 <Download size={16} strokeWidth={1.5} aria-hidden="true" />
                </a></Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={showSafeZones}
                  className={showSafeZones ? "border-primary bg-accent/60 text-foreground" : undefined}
                  onClick={() => setShowSafeZones(value => !value)}
                >
                  <Scan size={16} strokeWidth={1.5} aria-hidden="true" />
                  {showSafeZones ? "Hide safe zones" : "Show safe zones"}
                </Button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
export function OutputReader({
  outputs,
  api,
  projectId,
  readyBatch,
  viewRequest,
}: {
  outputs: Output[];
  api: StudioApi;
  projectId: string;
  readyBatch?: Batch | null;
  viewRequest?: { feature: Format; sequence: number } | null;
}) {
  const [viewedReadyIds, setViewedReadyIds] = useState<string[]>([]);
  const [selected, setSelected] = useState(() => outputs[0]?.id ?? "");
  useEffect(() => {
    setSelected(current => outputs.some(output => output.id === current) ? current : outputs[0]?.id ?? "");
  }, [outputs]);
  const [notice, setNotice] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const [busy, setBusy] = useState(false);
  const output = outputs.find((o) => o.id === selected) ?? outputs[0];
  const motion = useContentMotion(selected);
  const focusRequested = useRef(false);
  useEffect(() => {
    if (focusRequested.current) {
      motion.current?.focus();
      focusRequested.current = false;
    }
  }, [selected, motion]);
  function focusOutput(id: string) {
    setNotice(null);
    if (id === selected) motion.current?.focus();
    else { focusRequested.current = true; setSelected(id); }
  }
  useEffect(() => {
    if (!viewRequest) return;
    const target = outputs.find(item => item.id === selected && item.feature === viewRequest.feature)
      ?? outputs.find(item => item.feature === viewRequest.feature);
    if (!target) return;
    focusOutput(target.id);
    // Only an explicit View action changes the reader's selection.
  }, [viewRequest]);
  const readyOutputs = readyBatch?.slots.filter(slot => slot.status === "ready")
    .flatMap(slot => outputs.filter(output => output.id === slot.id && !viewedReadyIds.includes(output.id))) ?? [];
  const downloadOperation = useRef<AbortController | null>(null);
  const downloadTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copyVersion = useRef(0);
  useEffect(
    () => () => {
      downloadOperation.current?.abort();
      downloadOperation.current = null;
    },
    [api, output?.id, output?.expiresAt],
  );
  useEffect(
    () => () => {
      copyVersion.current++;
      clearTimeout(copyTimer.current);
      downloadTimers.current.forEach((timer, url) => {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
      });
      downloadTimers.current.clear();
    },
    [],
  );
  useEffect(() => { copyVersion.current++; clearTimeout(copyTimer.current); setBusy(false); setNotice(null); }, [api, output?.id, output?.expiresAt]);
  if (!output) return null;
  const thread = outputThread(output);
  const outputLabel = (item: Output) => outputThread(item) ? "X thread" : formatLabel(item.feature);
  async function copy(text: string) {
    const version = ++copyVersion.current;
    clearTimeout(copyTimer.current);
    setNotice(null);
    try {
      await navigator.clipboard.writeText(text);
      if (copyVersion.current !== version) return;
      setNotice({ message: "Copied", tone: "success" });
      copyTimer.current = setTimeout(() => {
        setNotice(current => current?.tone === "success" ? null : current);
      }, 2000);
    } catch {
      if (copyVersion.current !== version) return;
      setNotice({ message: "Copy was unavailable. Select the text to copy it.", tone: "error" });
    }
  }
  async function download() {
    if (downloadOperation.current || !output || Date.parse(output.expiresAt) <= Date.now()) { return; }
    const controller = new AbortController();
    downloadOperation.current = controller;
    setBusy(true);
    setNotice(null);
    try {
      const blob = await api.blob(
        `/v1/projects/${projectId}/outputs/${output.id}/download`,
        "text/plain",
        controller.signal,
      );
      if (controller.signal.aborted || Date.parse(output.expiresAt) <= Date.now()) { return; }
      const url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = url;
      a.download = `${output.feature}.txt`;
      a.click();
      const timer = setTimeout(() => {
        URL.revokeObjectURL(url);
        downloadTimers.current.delete(url);
      }, 1000);
      downloadTimers.current.set(url, timer);
    } catch (cause) {
      if (!isAbortError(cause, controller.signal)) setNotice({ message: errorMessage(cause), tone: "error" });
    } finally {
      if (downloadOperation.current === controller) {
        downloadOperation.current = null;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }
  return (
    <section className="results-section" aria-label="Generated content">
      {readyOutputs.length > 0 && <div className="generation-status generation-ready" role="status" aria-live="polite">
        <p className="flex items-center gap-2"><Check className="generation-ready-check shrink-0" size={16} strokeWidth={1.5} aria-hidden="true" />{readyBatch?.status === "partial" ? "Some new content is ready. Some outputs could not finish." : "New content ready"}</p>
        <div className="generation-ready-actions">{readyOutputs.map((item, index) => {
          const label = outputLabel(item);
          const labelCount = readyOutputs.filter(other => outputLabel(other) === label).length;
          const labelIndex = readyOutputs.slice(0, index + 1).filter(other => outputLabel(other) === label).length;
          return <Button variant="outline" size="sm" key={item.id} onClick={() => {
            setViewedReadyIds(current => [...current, item.id]);
            focusOutput(item.id);
          }}>View new {label}{labelCount > 1 ? ` ${labelIndex}` : ""}<ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" /></Button>;
        })}</div>
      </div>}
      <div className="section-heading">
        <div>
          <h2 id="saved-content-heading" tabIndex={-1}>Saved content</h2>
        </div>

      </div>
      <div className="reading-room">
        <nav className="output-index" aria-label="Choose generated output">
          <span className="sr-only">Choose output</span>
          {outputs.map((item, i) => (
            <Button variant="ghost" size="sm"
              key={item.id}
              className="shrink-0 py-0 text-muted-foreground shadow-none aria-pressed:border-border aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:hover:bg-background"
              aria-pressed={output.id === item.id}
              onClick={() => {
                if (item.id !== output.id) setSelected(item.id);
                setNotice(null);
              }}
            >
              {outputLabel(item)}
              <span className="tabular-nums">{outputs.slice(0, i + 1).filter(other => outputLabel(other) === outputLabel(item)).length}</span>
            </Button>
          ))}
        </nav>
        <article ref={motion} className={`output-paper ${output.assets?.length ? "output-paper-media" : "output-paper-text"}`} key={output.id} tabIndex={-1} aria-label={`${outputLabel(output)} output`}>
          <header className="output-toolbar">
            <p className="eyebrow output-format-label min-w-0 truncate">{outputLabel(output)}</p>
            <p className={notice?.tone === "success" ? "state-success m-0 shrink-0 text-xs" : "sr-only"} role="status">{notice?.tone === "success" ? notice.message : ""}</p>
            {!output.assets?.length && (
              <div className="output-actions">
                <Button variant="ghost" size="sm"
                  className="text-muted-foreground"
                  onClick={() => void copy(output.text)}
                >
                  {thread ? "Copy thread" : "Copy text"}
                </Button>
                <Button variant="ghost" size="sm"
                  disabled={busy}
                  className="text-muted-foreground"
                  onClick={() => void download()}
                >
                  {busy ? "Downloading…" : "Download TXT"}
                </Button>
              </div>
            )}
          </header>
          {!output.assets?.length ? (
            thread ? <div className="output-copy">
              <ol className="m-0 grid list-none gap-6 p-0" aria-label="Thread posts">
                {thread.posts.map((_, index) => {
                  const text = threadPostText(thread, index);
                  return <li key={index} className="border-b border-border pb-6 last:border-0 last:pb-0">
                    <div className="mb-3 flex items-center justify-between gap-3 whitespace-normal">
                      <span className="text-xs tabular-nums text-muted-foreground">Post {index + 1} of {thread.posts.length}</span>
                      <Button variant="ghost" size="sm" aria-label={`Copy post ${index + 1}`} onClick={() => void copy(text)}>
                        Copy post
                      </Button>
                    </div>
                    <p className="whitespace-pre-wrap">{text}</p>
                  </li>;
                })}
              </ol>
            </div> : <div className="output-copy">{output.text}</div>
          ) : (
            <div
              className={
                output.feature === "carousels" ? "slide-strip" : "clip-stage"
              }
            >
              {output.assets.map((asset, index) => (
                <PrivateAsset
                  key={asset.id}
                  api={api}
                  asset={asset}
                  index={index}
                  total={output.assets!.length}
                  expiresAt={output.expiresAt}
                />
              ))}
            </div>
          )}
          {notice?.tone === "error" && <p className="state-error" role="alert">{notice.message}</p>}
          <p className="retention-note">
            {thread && <span className="block tabular-nums">
              {pluralize(output.deliveredPosts ?? 0, "post")} · {pluralize(output.credits ?? 0, "credit")}
              {(output.deliveredPosts ?? 0) < (output.requestedMaxPosts ?? 0) && ` · up to ${output.requestedMaxPosts} requested`}
            </span>}
            {output.retentionMode === "while_paid" ? "Available while your paid access continues." : `Available until ${formatDateTime(output.expiresAt)}.`}{" "}
            Review the content before sharing it.
          </p>
        </article>
      </div>
    </section>
  );
}
