import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "../../shared/ui/Icon";
import { useExitPresence } from "../../shared/ui/motion";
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
}: {
  api: StudioApi;
  connection: Connection;
  active: boolean;
  onChange: () => void;
  checking?: boolean;
  unverified?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [revocationFailed, setRevocationFailed] = useState(false);
  // Popup blocked or closed: the row itself turns into the retry (Figma 275:6993).
  const [interrupted, setInterrupted] = useState(false);
  const [confirming, setConfirming] = useState(false);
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
    setInterrupted(false);
    // Reserve the window during the click; browsers block windows opened after a request.
    const popup = window.open(
      "about:blank",
      "riflo-drive",
      "popup,width=560,height=700",
    );
    if (!popup) {
      setMessage("");
      setMessageTone("");
      setInterrupted(true);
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
        const timedOut = reason.name === "TimeoutError";
        setMessageTone(timedOut ? "warning" : "");
        setMessage(timedOut ? "We could not confirm the connection in time. Try connecting again." : "");
        setInterrupted(!timedOut);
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
          ? "Disconnected in Riflo, but Google couldn't confirm revocation."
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
  const retryable = interrupted && !connected && !busy;
  // Not connected is the normal starting state, so it stays quiet.
  const [statusLabel, statusTone]: [string, StatusTone] | [] = busy ? [connected ? "Disconnecting..." : "Waiting for Google...", "primary"]
    : checking ? ["Checking status...", "primary"]
    : unverified ? ["Status unavailable", "warning"]
    : connected ? ["Connected", "success"]
    : !configured ? ["Setup pending", "warning"]
    : [];
  const failed = Boolean(visibleMessage) && messageTone === "error";
  // The progress copy moves into the row while Google's window is open.
  const feedback = visibleMessage && !(authorizing && !messageTone) ? visibleMessage : "";
  // Cleared banners fold out holding their last copy; the persistent live regions never re-announce it (aria-hidden while closing).
  const errorText = failed ? visibleMessage : "";
  const errorShown = useExitPresence(Boolean(errorText), "content");
  const [lastErrorText, setLastErrorText] = useState(errorText);
  if (errorText && errorText !== lastErrorText) setLastErrorText(errorText);
  const notice = feedback && messageTone !== "error" ? { text: feedback, warning: messageTone === "warning", link: showRevocationLink } : null;
  const noticeShown = useExitPresence(Boolean(notice), "content");
  const [lastNotice, setLastNotice] = useState(notice);
  if (notice && (notice.text !== lastNotice?.text || notice.warning !== lastNotice.warning || notice.link !== lastNotice.link)) setLastNotice(notice);
  const shownNotice = notice ?? lastNotice;
  const closing = { "aria-hidden": true, inert: true, "data-closing": "true" } as const;
  // Import sends people here with ?return=import; once Drive connects, offer the way back.
  const returnToImport = new URLSearchParams(window.location.search).get("return") === "import";
  return (
    <ConnectionsLayout busy={busy || checking}>
      <ConnectionRow
        id="drive-title"
        icon={retryable ? "circle-alert" : "drive"}
        danger={failed}
        alert={retryable}
        waiting={authorizing}
        title="Google Drive"
        // The authorizing action already reads "Waiting for Google...", so the status steps aside.
        status={!authorizing && statusTone && <ConnectionStatus tone={statusTone} busy={busy || checking}>{statusLabel}</ConnectionStatus>}
        description={authorizing ? "Complete Google's permission screen in the popup, then return here." : retryable ? "The Google window was closed or popups were blocked." : "Import private videos you pick. Riflo only sees files you choose."}
        actions={connected
          ? <Button variant="outline" size="compact" className={cn(rowAction, "h-9 max-md:bg-paper")} disabled={busy || checking || unverified} onClick={() => setConfirming(true)}>{busy ? "Disconnecting..." : "Disconnect"}</Button>
          : busy
            ? <Button variant="ghost" size="compact" className="px-1 text-ui disabled:text-primary" disabled><Icon name="loader" size={14} className="animate-spin motion-reduce:animate-none" />Waiting for Google...</Button>
            : <Button variant={retryable ? "outline" : "default"} size="compact" className={cn(rowAction, "h-[34px]", retryable && "max-md:bg-paper")} aria-label={retryable ? undefined : "Connect Google Drive"} disabled={checking || unverified || !active || !configured} onClick={connect}>{retryable ? "Try again" : "Connect"}</Button>}
      >
        {!connected && !active && <p className="m-0 text-label text-warning">New connections need active account access. You can still disconnect an existing connection.</p>}
        {!configured && <p className="m-0 text-label text-warning">Google Drive is awaiting setup by the Riflo team. Your sign-in still works.</p>}
        {connected && returnToImport && <a href="/projects?import=1" className="mt-1 inline-flex w-fit items-center gap-1.5 text-ui font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:rounded-xs focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11">Back to New project <Icon name="arrow-right" size={14} /></a>}
      </ConnectionRow>
      {/* The wrapper's -mt cancels the section gap it adds, so a folding banner (mt -> -2px) takes that gap with it: 0px jump at unmount. */}
      <div role="alert" className={liveRegion}>{errorShown && <InlineNoticeBanner role="none" tone="danger" data-unfold className={noticeFold} {...(!errorText && closing)}>{errorText || lastErrorText}</InlineNoticeBanner>}</div>
      <div role="status" className={liveRegion}>{noticeShown && shownNotice && <InlineNoticeBanner
        role="none"
        data-unfold
        className={cn(noticeFold, "md:items-center md:px-[18px] md:py-[13px]")}
        tone={shownNotice.warning ? "warning" : "info"}
        {...(!notice && closing)}
        action={shownNotice.link && <a className="inline-flex min-h-11 items-center gap-1.5 text-primary underline! underline-offset-4 decoration-transparent! transition-[color,opacity,text-decoration-color] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] hover:decoration-current! motion-reduce:transition-none md:min-h-0 md:text-ui" href="https://myaccount.google.com/linkedapps?filters=3" target="_blank" rel="noopener noreferrer" aria-label="Open Google access (opens in a new tab)">Open Google access <Icon name="external" size={14} /></a>}
      >{shownNotice.link ? <span className="md:font-medium md:text-warning">{shownNotice.text}</span> : shownNotice.text}</InlineNoticeBanner>}</div>
      <p className="m-0 text-label text-text-subtle">YouTube links work without connecting an account.</p>
      <ConfirmDialog
        open={confirming}
        title="Disconnect Google Drive?"
        description="Riflo will stop accessing your Drive videos. Existing projects and drafts stay saved."
        cancelLabel="Keep connected"
        confirmLabel="Disconnect"
        destructive
        onCancel={() => setConfirming(false)}
        onConfirm={() => { setConfirming(false); void disconnect(); }}
      />
    </ConnectionsLayout>
  );
}

const liveRegion = "empty:hidden -mt-2.5 max-md:-mt-2";
const noticeFold = "mt-2.5 min-h-0 max-md:mt-2";
const hoverFade = "duration-[var(--motion-content-t)] ease-[var(--ease-hover)] motion-reduce:transition-none";
const rowAction = "px-[15px] text-ui max-md:h-8 max-md:px-3 max-md:text-label";

const statusColours: Record<StatusTone, string> = { neutral: "text-muted-foreground", primary: "text-primary", success: "text-success", warning: "text-warning", danger: "text-destructive" };

function ConnectionStatus({ tone, busy, children }: { tone: StatusTone; busy?: boolean; children: ReactNode }) {
  return <span role="status" className={cn("inline-flex shrink-0 items-center gap-1.5 transition-colors", hoverFade, "text-label font-medium max-md:text-caption", statusColours[tone])}>
    {busy ? <Icon name="loader" size={12} className="animate-spin motion-reduce:animate-none" /> : <span aria-hidden="true" className="size-[7px] rounded-full bg-current max-md:hidden" />}
    {children}
  </span>;
}

/** Figma ConnectionRow (275:6439, 505:1831): 40px tile (36 mobile), title with status, explanation, trailing actions.
 *  From md the status sits in the trailing cluster; below it stays beside the title. */
export function ConnectionRow({ id, icon, title, status, description, actions, danger = false, alert = false, waiting = false, children }: {
  /** `alert` tints only the tile; `danger` adds the border. */
  id: string; icon: IconName; title: string; status?: ReactNode; description: ReactNode; actions?: ReactNode; danger?: boolean; alert?: boolean; waiting?: boolean; children?: ReactNode;
}) {
  return <article aria-labelledby={id} className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-3 rounded-md transition-[border-color,background-color]", hoverFade, "border border-solid border-border-soft bg-surface p-3.5 md:gap-x-3.5 md:px-5 md:py-4", danger && "border-destructive-border")}>
    <span aria-hidden="true" className={cn("grid size-9 shrink-0 place-items-center rounded-md transition-[background-color,color] md:size-10", hoverFade, danger || alert ? "bg-destructive-bg text-destructive" : waiting ? "bg-primary-tint text-primary" : "bg-subtle text-muted-foreground")}><Icon name={icon} size={17} className="md:size-[18px]" /></span>
    <div className="flex min-w-0 flex-1 basis-32 flex-col gap-0.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <h3 id={id} className="m-0 font-sans text-body font-medium tracking-normal text-ink">{title}</h3>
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
  { id: "x", mark: "X", title: "X", description: "Publish posts and threads straight from your drafts." },
  { id: "linkedin", mark: "in", title: "LinkedIn", description: "Publish posts and carousels to your profile or page." },
  { id: "instagram", mark: "IG", title: "Instagram", description: "Share Reels and carousels." },
  { id: "substack", mark: "S", title: "Substack", description: "Send newsletter drafts to your publication." },
] as const;

const groupHeading = "m-0 font-sans text-label font-medium tracking-normal text-text-subtle md:text-ui md:text-muted-foreground";

export function ConnectionsLayout({ busy = false, children }: { busy?: boolean; children: ReactNode }) {
  return <div className="connections-page w-full max-w-[760px]">
    <PageHeader title="Connections" titleClassName="max-md:text-heading-lg" className="max-md:mb-4 md:mb-7" subtitle={<span className="md:text-body-sm md:font-medium">Import sources and publishing accounts.</span>} />
    <section aria-labelledby="video-sources-heading" aria-busy={busy} className="flex flex-col gap-2.5 max-md:gap-2">
      <h2 id="video-sources-heading" className={groupHeading}>Video sources</h2>
      {children}
    </section>
    {/* Unshipped, so it recedes into one quiet paper list instead of competing with live rows. */}
    <section aria-labelledby="publishing-heading" className="mt-7 flex flex-col gap-2.5 max-md:mt-4 max-md:gap-2">
      <div className="flex items-center gap-2">
        <h2 id="publishing-heading" className={groupHeading}>Publishing</h2>
        <StatusBadge className="h-auto rounded-full border-0 px-2 py-0.5 text-caption text-text-subtle">Coming soon</StatusBadge>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2.5 rounded-md border border-solid border-border-soft bg-paper p-3.5 md:px-5 md:py-4">
        {publishing.map(row => <li key={row.id} className="flex items-center gap-2.5 text-label text-muted-foreground md:text-ui">
          <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-sm bg-subtle text-caption font-semibold">{row.mark}</span>
          <span className="min-w-0"><span className="font-medium text-ink">{row.title}</span> · {row.description}</span>
        </li>)}
      </ul>
    </section>
  </div>;
}
