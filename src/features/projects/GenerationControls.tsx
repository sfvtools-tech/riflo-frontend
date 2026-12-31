import { ChevronDown } from "lucide-react";
import { Button, tapArea } from '@/components/ui/button';
import { Field, FieldLabel, FieldDescription } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formats, type Format, type Selection, type SuggestedMoment } from './generation-response';
import { useState, type ReactNode } from 'react';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { ToggleSwitch } from '@/components/ui/toggle-switch';
import { cn } from '@/lib/utils';
import { Icon } from '../../shared/ui/Icon';
import { defaultMinVideoWindowSeconds, formatExactTimestamp, formatTimestamp, resolvedFields, withAuto, type ControlErrorField, type ControlsAvailability, type ControlsOptions, type ControlValue, type GenerationDefaults, type GenerationControls, type SourceDraft } from './generation-controls';
const labels: Record<string, string> = { length: 'Length', mode: 'X format', maxPosts: 'Maximum posts', numbering: 'Numbering', density: 'Slide density', theme: 'Slide theme', duration: 'Target duration', editing: 'Editing', captions: 'Speech captions' };
const isThreadField = (key: string) => key === 'maxPosts' || key === 'numbering';
/** X Max posts / Numbering only apply to an available thread. */
const hiddenThreadField = (format: Format, key: string, mode: ControlValue | undefined, threadAvailable?: boolean) =>
  format === 'x_posts' && isThreadField(key) && (mode !== 'thread' || threadAvailable === false);
const savedLabels: Record<string, string> = { ...labels, mode: 'Format', maxPosts: 'Max posts' };
/** Generation defaults keep option values short: "Up to 5" rather than "Up to 5 posts". */
export const savedLabel = (value: ControlValue, key?: string) =>
  key === 'maxPosts' && typeof value === 'number' ? `Up to ${value}` : controlLabel(value, key);
export function controlLabel(value: ControlValue, key?: string): string {
  if (value === null) return 'Auto';
  if (key === 'duration' && typeof value === 'number') return `${value}s`;
  if (key === 'maxPosts' && typeof value === 'number') return `Up to ${value} posts`;
  if (typeof value === 'boolean') return value ? 'On' : 'Off';
  if (typeof value === 'number') return String(value);
  return ({ auto: 'Auto', single: 'Single post', thread: 'Thread', continuous: 'One continuous clip', include: 'Include (1/5)', exclude: 'Exclude' } as Record<string, string>)[value] ?? value.charAt(0).toUpperCase() + value.slice(1);
}
export function FormatFields({
  format, options, value, onChange, prefix, disabled, saved = false,
}: {
  format: Format;
  options: ControlsOptions & { defaults?: GenerationDefaults; threadAvailable?: boolean };
  value: GenerationDefaults;
  onChange: (value: GenerationDefaults) => void;
  prefix: string;
  disabled?: boolean;
  saved?: boolean;
}) {
  const fields = value[format];
  const resolved = resolvedFields(format, {
    builtins: options.builtins,
    defaults: options.defaults ?? {},
  }, value);
  const label = saved ? savedLabel : controlLabel;
  return <div className={saved ? 'grid grid-cols-1 items-start gap-2 sm:grid-cols-3 md:gap-3' : 'grid items-start gap-4 sm:grid-cols-2'}>
    {Object.entries(options.choices[format]).map(([key, choices]) => {
      if (!choices.length || hiddenThreadField(format, key, resolved.mode, options.threadAvailable)) {
        return null;
      }
      const inherited = resolvedFields(format, { builtins: options.builtins, defaults: options.defaults ?? {} })[key];
      const id = `${prefix}-${format}-${key}`;
      const missingThreadPreference = !saved && format === 'x_posts'
        && isThreadField(key)
        && resolved[key] === undefined;
      const threadUnavailable = key === 'mode' && options.threadAvailable === false;
      const lengthHint = !saved && key === 'length';
      return <Field key={key} className={cn(saved && 'min-w-0 gap-1.5')}>
        <FieldLabel htmlFor={id} className={cn(saved && 'text-label font-normal text-muted-foreground max-md:text-caption max-md:text-text-subtle')}>{(saved ? savedLabels : labels)[key] ?? key}</FieldLabel>
        <NativeSelect
          id={id}
          disabled={disabled}
          className={cn(saved && 'h-9 border-border bg-surface text-ui shadow-none min-[601px]:text-ui dark:bg-surface max-md:h-11 max-md:pr-7 max-md:pl-2.5 max-md:text-base md:rounded-sm')}
          aria-describedby={missingThreadPreference || threadUnavailable || lengthHint ? `${id}-hint` : undefined}
          value={fields?.[key] === undefined ? '' : String(fields[key])}
          onChange={event => {
            const next = { ...fields };
            if (!event.target.value) {
              delete next[key];
            } else {
              next[key] = withAuto(format, key, choices).find(choice => String(choice) === event.target.value)!;
            }
            if (!saved && format === 'x_posts' && key === 'mode') {
              const nextMode = next.mode ?? options.defaults?.x_posts?.mode ?? options.builtins.x_posts?.mode;
              if (nextMode !== 'thread') {
                delete next.maxPosts;
                delete next.numbering;
              }
            }
            const result = { ...value };
            if (Object.keys(next).length) {
              Object.assign(result, { [format]: next });
            } else {
              delete result[format];
            }
            onChange(result);
          }}
        >
          <NativeSelectOption value="">
            {saved
              ? (options.builtins[format]?.[key] === undefined
                ? 'Not set'
                : `Default (${label(options.builtins[format]![key] as ControlValue, key)})`)
              : inherited === undefined
                ? 'Choose...'
                : label(inherited, key)}
          </NativeSelectOption>
          {withAuto(format, key, choices).map(choice => <NativeSelectOption
            key={String(choice)}
            value={String(choice)}
            disabled={key === 'mode' && choice === 'thread' && options.threadAvailable === false}
          >
            {label(choice, key)}
          </NativeSelectOption>)}
        </NativeSelect>
        {threadUnavailable && <FieldDescription id={`${id}-hint`}>
          Threads are unavailable for this account. Choose Single post.
        </FieldDescription>}
        {missingThreadPreference && <FieldDescription id={`${id}-hint`}>
          Choose before creating a thread
        </FieldDescription>}
        {lengthHint && <FieldDescription id={`${id}-hint`}>
          Approximate target, results can be shorter
        </FieldDescription>}
      </Field>;
    })}
  </div>;
}
const descriptions: Record<string, string> = {
  density: 'How much copy sits on each slide',
  theme: 'Auto follows your saved brand appearance',
  captions: 'Burned-in captions synced to spoken audio',
  length: 'Approximate target, results can be shorter',
  maxPosts: 'Reserved up to this count. Billed only for delivered posts',
};
const focusPlaceholders: Record<Format, string> = {
  x_posts: 'e.g. The pricing tier change that lifted Q4 retention',
  linkedin_posts: 'e.g. Why we simplified our pricing tiers in Q4',
  blogs: 'e.g. Turning one founder walkthrough into a weekly editorial essay',
  newsletters: 'e.g. Key retention takeaways from Q4 for weekly subscribers',
  carousels: 'e.g. Turn our 3 pricing tier shifts into a step-by-step deck',
  short_videos: 'e.g. The moment we explain the pricing change',
};
const creationLabels: Record<string, string> = { ...labels, mode: 'Style' };
// Figma 30px --paper field on desktop; touch widths keep 44px and 16px mobile text.
const compactField = 'h-11 bg-paper dark:bg-paper min-[835px]:h-[30px] min-[835px]:rounded-sm min-[835px]:py-0 min-[835px]:text-label';
// Figma ranges read 01:30-06:45: pad a single-digit leading segment.
const clock = (seconds: number) => formatTimestamp(seconds).replace(/^\d:/, '0$&');
const rangeLabel = (start: number, end: number) => `${clock(start)}-${clock(end)}`;

/** One row of Step 2: label (and hint) on the left, the control on the right. */
/** Wide controls stack under a 12px label at <=420px; switches always stay on the right. */
function ControlRow({ id, label, hint, children, inline = false }: { id: string; label: string; hint?: string; children: ReactNode; inline?: boolean }) {
  return <div className={cn('flex items-center justify-between gap-x-4 gap-y-2 border-0 border-b border-solid border-border-soft py-2.5', !inline && 'max-[420px]:flex-col max-[420px]:items-stretch')}>
    <div className="min-w-0">
      <p id={`${id}-label`} className={cn('m-0 text-ui font-medium text-ink', !inline && 'max-[420px]:text-label max-[420px]:text-muted-foreground')}>{label}</p>
      {hint && <p id={`${id}-hint`} className="m-0 mt-0.5 text-label text-text-subtle">{hint}</p>}
    </div>
    {children}
  </div>;
}

/** Disclosure row with a right-aligned summary value. */
function DisclosureRow({ label, value, open, onToggle, children }: { label: string; value: string; open: boolean; onToggle: (open: boolean) => void; children: ReactNode }) {
  return <details className="group border-0 border-b border-solid border-border-soft" open={open} onToggle={event => onToggle(event.currentTarget.open)}>
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-2 text-ui font-medium text-ink [&::-webkit-details-marker]:hidden">
      <span className="shrink-0">{label}</span>
      <span className="flex min-w-0 items-center gap-2 text-label font-normal text-muted-foreground transition-colors duration-[var(--motion-control-t)] ease-[var(--ease-hover)] group-open:font-mono group-open:text-primary [details:not([open])>summary:hover>&]:text-ink"><span className="truncate">{value}</span><ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 transition-transform duration-[var(--motion-content-t)] ease-[var(--ease-in-out)] group-open:rotate-180" /></span>
    </summary>
    <div className="pb-4">{children}</div>
  </details>;
}

export function CreationOptions({format, options, value, onChange, source, onSourceChange, moments, disabled, duration = null, error = null}: {
  format:Format; options:ControlsAvailability; value:GenerationDefaults; onChange:(v:GenerationDefaults)=>void;
  source:SourceDraft; onSourceChange:(v:SourceDraft)=>void; moments?: readonly SuggestedMoment[]; disabled:boolean; duration?: number | null;
  /** A field error from buildControls, shown inline under that field. */
  error?: { message: string; field?: ControlErrorField } | null;
}) {
  const focusError = error?.field === 'focus' ? error.message : '';
  const windowError = error?.field === 'window' ? error.message : '';
  const prefilled = !!(source.start || source.end);
  const prefill = source.exactStart !== undefined && source.exactEnd !== undefined ? `${source.exactStart}-${source.exactEnd}` : '';
  // Explicit state so clearing both times while editing never collapses the panel;
  // a new format or a fresh moment/clip prefill opens it.
  const [windowOpen, setWindowOpen] = useState(prefilled);
  const [seen, setSeen] = useState({ format, prefill });
  if (seen.format !== format || seen.prefill !== prefill) {
    setSeen({ format, prefill });
    if (seen.format !== format || prefill) setWindowOpen(prefilled && format !== 'short_videos');
  }
  const resolved = resolvedFields(format, options, value);
  const clip = format === 'short_videos';
  const activeMoment = clip && moments?.length
    ? moments.find(moment => source.start === formatExactTimestamp(moment.startSeconds) && source.end === formatExactTimestamp(moment.endSeconds)) ?? null
    : null;
  function setField(key: string, next: ControlValue | undefined) {
    const fields = { ...value[format] };
    if (next === undefined) delete fields[key];
    else fields[key] = next;
    if (format === 'x_posts' && key === 'mode') {
      const nextMode = fields.mode ?? options.defaults?.x_posts?.mode ?? options.builtins.x_posts?.mode;
      if (nextMode !== 'thread') { delete fields.maxPosts; delete fields.numbering; }
    }
    const result = { ...value };
    if (Object.keys(fields).length) Object.assign(result, { [format]: fields });
    else delete result[format];
    onChange(result);
  }
  // Figma order: Style, then thread Maximum posts and Numbering; everything else keeps backend order.
  const rank = (key: string) => ['mode', 'maxPosts', 'numbering'].indexOf(key) >>> 0;
  const fields = Object.entries(options.choices[format]).sort(([a], [b]) => rank(a) - rank(b)).filter(([key, choices]) =>
    choices.length && !hiddenThreadField(format, key, resolved.mode, options.threadAvailable));
  const rows = fields.map(([key, listed]) => {
    const choices = withAuto(format, key, listed);
    const id = `creation-${format}-${key}`;
    const label = creationLabels[key] ?? key;
    const current = resolved[key];
    const inherited = resolvedFields(format, options)[key];
    const threadUnavailable = key === 'mode' && options.threadAvailable === false;
    const missing = format === 'x_posts' && isThreadField(key) && current === undefined;
    const hint = threadUnavailable ? 'Threads are unavailable for this account. Choose Single post.' : missing ? 'Choose before creating a thread' : descriptions[key];
    if (choices.every(choice => typeof choice === 'boolean')) {
      // Speech captions default on unless saved or built-in defaults say otherwise.
      const checked = current === undefined ? choices.includes(true) : current === true;
      return <ControlRow key={key} id={id} label={label} hint={hint} inline>
        <ToggleSwitch id={id} aria-labelledby={`${id}-label`} aria-describedby={hint ? `${id}-hint` : undefined} checked={checked} disabled={disabled} onCheckedChange={next => setField(key, next)} />
      </ControlRow>;
    }
    // Short string choices are always segmented (none selected until chosen), so the control never morphs on first click.
    const segmented = !threadUnavailable && choices.length <= 4 && choices.every(choice => typeof choice === 'string');
    return <ControlRow key={key} id={id} label={label} hint={hint}>
      {segmented ? <SegmentedControl label={label} className="h-[34px] shrink-0 max-[834px]:h-11 max-[834px]:p-1 max-[420px]:w-full [&>button]:flex-1 [&>button]:text-label" disabled={disabled}
          value={current === undefined ? '' : String(current)} onChange={next => setField(key, choices.find(choice => String(choice) === next))}
          options={choices.map(choice => ({ value: String(choice), label: controlLabel(choice, key) }))} />
        : <div className="w-auto min-w-36 shrink-0"><NativeSelect id={id} className={cn(compactField, 'font-medium')} aria-labelledby={`${id}-label`} aria-describedby={hint ? `${id}-hint` : undefined} disabled={disabled}
          value={value[format]?.[key] === undefined ? '' : String(value[format]![key])}
          onChange={event => setField(key, event.target.value ? choices.find(choice => String(choice) === event.target.value) : undefined)}>
          {/* The empty option names the inherited default, so that choice is not listed twice. */}
          <NativeSelectOption value="">{inherited === undefined ? 'Choose' : controlLabel(inherited, key)}</NativeSelectOption>
          {choices.filter(choice => choice !== inherited).map(choice => <NativeSelectOption key={String(choice)} value={String(choice)} disabled={key === 'mode' && choice === 'thread' && options.threadAvailable === false}>{controlLabel(choice, key)}</NativeSelectOption>)}
        </NativeSelect></div>}
    </ControlRow>;
  });
  const windowValue = activeMoment ? `Using selected moment (${rangeLabel(activeMoment.startSeconds, activeMoment.endSeconds)})`
    : source.start || source.end ? `${source.start || '?'}-${source.end || '?'}`
    : `Full video${duration ? ` (${clock(duration)})` : ''}`;
  const focusField = <Field>
    <FieldLabel htmlFor={`focus-${format}`} className="text-ui">Focus <span className="font-normal text-muted-foreground">Optional</span></FieldLabel>
    <Textarea id={`focus-${format}`} value={source.focus} maxLength={options.focusMaxCharacters} disabled={disabled} rows={2} className="min-h-[68px] rounded-sm bg-paper dark:bg-paper min-[601px]:text-ui"
      placeholder={focusPlaceholders[format]} aria-invalid={!!focusError || undefined} aria-describedby={focusError ? `focus-${format}-error` : undefined}
      onChange={e => onSourceChange({ ...source, focus: e.target.value })} />
    {focusError && <p id={`focus-${format}-error`} role="alert" className="m-0 text-label text-destructive">{focusError}</p>}
  </Field>;
  const windowFields = <fieldset disabled={disabled} className="grid min-w-0 gap-3 border-0 p-0">
    <legend className="sr-only">Source window (optional)</legend>
    <div className="grid grid-cols-2 gap-3">
      {(['start', 'end'] as const).map(key => <Field key={key}>
        <FieldLabel htmlFor={`${format}-${key}`} className="text-label font-normal text-muted-foreground">{key === 'start' ? 'Start' : 'End'} time</FieldLabel>
        <Input id={`${format}-${key}`} type="text" placeholder={key === 'start' ? '0:00' : '1:30'} value={source[key]} className={cn(compactField, 'min-[835px]:h-8')}
          aria-invalid={!!windowError || undefined} aria-describedby={[duration !== null && `${format}-window-hint`, windowError && `${format}-window-error`].filter(Boolean).join(' ') || undefined}
          onChange={e => onSourceChange({ ...source, [key]: e.target.value, [key === 'start' ? 'exactStart' : 'exactEnd']: undefined })} />
      </Field>)}
    </div>
    {duration !== null && <FieldDescription id={`${format}-window-hint`} className="-mt-1">
      Video length {clock(duration)}{clip && ` · Clips need at least ${options.minVideoWindowSeconds ?? defaultMinVideoWindowSeconds}s`}
    </FieldDescription>}
    {windowError && <p id={`${format}-window-error`} role="alert" className="m-0 text-label text-destructive">{windowError}</p>}
  </fieldset>;
  return <div className="generation-options flex min-w-0 flex-col">
    {clip && moments && moments.length > 0 && <section className="grid gap-2 pb-4" aria-labelledby="suggested-moments-heading">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h3 id="suggested-moments-heading" className="m-0 font-sans text-ui font-medium tracking-normal text-ink">
          Suggested moments <span className="font-normal text-text-subtle">Optional</span>
        </h3>
        {(activeMoment || source.start || source.end) && <Button className={cn('h-auto px-0 text-label font-medium text-primary md:text-ink hover:bg-transparent hover:underline', tapArea)} type="button" variant="ghost" size="sm" disabled={disabled}
          onClick={() => onSourceChange({ focus: activeMoment && source.focus === activeMoment.title ? '' : source.focus, start: '', end: '' })}>Use full video</Button>}
      </div>
      <div className="grid gap-2">
        {moments.map(moment => {
          const start = formatExactTimestamp(moment.startSeconds);
          const end = formatExactTimestamp(moment.endSeconds);
          const selected = activeMoment?.id === moment.id;
          return <button key={moment.id} type="button" disabled={disabled} aria-pressed={selected}
            className={cn('relative grid w-full cursor-pointer gap-1 rounded-md border border-solid px-3.5 py-3 text-left font-[inherit] transition-[background-color,border-color,box-shadow,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 motion-safe:not-disabled:active:scale-[0.99]',
              // The extra 0.5px of the 1.5px selected border is an inset shadow, so selecting cross-fades without nudging the text.
              selected ? 'border-primary bg-primary-tint shadow-[inset_0_0_0_0.5px_var(--primary)]' : 'border-border-soft bg-surface hover:border-border-hover hover:bg-surface-hover')}
            onClick={() => onSourceChange(selected ? { focus: source.focus === moment.title ? '' : source.focus, start: '', end: '' } : { focus: moment.title, start, end, exactStart: moment.startSeconds, exactEnd: moment.endSeconds })}>
            <span className="flex items-baseline justify-between gap-3 max-sm:flex-col max-sm:gap-0.5">
              <strong className="text-ui font-medium text-ink">{moment.title}</strong>
              <span className={cn('shrink-0 font-mono text-mono tabular-nums', selected ? 'text-primary' : 'font-medium text-text-subtle')}>{rangeLabel(moment.startSeconds, moment.endSeconds)} · {Math.round(moment.endSeconds - moment.startSeconds)}s</span>
            </span>
            {moment.summary && <span className="text-label text-muted-foreground max-sm:hidden">{moment.summary}</span>}
            <Icon name="circle-check" size={16} className={cn('absolute top-2.5 right-3 text-primary transition-[opacity,scale] duration-[var(--motion-control-t)] ease-[var(--ease-out)] sm:hidden', selected ? 'opacity-100' : 'scale-75 opacity-0')} />
          </button>;
        })}
      </div>
    </section>}
    {rows}
    {clip ? <DisclosureRow label="Customize focus & clip window" value={windowValue} open={windowOpen || !!error?.field} onToggle={setWindowOpen}>
      <div className="grid gap-4">{focusField}{windowFields}</div>
    </DisclosureRow> : <>
      <div className="border-0 border-b border-solid border-border-soft py-3">{focusField}</div>
      <DisclosureRow label="Source range" value={windowValue} open={windowOpen || !!windowError} onToggle={setWindowOpen}>{windowFields}</DisclosureRow>
    </>}
  </div>;
}



export function CreationControlsSummary({ controls, selection }: {
  controls: GenerationControls; selection?: Selection;
}) {
  return <section className="my-5 border-y border-border py-4 text-sm" aria-label="Pending creation settings">
    <h3 className="mb-2 font-sans text-sm font-medium tracking-normal">Pending request settings</h3>
    <ul className="m-0 grid list-none gap-2 p-0 text-muted-foreground">
      {formats.filter(([format]) => controls.formats?.[format] || selection?.[format]).map(([format, name]) => {
        const summary = Object.entries(controls.formats?.[format] ?? {})
          .map(([key, value]) => `${labels[key] ?? key}: ${controlLabel(value, key)} (this creation)`)
          .join(' · ');
        return <li key={format}><strong className="font-medium text-foreground">{name}: </strong>{summary || 'Saved or built-in defaults'}</li>;
      })}
    </ul>
    {controls.focus && <p className="mt-2 break-words text-muted-foreground">Focus: {controls.focus}</p>}
    <p className="mt-2 text-muted-foreground">
      {controls.sourceWindow ? `Source: ${formatTimestamp(controls.sourceWindow.startSeconds)}-${formatTimestamp(controls.sourceWindow.endSeconds)}.` : 'Source: full eligible source.'}
      {' Unchanged controls inherit the defaults resolved when this request is accepted.'}
    </p>
  </section>;
}
