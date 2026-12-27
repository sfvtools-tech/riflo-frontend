import { useId, useState } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { tapArea } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Icon } from "../../shared/ui/Icon";
import { LanguageFields } from "./BrandSettings";
import { writingBrand, type BrandProfile, type WritingOverrides, type WritingPreferenceDraft } from "./brand-response";
import type { WritingPreferenceOptions } from "../projects/generation-response";

const inherit = "__inherit_saved_preference__";

/** Step 2 collapsible brand voice override; the [Saved | Off] switch lives inside the expanded section. */
export function WritingPreferences({ options, disabled, value, onChange, prefix = "creation", saved = null }: {
  prefix?: string;
  /** Cached saved brand profile (never fetched here) for the summary and inherit labels. */
  saved?: BrandProfile | null;
  options: WritingPreferenceOptions | null;
  disabled: boolean;
  value: WritingPreferenceDraft;
  onChange: (value: WritingPreferenceDraft) => void;
}) {
  const { mode, edits } = value;
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const set = (field: keyof WritingOverrides, nextValue: string) => {
    const nextEdits = { ...edits };
    if (nextValue === inherit) delete nextEdits[field];
    else nextEdits[field] = nextValue;
    onChange({ mode, edits: nextEdits });
  };
  const changed = !!writingBrand(mode, edits);
  const summary = mode === "none" ? "Off" : changed ? "Customized for this draft"
    : saved?.language ? `Saved brand voice · ${saved.language}` : "Saved brand voice";
  return (
    <section className="writing-preferences border-0 border-b border-solid border-border-soft" aria-label="Writing preferences">
      {/* Plain disclosure row, matching Source range: label left, summary and chevron right. */}
      <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(current => !current)}
        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-4 rounded-sm border-0 bg-transparent p-0 py-2 text-left font-[inherit] text-ui font-medium text-ink outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
        <span className="shrink-0">Writing preferences</span>
        <span className={cn("flex min-w-0 items-center gap-2 text-label font-normal", open ? "text-primary" : "text-muted-foreground")}>
          <span className="truncate">{summary}</span>
          <Icon name="chevron-down" size={16} className={cn("shrink-0 transition-transform duration-[var(--motion-control)]", open && "rotate-180")} />
        </span>
      </button>
      <div id={bodyId} hidden={!open} className="grid gap-3 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {changed && <span className="text-label font-medium text-primary">Customized for this draft</span>}
          <SegmentedControl label="Writing preferences" className="ml-auto h-[34px] shrink-0 max-[834px]:h-11 max-[834px]:p-1 max-sm:w-full [&>button]:flex-1 [&>button]:px-3.5 [&>button]:text-label" disabled={disabled}
            value={mode === "none" ? "none" : "saved"} onChange={next => onChange({ mode: next, edits })}
            options={[{ value: "saved", label: "Saved" }, { value: "none", label: "Off" }]} />
        </div>
        {mode === "saved" ? (
          <fieldset className="m-0 grid min-w-0 gap-3 border-0 p-0 [&_[data-slot=field-label]]:text-label [&_[data-slot=field-label]]:text-muted-foreground [&_[data-slot=native-select]]:bg-paper" disabled={disabled || !options}>
            <legend className="sr-only">Change preferences for this creation only</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field><FieldLabel htmlFor={`${prefix}-audience`}>Audience</FieldLabel><Input id={`${prefix}-audience`} className="bg-paper dark:bg-paper" value={edits.audience ?? ""} placeholder="Use saved preference" maxLength={options?.limits.audience} onChange={event => set("audience", event.target.value)} /></Field>
              <Field><FieldLabel htmlFor={`${prefix}-voice`}>Writing style</FieldLabel><Input id={`${prefix}-voice`} className="bg-paper dark:bg-paper" value={edits.voice ?? ""} placeholder="Use saved preference" maxLength={options?.limits.voice} onChange={event => set("voice", event.target.value)} /></Field>
            </div>
            <LanguageFields prefix={prefix} saved={saved} compact language={edits.language ?? inherit} spelling={edits.spelling ?? inherit} inheritValue={inherit} options={options} onChange={set} />
            <p className="m-0 flex flex-wrap items-center justify-between gap-2 text-caption font-medium text-text-subtle">
              <span>Applies to this draft only. Switch to Off to write purely from the video (carousel visuals stay on)</span>
              <a className={cn("inline-flex items-center gap-1 font-medium whitespace-nowrap text-primary", tapArea)} href="/settings/brand">Brand settings<Icon name="external" size={12} /></a>
            </p>
          </fieldset>
        ) : (
          <p className="m-0 text-label text-muted-foreground">Turn off to write this draft in a neutral style without your Brand voice or avoid-list.</p>
        )}
      </div>
    </section>
  );
}
