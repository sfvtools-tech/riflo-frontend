type Kind = "projects" | "usage" | "connections" | "project";

function Line({ size = "body" }: { size?: "eyebrow" | "title" | "body" | "short" | "button" }) {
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
  if (kind === "projects" && !contentOnly) {
    return <div className="project-library">
      <div className="library-heading">
        <div className="library-heading-copy"><h1>All projects</h1><p>Your videos and everything you create from them</p></div>
        <span className="skeleton library-loading-action" aria-hidden="true" />
      </div>
      <PageSkeleton kind="projects" contentOnly />
    </div>;
  }
  if (kind === "projects" && contentOnly) {
    return (
      <div className="page-skeleton library-skeleton" role="status" aria-label="Loading projects">
        <div className="library-ledger" aria-hidden="true">
          {[0, 1, 2, 3].map(i => (
            <div className="library-row" key={i}>
              <Line /><Line size="short" /><Line size="short" /><Line size="short" />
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
  return (
    <div className="page-skeleton" role="status" aria-label={`Loading ${kind}`}>
      <div aria-hidden="true">
        {!contentOnly && <div className="page-heading"><div className="skeleton-copy"><Line size="title" /><Line /></div></div>}
        {kind === "usage" ? <><div className="allowance-period"><div className="skeleton-copy"><Line size="eyebrow" /><Line size="title" /><Line /></div></div><div className="allowance-ledger"><div className="allowance-head">{[0, 1, 2, 3].map(i => <Line size="short" key={i} />)}</div>{[0, 1, 2, 3, 4, 5, 6].map(i => <div className="allowance-row" key={i}><div className="allowance-name skeleton-copy"><Line size="short" /><Line /></div>{[0, 1, 2].map(j => <Line size="short" key={j} />)}</div>)}</div></> :
          <div className="connection-sheet flex flex-col gap-5 border-0 border-t border-solid border-border py-7 sm:flex-row sm:items-start sm:gap-6 sm:py-9"><span className="skeleton connection-mark" /><div className="skeleton-copy skeleton-grow"><Line size="title" /><Line /><Line /><Line size="short" /><div className="action-row"><Line size="button" /><Line size="button" /></div></div></div>}
      </div>
    </div>
  );
}
