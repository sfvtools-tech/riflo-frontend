import { Component, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { useRouteMotion } from "../shared/ui/motion";
import { SignIn } from "../features/signin/SignIn";
import { Brand } from "../shared/ui/Brand";
import { Icon } from "../shared/ui/Icon";
import { AccessBanner, LoadErrorState, StandalonePage, systemActionClass } from "../shared/ui/Patterns";
import { useAppearanceTheme } from "../shared/ui/Appearance";
import { BrandSettings } from "../features/brand/BrandSettings";
import { Settings, SettingsFrame, type SettingsSection } from "../features/account/Settings";
import { readCapabilities } from "../features/account/account-response";
import { accessMessage } from "../features/account/access-message";
import { Shell } from "./Shell";
import { readLocation, readReturnPath, type Route } from "./routes";
import { Workspace } from "./Workspace";

import { SessionProvider, useSession } from "../shared/auth/session";
import { LiveProjects } from "../features/projects/LiveProjects";
import { createApi, type StudioApi } from "../shared/api/client";
import { firebaseAuth } from "../shared/auth/firebase";
import { navigate, useDiscardPrompt, useLocation } from "./navigation";

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <StandalonePage>
        <LoadErrorState
          heading="h1"
          icon="triangle-alert"
          tone="error"
          title="Riflo ran into an unexpected error"
          detail="Reloading usually fixes this. Your saved projects are safe."
          actions={<>
            <Button type="button" className={systemActionClass} onClick={() => window.location.reload()}><Icon name="rotate-cw" className="size-4 md:size-3.5" />Reload Riflo</Button>
            <Button variant="outline" asChild className={systemActionClass}><a href="/projects">Back to projects</a></Button>
          </>}
        />
      </StandalonePage>
    );
  }
}

export function App() {
  useAppearanceTheme();
  const location = useLocation();
  return (
    <SessionProvider>
      <LiveStudio location={location} />
      <DiscardDialog />
    </SessionProvider>
  );
}

function DiscardDialog() {
  const { prompt, settle } = useDiscardPrompt();
  // Keep the last prompt rendered so the dialog plays its exit instead of vanishing.
  const last = useRef(prompt);
  if (prompt) last.current = prompt;
  return last.current ? <ConfirmDialog {...last.current} open={!!prompt} destructive onConfirm={() => settle(true)} onCancel={() => settle(false)} /> : null;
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
        <Brand className="gap-2 text-[22px] md:gap-2.5 md:text-[28px]" />
        <Icon name="loader" size={22} className="size-5 animate-spin text-primary motion-reduce:animate-none md:size-[22px]" />
        <span className="-mt-1.5 text-ui font-normal text-muted-foreground md:mt-0 md:text-body-sm md:font-medium">Checking your session</span>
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
  const settings = route === "settings" || route === "brand" || route === "usage";
  // Account load failures replace the whole shell; retry remounts it to read again.
  const [accountError, setAccountError] = useState("");
  // Project Details (/settings) is a drawer over the same workspace, not a new page.
  const page = settings ? "settings" : route === "project-settings" ? `/projects/${projectId}` : location.pathname + location.search;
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
  if (route === "missing") {
    return (
      <StandalonePage>
        <LoadErrorState
          heading="h1"
          alert={false}
          icon="file-question"
          title="We couldn't find that page"
          detail="The link may be mistyped or out of date."
          actions={<Button asChild className={systemActionClass}><a href="/projects">Back to projects</a></Button>}
        />
      </StandalonePage>
    );
  }
  if (accountError === location.pathname) {
    return (
      <StandalonePage>
        <LoadErrorState
          heading="h1"
          icon="user-x"
          tone="error"
          title="Couldn't load your account"
          detail={<>
            We couldn't reach your account right now. Your projects and drafts are safe.
            {error && <InlineNoticeBanner tone="danger" className="mt-4 text-left">{error}</InlineNoticeBanner>}
          </>}
          onRetry={() => setAccountError("")}
          actions={<>
            <Button variant="outline" asChild className={systemActionClass}><a href="/projects">Back to projects</a></Button>
            {logout && <Button variant="outline" className={systemActionClass} disabled={busy} onClick={() => void logout()}>{busy ? "Signing out..." : "Sign out"}</Button>}
          </>}
          caption={email ? `Signed in as ${email}` : undefined}
        />
      </StandalonePage>
    );
  }
  const onAccountError = () => setAccountError(location.pathname);
  return (
    <Shell api={api} route={route} projectId={projectId} path={location.pathname} identity={identity} photoURL={photoURL}>
      <main ref={main} id="main" className="page" tabIndex={-1}>
        {settings ? (
          <StudioSettings section={route === "brand" ? "brand" : route === "usage" ? "usage" : "general"} api={api} onAccountError={onAccountError} identity={identity} email={email} photoURL={photoURL} logout={logout} busy={busy} error={error} />
        ) : route === "project" || route === "project-settings" ? (
          <LiveProjects api={api} route={route} projectId={projectId!} />
        ) : (
          <Workspace api={api} onAccountError={onAccountError} route={route === "connections" ? "connections" : "projects"} />
        )}
      </main>
    </Shell>
  );
}

function StudioSettings({ section, api, onAccountError, ...general }: Omit<Parameters<typeof Settings>[0], "api"> & {
  section: SettingsSection; api: StudioApi; onAccountError: () => void;
}) {
  // Usage shows access on its plan card; Personal and Brand reuse the cached account check (no extra reads).
  const [, refresh] = useReducer((value: number) => value + 1, 0);
  useEffect(() => api.onSnapshot(refresh), [api]);
  const capabilities = section === "usage" ? null : api.snapshot("/v1/capabilities", readCapabilities);
  const access = capabilities && accessMessage(capabilities.subscription, capabilities.lifecycle, capabilities.intake);
  return <SettingsFrame section={section} notice={access && <AccessBanner className="mb-6">{access.banner}</AccessBanner>}>
    {section === "general" ? <Settings {...general} api={api} />
      : section === "brand" ? <BrandSettings api={api} />
      : <Workspace api={api} route="usage" onAccountError={onAccountError} />}
  </SettingsFrame>;
}
