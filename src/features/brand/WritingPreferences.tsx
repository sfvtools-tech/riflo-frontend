import { useId, useState } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { tapArea } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/ui/status-badge";
import { Icon } from "../../shared/ui/Icon";
import { LanguageFields } from "./BrandSettings";
import { writingBrand, type WritingOverrides, type WritingPreferenceDraft } from "./brand-response";
import type { WritingPreferenceOptions } from "../projects/generation-response";

const inherit = "__inherit_saved_preference__";

/** Step 2 collapsible brand voice override with a locked [Saved | Off] switch. */
export function WritingPreferences({ options, disabled, value, onChange, prefix = "creation" }: {
  prefix?: string;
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
  const status = mode === "none" ? "Off" : changed ? "Customized" : "Saved";
  return (
    <section className="writing-preferences border-0 border-b border-solid border-border-soft" aria-label="Writing preferences">
      {/* Narrow sheets move the switch to its own row so the title never truncates. */}
      <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2">
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(current => !current)}
          className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 rounded-sm border-0 bg-transparent p-0 text-left font-[inherit] text-ui font-medium text-ink outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
          <Icon name="sliders" size={14} className="shrink-0 text-muted-foreground" />
          <span>Writing preferences</span>
          <StatusBadge tone={mode === "none" ? "neutral" : "primary"}>{status === "Customized" ? "Customized for this draft" : status}</StatusBadge>
        </button>
        <SegmentedControl label="Writing preferences" className="h-[34px] shrink-0 max-[834px]:h-11 max-[834px]:p-1 max-sm:order-last max-sm:w-full [&>button]:flex-1 [&>button]:px-3.5 [&>button]:text-label" disabled={disabled}
          value={mode === "none" ? "none" : "saved"} onChange={next => onChange({ mode: next, edits })}
          options={[{ value: "saved", label: "Saved" }, { value: "none", label: "Off" }]} />
        {/* Pointer shortcut only: the title button owns aria-expanded and keyboard focus. */}
        <button type="button" tabIndex={-1} aria-hidden="true" aria-label={open ? "Collapse writing preferences" : "Expand writing preferences"} onClick={() => setOpen(current => !current)}
          className={cn("grid size-8 shrink-0 cursor-pointer place-items-center rounded-sm border-0 bg-transparent p-0 text-muted-foreground outline-none hover:bg-subtle", tapArea)}>
          <Icon name={open ? "chevron-up" : "chevron-down"} size={16} />
        </button>
      </div>
      <div id={bodyId} hidden={!open} className="pb-4">
        {mode === "saved" ? (
          <fieldset className="m-0 grid min-w-0 gap-3 border-0 p-0 [&_[data-slot=field-label]]:text-label [&_[data-slot=field-label]]:text-muted-foreground [&_[data-slot=native-select]]:bg-paper" disabled={disabled || !options}>
            <legend className="sr-only">Change preferences for this creation only</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field><FieldLabel htmlFor={`${prefix}-audience`}>Audience</FieldLabel><Input id={`${prefix}-audience`} className="bg-paper dark:bg-paper" value={edits.audience ?? ""} placeholder="Use saved preference" maxLength={options?.limits.audience} onChange={event => set("audience", event.target.value)} /></Field>
              <Field><FieldLabel htmlFor={`${prefix}-voice`}>Writing style</FieldLabel><Input id={`${prefix}-voice`} className="bg-paper dark:bg-paper" value={edits.voice ?? ""} placeholder="Use saved preference" maxLength={options?.limits.voice} onChange={event => set("voice", event.target.value)} /></Field>
            </div>
            <LanguageFields prefix={prefix} compact language={edits.language ?? inherit} spelling={edits.spelling ?? inherit} inheritValue={inherit} options={options} onChange={set} />
            <p className="m-0 flex flex-wrap items-center justify-between gap-2 text-caption font-medium text-text-subtle">
              <span>Applies to this draft only. Switch to Off to write purely from the video (carousel visuals stay on).</span>
              <a className={cn("inline-flex items-center gap-1 font-medium whitespace-nowrap text-primary", tapArea)} href="/settings/brand">Brand settings<Icon name="external" size={12} /></a>
            </p>
          </fieldset>
        ) : (
          <p className="m-0 text-label text-muted-foreground">Brand voice bypassed for this draft. Output will follow the source video tone only.</p>
        )}
      </div>
    </section>
  );
}
