import { SkeletonBlock } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type Kind = "projects" | "usage" | "connections" | "project";

function Line({ size = "body" }: { size?: "title" | "body" | "short" }) {
  return <span className={`skeleton skeleton-${size}`} />;
}

export function SavedContentSkeleton() {
  return <div className="page-skeleton saved-content-skeleton" role="status" aria-label="Loading saved content">
    <section className="workspace-empty" aria-hidden="true">
      <div className="section-heading"><Line size="short" /></div>
      <div className="workspace-empty-paper">
        <div className="workspace-content-placeholder skeleton-copy"><Line /><Line /><Line size="short" /></div>
      </div>
    </section>
  </div>;
}

export function PageSkeleton({ kind, contentOnly = false }: { kind: Kind; contentOnly?: boolean }) {
  if (kind === "projects") {
    // Mirrors the library (Figma 105:3291, 495:1765): toolbar, then 96x60 rows on mobile or 184px-tall cards in 2/3 columns (4 with the desktop rail collapsed).
    return (
      <div className="page-skeleton" role="status" aria-label="Loading projects">
        <div aria-hidden="true" className="mb-3.5 flex flex-col gap-3 md:mb-6 md:flex-row md:items-center">
          <SkeletonBlock className="h-10 rounded-md md:h-[38px] md:w-[280px] md:rounded-full" />
          <div className="flex gap-1.5 md:hidden">{["w-11", "w-[62px]", "w-[86px]", "w-[104px]"].map(w => <SkeletonBlock key={w} className={cn("h-7 rounded-full", w)} />)}</div>
          <SkeletonBlock className="h-[34px] w-[310px] rounded-full max-md:hidden" />
        </div>
        <div aria-hidden="true" className="project-grid grid grid-cols-1 gap-2.5 md:grid-cols-2 md:gap-4 lg:grid-cols-3 lg:gap-6">
          {[0, 1, 2, 3, 4, 5].map(i => (
            <div key={i} className="flex gap-3 rounded-md border border-solid border-border-soft bg-surface py-2.5 pr-3 pl-2.5 md:flex-col md:gap-0 md:overflow-hidden md:rounded-[12px] md:p-0">
              <SkeletonBlock className="h-[60px] w-24 shrink-0 rounded-sm md:h-[184px] md:w-full md:rounded-none" />
              <div className="flex min-w-0 flex-1 flex-col justify-center gap-2 md:h-24 md:justify-start md:p-4">
                <SkeletonBlock className="h-3.5 w-4/5 md:h-[13px] md:w-[72%]" />
                <SkeletonBlock className="h-[11px] w-1/2 md:h-[13px] md:w-[40%]" />
                <SkeletonBlock className="mt-auto h-2.5 w-[34%] max-md:hidden" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (kind === "project") {
    // Mirrors the loaded workspace (Figma 109:2, 500:3037): underline tabs (desktop: segmented track), draft rail or mobile picker, reader sheet.
    return <div className="page-skeleton flex flex-1 flex-col" role="status" aria-label="Loading project">
      <div aria-hidden="true" className="flex border-0 border-b border-solid border-border-soft px-6 py-3 max-md:px-4 lg:border-b-0 lg:px-7 lg:pt-4 lg:pb-0">
        <div className="flex min-w-0 items-center gap-3 max-md:gap-2 lg:gap-0.5 lg:rounded-md lg:bg-subtle lg:p-1">
          {["w-16", "w-8", "w-14", "w-20", "w-16", "w-10"].map((w, i) => <span key={i} className={cn("contents lg:flex lg:h-[30px] lg:items-center lg:rounded-sm lg:px-3", i === 0 && "lg:bg-surface")}><SkeletonBlock className={cn("h-4 rounded-full max-md:h-6 lg:h-3", w)} /></span>)}
        </div>
      </div>
      <div aria-hidden="true" className="project-state-skeleton flex min-h-[320px] flex-1 gap-4 p-4 max-md:flex-col max-md:gap-3 lg:gap-6 lg:px-7 lg:py-5">
        <div className="flex w-[240px] shrink-0 flex-col gap-1 max-md:hidden lg:w-[272px]">
          <SkeletonBlock className="mb-2 ml-1 w-28" />
          {[0, 1, 2, 3].map(i => <div key={i} className={cn("flex flex-col gap-2 rounded-md border border-solid px-3 py-3", i === 0 ? "border-border-soft bg-surface" : "border-transparent")}>
            <SkeletonBlock className="w-4/5" /><SkeletonBlock className="h-2.5 w-2/5" />
          </div>)}
        </div>
        <SkeletonBlock className="h-11 shrink-0 rounded-md md:hidden" />
        <div className="flex min-w-0 flex-1 flex-col gap-3 rounded-xl border border-solid border-border-soft bg-surface p-5 md:min-h-[560px] md:p-8">
          <div className="mb-2 flex items-center gap-2 max-lg:hidden"><SkeletonBlock className="w-16" /><SkeletonBlock className="w-6" /><span className="flex-1" /><SkeletonBlock className="h-8 w-20 rounded-sm" /><span className="h-5 w-px bg-border" /><SkeletonBlock className="h-8 w-20 rounded-sm" /></div>
          <div className="mb-3 flex items-center gap-3"><SkeletonBlock kind="circle" className="md:hidden" /><div className="flex flex-1 flex-col gap-2"><SkeletonBlock className="h-4 w-2/3" /><SkeletonBlock className="w-2/5" /></div></div>
          {["w-full", "w-11/12", "w-5/6", "w-3/5", "w-full", "w-11/12", "w-2/3"].map((w, i) => <SkeletonBlock key={i} className={w} />)}
        </div>
      </div>
    </div>;
  }
  // Mirrors ConnectionRow (Figma 275:6739): 40px tile, radius-md row, 86x34 action.
  const row = (key: number) => <div key={key} className="flex items-center gap-2.5 rounded-md border border-solid border-border-soft bg-rail p-3.5 md:gap-3.5 md:px-5 md:py-4">
    <SkeletonBlock className="size-9 shrink-0 rounded-md md:size-10" />
    <div className="flex min-w-0 flex-1 flex-col gap-2"><SkeletonBlock className="w-28" /><SkeletonBlock className="w-[290px] max-w-full" /></div>
    {key === 0 && <SkeletonBlock className="h-3.5 w-[72px] shrink-0 max-md:hidden" />}
    <SkeletonBlock className="h-[34px] w-[86px] shrink-0 rounded-sm" />
  </div>;
  return (
    <div role="status" aria-label={`Loading ${kind}`} className={cn("w-full", kind === "usage" ? "max-w-[920px]" : "connections-page max-w-[760px]")}>
      <div aria-hidden="true" className={cn("flex flex-col", kind === "usage" ? "gap-3.5 md:gap-5" : "gap-2.5")}>
        {!contentOnly && <div className="mb-2 flex flex-col gap-2.5"><SkeletonBlock kind="heading" className={kind === "usage" ? "h-7 w-32" : "h-[30px] w-[164px]"} />{kind !== "usage" && <SkeletonBlock className="h-3.5 w-[240px]" />}</div>}
        {kind === "usage" ? <>
          {/* Figma 273:7357 (desktop) / 505:1584 (mobile). */}
          <div className="flex flex-col justify-center gap-2.5 rounded-lg border border-solid border-border-soft bg-surface p-4 max-md:h-[72px] md:rounded-md md:px-6 md:py-5"><SkeletonBlock className="h-4 w-[150px] md:w-[164px]" /><SkeletonBlock className="h-3 w-[110px] md:w-[138px]" /></div>
          <div className="grid gap-3.5 sm:grid-cols-2 md:gap-6">{[0, 1].map(i => <div key={i} className="flex flex-col gap-3 rounded-lg border border-solid border-border-soft bg-surface p-4 md:gap-[18px] md:px-6 md:py-[22px]">
            <div className="flex justify-between"><SkeletonBlock className="h-3.5 w-[120px] md:w-[118px]" /><SkeletonBlock className="h-3 w-[60px] max-md:hidden" /></div>
            <SkeletonBlock className="h-7 w-[104px] rounded-sm md:h-[30px] md:w-[156px]" /><SkeletonBlock className="h-[7px] rounded-full md:h-[9px]" /><SkeletonBlock className="h-3 w-[168px] md:w-[216px]" />
          </div>)}</div>
        </> : <>
          <SkeletonBlock className="w-24" />{row(0)}
          <SkeletonBlock className="mt-[18px] w-20" />{[1, 2, 3, 4].map(row)}
        </>}
      </div>
    </div>
  );
}
