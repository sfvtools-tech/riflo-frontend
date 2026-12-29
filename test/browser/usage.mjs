import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function checkUsage({command,evaluate,navigate,waitFor,waitUntil,capture,sleep,click,commands,usage,holdReads,releaseReads,setMode,setExpired,setLifecycleCapabilities}) {
  const evidence=[];
  // Usage page root carries aria-busy and the PageHeader (no subtitle, no header actions).
  const page='#main .usage-page';
  const text=()=>evaluate(`document.querySelector('${page}')?.innerText ?? ''`);
  const articles=()=>evaluate(`document.querySelectorAll('${page} article').length`);
  await command('Page.bringToFront');
  await command('Emulation.setFocusEmulationEnabled',{enabled:true});
  const screenshot=async name=>{await evaluate(`document.querySelector('.firebase-emulator-warning')?.remove()`);for(const width of [375,1440]){await command('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width===375});await capture(`usage-${name}-${width}`);}};
  const ready=()=>waitUntil(`document.querySelector('${page}')?.getAttribute('aria-busy')==='false'`,'usage settled');
  // In-app revisit keeps the last loaded allowance as a snapshot (a full navigate starts cold).
  const revisit=async()=>{
    await evaluate(`document.querySelector('nav[aria-label="Settings sections"] a[href="/settings"]').click()`);await waitFor('Appearance');
    await evaluate(`document.querySelector('nav[aria-label="Settings sections"] a[href="/usage"]').click()`);await waitUntil(`!!document.querySelector('${page}')`,'usage revisited');await sleep(100);await ready();
  };
  await waitUntil(`!!document.querySelector('${page}')`,'usage page');
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  assert.equal(await evaluate(`(()=>{const blocks=[...document.querySelectorAll('[aria-label="Loading usage"] [data-slot=skeleton]')];return blocks.length>0&&blocks.every(el=>getComputedStyle(el).animationName==='none'&&getComputedStyle(el,'::after').animationName==='none')})()`),true,'cold usage skeleton is still under reduced motion');
  await command('Emulation.setEmulatedMedia',{features:[]});
  await releaseReads();await waitFor('Current period');await ready();
  // Source video is whole minutes: 3600s limit, 125.25s used, 60s in progress, 3414.75s left.
  await waitFor('60 min');await waitFor('2 min used');await waitFor('1 min in progress');await waitFor('56 min');
  const loaded=await text();
  for(const removed of ["What you've used",'Refresh usage','How usage is counted','Formats included','local timezone','Trial period'])assert.equal(loaded.includes(removed),false,`no invented ${removed}`);
  assert.equal(await evaluate(`document.querySelectorAll('${page} > header button, ${page} > header p').length`),0,'header is title only');
  assert.equal(await evaluate(`document.querySelector('${page}').getBoundingClientRect().width<=920`),true,'usage stack is at most 920px');
  await screenshot('loaded');
  for(const theme of ['light','dark']) {
    await evaluate(`document.documentElement.dataset.theme='${theme}'`);
    await sleep(220);
    const audit=await evaluate(`(()=>{const cards=[...document.querySelectorAll('${page} article')];return{rows:cards.length,counts:cards.filter(card=>document.getElementById(card.getAttribute('aria-labelledby'))&&card.querySelector('strong')?.textContent.trim()&&/ used/.test(card.textContent)&&/ in progress/.test(card.textContent)).length}})()`);
    assert.equal(audit.rows,7);assert.equal(audit.counts,7,'every meter shows labelled remaining, used and in-progress amounts');evidence.push({theme,...audit});
    const shot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,`usage-${theme}-1440.png`),Buffer.from(shot.data,'base64'));
  }
  setMode('error');await revisit();await waitFor('Showing the last loaded allowance.');await screenshot('cached-error');
  setMode('');await click('Try again');await ready();await waitUntil(`!document.querySelector('${page} [role=alert]')`,'retry recovers');
  for(const mode of ['error','malformed']) {
    setMode(mode);await navigate('/usage');await waitFor("Couldn't load your usage");await ready();
    assert.equal(await articles(),0,'invalid response shows no invented counts');
    assert.equal(await evaluate(`document.querySelectorAll('${page} .text-destructive').length`),0,'no raw error line');
    assert.equal(await evaluate(`[...document.querySelectorAll('${page} button')].find(b=>b.textContent.trim()==='Try again')?.dataset.variant`),'outline');
    await screenshot(mode);setMode('');await click('Try again');await waitFor('Current period');await ready();
  }
  const previous=structuredClone(usage);
  for(const field of ['consumed','reserved'])for(const key of Object.keys(usage[field]))usage[field][key]=0;
  usage.remaining={...usage.limits};await navigate('/usage');await ready();await waitFor('0 min used');await screenshot('unused');
  Object.assign(usage,previous);
  Object.assign(usage,{accounting:{mode:'shared_credits',periodId:'paid_period_1'},limits:{sourceSeconds:18000,creationCredits:120},consumed:{sourceSeconds:70.5,creationCredits:5},reserved:{sourceSeconds:60,creationCredits:4},remaining:{sourceSeconds:17869.5,creationCredits:111}});
  await navigate('/usage');await ready();await waitFor('Creation credits');await waitFor('300 min');
  assert.equal(await articles(),2);
  assert.equal(await evaluate(`document.querySelector('#allowance-creationCredits').parentElement.textContent.includes('120 credits')`),true);
  assert.equal(await evaluate(`document.querySelector('[aria-labelledby="allowance-creationCredits"] strong').textContent.trim()`),'111');
  assert.equal(await evaluate(`document.querySelector('[aria-labelledby="allowance-sourceSeconds"] strong').textContent.trim()`),'297 min');
  await screenshot('shared-credits');
  delete usage.accounting;Object.assign(usage,previous);
  setExpired(true);const before=commands.filter(r=>r==='GET /v1/usage').length;
  await navigate('/usage');await waitFor('Access expired');await ready();assert.equal(await articles(),0);assert.equal(await evaluate(`document.querySelector('${page} a[href="/projects"]').dataset.slot`),'button');
  assert.ok(commands.filter(r=>r==='GET /v1/usage').length>before,'inactive usage is read without activating access');
  await screenshot('expired');
  const counts={sourceSeconds:2700,creationCredits:15},zero={sourceSeconds:0,creationCredits:0};
  const lifecycle={trial:{state:'eligible',startsAt:null,expiresAt:null},paid:{state:'none',plan:null,startsAt:null,expiresAt:null,cancelAtPeriodEnd:false,nextPlan:null},nextChangeAt:null};
  Object.assign(usage,{accounting:{mode:'shared_credits'},lifecycle,periods:[],startsAt:null,expiresAt:null,limits:zero,consumed:zero,reserved:zero,remaining:zero});
  // An unstarted trial account reports trial eligibility in capabilities as well as usage.
  setLifecycleCapabilities({lifecycle,subscription:{active:false,reason:'trial_eligible',expiresAt:null},intake:{available:true,reason:'trial_eligible'}});
  const beforeReadOnly=commands.length;
  await navigate('/usage');await waitFor('7-day free trial');await waitFor('Starts automatically when you import your first video.');await ready();
  assert.equal(await articles(),0,'trial not started shows no meters');
  assert.equal(await evaluate(`[...document.querySelectorAll('${page} button')].some(b=>b.textContent.trim()==='New project')`),true);
  assert.deepEqual(commands.slice(beforeReadOnly).filter(call=>call.startsWith('POST ')),[],'viewing inactive usage never starts a trial');
  await screenshot('trial-unstarted');
  const trial={kind:'trial',active:false,accounting:{mode:'shared_credits',periodId:'trial_period_1'},startsAt:'2026-10-01T00:00:00Z',expiresAt:'2026-10-08T00:00:00Z',limits:counts,consumed:{sourceSeconds:200,creationCredits:10},reserved:zero,remaining:zero};
  // Trial ended (Option B): only the ended card, no dead 0-left meters.
  Object.assign(lifecycle,{trial:{state:'expired',startsAt:trial.startsAt,expiresAt:trial.expiresAt}});
  Object.assign(usage,{periods:[trial],startsAt:trial.startsAt,expiresAt:trial.expiresAt,limits:counts,consumed:trial.consumed,reserved:zero,remaining:zero});
  setLifecycleCapabilities({lifecycle,subscription:{active:false,reason:'trial_expired',expiresAt:trial.expiresAt}});
  await navigate('/usage');await waitFor('Your trial has ended');await waitFor('Your projects and drafts are still here. Choose a plan to keep creating.');await ready();
  assert.match(await text(),/Ended .*2026/);
  assert.equal(await articles(),0,'trial ended shows only the ended card');
  assert.equal((await text()).includes('left'),false,'no dead 0-left meters');
  assert.equal(await evaluate(`document.querySelector('${page} a[href="/projects"]').textContent`),'View projects');
  await screenshot('trial-ended');
  setLifecycleCapabilities(null);
  const paid={...trial,kind:'paid',active:true,accounting:{mode:'shared_credits',periodId:'paid_period_1'},startsAt:'2026-10-03T00:00:00Z',expiresAt:'2026-11-03T00:00:00Z',limits:{sourceSeconds:18000,creationCredits:120},consumed:zero,remaining:{sourceSeconds:18000,creationCredits:120}};
  Object.assign(lifecycle,{trial:{state:'expired',startsAt:trial.startsAt,expiresAt:trial.expiresAt},paid:{state:'active',plan:'lower',startsAt:paid.startsAt,expiresAt:paid.expiresAt,cancelAtPeriodEnd:true,nextPlan:'lower'}});
  Object.assign(usage,{periods:[trial,paid],startsAt:paid.startsAt,expiresAt:paid.expiresAt,limits:paid.limits,consumed:zero,reserved:zero,remaining:paid.remaining});
  setExpired(false);await navigate('/usage');await waitFor('Starter plan');await waitFor('Cancels');await waitFor('Your paid access continues until');await ready();
  assert.equal(await articles(),2,'cancellation shows the paid period only');
  assert.equal(await evaluate(`document.querySelectorAll('${page} [id]').length===new Set([...document.querySelectorAll('${page} [id]')].map(el=>el.id)).size`),true,'meters have unique labels');
  assert.equal((await text()).includes('Cancellation is scheduled'),false,'no separate cancellation banner');
  await screenshot('paid-cancelling');
  const lifecycleStates=[];
  for(const scenario of [
    {name:'trial-only',trialState:'active',paidState:'none',active:true,kinds:['trial'],expect:'Free trial',meters:2},
    {name:'paid-only',trialState:'unavailable',paidState:'active',active:true,kinds:['paid'],expect:'300 min video & 120 credits / month',meters:2},
    {name:'pro-plan',trialState:'unavailable',paidState:'active',plan:'higher',active:true,kinds:['paid'],expect:'Pro plan',meters:2},
    {name:'trial-paid-active',trialState:'active',paidState:'active',active:true,kinds:['trial','paid'],expect:'Free trial',meters:2},
    {name:'expired',trialState:'expired',paidState:'expired',active:false,kinds:['trial','paid'],expect:'Access expired',meters:0},
    {name:'withdrawn',trialState:'unavailable',paidState:'withdrawn',active:false,kinds:['paid'],expect:'Access expired',meters:0},
    {name:'scheduled',trialState:'unavailable',paidState:'scheduled',active:false,kinds:['paid'],expect:'Access expired',meters:0},
  ]) {
    usage.lifecycle={trial:{state:scenario.trialState,startsAt:scenario.trialState==='unavailable'?null:trial.startsAt,expiresAt:scenario.trialState==='unavailable'?null:trial.expiresAt},paid:{state:scenario.paidState,plan:scenario.paidState==='none'?null:scenario.plan??'lower',startsAt:scenario.paidState==='none'?null:paid.startsAt,expiresAt:scenario.paidState==='none'?null:paid.expiresAt,cancelAtPeriodEnd:false,nextPlan:null},nextChangeAt:null};
    usage.periods=scenario.kinds.map(kind=>{const original=kind==='trial'?trial:paid;const active=(kind==='trial'?scenario.trialState:scenario.paidState)==='active';return {...original,active,remaining:active?(kind==='trial'?{sourceSeconds:2500,creationCredits:5}:original.remaining):zero};});
    setExpired(!scenario.active);const before=commands.length;
    await navigate('/usage');await waitFor(scenario.expect);await ready();
    assert.equal(await articles(),scenario.meters,scenario.name);
    assert.equal(await evaluate(`document.querySelectorAll('${page} article').length===[...document.querySelectorAll('${page} article')].filter(el=>!!document.getElementById(el.getAttribute('aria-labelledby'))).length`),true,'every meter has an accessible label');
    assert.deepEqual(commands.slice(before).filter(call=>call.startsWith('POST ')),[],scenario.name+' remains read-only');
    if(!scenario.active)assert.equal(await evaluate(`document.querySelector('${page} a[href="/projects"]').textContent`),'View projects');
    lifecycleStates.push(scenario.name);
  }
  // A malformed lifecycle refresh retains clearly marked last-good usage and recovers.
  setExpired(false);usage.lifecycle.paid.state='active';usage.periods[0].active=true;
  await navigate('/usage');await waitFor('Starter plan');await ready();
  const goodLifecycle=structuredClone(usage.lifecycle);
  const goodPeriods=structuredClone(usage.periods);
  for(const malformed of [
    {lifecycle:{...goodLifecycle,paid:{...goodLifecycle.paid,cancelAtPeriodEnd:'invalid'}}},
    {lifecycle:{...goodLifecycle,nextChangeAt:'2026-02-30T00:00:00Z'}},
    {lifecycle:{...goodLifecycle,trial:{...goodLifecycle.trial,state:['active']}}},
    {lifecycle:{...goodLifecycle,paid:{...goodLifecycle.paid,state:['active']}}},
    {periods:goodPeriods.map(period=>({...period,kind:['paid']}))},
  ]) {
    Object.assign(usage,malformed);
    await revisit();await waitFor('Showing the last loaded allowance.');
    assert.equal(await evaluate(`!!document.querySelector('${page} [role=alert]')`),true);
    assert.equal(await articles(),2,'last-good meters survive malformed refresh');
    usage.lifecycle=goodLifecycle;usage.periods=goodPeriods;await click('Try again');await ready();
    assert.equal(await evaluate(`!!document.querySelector('${page} [role=alert]')`),false);
  }
  delete usage.lifecycle;delete usage.periods;delete usage.accounting;Object.assign(usage,previous);
  setExpired(false);
  const beforeColdUsage = commands.length;
  await navigate('/usage');await waitFor('Current period');await ready();
  const coldUsageRequests = commands.slice(beforeColdUsage).filter(call => call.startsWith('GET '));
  assert.deepEqual(coldUsageRequests.sort(), ['GET /v1/capabilities', 'GET /v1/usage'], 'cold Usage reads only its access and allowance');
  assert.equal(await evaluate(`document.body.innerText.includes('Checking Google Drive')`), false);
  const beforeConnections = commands.length;
  await evaluate(`document.querySelector('a[href="/connections"]').click()`);
  await waitUntil(`document.querySelector('article[aria-labelledby=drive-title] [role=status]')?.textContent==='Connected'`, 'fresh Drive status after Usage');
  const connectionRequests = commands.slice(beforeConnections).filter(call => call === 'GET /v1/drive/connection');
  assert.equal(connectionRequests.length, 1, 'entering Connections after Usage still checks Drive freshly');
  await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'usage-performance.json'),JSON.stringify({coldUsageRequests,connectionRequests},null,2));
  await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'usage-checks.json'),JSON.stringify({evidence,lifecycleStates,states:['cold','loaded','cached-error','error','malformed','unused','shared-credits','expired','trial-unstarted','trial-ended','paid-cancelling'],backendCounts:true,reducedMotion:true,minutes:true},null,2));
  console.log('PASS: Usage plan card + meters, Starter/Pro plans, trial ended/not started cards without meters, minute formatting, backend counts, error/malformed recovery, cached allowance, desktop/mobile light/dark and reduced motion.');
}
