import { Component, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useRouteMotion } from "../shared/ui/motion";
import { SignIn } from "../features/signin/SignIn";
import { Brand } from "../shared/ui/Brand";
import { Icon } from "../shared/ui/Icon";
import { useAppearanceTheme } from "../shared/ui/Appearance";
import { BrandSettings } from "../features/brand/BrandSettings";
import { Avatar, Settings, SettingsFrame } from "../features/account/Settings";
import { readLocation, readReturnPath, type Route } from "./routes";
import { Workspace } from "./Workspace";

import { SessionProvider, useSession } from "../shared/auth/session";
import { LiveProjects } from "../features/projects/LiveProjects";
import { createApi, type StudioApi } from "../shared/api/client";
import { firebaseAuth } from "../shared/auth/firebase";
import { navigate, useLocation } from "./navigation";

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page">
        <section className="empty-panel" role="alert">
          <h1>Something went wrong</h1>
          <p>Riflo ran into an unexpected error. Reload the page to continue.</p>
          <Button type="button" onClick={() => window.location.reload()}>Reload</Button>
        </section>
      </main>
    );
  }
}

export function App() {
  useAppearanceTheme();
  const location = useLocation();
  return (
    <SessionProvider>
      <LiveStudio location={location} />
    </SessionProvider>
  );
}

function LiveStudio({ location }: { location: URL }) {
  const session = useSession();
  const { route } = readLocation(location);
  const signingOutRef = useRef(false);
  const api = useMemo(() => session.user ? createApi({
    getToken: (forceRefresh?: boolean) => session.user!.getIdToken(forceRefresh),
    isCurrent: () => firebaseAuth().currentUser === session.user,
  }) : undefined, [session.user]);
  async function handleLogout() {
    signingOutRef.current = true;
    try {
      await session.logout();
    } finally {
      if (firebaseAuth().currentUser) {
        signingOutRef.current = false;
      }
    }
  }
  useEffect(() => {
    if (session.loading) return;
    if (session.user) {
      if (!signingOutRef.current && route === "signin") {
        navigate(readReturnPath(location) ?? "/projects", true);
      }
      return;
    }
    const signingOut = signingOutRef.current;
    signingOutRef.current = false;
    if (location.pathname !== "/signin") {
      const next = !signingOut && route !== "signin" && route !== "missing"
        ? `/signin?next=${encodeURIComponent(location.pathname)}`
        : "/signin";
      navigate(next, true);
    } else if (signingOut && location.search) {
      navigate("/signin", true);
    }
  }, [session.loading, session.user, route, location.href]);
  if (session.loading) {
    return (
      <main className="studio-loading" role="status">
        <Brand />
        <div className="studio-loading-status">
          <span className="generation-spinner" aria-hidden="true" />
          <span>Loading…</span>
        </div>
      </main>
    );
  }
  if (!session.user) {
    return <SignIn />;
  }
  if (route === "signin") {
    return null;
  }
  return (
    <Studio
      key={session.user.uid}
      api={api!}
      location={location}
      identity={
        session.user.displayName || session.user.email || "Your account"
      }
      email={session.user.email ?? undefined}
      photoURL={session.user.photoURL ?? undefined}
      logout={handleLogout}
      busy={session.busy}
      error={session.error}
    />
  );
}

function Studio({
  api,
  location,
  identity,
  email,
  photoURL,
  logout,
  busy,
  error,
}: {
  api: StudioApi;
  location: URL;
  identity?: string;
  email?: string;
  photoURL?: string;
  logout?: () => Promise<void>;
  busy?: boolean;
  error?: string;
}) {
  const { route, projectId } = readLocation(location);
  const settings = route === "settings" || route === "brand";
  const page = settings ? "settings" : location.pathname + location.search;
  const main = useRouteMotion(page);
  const previous = useRef(page);
  useEffect(() => {
    if (previous.current !== page) {
      main.current?.focus();
      window.scrollTo(0, 0);
    }
    previous.current = page;
  }, [page]);
  useEffect(() => {
    const titles: Partial<Record<Route, string>> = {
      "project-settings": "Project settings — Riflo",
      project: "Project — Riflo",
      missing: "Page not found — Riflo",
    };
    document.title = titles[route] ?? `${route[0].toUpperCase() + route.slice(1)} — Riflo`;
  }, [route]);
  const navigation = [
    { path: "/projects", label: "Projects", icon: "projects" },
    { path: "/usage", label: "Usage", icon: "usage" },
    { path: "/connections", label: "Connections", icon: "link" },
  ] as const;
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="workspace">
        <aside className="sidebar">
          <a
            className="brand-link"
            href="/projects"
            aria-label="Riflo projects"
          >
            <Brand />
          </a>
          <nav aria-label="Main navigation">
            {navigation.map((item) => (
              <a
                key={item.path}
                href={item.path}
                aria-current={
                  (route === "project" || route === "project-settings" ? "/projects" : `/${route}`) ===
                  item.path
                    ? "page"
                    : undefined
                }
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </a>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <Avatar identity={identity} photoURL={photoURL} />
            <div>
              <strong title={identity}>{identity}</strong>
              <span>Google account</span>
            </div>
            <a className="settings-trigger" href="/settings" aria-label="Settings" title="Settings" aria-current={settings ? "page" : undefined}><Icon name="settings" /></a>
          </div>
        </aside>
        <div className="workspace-body">
          <main ref={main} id="main" className="page" tabIndex={-1}>
            {settings ? (
              <StudioSettings section={route === "brand" ? "brand" : "general"} api={api} identity={identity} email={email} photoURL={photoURL} logout={logout} busy={busy} error={error} />
            ) : (route === "project" || route === "project-settings") && projectId ? (
              <LiveProjects api={api} route={route} projectId={projectId} />
            ) : (
              <Workspace api={api} route={route === "projects" || route === "usage" || route === "connections" ? route : "missing"} />
            )}
          </main>
        </div>
      </div>
    </>
  );
}

function StudioSettings({ section, api, ...general }: Omit<Parameters<typeof Settings>[0], "api"> & {
  section: "general" | "brand"; api: StudioApi;
}) {
  return <SettingsFrame section={section}>
    {section === "general" ? <Settings {...general} api={api} /> : <BrandSettings api={api} />}
  </SettingsFrame>;
}
