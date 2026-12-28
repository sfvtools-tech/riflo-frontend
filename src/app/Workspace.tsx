import { Button, tapArea } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Icon } from "../shared/ui/Icon";
import { useReadyMotion } from "../shared/ui/motion";
import { PageSkeleton } from "../shared/ui/PageSkeleton";
import { AccessBanner, LoadErrorState, PageHeader } from "../shared/ui/Patterns";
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

export type WorkspaceRoute = "projects" | "usage" | "connections";

/** Account-backed pages. A failed account read hands off to the standalone error page via onAccountError. */
export function Workspace({ route, api, onAccountError }: { route: WorkspaceRoute; api: StudioApi; onAccountError: () => void }) {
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
  const accountFailed = !!error && !capabilities && route !== "projects";
  useEffect(() => { if (accountFailed) onAccountError(); }, [accountFailed]);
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
      {access && route !== "usage" && <AccessBanner className="mb-6">{access.banner}</AccessBanner>}
      <div ref={route === "connections" ? connectionMotion : undefined}>
      {route === "connections" && capabilities ? (
        connection ? (
          <DriveConnection
            api={api}
            connection={connection}
            active={intakeAvailable(capabilities)}
            checking={(checkingAccess && !error) || (checkingConnection && !connectionError)}
            unverified={!!error || !!connectionError}
            onChange={() => setConnectionRefresh((value) => value + 1)}
          />
        ) : connectionError ? (
          <div className="connections-page w-full max-w-[760px]"><PageHeader title="Connections" titleClassName="max-md:text-heading-lg" className="max-md:mb-4 md:mb-7" /><LoadErrorState inline icon="cloud-off" title="Couldn't load your connections" detail="Your projects and accounts are safe. Try again in a moment."
            actions={<Button variant="outline" className={cn("h-11 w-auto px-[18px] md:h-9 md:px-4 md:text-ui", tapArea)} onClick={() => setConnectionRefresh(value => value + 1)}><Icon name="rotate-cw" className="size-3.5" />Try again</Button>} /></div>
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
