import { Component, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useRouteMotion } from "../shared/ui/motion";
import { SignIn } from "../features/signin/SignIn";
import { Brand } from "../shared/ui/Brand";
import { Icon } from "../shared/ui/Icon";
import { LoadErrorState, systemActionClass } from "../shared/ui/Patterns";
import { useAppearanceTheme } from "../shared/ui/Appearance";
import { BrandSettings } from "../features/brand/BrandSettings";
import { Settings, SettingsFrame } from "../features/account/Settings";
import { Shell } from "./Shell";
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
      <main className="flex min-h-svh flex-col">
        <a href="/projects" aria-label="Riflo projects" className="flex h-14 items-center px-5 no-underline md:absolute md:top-5 md:left-10 md:h-11 md:p-0">
          <Brand className="text-[22px] md:text-[20px]" />
        </a>
        <div className="flex flex-1 items-center justify-center px-7">
          <LoadErrorState
            heading="h1"
            icon="triangle-alert"
            tone="error"
            title="Riflo ran into an unexpected error"
            detail="Reloading usually fixes this. Your saved projects are safe."
            actions={<>
              <Button type="button" className={systemActionClass} onClick={() => window.location.reload()}><Icon name="rotate-cw" className="size-3.5" />Reload Riflo</Button>
              <Button variant="outline" asChild className={systemActionClass}><a href="/projects">Back to projects</a></Button>
            </>}
          />
        </div>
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
        <Brand className="gap-2.5 text-[28px]" />
        <Icon name="loader" size={22} className="animate-spin text-primary motion-reduce:animate-none" />
        <span className="text-body-sm font-medium text-muted-foreground">Checking your session</span>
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
      "project-settings": "Project settings - Riflo",
      project: "Project - Riflo",
      brand: "Brand Studio - Riflo",
      missing: "Page not found - Riflo",
    };
    document.title = titles[route] ?? `${route[0].toUpperCase() + route.slice(1)} - Riflo`;
  }, [route]);
  return (
    <Shell api={api} route={route} projectId={projectId} path={location.pathname} identity={identity} email={email} photoURL={photoURL} logout={logout} busy={busy}>
      <main ref={main} id="main" className="page" tabIndex={-1}>
        {settings ? (
          <StudioSettings section={route === "brand" ? "brand" : "general"} api={api} identity={identity} email={email} photoURL={photoURL} logout={logout} busy={busy} error={error} />
        ) : (route === "project" || route === "project-settings") && projectId ? (
          <LiveProjects api={api} route={route} projectId={projectId} />
        ) : (
          <Workspace api={api} logout={logout} busy={busy} route={route === "projects" || route === "usage" || route === "connections" ? route : "missing"} />
        )}
      </main>
    </Shell>
  );
}

function StudioSettings({ section, api, ...general }: Omit<Parameters<typeof Settings>[0], "api"> & {
  section: "general" | "brand"; api: StudioApi;
}) {
  return <SettingsFrame section={section}>
    {section === "general" ? <Settings {...general} api={api} /> : <BrandSettings api={api} />}
  </SettingsFrame>;
}
