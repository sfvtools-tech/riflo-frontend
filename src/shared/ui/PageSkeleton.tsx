import { SkeletonBlock } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { panelClass } from "./Patterns";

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
    // Mirrors the library: 96x60 rows on mobile, 16:9 cards in 2 (tablet) or 3 (desktop) columns.
    return (
      <div className="page-skeleton" role="status" aria-label="Loading projects">
        <div aria-hidden="true" className="grid grid-cols-1 gap-2.5 md:grid-cols-2 md:gap-4 lg:grid-cols-3 lg:gap-5">
          {[0, 1, 2, 3, 4, 5].map(i => (
            <div key={i} className="flex gap-3 rounded-md border border-solid border-border bg-surface p-3 md:flex-col md:gap-0 md:overflow-hidden md:rounded-lg md:p-0">
              <SkeletonBlock className="h-[60px] w-24 shrink-0 rounded-sm md:aspect-video md:h-auto md:w-full md:rounded-none" />
              <div className="flex min-w-0 flex-1 flex-col justify-center gap-2 md:p-3.5">
                <SkeletonBlock className="w-4/5" />
                <SkeletonBlock className="w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (kind === "project") {
    return <div className="page-skeleton project-workspace-page project-page-skeleton" role="status" aria-label="Loading project">
      {!contentOnly && <div className="project-source-summary" aria-hidden="true">
        <div className="workspace-skeleton-header skeleton-copy"><Line size="title" /><Line size="short" /></div>
      </div>}
      <div className="project-state-skeleton" aria-hidden="true"><span className="skeleton" /><div className="skeleton-copy"><Line size="short" /><Line size="title" /><Line /><Line size="short" /></div></div>
    </div>;
  }
  const row = (key: number) => <div key={key} className={cn(panelClass, "flex items-center gap-3 px-4 py-3.5 sm:px-5")}>
    <SkeletonBlock className="size-11 shrink-0 rounded-md" />
    <div className="flex min-w-0 flex-1 flex-col gap-2"><SkeletonBlock className="w-24" /><SkeletonBlock className="w-3/5" /></div>
    <SkeletonBlock className="h-8 w-20 shrink-0 rounded-sm" />
  </div>;
  return (
    <div role="status" aria-label={`Loading ${kind}`} className={cn("mx-auto w-full", kind === "usage" ? "max-w-[860px]" : "max-w-[760px]")}>
      <div aria-hidden="true" className="flex flex-col gap-4">
        {!contentOnly && <div className="mb-2 flex flex-col gap-2.5"><SkeletonBlock kind="heading" className="h-7 w-32" /><SkeletonBlock className="w-60" /></div>}
        {kind === "usage" ? <>
          <div className={cn(panelClass, "flex flex-col gap-2.5")}><SkeletonBlock className="w-36" /><SkeletonBlock className="w-52" /></div>
          <div className="grid gap-4 sm:grid-cols-2">{[0, 1].map(i => <div key={i} className={cn(panelClass, "flex flex-col gap-3")}>
            <div className="flex justify-between"><SkeletonBlock className="w-28" /><SkeletonBlock className="w-14" /></div>
            <SkeletonBlock className="h-9 w-28 rounded-sm" /><SkeletonBlock className="h-1.5 rounded-full" /><SkeletonBlock className="w-40" />
          </div>)}</div>
        </> : <>
          <SkeletonBlock className="w-24" />{row(0)}
          <SkeletonBlock className="mt-2 w-20" />{[1, 2, 3, 4].map(row)}
        </>}
      </div>
    </div>
  );
}
