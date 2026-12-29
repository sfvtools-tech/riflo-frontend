import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readUsage, allowanceAmount, allowanceLabels, sourceAllowanceSummary} from '../src/features/account/usage-response.ts';
const counts=Object.fromEntries(allowanceLabels.map(([key])=>[key,10]));
const usage={startsAt:'2026-10-01T00:00:00Z',expiresAt:'2026-11-01T00:00:00.000Z',limits:counts,consumed:{...counts,sourceSeconds:1.25},reserved:counts,remaining:{...counts,x_posts:3}};
test('usage keeps backend balances and fractional source time without inferring billing',()=>{
 assert.deepEqual(readUsage(usage),usage);
 assert.equal(readUsage(usage).remaining.x_posts,3);
 assert.equal(allowanceAmount('sourceSeconds',125.25),'2 min');
 assert.equal(allowanceAmount('sourceSeconds',0),'0 min');
 assert.equal(allowanceAmount('sourceSeconds',7200),'120 min');
 assert.equal(allowanceAmount('sourceSeconds',36000),'600 min');
 assert.equal(sourceAllowanceSummary({requiredSeconds:3645,remainingSeconds:3600}),'This import needs 1h 45s; 1h remain.');
 assert.equal(sourceAllowanceSummary({requiredSeconds:120.4,remainingSeconds:119.6}),'This import needs 2 min; 1 min remain.');
 assert.equal(sourceAllowanceSummary({requiredSeconds:1025,remainingSeconds:775}),'This import needs 17 min; 12 min remain.');
});
test('usage rejects impossible periods and missing, negative or nonfinite allowance values',()=>{
 for(const change of [{startsAt:'2026-02-30T00:00:00Z'},{expiresAt:usage.startsAt},{startsAt:'2027-01-01T00:00:00Z'},{startsAt:null},{expiresAt:'2026-11-01'}])assert.throws(()=>readUsage({...usage,...change}));
 for(const field of ['limits','consumed','reserved','remaining'])for(const value of [null,[],{}, {...counts,x_posts:-1},{...counts,sourceSeconds:Infinity},{...counts,blogs:'10'}])assert.throws(()=>readUsage({...usage,[field]:value}));
});

test('shell usage preload skips project routes, hydrates once on account routes, and swallows errors', async () => {
  const {createApi} = await import('../src/shared/api/client.ts');
  const {preloadUsage, readUsage} = await import('../src/features/account/usage-response.ts');
  const calls: string[] = [];
  let fail = true;
  const api = createApi({getToken: async () => 't', isCurrent: () => true}, async input => {
    calls.push(String(input));
    return fail ? Response.json({error: {code: 'service_unavailable'}}, {status: 503}) : Response.json({data: usage});
  });
  const settle = () => new Promise(resolve => setTimeout(resolve, 10));
  for (const route of ['project', 'project-settings', 'usage']) preloadUsage(api, route, new AbortController().signal);
  await settle();
  assert.deepEqual(calls, []);
  preloadUsage(api, 'projects', new AbortController().signal);
  await settle();
  preloadUsage(api, 'settings', new AbortController().signal);
  await settle();
  assert.equal(calls.length, 1, 'failed attempt is not retried for this api');
  fail = false;
  const fresh = createApi({getToken: async () => 't', isCurrent: () => true}, async input => { calls.push(String(input)); return Response.json({data: usage}); });
  preloadUsage(fresh, 'connections', new AbortController().signal);
  await settle();
  assert.deepEqual(fresh.snapshot("/v1/usage", readUsage), readUsage(usage));
  preloadUsage(fresh, 'brand', new AbortController().signal);
  await settle();
  assert.equal(calls.length, 2);
});

test('usage plan dates are compact: shared year once, both years when they differ',async()=>{
 const {formatDateRange,formatShortDate,formatDate}=await import('../src/shared/lib/format.ts');
 const a='2026-12-18T12:00:00',b='2026-12-30T12:00:00',c='2027-01-02T12:00:00';
 assert.equal(formatDateRange(a,b),`${formatShortDate(a)} - ${formatDate(b)}`);
 assert.equal(formatDateRange(a,c),`${formatDate(a)} - ${formatDate(c)}`);
 assert.doesNotMatch(formatDateRange(a,b),/2026.*2026/);
});
