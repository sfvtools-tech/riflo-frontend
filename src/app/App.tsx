import { useRouteMotion } from "../shared/ui/motion";
import { Button } from "@/components/ui/button";
import { useEffect, useMemo, useRef, useState } from "react";
import { SignIn } from "../features/signin/SignIn";
import { Brand } from "../shared/ui/Brand";
import { Icon } from "../shared/ui/Icon";
import { useAppearanceTheme } from "../shared/ui/Appearance";
import { BrandSettings } from "../features/brand/BrandSettings";
import { Settings, SettingsFrame } from "../shared/ui/Settings";
import { readLocation } from "./routes";

import { SessionProvider, useSession } from "../shared/auth/session";
import { LiveProjects } from "../features/projects/LiveProjects";
import { createApi, type StudioApi } from "../shared/api/client";
import { firebaseAuth } from "../shared/auth/firebase";
import { navigate, useLocation } from "./navigation";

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
  const api = useMemo(() => session.user ? createApi({
    getToken: () => session.user!.getIdToken(),
    isCurrent: () => firebaseAuth().currentUser === session.user,
  }) : undefined, [session.user]);
  useEffect(() => {
    if (!session.loading && session.user && route === "signin") {
      navigate("/projects", true);
    }
  }, [session.loading, session.user, route]);
  if (session.loading) {
    return (
      <main className="studio-loading" role="status">
        <Brand />
        <div className="studio-loading-status">
          <span className="studio-loading-indicator" aria-hidden="true" />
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
      logout={session.logout}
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
  const { route } = readLocation(location);
  const settings = route === "settings" || route === "brand";
  const page = settings ? "settings" : location.pathname + location.search;
  const main = useRouteMotion(page);
  const previous = useRef(page);
  useEffect(() => {
    if (previous.current !== page) {
      document.getElementById("main")?.focus();
      window.scrollTo(0, 0);
    }
    previous.current = page;
  }, [page]);
  useEffect(() => {
    document.title = `${route === "signin" ? "Sign in" : route === "project-settings" ? "Project settings" : route === "project" ? "Project" : route[0].toUpperCase() + route.slice(1)} — Riflo`;
  }, [route]);
  if (route === "signin") {
    return (
      <Button asChild><a href="/">Return to sign-in</a></Button>
    );
  }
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
            <span className="avatar" aria-hidden="true">{(identity || "R").trim().charAt(0).toUpperCase()}{photoURL && <img src={photoURL} alt="" referrerPolicy="no-referrer" onError={event => { event.currentTarget.style.display = "none"; }} />}</span>
            <div>
              <strong title={identity}>{identity}</strong>
              <span>Google account</span>
            </div>
            <a className="settings-trigger" href="/settings" aria-label="Settings" title="Settings" aria-current={["settings", "brand"].includes(route) ? "page" : undefined}><Icon name="settings" size={18} /></a>
          </div>
        </aside>
        <div className="workspace-body">
          <main ref={main} id="main" className="page" tabIndex={-1}>
            {settings ? (
              <StudioSettings section={route === "brand" ? "brand" : "general"} api={api} identity={identity} email={email} photoURL={photoURL} logout={logout} busy={busy} error={error} />
            ) : (
              <LiveProjects api={api} route={route} />
            )}
          </main>
        </div>
      </div>
    </>
  );
}

function StudioSettings({ section, api, ...general }: Parameters<typeof Settings>[0] & {
  section: "general" | "brand"; api?: StudioApi;
}) {
  const [visitedBrand, setVisitedBrand] = useState(section === "brand");
  useEffect(() => { if (section === "brand") setVisitedBrand(true); }, [section]);
  return <SettingsFrame section={section}>
    {section === "general" && <Settings {...general} api={api} />}
    {(visitedBrand || section === "brand") && <div hidden={section !== "brand"}>
      <BrandSettings api={api} active={section === "brand"} />
    </div>}
  </SettingsFrame>;
}
