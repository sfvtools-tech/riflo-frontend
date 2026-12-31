import { useEffect, useRef, useState, type MouseEvent, type SyntheticEvent } from "react";
import { Button } from "@/components/ui/button";
import { SkeletonBlock } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { errorMessage, isAbortError } from "../../../shared/api/client";
import { formatTimestamp } from "../../../shared/lib/format";
import { Icon } from "../../../shared/ui/Icon";
import { useExitPresence } from "../../../shared/ui/motion";
import { VideoSafeZones } from "../VideoSafeZones";
import { clipRange } from "../generation-response";
import { firstLine } from "./export";
import { ViewerFrame, saveBlob, usePrivateAsset, type Notice, type ViewerProps } from "./shared";

const speeds = [1, 1.5, 2] as const;
const clock = (seconds: number) => formatTimestamp(Math.floor(Number.isFinite(seconds) ? seconds : 0));

/** CL-A: unobstructed 9:16 frame with a detached control dock and a theater mode. */
export function ClipViewer({ api, output }: ViewerProps) {
  const asset = output.assets?.find(item => item.contentType === "video/mp4") ?? output.assets?.[0];
  const { url, linkExpiresAt, error, retry } = usePrivateAsset(api, asset?.downloadPath ?? "", asset?.contentType ?? "video/mp4", output.expiresAt, true);
  const video = useRef<HTMLVideoElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const resume = useRef<{ time: number; play: boolean } | null>(null);
  const retriedError = useRef(false);
  const downloadOp = useRef<AbortController | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState<(typeof speeds)[number]>(1);
  const [safeZones, setSafeZones] = useState(false);
  const [theater, setTheater] = useState(false);
  const [muted, setMuted] = useState(false);
  const [size, setSize] = useState<[number, number] | null>(null);
  const [mediaError, setMediaError] = useState("");
  const [downloadNotice, setDownloadNotice] = useState<Notice>(null);
  // Visual state outlives the toggle so the overlay and the theater room can fade out before they unmount/snap back.
  const zonesShown = useExitPresence(safeZones, "content");
  const room = useExitPresence(theater, "overlay-exit");
  const [visited, setVisited] = useState(false);
  if (room && !visited) setVisited(true);
  useEffect(() => {
    resume.current = null;
    retriedError.current = false;
    setMediaError("");
    setDownloadNotice(null);
    return () => { downloadOp.current?.abort(); };
  }, [api, asset?.downloadPath, output.expiresAt]);
  useEffect(() => {
    if (!resume.current) { setPlaying(false); setTime(0); setDuration(0); setSize(null); }
  }, [url]);
  useEffect(() => {
    if (error) { resume.current = null; setPlaying(false); }
  }, [error]);
  useEffect(() => { if (video.current) video.current.playbackRate = speed; }, [speed, url]);
  useEffect(() => { if (video.current) video.current.muted = muted; }, [muted, url]);
  useEffect(() => {
    const sync = () => setTheater(document.fullscreenElement === stage.current && !!stage.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  function enterTheater(next: boolean) {
    const node = stage.current;
    if (!next) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      setTheater(false);
    } else if (node?.requestFullscreen) {
      // Native fullscreen first; the fixed overlay covers browsers that refuse it.
      node.requestFullscreen().catch(() => setTheater(true));
    } else setTheater(true);
  }
  useEffect(() => {
    if (!theater || document.fullscreenElement) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    const exit = (event: KeyboardEvent) => { if (event.key === "Escape") setTheater(false); };
    document.addEventListener("keydown", exit);
    return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", exit); };
  }, [theater]);
  // Leaving theater unmounts the focused close button; hand focus back to the visible Fullscreen trigger.
  useEffect(() => {
    if (room || !visited || (document.activeElement && document.activeElement !== document.body)) return;
    [...stage.current?.querySelectorAll<HTMLButtonElement>('button[aria-label="Fullscreen"]') ?? []].find(button => button.checkVisibility())?.focus();
  }, [room, visited]);
  function toggle() {
    const node = video.current;
    if (!node) return;
    if (node.paused) void node.play().catch(() => setPlaying(false));
    else node.pause();
  }
  function handleVideoError(event: SyntheticEvent<HTMLVideoElement>) {
    const node = event.currentTarget;
    if (retriedError.current) {
      resume.current = null;
      setPlaying(false);
      setMediaError("This video could not be played. Try again.");
      return;
    }
    retriedError.current = true;
    resume.current = {
      time: Number.isFinite(node.currentTime) ? node.currentTime : time,
      play: !node.paused && !node.ended,
    };
    retry();
  }
  function handleRetry() {
    resume.current = null;
    retriedError.current = false;
    setMediaError("");
    retry();
  }
  async function handleDownloadClick(event: MouseEvent<HTMLAnchorElement>) {
    if (!asset || !linkExpiresAt || url.startsWith("blob:") || (Date.parse(linkExpiresAt) > Date.now() + 5000 && Date.parse(output.expiresAt) > Date.now())) return;
    event.preventDefault();
    if (downloadOp.current) return;
    const controller = new AbortController();
    downloadOp.current = controller;
    setDownloadNotice(null);
    try {
      const fresh = await api.assetUrl(asset.downloadPath, controller.signal);
      if (controller.signal.aborted) return;
      if (Date.parse(output.expiresAt) <= Date.now()) {
        setDownloadNotice({ message: "This file has expired and is no longer available.", tone: "error" });
        return;
      }
      if (fresh.url.startsWith("/v1/")) {
        const blob = await api.blob(fresh.url, asset.contentType, controller.signal);
        if (!controller.signal.aborted) saveBlob(blob, `${asset.id}.mp4`);
      } else {
        const a = document.createElement("a");
        a.href = fresh.url;
        a.download = `${asset.id}.mp4`;
        a.click();
      }
    } catch (cause) {
      if (!isAbortError(cause, controller.signal)) setDownloadNotice({ message: errorMessage(cause), tone: "error" });
    } finally {
      if (downloadOp.current === controller) downloadOp.current = null;
    }
  }
  const displayError = error || mediaError;
  const ready = Boolean(url && !displayError);
  const downloadLink = (variant: "default" | "outline", className?: string) => ready && asset
    ? <Button asChild size="compact" variant={variant} className={cn("touch:h-11", className)}><a href={url} download={`${asset.id}.mp4`} onClick={event => void handleDownloadClick(event)}><Icon name="download" />Download</a></Button>
    : null;
  const safeToggle = (
    <Button size="compact" variant="outline" aria-pressed={safeZones} onClick={() => setSafeZones(value => !value)} className={cn("touch:h-11 max-md:flex-1", !room && "aria-pressed:bg-subtle")}>
      <Icon name="scan" className="max-md:hidden" /><Icon name="eye" className="md:hidden" />
      <span className="max-md:hidden">{safeZones ? "Hide safe zones" : "Show safe zones"}</span>
      <span className="md:hidden">{safeZones ? "Safe zones: On" : "Safe zones"}</span>
    </Button>
  );
  const seek = (className: string) => (
    <input type="range" min={0} max={duration || 0} step={0.1} value={time} disabled={!duration} aria-label="Seek"
      aria-valuetext={`${clock(time)} of ${clock(duration)}`}
      onChange={event => { const next = Number(event.target.value); if (video.current) video.current.currentTime = next; setTime(next); }}
      className={cn("h-1 min-w-0 cursor-pointer accent-[var(--primary)]", className)} />
  );
  const title = firstLine(output.text) || "Short clip";
  const range = clipRange(output.data);
  const meta = [range, duration && clock(duration)].filter(Boolean).join(" · ") || undefined;
  // Theater is always a dark media room, whatever the app theme.
  const dockButton = cn("touch:size-11", room && "text-on-story/70 hover:bg-on-story/10 hover:text-on-story");
  const dockText = cn("font-mono text-mono tabular-nums", room ? "text-on-story/70" : "text-muted-foreground");
  return (
    <ViewerFrame label="Short clip" meta={meta} notice={downloadNotice} actions={<>{safeToggle}{downloadLink("outline", "border-primary/40 bg-primary-tint text-primary hover:border-primary hover:bg-primary-tint max-md:order-first max-md:flex-1 max-md:border-transparent max-md:bg-primary max-md:text-primary-foreground max-md:hover:bg-primary-hover")}</>}>
      <div ref={stage} data-theater={room ? (theater ? "open" : "closing") : visited ? "off" : undefined} className={cn("clip-stage flex flex-col items-center gap-3", room && "fixed inset-0 z-50 justify-center gap-4 bg-media p-6 text-on-story max-md:gap-0 max-md:p-0")}
        role={theater ? "dialog" : undefined} aria-modal={theater || undefined} aria-label={theater ? "Short clip theater" : undefined}>
        {room && (
          <div className="absolute inset-x-0 top-0 z-20 flex items-center gap-2 px-5 py-4 max-md:items-start max-md:px-4 [&_[data-variant=outline]]:border-on-story/15 [&_[data-variant=outline]]:bg-on-story/5 [&_[data-variant=outline]]:text-on-story [&_[data-variant=outline][aria-pressed=true]]:bg-on-story/15">
            <p className="m-0 min-w-0 flex-1 truncate text-ui font-medium">{title}{meta && <span className="ml-2 font-mono text-mono opacity-70 max-md:ml-0 max-md:block">{meta}{size && ` · ${size[0]} × ${size[1]}`}</span>}</p>
            <span className="contents max-md:hidden">{safeToggle}{downloadLink("outline")}</span>
            <Button ref={closeButton} variant="outline" size="icon-sm" className="touch:size-11 max-md:rounded-full" aria-label="Exit theater mode" onClick={() => enterTheater(false)}>
              <Icon name="close" className="max-md:hidden" /><Icon name="minimize" className="md:hidden" />
            </Button>
          </div>
        )}
        <div className={cn("clip-frame relative aspect-[9/16] w-full overflow-hidden rounded-lg bg-media", room ? "h-[calc(100svh-180px)] w-auto max-w-full max-md:h-auto max-md:w-full max-md:rounded-none" : "max-w-[288px] max-md:max-w-[260px]")}>
          {displayError ? (
            <div role="alert" className="grid h-full place-content-center gap-3 p-6 text-center text-ui text-on-story">
              <p className="m-0">{displayError}</p>
              <Button variant="outline" size="compact" className="mx-auto" onClick={handleRetry}>Retry</Button>
            </div>
          ) : !url ? (
            <><SkeletonBlock kind="card" className="h-full rounded-none opacity-20" /><span className="sr-only" role="status">Opening private file</span></>
          ) : (
            <video ref={video} src={url} preload="metadata" playsInline aria-label="Short video preview" className="block size-full object-cover"
              onClick={toggle}
              onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
              onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
              onCanPlay={event => { if (!resume.current && !event.currentTarget.seeking) retriedError.current = false; }}
              onError={handleVideoError}
              onLoadedMetadata={event => {
                const node = event.currentTarget;
                setDuration(node.duration);
                setSize([node.videoWidth, node.videoHeight]);
                const pending = resume.current;
                if (!pending) return;
                resume.current = null;
                const target = Number.isFinite(node.duration) ? Math.min(pending.time, node.duration) : pending.time;
                if (target > 0) node.currentTime = target;
                setTime(target);
                if (pending.play) void node.play().catch(() => setPlaying(false));
                else setPlaying(false);
              }} />
          )}
          {zonesShown && <VideoSafeZones closing={!safeZones} />}
          {/* Phones: controls overlay the frame; the detached dock is tablet/desktop (and the phone theater bar). */}
          {ready && <>
            <Button size="icon" aria-label={playing ? "Pause" : "Play"} onClick={toggle}
              className="absolute top-1/2 left-1/2 z-10 size-12 -translate-1/2 rounded-full border border-solid border-on-story/20 bg-media/70 text-on-story hover:bg-media/80 md:hidden">
              <Icon name={playing ? "pause" : "play"} />
            </Button>
            {!room && <div className="absolute inset-x-0 bottom-0 z-10 clip-scrim flex flex-col gap-1 px-3 pt-6 pb-1.5 text-on-story md:hidden">
              {seek("w-full touch:h-6")}
              <div className="flex items-center justify-between">
                <span className="font-mono text-mono tabular-nums">{clock(time)} / {clock(duration)}</span>
                <Button variant="ghost" size="icon-sm" className="touch:size-11 text-on-story hover:bg-on-story/10 hover:text-on-story" aria-label="Fullscreen" onClick={() => enterTheater(true)}><Icon name="maximize" size={14} /></Button>
              </div>
            </div>}
          </>}
        </div>
        {!room && range && <p className="m-0 -mt-3 text-center font-mono text-mono tabular-nums text-muted-foreground md:hidden">{range}</p>}
        <div className={cn("flex min-h-12 w-full max-w-[460px] flex-wrap items-center gap-x-3 gap-y-1 rounded-md max-md:gap-x-2 border border-solid border-border-soft bg-surface px-2.5 py-1 text-ink shadow-[var(--elev-1)] md:flex-nowrap",
          room ? "max-w-[560px] border-on-story/15 bg-on-story/5 text-on-story shadow-none max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:max-w-none max-md:rounded-none max-md:border-x-0 max-md:border-b-0 max-md:px-4 max-md:pb-4" : "max-md:hidden")}>
          <Button size="icon-sm" className={cn("rounded-full touch:size-11 max-md:hidden", room && "bg-on-story text-media hover:bg-on-story/90")} disabled={!ready} aria-label={playing ? "Pause" : "Play"} onClick={toggle}>
            <Icon name={playing ? "pause" : "play"} size={14} />
          </Button>
          <span className={dockText}>{clock(time)}</span>
          {seek("flex-1 max-md:order-first max-md:basis-full touch:h-11")}
          <span aria-hidden="true" className={cn(dockText, "md:hidden")}>/</span>
          <span className={cn(dockText, "max-md:mr-auto")}>{clock(duration)}</span>
          <span aria-hidden="true" className={cn("h-4 w-px max-md:hidden", room ? "bg-on-story/15" : "bg-border")} />
          <Button variant="subtle" size="xs" className={cn("font-mono text-mono touch:size-11 max-md:hidden", room && "bg-on-story/10 text-on-story hover:bg-on-story/15")} aria-label={`Playback speed ${speed}×`} onClick={() => setSpeed(speeds[(speeds.indexOf(speed) + 1) % speeds.length]!)}>{speed}×</Button>
          <Button variant="ghost" size="icon-sm" aria-pressed={muted} aria-label={muted ? "Unmute" : "Mute"} className={cn(dockButton, muted && "opacity-50")} onClick={() => setMuted(value => !value)}><Icon name="volume" size={14} /></Button>
          <Button variant="ghost" size="icon-sm" aria-pressed={safeZones} aria-label={safeZones ? "Hide safe zones" : "Show safe zones"} className={cn(dockButton, "md:hidden", safeZones && "text-on-story")} onClick={() => setSafeZones(value => !value)}><Icon name="eye" size={14} /></Button>
          {downloadLink("default", "md:hidden")}
          <Button variant="ghost" size="icon-sm" className={cn(dockButton, "max-md:hidden")} aria-label={theater ? "Exit theater mode" : "Fullscreen"} onClick={() => enterTheater(!theater)}><Icon name={theater ? "minimize" : "maximize"} size={14} /></Button>
        </div>
      </div>
    </ViewerFrame>
  );
}
