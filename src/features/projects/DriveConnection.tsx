import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "../../shared/ui/Icon";
import { PageHeader } from "../../shared/ui/Patterns";
import { errorMessage, isAbortError, type StudioApi } from "../../shared/api/client";
import { isRecord } from "../../shared/lib/validate";
import { readConnection, type Connection } from "../account/account-response";

export function DriveConnection({
  api,
  connection,
  active,
  onChange,
  checking = false,
  unverified = false,
  statusFailed = false,
}: {
  api: StudioApi;
  connection: Connection;
  active: boolean;
  onChange: () => void;
  checking?: boolean;
  unverified?: boolean;
  statusFailed?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [revocationFailed, setRevocationFailed] = useState(false);
  const [messageTone, setMessageTone] = useState<"success" | "error" | "warning" | "">("");
  // A successful status read supplies a new validated connection object.
  const [disconnectedAt, setDisconnectedAt] = useState<Connection | null>(null);
  const connected = connection.connected && disconnectedAt !== connection;
  const operation = useRef<AbortController | null>(null);
  const disconnectionMessageAt = useRef<Connection | null>(null);
  useEffect(() => () => operation.current?.abort(), []);
  async function connect() {
    if (busy || checking || unverified || !active || !connection.configured || operation.current) return;
    disconnectionMessageAt.current = null;
    setRevocationFailed(false);
    // Reserve the window during the click; browsers block windows opened after a request.
    const popup = window.open(
      "about:blank",
      "riflo-drive",
      "popup,width=560,height=700",
    );
    if (!popup) {
      setMessageTone("error");
      setMessage("Allow popups for Riflo, then try connecting again.");
      return;
    }
    popup.opener = null;
    const controller = new AbortController();
    operation.current = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let deadlineTimer: ReturnType<typeof setTimeout>;
    let popupTimer: ReturnType<typeof setInterval>;
    const cleanup = () => {
      clearTimeout(timer);
      clearTimeout(deadlineTimer);
      clearInterval(popupTimer);
      popup.close();
    };
    const cancelled = () => {
      cleanup();
      const reason = controller.signal.reason;
      if (
        reason instanceof DOMException &&
        ["TimeoutError", "PopupClosed"].includes(reason.name)
      ) {
        setMessageTone("warning");
        setMessage(
          reason.name === "TimeoutError"
            ? "We could not confirm the connection in time. Refresh the connection status before trying again."
            : "The Google window was closed. Refresh the connection status before trying again.",
        );
        setBusy(false);
      }
    };
    controller.signal.addEventListener("abort", cancelled, { once: true });
    // These timers keep cancellation working even while a network request is stalled.
    deadlineTimer = setTimeout(
      () =>
        controller.abort(
          new DOMException("Connection timed out", "TimeoutError"),
        ),
      5 * 60 * 1000,
    );
    popupTimer = setInterval(() => {
      if (popup.closed) {
        controller.abort(new DOMException("Window closed", "PopupClosed"));
      }
    }, 500);
    setBusy(true);
    setMessageTone("");
    setMessage(
      "Complete Google's permission screen, then return here. We will check the connection.",
    );
    try {
      const result = await api<unknown>(
        "/v1/drive/connection/authorize",
        controller.signal,
        { method: "POST" },
      );
      if (!isRecord(result) || typeof result.authorizationUrl !== "string") {
        throw new Error(
          "The server returned an unexpected Google connection address.",
        );
      }
      const url = new URL(result.authorizationUrl);
      if (
        url.origin !== "https://accounts.google.com" ||
        url.pathname !== "/o/oauth2/v2/auth"
      ) {
        throw new Error(
          "The server returned an unexpected Google connection address.",
        );
      }
      popup.location.href = url.href;
      while (!controller.signal.aborted) {
        const status = readConnection(
          await api("/v1/drive/connection", controller.signal),
        );
        if (status.connected) {
          setDisconnectedAt(null);
          setMessageTone("success");
          setMessage("Google Drive is connected.");
          onChange();
          return;
        }
        if (popup.closed) {
          throw new Error(
            "Connection did not finish. Try again when you are ready.",
          );
        }
        await new Promise<void>((resolve, reject) => {
          const aborted = () => {
            clearTimeout(timer);
            reject(new DOMException("Cancelled", "AbortError"));
          };
          controller.signal.addEventListener("abort", aborted, { once: true });
          timer = setTimeout(() => {
            controller.signal.removeEventListener("abort", aborted);
            resolve();
          }, 2000);
        });
      }
    } catch (cause) {
      if (!isAbortError(cause, controller.signal)) {
        setMessageTone("error");
        setMessage(errorMessage(cause));
      }
    } finally {
      cleanup();
      operation.current = null;
      controller.signal.removeEventListener("abort", cancelled);
      if (!controller.signal.aborted) {
        setBusy(false);
      }
    }
  }
  async function disconnect() {
    if (busy || checking || unverified || operation.current) return;
    disconnectionMessageAt.current = null;
    setRevocationFailed(false);
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setMessage("");
    setMessageTone("");
    try {
      const result = await api<unknown>(
        "/v1/drive/connection",
        controller.signal,
        { method: "DELETE" },
      );
      if (!isRecord(result) || result.connected !== false) {
        throw new Error("Could not confirm disconnection. Refresh to check.");
      }
      const failed = result.revocation === "failed";
      setDisconnectedAt(connection);
      disconnectionMessageAt.current = connection;
      setRevocationFailed(failed);
      setMessageTone(failed ? "warning" : "success");
      setMessage(
        failed
          ? "Riflo removed its saved access. Google could not confirm revocation; remove Riflo in your Google account's third-party connections too."
          : "Google Drive disconnected.",
      );
      // Keep the revocation result until a validated status replaces it.
    } catch (cause) {
      if (!isAbortError(cause, controller.signal)) {
        setMessageTone("error");
        setMessage(errorMessage(cause));
      }
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
      }
    }
  }
  const { configured } = connection;
  const visibleMessage = disconnectionMessageAt.current && disconnectionMessageAt.current !== connection ? "" : message;
  const showRevocationLink = revocationFailed && disconnectionMessageAt.current === connection;
  const authorizing = busy && !connected;
  // Not connected is the normal starting state, so it stays quiet.
  const [statusLabel, statusTone]: [string, StatusTone] = busy ? [connected ? "Disconnecting..." : "Waiting for Google...", "primary"]
    : checking ? ["Checking status...", "primary"]
    : unverified ? ["Status unavailable", "warning"]
    : connected ? ["Connected", "success"]
    : configured ? ["Not connected", "neutral"]
    : ["Setup pending", "warning"];
  const failed = Boolean(visibleMessage) && messageTone === "error";
  // The progress copy moves into the row while Google's window is open.
  const feedback = visibleMessage && !(authorizing && !messageTone) ? visibleMessage : "";
  return (
    <ConnectionsLayout busy={busy || checking}>
      <ConnectionRow
        id="drive-title"
        icon="hard-drive"
        danger={failed}
        waiting={authorizing}
        title="Google Drive"
        // The authorizing action already reads "Waiting for Google...", so the status steps aside.
        status={!authorizing && <ConnectionStatus tone={statusTone} busy={busy || checking}>{statusLabel}</ConnectionStatus>}
        description={authorizing ? "Complete Google's permission screen in the popup, then return here." : "Import private videos you pick. Riflo only sees files you choose."}
        actions={<>
          {connected
            ? <Button variant="outline" size="compact" className="h-9 px-[15px] text-ui" disabled={busy || checking || unverified} onClick={disconnect}>{busy ? "Disconnecting..." : "Disconnect"}</Button>
            : busy
              ? <Button variant="ghost" size="compact" className="px-1 text-ui disabled:text-primary" disabled><Icon name="loader" className="animate-spin motion-reduce:animate-none" />Waiting for Google...</Button>
              : <Button size="compact" className="h-[34px] px-[15px] text-ui" aria-label="Connect Google Drive" disabled={checking || unverified || !active || !configured} onClick={connect}>Connect</Button>}
          {!statusFailed && <Button variant="ghost" size="compact" disabled={busy || checking} onClick={onChange} aria-label={checking ? undefined : "Refresh connection"}><Icon name="rotate-cw" className={checking ? "animate-spin motion-reduce:animate-none" : undefined} />{checking ? "Checking connection..." : "Refresh"}</Button>}
        </>}
      >
        {!connected && !active && <p className="m-0 text-label text-warning">New connections need active account access. You can still disconnect an existing connection.</p>}
        {!configured && <p className="m-0 text-label text-warning">Google Drive is awaiting setup by the Riflo team. Your sign-in still works.</p>}
      </ConnectionRow>
      <div role="alert" className="empty:hidden">{failed && <InlineNoticeBanner role="none" tone="danger">{visibleMessage}</InlineNoticeBanner>}</div>
      <div role="status" className="empty:hidden">{feedback && messageTone !== "error" && <InlineNoticeBanner
        role="none"
        className="md:items-center md:px-[18px] md:py-[13px]"
        tone={messageTone === "warning" ? "warning" : "info"}
        action={showRevocationLink && <a className="inline-flex min-h-11 items-center gap-1.5 text-primary underline-offset-4 hover:underline md:min-h-0 md:text-ui" href="https://myaccount.google.com/linkedapps?filters=3" target="_blank" rel="noopener noreferrer" aria-label="Manage Google access (opens in a new tab)">Manage Google access <Icon name="external" size={14} /></a>}
      >{showRevocationLink ? <span className="md:font-medium md:text-warning">Disconnected in Riflo, but Google couldn't confirm revocation. Remove Riflo from your Google account's third-party access too.</span> : feedback}</InlineNoticeBanner>}</div>
    </ConnectionsLayout>
  );
}

const statusColours: Record<StatusTone, string> = { neutral: "text-muted-foreground", primary: "text-primary", success: "text-success", warning: "text-warning", danger: "text-destructive" };

function ConnectionStatus({ tone, busy, children }: { tone: StatusTone; busy?: boolean; children: ReactNode }) {
  return <span role="status" className={cn("inline-flex shrink-0 items-center gap-1.5 text-label font-medium", statusColours[tone])}>
    {busy ? <Icon name="loader" size={12} className="animate-spin motion-reduce:animate-none" /> : <span aria-hidden="true" className="size-[7px] rounded-full bg-current" />}
    {children}
  </span>;
}

/** Figma ConnectionRow (275:6439, 505:1831): 40px tile (36 mobile), title with status, explanation, trailing actions.
 *  From md the status sits in the trailing cluster; below it stays beside the title. */
export function ConnectionRow({ id, icon, title, status, description, actions, danger = false, waiting = false, muted = false, children }: {
  id: string; icon: IconName; title: string; status?: ReactNode; description: ReactNode; actions?: ReactNode; danger?: boolean; waiting?: boolean; muted?: boolean; children?: ReactNode;
}) {
  return <article aria-labelledby={id} className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-3 rounded-md border border-solid border-border-soft bg-surface p-3.5 md:gap-x-3.5 md:px-5 md:py-4", danger && "border-destructive-border")}>
    <span aria-hidden="true" className={cn("grid size-9 shrink-0 place-items-center rounded-md md:size-10", danger ? "bg-destructive-bg text-destructive" : waiting ? "bg-primary-tint text-muted-foreground" : "bg-subtle text-muted-foreground")}><Icon name={icon} size={18} /></span>
    <div className="flex min-w-0 flex-1 basis-32 flex-col gap-0.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <h3 id={id} className={cn("m-0 font-sans text-body font-medium tracking-normal", muted ? "text-muted-foreground" : "text-ink")}>{title}</h3>
        {status && <span className="contents md:hidden">{status}</span>}
      </div>
      <p className="m-0 text-label text-muted-foreground md:text-ui">{description}</p>
      {children}
    </div>
    {(status || actions) && <div className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5 md:gap-3.5">
      {status && <span className="contents max-md:hidden">{status}</span>}
      {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
    </div>}
  </article>;
}

const publishing = [
  { id: "x", icon: "sparkles", title: "X", description: "Publish posts and threads straight from your drafts." },
  { id: "linkedin", icon: "link", title: "LinkedIn", description: "Publish posts and carousels to your profile or page." },
  { id: "instagram", icon: "scan", title: "Instagram", description: "Share Reels and carousels." },
  { id: "substack", icon: "external", title: "Substack", description: "Send newsletter drafts to your publication." },
] as const;

const groupHeading = "m-0 font-sans text-label font-medium tracking-normal text-text-subtle md:text-ui md:text-muted-foreground";

export function ConnectionsLayout({ busy = false, children }: { busy?: boolean; children: ReactNode }) {
  return <div className="w-full max-w-[760px]">
    <PageHeader title="Connections" subtitle="Import sources and publishing accounts." />
    <section aria-labelledby="video-sources-heading" aria-busy={busy} className="flex flex-col gap-2.5">
      <h2 id="video-sources-heading" className={groupHeading}>Video sources</h2>
      {children}
    </section>
    <section aria-labelledby="publishing-heading" className="mt-7 flex flex-col gap-2.5">
      <h2 id="publishing-heading" className={groupHeading}>Publishing</h2>
      {publishing.map(row => <ConnectionRow key={row.id} id={`publishing-${row.id}`} icon={row.icon} title={row.title} description={row.description} muted actions={<StatusBadge className="h-6 rounded-full border-0 px-2.5 text-label">Coming soon</StatusBadge>} />)}
    </section>
  </div>;
}
