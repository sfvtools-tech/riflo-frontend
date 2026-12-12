import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useUnsavedGuard } from '../../app/navigation';
import { ApiError, errorMessage, isAbortError, isAccessDenied, isUnauthorized, type StudioApi } from '../../shared/api/client';
import { readGenerationSettings, type GenerationSettings } from './account-response';
import { formats } from '../projects/generation-response';
import { FormatFields } from '../projects/GenerationControls';
import { rebaseDefaults, type GenerationDefaults } from '../projects/generation-controls';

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
  useUnsavedGuard(dirty, 'Leave without saving your generation defaults?');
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
  return <form
    className="settings-section"
    aria-labelledby="generation-defaults-heading"
    onSubmit={event => {
      event.preventDefault();
      void save();
    }}
  >
    <div className="settings-section-heading">
      <h2 id="generation-defaults-heading">Generation defaults</h2>
    </div>
    <p className="mt-1 mb-5 text-sm leading-5 text-muted-foreground">
      Save choices for each format. You can change them for an individual creation.
    </p>
    {loading ? (
      <div role="status" aria-label="Loading generation defaults">
        {formats.map(([format, name]) => <details key={format} className="creation-disclosure border-0 border-t border-solid border-border" inert aria-hidden="true">
          <summary>{name}<ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" /></summary>
        </details>)}
        <div className="mt-5 flex justify-end" aria-hidden="true">
          <Button type="button" disabled>Save defaults</Button>
        </div>
      </div>
    ) : <>
      {options && <>
        {!options.available && <p role="status" className="mb-4 text-sm text-muted-foreground">
          Customization is not available yet. Saved defaults will apply when it becomes available.
        </p>}
        {formats.map(([format, name]) => <details key={format} className="creation-disclosure border-0 border-t border-solid border-border">
          <summary>{name}<ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" /></summary>
          <div className="pb-3 pt-2">
            <FormatFields
              format={format}
              options={options}
              value={draft}
              onChange={value => { setDraft(value); setNotice(''); }}
              prefix="defaults"
              saved
              disabled={busy || !options.available}
            />
          </div>
        </details>)}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-4">
          <span role="status" className="text-sm text-muted-foreground">{refreshState === 'checking' ? 'Checking saved defaults…' : notice}</span>
          {dirty && <Button type="button" variant="ghost" disabled={busy} onClick={() => { setDraft(saved); setNotice(''); }}>
            Discard changes
          </Button>}
          <Button type="submit" disabled={!dirty || busy || !options.available || refreshState !== 'ready'} aria-busy={busy}>
            {busy ? 'Saving…' : 'Save defaults'}
          </Button>
        </div>
      </>}
    </>}
    {error && <div role="alert" className="mt-4 text-sm text-destructive">
      <p>{error}</p>
      {(!options || refreshState === 'failed') && !loading && <Button type="button" variant="outline" onClick={() => { if (!options) setLoading(true); setRetry(v => v + 1); }}>
        Try again
      </Button>}
    </div>}
  </form>;
}
