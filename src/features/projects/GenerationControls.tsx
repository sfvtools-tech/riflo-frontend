import { ChevronDown } from "lucide-react";
import { Button } from '@/components/ui/button';
import { Field, FieldLabel, FieldDescription } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { formats, type Format, type Selection, type SuggestedMoment } from './generation-response';
import { useState } from 'react';
import { defaultMinVideoWindowSeconds, formatExactTimestamp, formatTimestamp, resolvedFields, type ControlsAvailability, type ControlsOptions, type GenerationDefaults, type GenerationControls, type SourceDraft } from './generation-controls';
const labels: Record<string, string> = { length: 'Length', mode: 'X format', maxPosts: 'Maximum posts', numbering: 'Numbering', density: 'Slide density', theme: 'Slide theme', duration: 'Target duration', editing: 'Editing', captions: 'Speech captions' };
const isThreadField = (key: string) => key === 'maxPosts' || key === 'numbering';
function controlLabel(value: string | number | boolean, key?: string): string {
  if (key === 'duration' && typeof value === 'number') return `About ${value} seconds`;
  if (key === 'maxPosts' && typeof value === 'number') return `Up to ${value} posts`;
  if (typeof value === 'boolean') return value ? 'On' : 'Off';
  if (typeof value === 'number') return String(value);
  return ({ auto: 'Auto', single: 'Single post', thread: 'Thread', continuous: 'One continuous clip', include: 'Include', exclude: 'Exclude' } as Record<string, string>)[value] ?? value.charAt(0).toUpperCase() + value.slice(1);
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
  return <div className="grid items-start gap-4 sm:grid-cols-2">
    {Object.entries(options.choices[format]).map(([key, choices]) => {
      if (
        !choices.length ||
        (!saved && format === 'x_posts' && isThreadField(key) && resolved.mode !== 'thread')
      ) {
        return null;
      }
      const inherited = options.defaults?.[format]?.[key] ?? options.builtins[format]?.[key];
      const id = `${prefix}-${format}-${key}`;
      const missingThreadPreference = format === 'x_posts'
        && isThreadField(key)
        && resolved[key] === undefined;
      const threadUnavailable = key === 'mode' && options.threadAvailable === false;
      return <Field key={key}>
        <FieldLabel htmlFor={id}>{labels[key] ?? key}</FieldLabel>
        <NativeSelect
          id={id}
          disabled={disabled}
          aria-describedby={missingThreadPreference || threadUnavailable || key === 'length' ? `${id}-hint` : undefined}
          value={fields?.[key] === undefined ? '' : String(fields[key])}
          onChange={event => {
            const next = { ...fields };
            if (!event.target.value) {
              delete next[key];
            } else {
              next[key] = choices.find(choice => String(choice) === event.target.value)!;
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
                : 'Use built-in default')
              : inherited === undefined
                ? 'Choose…'
                : controlLabel(inherited, key)}
          </NativeSelectOption>
          {choices.map(choice => <NativeSelectOption
            key={String(choice)}
            value={String(choice)}
            disabled={key === 'mode' && choice === 'thread' && options.threadAvailable === false}
          >
            {controlLabel(choice, key)}
          </NativeSelectOption>)}
        </NativeSelect>
        {threadUnavailable && <FieldDescription id={`${id}-hint`}>
          Threads are unavailable for this account. Choose Single post.
        </FieldDescription>}
        {missingThreadPreference && <FieldDescription id={`${id}-hint`}>
          Choose before creating a thread
        </FieldDescription>}
        {key === 'length' && <FieldDescription id={`${id}-hint`}>
          Approximate target, results can be shorter
        </FieldDescription>}
      </Field>;
    })}
  </div>;
}
export function CreationOptions({format, options, value, onChange, source, onSourceChange, moments, disabled}: {
  format:Format; options:ControlsAvailability; value:GenerationDefaults; onChange:(v:GenerationDefaults)=>void;
  source:SourceDraft; onSourceChange:(v:SourceDraft)=>void; moments?: readonly SuggestedMoment[]; disabled:boolean;
}) {
  const prefilled = !!(source.start || source.end);
  const prefill = source.exactStart !== undefined && source.exactEnd !== undefined ? `${source.exactStart}-${source.exactEnd}` : '';
  // Explicit state so clearing both times while editing never collapses the panel;
  // a new format or a fresh moment/clip prefill opens it.
  const [windowOpen, setWindowOpen] = useState(prefilled);
  const [seen, setSeen] = useState({ format, prefill });
  if (seen.format !== format || seen.prefill !== prefill) {
    setSeen({ format, prefill });
    if (seen.format !== format || prefill) setWindowOpen(prefilled);
  }
  const resolved = resolvedFields(format, options, value);
  const minVideoWindowSeconds = options.minVideoWindowSeconds ?? defaultMinVideoWindowSeconds;
  const activeMoment = format === 'short_videos' && moments?.length
    ? moments.find(moment => source.start === formatExactTimestamp(moment.startSeconds) && source.end === formatExactTimestamp(moment.endSeconds)) ?? null
    : null;
  return <div className="generation-options grid gap-5">
    <section className="generation-format-settings" aria-labelledby={`format-settings-${format}`}>
    <div className="generation-settings-heading">
      <h3 id={`format-settings-${format}`}>Format settings</h3>
      <Button className="generation-reset h-auto px-0 text-xs font-normal text-muted-foreground hover:bg-transparent hover:text-foreground" type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => {
        const next = { ...value };
        delete next[format];
        onChange(next);
        onSourceChange({ focus: '', start: '', end: '' });
      }}>Reset to defaults</Button>
    </div>
    <FormatFields
      format={format}
      options={options}
      value={value}
      onChange={onChange}
      prefix="creation"
      disabled={disabled}
    />
    <details className="creation-disclosure generation-defaults-note text-xs text-muted-foreground">
      <summary><span>About these defaults</span><ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" /></summary>
      <p className="mb-3 leading-relaxed">
        {Object.entries(resolved)
          .filter(([key]) => !isThreadField(key) || resolved.mode === 'thread')
          .map(([key, v]) => `${labels[key] ?? key}: ${controlLabel(v, key)} (${Object.hasOwn(value[format] ?? {}, key) ? 'this creation' : Object.hasOwn(options.defaults[format] ?? {}, key) ? 'saved' : 'default'})`)
          .join(' · ')}
      </p>
      <a className="text-primary underline underline-offset-4" href="/settings">Manage generation defaults</a>
    </details>
    </section>
    {format === 'short_videos' && moments && moments.length > 0 && <section className="grid gap-2.5" aria-labelledby="suggested-moments-heading">
      <div className="flex items-baseline justify-between gap-2">
        <h3 id="suggested-moments-heading" className="m-0 font-sans text-sm font-medium tracking-normal text-foreground">
          Suggested moments <span className="font-normal text-muted-foreground">Optional</span>
        </h3>
        {activeMoment && <Button className="h-auto px-0 text-xs font-normal text-muted-foreground hover:bg-transparent hover:text-foreground" type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onSourceChange({ focus: source.focus === activeMoment.title ? '' : source.focus, start: '', end: '' })}>Use full source</Button>}
      </div>
      <div className="grid gap-2">
        {moments.map(moment => {
          const start = formatExactTimestamp(moment.startSeconds);
          const end = formatExactTimestamp(moment.endSeconds);
          const rangeLabel = `${formatTimestamp(moment.startSeconds)}–${formatTimestamp(moment.endSeconds)}`;
          const selected = activeMoment?.id === moment.id;
          return <button
            key={moment.id}
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            className={`grid w-full cursor-pointer gap-1 rounded-lg border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 ${selected ? 'border-primary bg-accent/60' : 'border-border bg-background hover:bg-muted/60'}`}
            onClick={() => onSourceChange(selected ? { focus: source.focus === moment.title ? '' : source.focus, start: '', end: '' } : { focus: moment.title, start, end, exactStart: moment.startSeconds, exactEnd: moment.endSeconds })}
          >
            <span className="flex items-baseline justify-between gap-3">
              <strong className="text-sm font-medium text-foreground">{moment.title}</strong>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{rangeLabel} · {Math.round(moment.endSeconds - moment.startSeconds)}s</span>
            </span>
            <span className="text-xs leading-relaxed text-muted-foreground">{moment.summary}</span>
          </button>;
        })}
      </div>
    </section>}
    <Field>
      <FieldLabel htmlFor={`focus-${format}`}>Focus <span className="font-normal text-muted-foreground">Optional</span></FieldLabel>
      <Textarea
        id={`focus-${format}`}
        value={source.focus}
        maxLength={options.focusMaxCharacters}
        disabled={disabled}
        rows={2}
        placeholder="e.g. The advice on finding your first customers"
        onChange={e => onSourceChange({ ...source, focus: e.target.value })}
      />
    </Field>
    <details key={format} className="creation-disclosure border-b border-border" open={windowOpen} onToggle={event => setWindowOpen(event.currentTarget.open)}>
      <summary>
        <span>Use part of the source<small className="tabular-nums">{source.start || source.end ? `${source.start || '…'}–${source.end || '…'}` : 'Full source'}</small></span>
        <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
      </summary>
      <fieldset disabled={disabled} className="grid min-w-0 gap-3 border-0 p-0 pt-3">
        <legend className="sr-only">Source window (optional)</legend>
        <div className="grid grid-cols-2 gap-3">
          {(['start', 'end'] as const).map(key => <Field key={key}>
            <FieldLabel htmlFor={`${format}-${key}`}>{key === 'start' ? 'Start' : 'End'} time</FieldLabel>
            <Input
              id={`${format}-${key}`}
              type="text"
              placeholder={key === 'start' ? '0:00' : '1:30'}
              value={source[key]}
              onChange={e => onSourceChange({ ...source, [key]: e.target.value, [key === 'start' ? 'exactStart' : 'exactEnd']: undefined })}
              aria-describedby={`${format}-window-hint`}
            />
          </Field>)}
        </div>
        <FieldDescription id={`${format}-window-hint`}>
          Enter both times as mm:ss (e.g. 1:30) or seconds, or leave both empty to use the full source.
          {format === 'short_videos' ? ` Video windows must span at least ${minVideoWindowSeconds} seconds.` : ' Only material inside this interval will be used.'}
        </FieldDescription>
      </fieldset>
    </details>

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
      {controls.sourceWindow ? `Source: ${formatTimestamp(controls.sourceWindow.startSeconds)}–${formatTimestamp(controls.sourceWindow.endSeconds)}.` : 'Source: full eligible source.'}
      {' Unchanged controls inherit the defaults resolved when this request is accepted.'}
    </p>
  </section>;
}
