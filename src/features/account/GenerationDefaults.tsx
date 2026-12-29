import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { InlineNoticeBanner } from '@/components/ui/inline-notice';
import { StatusBadge } from '@/components/ui/status-badge';
import { cn } from '@/lib/utils';
import { Icon } from '../../shared/ui/Icon';
import { settingsPanelClass } from '../../shared/ui/Patterns';
import { useExitPresence } from '../../shared/ui/motion';
import { useUnsavedGuard } from '../../app/navigation';
import { ApiError, errorMessage, isAbortError, isAccessDenied, isUnauthorized, type StudioApi } from '../../shared/api/client';
import { readGenerationSettings, type GenerationSettings } from './account-response';
import { formatMeta, formats, type Format } from '../projects/generation-response';
import { FormatFields, savedLabel } from '../projects/GenerationControls';
import { rebaseDefaults, resolvedFields, type ControlValue, type GenerationDefaults } from '../projects/generation-controls';

// Row summaries name booleans and units: "45s target · Captions on", "Thread · Up to 5 · 1/5".
function summaryLabel(value: ControlValue, key: string) {
  if (key === 'numbering') return value === 'include' ? '1/5' : 'No numbering';
  if (key === 'duration') return value === null ? 'Auto duration' : `${value}s target`;
  if (typeof value === 'boolean') return `${key === 'captions' ? 'Captions' : key.charAt(0).toUpperCase() + key.slice(1)} ${value ? 'on' : 'off'}`;
  return savedLabel(value, key);
}

function sameDefaults(a: GenerationDefaults, b: GenerationDefaults) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof GenerationDefaults>;
  for (const format of keys) {
    const first = a[format] ?? {};
    const second = b[format] ?? {};
    const fields = new Set([...Object.keys(first), ...Object.keys(second)]);
    for (const field of fields) {
      if (first[field] !== second[field]) return false;
    }
  }
  return true;
}

// Fades and scales in/out beside the row name; held mounted through its exit.
function EditedBadge({ show }: { show: boolean }) {
  const shown = useExitPresence(show, 'control');
  return shown && <StatusBadge tone="warning" data-motion="popover" data-closing={!show || undefined} aria-hidden={!show || undefined} className="h-auto origin-left rounded-full border-0 px-[7px] py-0.5 [--popover-shift:0px]">Edited</StatusBadge>;
}

export function GenerationDefaultsSection({ api }: { api?: StudioApi }) {
  const [initial] = useState(() => api?.snapshot('/v1/generation-defaults', readGenerationSettings) ?? null);
  const [draft, setDraft] = useState<GenerationDefaults>(() => initial?.defaults ?? {});
  const [saved, setSaved] = useState<GenerationDefaults>(() => initial?.defaults ?? {});
  const [options, setOptions] = useState<GenerationSettings['controls'] | null>(() => initial?.controls ?? null);
  const [loading, setLoading] = useState(!initial);
  const [refreshState, setRefreshState] = useState<'checking' | 'ready' | 'failed'>(api ? 'checking' : 'ready');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  const refreshOperation = useRef<AbortController | null>(null);
  const saveOperation = useRef<AbortController | null>(null);
  const applyResult = (result: GenerationSettings) => {
    setDraft(result.defaults);
    setSaved(result.defaults);
    setOptions(result.controls);
  };
  useEffect(() => () => {
    saveOperation.current?.abort();
    saveOperation.current = null;
  }, [api]);
  useEffect(() => {
    if (!api) return;
    const controller = new AbortController();
    refreshOperation.current = controller;
    const previous = saved;
    setError('');
    setRefreshState('checking');
    api('/v1/generation-defaults', controller.signal)
      .then(readGenerationSettings)
      .then(result => {
        if (controller.signal.aborted) return;
        setDraft(current => rebaseDefaults(previous, result.defaults, current));
        setSaved(result.defaults);
        setOptions(result.controls);
        setRefreshState('ready');
      })
      .catch(cause => {
        if (!isAbortError(cause, controller.signal)) {
          if (isAccessDenied(cause)) {
            setDraft({});
            setSaved({});
            setOptions(null);
          }
          setError(errorMessage(cause));
          setRefreshState('failed');
        }
      })
      .finally(() => {
        if (refreshOperation.current === controller) refreshOperation.current = null;
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
      if (refreshOperation.current === controller) refreshOperation.current = null;
    };
  }, [api, retry]);
  const dirty = !sameDefaults(draft, saved);
  // The action bar and error notice hold their last frame while they animate out instead of snapping away.
  const barOpen = dirty || busy;
  const barShown = useExitPresence(barOpen, 'control');
  const [lastBar, setLastBar] = useState({ dirty, busy });
  if (barOpen && (lastBar.dirty !== dirty || lastBar.busy !== busy)) setLastBar({ dirty, busy });
  const bar = barOpen ? { dirty, busy } : lastBar;
  const errorShown = useExitPresence(!!error, 'content');
  const [lastError, setLastError] = useState(error);
  if (error && error !== lastError) setLastError(error);
  useUnsavedGuard(dirty, 'You have unsaved edits in Generation defaults. Leaving this page will discard them.');
  async function save() {
    if (!api || !options?.available || saveOperation.current || loading || refreshState !== 'ready') return;
    refreshOperation.current?.abort();
    const controller = new AbortController();
    saveOperation.current = controller;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = readGenerationSettings(await api('/v1/generation-defaults', controller.signal, {
        method: 'PUT',
        body: draft,
      }));
      if (!controller.signal.aborted) {
        applyResult(result);
        setNotice('Saved');
      }
    } catch (cause) {
      if (!isAbortError(cause, controller.signal)) {
        // Only signing out drops loaded defaults; a refused save (e.g. 403) keeps the user's edits.
        if (isUnauthorized(cause)) {
          setDraft({});
          setSaved({});
          setOptions(null);
        }
        setError(
          cause instanceof ApiError && cause.code === 'invalid_generation_controls'
            ? 'Check your default choices before saving.'
            : isUnauthorized(cause) ? errorMessage(cause) : "Couldn't save your generation defaults. Your edits are still here.",
        );
      }
    } finally {
      if (saveOperation.current === controller) {
        saveOperation.current = null;
        setBusy(false);
      }
    }
  }
  const summary = (format: Format) => options
    ? Object.entries(resolvedFields(format, { builtins: options.builtins, defaults: {} }, draft))
      .filter(([key]) => options.choices[format]?.[key]?.length)
      .map(([key, value]) => summaryLabel(value, key)).join(' · ')
    : '';
  // Desktop: two-tone accordion (paper box, surface open row). Mobile: flat rows, the open one in its own paper inset.
  const row = (format: Format, name: string, body?: ReactNode) => {
    const edited = !!body && !sameDefaults({ [format]: draft[format] }, { [format]: saved[format] });
    return <details key={format} open={!!body && format === 'x_posts'} className="group border-0 border-t border-solid border-border-soft transition-[background-color,border-color,padding] duration-[var(--motion-content-t)] ease-[var(--ease-in-out)] motion-reduce:transition-none md:first:border-t-0 md:open:bg-surface max-md:open:rounded-md max-md:open:border max-md:open:bg-paper max-md:open:px-3 max-md:open:py-2.5 max-md:[[open]+&]:border-t-0" inert={!body || undefined} aria-hidden={!body || undefined}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 px-4 text-body-sm font-medium text-ink transition-colors duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-reduce:transition-none hover:bg-subtle max-md:min-h-[34px] max-md:px-0 max-md:py-[7px] max-md:hover:bg-transparent [&::-webkit-details-marker]:hidden">
        <Icon name={formatMeta[format].icon} className="text-muted-foreground max-md:hidden" />
        <span className="shrink-0">{name}</span>
        <EditedBadge show={edited} />
        <span className={cn('ml-auto truncate pl-2 text-label transition-colors duration-[var(--motion-control-t)] ease-[var(--ease-hover)] motion-reduce:transition-none', edited ? 'font-medium text-ink' : 'font-normal text-muted-foreground')}>{body ? summary(format) : ''}</span>
        <Icon name="chevron-right" className="shrink-0 text-muted-foreground transition-transform duration-[var(--motion-content-t)] ease-[var(--ease-in-out)] group-open:rotate-90 motion-reduce:transition-none" />
      </summary>
      {body && <div className="px-4 pt-1 pb-4 max-md:px-0 max-md:pt-2 max-md:pb-0.5">{body}</div>}
    </details>;
  };
  const accordion = 'md:overflow-hidden md:rounded-md md:border md:border-solid md:border-border-soft md:bg-paper';
  const status = refreshState === 'checking' ? 'Checking saved defaults...' : notice;
  return <form
    className={cn(settingsPanelClass, 'flex flex-col gap-4')}
    aria-labelledby="generation-defaults-heading"
    onSubmit={event => {
      event.preventDefault();
      void save();
    }}
  >
    <div className="flex flex-wrap items-start justify-between gap-3 max-md:gap-y-0">
      <div className="min-w-0 flex-1 basis-60">
        <h2 id="generation-defaults-heading" className="m-0 font-sans text-body font-medium tracking-normal text-ink">Generation defaults</h2>
        <p className="mt-0.5 mb-0 text-ui text-muted-foreground"><span className="max-md:hidden">Starting options for new drafts. You can change them per draft.</span><span className="md:hidden">Starting options for new drafts. Changeable per draft.</span></p>
      </div>
      {!loading && options && <span role="status" className="sr-only">{status}</span>}
      {/* On mobile the bar wraps to its own row: it folds its height and gap too, so the rows below glide instead of jumping. */}
      {!loading && options && barShown && <div data-motion="popover" data-closing={!barOpen || undefined} inert={!barOpen || undefined} className="flex items-center gap-2 origin-right [--popover-shift:0px] max-md:mt-3 max-md:h-[38px] max-md:overflow-clip max-md:[overflow-clip-margin:4px] max-md:transition-[opacity,scale,translate,height,margin-top] max-md:duration-[var(--motion-control-t)] max-md:ease-[var(--ease-out)] max-md:starting:mt-0 max-md:starting:h-0 max-md:data-[closing=true]:mt-0 max-md:data-[closing=true]:h-0">
        {bar.dirty && <Button type="button" variant="ghost" size="compact" className="h-[38px] rounded-sm px-4 text-body-sm text-muted-foreground" disabled={bar.busy} onClick={() => { setDraft(saved); setNotice(''); }}>Discard</Button>}
        <Button type="submit" size="compact" className="h-[38px] rounded-sm px-4 text-body-sm" disabled={!bar.dirty || bar.busy || !options.available || refreshState !== 'ready'} aria-busy={bar.busy}>
          {bar.busy ? 'Saving...' : 'Save defaults'}
        </Button>
      </div>}
    </div>
    {loading ? (
      <div role="status" aria-label="Loading generation defaults" className={accordion}>
        {formats.map(([format]) => row(format, formatMeta[format].singularLabel))}
      </div>
    ) : options && <>
      {!options.available && <InlineNoticeBanner>
        Customization is not available yet. Saved defaults will apply when it becomes available.
      </InlineNoticeBanner>}
      <div className={accordion}>
        {formats.map(([format]) => row(format, formatMeta[format].singularLabel, <FormatFields
          format={format}
          options={options}
          value={draft}
          onChange={value => { setDraft(value); setNotice(''); }}
          prefix="defaults"
          saved
          disabled={busy || !options.available}
        />))}
      </div>
    </>}
    {errorShown && <InlineNoticeBanner
      tone="danger"
      data-unfold
      className="min-h-0 [--notice-collapse:-1rem]"
      {...(!error && { role: undefined, 'aria-hidden': true, 'data-closing': 'true' })}
      action={!loading && ((!options || refreshState === 'failed')
        ? <Button type="button" variant="outline" size="compact" onClick={() => { if (!options) setLoading(true); setRetry(v => v + 1); }}>Try again</Button>
        : dirty && <Button type="submit" variant="outline" size="compact" disabled={busy}>Try again</Button>)}
    >{error || lastError}</InlineNoticeBanner>}
  </form>;
}
