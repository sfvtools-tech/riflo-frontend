import { GenerationDefaultsSection } from "./GenerationDefaults";
import type { StudioApi } from "../../shared/api/client";
import { Icon } from "../../shared/ui/Icon";
import { Button } from "@/components/ui/button";
import { Appearance } from "../../shared/ui/Appearance";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { useContentMotion } from "../../shared/ui/motion";

export function SettingsFrame({ section, children }: { section: "general" | "brand"; children: ReactNode }) {
  const content = useContentMotion(section);
  const previous = useRef(section);
  useEffect(() => {
    if (previous.current !== section) content.current?.focus({ preventScroll: true });
    previous.current = section;
  }, [section, content]);
  return <div className={`settings-page settings-${section}`}>
    <header className="settings-header"><h1>Settings</h1></header>
    <div className="settings-layout">
    <nav className="settings-nav" aria-label="Settings sections">
      <a href="/settings" aria-current={section === "general" ? "page" : undefined}>General</a>
      <a href="/settings/brand" aria-current={section === "brand" ? "page" : undefined}>Brand</a>
    </nav>
    <section ref={content} className="settings-content" tabIndex={-1} aria-label={section === "general" ? "General settings" : "Brand settings"}>{children}</section>
    </div>
  </div>;
}

export function Avatar({ identity, photoURL }: { identity?: string; photoURL?: string }) {
  return <span className="avatar" aria-hidden="true">{(identity || "R").trim().charAt(0).toUpperCase()}{photoURL && <img src={photoURL} alt="" referrerPolicy="no-referrer" onError={event => { event.currentTarget.style.display = "none"; }} />}</span>;
}

export function Settings({ api, identity, email, photoURL, logout, busy, error }: {
  api?: StudioApi;
  identity?: string;
  email?: string;
  photoURL?: string;
  logout?: () => Promise<void>;
  busy?: boolean;
  error?: string;
}) {
  return <div className="settings-section-group">
    <section className="settings-section" aria-labelledby="account-heading">
      <div className="settings-section-heading"><h2 id="account-heading">Account</h2></div>
      <div className="settings-profile">
        <Avatar identity={identity} photoURL={photoURL} />
        <div className="settings-identity"><strong>{identity || "Your account"}</strong>{email && email !== identity && <span>{email}</span>}<p>Signed in with Google</p></div>
        <Button asChild variant="link" className="ml-0 basis-full justify-start px-0 has-[>svg]:px-0 text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary min-[761px]:ml-auto min-[761px]:basis-auto"><a href="https://myaccount.google.com/" target="_blank" rel="noopener noreferrer">Manage Google Account <Icon name="external" size={16} /></a></Button>
      </div>
    </section>
    <section className="settings-section settings-appearance" aria-label="Display preferences"><Appearance /></section>
    <GenerationDefaultsSection api={api} />
    <section className="settings-section settings-session" aria-label="Sign out">
      <Button variant="outline" className="min-w-26" onClick={logout} disabled={busy} aria-busy={busy}>{busy ? "Signing out…" : "Sign out"}</Button>
      {error && <p className="settings-error" role="alert">{error}</p>}
    </section>
    </div>;
}
