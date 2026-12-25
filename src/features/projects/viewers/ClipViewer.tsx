import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SkeletonBlock } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatTimestamp } from "../../../shared/lib/format";
import { Icon } from "../../../shared/ui/Icon";
import { VideoSafeZones } from "../VideoSafeZones";
import { ViewerFrame, usePrivateAsset, type ViewerProps } from "./shared";

const speeds = [1, 1.5, 2] as const;
const clock = (seconds: number) => formatTimestamp(Math.floor(Number.isFinite(seconds) ? seconds : 0));

/** CL-A: unobstructed 9:16 frame with a detached control dock and a theater mode. */
export function ClipViewer({ api, output }: ViewerProps) {
  const asset = output.assets?.find(item => item.contentType === "video/mp4") ?? output.assets?.[0];
  const { url, error, retry } = usePrivateAsset(api, asset?.downloadPath ?? "", asset?.contentType ?? "video/mp4", output.expiresAt);
  const video = useRef<HTMLVideoElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState<(typeof speeds)[number]>(1);
  const [safeZones, setSafeZones] = useState(false);
  const [theater, setTheater] = useState(false);
  useEffect(() => { setPlaying(false); setTime(0); setDuration(0); }, [url]);
  useEffect(() => { if (video.current) video.current.playbackRate = speed; }, [speed, url]);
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
  function toggle() {
    const node = video.current;
    if (!node) return;
    if (node.paused) void node.play().catch(() => setPlaying(false));
    else node.pause();
  }
  const download = url && asset ? <Button asChild size="compact" className="max-md:h-10 max-md:flex-1"><a href={url} download={`${asset.id}.mp4`}><Icon name="download" />Download</a></Button> : null;
  const safeToggle = (
    <Button size="compact" variant="outline" aria-pressed={safeZones} onClick={() => setSafeZones(value => !value)}
      className={cn("max-md:h-10 max-md:flex-1", safeZones && "border-primary/40 bg-primary-tint text-primary")}>
      <Icon name="scan" />{safeZones ? "Hide safe zones" : "Show safe zones"}
    </Button>
  );
  const meta = duration ? clock(duration) : undefined;
  return (
    <ViewerFrame label="Short clip" meta={meta} notice={null} output={output} actions={<>{safeToggle}{download}</>}>
      <div ref={stage} className={cn("flex flex-col items-center gap-3", theater && "fixed inset-0 z-50 justify-center gap-4 bg-media p-6 text-[var(--on-story)]")}
        role={theater ? "dialog" : undefined} aria-modal={theater || undefined} aria-label={theater ? "Short clip theater" : undefined}>
        {theater && (
          <div className="absolute inset-x-0 top-0 flex items-center gap-2 px-5 py-4">
            <p className="m-0 flex-1 truncate text-ui font-medium">Short clip{meta && <span className="ml-2 font-mono text-mono opacity-70">{meta}</span>}</p>
            {safeToggle}
            {download}
            <Button ref={closeButton} variant="outline" size="icon-sm" aria-label="Exit theater mode" onClick={() => enterTheater(false)}><Icon name="close" /></Button>
          </div>
        )}
        <div className={cn("relative aspect-[9/16] w-full overflow-hidden rounded-xl bg-media", theater ? "max-h-[calc(100svh-180px)] w-auto" : "max-w-[300px] max-md:max-w-[260px]")}>
          {error ? (
            <div role="alert" className="grid h-full place-content-center gap-3 p-6 text-center text-ui text-[var(--on-story)]">
              <p className="m-0">{error}</p>
              <Button variant="outline" size="compact" className="mx-auto" onClick={retry}>Retry</Button>
            </div>
          ) : !url ? (
            <><SkeletonBlock kind="card" className="h-full rounded-none opacity-20" /><span className="sr-only" role="status">Opening private file</span></>
          ) : (
            <video ref={video} src={url} preload="metadata" playsInline aria-label="Short video preview" className="block size-full object-cover"
              onClick={toggle}
              onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
              onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
              onLoadedMetadata={event => setDuration(event.currentTarget.duration)} />
          )}
          {safeZones && <VideoSafeZones />}
        </div>
        <div className={cn("flex w-full max-w-[420px] items-center gap-3 rounded-xl border border-solid border-border-soft bg-surface p-3 text-ink shadow-[var(--elev-1)]", theater && "max-w-[560px]")}>
          <Button size="icon-sm" className="rounded-full" disabled={!url} aria-label={playing ? "Pause" : "Play"} onClick={toggle}>
            <Icon name={playing ? "pause" : "play"} size={14} />
          </Button>
          <span className="font-mono text-mono tabular-nums text-muted-foreground">{clock(time)}</span>
          <input type="range" min={0} max={duration || 0} step={0.1} value={time} disabled={!duration} aria-label="Seek"
            aria-valuetext={`${clock(time)} of ${clock(duration)}`}
            onChange={event => { const next = Number(event.target.value); if (video.current) video.current.currentTime = next; setTime(next); }}
            className="h-1 min-w-0 flex-1 cursor-pointer accent-[var(--primary)]" />
          <span className="font-mono text-mono tabular-nums text-muted-foreground">{clock(duration)}</span>
          <Button variant="ghost" size="xs" className="font-mono text-mono" aria-label={`Playback speed ${speed}x`} onClick={() => setSpeed(speeds[(speeds.indexOf(speed) + 1) % speeds.length]!)}>{speed}x</Button>
          <Button variant="ghost" size="icon-sm" aria-pressed={safeZones} aria-label="Safe zones" className={cn(safeZones && "text-primary")} onClick={() => setSafeZones(value => !value)}><Icon name="eye" size={14} /></Button>
          <Button variant="ghost" size="icon-sm" aria-label={theater ? "Exit theater mode" : "Fullscreen"} onClick={() => enterTheater(!theater)}><Icon name={theater ? "minimize" : "maximize"} size={14} /></Button>
        </div>
      </div>
    </ViewerFrame>
  );
}
