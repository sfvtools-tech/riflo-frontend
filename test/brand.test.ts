import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/shared/api/client.ts';
import { writingBrand, loadBrand, previewPalette, readBrand, readBrandRequest, saveBrand, withPaletteSlot } from '../src/features/brand/brand-response.ts';

test('editing a palette slot keeps saved colours beyond the three visible slots', () => {
  const saved = ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#123456'];
  assert.deepEqual(withPaletteSlot(saved, 1, '#eeeeee'), ['#000000', '#eeeeee', '#ff0000', '#00ff00', '#0000ff', '#123456']);
  assert.deepEqual(withPaletteSlot(['#000000'], 2, ''), ['#000000', '#F8F6F2', '']);
  assert.deepEqual(withPaletteSlot(undefined, 0, '#222222'), ['#222222', '#F8F6F2', '#E8995F']);
});

test('brand preview mirrors the rendered contrast fallbacks', () => {
  assert.deepEqual(previewPalette(), { background: '#10262D', ink: '#F8F6F2', accent: '#E8995F', adjusted: false });
  assert.deepEqual(previewPalette(['#000000', '#ffffff', '#ffcc00']), { background: '#000000', ink: '#ffffff', accent: '#ffcc00', adjusted: false });
  // Low-contrast secondary and accent fall back to the legible ink.
  assert.deepEqual(previewPalette(['#111827', '#1f2937', '#111111']), { background: '#111827', ink: '#f9fafb', accent: '#f9fafb', adjusted: true });
  assert.deepEqual(previewPalette(['#f9fafb', '#eeeeee']), { background: '#f9fafb', ink: '#111827', accent: '#111827', adjusted: true });
  // On mid-grey neither #f9fafb nor #111827 reaches 4.5, so pure black or white is used.
  assert.deepEqual(previewPalette(['#767676']), { background: '#767676', ink: '#000000', accent: '#000000', adjusted: true });
  // Accent enforces 4.5:1 AA text contrast.
  assert.deepEqual(previewPalette(['#111827', '#f9fafb', '#6366f1']), { background: '#111827', ink: '#f9fafb', accent: '#f9fafb', adjusted: true });
  assert.deepEqual(previewPalette(['#111827', '#f9fafb', '#818cf8']), { background: '#111827', ink: '#f9fafb', accent: '#818cf8', adjusted: false });
  // A half-typed slot falls back in place instead of shifting the others (Secondary never becomes the background).
  assert.deepEqual(previewPalette(['#11182', '#f9fafb', '#818cf8']), { background: '#10262D', ink: '#f9fafb', accent: '#818cf8', adjusted: false });
  assert.deepEqual(previewPalette(['#000000', 'bad', '#ffcc00']), { background: '#000000', ink: '#F8F6F2', accent: '#ffcc00', adjusted: false });
});

test('brand responses preserve hidden visual preferences and reject unexpected values', () => {
  assert.deepEqual(readBrand({ voice: 'Direct', colours: ['#123456'], fonts: ['Inter'] }), { voice: 'Direct', colours: ['#123456'], fonts: ['Inter'] });
  assert.equal(readBrand(null), null);
  for (const value of [[], { owner: 'other' }, { voice: 12 }, { avoidPhrases: ['one', 2] }]) assert.throws(() => readBrand(value));
});

test('writing request parsing rejects bypass overrides and unsupported fields', () => {
  assert.throws(() => readBrandRequest({ mode: 'none', overrides: {} }));
  assert.throws(() => readBrandRequest({ mode: 'saved', overrides: { writingExample: 'secret' } }));
});

test('brand reads populate account-scoped snapshots, honor AbortSignal, and save returns validated profile', async () => {
  let reads = 0;
  const session = { getToken: async () => 'token', isCurrent: () => true };
  const api = createApi(session, async (_path, init) => {
    reads++;
    return Response.json({ data: init?.method === 'PUT' ? JSON.parse(String(init.body)) : { audience: 'Teachers' } });
  });
  assert.deepEqual(await loadBrand(api), { audience: 'Teachers' });
  assert.deepEqual(api.snapshot('/v1/brand', readBrand), { audience: 'Teachers' });
  assert.equal(reads, 1);
  const saved = await saveBrand(api, { voice: 'Warm', colours: ['#123456'] }, new AbortController().signal);
  assert.deepEqual(saved, { voice: 'Warm', colours: ['#123456'] });
  assert.deepEqual(api.snapshot('/v1/brand', readBrand), { voice: 'Warm', colours: ['#123456'] });
  assert.equal(reads, 2);
  const other = createApi(session, async () => Response.json({ data: null }));
  assert.equal(await loadBrand(other), null);
  const aborted = new AbortController();
  aborted.abort();
  await assert.rejects(loadBrand(api, aborted.signal), error => error instanceof DOMException && error.name === 'AbortError');
});

test('failed brand reads can be retried and cannot populate stale account data', async () => {
  let current = true, attempts = 0;
  const api = createApi({ getToken: async () => 'token', isCurrent: () => current }, async () => {
    attempts++;
    if (attempts === 1) return Response.json({ error: { code: 'brand_unavailable' } }, { status: 503 });
    return Response.json({ data: { voice: 'Direct' } });
  });
  await assert.rejects(loadBrand(api));
  assert.deepEqual(await loadBrand(api), { voice: 'Direct' });
  current = false;
  await assert.rejects(loadBrand(api), error => error instanceof DOMException && error.name === 'AbortError');
});

test('uncertain generation replay preserves original overrides through reload and rejects corrupt preferences', async () => {
  const { pendingBatch, readBatch } = await import('../src/features/projects/generation-response.ts');
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } } as Storage;
  const original = { key: 'original-request', selection: { x_posts: 1 }, brand: { mode: 'saved' as const, overrides: { audience: '', voice: '', language: '', spelling: '' } } };
  pendingBatch(storage, 'one', 'project').save(original);
  assert.deepEqual(pendingBatch(storage, 'one', 'project').read(), original);
  assert.equal(pendingBatch(storage, 'two', 'project').read(), null);
  values.set('riflo:batch:one:project', JSON.stringify({ ...original, brand: { mode: 'none', overrides: { voice: 'conflict' } } }));
  assert.equal(pendingBatch(storage, 'one', 'project').read(), null);
  assert.equal(readBatch({ id: 'batch', status: 'completed', slots: [], brand: { status: 'unavailable' } }).brand?.status, 'unavailable');
  assert.throws(() => readBatch({ id: 'batch', status: 'completed', slots: [], brand: { status: 'unknown' } }));
});

test('reopening brand settings reads remote updates fresh from the server', async () => {
  let remote = { voice: 'Original' }, reads = 0;
  const api = createApi({ getToken: async () => 'token', isCurrent: () => true }, async () => {
    reads++;
    return Response.json({ data: remote });
  });
  assert.deepEqual(await loadBrand(api), { voice: 'Original' });
  remote = { voice: 'Changed elsewhere' };
  assert.deepEqual(await loadBrand(api), { voice: 'Changed elsewhere' });
  assert.equal(reads, 2);
});

test('background settings refresh preserves edits and clears while updating untouched and hidden fields', async () => {
  const { rebaseBrandEdits } = await import('../src/features/brand/brand-response.ts');
  const previous = { audience: 'Teachers', voice: 'Direct', name: 'Before', writingExample: 'Old sample', colours: ['#123456'], fonts: ['Inter'] };
  const latest = { audience: 'Experts', voice: 'Warm', name: 'After', colours: ['#654321'], fonts: ['Lora'], description: 'Updated elsewhere' };
  const edits = { ...previous, audience: 'Beginners', voice: '' };
  assert.deepEqual(rebaseBrandEdits(previous, latest, edits), {
    audience: 'Beginners', voice: '', name: 'After', colours: ['#654321'], fonts: ['Lora'], description: 'Updated elsewhere',
  });
  assert.equal(previous.writingExample, 'Old sample');
  assert.equal(edits.voice, '');
});

test('refreshed profiles compare values rather than field insertion order and normalize empty strings', async () => {
  const { rebaseBrandEdits, sameBrandProfile } = await import('../src/features/brand/brand-response.ts');
  const previous = { avoidPhrases: [] };
  const latest = { audience: 'Teachers', voice: 'Direct', avoidPhrases: [], name: 'Updated' };
  assert.equal(sameBrandProfile(rebaseBrandEdits(previous, latest, previous), latest), true);
  assert.equal(sameBrandProfile({ ...latest, voice: '' }, latest), false);
  assert.equal(sameBrandProfile({ voice: '' }, {}), true);
  assert.equal(sameBrandProfile({ fonts: ['Noto Sans'] }, {}), true);
  assert.equal(sameBrandProfile({ colours: ['#123456'] }, { colours: ['#654321'] }), false);
});


test('one-time writing preferences inherit absent and blank text fields while retaining explicit choice clears', () => {
  assert.equal(writingBrand('saved', {}), undefined);
  assert.equal(writingBrand('saved', {audience: '', voice: '   '}), undefined);
  assert.deepEqual(writingBrand('saved', {audience: ' Teachers ', voice: ' Direct '}), {mode: 'saved', overrides: {audience: 'Teachers', voice: 'Direct'}});
  assert.deepEqual(writingBrand('saved', {language: '', spelling: ''}), {mode: 'saved', overrides: {language: '', spelling: ''}});
  assert.deepEqual(writingBrand('saved', {language: 'Hindi', spelling: 'UK English'}), {mode: 'saved', overrides: {language: 'Hindi', spelling: 'UK English'}});
  assert.deepEqual(writingBrand('none', {voice: 'Direct', language: ''}), {mode: 'none'});
  const edits = {language: '', spelling: ''};
  delete (edits as {language?: string}).language;
  assert.deepEqual(writingBrand('saved', edits), {mode: 'saved', overrides: {spelling: ''}});
});

test('brand options accept optional curated Google Fonts and list limits and reject malformed payloads', async () => {
  const { readBrandOptions } = await import('../src/features/brand/brand-response.ts');
  const base = {
    available: true,
    languages: ['English'],
    limits: { name: 120, description: 2000, audience: 1000, voice: 1000, language: 80, spelling: 80, writingExample: 8000, avoidPhrases: { count: 30, length: 120 } },
  };
  assert.deepEqual(readBrandOptions({ ...base, fonts: ['Noto Sans', 'Inter'] }).fonts, ['Noto Sans', 'Inter']);
  assert.equal(readBrandOptions(base).fonts, undefined);
  assert.deepEqual(readBrandOptions({ ...base, limits: { ...base.limits, colours: { count: 8, length: 7 }, fonts: { count: 1, length: 100 } } }).limits.colours, { count: 8, length: 7 });
  for (const invalid of [
    null,
    { ...base, fonts: ['Inter', ''] },
    { ...base, fonts: 'Inter' },
    { ...base, limits: { ...base.limits, colours: { count: 0, length: 7 } } },
    { ...base, limits: { ...base.limits, fonts: 'bad' } },
  ]) {
    assert.throws(() => readBrandOptions(invalid), /unexpected brand options/);
  }
});
