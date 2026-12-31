import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useUnsavedGuard } from "../../app/navigation";
import { errorMessage, isAbortError, isAccessDenied, isUnauthorized, type StudioApi } from "../../shared/api/client";
import { readCapabilities } from "../account/account-response";
import { hexColourPattern, loadBrand, paletteFallbacks, previewPalette, readBrand, rebaseBrandEdits, sameBrandProfile, saveBrand, withPaletteSlot, type BrandOptions, type BrandProfile } from "./brand-response";
import { Button, tapArea } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Field, FieldLabel, FieldDescription, FieldError } from "@/components/ui/field";
import { InlineNoticeBanner } from "@/components/ui/inline-notice";
import { SkeletonBlock } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Icon } from "../../shared/ui/Icon";
import { panelClass } from "../../shared/ui/Patterns";
import { useExitPresence } from "../../shared/ui/motion";

const loadedFonts = new Set<string>();
const joinPhrases = (list?: string[]) => (list ?? []).join(", ");
const splitPhrases = (value: string) => value.split(",").map(item => item.trim()).filter(Boolean);
// Brand Studio controls: warm paper fill and soft border (Figma 268:6855).
const control = "border-border bg-paper dark:bg-paper md:rounded-sm md:text-body-sm md:font-medium max-md:text-base";
const fontLabels: Record<string, string> = {
  Calistoga: "Calistoga (Serif display)", Inter: "Inter (Sans-serif)", Newsreader: "Newsreader (Serif)", "Playfair Display": "Playfair Display (Serif)",
  "DM Sans": "DM Sans (Sans-serif)", "Space Grotesk": "Space Grotesk (Geometric sans)", "Noto Sans": "Noto Sans (Sans-serif)",
};
const voiceSuggestions = [
  { label: "Clear & direct", value: "Clear and direct" },
  { label: "Warm", value: "Warm and conversational" },
  { label: "Professional", value: "Professional and measured" },
] as const;
const spellingOptions = [
  ["US English", "US English (color)"],
  ["UK English", "UK English (colour)"],
] as const;
const paletteSlots = [
  { index: 0, id: "primary", label: "Primary · 60%", short: "Background · 60%", hint: "Background canvas", fallback: paletteFallbacks[0] },
  { index: 1, id: "secondary", label: "Secondary · 30%", short: "Text · 30%", hint: "Text & surface", fallback: paletteFallbacks[1] },
  { index: 2, id: "accent", label: "Accent · 10%", short: "Accent · 10%", hint: "Highlights & captions", fallback: paletteFallbacks[2] },
] as const;

export function LanguageFields({ language, spelling, options, onChange, prefix, disabled = false, compact = false, inheritValue, saved, controlClassName }: {
  language: string; spelling: string; options: Pick<BrandOptions, "languages"> | null;
  /** Cached saved profile, so the inherit option can name the saved value. */
  saved?: Pick<BrandProfile, "language" | "spelling"> | null;
  onChange: (field: "language" | "spelling", value: string) => void; prefix: string; disabled?: boolean; compact?: boolean; inheritValue?: string; controlClassName?: string;
}) {
  const languages = options?.languages ?? [];
  return <div className="grid items-start gap-4 sm:grid-cols-2 sm:gap-5">
    <Field><FieldLabel htmlFor={`${prefix}-language`}>Content language</FieldLabel>
      <NativeSelect id={`${prefix}-language`} className={controlClassName} value={language} disabled={disabled || !options} onChange={event => onChange("language", event.target.value)}>
        {inheritValue && <NativeSelectOption value={inheritValue}>{saved?.language ? `${saved.language} (saved)` : "Use saved preference"}</NativeSelectOption>}
        <NativeSelectOption value="">Same as source</NativeSelectOption>
        {language && language !== inheritValue && !languages.includes(language) && <NativeSelectOption value={language}>{language} (saved preference)</NativeSelectOption>}
        {languages.map(value => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
      </NativeSelect>
    </Field>
    {(!language || language === inheritValue || language === "English") && <Field><FieldLabel htmlFor={`${prefix}-spelling`}>English spelling</FieldLabel>
      <NativeSelect id={`${prefix}-spelling`} className={controlClassName} aria-describedby={!compact ? `${prefix}-spelling-hint` : undefined} value={spelling} disabled={disabled} onChange={event => onChange("spelling", event.target.value)}>
        {inheritValue && <NativeSelectOption value={inheritValue}>{saved?.spelling ? `${saved.spelling} (saved)` : "Use saved preference"}</NativeSelectOption>}
        <NativeSelectOption value="">No preference</NativeSelectOption>
        {spellingOptions.map(([value, label]) => <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>)}
        {spelling && spelling !== inheritValue && !spellingOptions.some(([option]) => option === spelling) && <NativeSelectOption value={spelling}>{spelling} (saved preference)</NativeSelectOption>}
      </NativeSelect>{!compact && <FieldDescription id={`${prefix}-spelling-hint`}>Applies when the written output is in English</FieldDescription>}
    </Field>}
  </div>;
}

function BrandSettingsSkeleton() {
  const card = (rows: ReactNode) => <div className="flex flex-col gap-2.5"><SkeletonBlock className="w-36 max-md:hidden" /><div className={cn(panelClass, "flex flex-col gap-4 border-border-soft max-md:p-3.5")}><SkeletonBlock className="w-28 md:hidden" />{rows}</div></div>;
  return <div role="status" aria-label="Loading brand settings" className="grid items-start gap-6 max-md:gap-3.5 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-7">
    <div aria-hidden="true" className="flex flex-col gap-6 max-md:gap-3.5">
      {card(<><SkeletonBlock className="w-20" /><SkeletonBlock className="h-11 rounded-md" /><div className="grid grid-cols-3 gap-3">{[0, 1, 2].map(i => <SkeletonBlock key={i} className="h-11 rounded-md" />)}</div></>)}
      {card(<><SkeletonBlock className="w-20" /><SkeletonBlock className="h-16 rounded-md" /><SkeletonBlock className="w-24" /><SkeletonBlock className="h-16 rounded-md" /><div className="grid grid-cols-2 gap-3">{[0, 1].map(i => <SkeletonBlock key={i} className="h-11 rounded-md" />)}</div></>)}
    </div>
    <div aria-hidden="true" className="flex flex-col gap-2.5 max-lg:-order-1"><SkeletonBlock className="w-24 max-md:hidden" /><div className="flex flex-col gap-4 md:rounded-lg md:border md:border-solid md:border-border-soft md:bg-surface md:p-[18px]"><SkeletonBlock kind="card" className="h-[136px] rounded-md md:h-[214px]" /><SkeletonBlock className="h-[82px] rounded-md max-md:hidden" /></div></div>
  </div>;
}

// Desktop: muted heading above the card. Mobile (Figma 504:1694): the section itself is the card, heading as its first row.
function Group({ id, title, action, children }: { id: string; title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2.5 max-md:gap-4 max-md:rounded-lg max-md:border max-md:border-solid max-md:border-border-soft max-md:bg-surface max-md:p-3.5 [&_[data-slot=field]]:gap-1.5 [&_[data-slot=field-label]]:text-label [&_[data-slot=field-label]]:leading-4 [&_[data-slot=field-label]]:text-ink">
    <div className="flex min-h-5 items-center justify-between gap-3">
      <h2 id={id} className="m-0 font-sans text-ui font-medium tracking-normal text-muted-foreground max-md:text-body-sm max-md:text-ink">{title}</h2>
      {action}
    </div>
    <div className="flex flex-col gap-4 md:rounded-lg md:border md:border-solid md:border-border-soft md:bg-surface md:p-5">{children}</div>
  </section>;
}

export function BrandSettings({ api }: { api: StudioApi }) {
  const [initial] = useState(() => {
    const brand = api.snapshot("/v1/brand", value => ({ profile: readBrand(value) }));
    const capabilities = api.snapshot("/v1/capabilities", readCapabilities);
    const options = capabilities?.brand ?? null;
    return brand ? { profile: brand.profile ?? {}, options } : null;
  });
  const [saved, setSaved] = useState<BrandProfile>(initial?.profile ?? {});
  const [draft, setDraft] = useState<BrandProfile>(initial?.profile ?? {});
  const [phrases, setPhrases] = useState(joinPhrases(initial?.profile.avoidPhrases));
  const [options, setOptions] = useState<BrandOptions | null>(initial?.options ?? null);
  const [loading, setLoading] = useState(!initial);
  const [loaded, setLoaded] = useState(!!initial);
  const [refreshState, setRefreshState] = useState<"checking" | "ready" | "failed">("checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [phraseError, setPhraseError] = useState("");
  const [colourError, setColourError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const avoidRef = useRef<HTMLInputElement>(null);
  const colourRefs = useRef<Array<HTMLInputElement | null>>([]);
  const saveOperation = useRef<AbortController | null>(null);
  const refresh = useRef<AbortController | null>(null);
  const profile = { ...draft, avoidPhrases: splitPhrases(phrases) };
  const dirty = loaded && (!sameBrandProfile(draft, saved) || phrases !== joinPhrases(saved.avoidPhrases));
  const locked = busy || !options?.available;
  const selectedFont = draft.fonts?.[0] === "Noto Sans" ? "" : (draft.fonts?.[0] ?? "");
  const curatedFonts = options?.fonts ?? [];
  const isCurated = Boolean(selectedFont && curatedFonts.includes(selectedFont));
  const paletteColours = draft.colours ?? [];
  useEffect(() => {
    if (typeof document === "undefined" || typeof FontFace === "undefined") return;
    if (!isCurated) return;
    for (const weight of [400, 700] as const) {
      const url = api.fontUrl(selectedFont, weight);
      const key = `${selectedFont}:${weight}:${url}`;
      if (loadedFonts.has(key)) continue;
      loadedFonts.add(key);
      const face = new FontFace(selectedFont, `url("${url}")`, { weight: String(weight) });
      void face.load().then(ready => {
        document.fonts.add(ready);
      }).catch(() => {
        loadedFonts.delete(key);
      });
    }
  }, [api, isCurated, selectedFont]);
  useEffect(() => {
    const controller = new AbortController();
    refresh.current = controller;
    const previous = saved;
    setLoading(!loaded); setError(""); setSaveError(""); setPhraseError(""); setColourError(""); setRefreshState("checking");
    const capabilitiesRead = api("/v1/capabilities", controller.signal).then(readCapabilities).then(capabilities => {
      if (!controller.signal.aborted) setOptions(capabilities.brand ?? null);
      return capabilities;
    });
    Promise.all([loadBrand(api, controller.signal), capabilitiesRead])
      .then(([brand, capabilities]) => {
        if (controller.signal.aborted) return;
        const latest = brand ?? {};
        // A background refresh must not replace edits made while it was pending.
        setDraft(current => rebaseBrandEdits(previous, latest, current));
        setPhrases(current => current === joinPhrases(previous.avoidPhrases) ? joinPhrases(latest.avoidPhrases) : current);
        setSaved(latest);
        setOptions(capabilities.brand ?? null); setLoaded(true); setLoading(false); setRefreshState("ready");
      }).catch(cause => {
        if (!isAbortError(cause, controller.signal)) {
          if (isAccessDenied(cause)) {
            controller.abort();
            setSaved({}); setDraft({}); setPhrases(""); setOptions(null); setLoaded(false);
          }
          setError(errorMessage(cause)); setLoading(false); setRefreshState("failed");
        }
      });
    return () => {
      controller.abort();
      if (refresh.current === controller) refresh.current = null;
      saveOperation.current?.abort();
      saveOperation.current = null;
    };
  }, [api, retry]);
  useUnsavedGuard(dirty, "You have unsaved edits in Brand. Leaving this page will discard them.");
  // The save bar is sticky, so a failure banner at the top can be off-screen; bring it into view.
  useEffect(() => { if (saveError) document.getElementById("brand-save-error")?.scrollIntoView({ block: "nearest" }); }, [saveError]);
  const set = (field: keyof BrandProfile, value: string) => { setDraft(current => ({ ...current, [field]: value })); setNotice(""); setSaveError(""); };
  const setFont = (value: string) => {
    setDraft(current => {
      const next = { ...current };
      if (!value || value === "Noto Sans") delete next.fonts;
      else next.fonts = [value];
      return next;
    });
    setNotice(""); setSaveError("");
  };
  const setPaletteColour = (index: number, value: string) => {
    setDraft(current => ({ ...current, colours: withPaletteSlot(current.colours, index, value) }));
    setColourError(""); setNotice(""); setSaveError("");
  };
  // On blur: an emptied slot restores its fallback, and a bare 6-digit hex gains its "#".
  const restoreEmptyPaletteSlot = (index: number) => {
    setDraft(current => {
      const value = current.colours?.[index]?.trim();
      if (value === "") return { ...current, colours: withPaletteSlot(current.colours, index, paletteSlots[index]!.fallback) };
      if (value && hexColourPattern.test(`#${value}`)) return { ...current, colours: withPaletteSlot(current.colours, index, `#${value}`) };
      return current;
    });
  };
  const clearPalette = () => {
    setDraft(current => {
      const next = { ...current };
      delete next.colours;
      return next;
    });
    setColourError(""); setNotice(""); setSaveError("");
  };
  const avoidLimit = options?.limits.avoidPhrases as { count: number; length: number } | undefined;
  const maximum = (field: string) => typeof options?.limits[field] === "number" ? options.limits[field] as number : undefined;
  function field(key: "name" | "description" | "audience" | "voice" | "writingExample", label: string, hint?: string, rows = 1) {
    const id = `brand-${key}`;
    const props = { id, value: draft[key] ?? "", maxLength: maximum(key), disabled: locked, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(key, event.target.value), "aria-describedby": hint ? `${id}-hint` : undefined };
    return <Field><FieldLabel htmlFor={id}>{label}</FieldLabel>{key === "name" ? <Input {...props} className={cn(control, "max-md:h-10 md:h-[42px]")} /> : <Textarea {...props} rows={rows} className={cn(control, "field-sizing-content")} style={{ minHeight: `calc(${rows}lh + 22px)` }} />}{hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}</Field>;
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked || refreshState !== "ready" || saveOperation.current) return;
    setSaveError(""); setPhraseError(""); setColourError(""); setNotice("");
    const phraseLimits = options!.limits.avoidPhrases as { count: number; length: number };
    if ((profile.avoidPhrases?.length ?? 0) > phraseLimits.count || profile.avoidPhrases?.some(value => value.length > phraseLimits.length)) {
      setPhraseError(`Use up to ${phraseLimits.count} phrases, each no longer than ${phraseLimits.length} characters.`);
      avoidRef.current?.focus(); return;
    }
    const colours = profile.colours?.map((value, index) => {
      const trimmed = value.trim();
      return trimmed === "" ? (paletteSlots[index]?.fallback ?? trimmed) : trimmed;
    });
    const nextProfile = colours ? { ...profile, colours } : profile;
    const invalidColourIndex = colours?.findIndex(value => !hexColourPattern.test(value)) ?? -1;
    if (invalidColourIndex !== -1) {
      setColourError("Use 6-digit hex colours such as #10262D.");
      colourRefs.current[invalidColourIndex]?.focus(); return;
    }
    if (colours) setDraft(current => current.colours ? { ...current, colours } : current);
    refresh.current?.abort();
    const controller = new AbortController();
    saveOperation.current = controller;
    setBusy(true);
    try {
      const result = await saveBrand(api, nextProfile, controller.signal);
      if (controller.signal.aborted) return;
      setSaved(result ?? {}); setDraft(result ?? {}); setPhrases(joinPhrases(result?.avoidPhrases)); setNotice("Saved");
    } catch (cause) {
      if (!isAbortError(cause, controller.signal)) {
        // Only signing out drops loaded preferences; a refused save (e.g. 403) keeps the user's edits.
        if (isUnauthorized(cause)) {
          setSaved({}); setDraft({}); setPhrases(""); setOptions(null); setLoaded(false); setError(errorMessage(cause));
        } else {
          setSaveError(errorMessage(cause));
        }
      }
    } finally {
      if (saveOperation.current === controller) {
        saveOperation.current = null;
        setBusy(false);
      }
    }
  }
  const discard = () => {
    setDraft(saved); setPhrases(joinPhrases(saved.avoidPhrases));
    setSaveError(""); setPhraseError(""); setColourError(""); setNotice("");
  };
  const resetShown = useExitPresence(paletteColours.length > 0, "control");
  // A confirmed save holds a visible "Saved" in the bar for ~2s before it folds.
  const done = notice === "Saved";
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setNotice(""), 2000);
    return () => clearTimeout(timer);
  }, [done]);
  // The save bar and save-error banner hold their last frame while they animate out instead of snapping away.
  const barOpen = dirty || busy || done;
  const barShown = useExitPresence(barOpen, "content");
  const [lastBar, setLastBar] = useState({ dirty, busy, done });
  if (barOpen && (lastBar.dirty !== dirty || lastBar.busy !== busy || lastBar.done !== done)) setLastBar({ dirty, busy, done });
  const bar = barOpen ? { dirty, busy, done } : lastBar;
  const saveErrorShown = useExitPresence(!!saveError, "content");
  const [lastSaveError, setLastSaveError] = useState(saveError);
  if (saveError && saveError !== lastSaveError) setLastSaveError(saveError);
  const { background: bg, ink, accent, adjusted } = previewPalette(paletteColours);
  const fontFamily = selectedFont ? `"${selectedFont}", var(--font-sans)` : undefined;
  const brandName = draft.name?.trim() || "Your brand";
  return <div className="brand-page min-w-0">
    {loading ? <BrandSettingsSkeleton /> : <>
      {error && <InlineNoticeBanner tone="danger" className="mb-5" action={(!loaded || refreshState === "failed") && <Button variant="outline" size="compact" onClick={() => setRetry(value => value + 1)}>Try again</Button>}>{error}</InlineNoticeBanner>}
      {saveErrorShown && <InlineNoticeBanner id="brand-save-error" tone="danger" data-unfold className="mb-5 min-h-0" {...(!saveError && { role: undefined, "aria-hidden": true, "data-closing": "true", inert: true })} action={<Button variant="destructive-subtle" size="compact" className="bg-surface" disabled={locked} onClick={() => formRef.current?.requestSubmit()}>Try again</Button>}><span className="text-body-sm font-medium text-destructive">{saveError || lastSaveError}</span></InlineNoticeBanner>}
      {loaded && <div className="grid items-start gap-6 max-md:gap-3.5 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-7">
      <aside aria-labelledby="brand-preview-heading" className="flex min-w-0 flex-col gap-2.5 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1">
        <h2 id="brand-preview-heading" className="m-0 font-sans text-ui font-medium tracking-normal text-muted-foreground max-md:sr-only">Live preview</h2>
        <div className="flex flex-col gap-4 md:rounded-lg md:border md:border-solid md:border-border-soft md:bg-surface md:p-[18px]">
          <div className="flex flex-col gap-3.5 rounded-lg border border-solid border-white/8 px-4 py-3.5 md:rounded-md md:px-5 md:py-[18px] transition-[background-color,color] duration-[var(--motion-content-t)] ease-[var(--ease-hover)] motion-reduce:transition-none" style={{ backgroundColor: bg, color: ink }}>
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-mono transition-[background-color,color] duration-[var(--motion-content-t)] ease-[var(--ease-hover)] motion-reduce:transition-none" style={{ color: accent }}><span className="max-md:hidden">Carousel slide · 01 / 07</span><span className="md:hidden">LIVE PREVIEW · SLIDE 01</span></span>
              <span className="truncate text-caption opacity-80">{brandName}</span>
            </div>
            <p className="m-0 text-[20px] leading-[25px] font-normal md:text-[22px] md:leading-[27px]" style={{ fontFamily }}>Three alignment lines beat ten animations</p>
            <p className="m-0 text-label opacity-[0.78] max-md:hidden">Start from what you actually said in your video, styled in your own palette.</p>
            <span className="m-0 w-fit rounded-sm border border-solid px-2.5 py-[5px] text-label font-medium transition-[background-color,color,border-color] duration-[var(--motion-content-t)] ease-[var(--ease-hover)] motion-reduce:transition-none md:hidden" style={{ backgroundColor: bg, color: ink, borderColor: accent, fontFamily }}>"Fix the alignment first."</span>
            <div className="flex h-1.5 overflow-hidden rounded-full border border-solid border-white/14 max-md:hidden" aria-hidden="true"><span className="w-3/5 transition-[background-color] duration-[var(--motion-content-t)] ease-[var(--ease-hover)] motion-reduce:transition-none" style={{ backgroundColor: bg }} /><span className="w-[30%] transition-[background-color] duration-[var(--motion-content-t)] ease-[var(--ease-hover)] motion-reduce:transition-none" style={{ backgroundColor: ink }} /><span className="w-[10%] transition-[background-color] duration-[var(--motion-content-t)] ease-[var(--ease-hover)] motion-reduce:transition-none" style={{ backgroundColor: accent }} /></div>
            <p className="m-0 truncate font-mono text-mono max-md:hidden transition-[background-color,color] duration-[var(--motion-content-t)] ease-[var(--ease-hover)] motion-reduce:transition-none" style={{ color: accent }}>{selectedFont || "Noto Sans"} · {bg.toUpperCase()} / {ink.toUpperCase()} / {accent.toUpperCase()}</p>
          </div>
          <div className="flex flex-col gap-2.5 rounded-md border border-solid border-border-soft bg-paper px-4 py-3.5 max-md:hidden">
            <span className="flex items-center gap-1.5 text-label text-muted-foreground"><Icon name="play" size={14} />Clip caption style</span>
            <span className="w-fit rounded-sm px-3.5 py-2 text-[16px] leading-[22px] transition-[background-color,color] duration-[var(--motion-content-t)] ease-[var(--ease-hover)] motion-reduce:transition-none" style={{ backgroundColor: bg, color: ink, fontFamily }}>"Fix the alignment first."</span>
          </div>
          {adjusted && <p className="m-0 flex items-center gap-1.5 text-label text-muted-foreground"><Icon name="circle-alert" size={14} />Contrast adjusted for readability</p>}
        </div>
      </aside>
      <form ref={formRef} className="flex min-w-0 flex-col gap-6 max-md:gap-3.5 lg:col-start-1 lg:row-start-1" onSubmit={event => void submit(event)}>
        {!options?.available && <InlineNoticeBanner tone="warning">{options ? "Active account access is needed to save changes. Your saved preferences are still available." : "Saving is unavailable until brand settings can be checked."} <a className={cn(tapArea, "font-medium text-primary underline-offset-4 hover:underline")} href="/usage">View access details</a></InlineNoticeBanner>}
        <Group id="brand-visual-heading" title={<>Visual brand<span className="max-md:hidden"> · 60 / 30 / 10</span></>} action={resetShown && <Button type="button" variant="link" size="compact" data-motion="popover" data-closing={paletteColours.length === 0 || undefined} aria-hidden={paletteColours.length === 0 || undefined} tabIndex={paletteColours.length === 0 ? -1 : undefined} className="h-auto origin-right px-0 text-primary transition-[color,opacity,scale,translate] ease-[var(--ease-out)] [--popover-shift:0px] motion-reduce:transition-none" disabled={locked} onClick={clearPalette}>Reset palette</Button>}>
          <Field>
            <FieldLabel htmlFor="brand-font">Brand font</FieldLabel>
            <NativeSelect id="brand-font" className={cn(control, "max-md:h-10 md:h-[42px]")} aria-describedby="brand-font-hint" value={selectedFont} disabled={locked} onChange={event => setFont(event.target.value)}>
              <NativeSelectOption value="">Default (Noto Sans)</NativeSelectOption>
              {selectedFont && !curatedFonts.includes(selectedFont) && <NativeSelectOption value={selectedFont}>{selectedFont} (saved)</NativeSelectOption>}
              {curatedFonts.filter(name => name !== "Noto Sans").map(name => <NativeSelectOption key={name} value={name}>{fontLabels[name] ?? name}</NativeSelectOption>)}
            </NativeSelect>
            <FieldDescription id="brand-font-hint">Used on carousel slides and clip captions.</FieldDescription>
          </Field>
          <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0" data-invalid={colourError ? true : undefined}>
            <legend className="sr-only">Colour palette (60 / 30 / 10)</legend>
            <div className="grid grid-cols-3 gap-2 md:gap-3.5">
              {paletteSlots.map(slot => {
                const raw = paletteColours[slot.index] ?? slot.fallback;
                const pickerValue = hexColourPattern.test(raw) ? raw : slot.fallback;
                const invalid = Boolean(colourError && !hexColourPattern.test(raw.trim()));
                const describedBy = `brand-colour-${slot.id}-hint${invalid ? " brand-colour-error" : ""}`;
                return <Field key={slot.id} className="gap-1.5">
                  <FieldLabel htmlFor={`brand-colour-${slot.id}`}><span className="max-md:hidden">{slot.label}</span><span className="md:hidden">{slot.short}</span></FieldLabel>
                  {/* Mobile (Figma 504:1701): compact tile, swatch beside the hex. */}
                  <div className={cn("flex min-w-0 items-center gap-1.5 rounded-sm border border-solid bg-paper transition-[border-color,box-shadow,background-color] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 motion-reduce:transition-none max-md:rounded-md max-md:p-2 md:h-10 md:gap-2 md:px-2.5", invalid ? "border-destructive" : "border-border hover:not-focus-within:border-border-hover max-md:border-border-soft")}>
                    {/* No tap-area bleed: it would overlap the hex input and open the native picker on tap. */}
                    <label className="flex shrink-0"><input
                      type="color"
                      aria-label={`${slot.label} colour picker`}
                      value={pickerValue}
                      disabled={locked}
                      onChange={event => setPaletteColour(slot.index, event.target.value)}
                      className="size-4 shrink-0 cursor-pointer appearance-none transition-[transform,scale,border-color] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] hover:scale-105 active:scale-95 disabled:hover:scale-100 motion-reduce:transition-none rounded-xs md:size-[22px] border border-solid border-border bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-50 [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-[5px] [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
                    /></label>
                    <span className="flex min-w-0 flex-1 flex-col"><input
                      ref={element => { colourRefs.current[slot.index] = element; }}
                      id={`brand-colour-${slot.id}`}
                      type="text"
                      value={raw}
                      placeholder={slot.fallback}
                      maxLength={16}
                      disabled={locked}
                      spellCheck={false}
                      aria-invalid={invalid || undefined}
                      aria-describedby={describedBy}
                      onChange={event => setPaletteColour(slot.index, event.target.value)}
                      onBlur={() => restoreEmptyPaletteSlot(slot.index)}
                      className="relative z-10 h-full w-full min-w-0 border-0 bg-transparent p-0 font-mono text-mono font-medium text-ink uppercase outline-none disabled:opacity-50 max-md:text-base"
                    /></span>
                  </div>
                  {/* Field stretches children to w-full; restore sr-only's 1px width so the hidden hint cannot widen the mobile page. */}
                  <FieldDescription id={`brand-colour-${slot.id}-hint`} className="text-caption font-medium max-md:sr-only max-md:w-px!">{slot.hint}</FieldDescription>
                </Field>;
              })}
            </div>
            {colourError && <FieldError id="brand-colour-error">{colourError}</FieldError>}
          </fieldset>
        </Group>
        <Group id="brand-writing-heading" title={<>Writing voice<span className="max-md:hidden"> &amp; language</span></>}>
          {field("audience", "Audience", undefined, 2)}
          <div className="flex flex-col gap-2.5">
            {field("voice", "Writing style", undefined, 2)}
            <div className="flex flex-wrap items-center gap-1.5 md:gap-2" aria-label="Writing style suggestions" role="group">
              <span className="mr-0.5 text-label text-text-subtle max-md:hidden">Try:</span>
              {voiceSuggestions.map(({ label, value }) => {
                const voice = draft.voice?.trim() ?? "";
                const added = voice.includes(value);
                // Toggle: an added chip removes its phrase (tidying the joining periods); otherwise append after one period.
                const next = added
                  ? voice.replace(value, "").replace(/\.\s*\./g, ".").replace(/^[\s.]+|[\s.]+$/g, "")
                  : voice ? `${voice.replace(/\.+$/, "")}. ${value}` : value;
                return <button type="button" key={value} data-added={added || undefined} aria-pressed={added} disabled={locked || (!added && next.length > (maximum("voice") ?? 0))} onClick={() => set("voice", next)}
                  className={cn("relative inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-solid px-2.5 font-[inherit] text-label outline-none transition-[color,background-color,border-color,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-safe:enabled:active:scale-[var(--press-scale)] motion-reduce:transition-none after:absolute after:inset-x-0 after:-inset-y-[9px] after:content-[''] focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                    added ? "border-primary bg-primary-tint text-primary" : "border-border bg-paper text-muted-foreground max-md:border-border-soft hover:border-border-hover hover:text-ink disabled:text-text-disabled")}>
                  {added && <Icon name="check" size={12} />}{label}
                </button>;
              })}
            </div>
          </div>
          <LanguageFields language={draft.language ?? ""} spelling={draft.spelling ?? ""} options={options} prefix="brand" compact disabled={locked} onChange={set} controlClassName={cn(control, "max-md:h-10 md:h-[42px]")} />
        </Group>
        <Group id="brand-context-heading" title="Brand context & references">
          <div className="grid items-start gap-4 sm:grid-cols-2 sm:gap-5">
            {field("name", "Brand or creator name")}
            <Field data-invalid={phraseError ? true : undefined}><FieldLabel htmlFor="brand-avoid">Words to avoid</FieldLabel><Input ref={avoidRef} id="brand-avoid" className={cn(control, "max-md:h-10 md:h-[42px]")} placeholder="delve, game-changer, unlock" value={phrases} aria-invalid={phraseError ? true : undefined} aria-describedby={phraseError ? "brand-avoid-hint brand-avoid-error" : "brand-avoid-hint"} disabled={locked} onChange={event => { setPhrases(event.target.value); setNotice(""); setSaveError(""); setPhraseError(""); }} /><FieldDescription id="brand-avoid-hint">Separate with commas{avoidLimit ? ` · up to ${avoidLimit.count}` : ""}.</FieldDescription>{phraseError && <FieldError id="brand-avoid-error">{phraseError}</FieldError>}</Field>
          </div>
          {field("description", "What you do", undefined, 2)}
          {field("writingExample", "Writing sample", "Paste a short example of your writing. Only its style is used.", 2)}
        </Group>
        <span role="status" className="sr-only">{busy ? "" : refreshState === "checking" ? "Checking saved preferences..." : dirty ? "" : notice}</span>
        {barShown && <div data-motion="float" data-closing={!barOpen || undefined} inert={!barOpen || undefined} aria-hidden={!barOpen || undefined} className="sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-md border border-solid border-border bg-surface py-[10px] pr-4 pl-5 max-md:bottom-0 max-md:-mx-4 max-md:-mb-8 max-md:h-[78px] max-md:gap-2 max-md:rounded-none max-md:border-x-0 max-md:border-b-0 max-md:px-4 max-md:pt-3 max-md:pb-[max(20px,env(safe-area-inset-bottom))]">
          {bar.done && !bar.dirty && !bar.busy ? <span className="flex min-h-[38px] min-w-0 flex-1 items-center gap-2 text-body-sm font-medium text-success max-md:min-h-[34px] max-md:text-ui"><Icon name="check" size={16} />Saved</span> : <>
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-warning" />
            <span className="min-w-0 flex-1 text-body-sm font-medium text-ink max-md:text-ui"><span className="max-md:hidden">You have unsaved changes</span><span className="md:hidden">Unsaved changes</span></span>
            <Button type="button" variant="ghost" size="compact" className="h-[38px] px-3.5 text-body-sm max-md:h-[34px] max-md:px-2 max-md:text-ui" disabled={bar.busy} onClick={discard}>Discard</Button>
            <Button type="submit" size="compact" className="h-[38px] px-4 text-body-sm max-md:h-[34px] max-md:px-3 max-md:text-ui" disabled={locked || !bar.dirty || refreshState !== "ready"} aria-busy={bar.busy}>{bar.busy ? "Saving..." : "Save changes"}</Button>
          </>}
        </div>}
      </form>
      </div>}
    </>}
  </div>;
}
