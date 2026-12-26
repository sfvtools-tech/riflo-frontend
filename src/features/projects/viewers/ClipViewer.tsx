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
  const [muted, setMuted] = useState(false);
  useEffect(() => { setPlaying(false); setTime(0); setDuration(0); }, [url]);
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
  function toggle() {
    const node = video.current;
    if (!node) return;
    if (node.paused) void node.play().catch(() => setPlaying(false));
    else node.pause();
  }
  const download = url && asset ? <Button asChild size="compact" className="touch:h-11 max-md:flex-1"><a href={url} download={`${asset.id}.mp4`}><Icon name="download" />Download</a></Button> : null;
  const safeToggle = (
    <Button size="compact" variant="outline" aria-pressed={safeZones} onClick={() => setSafeZones(value => !value)}
      className={cn("touch:h-11 max-md:flex-1", safeZones && "border-primary/40 bg-primary-tint text-primary")}>
      <Icon name="scan" />{safeZones ? "Hide safe zones" : "Show safe zones"}
    </Button>
  );
  const meta = duration ? clock(duration) : undefined;
  // Theater is always a dark media room, whatever the app theme.
  const dockButton = cn("touch:size-11", theater && "text-on-story/70 hover:bg-on-story/10 hover:text-on-story");
  const dockText = cn("font-mono text-mono tabular-nums", theater ? "text-on-story/70" : "text-muted-foreground");
  return (
    <ViewerFrame label="Short clip" meta={meta} notice={null} output={output} actions={<>{safeToggle}{download}</>}>
      <div ref={stage} className={cn("flex flex-col items-center gap-3", theater && "fixed inset-0 z-50 justify-center gap-4 bg-media p-6 text-on-story max-md:gap-0 max-md:p-0")}
        role={theater ? "dialog" : undefined} aria-modal={theater || undefined} aria-label={theater ? "Short clip theater" : undefined}>
        {theater && (
          <div className="absolute inset-x-0 top-0 z-10 flex items-center gap-2 px-5 py-4 [&_[data-variant=outline]]:border-on-story/15 [&_[data-variant=outline]]:bg-on-story/5 [&_[data-variant=outline]]:text-on-story">
            <p className="m-0 flex-1 truncate text-ui font-medium">Short clip{meta && <span className="ml-2 font-mono text-mono opacity-70">{meta}</span>}</p>
            {safeToggle}
            {download}
            <Button ref={closeButton} variant="outline" size="icon-sm" className="touch:size-11" aria-label="Exit theater mode" onClick={() => enterTheater(false)}><Icon name="close" /></Button>
          </div>
        )}
        <div className={cn("relative aspect-[9/16] w-full overflow-hidden rounded-lg bg-media", theater ? "h-[calc(100svh-180px)] w-auto max-w-full max-md:h-auto max-md:w-full max-md:rounded-none" : "max-w-[300px] max-md:max-w-[260px]")}>
          {error ? (
            <div role="alert" className="grid h-full place-content-center gap-3 p-6 text-center text-ui text-on-story">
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
        <div className={cn("flex min-h-12 w-full max-w-[460px] flex-wrap items-center gap-x-3 gap-y-1 rounded-md max-md:gap-x-2 border border-solid border-border-soft bg-surface px-2.5 py-1 text-ink shadow-[var(--elev-1)] md:flex-nowrap", theater && "max-w-[560px] border-on-story/15 bg-on-story/5 text-on-story shadow-none max-md:max-w-none max-md:rounded-none max-md:border-x-0 max-md:border-b-0 max-md:px-4 max-md:pb-4")}>
          <Button size="icon-sm" className={cn("rounded-full touch:size-11", theater && "bg-on-story text-media hover:bg-on-story/90")} disabled={!url} aria-label={playing ? "Pause" : "Play"} onClick={toggle}>
            <Icon name={playing ? "pause" : "play"} size={14} />
          </Button>
          <span className={dockText}>{clock(time)}</span>
          <input type="range" min={0} max={duration || 0} step={0.1} value={time} disabled={!duration} aria-label="Seek"
            aria-valuetext={`${clock(time)} of ${clock(duration)}`}
            onChange={event => { const next = Number(event.target.value); if (video.current) video.current.currentTime = next; setTime(next); }}
            className="h-1 min-w-0 flex-1 cursor-pointer accent-[var(--primary)] max-md:order-first max-md:basis-full touch:h-11" />
          <span className={cn(dockText, "max-md:mr-auto")}>{clock(duration)}</span>
          <span aria-hidden="true" className={cn("h-4 w-px", theater ? "bg-on-story/15" : "bg-border")} />
          <Button variant="subtle" size="xs" className={cn("font-mono text-mono touch:size-11", theater && "bg-on-story/10 text-on-story hover:bg-on-story/15")} aria-label={`Playback speed ${speed}x`} onClick={() => setSpeed(speeds[(speeds.indexOf(speed) + 1) % speeds.length]!)}>{speed}x</Button>
          <Button variant="ghost" size="icon-sm" aria-pressed={muted} aria-label={muted ? "Unmute" : "Mute"} className={cn(dockButton, muted && "opacity-50")} onClick={() => setMuted(value => !value)}><Icon name="volume" size={14} /></Button>
          <Button variant="ghost" size="icon-sm" className={dockButton} aria-label={theater ? "Exit theater mode" : "Fullscreen"} onClick={() => enterTheater(!theater)}><Icon name={theater ? "minimize" : "maximize"} size={14} /></Button>
        </div>
      </div>
    </ViewerFrame>
  );
}
