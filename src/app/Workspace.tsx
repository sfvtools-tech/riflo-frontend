import { Button } from "@/components/ui/button";
import { useReadyMotion } from "../shared/ui/motion";
import { PageSkeleton } from "../shared/ui/PageSkeleton";
import { LoadErrorState, PageHeader, systemActionClass } from "../shared/ui/Patterns";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { useEffect, useState } from "react";
import { errorMessage, isAbortError, isAccessDenied, type StudioApi } from "../shared/api/client";
import {
  readCapabilities,
  intakeAvailable,
  readConnection,
  type Capabilities,
  type Connection,
} from "../features/account/account-response";
import { DriveConnection } from "../features/projects/DriveConnection";
import { ProjectLibrary } from "../features/projects/ProjectLibrary";
import { retentionRefreshDelay } from "../features/projects/retention";
import { UsagePage } from "../features/account/UsagePage";
import { accessMessage } from "../features/account/access-message";

export type WorkspaceRoute = "projects" | "usage" | "connections" | "missing";

type AccountProps = { logout?: () => Promise<void>; busy?: boolean };

export function Workspace({ route, ...props }: AccountProps & { route: WorkspaceRoute; api: StudioApi }) {
  if (route === "missing") {
    return (
      <LoadErrorState
        heading="h1"
        alert={false}
        icon="file-question"
        title="We couldn't find that page"
        detail="The link may be mistyped or out of date. Everything you saved is safe in Projects."
        actions={<Button asChild className={systemActionClass}><a href="/projects">Back to projects</a></Button>}
      />
    );
  }
  return <AccountWorkspace route={route} {...props} />;
}

function AccountWorkspace({ route, api, logout, busy }: AccountProps & { route: Exclude<WorkspaceRoute, "missing">; api: StudioApi }) {
  const usesDrive = route === "projects" || route === "connections";
  const [capabilities, setCapabilities] = useState<Capabilities | null>(() => api.snapshot("/v1/capabilities", readCapabilities));
  const [connection, setConnection] = useState<Connection | null>(() => api.snapshot("/v1/drive/connection", readConnection));
  const [connectionError, setConnectionError] = useState("");
  const [connectionRefresh, setConnectionRefresh] = useState(0);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [checkingConnection, setCheckingConnection] = useState(true);
  const [driveRecoveryVisible, setDriveRecoveryVisible] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setCheckingAccess(true);
    api("/v1/capabilities", controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setCapabilities(readCapabilities(value));
        }
      })
      .catch((cause: unknown) => {
        if (!isAbortError(cause, controller.signal)) {
          if (isAccessDenied(cause)) setCapabilities(null);
          setError(errorMessage(cause));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setCheckingAccess(false);
        }
      });
    return () => controller.abort();
  }, [api, refresh, route]);
  useEffect(() => {
    if (!usesDrive) return;
    const controller = new AbortController();
    setCheckingConnection(true);
    setConnectionError("");
    const timeout = setTimeout(() => {
      setConnectionError("Google Drive status took too long to load.");
      setCheckingConnection(false);
      controller.abort();
    }, 10_000);
    api("/v1/drive/connection", controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setConnection(readConnection(value));
        }
      })
      .catch((cause: unknown) => {
        if (!isAbortError(cause, controller.signal)) {
          if (isAccessDenied(cause)) setConnection(null);
          setConnectionError(errorMessage(cause));
        }
      })
      .finally(() => {
        clearTimeout(timeout);
        if (!controller.signal.aborted) {
          setCheckingConnection(false);
        }
      });
    return () => {
      controller.abort();
      clearTimeout(timeout);
    };
  }, [api, connectionRefresh, route, usesDrive]);
  useEffect(() => {
    const delay = retentionRefreshDelay([capabilities?.lifecycle?.nextChangeAt], Date.now());
    if (delay === null) return;
    const timer = setTimeout(() => setRefresh(value => value + 1), delay);
    return () => clearTimeout(timer);
  }, [capabilities, refresh]);
  const motion = useReadyMotion(route === "projects" || capabilities !== null);
  const connectionMotion = useReadyMotion(connection !== null);
  const access = capabilities && accessMessage(capabilities.subscription, capabilities.lifecycle, capabilities.intake);
  if (error && !capabilities && route !== "projects") {
    return (
      <LoadErrorState
        heading="h1"
        icon="user-x"
        tone="error"
        title="Couldn't load your account"
        detail={<>We couldn't reach your account right now. Your projects and drafts are safe.<span className="mt-1 block text-label">{error}</span></>}
        onRetry={() => setRefresh(value => value + 1)}
        actions={logout && <Button variant="outline" className={systemActionClass} disabled={busy} onClick={() => void logout()}>Sign out</Button>}
      />
    );
  }
  if (!capabilities && route !== "projects") {
    return <PageSkeleton kind={route} />;
  }
  return (
    <div ref={motion}>
      {error && <InlineNoticeBanner tone="danger" className="mb-6" action={<Button variant="outline" size="compact" onClick={() => setRefresh(value => value + 1)}>Try again</Button>}>{error} New work is paused until account access can be checked.</InlineNoticeBanner>}
      {usesDrive && connectionError && !(route === "projects" && driveRecoveryVisible) && !(route === "connections" && !connection) && (
        <InlineNoticeBanner tone="danger" className="mb-6" action={<Button variant="outline" size="compact" onClick={() => setConnectionRefresh(value => value + 1)}>Try again</Button>}>
          We could not check Google Drive. Drive actions are paused; your other work is available.
        </InlineNoticeBanner>
      )}
      {access && route !== "usage" && (
        <div className="generation-access-notice" role="status">
          <div><strong>{access.title}</strong><p>{access.detail}</p></div>
          <Button variant="outline" asChild><a href="/usage">View access details</a></Button>
        </div>
      )}
      <div ref={route === "connections" ? connectionMotion : undefined}>
      {route === "connections" && capabilities ? (
        connection ? (
          <DriveConnection
            api={api}
            connection={connection}
            active={intakeAvailable(capabilities)}
            checking={(checkingAccess && !error) || (checkingConnection && !connectionError)}
            unverified={!!error || !!connectionError}
            statusFailed={!!connectionError}
            onChange={() => setConnectionRefresh((value) => value + 1)}
          />
        ) : connectionError ? (
          <><PageHeader title="Connections" /><LoadErrorState title="Couldn't load your connections" detail={<>Your projects and accounts are safe. Try again in a moment.<span className="mt-1 block">Google Drive status unavailable</span></>} onRetry={() => setConnectionRefresh(value => value + 1)} /></>
        ) : (
          <PageSkeleton kind="connections" />
        )
      ) : route === "projects" ? (
        <ProjectLibrary
          api={api}
          onDriveRecoveryChange={setDriveRecoveryVisible}
          capabilities={capabilities}
          checkingAccess={checkingAccess || !!error}
          connection={connectionError ? null : connection}
          checkingConnection={checkingConnection}
          connectionError={connectionError}
          onAccessChange={() => setRefresh((value) => value + 1)}
          onConnectionRefresh={() => setConnectionRefresh((value) => value + 1)}
        />
      ) : (
        <UsagePage api={api} capabilities={capabilities!} checkingAccess={checkingAccess && !error} onAccessRefresh={() => setRefresh(value => value + 1)} />
      )}
      </div>
    </div>
  );
}
