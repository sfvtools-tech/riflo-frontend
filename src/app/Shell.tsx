import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CreditsPill } from "@/components/ui/credits-pill";
import { cn } from "@/lib/utils";
import { BrandLockup } from "../shared/ui/Brand";
import { Icon, type IconName } from "../shared/ui/Icon";
import type { StudioApi } from "../shared/api/client";
import { readProjects } from "../features/projects/project-response";
import { preloadUsage, readUsage } from "../features/account/usage-response";
import { readCapabilities } from "../features/account/account-response";
import { indicatorClass, useActiveIndicator } from "../shared/ui/motion";
import { requestImport } from "./navigation";
import type { Route } from "./routes";

const destinations: readonly { path: string; label: string; icon: IconName; routes: readonly Route[] }[] = [
  { path: "/projects", label: "Projects", icon: "projects", routes: ["projects", "project", "project-settings"] },
  { path: "/connections", label: "Connections", icon: "link", routes: ["connections"] },
  { path: "/settings", label: "Settings", icon: "settings", routes: ["settings", "brand", "usage"] },
];
const COLLAPSED_KEY = "riflo:sidebar-collapsed";
// Brand link: same hover/press feel as controls; opacity only, so the rail mark never shifts on hover.
const brandLink = "rounded-sm transition-[opacity,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] hover:opacity-80 active:scale-[var(--press-scale)] motion-reduce:transition-none motion-reduce:active:scale-100";

type Account = { identity?: string; photoURL?: string };
type ShellProps = Account & { api: StudioApi; route: Route; projectId?: string; path: string; children: ReactNode };

/** Reads cached display snapshots; only a quiet usage preload on account routes (never project routes). */
function useShellData(api: StudioApi, route: Route) {
  const [, refresh] = useReducer((value: number) => value + 1, 0);
  useEffect(() => api.onSnapshot(refresh), [api]);
  useEffect(() => {
    const controller = new AbortController();
    preloadUsage(api, route, controller.signal);
    return () => controller.abort();
  }, [api, route]);
  const recents = (api.snapshot("/v1/projects", readProjects) ?? []).slice(0, 3);
  const usage = api.snapshot("/v1/usage", readUsage);
  const capabilities = api.snapshot("/v1/capabilities", readCapabilities);
  const credits = usage?.accounting?.mode === "shared_credits"
    ? { remaining: usage.remaining.creationCredits, limit: usage.limits.creationCredits }
    : null;
  const lifecycle = usage?.lifecycle ?? capabilities?.lifecycle;
  const plan = lifecycle?.paid.state === "active" ? "Paid plan"
    : lifecycle?.trial.state === "active" ? "Free trial"
    : lifecycle?.trial.state === "expired" || capabilities?.subscription.active === false ? "Trial ended"
    : "";
  return { recents, credits, plan };
}

export function Shell({ api, route, projectId, path, children, ...account }: ShellProps) {
  const { recents, credits, plan } = useShellData(api, route);
  const [hubCollapsed, setHubCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSED_KEY) === "1"; } catch { return false; }
  });
  // Project routes start as the icon rail; pinning there lasts until the user leaves project routes.
  const onProject = route === "project" || route === "project-settings";
  const [projectPinned, setProjectPinned] = useState(false);
  useEffect(() => { if (!onProject) setProjectPinned(false); }, [onProject]);
  const collapsed = onProject ? !projectPinned : hubCollapsed;
  // Hover/focus on the collapsed rail floats the full panel over the canvas without shifting it.
  const [peek, setPeek] = useState(false);
  const expanded = !collapsed || peek;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = drawer.current;
    if (!node) return;
    if (drawerOpen && !node.open) node.showModal();
    if (!drawerOpen && node.open) node.close();
  }, [drawerOpen]);
  useEffect(() => setDrawerOpen(false), [path]);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const close = () => { if (desktop.matches) setDrawerOpen(false); };
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, []);
  function toggleCollapsed() {
    const next = !collapsed;
    setPeek(false);
    if (onProject) return setProjectPinned(!next);
    setHubCollapsed(next);
    try { localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0"); } catch { /* storage blocked: keep in memory */ }
  }
  const low = !!credits && credits.remaining <= Math.max(1, credits.limit * 0.2);
  const panel = { route, projectId, recents, credits, plan, account };
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <div className="workspace">
        <aside
          className={cn("sidebar sticky top-0 z-40 hidden h-svh shrink-0 transition-[width,box-shadow] duration-[var(--motion-content-t)] ease-[var(--ease-in-out)] motion-reduce:transition-none lg:block", collapsed ? "w-16" : "w-60")}
          data-collapsed={collapsed || undefined}
          onMouseEnter={() => setPeek(collapsed)}
          onMouseLeave={() => setPeek(false)}
          onFocus={() => setPeek(collapsed)}
          onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setPeek(false); }}
        >
          <div className={cn("absolute inset-y-0 left-0 overflow-x-hidden overflow-y-auto overscroll-contain border-0 border-r border-solid border-rail-border bg-rail transition-[width,box-shadow] duration-[var(--motion-content-t)] ease-[var(--ease-in-out)] motion-reduce:transition-none", expanded ? "w-60" : "w-16", peek && collapsed && "shadow-[var(--elev-2)]")}>
            <NavPanel {...panel} collapsed={!expanded} control={
              <Button variant="ghost" size="icon" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-pressed={collapsed} onClick={toggleCollapsed}>
                <Icon name="panel-left" />
              </Button>
            } />
          </div>
        </aside>
        <div className="workspace-body">
          {route !== "project" && <header className="topbar sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2.5 border-0 border-b border-solid border-border-soft bg-paper pr-4 pl-3 md:h-[60px] lg:hidden">
            <Button variant="ghost" size="icon" aria-label="Open navigation" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}>
              <Icon name="menu" />
            </Button>
            <a href="/projects" aria-label="Riflo projects" className={cn("flex min-h-11 items-center", brandLink)}><BrandLockup /></a>
            <div className="ml-auto flex items-center gap-2">
              {credits && <CreditsPill credits={credits.remaining} low={low} className="max-md:hidden" />}
              <Button size="compact" onClick={requestImport}><Icon name="plus" />New</Button>
            </div>
          </header>}
          <dialog
            ref={drawer}
            className="nav-drawer"
            aria-label="Navigation"
            onClose={() => setDrawerOpen(false)}
            onClick={event => { if (event.target === event.currentTarget) setDrawerOpen(false); }}
          >
            <NavPanel {...panel} collapsed={false} control={
              <Button variant="ghost" size="icon" ref={(button: HTMLButtonElement | null) => button?.setAttribute("autofocus", "")} aria-label="Close navigation" onClick={() => setDrawerOpen(false)}>
                <Icon name="close" />
              </Button>
            } />
          </dialog>
          {children}
        </div>
      </div>
    </>
  );
}

function NavPanel({ route, projectId, recents, credits, plan, account, collapsed, control }: {
  route: Route;
  projectId?: string;
  recents: ReturnType<typeof useShellData>["recents"];
  credits: ReturnType<typeof useShellData>["credits"];
  plan: string;
  account: Account;
  collapsed: boolean;
  control: ReactNode;
}) {
  const row = "flex items-center rounded-sm text-ui text-muted-foreground no-underline transition-[color,background-color,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] active:scale-[0.99] motion-reduce:active:scale-100 hover:bg-rail-hover hover:text-ink aria-[current=page]:bg-rail-selected aria-[current=page]:font-medium aria-[current=page]:text-ink max-lg:text-body";
  // The panel fills the rail (64 <-> 240px), so the CTA, nav rows and selected pill are w-full and track the rail edge on
  // every frame with no width animation of their own (lg:pr-[11px]: the rail's 1px border-r is the 12th px, so content
  // is exactly rail - 24 = 40px / 216px). Icons sit at x=32px in both states and rows keep one height.
  // Copy that must not reflow (header, Recents, credits, account) sits in a fixed 216px box clipped by the rail.
  // Everything hidden stays mounted and fades, inert while hidden so it leaves the tab order and a11y tree.
  const fade = cn("transition-opacity duration-[var(--motion-content-t)] ease-[var(--ease-out)] motion-reduce:transition-none", collapsed && "opacity-0");
  const fixed = "lg:w-[216px] lg:min-w-[216px]";
  const active = destinations.find(item => item.routes.includes(route))?.path ?? "";
  const nav = useActiveIndicator<HTMLElement>(active);
  return (
    <div className="flex min-h-full flex-col px-3 py-4 lg:pr-[11px]">
      <div className={cn("flex min-h-9 items-center justify-between", fixed)}>
        <a href="/projects" aria-label="Riflo projects" className={cn("flex min-h-9 items-center px-[7px] max-lg:min-h-11", brandLink)}><BrandLockup markOnly={collapsed} /></a>
        <div className={fade} inert={collapsed}>{control}</div>
      </div>
      <Button
        variant={collapsed ? "outline" : "default"}
        className="mt-4 w-full justify-start overflow-hidden px-[11px] whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] [transition-duration:var(--motion-content-t),var(--motion-content-t),var(--motion-content-t),var(--motion-content-t),var(--motion-control-t)] ease-[var(--ease-in-out)]"
        aria-label={collapsed ? "New project" : undefined}
        title={collapsed ? "New project" : undefined}
        onClick={requestImport}
      >
        <Icon name="plus" /><span className={fade}>New project</span>
      </Button>
      <nav ref={nav} aria-label="Main navigation" className="relative mt-4 flex flex-col gap-1">
        <span aria-hidden="true" data-indicator="y" className={cn(indicatorClass, "right-0 rounded-sm bg-rail-selected motion-reduce:transition-none")} />
        {destinations.map(item => (
          <a
            key={item.path}
            href={item.path}
            title={collapsed ? item.label : undefined}
            aria-current={item.routes.includes(route) ? "page" : undefined}
            className={cn(row, "relative z-10 h-10 w-full gap-2.5 overflow-hidden px-3 font-medium whitespace-nowrap max-lg:h-11 aria-[current=page]:bg-transparent aria-[current=page]:hover:bg-transparent")}
          >
            <Icon name={item.icon} />
            <span className={fade}>{item.label}</span>
          </a>
        ))}
      </nav>
      {recents.length > 0 && (
        <section aria-labelledby="recent-projects" className={cn("mt-6", fixed, fade)} inert={collapsed}>
          <h2 id="recent-projects" className="m-0 px-2.5 pb-1 font-[inherit] text-caption font-medium tracking-[0.005em] text-text-subtle uppercase">Recents</h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {recents.map(project => {
              const current = project.id === projectId;
              return (
                <li key={project.id}>
                  <a href={`/projects/${project.id}`} aria-current={current ? "page" : undefined} title={project.source.name} className={cn(row, "group h-[34px] gap-2 px-2.5 max-lg:h-11")}>
                    <span aria-hidden="true" className="size-1.5 shrink-0 scale-[0.83] rounded-full bg-success opacity-70 transition-[opacity,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] group-hover:scale-100 group-hover:opacity-100 group-aria-[current=page]:scale-100 group-aria-[current=page]:opacity-100 motion-reduce:transition-none" />
                    <span className="truncate">{project.source.name}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <div className={cn("mt-auto flex w-full flex-col gap-2.5 pt-6", fixed)}>
        {credits && (
          <div className={fade} inert={collapsed}>
            <a href="/usage" aria-label={`Creation credits: ${credits.remaining} of ${credits.limit} left. View usage`} className="block rounded-md border border-solid border-border-soft bg-surface px-3 py-2.5 no-underline outline-none transition-[color,background-color,border-color,box-shadow,transform,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] hover:border-border-hover hover:bg-surface-hover hover:shadow-[var(--elev-1)] focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100">
              <div className="flex items-center justify-between text-label text-muted-foreground">
                <span className="font-medium">Creation credits</span>
                <span className="font-mono text-mono font-medium slashed-zero tabular-nums text-ink">{credits.remaining} / {credits.limit}</span>
              </div>
              <div className="mt-1.5 h-[5px] overflow-hidden rounded-full bg-subtle" role="presentation">
                <div className="h-full rounded-full bg-primary transition-[width] duration-[var(--motion-content-t)] ease-[var(--ease-in-out)] motion-reduce:transition-none" style={{ width: `${credits.limit ? Math.min(100, (credits.remaining / credits.limit) * 100) : 0}%` }} />
              </div>
            </a>
          </div>
        )}
        <div className="flex items-center gap-2 px-1.5 py-1.5">
          <Initials identity={account.identity} photoURL={account.photoURL} />
          <div className={cn("min-w-0 flex-1", fade)} inert={collapsed}>
            <strong className="block truncate text-ui font-medium text-ink" title={account.identity}>{account.identity}</strong>
            {plan && <span className="block truncate text-caption font-medium text-text-subtle">{plan}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Initials({ identity, photoURL }: { identity?: string; photoURL?: string }) {
  const words = (identity || "").replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  const initials = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "U").slice(0, 2)).toUpperCase();
  return (
    <span aria-hidden="true" className="relative grid size-7 shrink-0 place-items-center overflow-hidden rounded-full bg-primary-tint text-caption font-medium text-primary">
      {initials}
      {photoURL && <img src={photoURL} alt="" referrerPolicy="no-referrer" ref={img => { if (img?.complete && img.naturalWidth) img.dataset.loaded = ""; }} onLoad={event => { event.currentTarget.dataset.loaded = ""; }} className="absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-[var(--motion-content-t)] ease-[var(--ease-out)] data-[loaded]:opacity-100 motion-reduce:transition-none" onError={event => { event.currentTarget.style.display = "none"; }} />}
    </span>
  );
}
