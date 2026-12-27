import { GenerationDefaultsSection } from "./GenerationDefaults";
import type { StudioApi } from "../../shared/api/client";
import { Icon } from "../../shared/ui/Icon";
import { Button } from "@/components/ui/button";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { Appearance } from "../../shared/ui/Appearance";
import { PageHeader, settingsPanelClass } from "../../shared/ui/Patterns";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { useContentMotion } from "../../shared/ui/motion";
import { cn } from "@/lib/utils";

const sections = [
  { key: "general", path: "/settings", label: "Personal" },
  { key: "brand", path: "/settings/brand", label: "Brand" },
  { key: "usage", path: "/usage", label: "Usage" },
] as const;
export type SettingsSection = typeof sections[number]["key"];

// Settings hub: Personal, Brand and Usage share one frame and a quiet tab row; Usage brings its own header.
export function SettingsFrame({ section, notice, children }: { section: SettingsSection; notice?: ReactNode; children: ReactNode }) {
  const content = useContentMotion(section);
  const previous = useRef(section);
  useEffect(() => {
    if (previous.current !== section) content.current?.focus({ preventScroll: true });
    previous.current = section;
  }, [section, content]);
  return <section ref={content} tabIndex={-1} aria-label={section === "general" ? "General settings" : section === "brand" ? "Brand settings" : "Usage"} className={cn("w-full outline-none", section === "general" ? "max-w-[760px]" : section === "brand" ? "max-w-[1080px]" : "max-w-[860px]")}>
    <nav aria-label="Settings sections" className="mb-6 flex gap-1 border-0 border-b border-solid border-border-soft">
      {sections.map(item => <a
        key={item.key}
        href={item.path}
        aria-current={item.key === section ? "page" : undefined}
        className="relative -mb-px inline-flex h-9 items-center rounded-t-sm border-0 border-b-2 border-solid border-transparent px-3 text-ui text-muted-foreground no-underline outline-none transition-colors duration-[var(--motion-control)] ease-[var(--ease)] hover:text-ink focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:border-ink aria-[current=page]:font-medium aria-[current=page]:text-ink max-md:h-11"
      >{item.label}</a>)}
    </nav>
    {notice}
    {section === "general" ? <PageHeader title="Settings" /> : section === "brand" ? <PageHeader title="Brand" subtitle="Voice and visual style applied to your drafts." /> : null}
    {children}
  </section>;
}

export function Avatar({ identity, photoURL }: { identity?: string; photoURL?: string }) {
  const initials = (identity || "R").trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("");
  return <span className="relative grid size-[42px] shrink-0 place-items-center overflow-hidden rounded-full bg-primary-tint text-ui font-medium text-primary" aria-hidden="true">
    {initials}
    {photoURL && <img className="absolute inset-0 size-full object-cover" src={photoURL} alt="" referrerPolicy="no-referrer" onError={event => { event.currentTarget.style.display = "none"; }} />}
  </span>;
}

function SettingsRow({ title, detail, id, children }: { title: string; detail: ReactNode; id: string; children: ReactNode }) {
  return <section className={cn(settingsPanelClass, "flex flex-wrap items-center justify-between gap-4")} aria-labelledby={id}>
    <div className="min-w-0">
      <h2 id={id} className="m-0 font-sans text-body font-medium tracking-normal text-ink">{title}</h2>
      <p className="mt-0.5 mb-0 text-ui text-muted-foreground">{detail}</p>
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
  return <div className="flex flex-col gap-5">
    <section className={cn(settingsPanelClass, "flex flex-wrap items-center gap-x-3.5 gap-y-4")} aria-labelledby="account-heading">
      <Avatar identity={identity} photoURL={photoURL} />
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <h2 id="account-heading" className="m-0 font-sans text-body font-medium tracking-normal text-ink">{identity || "Your account"}</h2>
        <p className="mt-0.5 mb-0 text-ui text-muted-foreground">{email && email !== identity ? `${email} · ` : ""}Google</p>
      </div>
      <Button asChild variant="outline" size="compact" className="h-[38px] px-3.5 text-ui max-sm:w-full"><a href="https://myaccount.google.com/" target="_blank" rel="noopener noreferrer">Manage Google Account <Icon name="external" /></a></Button>
    </section>
    <Appearance />
    <GenerationDefaultsSection api={api} />
    <SettingsRow id="session-heading" title="Session" detail="Signed in on this browser">
      <Button variant="outline" size="compact" className="h-[38px] px-3.5 text-ui" onClick={logout} disabled={busy} aria-busy={busy}><Icon name="log-out" />{busy ? "Signing out..." : "Sign out"}</Button>
      {error && <InlineNoticeBanner tone="danger" className="basis-full">{error}</InlineNoticeBanner>}
    </SettingsRow>
  </div>;
}
