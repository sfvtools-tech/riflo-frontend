import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Brand } from "../../shared/ui/Brand";
import { Sheets } from "../../shared/ui/Sheets";

import { useSession } from "../../shared/auth/session";

export function SignIn() {
  const session = useSession();
  useEffect(() => {
    document.title = "Riflo";
  }, []);
  return (
    <main className="signin">
      <section className="signin-story">
        <a className="brand-link" href="/" aria-label="Riflo home">
          <Brand />
        </a>
        <div className="story-content">
          <h1>
            One recording.
            <br />
            More to say<span className="editorial-text">.</span>
          </h1>
          <p className="story-description">
            Bring a video you’ve already recorded.
            <br />
            Start from what you said.
          </p>
          <Sheets />
        </div>
      </section>
      <section className="signin-form">
        <div className="signin-inner">
          <h2>Sign in to Riflo</h2>
          <Button
            variant="outline"
            className="google-button mt-6 w-full gap-2 aria-disabled:cursor-progress"
            type="button"
            aria-busy={session.busy}
            aria-disabled={session.busy}
            aria-describedby="signin-status"
            onClick={session.busy ? undefined : session.login}
            disabled={!session.configured}
          >
            {session.busy ? (
              <span className="generation-spinner" aria-hidden="true" />
            ) : (
              <img className="h-[18px] w-auto" src="/google-g.png" alt="" width={70} height={72} />
            )}
            {session.busy ? "Opening Google…" : "Continue with Google"}
          </Button>
          {session.error && (
            <p className="setup-note state-error mb-0" role="alert">
              {session.error}
            </p>
          )}
          <p id="signin-status" className="setup-note" role="status">
            {session.busy
              ? "Finish signing in in the Google window. If you can’t see it, check behind this one."
              : "Signing in doesn’t connect Google Drive. You connect it later and choose which videos Riflo can see."}
          </p>
        </div>
      </section>
    </main>
  );
}
