import { Check } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useUnsavedGuard } from "../../app/navigation";
import { errorMessage, isAbortError, isAccessDenied, isUnauthorized, type StudioApi } from "../../shared/api/client";
import { readCapabilities } from "../account/account-response";
import { hexColourPattern, loadBrand, paletteFallbacks, previewPalette, readBrand, rebaseBrandEdits, sameBrandProfile, saveBrand, withPaletteSlot, type BrandOptions, type BrandProfile } from "./brand-response";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Field, FieldLabel, FieldDescription, FieldError } from "@/components/ui/field";

const loadedFonts = new Set<string>();
const joinPhrases = (list?: string[]) => (list ?? []).join("\n");
const voiceSuggestions = [
  { label: "Clear & direct", value: "Clear and direct" },
  { label: "Warm", value: "Warm and conversational" },
  { label: "Professional", value: "Professional and measured" },
] as const;
const spellingOptions = [
  ["US English", "US English — color"],
  ["UK English", "UK English — colour"],
] as const;
const paletteSlots = [
  { index: 0, id: "primary", label: "Primary (60%)", hint: "Background canvas", fallback: paletteFallbacks[0] },
  { index: 1, id: "secondary", label: "Secondary (30%)", hint: "Text & surface", fallback: paletteFallbacks[1] },
  { index: 2, id: "accent", label: "Accent (10%)", hint: "Highlights & captions", fallback: paletteFallbacks[2] },
] as const;

export function LanguageFields({ language, spelling, options, onChange, prefix, disabled = false, compact = false, inheritValue }: {
  language: string; spelling: string; options: Pick<BrandOptions, "languages"> | null;
  onChange: (field: "language" | "spelling", value: string) => void; prefix: string; disabled?: boolean; compact?: boolean; inheritValue?: string;
}) {
  const languages = options?.languages ?? [];
  return <div className="brand-field-pair">
    <Field><FieldLabel htmlFor={`${prefix}-language`}>Content language</FieldLabel>
      <NativeSelect id={`${prefix}-language`} value={language} disabled={disabled || !options} onChange={event => onChange("language", event.target.value)}>
        {inheritValue && <NativeSelectOption value={inheritValue}>Use saved preference</NativeSelectOption>}
        <NativeSelectOption value="">Same as source</NativeSelectOption>
        {language && language !== inheritValue && !languages.includes(language) && <NativeSelectOption value={language}>{language} (saved preference)</NativeSelectOption>}
        {languages.map(value => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
      </NativeSelect>
    </Field>
    {(!language || language === inheritValue || language === "English") && <Field><FieldLabel htmlFor={`${prefix}-spelling`}>English spelling</FieldLabel>
      <NativeSelect id={`${prefix}-spelling`} aria-describedby={!compact ? `${prefix}-spelling-hint` : undefined} value={spelling} disabled={disabled} onChange={event => onChange("spelling", event.target.value)}>
        {inheritValue && <NativeSelectOption value={inheritValue}>Use saved preference</NativeSelectOption>}
        <NativeSelectOption value="">No preference</NativeSelectOption>
        {spellingOptions.map(([value, label]) => <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>)}
        {spelling && spelling !== inheritValue && !spellingOptions.some(([option]) => option === spelling) && <NativeSelectOption value={spelling}>{spelling} (saved preference)</NativeSelectOption>}
      </NativeSelect>{!compact && <FieldDescription id={`${prefix}-spelling-hint`}>Applies when the written output is in English</FieldDescription>}
    </Field>}
  </div>;
}

// Native controls reserve the same row heights as the form, including mobile typography.
function BrandSettingsSkeleton() {
  const shimmer = (children: ReactNode, className = "") => <span className={`skeleton brand-skeleton ${className}`}><span>{children}</span></span>;
  const field = (label: string, control: ReactNode, hint?: string) => <Field>
    <FieldLabel>{shimmer(label)}</FieldLabel>
    {shimmer(control)}
    {hint && <FieldDescription>{shimmer(hint)}</FieldDescription>}
  </Field>;
  return <div role="status" aria-label="Loading brand settings">
    <div className="brand-form-body brand-loading" aria-hidden="true" inert>
      <section className="brand-section">
        <h3>{shimmer("Writing preferences")}</h3>
        {field("Audience", <Textarea rows={1} disabled />)}
        <div className="brand-style-field">
          {field("Writing style", <Textarea rows={1} disabled />)}
          <div className="brand-voice-suggestions"><span>{shimmer("Try:")}</span>{voiceSuggestions.map(({ label }) => <span key={label}>{shimmer(<Button variant="link" className="px-0 text-[13px]" disabled>{label}</Button>)}</span>)}</div>
        </div>
        <div className="brand-field-pair">
          {field("Content language", <NativeSelect disabled><NativeSelectOption>Same as source</NativeSelectOption></NativeSelect>)}
          {field("English spelling", <NativeSelect disabled><NativeSelectOption>No preference</NativeSelectOption></NativeSelect>)}
        </div>
      </section>
      <section className="brand-section">
        <h3>{shimmer("Writing references")}</h3>
        {field("Writing sample", <Textarea rows={5} disabled />, "Paste a short example of your writing. Only its style will be used.")}
        {field("Words or phrases to avoid", <Textarea rows={2} disabled />, "One phrase per line")}
      </section>
      <section className="brand-section">
        <h3>{shimmer("Brand context")}</h3>
        {field("Brand or creator name", <Input disabled />)}
        {field("What you do", <Textarea rows={2} disabled />)}
      </section>
      <section className="brand-section">
        <h3>{shimmer("Visual brand")}</h3>
        {field("Brand font", <NativeSelect disabled><NativeSelectOption>Default (Noto Sans)</NativeSelectOption></NativeSelect>)}
      </section>
      <footer className="brand-save-row">
        {shimmer(<Button disabled>Save changes</Button>, "brand-save-button")}
        {shimmer(<Button variant="link" className="px-0 text-[13px]" disabled>Clear preferences</Button>, "brand-reset")}
      </footer>
    </div>
  </div>;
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
  const avoidRef = useRef<HTMLTextAreaElement>(null);
  const colourRefs = useRef<Array<HTMLInputElement | null>>([]);
  const saveOperation = useRef<AbortController | null>(null);
  const refresh = useRef<AbortController | null>(null);
  const profile = { ...draft, ...(phrases.trim() ? { avoidPhrases: phrases.split(/\r?\n/).map(value => value.trim()).filter(Boolean) } : { avoidPhrases: [] }) };
  const dirty = loaded && (!sameBrandProfile(draft, saved) || phrases !== joinPhrases(saved.avoidPhrases));
  const locked = busy || !options?.available;
  const selectedFont = draft.fonts?.[0] === "Noto Sans" ? "" : (draft.fonts?.[0] ?? "");
  const curatedFonts = options?.fonts ?? [];
  const isCurated = Boolean(selectedFont && curatedFonts.includes(selectedFont));
  const paletteColours = draft.colours ?? [];
  const hasSaved = !sameBrandProfile({ ...saved, avoidPhrases: undefined, colours: saved.colours?.length ? saved.colours : undefined }, {}) || joinPhrases(saved.avoidPhrases) !== "";
  const hasDraft = !sameBrandProfile({ ...draft, avoidPhrases: undefined, colours: draft.colours?.length ? draft.colours : undefined }, {}) || phrases !== "";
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
  useUnsavedGuard(dirty, "Leave without saving your brand changes?");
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
  const restoreEmptyPaletteSlot = (index: number) => {
    setDraft(current => {
      if (!current.colours || current.colours[index]?.trim() !== "") return current;
      return { ...current, colours: withPaletteSlot(current.colours, index, paletteSlots[index]!.fallback) };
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
  const maximum = (field: string) => typeof options?.limits[field] === "number" ? options.limits[field] as number : undefined;
  function field(key: "name" | "description" | "audience" | "voice" | "writingExample", label: string, hint?: string, rows = 1) {
    const id = `brand-${key}`;
    const props = { id, value: draft[key] ?? "", maxLength: maximum(key), disabled: locked, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(key, event.target.value), "aria-describedby": hint ? `${id}-hint` : undefined };
    return <Field><FieldLabel htmlFor={id}>{label}</FieldLabel>{key === "name" ? <Input {...props} /> : <Textarea {...props} rows={rows} />}{hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}</Field>;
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
      setColourError("Use 6-digit hex colours such as #111827.");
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
  return <div className="brand-settings">
    <h2 className="sr-only">Brand</h2>
    {loading ? <BrandSettingsSkeleton /> : <>
      {error && <div className="inline-notice" role="alert"><p>{error}</p>{(!loaded || refreshState === "failed") && <Button variant="outline" size="sm" onClick={() => setRetry(value => value + 1)}>Try again</Button>}</div>}
      {loaded && <form onSubmit={event => void submit(event)}>
        <div className="brand-form-body">
        {!options?.available && <p className="inline-notice">{options ? "Active account access is needed to save changes. Your saved preferences are still available." : "Saving is unavailable until brand settings can be checked."} <a className="text-link" href="/usage">View access details</a></p>}
        <section className="brand-section" aria-labelledby="brand-writing-heading">
          <h3 id="brand-writing-heading">Writing preferences</h3>
          {field("audience", "Audience")}
          <div className="brand-style-field">
          {field("voice", "Writing style")}
          <div className="brand-voice-suggestions" aria-label="Writing style suggestions"><span>Try:</span>{voiceSuggestions.map(({ label, value }) => {
            const added = (draft.voice ?? "").includes(value);
            const next = draft.voice?.trim() ? `${draft.voice.trim()}. ${value}` : value;
            return <Button variant="link" className="px-0 text-[13px]" type="button" key={value} data-added={added || undefined} disabled={locked || added || next.length > (maximum("voice") ?? 0)} onClick={() => set("voice", next)}>{added && <Check size={16} strokeWidth={1.5} aria-hidden="true" />}{label}{added && <span className="sr-only"> added</span>}</Button>;
          })}</div>
          </div>
          <LanguageFields language={draft.language ?? ""} spelling={draft.spelling ?? ""} options={options} prefix="brand" compact disabled={locked} onChange={set} />
        </section>
        <section className="brand-section" aria-labelledby="brand-references-heading">
          <h3 id="brand-references-heading">Writing references</h3>
          {field("writingExample", "Writing sample", "Paste a short example of your writing. Only its style will be used.", 5)}
          <Field data-invalid={phraseError ? true : undefined}><FieldLabel htmlFor="brand-avoid">Words or phrases to avoid</FieldLabel><Textarea ref={avoidRef} id="brand-avoid" rows={2} value={phrases} aria-invalid={phraseError ? true : undefined} aria-describedby={`brand-avoid-hint${phraseError ? " brand-avoid-error" : ""}`} disabled={locked} onChange={event => { setPhrases(event.target.value); setNotice(""); setSaveError(""); setPhraseError(""); }} /><FieldDescription id="brand-avoid-hint">One phrase per line</FieldDescription>{phraseError && <FieldError id="brand-avoid-error">{phraseError}</FieldError>}</Field>
        </section>
        <section className="brand-section" aria-labelledby="brand-context-heading">
          <h3 id="brand-context-heading">Brand context</h3>
          {field("name", "Brand or creator name")}{field("description", "What you do", undefined, 2)}
        </section>
        <section className="brand-section" aria-labelledby="brand-visual-heading">
          <h3 id="brand-visual-heading">Visual brand</h3>
          <Field>
            <FieldLabel htmlFor="brand-font">Brand font</FieldLabel>
            <NativeSelect id="brand-font" aria-describedby="brand-font-hint" value={selectedFont} disabled={locked} onChange={event => setFont(event.target.value)}>
              <NativeSelectOption value="">Default (Noto Sans)</NativeSelectOption>
              {selectedFont && !curatedFonts.includes(selectedFont) && <NativeSelectOption value={selectedFont}>{selectedFont} (saved)</NativeSelectOption>}
              {curatedFonts.filter(name => name !== "Noto Sans").map(name => <NativeSelectOption key={name} value={name}>{name}</NativeSelectOption>)}
            </NativeSelect>
            <FieldDescription id="brand-font-hint">Used on short video captions and carousel slides. Non-Latin scripts fall back to Noto Sans automatically.</FieldDescription>
          </Field>
          <fieldset className="group/field m-0 flex min-w-0 w-full flex-col gap-2 border-0 p-0 data-[invalid=true]:text-destructive" data-invalid={colourError ? true : undefined}>
            <legend className="p-0 text-sm leading-5 font-medium text-foreground">Colour palette (60 / 30 / 10)</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {paletteSlots.map(slot => {
                const raw = paletteColours[slot.index] ?? slot.fallback;
                const pickerValue = hexColourPattern.test(raw) ? raw : slot.fallback;
                const invalid = Boolean(colourError && !hexColourPattern.test(raw.trim()));
                const describedBy = `brand-colour-${slot.id}-hint${invalid ? " brand-colour-error" : ""}`;
                return <Field key={slot.id} className="gap-1.5">
                  <FieldLabel htmlFor={`brand-colour-${slot.id}`} className="text-xs font-medium text-foreground">{slot.label}</FieldLabel>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={`${slot.label} colour picker`}
                      value={pickerValue}
                      disabled={locked}
                      onChange={event => setPaletteColour(slot.index, event.target.value)}
                      className="h-11 w-11 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
                    />
                    <Input
                      ref={element => { colourRefs.current[slot.index] = element; }}
                      id={`brand-colour-${slot.id}`}
                      type="text"
                      value={raw}
                      placeholder={slot.fallback}
                      maxLength={16}
                      disabled={locked}
                      aria-invalid={invalid || undefined}
                      aria-describedby={describedBy}
                      onChange={event => setPaletteColour(slot.index, event.target.value)}
                      onBlur={() => restoreEmptyPaletteSlot(slot.index)}
                      className="tabular-nums"
                    />
                  </div>
                  <FieldDescription id={`brand-colour-${slot.id}-hint`} className="text-xs">{slot.hint}</FieldDescription>
                </Field>;
              })}
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <FieldDescription>Applied to carousel slides and short video captions with automatic contrast checks.</FieldDescription>
              {paletteColours.length > 0 && <Button type="button" variant="link" className="h-auto px-0 text-xs" disabled={locked} onClick={clearPalette}>Reset palette</Button>}
            </div>
            {colourError && <FieldError id="brand-colour-error">{colourError}</FieldError>}
          </fieldset>
          {(paletteColours.length > 0 || Boolean(selectedFont)) && (() => {
            const { background: bg, ink, accent } = previewPalette(paletteColours);
            const fontFamily = selectedFont ? `"${selectedFont}", var(--font-sans)` : undefined;
            return <div className="grid gap-2.5 rounded-lg border border-border p-4" style={{ backgroundColor: bg, color: ink, fontFamily }}>
              <div className="flex h-2 overflow-hidden rounded-full border border-white/15">
                <span className="basis-[60%]" style={{ backgroundColor: bg }} />
                <span className="basis-[30%]" style={{ backgroundColor: ink }} />
                <span className="basis-[10%]" style={{ backgroundColor: accent }} />
              </div>
              <p className="m-0 text-base font-bold leading-snug">Your visual brand preview</p>
              <p className="m-0 text-xs font-medium" style={{ color: accent }}>{selectedFont || "Noto Sans"} · {bg.toUpperCase()} / {ink.toUpperCase()} / {accent.toUpperCase()}</p>
            </div>;
          })()}
        </section>
        <footer className="brand-save-row">
          {saveError ? <span id="brand-save-error" role="alert" className="brand-save-error">{saveError}</span> : <span role="status" className="brand-save-notice">{busy ? "" : refreshState === "checking" ? "Checking saved preferences…" : notice || (dirty ? "Unsaved changes" : "")}</span>}
          <Button className="brand-save-button" type="submit" disabled={locked || !dirty || refreshState !== "ready"} aria-busy={busy}>{busy ? "Saving…" : "Save changes"}</Button>
          <Button variant="link" className="brand-reset px-0 text-[13px] text-destructive hover:text-destructive focus-visible:border-destructive focus-visible:ring-destructive/50" type="button" disabled={locked || (!hasSaved && !hasDraft)} onClick={() => { if (window.confirm("Clear your writing and brand details? This won’t change existing content.")) { setDraft({}); setPhrases(""); setSaveError(""); setPhraseError(""); setColourError(""); setNotice(hasSaved ? "Preferences cleared. Save changes to apply." : "Unsaved changes cleared."); } }}>Clear preferences</Button>
        </footer>
        </div>
      </form>}
    </>}
    </div>;
}
