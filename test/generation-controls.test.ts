import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildControls,
  controlErrorField,
  formatExactTimestamp,
  formatTimestamp,
  parseTimeInput,
  readControls,
  readControlsAvailability,
  readControlsSnapshot,
  readDefaults,
  rebaseDefaults,
  resolvedFields,
  threadMaximum,
  type ControlChoices,
  type ControlsAvailability,
} from '../src/features/projects/generation-controls.ts';
import { pendingBatch, readBatch } from '../src/features/projects/generation-response.ts';
import { readGenerationSettings } from '../src/features/account/account-response.ts';

const serverChoices: ControlChoices = {
  x_posts: {
    length: ['auto', 'short', 'standard'],
    mode: ['single', 'thread'],
    maxPosts: [2, 3, 4, 5, 6, 7, 8, 9, 10],
    numbering: ['include', 'exclude'],
  },
  linkedin_posts: { length: ['auto', 'short', 'medium', 'long'] },
  blogs: { length: ['auto', 'short', 'medium', 'long'] },
  newsletters: { length: ['auto', 'short', 'medium', 'long'] },
  carousels: {
    density: ['auto', 'standard', 'light'],
    theme: ['auto', 'dark', 'light'],
  },
  short_videos: {
    duration: [15, 30, 45, 60, 90],
    editing: ['auto', 'continuous'],
    captions: [true, false],
  },
};

const options: ControlsAvailability = {
  version: 1,
  available: true,
  choices: serverChoices,
  builtins: { x_posts: { mode: 'single', length: 'auto' }, blogs: { length: 'auto' } },
  defaults: { blogs: { length: 'long' }, x_posts: { mode: 'thread', maxPosts: 6, numbering: 'exclude' } },
  defaultsStatus: 'resolved',
  focusMaxCharacters: 500,
};

test('explicit Auto overrides saved values; missing fields inherit; reset restores inheritance', () => {
  assert.equal(resolvedFields('blogs', options).length, 'long');
  assert.equal(resolvedFields('blogs', options, { blogs: { length: 'auto' } }).length, 'auto');
  assert.deepEqual(buildControls('blogs', {}, { focus: '', start: '', end: '' }, 100), {});
  assert.deepEqual(
    buildControls('blogs', { blogs: { length: 'auto' }, x_posts: { mode: 'thread' } }, { focus: ' angle ', start: '  ', end: '\t' }, 100),
    { focus: 'angle', formats: { blogs: { length: 'auto' } } },
  );
  assert.deepEqual(
    buildControls('x_posts', { x_posts: { mode: 'single', maxPosts: 6, numbering: 'include', length: 'short' } }, { focus: '', start: '', end: '' }, 100, options),
    { formats: { x_posts: { mode: 'single', length: 'short' } } },
  );
  assert.throws(
    () => buildControls('blogs', {}, { focus: '', start: '10', end: '5' }, 100),
    (error: unknown) => error instanceof Error && !error.message.includes('Video windows') && controlErrorField(error) === 'window',
  );
});

test('control errors name the field they belong to', () => {
  const field = (run: () => unknown) => { try { run(); } catch (cause) { return controlErrorField(cause); } };
  assert.equal(field(() => buildControls('blogs', {}, { focus: 'a'.repeat(21), start: '', end: '' }, 60, { focusMaxCharacters: 20 })), 'focus');
  assert.equal(field(() => buildControls('short_videos', {}, { focus: '', start: '0', end: '5' }, 60)), 'window');
  assert.equal(field(() => buildControls('blogs', {}, { focus: '', start: '1', end: '' }, 60)), 'window');
  assert.equal(controlErrorField(new Error('plain')), undefined);
});

test('thread max is inherited and only requires missing count or numbering for threads', () => {
  assert.equal(threadMaximum('x_posts', options, {}), 6);
  assert.equal(threadMaximum('x_posts', { ...options, defaults: {} }, { x_posts: { mode: 'thread' } }), null);
  assert.equal(threadMaximum('x_posts', { ...options, defaults: {} }, { x_posts: { mode: 'thread', maxPosts: 4 } }), null);
  assert.equal(threadMaximum('x_posts', { ...options, defaults: {} }, { x_posts: { mode: 'single' } }), 1);
  assert.equal(threadMaximum('x_posts', { ...options, available: false }, {}), 1);
});

test('window validation rejects missing boundaries, outside source, nonfinite and short video but accepts short text windows and formatted mm:ss/h:mm:ss times', () => {
  const draft = { focus: '', start: '2', end: '5' };
  assert.deepEqual(buildControls('blogs', {}, draft, 30).sourceWindow, { startSeconds: 2, endSeconds: 5 });
  assert.deepEqual(buildControls('short_videos', {}, { focus: '', start: '1:15', end: '2:00' }, 180).sourceWindow, { startSeconds: 75, endSeconds: 120 });
  assert.deepEqual(buildControls('short_videos', {}, { focus: '', start: '0:01:00', end: '0:02:30.5' }, 300).sourceWindow, { startSeconds: 60, endSeconds: 150.5 });
  assert.equal(parseTimeInput('1:30'), 90);
  assert.equal(parseTimeInput('01:02:03'), 3723);
  assert.equal(Number.isNaN(parseTimeInput('1:65')), true);
  assert.equal(Number.isNaN(parseTimeInput('-5')), true);
  assert.equal(Number.isNaN(parseTimeInput('1:2:3:4')), true);
  assert.equal(formatTimestamp(5), '0:05');
  assert.equal(formatTimestamp(90), '1:30');
  assert.equal(formatTimestamp(3723), '1:02:03');
  for (const [format, source, duration] of [
    ['short_videos', draft, 30],
    ['blogs', { ...draft, end: '' }, 30],
    ['blogs', { ...draft, end: '31' }, 30],
    ['blogs', { ...draft, start: 'NaN' }, 30],
    ['blogs', { focus: '', start: '1:65', end: '2:00' }, 300],
    ['blogs', draft, null],
  ] as const) {
    assert.throws(() => buildControls(format, {}, source, duration));
  }
});

test('server-driven choices accept new backend options and reject values absent from server choices', () => {
  const extendedChoices: ControlChoices = {
    ...serverChoices,
    short_videos: {
      ...serverChoices.short_videos,
      duration: [15, 30, 45, 60, 90, 120],
      aspectRatio: ['9:16', '16:9'],
    },
  };
  const extended = readControlsAvailability({
    ...options,
    choices: extendedChoices,
    builtins: { ...options.builtins, short_videos: { duration: 120, aspectRatio: '9:16', captions: false } },
    defaults: { short_videos: { duration: 120 } },
    focusMaxCharacters: 800,
    minVideoWindowSeconds: 15,
  });
  assert.equal(extended.minVideoWindowSeconds, 15);
  assert.equal(resolvedFields('short_videos', extended).duration, 120);
  assert.deepEqual(readDefaults({ short_videos: { duration: 120, aspectRatio: '16:9' } }, extended.choices), {
    short_videos: { duration: 120, aspectRatio: '16:9' },
  });
  assert.throws(() => readDefaults({ short_videos: { duration: 120 } }, serverChoices));
  assert.throws(() => readDefaults({ x_posts: { maxPosts: 11 } }, serverChoices));
  assert.throws(() => readDefaults({ blogs: { cta: 'yes' } }, serverChoices));
  assert.throws(() => readControlsAvailability({ ...options, defaults: { short_videos: { duration: 120 } } }));
  assert.throws(() => readControlsAvailability({ ...options, builtins: { short_videos: { captions: 'clean' } } }));
});

test('backend limits control focusMaxCharacters and minVideoWindowSeconds in buildControls and readControls', () => {
  const limits = { focusMaxCharacters: 20, minVideoWindowSeconds: 15 };
  assert.deepEqual(
    buildControls('short_videos', {}, { focus: 'short focus', start: '0', end: '15' }, 60, limits),
    { focus: 'short focus', sourceWindow: { startSeconds: 0, endSeconds: 15 } },
  );
  assert.throws(() => buildControls('short_videos', {}, { focus: '', start: '0', end: '12' }, 60, limits));
  assert.throws(() => buildControls('blogs', {}, { focus: 'a'.repeat(21), start: '', end: '' }, 60, limits));
  assert.deepEqual(
    buildControls('blogs', {}, { focus: 'a'.repeat(600), start: '', end: '' }, 60, { focusMaxCharacters: 800 }),
    { focus: 'a'.repeat(600) },
  );
  for (const badWindow of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, '10']) {
    assert.throws(() => readControlsAvailability({ ...options, minVideoWindowSeconds: badWindow }));
  }
  for (const badFocus of [0, -1, 1.5, '500']) {
    assert.throws(() => readControlsAvailability({ ...options, focusMaxCharacters: badFocus }));
  }
});

test('rejects malformed options, controls, unsupported fields and snapshot origins', () => {
  assert.equal(readControlsAvailability(options), options);
  assert.throws(() => readDefaults({ unknown_format: { length: 'short' } }));
  assert.throws(() => readDefaults({ blogs: { length: { nested: true } } }));
  assert.throws(() => readControls({ formats: { blogs: { length: 'short' } } }, { x_posts: 1 }));
  assert.throws(() => readControls({ focus: 'bad\u0007bell' }));
  assert.throws(() => readControlsAvailability({ ...options, choices: {} }));
  assert.throws(() => readControlsAvailability({ ...options, choices: { ...serverChoices, extra: {} } }));
  assert.throws(() => readControlsSnapshot({ version: 1, status: 'resolved', formats: { blogs: {} }, origins: { blogs: { length: 'guess' } } }));
});

test('uncertain request storage preserves exact controls through reload and mutable defaults', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } as Storage;
  const pending = pendingBatch(storage, 'account', 'project');
  const request = {
    key: 'request_123',
    selection: { x_posts: 1 },
    controls: {
      focus: 'keep this',
      sourceWindow: { startSeconds: 0, endSeconds: 20 },
      formats: { x_posts: { mode: 'thread' as const, maxPosts: 5, numbering: 'include' as const, length: 'auto' as const } },
    },
  };
  pending.save(request);
  assert.deepEqual(pendingBatch(storage, 'account', 'project').read(), request);
  pending.clear('other_request');
  assert.deepEqual(pending.read(), request);
  assert.equal(pendingBatch(storage, 'other_account', 'project').read(), null);
  pending.clear(request.key);
  assert.equal(pending.read(), null);
  const shortClip = { key: 'request_456', selection: { short_videos: 1 }, controls: { sourceWindow: { startSeconds: 0, endSeconds: 5 } } };
  pending.save(shortClip);
  assert.deepEqual(pending.read(), shortClip);
  pending.clear(shortClip.key);
  assert.equal(pending.read(), null);
  storage.setItem('riflo:batch:account:project', JSON.stringify({ key: 'corrupt_key', selection: { unknown: 1 } }));
  assert.equal(pending.read(), null);
  pending.clear('corrupt_key');
  assert.equal(storage.getItem('riflo:batch:account:project'), null);
});

test('thread availability is optional for older responses and boolean when advertised', () => {
  assert.equal(readControlsAvailability(options).threadAvailable, undefined);
  assert.equal(readControlsAvailability({ ...options, threadAvailable: false }).threadAvailable, false);
  assert.throws(() => readControlsAvailability({ ...options, threadAvailable: 'yes' }));
});

test('accepted summaries require an origin for every resolved field and accept server-chosen values', () => {
  const snapshot = { version: 1, status: 'resolved', formats: { blogs: { length: 'long' }, short_videos: { duration: 120 } }, origins: { blogs: { length: 'saved' }, short_videos: { duration: 'explicit' } } };
  assert.deepEqual(readControlsSnapshot(snapshot), snapshot);
  assert.throws(() => readControlsSnapshot({ ...snapshot, origins: { blogs: {}, short_videos: { duration: 'explicit' } } }));
  assert.throws(() => readControlsSnapshot({ ...snapshot, origins: { ...snapshot.origins, x_posts: {} } }));
});

test('video captions inherit the backend Off (false) default, support 90s duration and preserve saved or explicit boolean choices', () => {
  const availability = readControlsAvailability({ ...options, defaults: {}, builtins: { short_videos: { captions: false } } });
  assert.equal(resolvedFields('short_videos', availability).captions, false);
  assert.deepEqual(readDefaults({ short_videos: { duration: 90 } }, availability.choices), { short_videos: { duration: 90 } });
  for (const captions of [true, false] as const) {
    const saved = { ...availability, defaults: readDefaults({ short_videos: { captions } }, availability.choices) };
    assert.equal(resolvedFields('short_videos', saved).captions, captions);
    for (const choice of [true, false] as const) {
      const edits = { short_videos: { captions: choice } };
      assert.equal(resolvedFields('short_videos', saved, edits).captions, choice);
      assert.deepEqual(buildControls('short_videos', edits, { focus: '', start: '', end: '' }, 90, availability), { formats: edits });
    }
  }
  assert.deepEqual(buildControls('short_videos', {}, { focus: '', start: '', end: '' }, 90, availability), {});
  assert.throws(() => readDefaults({ short_videos: { captions: 'clean' } }, availability.choices));
});

test('generation availability validates optional suggested moments and rejects malformed ranges or fields', async () => {
  const { readAvailability } = await import('../src/features/projects/generation-response.ts');
  const base = {
    access: { active: true, reason: 'active', expiresAt: null },
    preferences: { languages: ['English'], limits: { audience: 200, voice: 200, language: 60, spelling: 60 } },
    sourceAvailable: true,
    transcriptAvailable: true,
    sourceExpiresAt: null,
    transcriptExpiresAt: null,
    activeBatch: false,
    outputs: {
      x_posts: { available: true, reason: 'available' },
      linkedin_posts: { available: true, reason: 'available' },
      blogs: { available: true, reason: 'available' },
      newsletters: { available: true, reason: 'available' },
      carousels: { available: true, reason: 'available' },
      short_videos: { available: true, reason: 'available' },
    },
  };
  const moment = { id: 'moment-1', title: 'Why cold outreach fails', hook: 'No proof in email', payoff: 'Replies drop fast', summary: 'Sharp opening claim.', startSeconds: 12.5, endSeconds: 42 };
  assert.deepEqual(readAvailability({ ...base, moments: [moment] }).moments, [moment]);
  assert.deepEqual(
    readAvailability({ ...base, moments: [{ id: 'moment-2', title: 'Opening', summary: 'Summary.', startSeconds: 0, endSeconds: 12 }] }).moments,
    [{ id: 'moment-2', title: 'Opening', hook: '', payoff: '', summary: 'Summary.', startSeconds: 0, endSeconds: 12 }],
  );
  assert.equal(readAvailability(base).moments, undefined);
  for (const bad of [
    'not-an-array',
    [{ ...moment, id: 'bad id!' }],
    [{ ...moment, title: '   ' }],
    [{ ...moment, startSeconds: 50, endSeconds: 40 }],
    [{ ...moment, startSeconds: -1 }],
  ]) {
    assert.throws(() => readAvailability({ ...base, moments: bad }));
  }
});

test('formatExactTimestamp preserves millisecond precision and round-trips boundary windows through buildControls', () => {
  assert.equal(formatExactTimestamp(0), '0:00');
  assert.equal(formatExactTimestamp(90), '1:30');
  assert.equal(formatExactTimestamp(12.5), '0:12.5');
  assert.equal(formatExactTimestamp(12.56), '0:12.56');
  assert.equal(formatExactTimestamp(59.96), '0:59.96');
  assert.equal(formatExactTimestamp(3723.05), '1:02:03.05');

  const boundary = buildControls(
    'short_videos',
    {},
    { focus: '', start: formatExactTimestamp(10.04), end: formatExactTimestamp(59.96) },
    59.97,
  );
  assert.deepEqual(boundary.sourceWindow, { startSeconds: 10.04, endSeconds: 59.96 });

  const moment = buildControls(
    'short_videos',
    {},
    { focus: '', start: formatExactTimestamp(12.56), end: formatExactTimestamp(42.04) },
    120,
  );
  assert.deepEqual(moment.sourceWindow, { startSeconds: 12.56, endSeconds: 42.04 });
});

test('parseTimeInput parses typed decimals without float addition drift', () => {
  assert.equal(parseTimeInput('1:08.21'), 68.21);
  assert.equal(parseTimeInput('1:30.04'), 90.04);
  assert.equal(parseTimeInput('1:01.029'), 61.029);
  assert.equal(parseTimeInput('0:01:01.029'), 61.029);
  assert.equal(parseTimeInput('0:59.5'), 59.5);
  assert.equal(Number.isNaN(parseTimeInput('0:60')), true);
  for (const seconds of [51.029, 61.029, 68.21, 90.04]) assert.equal(parseTimeInput(formatExactTimestamp(seconds)), seconds);
});

test('prefilled windows submit exact seconds until their field is edited', () => {
  const window = (startSeconds: number, endSeconds: number) => ({
    focus: '', start: formatExactTimestamp(startSeconds), end: formatExactTimestamp(endSeconds), exactStart: startSeconds, exactEnd: endSeconds,
  });
  assert.deepEqual(buildControls('short_videos', {}, window(10.0006, 25.0004), 60).sourceWindow, { startSeconds: 10.0006, endSeconds: 25.0004 });
  assert.deepEqual(buildControls('short_videos', {}, window(51.029, 61.029), 120).sourceWindow, { startSeconds: 51.029, endSeconds: 61.029 });
  const edited = { ...window(10.0006, 25.0004), end: '0:30', exactEnd: undefined };
  assert.deepEqual(buildControls('short_videos', {}, edited, 60).sourceWindow, { startSeconds: 10.0006, endSeconds: 30 });
});

test('rebaseDefaults refreshes untouched fields while preserving local edits and clears', () => {
  const previous = { blogs: { length: 'short' }, x_posts: { mode: 'single', length: 'auto' } };
  const latest = { blogs: { length: 'medium' }, x_posts: { mode: 'thread', maxPosts: 5, length: 'short' } };
  const current = { blogs: { length: 'long' }, x_posts: { mode: 'single' } };
  assert.deepEqual(rebaseDefaults(previous, latest, current), {
    blogs: { length: 'long' },
    x_posts: { mode: 'thread', maxPosts: 5 },
  });
});

test('clip duration null is Auto: read from defaults, availability and batches, overridable both ways, "auto" rejected', () => {
  // Backend 82a32a3: choices list seconds only; builtin and saved defaults may be null.
  const builtins = { x_posts: { length: 'auto', mode: 'single' }, linkedin_posts: { length: 'auto' }, blogs: { length: 'auto' }, newsletters: { length: 'auto' }, carousels: { density: 'auto', theme: 'auto' }, short_videos: { duration: null, editing: 'auto', captions: true } };
  const controls = { version: 1, available: true, choices: serverChoices, builtins };
  const auto = readControlsAvailability({ ...controls, focusMaxCharacters: 500, defaultsStatus: 'resolved', defaults: { short_videos: { duration: null } } });
  assert.equal(resolvedFields('short_videos', auto).duration, null);
  assert.deepEqual(readGenerationSettings({ defaults: { short_videos: { duration: null } }, controls }).defaults, { short_videos: { duration: null } });
  const saved30 = readControlsAvailability({ ...auto, defaults: { short_videos: { duration: 30 } } });
  const source = { focus: '', start: '', end: '' };
  assert.deepEqual(buildControls('short_videos', {}, source, 90, saved30), {});
  assert.deepEqual(buildControls('short_videos', { short_videos: { duration: null } }, source, 90, saved30), { formats: { short_videos: { duration: null } } });
  assert.deepEqual(buildControls('short_videos', { short_videos: { duration: 30 } }, source, 90, auto), { formats: { short_videos: { duration: 30 } } });
  assert.equal(resolvedFields('short_videos', saved30, { short_videos: { duration: null } }).duration, null);
  assert.equal(JSON.stringify(buildControls('short_videos', { short_videos: { duration: null } }, source, 90, saved30)), '{"formats":{"short_videos":{"duration":null}}}');
  for (const duration of ['auto', 20, 120]) {
    assert.throws(() => readDefaults({ short_videos: { duration } }, serverChoices), String(duration));
    assert.throws(() => readControlsAvailability({ ...auto, defaults: { short_videos: { duration } } }), String(duration));
  }
  assert.throws(() => readDefaults({ blogs: { length: null } }, serverChoices));
  const snapshot = { version: 1, status: 'resolved', formats: { short_videos: { duration: null, editing: 'auto', captions: true } }, origins: { short_videos: { duration: 'builtin', editing: 'builtin', captions: 'builtin' } } };
  assert.equal(readBatch({ id: 'batch', status: 'completed', slots: [], controls: snapshot }).controls?.formats.short_videos?.duration, null);
  assert.throws(() => readControlsSnapshot({ ...snapshot, formats: { short_videos: { ...snapshot.formats.short_videos, duration: 'auto' } } }));
});

test('pending batches saved with legacy clip duration "auto" resend null', () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } } as Storage;
  values.set('riflo:batch:account:project', JSON.stringify({ key: 'request_legacy', selection: { short_videos: 1 }, controls: { formats: { short_videos: { duration: 'auto', captions: false } } } }));
  assert.deepEqual(pendingBatch(storage, 'account', 'project').read(), { key: 'request_legacy', selection: { short_videos: 1 }, controls: { formats: { short_videos: { duration: null, captions: false } } } });
});
