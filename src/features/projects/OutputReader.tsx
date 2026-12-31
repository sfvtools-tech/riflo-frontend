import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { StudioApi } from "../../shared/api/client";
import { formatDate, pluralize, relativeAge } from "../../shared/lib/format";
import { Icon } from "../../shared/ui/Icon";
import { DraftCard, FloatingPillExit, FloatingStatusPill, FormatSwitcherTab } from "../../shared/ui/Patterns";
import { indicatorClass, useActiveIndicator, useContentMotion } from "../../shared/ui/motion";
import { clipRange, clipSegments, formatSingularLabel, outputThread, type Batch, type Format, type Output } from "./generation-response";
import { ArticleViewer } from "./viewers/ArticleViewer";
import { CarouselViewer } from "./viewers/CarouselViewer";
import { ClipViewer } from "./viewers/ClipViewer";
import { LinkedInViewer } from "./viewers/LinkedInViewer";
import { NewsletterViewer } from "./viewers/NewsletterViewer";
import { XViewer } from "./viewers/XViewer";
import { firstLine, parseNewsletter, readMinutes, wordCount } from "./viewers/export";
import { videoDuration } from "./project-response";
import type { ViewerProps } from "./viewers/shared";

// Figma H1c order and short tab names.
export const tabFormats: readonly [Format, string][] = [
  ["linkedin_posts", "LinkedIn"], ["x_posts", "X"], ["blogs", "Article"],
  ["newsletters", "Newsletter"], ["carousels", "Carousel"], ["short_videos", "Clip"],
];
const tabLabel = (format: Format) => tabFormats.find(([key]) => key === format)![1];
export const newLabel = (format: Format) => ({
  linkedin_posts: "New LinkedIn post", x_posts: "New X post", blogs: "New article",
  newsletters: "New newsletter", carousels: "New carousel", short_videos: "New clip",
})[format];
const viewers: Record<Format, (props: ViewerProps) => ReactNode> = {
  linkedin_posts: LinkedInViewer, x_posts: XViewer, blogs: ArticleViewer,
  newsletters: NewsletterViewer, carousels: CarouselViewer, short_videos: ClipViewer,
};

const outputLabel = (item: Output) => outputThread(item) ? "X thread" : formatSingularLabel(item.feature);
function draftTitle(item: Output, index: number) {
  const text = item.feature === "newsletters" ? parseNewsletter(item.text).subject ?? firstLine(parseNewsletter(item.text).body) : firstLine(item.text);
  return text || `${outputLabel(item)} ${index + 1}`;
}
function clipSeconds(data: Output["data"]) {
  const total = clipSegments(data).reduce((sum, range) => sum + (range.endSeconds - range.startSeconds), 0);
  return total > 0 ? total : null;
}
function draftKind(item: Output) {
  const thread = outputThread(item);
  if (thread) return `Thread · ${pluralize(thread.posts.length, "post")}`;
  if (item.feature === "x_posts") return "Single post";
  if (item.feature === "carousels") return pluralize(item.assets?.length ?? 0, "slide");
  if (item.feature === "short_videos") { const seconds = clipSeconds(item.data); return [clipRange(item.data), seconds && videoDuration(seconds)].filter(Boolean).join(" · ") || "Short clip"; }
  if (item.feature === "blogs") return `${readMinutes(item.text)} min read`;
  return pluralize(wordCount(item.text), "word");
}
function draftMeta(item: Output) {
  const meta = [draftKind(item), item.createdAt && relativeAge(item.createdAt)].filter(Boolean).join(" · ");
  // Focus leads and truncates so kind and age stay visible.
  return item.focus ? <><span className="min-w-0 truncate" title={item.focus}>{item.focus}</span><span className="shrink-0 tabular-nums">· {meta}</span></> : <span className="truncate tabular-nums">{meta}</span>;
}

export function OutputReader({
  outputs,
  api,
  projectId,
  readyBatch,
  viewRequest,
  generating = [],
  status,
  onCreate,
}: {
  outputs: Output[];
  api: StudioApi;
  projectId: string;
  readyBatch?: Batch | null;
  viewRequest?: { feature: Format; sequence: number } | null;
  /** Formats with a pending slot in the active batch. */
  generating?: readonly Format[];
  /** Generation pill owned by the panel; stacked with the ready pill. */
  status?: ReactNode;
  onCreate?: (format: Format) => void;
}) {
  const [viewedReadyIds, setViewedReadyIds] = useState<string[]>([]);
  const [selected, setSelected] = useState(() => outputs[0]?.id ?? "");
  const [pendingTab, setPendingTab] = useState<Format | null>(null);
  const [draftsOpen, setDraftsOpen] = useState(false);
  useEffect(() => {
    setSelected(current => outputs.some(output => output.id === current) ? current : outputs[0]?.id ?? "");
  }, [outputs]);
  const output = outputs.find(o => o.id === selected) ?? outputs[0];
  // A pending tab resolves to its first draft when it lands, or falls back to the selection if that format stops generating.
  useEffect(() => {
    if (!pendingTab) return;
    const arrived = outputs.find(item => item.feature === pendingTab);
    if (arrived) { setSelected(arrived.id); setPendingTab(null); }
    else if (!generating.includes(pendingTab)) setPendingTab(null);
  }, [pendingTab, outputs, generating]);
  // A draft on screen counts as viewed, so its "ready" pill never covers it.
  const shownId = pendingTab ? "" : output?.id ?? "";
  useEffect(() => {
    if (shownId) setViewedReadyIds(current => current.includes(shownId) ? current : [...current, shownId]);
  }, [shownId]);
  const motion = useContentMotion(pendingTab ? `pending-${pendingTab}` : selected);
  const draftMotion = useContentMotion<HTMLDivElement>(pendingTab ?? output?.feature ?? "");
  const tabRow = useActiveIndicator<HTMLDivElement>(`${pendingTab ?? output?.feature}:${outputs.length}:${generating.join()}`);
  useEffect(() => {
    // tabRow is a callback ref; the reader is the only format tablist on the page.
    document.querySelector('.output-workspace [role=tab][aria-selected="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
  }, [pendingTab ?? output?.feature]);
  const focusRequested = useRef(false);
  useEffect(() => {
    if (focusRequested.current) {
      motion.current?.focus();
      focusRequested.current = false;
    }
  }, [selected, motion]);
  function choose(id: string) {
    setPendingTab(null);
    setDraftsOpen(false);
    if (id !== selected) setSelected(id);
  }
  function focusOutput(id: string) {
    setPendingTab(null);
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
  if (!output) return null;
  const activeFormat = pendingTab ?? output.feature;
  const tabs = tabFormats.filter(([key]) => outputs.some(item => item.feature === key) || generating.includes(key));
  const drafts = outputs.filter(item => item.feature === activeFormat);
  const draftIndex = drafts.findIndex(item => item.id === output.id);
  const isGenerating = generating.includes(activeFormat);
  const shown = pendingTab ? null : output;
  const Viewer = shown ? viewers[shown.feature] : null;
  const firstReady = readyOutputs[0];
  const retention = output.retentionMode === "while_paid" ? "Saved while paid" : `Saved until ${formatDate(output.expiresAt)}`;
  function selectTab(key: Format) {
    const first = outputs.find(item => item.feature === key);
    if (first) choose(first.id);
    else setPendingTab(key);
  }
  function moveTab(event: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const index = (tabs.findIndex(([key]) => key === activeFormat) + step + tabs.length) % tabs.length;
    selectTab(tabs[index]![0]);
    event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]")[index]?.focus();
  }
  const partial = readyBatch?.status === "partial" ? { total: readyBatch.slots.length, ready: readyBatch.slots.filter(slot => slot.status === "ready").length } : null;
  const draftList = <>
    {isGenerating && <DraftCard state="generating" title={newLabel(activeFormat)} meta="Generating" />}
    {drafts.map((item, index) => (
      <DraftCard key={item.id} state={!pendingTab && item.id === output.id ? "selected" : "default"} title={draftTitle(item, index)} meta={draftMeta(item)} onClick={() => choose(item.id)} />
    ))}
    {onCreate && <Button variant="outline" size="compact" className="mt-2 h-10 w-full border-dashed bg-transparent text-muted-foreground max-lg:border-solid max-lg:bg-surface max-lg:text-ink max-md:h-11 md:max-lg:h-9" onClick={() => { setDraftsOpen(false); onCreate(activeFormat); }}>
      <Icon name="plus" />{newLabel(activeFormat)}
    </Button>}
  </>;
  return (
    // Phones: clear the floating pills so they never cover viewer actions.
    <section className={cn("output-workspace flex min-w-0 flex-1 flex-col", (status || firstReady) && "max-md:pb-20")} aria-label="Generated content">
      <h2 id="saved-content-heading" tabIndex={-1} className="sr-only">Saved content</h2>
      <div className="flex items-center gap-4 border-0 border-b border-solid border-border-soft px-6 max-md:px-3 lg:border-b-0 lg:px-7 lg:pt-4">
        <div ref={tabRow} role="tablist" aria-label="Formats" onKeyDown={moveTab} className="relative -mb-px flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] max-lg:[mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)] lg:mb-0 lg:flex-none lg:gap-0.5 lg:rounded-md lg:bg-subtle lg:p-1">
          <span aria-hidden="true" data-indicator className={cn(indicatorClass, "max-lg:after:absolute max-lg:after:inset-x-3.5 max-lg:after:bottom-0 max-lg:after:h-0.5 max-lg:after:rounded-full max-lg:after:bg-ink max-lg:after:content-[''] lg:rounded-sm lg:bg-surface lg:shadow-[var(--elev-1)]")} />
          {tabs.map(([key, label]) => (
            <FormatSwitcherTab key={key} label={label} count={outputs.filter(item => item.feature === key).length} active={key === activeFormat}
              tabIndex={key === activeFormat ? 0 : -1} onClick={() => selectTab(key)} />
          ))}
        </div>
        <span className="ml-auto shrink-0 text-label text-text-subtle max-md:hidden">{retention}</span>
      </div>
      <div className="flex min-h-0 flex-1 gap-4 p-4 max-md:flex-col max-md:gap-3 md:max-lg:gap-0 md:max-lg:p-0 lg:gap-6 lg:px-7 lg:py-5">
        <nav aria-label={`${tabLabel(activeFormat)} drafts`} className="flex w-[240px] shrink-0 flex-col gap-1 max-md:hidden lg:sticky lg:top-[76px] lg:self-start md:max-lg:border-0 md:max-lg:border-r md:max-lg:border-solid md:max-lg:border-border-soft md:max-lg:bg-rail md:max-lg:p-3.5 lg:w-[272px]">
          <p className="m-0 flex items-baseline justify-between px-1 pb-1.5 text-label text-muted-foreground">
            <span>{tabLabel(activeFormat)} drafts · {drafts.length}</span>
            <span className="text-text-subtle lg:hidden">Newest</span>
          </p>
          <div ref={draftMotion} className="flex flex-col gap-1">{draftList}</div>
        </nav>
        <div className="flex gap-2 md:hidden">
          <Button variant="outline" className="h-11 min-w-0 flex-1 justify-between gap-2 px-3 text-ui" aria-haspopup="dialog" onClick={() => setDraftsOpen(true)}>
            <span className="truncate">{pendingTab ? `Generating ${tabLabel(activeFormat)}` : draftTitle(output, draftIndex)}</span>
            <span className="flex shrink-0 items-center gap-1 font-mono text-mono text-text-subtle">{pendingTab || drafts.length === 0 ? "Generating" : `${draftIndex + 1} of ${drafts.length}`}<Icon name="chevron-down" size={14} className={cn("transition-transform duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-reduce:transition-none", draftsOpen && "rotate-180")} /></span>
          </Button>
        </div>
        <article ref={motion} tabIndex={-1} aria-label={shown ? `${outputLabel(shown)} output` : `${tabLabel(activeFormat)} generating`}
          className={cn("min-w-0 flex-1 outline-none focus-visible:ring-2 focus-visible:ring-ring md:rounded-xl md:border md:border-solid md:border-border-soft md:bg-paper", "md:min-h-[560px] md:max-lg:rounded-none md:max-lg:border-0 md:max-lg:bg-transparent")}>
          {shown && Viewer ? <Viewer key={shown.id} api={api} projectId={projectId} output={shown} /> : (
            <div className="grid min-h-[320px] place-content-center gap-2 text-center text-ui text-muted-foreground" role="status">
              <Icon name="loader" size={20} className="mx-auto animate-spin text-primary motion-reduce:animate-none" />
              Generating {tabLabel(activeFormat)}. It appears here when ready.
            </div>
          )}
        </article>
      </div>
      <Sheet variant="bottom" open={draftsOpen} onClose={() => setDraftsOpen(false)} label={`${tabLabel(activeFormat)} drafts`}>
        <div className="flex items-baseline justify-between px-5 pt-3 pb-2">
          <h3 className="m-0 font-sans text-heading-md font-semibold tracking-normal">{tabLabel(activeFormat)} drafts</h3>
          <span className="font-mono text-mono text-text-subtle">{pluralize(drafts.length, "draft")}</span>
        </div>
        <p className="m-0 px-5 pb-2 text-label text-text-subtle">{retention}</p>
        <div className="flex flex-col gap-1 overflow-y-auto px-4 pb-6">{draftList}</div>
      </Sheet>
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(24px+env(safe-area-inset-bottom))] z-40 flex flex-col items-center gap-2 px-4 [&>*]:pointer-events-auto">
        <FloatingPillExit>{status}</FloatingPillExit>
        <FloatingPillExit>{firstReady && <FloatingStatusPill status={partial ? "warning" : "ready"}
          label={partial ? `${partial.ready} of ${partial.total} ready · ${partial.total - partial.ready} couldn't finish` : `New ${outputLabel(firstReady).replace(/^(?!LinkedIn|X)./, letter => letter.toLowerCase())} ready`}
          actions={[{ label: "View", arrow: true, onClick: () => { setViewedReadyIds(current => [...current, firstReady.id]); focusOutput(firstReady.id); } }]}
          onDismiss={() => setViewedReadyIds(current => [...current, ...readyOutputs.map(item => item.id)])} />}</FloatingPillExit>
      </div>
    </section>
  );
}
