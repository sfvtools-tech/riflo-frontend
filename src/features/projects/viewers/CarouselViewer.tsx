import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SkeletonBlock } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { errorMessage, isAbortError, type StudioApi } from "../../../shared/api/client";
import { Icon } from "../../../shared/ui/Icon";
import type { Output } from "../generation-response";
import { buildPdf, carouselFormats, slideFileName, type CarouselFormat } from "./export";
import { useContentMotion, useExitPresence } from "../../../shared/ui/motion";
import { ViewerFrame, saveBlob, usePrivateAsset, type Notice, type ViewerProps } from "./shared";

type Asset = NonNullable<Output["assets"]>[number];

async function jpegPage(blob: Blob) {
  const jpeg = await convert(blob, "jpg");
  const bitmap = await createImageBitmap(blob);
  const page = { jpeg: new Uint8Array(await jpeg.arrayBuffer()), width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return page;
}

/** Client-side conversion of a private PNG slide. */
async function convert(png: Blob, format: CarouselFormat): Promise<Blob> {
  if (format === "png") return png;
  if (format === "pdf") return new Blob([buildPdf([await jpegPage(png)]) as BlobPart], { type: "application/pdf" });
  const bitmap = await createImageBitmap(png);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d")!;
  if (format === "jpg") { context.fillStyle = "white"; context.fillRect(0, 0, canvas.width, canvas.height); }
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const mime = carouselFormats.find(item => item.value === format)!.mime;
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("This browser could not convert the slide.")), mime, 0.92));
}

export function CarouselFormatPicker({ value, onChange }: { value: CarouselFormat; onChange: (value: CarouselFormat) => void }) {
  const [open, setOpen] = useState(false);
  const shown = useExitPresence(open, "control");
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <div ref={root} className="relative">
      <Button variant="outline" size="compact" aria-haspopup="listbox" aria-expanded={open} aria-label={`Export format: ${value.toUpperCase()}`} className="touch:h-11 aria-expanded:border-primary" onClick={() => setOpen(current => !current)}>
        {carouselFormats.find(item => item.value === value)!.label}<Icon name="chevron-down" size={12} className={cn("transition-[rotate] duration-[var(--motion-control-t)] ease-[var(--ease-in-out)]", open && "rotate-180")} />
      </Button>
      {shown && (
        // Desktop drops below from the right corner; mobile rises above from the left corner.
        <ul role="listbox" aria-label="Export format" data-motion="popover" data-closing={!open || undefined} inert={!open || undefined} aria-hidden={!open || undefined}
          className="absolute top-full right-0 z-20 m-0 mt-1 flex origin-top-right w-[168px] list-none flex-col rounded-md border border-solid border-border-soft bg-surface p-1 shadow-[var(--elev-2)] max-md:top-auto max-md:right-auto max-md:bottom-full max-md:left-0 max-md:mb-1 max-md:origin-bottom-left max-md:[--popover-shift:4px]">
          {carouselFormats.map(item => (
            <li key={item.value} role="option" aria-selected={item.value === value}>
              <button type="button" onClick={() => { onChange(item.value); setOpen(false); }}
                className={cn("flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-sm border-0 px-2.5 py-1.5 text-left font-[inherit] outline-none transition-[background-color,color,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] hover:bg-subtle motion-safe:active:scale-[0.99] focus-visible:bg-subtle focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-solid", item.value === value ? "bg-primary-tint" : "bg-transparent")}>
                <span className="flex-1">
                  <span className={cn("block text-ui font-medium", item.value === value ? "text-primary" : "text-ink")}>{item.label}</span>
                  <span className="block text-caption text-muted-foreground">{item.detail}</span>
                </span>
                {item.value === value && <Icon name="check" size={14} className="text-primary" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Size = { width: number; height: number };

function Slide({ api, asset, index, total, expiresAt, format, setNotice, size, onSize, cache, onOpen, className }: {
  api: StudioApi; asset: Asset; index: number; total: number; expiresAt: string;
  format: CarouselFormat; setNotice: (notice: Notice) => void; size?: Size; onSize: (size: Size) => void;
  /** Loaded slide bytes, reused by Download all. */
  cache: Map<string, Blob>; onOpen?: () => void; className?: string;
}) {
  const { url, blob, error, retry } = usePrivateAsset(api, asset.downloadPath, asset.contentType, expiresAt);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (blob) cache.set(asset.id, blob); }, [blob, cache, asset.id]);
  async function download() {
    if (!blob) return;
    setBusy(true);
    try { saveBlob(await convert(blob, format), slideFileName(index, format)); }
    catch (cause) { setNotice({ message: errorMessage(cause), tone: "error" }); }
    finally { setBusy(false); }
  }
  return (
    <figure className={cn("m-0 flex min-w-0 flex-col gap-2", className)}>
      {/* Real slide aspect once decoded; 4:5 placeholder while loading. */}
      <div className={cn("relative overflow-hidden rounded-lg border border-solid border-border-soft bg-subtle", !(url && size) && "aspect-[4/5]")}
        style={url && size ? { aspectRatio: `${size.width} / ${size.height}` } : undefined}>
        {error ? (
          <div role="alert" className="grid h-full place-content-center gap-2 p-4 text-center text-label text-muted-foreground">
            <p className="m-0">{error}</p>
            <Button variant="outline" size="compact" className="mx-auto" onClick={retry}>Retry</Button>
          </div>
        ) : !url ? (
          <><SkeletonBlock kind="card" className="h-full rounded-none" /><span className="sr-only" role="status">Opening private file</span></>
        ) : (() => {
          const image = <img src={url} alt={`Slide ${index + 1} of ${total}`} className="block size-full object-cover"
            onLoad={event => onSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />;
          // Grid: a slide opens the strip at that slide.
          return onOpen ? <button type="button" aria-label={`Open slide ${index + 1} in strip`} onClick={onOpen}
            className="block size-full cursor-zoom-in border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">{image}</button> : image;
        })()}
      </div>
      <figcaption className="flex items-center justify-between gap-2 text-label text-muted-foreground max-md:hidden">
        <span>Slide {index + 1}</span>
        <Button variant="ghost" size="icon-sm" className="touch:size-11" disabled={!blob || busy} aria-label={`Download slide ${index + 1}`} onClick={() => void download()}><Icon name="download" size={14} /></Button>
      </figcaption>
    </figure>
  );
}

/** CA-1 grid, CA-3 strip, and a swipe deck on mobile. */
export function CarouselViewer({ api, output }: ViewerProps) {
  const assets = output.assets ?? [];
  // Phones open on the swipe deck; wider panes on the grid.
  const [layout, setLayout] = useState<"grid" | "strip">(() => window.matchMedia("(max-width: 767px)").matches ? "strip" : "grid");
  // One PDF file by default; image formats save one file per slide.
  const [format, setFormat] = useState<CarouselFormat>("pdf");
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState(0);
  const [visible, setVisible] = useState(1);
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const operation = useRef<AbortController | null>(null);
  const cache = useRef(new Map<string, Blob>()).current;
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const jump = useRef<number | null>(null);
  // One ref: the strip scroller is also the Grid <-> Strip fade-and-settle target.
  const strip = useContentMotion<HTMLDivElement>(layout);
  useEffect(() => () => { operation.current?.abort(); clearTimeout(noticeTimer.current); }, [output.id]);
  useEffect(() => { setNotice(null); setCurrent(0); }, [output.id]);
  async function downloadAll(only?: number) {
    if (operation.current || Date.parse(output.expiresAt) <= Date.now()) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setNotice(null);
    clearTimeout(noticeTimer.current);
    try {
      const offset = only ?? 0;
      const chosen = only === undefined ? assets : assets.slice(only, only + 1);
      const blobs: Blob[] = [];
      for (const asset of chosen) blobs.push(cache.get(asset.id) ?? await api.blob(asset.downloadPath, asset.contentType, controller.signal));
      if (controller.signal.aborted) return;
      if (format === "pdf") {
        const pages = [];
        for (const blob of blobs) pages.push(await jpegPage(blob));
        saveBlob(new Blob([buildPdf(pages) as BlobPart], { type: "application/pdf" }), only === undefined ? "carousel.pdf" : slideFileName(offset, "pdf"));
      } else {
        for (const [index, blob] of blobs.entries()) saveBlob(await convert(blob, format), slideFileName(offset + index, format));
      }
      setNotice({ message: "Download started", tone: "success" });
      noticeTimer.current = setTimeout(() => setNotice(current => current?.tone === "success" ? null : current), 2000);
    } catch (cause) {
      if (!isAbortError(cause, controller.signal)) setNotice({ message: errorMessage(cause), tone: "error" });
    } finally {
      if (operation.current === controller) { operation.current = null; setBusy(false); }
    }
  }
  function onScroll() {
    const node = strip.current;
    const first = node?.firstElementChild as HTMLElement | null;
    if (!node || !first) return;
    const shown = Math.max(1, Math.floor((node.clientWidth + 16) / (first.offsetWidth + 16)));
    // The last slides can't scroll to the left edge: at the end, count them as shown so the bar fills and Next disables.
    const end = node.scrollLeft + node.clientWidth >= node.scrollWidth - 1;
    setCurrent(end ? Math.max(0, assets.length - shown) : Math.min(assets.length - 1, Math.round(node.scrollLeft / (first.offsetWidth + 16))));
    // Grid cells would give a stale count, and the bar would visibly shrink when Strip mounts.
    if (layout === "strip") setVisible(shown);
  }
  useLayoutEffect(() => {
    // A grid slide opened the strip: start the strip at that slide.
    if (jump.current !== null) (strip.current?.children[jump.current] as HTMLElement | undefined)?.scrollIntoView({ inline: "start", block: "nearest" });
    jump.current = null;
    onScroll();
  }, [layout]);
  function step(direction: number) {
    const node = strip.current;
    const first = node?.firstElementChild as HTMLElement | null;
    if (node && first) node.scrollBy({ left: direction * (first.offsetWidth + 16), behavior: "smooth" });
  }
  const layoutToggle = (className: string) => (
    <SegmentedControl label="Slide layout" className={cn("h-8 touch:h-[50px] touch:[&>button]:min-w-11", className)} value={layout} onChange={setLayout} options={[
      { value: "grid", label: <><Icon name="grid" size={14} /><span className="sr-only">Grid</span></> },
      { value: "strip", label: <><Icon name="columns" size={14} /><span className="sr-only">Strip</span></> },
    ]} />
  );
  const stripLayout = layout === "strip";
  const toolbar = <>
    {layoutToggle("max-md:hidden")}
    <CarouselFormatPicker value={format} onChange={setFormat} />
    <Button size="compact" variant="outline" disabled={busy || !assets.length} onClick={() => void downloadAll()}
      className="border-primary/40 bg-primary-tint text-primary hover:border-primary hover:bg-primary-tint active:bg-primary-tint touch:h-11 max-md:flex-1 max-md:border-transparent max-md:bg-primary max-md:text-primary-foreground max-md:hover:border-transparent max-md:hover:bg-primary-hover max-md:active:bg-primary-pressed">
      <Icon name="download" />{busy ? "Preparing" : format === "pdf" ? "Download PDF" : `Download ${assets.length} ${format.toUpperCase()}s`}
    </Button>
    {stripLayout && <Button variant="outline" className="h-11 md:hidden" disabled={busy} aria-label={`Download slide ${current + 1}`} onClick={() => void downloadAll(current)}><Icon name="download" />Slide {current + 1}</Button>}
  </>;
  const last = Math.min(assets.length, current + visible);
  const currentSize = assets[current] && sizes[assets[current].id];
  return (
    <ViewerFrame label="Carousel" meta={`${assets.length} slides`} notice={notice} wide center={stripLayout} actions={toolbar}>
      <div ref={strip} onScroll={onScroll} className={cn(
        "gap-4",
        stripLayout ? "flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] max-md:-mr-3 max-md:pr-3 md:pb-2" : "grid grid-cols-2 @2xl:grid-cols-3",
      )}>
        {assets.map((asset, index) => (
          <Slide key={asset.id} api={api} asset={asset} index={index} total={assets.length} expiresAt={output.expiresAt} format={format} setNotice={setNotice}
            size={sizes[asset.id]} onSize={size => setSizes(current => ({ ...current, [asset.id]: size }))} cache={cache}
            onOpen={stripLayout ? undefined : () => { jump.current = index; setLayout("strip"); }}
            className={stripLayout ? "w-[82%] shrink-0 snap-start md:w-[320px]" : undefined} />
        ))}
      </div>
      {stripLayout && <div data-motion="rise" className="flex items-center gap-3 max-md:hidden">
        <div className="h-1 w-40 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full bg-primary transition-[width] duration-[var(--motion-content-t)] ease-[var(--ease-in-out)]" style={{ width: `${(last / Math.max(1, assets.length)) * 100}%` }} /></div>
        <span className="flex-1 font-mono text-mono text-muted-foreground">Showing {current + 1}{last > current + 1 && `-${last}`} of {assets.length}</span>
        <Button variant="outline" size="icon-sm" className="rounded-full touch:size-11" aria-label="Previous slide" disabled={current === 0} onClick={() => step(-1)}><Icon name="chevron-left" /></Button>
        <Button variant="outline" size="icon-sm" className="rounded-full touch:size-11" aria-label="Next slide" disabled={last >= assets.length} onClick={() => step(1)}><Icon name="chevron-right" /></Button>
      </div>}
      <div className="flex items-center justify-between md:hidden">
        <span className="font-mono text-mono text-muted-foreground" aria-live="polite">{stripLayout ? `Slide ${current + 1} of ${assets.length}${currentSize ? ` · ${currentSize.width} × ${currentSize.height}` : ""}` : `${assets.length} slides`}</span>
        {layoutToggle("")}
      </div>
    </ViewerFrame>
  );
}
