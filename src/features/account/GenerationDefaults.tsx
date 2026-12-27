import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { InlineNoticeBanner } from '@/components/ui/inline-notice';
import { StatusBadge } from '@/components/ui/status-badge';
import { cn } from '@/lib/utils';
import { Icon } from '../../shared/ui/Icon';
import { settingsPanelClass } from '../../shared/ui/Patterns';
import { useUnsavedGuard } from '../../app/navigation';
import { ApiError, errorMessage, isAbortError, isAccessDenied, isUnauthorized, type StudioApi } from '../../shared/api/client';
import { readGenerationSettings, type GenerationSettings } from './account-response';
import { formatMeta, formats, type Format } from '../projects/generation-response';
import { controlLabel, FormatFields } from '../projects/GenerationControls';
import { rebaseDefaults, resolvedFields, type GenerationDefaults } from '../projects/generation-controls';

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
            : errorMessage(cause),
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
      .map(([key, value]) => controlLabel(value, key)).join(' · ')
    : '';
  const row = (format: Format, name: string, body?: ReactNode) => <details key={format} className="group border-0 border-t border-solid border-border-soft first:border-t-0" inert={!body || undefined} aria-hidden={!body || undefined}>
    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 px-4 text-body-sm font-medium text-ink hover:bg-subtle [&::-webkit-details-marker]:hidden">
      <Icon name={formatMeta[format].icon} className="text-muted-foreground" />
      <span className="shrink-0">{name}</span>
      {body && !sameDefaults({ [format]: draft[format] }, { [format]: saved[format] }) && <StatusBadge tone="warning">Edited</StatusBadge>}
      <span className="ml-auto truncate pl-2 text-label font-normal text-muted-foreground">{body ? summary(format) : ''}</span>
      <Icon name="chevron-right" className="shrink-0 text-muted-foreground transition-transform duration-[var(--motion-control)] group-open:rotate-90 motion-reduce:transition-none" />
    </summary>
    {body && <div className="px-4 pt-1 pb-4">{body}</div>}
  </details>;
  const status = refreshState === 'checking' ? 'Checking saved defaults...' : notice;
  return <form
    className={cn(settingsPanelClass, 'flex flex-col gap-4')}
    aria-labelledby="generation-defaults-heading"
    onSubmit={event => {
      event.preventDefault();
      void save();
    }}
  >
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1 basis-60">
        <h2 id="generation-defaults-heading" className="m-0 font-sans text-body font-medium tracking-normal text-ink">Generation defaults</h2>
        <p className="mt-0.5 mb-0 text-ui text-muted-foreground">Starting options for new drafts. You can change them per draft.</p>
      </div>
      {!loading && options && <div className="flex flex-wrap items-center gap-2">
        <span role="status" className="text-label text-muted-foreground">{status}</span>
        {dirty && <Button type="button" variant="ghost" size="compact" disabled={busy} onClick={() => { setDraft(saved); setNotice(''); }}>Discard</Button>}
        {(dirty || busy) && <Button type="submit" size="compact" disabled={!dirty || busy || !options.available || refreshState !== 'ready'} aria-busy={busy}>
          {busy ? 'Saving...' : 'Save defaults'}
        </Button>}
      </div>}
    </div>
    {loading ? (
      <div role="status" aria-label="Loading generation defaults" className="overflow-hidden rounded-md border border-solid border-border-soft">
        {formats.map(([format, name]) => row(format, name))}
      </div>
    ) : options && <>
      {!options.available && <InlineNoticeBanner>
        Customization is not available yet. Saved defaults will apply when it becomes available.
      </InlineNoticeBanner>}
      <div className="overflow-hidden rounded-md border border-solid border-border-soft">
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
    {error && <InlineNoticeBanner
      tone="danger"
      action={(!options || refreshState === 'failed') && !loading && <Button type="button" variant="outline" size="compact" onClick={() => { if (!options) setLoading(true); setRetry(v => v + 1); }}>
        Try again
      </Button>}
    >{error}</InlineNoticeBanner>}
  </form>;
}
