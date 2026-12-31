import { GenerationDefaultsSection } from "./GenerationDefaults";
import type { StudioApi } from "../../shared/api/client";
import { Icon } from "../../shared/ui/Icon";
import { Button } from "@/components/ui/button";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { Appearance } from "../../shared/ui/Appearance";
import { PageHeader, settingsPanelClass } from "../../shared/ui/Patterns";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { indicatorClass, useActiveIndicator, useContentMotion, useExitPresence } from "../../shared/ui/motion";
import { cn } from "@/lib/utils";
import { initials } from "../../shared/lib/format";
import { confirmIfUnsaved } from "../../app/navigation";

const sections = [
  { key: "general", path: "/settings", label: "General" },
  { key: "brand", path: "/settings/brand", label: "Brand" },
  { key: "usage", path: "/usage", label: "Usage" },
] as const;
export type SettingsSection = typeof sections[number]["key"];

// Settings hub: General, Brand and Usage share one persistent frame, tab row and header; only the content below them re-enters.
export function SettingsFrame({ section, notice, children }: { section: SettingsSection; notice?: ReactNode; children: ReactNode }) {
  const frame = useRef<HTMLElement>(null);
  const content = useContentMotion<HTMLDivElement>(section);
  const tabs = useActiveIndicator<HTMLElement>(section);
  const previous = useRef(section);
  useEffect(() => {
    if (previous.current !== section) {
      // Tabs swap content in place; start each section at its top instead of mid-page.
      window.scrollTo(0, 0);
      frame.current?.focus({ preventScroll: true });
    }
    previous.current = section;
  }, [section]);
  return <section ref={frame} tabIndex={-1} aria-label={section === "general" ? "General settings" : section === "brand" ? "Brand settings" : "Usage"} className={cn("w-full outline-none transition-[max-width] duration-[var(--motion-content-t)] ease-[var(--ease-in-out)] motion-reduce:transition-none", section === "general" ? "max-w-[760px]" : section === "brand" ? "max-w-[1080px]" : "max-w-[920px]")}>
    <nav ref={tabs} aria-label="Settings sections" className="relative mb-6 flex gap-1 border-0 border-b border-solid border-border-soft">
      <span aria-hidden="true" data-indicator className={cn(indicatorClass, "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-ink after:content-['']")} />
      {sections.map(item => <a
        key={item.key}
        href={item.path}
        aria-current={item.key === section ? "page" : undefined}
        className="relative -mb-px inline-flex h-9 items-center rounded-t-sm px-3 text-ui text-muted-foreground no-underline outline-none transition-[color,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-safe:active:scale-[var(--press-scale)] motion-reduce:transition-none hover:text-ink focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:font-medium aria-[current=page]:text-ink touch:h-11"
      >{item.label}</a>)}
    </nav>
    {notice}
    {section === "general" ? <PageHeader title="Settings" titleClassName="max-md:text-heading-lg" /> : section === "brand" ? <PageHeader title="Brand" subtitle="Voice and visual style applied to your drafts." titleClassName="max-md:text-heading-lg" /> : null}
    <div ref={content}>{children}</div>
  </section>;
}

export function Avatar({ identity, photoURL }: { identity?: string; photoURL?: string }) {
  return <span className="relative grid size-[42px] shrink-0 place-items-center overflow-hidden rounded-full bg-primary-tint text-ui font-medium text-primary max-md:size-10 max-md:bg-primary max-md:text-primary-foreground md:text-body" aria-hidden="true">
    {initials(identity)}
    {photoURL && <img className="absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-[var(--motion-content-t)] ease-[var(--ease-out)] data-[loaded]:opacity-100 motion-reduce:transition-none" src={photoURL} alt="" referrerPolicy="no-referrer" ref={img => { if (img?.complete && img.naturalWidth) img.dataset.loaded = ""; }} onLoad={event => { event.currentTarget.dataset.loaded = ""; }} onError={event => { event.currentTarget.style.display = "none"; }} />}
  </span>;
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
  const address = email && email !== identity ? email : "";
  // Hold the last message so a cleared error folds away with its text instead of snapping out.
  const errorShown = useExitPresence(!!error, "content");
  const [lastError, setLastError] = useState(error);
  if (error && error !== lastError) setLastError(error);
  return <div className="settings-page flex flex-col gap-5 max-md:gap-3.5">
    <section className={cn(settingsPanelClass, "flex flex-wrap items-center gap-x-3.5 gap-y-4 md:rounded-md")} aria-labelledby="account-heading">
      <Avatar identity={identity} photoURL={photoURL} />
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <h2 id="account-heading" className="m-0 font-sans text-body font-medium tracking-normal text-ink">{identity || "Your account"}</h2>
        <p className="mt-0.5 mb-0 text-ui text-muted-foreground max-md:text-label">{address}<span className="max-md:hidden">{address && " · "}Google</span></p>
      </div>
      <Button asChild variant="outline" size="compact" className="h-[38px] px-3.5 text-ui max-md:w-full max-md:rounded-md max-md:bg-paper"><a href="https://myaccount.google.com/" target="_blank" rel="noopener noreferrer">Manage Google account <Icon name="external" /></a></Button>
    </section>
    <Appearance />
    <GenerationDefaultsSection api={api} />
    {/* Desktop Session card; mobile drops the card for a standalone full-width Sign out button. */}
    <section className={cn(settingsPanelClass, "flex flex-wrap items-center justify-between gap-4 max-md:border-0 max-md:bg-transparent max-md:p-0 md:rounded-md md:py-[18px]")} aria-labelledby="session-heading">
      <div className="min-w-0 max-md:hidden">
        <h2 id="session-heading" className="m-0 font-sans text-body font-medium tracking-normal text-ink">Session</h2>
        <p className="mt-0.5 mb-0 text-ui text-muted-foreground">Signed in on this browser</p>
      </div>
      <Button variant="outline" size="compact" className="h-[38px] px-3.5 text-ui max-md:h-11 max-md:w-full max-md:rounded-md max-md:border-border max-md:bg-surface max-md:text-body-sm max-md:font-medium max-md:text-destructive" onClick={() => logout && confirmIfUnsaved(() => void logout())} disabled={busy} aria-busy={busy}><Icon name="log-out" size={15} className="size-[15px] md:hidden" />{busy ? "Signing out..." : "Sign out"}</Button>
      {errorShown && <InlineNoticeBanner tone="danger" data-unfold className="basis-full [--notice-collapse:-1rem]" {...(!error && { role: undefined, "aria-hidden": true, "data-closing": "true" })}>{error || lastError}</InlineNoticeBanner>}
    </section>
  </div>;
}
