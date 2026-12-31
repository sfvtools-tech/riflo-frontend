import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readAuthConfig } from '../src/shared/auth/config.ts';
import { ApiError, NetworkError, createApi, errorMessage, isNetworkError, restorationErrorMessage } from '../src/shared/api/client.ts';

const env = {
  VITE_FIREBASE_API_KEY: 'web-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'riflo.test',
  VITE_FIREBASE_PROJECT_ID: 'riflo',
  VITE_FIREBASE_APP_ID: 'app-id',
};
const session = { getToken: async () => 'id-token', isCurrent: () => true };
const abortError = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

test('Firebase settings are required and emulator access stays local to development', () => {
  assert.equal(readAuthConfig(env, false).emulator, null);
  for (const key of Object.keys(env)) {
    for (const value of [undefined, '', '  ', 123]) {
      assert.throws(() => readAuthConfig({ ...env, [key]: value }, true));
    }
  }
  for (const host of ['localhost', '127.0.0.1', '[::1]']) {
    const address = `http://${host}:9099`;
    assert.equal(readAuthConfig({ ...env, VITE_FIREBASE_AUTH_EMULATOR_URL: address }, true).emulator, address);
    assert.throws(() => readAuthConfig({ ...env, VITE_FIREBASE_AUTH_EMULATOR_URL: address }, false));
  }
  for (const address of ['http://example.com:9099', 'https://localhost:9099', 'http://localhost:9099/path', 'http://localhost:9099?x=1', 'http://localhost:9099#x', 'http://user:pass@localhost:9099', 'not a URL']) {
    assert.throws(() => readAuthConfig({ ...env, VITE_FIREBASE_AUTH_EMULATOR_URL: address }, true));
  }
});

test('API attaches the current bearer token and returns only the data envelope', async () => {
  const controller = new AbortController();
  const api = createApi(session, async (path, init) => {
    assert.equal(path, '/v1/projects');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer id-token');
    assert.equal(init?.credentials, 'same-origin');
    assert.equal(init?.cache, 'no-store');
    assert.equal(init?.signal, controller.signal);
    return Response.json({ data: { id: 'project' }, metadata: 'ignored' });
  });
  assert.deepEqual(await api('/v1/projects', controller.signal), { id: 'project' });
});

test('unsafe paths cannot request a token or reach the network', async () => {
  const api = createApi({ getToken: async () => { assert.fail('token requested'); }, isCurrent: () => true }, async () => { assert.fail('network requested'); });
  for (const path of ['https://evil.test/v1/projects', '//evil.test/v1/projects', '/v2/projects', '/v1/../private', '/v1/%2e%2e/private', '/v1/projects?token=x', '/v1/projects#x', '/v1/']) {
    await assert.rejects(api(path), /Invalid API path/);
  }
});

test('account changes during token retrieval prevent the request', async () => {
  let current = true;
  const api = createApi({ getToken: async () => { current = false; return 'old-token'; }, isCurrent: () => current }, async () => { assert.fail('stale account reached network'); });
  await assert.rejects(api('/v1/projects'), abortError);
});

test('account changes while reading a response discard stale data', async () => {
  let current = true;
  let release!: () => void;
  let reading!: () => void;
  const started = new Promise<void>((resolve) => { reading = resolve; });
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const api = createApi({ ...session, isCurrent: () => current }, async () => ({
    ok: true,
    json: async () => { reading(); await pending; return { data: 'private old-account data' }; },
  } as Response));
  const request = api('/v1/projects');
  await started;
  current = false;
  release();
  await assert.rejects(request, abortError);
});

test('aborted calls stop before network and discard responses already in flight', async () => {
  const before = new AbortController();
  before.abort();
  await assert.rejects(createApi(session, async () => { assert.fail('aborted request reached network'); })('/v1/projects', before.signal), abortError);
  const during = new AbortController();
  const api = createApi(session, async () => { during.abort(); return Response.json({ data: 'stale' }); });
  await assert.rejects(api('/v1/projects', during.signal), abortError);
});

test('invalid envelopes and unreadable JSON fail explicitly', async () => {
  for (const response of [Response.json({}), Response.json(null), new Response('not JSON')]) {
    await assert.rejects(createApi(session, async () => response)('/v1/projects'), (error: unknown) => error instanceof ApiError && error.status === 502 && error.code === 'invalid_response');
  }
});

test('HTTP failures preserve status and error code without exposing server messages', async () => {
  for (const status of [401, 403, 500]) {
    await assert.rejects(createApi(session, async () => Response.json({ error: { code: 'denied', message: 'private server detail' } }, { status }))('/v1/projects'), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, status);
      assert.equal(error.code, 'denied');
      assert.doesNotMatch(error.message, /private server detail/);
      return true;
    });
  }
  await assert.rejects(createApi(session, async () => new Response('unavailable', { status: 503 }))('/v1/projects'), (error: unknown) => error instanceof ApiError && error.status === 503 && error.code === 'request_failed');
  const offline = new TypeError('offline');
  await assert.rejects(createApi(session, async () => { throw offline; })('/v1/projects'), (error: unknown) => error instanceof NetworkError && error.cause === offline);
});


test('account response rejects missing or non-text status reasons before rendering', async () => {
  const { readCapabilities } = await import('../src/features/account/account-response.ts');
  for (const reason of [undefined, null, 3, {}, []]) {
    assert.throws(() => readCapabilities({ subscription: { active: false, reason }, features: {} }), /unexpected account details/);
  }
  const capabilities = { subscription: { active: false, reason: 'subscription_expired', expiresAt: null }, features: {}, limits: null };
  assert.deepEqual(readCapabilities(capabilities), capabilities);
});

test('source availability follows backend flags and older responses enable only configured Drive', async () => {
  const {readCapabilities, sourceAvailability} = await import('../src/features/account/account-response.ts');
  const capabilities = {subscription: {active: true, reason: 'active', expiresAt: null}, features: {}, limits: {}, services: {drive: {configured: true}, intake: {configured: true}, generation: {configured: false}}};
  assert.deepEqual(sourceAvailability(readCapabilities(capabilities)), {drive: {configured: true}, youtube: {configured: false}});
  const sources = {drive: {configured: false}, youtube: {configured: true}};
  assert.deepEqual(sourceAvailability(readCapabilities({...capabilities, services: {...capabilities.services, sources}})), sources);
  for (const malformed of [null, {}, {drive: {configured: false}}, {drive: {configured: 'yes'}, youtube: {configured: true}}]) {
    assert.throws(() => readCapabilities({...capabilities, services: {...capabilities.services, sources: malformed}}));
  }
});

test('workspace capabilities remain valid independently of unavailable or malformed Drive status', async () => {
  const {readCapabilities, readConnection} = await import('../src/features/account/account-response.ts');
  const capabilities = {subscription: {active: true, reason: 'active', expiresAt: null}, features: {}, limits: {}};
  assert.deepEqual(readCapabilities(capabilities), capabilities);
  for (const connection of [undefined, null, {}, {configured: true, connected: 'unknown'}, {configured: 'yes', connected: true}]) {
    assert.throws(() => readConnection(connection));
    assert.deepEqual(readCapabilities(capabilities), capabilities);
  }
  assert.deepEqual(readConnection({configured: false, connected: false}), {configured: false, connected: false});
  assert.deepEqual(readConnection({configured: true, connected: true}), {configured: true, connected: true});
});


test('display snapshots are account-instance scoped, validated and never replace fresh reads', async () => {
  let current = true;
  let calls = 0;
  let failure = false;
  const api = createApi({...session, isCurrent: () => current}, async () => {
    calls++;
    return failure ? Response.json({error: {code: 'unavailable'}}, {status: 503}) : Response.json({data: {count: calls}});
  });
  const parse = (value: unknown) => { assert.ok(value && typeof value === 'object' && 'count' in value); return value; };
  assert.equal(api.snapshot('/v1/projects', parse), null);
  await api('/v1/projects');
  assert.deepEqual(api.snapshot('/v1/projects', parse), {count: 1});
  await api('/v1/projects');
  assert.deepEqual(api.snapshot('/v1/projects', parse), {count: 2});
  failure = true;
  await assert.rejects(api('/v1/projects'));
  assert.deepEqual(api.snapshot('/v1/projects', parse), {count: 2});
  assert.equal(api.snapshot('/v1/projects', () => { throw Error('malformed'); }), null);
  failure = false;
  await api('/v1/projects');
  const another = createApi(session);
  assert.equal(another.snapshot('/v1/projects', parse), null);
  current = false;
  assert.equal(api.snapshot('/v1/projects', parse), null);
});

test('older reads and reads spanning mutations cannot overwrite display snapshots', async () => {
  const replies: Array<(value: Response) => void> = [];
  const api = createApi(session, () => new Promise(resolve => replies.push(resolve)));
  const first = api('/v1/projects');
  const second = api('/v1/projects');
  await new Promise(resolve => setImmediate(resolve));
  replies[1](Response.json({data: 'newer'})); await second;
  replies[0](Response.json({data: 'older'})); await first;
  assert.equal(api.snapshot('/v1/projects', String), 'newer');
  const stale = api('/v1/projects');
  const mutation = api('/v1/drive/connection', undefined, {method: 'DELETE'});
  await new Promise(resolve => setImmediate(resolve));
  replies[3](Response.json({data: {connected: false}})); await mutation;
  replies[2](Response.json({data: 'before-disconnect'})); await stale;
  assert.equal(api.snapshot('/v1/projects', String), null);
});

test('access denials remove previous display snapshots', async () => {
  let status = 200;
  const api = createApi(session, async () => Response.json(status === 200 ? {data: 'private'} : {error: {code: 'denied'}}, {status}));
  for (const denied of [401, 403, 404]) {
    status = 200; await api('/v1/projects');
    assert.equal(api.snapshot('/v1/projects', String), 'private');
    status = denied; await assert.rejects(api('/v1/projects'));
    assert.equal(api.snapshot('/v1/projects', String), null);
  }
});


test('denied read invalidates sibling snapshots and prevents in-flight siblings restoring access', async () => {
  const replies: Array<(value: Response) => void> = [];
  const api = createApi(session, () => new Promise(resolve => replies.push(resolve)));
  const saved = api('/v1/projects');
  await new Promise(resolve => setImmediate(resolve));
  replies[0](Response.json({data: 'saved'})); await saved;
  const denied = api('/v1/projects/example/outputs');
  const sibling = api('/v1/projects/example/generation');
  await new Promise(resolve => setImmediate(resolve));
  replies[1](Response.json({error: {code: 'denied'}}, {status: 403}));
  await assert.rejects(denied);
  replies[2](Response.json({data: 'stale sibling'})); await sibling;
  assert.equal(api.snapshot('/v1/projects', String), null);
  assert.equal(api.snapshot('/v1/projects/example/generation', String), null);
});


test('retry quota errors validate optional allowance and keep server text out of safe copy', async () => {
  const details = { requiredSeconds: 1025, remainingSeconds: 775 };
  const valid = [details, { requiredSeconds: 1025, remainingSeconds: 775.267967 }];
  for (const allowance of [...valid, undefined, null, [], {}, { ...details, remainingSeconds: '775' }, { ...details, requiredSeconds: -1 }, { ...details, remainingSeconds: Infinity }, { ...details, requiredSeconds: Number.MAX_SAFE_INTEGER + 1 }]) {
    const api = createApi(session, async () => new Response(JSON.stringify({ error: { code: 'allowance_exceeded', message: 'private server text', allowance } }), { status: 403 }));
    await assert.rejects(api('/v1/projects/failed_project/retry-import', undefined, { method: 'POST', key: 'quota-key' }), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 403);
      assert.equal(error.code, 'allowance_exceeded');
      assert.deepEqual(error.allowance, valid.some(value => value === allowance) ? allowance : null);
      assert.match(error.message, /source video allowance/);
      assert.doesNotMatch(error.message, /private server text|fewer outputs|No new import/);
      return true;
    });
  }
});


test('initial import quota names source allowance and accepts only safe optional amounts', async () => {
  for (const allowance of [{ requiredSeconds: 420, remainingSeconds: 180 }, undefined, { requiredSeconds: -1, remainingSeconds: 180 }]) {
    const api = createApi(session, async () => Response.json({ error: { code: 'allowance_exceeded', message: 'private server text', allowance } }, { status: 403 }));
    await assert.rejects(api('/v1/projects', undefined, { method: 'POST', key: 'first-import' }), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.match(error.message, /source video allowance/);
      assert.doesNotMatch(error.message, /fewer outputs|private server text|retry this import/);
      assert.deepEqual(error.allowance, allowance?.requiredSeconds === 420 ? allowance : null);
      return true;
    });
  }
});


test('transport failures wrap into NetworkError regardless of browser message without hiding API or integrity errors', async () => {
  for (const message of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.', 'Connexion interrompue']) {
    const raw = new TypeError(message);
    const api = createApi(session, async () => { throw raw; });
    await assert.rejects(api('/v1/projects'), (error: unknown) => {
      assert.ok(error instanceof NetworkError);
      assert.equal(isNetworkError(error), true);
      assert.equal(error.cause, raw);
      assert.match(errorMessage(error), /couldn’t connect to Riflo/);
      return true;
    });
    await assert.rejects(api.blob('/v1/projects/p/outputs/o/download', 'image/png'), (error: unknown) => error instanceof NetworkError && error.cause === raw);
  }
  const authOffline = Object.assign(new Error('Token failed'), { code: 'auth/network-request-failed' });
  const authApi = createApi({ getToken: async () => { throw authOffline; }, isCurrent: () => true }, async () => { assert.fail('network reached'); });
  await assert.rejects(authApi('/v1/projects'), (error: unknown) => error instanceof NetworkError && error.cause === authOffline);
  await assert.rejects(authApi.blob('/v1/projects/p/outputs/o/download', 'image/png'), (error: unknown) => error instanceof NetworkError && error.cause === authOffline);
  assert.match(errorMessage(new NetworkError()), /couldn’t connect to Riflo/);
  for (const error of [new Error('Unexpected source details.'), new TypeError('Invalid API path.'), new TypeError('Failed to fetch'), new ApiError(403, 'allowance_exceeded', 'Not enough allowance.')]) {
    assert.equal(isNetworkError(error), false);
    assert.equal(errorMessage(error), error.message);
  }
});

test('mid-download and mid-stream disconnects surface as NetworkError', async () => {
  const dropped = new TypeError('network error');
  const blobApi = createApi(session, async () => ({ ok: true, headers: new Headers({ 'Content-Type': 'text/plain' }), blob: async () => { throw dropped; } } as unknown as Response));
  await assert.rejects(blobApi.blob('/v1/projects/p/outputs/o/download', 'text/plain'), (error: unknown) => error instanceof NetworkError && error.cause === dropped);
  const body = new ReadableStream<Uint8Array>({ pull(controller) { controller.error(dropped); } });
  const streamApi = createApi(session, async () => new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }));
  await assert.rejects(streamApi('/v1/projects/p/generation/stream', undefined, { method: 'GET', onEvent: () => {} }), (error: unknown) => {
    assert.ok(error instanceof NetworkError);
    assert.equal(error.cause, dropped);
    assert.match(errorMessage(error), /couldn’t connect to Riflo/);
    return true;
  });
});

test('trial restrictions use safe recovery copy and the server retry delay across command and preflight paths', async () => {
  for (const path of ['/v1/sources/youtube/validate', '/v1/drive/picker-session', '/v1/projects', '/v1/projects/project_1/generate', '/v1/projects/project_1/retry-transcription']) {
    for (const [status, code, expected] of [[403, 'trial_identity_required', /verified Google account/], [403, 'trial_already_used', /already used its trial/], [403, 'trial_work_limited', /processing request limit/], [429, 'trial_rate_limited', /Too many trial requests/], [503, 'trial_not_configured', /awaiting setup/]] as const) {
      const api = createApi(session, async () => Response.json({ error: { code, message: 'private provider details' } }, { status, headers: { 'Retry-After': '37' } }));
      await assert.rejects(api(path, undefined, path.endsWith('picker-session') ? undefined : { method: 'POST', key: 'trial-request' }), (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.match(errorMessage(error), expected);
        assert.doesNotMatch(errorMessage(error), /private provider/);
        assert.equal(error.retryAfterSeconds, 37);
        if (code === 'trial_rate_limited') assert.match(errorMessage(error), /Try again in 37 seconds\./);
        else assert.doesNotMatch(errorMessage(error), /37 seconds/);
        return true;
      });
    }
  }
  for (const delay of [null, 0, -1, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(errorMessage(new ApiError(429, 'trial_rate_limited', 'Please wait.', delay)), 'Please wait.');
  }
  assert.equal(errorMessage(new ApiError(429, 'trial_rate_limited', 'Please wait.', 1)), 'Please wait. Try again in 1 second.');
});


test('source limits accept backend-selected tiers and reject incomplete or unsafe bounds', async () => {
  const {readCapabilities} = await import('../src/features/account/account-response.ts');
  const base = {subscription:{active:true,reason:'active',expiresAt:null},features:{},limits:{}};
  for (const [maxSourceSeconds,maxSourceBytes] of [[1800,3e9],[2700,5e9],[3600,6e9],[1800,2*1024**3]]) {
    const operationalLimits={maxSourceSeconds,maxSourceBytes,maxQueuedProjects:2};
    assert.deepEqual(readCapabilities({...base,operationalLimits}).operationalLimits, operationalLimits);
  }
  assert.equal(readCapabilities(base).operationalLimits,undefined,'old responses may omit the optional limits');
  for (const operationalLimits of [{},{maxSourceSeconds:1800},{maxSourceSeconds:0,maxSourceBytes:3e9},{maxSourceSeconds:1800,maxSourceBytes:0},{maxSourceSeconds:NaN,maxSourceBytes:3e9},{maxSourceSeconds:1800,maxSourceBytes:Infinity},{maxSourceSeconds:1800.5,maxSourceBytes:3e9},{maxSourceSeconds:1800,maxSourceBytes:Number.MAX_SAFE_INTEGER+1},{maxSourceSeconds:1800,maxSourceBytes:'3000000000'}]) {
    assert.throws(()=>readCapabilities({...base,operationalLimits}));
  }
});


test('restoration provider failures retain the same recovery guidance for immediate and terminal errors', async () => {
  const cases = [
    [422, 'youtube_verification_required', /^YouTube could not verify access to this video\. Riflo could not import it\.$/],
    [422, 'youtube_video_restricted', /public or unlisted/],
    [422, 'youtube_video_unavailable', /Check the link or choose another video/],
    [502, 'youtube_download_failed', /^YouTube could not provide this video to Riflo\.$/],
    [404, 'drive_file_unavailable', /Check its access or choose another video/],
    [409, 'drive_reconnect_required', /Reconnect Google Drive.*Picker/],
    [409, 'stale_connection', /Refresh its status/],
    [422, 'unsupported_video', /downloadable video outside the trash/],
    [422, 'source_too_large', /exceeds your source limits/],
    [422, 'source_too_long', /exceeds your source limits/],
  ] as const;
  for (const [status, code, expected] of cases) {
    const api = createApi(session, async () => Response.json({ error: { code } }, { status }));
    await assert.rejects(api.submit('/v1/projects/project/restore-source', new AbortController().signal, { key: 'restore-key' }, () => assert.fail('not accepted')), error => {
      assert.ok(error instanceof ApiError);
      const terminal = restorationErrorMessage(code);
      assert.match(terminal, expected);
      assert.equal(terminal, errorMessage(error));
      return true;
    });
  }
});

test('terminal restoration allowance failure gives usage guidance without replacing immediate source allowance details', async () => {
  assert.equal(restorationErrorMessage('allowance_exceeded'), 'Restoration could not finish because source video allowance was unavailable. Check usage and available source-processing minutes before trying again.');
  for (const [path, action] of [
    ['/v1/projects', 'import this video'],
    ['/v1/projects/project/retry-import', 'retry this import'],
    ['/v1/projects/project/restore-source', 'restore this source'],
  ]) {
    const allowance = { requiredSeconds: 120, remainingSeconds: 60 };
    const api = createApi(session, async () => Response.json({ error: { code: 'allowance_exceeded', allowance } }, { status: 403 }));
    await assert.rejects(api(path, undefined, { method: 'POST', key: 'allowance-key' }), error => {
      assert.ok(error instanceof ApiError);
      assert.equal(errorMessage(error), `Not enough source video allowance remains to ${action}. Other imported videos may have allowance reserved.`);
      assert.deepEqual(error.allowance, allowance);
      return true;
    });
  }
  assert.equal(restorationErrorMessage('unknown_failure'), 'Restoration could not finish. Check the original video and try again when available.');
});

test('configured HTTPS API origin applies to JSON, progress and protected downloads', async () => {
  const calls: string[] = [];
  const origin = 'https://203.0.113.10';
  const api = createApi({getToken: async () => 'fixture-token', isCurrent: () => true}, async (input, init) => {
    calls.push(String(input));
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer fixture-token');
    assert.equal(init?.credentials, 'same-origin');
    if (new Headers(init?.headers).get('Accept') === 'text/event-stream') return new Response(': heartbeat\n\n', {headers: {'Content-Type': 'text/event-stream'}});
    return String(input).endsWith('/download') ? new Response('image', {headers: {'Content-Type': 'image/png'}}) : Response.json({data: {}});
  }, origin);
  await api('/v1/capabilities');
  await api.stream('/v1/projects/p/operations/import/o/events', new AbortController().signal, () => {});
  await api.blob('/v1/projects/p/outputs/o/download', 'image/png');
  assert.deepEqual(calls, [origin + '/v1/capabilities', origin + '/v1/projects/p/operations/import/o/events', origin + '/v1/projects/p/outputs/o/download']);
  for (const value of ['http://example.com', 'https://example.com/', 'https://example.com/path']) assert.throws(() => createApi({getToken: async () => '', isCurrent: () => true}, fetch, value));
});

test('401 forces a single token refresh retry and fails closed if still unauthorized', async () => {
  const refreshFlags: boolean[] = [];
  let calls = 0;
  const recovering = createApi({
    getToken: async (force = false) => { refreshFlags.push(force); return force ? 'fresh-token' : 'stale-token'; },
    isCurrent: () => true,
  }, async (_path, init) => {
    calls++;
    const auth = new Headers(init?.headers).get('Authorization');
    if (auth === 'Bearer stale-token') return Response.json({ error: { code: 'token_expired' } }, { status: 401 });
    return Response.json({ data: { ok: true } });
  });
  assert.deepEqual(await recovering('/v1/projects'), { ok: true });
  assert.deepEqual(refreshFlags, [false, true]);
  assert.equal(calls, 2);

  let persistentCalls = 0;
  const failing = createApi({
    getToken: async (force = false) => force ? 'still-bad' : 'bad',
    isCurrent: () => true,
  }, async () => {
    persistentCalls++;
    return Response.json({ error: { code: 'unauthorized' } }, { status: 401 });
  });
  await assert.rejects(failing('/v1/projects'), (error: unknown) => error instanceof ApiError && error.status === 401);
  assert.equal(persistentCalls, 2);
});

test('503 messages distinguish setup-pending codes from transient runtime outages and fontUrl sanitizes slugs', async () => {
  const outageApi = createApi(session, async () => Response.json({ error: { code: 'service_unavailable' } }, { status: 503 }));
  await assert.rejects(outageApi('/v1/projects'), (error: unknown) => error instanceof ApiError && /temporarily unavailable/.test(error.message));
  const unknown503 = createApi(session, async () => Response.json({ error: { code: 'upstream_timeout' } }, { status: 503 }));
  await assert.rejects(unknown503('/v1/projects'), (error: unknown) => error instanceof ApiError && /temporarily unavailable/.test(error.message));
  const setup503 = createApi(session, async () => Response.json({ error: { code: 'drive_not_configured' } }, { status: 503 }));
  await assert.rejects(setup503('/v1/projects'), (error: unknown) => error instanceof ApiError && /awaiting setup/.test(error.message));
  const api = createApi(session, async () => Response.json({ data: {} }), 'https://api.example.com');
  assert.equal(api.fontUrl('  --Plus Jakarta Sans--  ', 400), 'https://api.example.com/v1/brand/fonts/plus-jakarta-sans/400.ttf');
  assert.throws(() => api.fontUrl('   ---   ', 400), /Invalid font family/);
});

test('readCapabilities validates brand options and readGenerationSettings validates threadAvailable', async () => {
  const { readCapabilities, readGenerationSettings } = await import('../src/features/account/account-response.ts');
  const base = { subscription: { active: true, reason: 'active', expiresAt: null }, features: {}, limits: {} };
  assert.throws(() => readCapabilities({ ...base, brand: { available: true, languages: 'English' } }), /unexpected brand options/);
  const { formats } = await import('../src/features/projects/generation-response.ts');
  const choices = Object.fromEntries(formats.map(([key]) => [key, {}]));
  const valid = { defaults: null, controls: { version: 1, available: true, choices, builtins: {}, threadAvailable: false } };
  assert.equal(readGenerationSettings(valid).controls.threadAvailable, false);
  assert.throws(() => readGenerationSettings({ ...valid, controls: { ...valid.controls, threadAvailable: 'yes' } }), /Generation defaults could not be read/);
});

test('api.blob normalizes Content-Type, parses structured errors and invalidates snapshots on 401/403', async () => {
  const path = '/v1/projects/p/outputs/o/download';
  const okApi = createApi(session, async () => new Response('ok', { headers: { 'Content-Type': ' IMAGE/PNG ; charset=binary' } }));
  assert.equal(await (await okApi.blob(path, 'image/png')).text(), 'ok');

  let failBlob = false;
  const errorApi = createApi(session, async input => {
    if (String(input).endsWith('/download')) {
      return failBlob
        ? Response.json({ error: { code: 'asset_download_busy' } }, { status: 429, headers: { 'Retry-After': '9' } })
        : Response.json({ error: { code: 'forbidden' } }, { status: 403 });
    }
    return Response.json({ data: { seeded: true } });
  });
  await errorApi('/v1/generation-defaults', undefined, { method: 'PUT', body: {} });
  assert.deepEqual(errorApi.snapshot('/v1/generation-defaults', v => v), { seeded: true });
  failBlob = true;
  await assert.rejects(errorApi.blob(path, 'image/png'), (error: unknown) =>
    error instanceof ApiError && error.status === 429 && error.code === 'asset_download_busy' && error.retryAfterSeconds === 9 && /Downloads are busy/.test(error.message));
  failBlob = false;
  await assert.rejects(errorApi.blob(path, 'image/png'), (error: unknown) => error instanceof ApiError && error.status === 403);
  assert.equal(errorApi.snapshot('/v1/generation-defaults', v => v), null);
  assert.equal(errorMessage(new ApiError(503, 'observation_unavailable', 'Progress connection interrupted. Checking saved progress again.')), 'Progress connection interrupted. Checking saved progress again.');
});

test('ApiError parses boolean idempotencyNotCommitted from error JSON and ignores non-boolean values', async () => {
  const cases: Array<[unknown, boolean | undefined]> = [
    [true, true],
    [false, false],
    ['true', undefined],
    [1, undefined],
    [null, undefined],
    [{}, undefined],
    [undefined, undefined],
  ];
  for (const [raw, expected] of cases) {
    const api = createApi(session, async () => Response.json({ error: { code: 'allowance_exceeded', ...(raw !== undefined ? { idempotencyNotCommitted: raw } : {}) } }, { status: 403 }));
    await assert.rejects(api('/v1/projects/p/generate', undefined, { method: 'POST', key: 'idem_key_1' }), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.idempotencyNotCommitted, expected);
      return true;
    });
  }
});

test('api.blob fetches thumbnails with browser caching, a 4-request cap and strict paths', async () => {
  let inFlight = 0, peak = 0;
  const releases: Array<() => void> = [];
  const seen: Array<[string, RequestInit | undefined]> = [];
  let hold = true;
  const api = createApi(session, async (input, init) => {
    seen.push([String(input), init]);
    if (String(input).includes('/missing/')) return Response.json({ error: { code: 'thumbnail_not_found' } }, { status: 404 });
    inFlight++;
    peak = Math.max(peak, inFlight);
    if (hold) await new Promise<void>(resolve => releases.push(resolve));
    inFlight--;
    return new Response('jpeg', { headers: { 'Content-Type': 'image/jpeg' } });
  });
  const aborted = new AbortController();
  const calls = Array.from({ length: 6 }, (_, i) => api.blob(`/v1/projects/p${i}/thumbnail?v=${i}`, 'image/jpeg', i === 4 ? aborted.signal : undefined));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(peak, 4);
  aborted.abort();
  await assert.rejects(calls[4], abortError);
  while (releases.length > 0 || inFlight > 0) {
    releases.shift()?.();
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.equal(await (await Promise.all([calls[0], calls[1], calls[2], calls[3], calls[5]]))[4].text(), 'jpeg');
  assert.equal(peak, 4);
  hold = false;
  assert.ok(seen.every(([, init]) => init?.cache === 'default'));
  await api.blob('/v1/projects/p/thumbnail', 'image/jpeg');
  await assert.rejects(api.blob('/v1/projects/missing/thumbnail?v=1', 'image/jpeg'), (error: unknown) => error instanceof ApiError && error.status === 404 && error.code === 'thumbnail_not_found');
  for (const invalid of ['/v1/projects/p/thumbnail?v=', '/v1/projects/p/thumbnail?v=1&x=2', '/v1/projects/../thumbnail?v=1', '/v1/projects/p/thumbnail/../outputs?v=1', '/v1/projects/p/thumbnail?v=1234567890', 'https://evil.test/v1/projects/p/thumbnail?v=1']) {
    await assert.rejects(api.blob(invalid, 'image/jpeg'), /Invalid download path/);
  }
  const downloads: Array<RequestInit | undefined> = [];
  await createApi(session, async (_input, init) => { downloads.push(init); return new Response('png', { headers: { 'Content-Type': 'image/png' } }); }).blob('/v1/projects/p/outputs/o/download', 'image/png');
  assert.equal(downloads[0]?.cache, 'no-store');
});

test('signed asset downloads validate JSON, omit auth on external URLs, and authenticate local /v1/ file paths', async () => {
  const assetPath = '/v1/projects/p/outputs/o/assets/a/download';
  const signedUrl = 'https://storage.googleapis.com/riflo-bucket/slide.png?X-Goog-Algorithm=GOOG4-RSA-SHA256&X-Goog-Signature=abc';
  const expiresAt = '2026-12-31T10:05:00Z';
  const origin = 'https://api.riflo.test';

  // Production signed URL: Bearer only on API origin, no Authorization or cookies on GCS.
  const prodSeen: Array<[string, RequestInit | undefined]> = [];
  const prodApi = createApi(session, async (input, init) => {
    const url = String(input);
    prodSeen.push([url, init]);
    if (url === `${origin}${assetPath}`) {
      return Response.json({ data: { url: signedUrl, expiresAt } });
    }
    if (url === signedUrl) {
      return new Response('png-bytes', { headers: { 'Content-Type': 'image/png' } });
    }
    return Response.json({ data: { ok: true } });
  }, origin);
  assert.deepEqual(await prodApi.assetUrl(assetPath), { url: signedUrl, expiresAt });
  assert.equal(prodApi.snapshot(assetPath, v => v), null, 'signed URLs must not enter snapshots');
  assert.equal(await (await prodApi.blob(assetPath, 'image/png')).text(), 'png-bytes');
  assert.equal(prodSeen.length, 3);
  assert.equal(new Headers(prodSeen[0][1]?.headers).get('Authorization'), 'Bearer id-token');
  assert.equal(new Headers(prodSeen[1][1]?.headers).get('Authorization'), 'Bearer id-token');
  assert.equal(prodSeen[2][0], signedUrl);
  assert.equal(new Headers(prodSeen[2][1]?.headers).get('Authorization'), null);
  assert.equal(prodSeen[2][1]?.credentials, 'omit');
  assert.equal(prodSeen[2][1]?.cache, 'no-store');
  assert.equal(prodSeen[2][1]?.redirect, 'error');

  // External 403 does not invalidate Riflo API snapshots, and network errors wrap cleanly.
  let gcsStatus = 403;
  const gcsErrApi = createApi(session, async input => {
    const url = String(input);
    if (url.endsWith('/generation-defaults')) return Response.json({ data: { seeded: true } });
    if (url.endsWith('/download')) return Response.json({ data: { url: signedUrl, expiresAt } });
    if (gcsStatus === 0) throw new TypeError('Failed to fetch');
    return new Response('<Error><Code>ExpiredToken</Code></Error>', { status: gcsStatus });
  });
  await gcsErrApi('/v1/generation-defaults', undefined, { method: 'PUT', body: {} });
  await assert.rejects(gcsErrApi.blob(assetPath, 'image/png'), (error: unknown) =>
    error instanceof ApiError && error.status === 403 && error.code === 'download_failed' && !/ExpiredToken/.test(error.message));
  assert.deepEqual(gcsErrApi.snapshot('/v1/generation-defaults', v => v), { seeded: true });
  gcsStatus = 0;
  await assert.rejects(gcsErrApi.blob(assetPath, 'image/png'), (error: unknown) => error instanceof NetworkError);

  // Local dev relative /v1/.../file path resolves against API base and sends Bearer token.
  const localFilePath = '/v1/projects/p/outputs/o/assets/a/file';
  const localSeen: Array<[string, RequestInit | undefined]> = [];
  const localApi = createApi(session, async (input, init) => {
    const url = String(input);
    localSeen.push([url, init]);
    if (url === `${origin}${assetPath}`) return Response.json({ data: { url: localFilePath, expiresAt } });
    return new Response('local-png', { headers: { 'Content-Type': 'image/png' } });
  }, origin, true);
  assert.equal(await (await localApi.blob(assetPath, 'image/png')).text(), 'local-png');
  assert.deepEqual(localSeen.map(([u]) => u), [`${origin}${assetPath}`, `${origin}${localFilePath}`]);
  assert.equal(new Headers(localSeen[1][1]?.headers).get('Authorization'), 'Bearer id-token');
  assert.equal(localSeen[1][1]?.credentials, 'same-origin');

  // Outside dev, /v1/.../file is rejected by both assetUrl and blob.
  await assert.rejects(prodApi.blob(localFilePath, 'image/png'), /Invalid download path/);

  // Validation rejects unsafe URLs, bad dates, and invalid paths; error codes map cleanly.
  for (const invalidPath of ['/v1/projects/p/outputs/o/download', '/v1/projects/p/thumbnail', 'https://evil.test/v1/projects/p/outputs/o/assets/a/download']) {
    await assert.rejects(prodApi.assetUrl(invalidPath), /Invalid download path/);
  }
  const badPayloads = [
    null,
    {},
    { url: 'http://storage.googleapis.com/a', expiresAt },
    { url: 'HTTPS://storage.googleapis.com/a', expiresAt },
    { url: 'javascript:alert(1)', expiresAt },
    { url: 'data:image/png;base64,AA==', expiresAt },
    { url: '//storage.googleapis.com/a', expiresAt },
    { url: 'https://storage.googleapis.com/a\\b', expiresAt },
    { url: 'https://storage.googleapis.com\\@evil.test/a', expiresAt },
    { url: 'https://@storage.googleapis.com/a', expiresAt },
    { url: 'https://@evil.test/a', expiresAt },
    { url: 'https://user:pass@storage.googleapis.com/a', expiresAt },
    { url: 'https://evil.test/a', expiresAt },
    { url: 'https://storage.googleapis.com.evil.test/a', expiresAt },
    { url: 'https://storage.googleapis.com:8443/a', expiresAt },
    { url: localFilePath, expiresAt },
    { url: '/v1/brand', expiresAt },
    { url: '/v1/projects/../other/outputs/o/assets/a/file', expiresAt },
    { url: '/v1/projects/p/outputs/o/assets/a/file?x=1', expiresAt },
    { url: signedUrl, expiresAt: 'not-a-date' },
    { url: signedUrl, expiresAt: '2026-02-30T00:00:00Z' },
    { url: signedUrl },
  ];
  for (const data of badPayloads) {
    const badApi = createApi(session, async () => Response.json({ data }));
    await assert.rejects(badApi.assetUrl(assetPath), (error: unknown) =>
      error instanceof ApiError && error.status === 502 && error.code === 'invalid_response');
  }
  for (const [status, code, pattern] of [
    [404, 'asset_not_found', /could not be opened/],
    [503, 'asset_download_unavailable', /temporarily unavailable/],
  ] as const) {
    const errApi = createApi(session, async () => Response.json({ error: { code } }, { status }));
    await assert.rejects(errApi.assetUrl(assetPath), (error: unknown) =>
      error instanceof ApiError && error.status === status && error.code === code && pattern.test(error.message));
  }
});
