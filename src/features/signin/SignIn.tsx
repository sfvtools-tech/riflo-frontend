import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { Icon } from "../../shared/ui/Icon";
import { useExitPresence } from "../../shared/ui/motion";

import { useSession } from "../../shared/auth/session";

// Verbatim Figma silk exports: desktop is a 1440x900 full bleed; mobile a 390x340 band near the bottom, stretched to a capped band on tablet (591:991).
const silk = "signin-silk pointer-events-none absolute select-none";
const band = `${silk} inset-x-0 bottom-[6svh] h-auto w-full md:max-lg:bottom-[7svh] md:max-lg:h-[min(460px,40svh)]`;
function Silk() {
  return (
    <>
      <img className={`${band} dark:hidden lg:hidden`} src="/signin-silk-mobile-light.svg" alt="" aria-hidden="true" width={390} height={340} />
      <img className={`${band} hidden dark:block lg:hidden lg:dark:hidden`} src="/signin-silk-mobile-dark.svg" alt="" aria-hidden="true" width={390} height={340} />
      <img className={`${silk} inset-0 hidden size-full object-cover object-center lg:block lg:dark:hidden`} src="/signin-silk-desktop-light.svg" alt="" aria-hidden="true" width={1440} height={900} />
      <img className={`${silk} inset-0 hidden size-full object-cover object-center lg:dark:block`} src="/signin-silk-desktop-dark.svg" alt="" aria-hidden="true" width={1440} height={900} />
      <div className="signin-aura" aria-hidden="true" />
    </>
  );
}

function GoogleG() {
  return (
    <svg aria-hidden="true" className="size-3.5" viewBox="0 0 48 48">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function SignIn() {
  const session = useSession();
  // Hold the last message so a cleared error fades out with its text instead of snapping away.
  const errorShown = useExitPresence(!!session.error, "content");
  const [lastError, setLastError] = useState(session.error);
  if (session.error && session.error !== lastError) setLastError(session.error);
  const closing = !session.error;
  useEffect(() => {
    document.title = "Riflo";
  }, []);
  return (
    <main className="signin relative isolate flex min-h-svh flex-col overflow-hidden px-6 pt-[47px] pb-6 md:max-lg:pt-[55px] lg:px-[clamp(48px,7.2vw,104px)]">
      <Silk />
      {/* pt-[47px]: the 44px brand tap target centres the 26px lockup at Figma y=69 (tablet: y=77, on the centred column's left edge). */}
      <a className="brand-link relative gap-2 rounded-sm text-ink transition-[opacity,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] hover:opacity-80 active:scale-[var(--press-scale)] motion-reduce:transition-none motion-reduce:active:scale-100 md:max-lg:ml-[calc(50%-220px)]" href="/" aria-label="Riflo home">
        <Icon name="feather" size={22} className="text-editorial" />
        <span className="font-display text-[22px] leading-[26px]">Riflo</span>
      </a>
      {/* Desktop silk is object-cover centred with its incoming thread at y=519 of 900; the button centre sits 197px into the column. */}
      <div className="signin-inner relative mt-[15svh] w-full max-w-[342px] pb-10 md:mx-auto md:max-w-[440px] lg:mx-0 lg:absolute lg:top-[calc(50%+max(100vw*69/1440,100svh*69/900)-197px)] lg:mt-0 lg:w-[440px] lg:max-w-full lg:pb-0">
        <span aria-hidden="true" className="block h-[2px] w-7 rounded-full bg-editorial md:w-8" />
        <h1 className="mt-[22px] font-display text-[36px] leading-[42px] tracking-[-0.02em] text-ink md:tracking-[-0.025em] md:mt-5 md:text-[54px] md:leading-[60px]">
          One recording.
          <br />
          More to say<span className="text-editorial">.</span>
        </h1>
        <Button
          className="google-button mt-[22px] h-[46px] w-full gap-2.5 rounded-[8px] text-[14px] font-medium shadow-(--signin-button-shadow-mobile) md:h-[46px] aria-busy:opacity-85 aria-disabled:cursor-progress md:shadow-(--signin-button-shadow) md:mt-8 md:w-[380px] md:max-w-full dark:aria-busy:bg-primary/72! dark:aria-busy:opacity-100! dark:aria-busy:shadow-none!"
          type="button"
          aria-busy={session.busy}
          aria-disabled={session.busy}
          aria-describedby="signin-status"
          onClick={session.busy ? undefined : session.login}
          disabled={!session.configured}
        >
          {session.busy ? (
            <span aria-hidden="true" className="size-5 animate-spin dark:size-4 rounded-full border-2 border-current/30 border-t-current motion-reduce:animate-none" />
          ) : (
            <span className="grid size-[22px] place-items-center rounded-full bg-[var(--google-badge-bg)]">
              <GoogleG />
            </span>
          )}
          {session.busy ? "Opening Google..." : "Continue with Google"}
        </Button>
        {errorShown && (
          // While closing it is no longer an alert: drop the role and hide it from assistive tech.
          <InlineNoticeBanner tone="danger" className="mt-3.5 w-full rounded-md text-(--signin-error-text) md:w-[380px]" {...(closing && { role: undefined, "aria-hidden": true, "data-closing": "true" })}>
            <span className="text-(--signin-error-text)">{session.error || lastError}</span>
          </InlineNoticeBanner>
        )}
        {/* Same live region stays mounted (announcements survive); busy plays a rise keyframe since a class swap can't trigger @starting-style. */}
        <p id="signin-status" data-motion={session.busy ? "rise" : undefined} className={session.busy ? "mt-3 text-ui text-muted-foreground text-pretty md:w-[380px]" : "sr-only"} role="status">
          {session.busy
            ? "Finish signing in in the Google window. If you can't see it, check behind this one."
            : "Signing in doesn't connect Google Drive. You connect it later and choose which videos Riflo can see."}
        </p>
      </div>
    </main>
  );
}
