import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { Icon } from "../../shared/ui/Icon";

import { useSession } from "../../shared/auth/session";

// Verbatim Figma silk exports; desktop is a 1440x900 full bleed, mobile a 390x340 band near the bottom.
const silk = "signin-silk pointer-events-none absolute select-none";
function Silk() {
  return (
    <>
      <img className={`${silk} inset-x-0 bottom-[6svh] h-auto w-full md:top-[calc(15svh+360px)] md:bottom-auto dark:hidden min-[900px]:hidden`} src="/signin-silk-mobile-light.svg" alt="" aria-hidden="true" width={390} height={340} />
      <img className={`${silk} inset-x-0 bottom-[6svh] hidden h-auto w-full md:top-[calc(15svh+360px)] md:bottom-auto dark:block min-[900px]:hidden min-[900px]:dark:hidden`} src="/signin-silk-mobile-dark.svg" alt="" aria-hidden="true" width={390} height={340} />
      <img className={`${silk} inset-0 hidden size-full object-cover object-center min-[900px]:block min-[900px]:dark:hidden`} src="/signin-silk-desktop-light.svg" alt="" aria-hidden="true" width={1440} height={900} />
      <img className={`${silk} inset-0 hidden size-full object-cover object-center min-[900px]:dark:block`} src="/signin-silk-desktop-dark.svg" alt="" aria-hidden="true" width={1440} height={900} />
      <div className="signin-aura" aria-hidden="true" />
    </>
  );
}

export function SignIn() {
  const session = useSession();
  useEffect(() => {
    document.title = "Riflo";
  }, []);
  return (
    <main className="signin relative isolate flex min-h-svh flex-col overflow-hidden px-6 pt-[47px] pb-6 min-[900px]:px-[clamp(48px,7.2vw,104px)]">
      <Silk />
      {/* pt-[47px]: the 44px brand tap target centres the 26px lockup at Figma y=69. */}
      <a className="brand-link relative gap-2 text-ink" href="/" aria-label="Riflo home">
        <Icon name="feather" size={22} className="text-editorial" />
        <span className="font-display text-[22px] leading-[26px]">Riflo</span>
      </a>
      {/* Desktop silk is object-cover centred with its incoming thread at y=519 of 900; the button centre sits 197px into the column. */}
      <div className="signin-inner relative mt-[15svh] w-full max-w-[342px] pb-10 md:mx-auto md:max-w-[440px] min-[900px]:mx-0 min-[900px]:absolute min-[900px]:top-[calc(50%+max(100vw*69/1440,100svh*69/900)-197px)] min-[900px]:mt-0 min-[900px]:w-[440px] min-[900px]:max-w-full min-[900px]:pb-0">
        <span aria-hidden="true" className="block h-[2px] w-7 rounded-full bg-editorial min-[900px]:w-8" />
        <h1 className="mt-[22px] font-display text-[36px] leading-[42px] tracking-[-0.02em] text-ink min-[900px]:tracking-[-0.025em] min-[900px]:mt-5 min-[900px]:text-[54px] min-[900px]:leading-[60px]">
          One recording.
          <br />
          More to say<span className="text-editorial">.</span>
        </h1>
        <Button
          className="google-button mt-[22px] h-[46px] w-full gap-2.5 rounded-[8px] text-[14px] font-medium shadow-(--signin-button-shadow-mobile) md:h-[46px] aria-busy:opacity-85 aria-disabled:cursor-progress min-[900px]:shadow-(--signin-button-shadow) min-[900px]:mt-8 min-[900px]:w-[380px] min-[900px]:max-w-full"
          type="button"
          aria-busy={session.busy}
          aria-disabled={session.busy}
          aria-describedby="signin-status"
          onClick={session.busy ? undefined : session.login}
          disabled={!session.configured}
        >
          {session.busy ? (
            <span aria-hidden="true" className="size-5 animate-spin rounded-full border-2 border-current/30 border-t-current motion-reduce:animate-none" />
          ) : (
            <span className="grid size-[22px] place-items-center rounded-full bg-[var(--google-badge-bg)]">
              <img className="h-[14px] w-auto" src="/google-g.png" alt="" width={70} height={72} />
            </span>
          )}
          {session.busy ? "Opening Google..." : "Continue with Google"}
        </Button>
        {session.error && (
          <InlineNoticeBanner tone="danger" className="mt-3.5 w-full rounded-md text-(--signin-error-text) min-[900px]:w-[380px]">
            <span className="text-(--signin-error-text)">{session.error}</span>
          </InlineNoticeBanner>
        )}
        <p id="signin-status" className={session.busy ? "mt-3 text-ui text-muted-foreground text-pretty min-[900px]:w-[380px]" : "sr-only"} role="status">
          {session.busy
            ? "Finish signing in in the Google window. If you can't see it, check behind this one."
            : "Signing in doesn't connect Google Drive. You connect it later and choose which videos Riflo can see."}
        </p>
      </div>
    </main>
  );
}
