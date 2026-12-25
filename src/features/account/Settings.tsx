import { GenerationDefaultsSection } from "./GenerationDefaults";
import type { StudioApi } from "../../shared/api/client";
import { Icon } from "../../shared/ui/Icon";
import { Button } from "@/components/ui/button";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { Appearance } from "../../shared/ui/Appearance";
import { PageHeader, panelClass } from "../../shared/ui/Patterns";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { useContentMotion } from "../../shared/ui/motion";
import { cn } from "@/lib/utils";

// Brand Studio has its own sidebar entry, so each section carries its own header.
export function SettingsFrame({ section, children }: { section: "general" | "brand"; children: ReactNode }) {
  const content = useContentMotion(section);
  const previous = useRef(section);
  useEffect(() => {
    if (previous.current !== section) content.current?.focus({ preventScroll: true });
    previous.current = section;
  }, [section, content]);
  return <section ref={content} tabIndex={-1} aria-label={section === "general" ? "General settings" : "Brand settings"} className={cn("mx-auto w-full outline-none", section === "general" ? "max-w-[760px]" : "max-w-[1080px]")}>
    {section === "general" ? <PageHeader title="Settings" /> : <PageHeader title="Brand" subtitle="Voice and visual style applied to your drafts." />}
    {children}
  </section>;
}

export function Avatar({ identity, photoURL }: { identity?: string; photoURL?: string }) {
  const initials = (identity || "R").trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("");
  return <span className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-primary-tint text-ui font-medium text-primary" aria-hidden="true">
    {initials}
    {photoURL && <img className="absolute inset-0 size-full object-cover" src={photoURL} alt="" referrerPolicy="no-referrer" onError={event => { event.currentTarget.style.display = "none"; }} />}
  </span>;
}

function SettingsRow({ title, detail, id, children }: { title: string; detail: ReactNode; id: string; children: ReactNode }) {
  return <section className={cn(panelClass, "flex flex-wrap items-center justify-between gap-4")} aria-labelledby={id}>
    <div className="min-w-0">
      <h2 id={id} className="m-0 font-sans text-ui font-medium tracking-normal text-ink">{title}</h2>
      <p className="mt-0.5 mb-0 text-label text-muted-foreground">{detail}</p>
    </div>
    {children}
  </section>;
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
  return <div className="flex flex-col gap-4">
    <section className={cn(panelClass, "flex flex-wrap items-center gap-x-3 gap-y-4")} aria-labelledby="account-heading">
      <Avatar identity={identity} photoURL={photoURL} />
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <h2 id="account-heading" className="m-0 font-sans text-ui font-medium tracking-normal text-ink">{identity || "Your account"}</h2>
        <p className="mt-0.5 mb-0 text-label text-muted-foreground">{email && email !== identity ? `${email} · ` : ""}Signed in with Google</p>
      </div>
      <Button asChild variant="outline" size="compact" className="max-sm:w-full"><a href="https://myaccount.google.com/" target="_blank" rel="noopener noreferrer">Manage Google Account <Icon name="external" /></a></Button>
    </section>
    <Appearance />
    <GenerationDefaultsSection api={api} />
    <SettingsRow id="session-heading" title="Session" detail="Signed in on this browser">
      <Button variant="outline" size="compact" onClick={logout} disabled={busy} aria-busy={busy}><Icon name="log-out" />{busy ? "Signing out…" : "Sign out"}</Button>
      {error && <InlineNoticeBanner tone="danger" className="basis-full">{error}</InlineNoticeBanner>}
    </SettingsRow>
  </div>;
}
