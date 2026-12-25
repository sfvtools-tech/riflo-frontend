import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { Icon } from "../../shared/ui/Icon";

import { useSession } from "../../shared/auth/session";

// Figma signal art: a single thread that fans into a wave. Copper core, blue edges.
const LINES = 44;
const wave = Array.from({ length: LINES }, (_, i) => {
  const offset = i / (LINES - 1) - 0.5;
  const points: string[] = [];
  for (let step = 0; step <= 96; step++) {
    const t = step / 96;
    const swell = t * t * (3 - 2 * t);
    const y = 50 + Math.sin(t * 7.2 - 2.6 + offset * 0.9) * 18 * swell + offset * 64 * swell;
    points.push(`${(t * 100).toFixed(2)} ${y.toFixed(2)}`);
  }
  const core = Math.abs(offset) < 0.12;
  return {
    d: `M${points.join("L")}`,
    stroke: core || Math.abs(offset) < 0.24 ? "var(--editorial)" : "var(--primary)",
    opacity: core ? 0.9 : Math.max(0.12, 0.55 - Math.abs(offset)),
    core,
  };
});

function SignalWaves() {
  return (
    <svg className="signin-waves" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {wave.map(line => (
        <path key={line.d} className={line.core ? "core" : undefined} d={line.d} fill="none" stroke={line.stroke} strokeOpacity={line.opacity} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

export function SignIn() {
  const session = useSession();
  useEffect(() => {
    document.title = "Riflo";
  }, []);
  return (
    <main className="signin relative isolate flex min-h-svh flex-col overflow-hidden px-6 pt-6 pb-6 min-[900px]:px-[clamp(48px,7vw,140px)] min-[900px]:pt-10 min-[900px]:pb-8">
      <SignalWaves />
      <a className="brand-link gap-2 text-ink" href="/" aria-label="Riflo home">
        <Icon name="feather" size={20} className="text-editorial" />
        <span className="font-display text-[22px] leading-none min-[900px]:text-[18px]">Riflo</span>
      </a>
      <div className="signin-inner w-full max-w-[342px] pt-[18svh] pb-10 min-[900px]:my-auto min-[900px]:max-w-[380px] min-[900px]:pt-0">
        <span aria-hidden="true" className="block h-0.5 w-6 rounded-full bg-editorial" />
        <h1 className="mt-6 font-display text-hero text-ink">
          One recording.
          <br />
          More to say<span className="text-editorial">.</span>
        </h1>
        <Button
          className="google-button mt-6 w-full gap-2.5 md:h-11 aria-disabled:cursor-progress min-[900px]:mt-7"
          type="button"
          aria-busy={session.busy}
          aria-disabled={session.busy}
          aria-describedby="signin-status"
          onClick={session.busy ? undefined : session.login}
          disabled={!session.configured}
        >
          {session.busy ? (
            <Icon name="loader" className="animate-spin motion-reduce:animate-none" />
          ) : (
            <span className="grid size-5 place-items-center rounded-full bg-surface">
              <img className="h-3 w-auto" src="/google-g.png" alt="" width={70} height={72} />
            </span>
          )}
          {session.busy ? "Opening Google..." : "Continue with Google"}
        </Button>
        {session.error && (
          <InlineNoticeBanner tone="danger" className="mt-3">
            <span className="text-destructive">{session.error}</span>
          </InlineNoticeBanner>
        )}
        <p id="signin-status" className="mt-3 text-label text-muted-foreground text-pretty" role="status">
          {session.busy
            ? "Finish signing in in the Google window. If you can't see it, check behind this one."
            : "Signing in doesn't connect Google Drive. You connect it later and choose which videos Riflo can see."}
        </p>
      </div>
    </main>
  );
}
