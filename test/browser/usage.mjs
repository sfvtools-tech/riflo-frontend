import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function checkUsage({command,evaluate,navigate,waitFor,waitUntil,capture,sleep,click,commands,usage,holdReads,releaseReads,setMode,setExpired,setLifecycleCapabilities}) {
  const evidence=[];
  // Usage page root carries aria-busy and the PageHeader; compact actions keep a 44px ::after tap area.
  const page='#main div[aria-busy]:has(> header h1)';
  const heading=`${page} > header button`;
  const target=`el=>{const r=el.getBoundingClientRect(),a=getComputedStyle(el,'::after'),tap=a.content!=='none'&&a.position==='absolute';return Math.max(r.height,tap?parseFloat(a.height):0)}`;
  await command('Page.bringToFront');
  await command('Emulation.setFocusEmulationEnabled',{enabled:true});
  const screenshot=async name=>{await evaluate(`document.querySelector('.firebase-emulator-warning')?.remove()`);for(const width of [375,1440]){await command('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width===375});await capture(`usage-${name}-${width}`);}};
  const refresh=()=>evaluate(`document.querySelector('${heading}[data-slot=button]').click()`);
  const ready=()=>waitUntil(`document.querySelector('${page}')?.getAttribute('aria-busy')==='false'`,'usage settled');
  await waitUntil(`!!document.querySelector('${heading}')`,'usage refresh action');
  assert.equal(await evaluate(`document.querySelector('${heading}').disabled`),true);
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  assert.equal(await evaluate(`(()=>{const blocks=[...document.querySelectorAll('[aria-label="Loading usage"] [data-slot=skeleton]')];return blocks.length>0&&blocks.every(el=>getComputedStyle(el).animationName==='none'&&getComputedStyle(el,'::after').animationName==='none')})()`),true,'cold usage skeleton is still under reduced motion');
  await command('Emulation.setEmulatedMedia',{features:[]});
  await releaseReads();await waitFor('Current period');await ready();
  await waitFor('2m 5s');await waitFor('56m 55s');
  await screenshot('loaded');
  for(const theme of ['light','dark']) {
    await evaluate(`document.documentElement.dataset.theme='${theme}';document.querySelector('${heading}').focus()`);
    for(const type of ['keyDown','keyUp'])await command('Input.dispatchKeyEvent',{type,key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
    await evaluate(`document.querySelector('${heading}').blur();document.querySelector('${heading}').focus()`);
    await sleep(220);
    const audit=await evaluate(`(()=>{const b=document.querySelector('${heading}');const cards=[...document.querySelectorAll('${page} article')];return{height:(${target})(b),focus:getComputedStyle(b).boxShadow,font:getComputedStyle(b).fontFamily,visible:b.matches(':focus-visible'),slot:b.dataset.slot,rows:cards.length,counts:cards.filter(card=>document.getElementById(card.getAttribute('aria-labelledby'))&&card.querySelector('strong')?.textContent.trim()&&/ used/.test(card.textContent)&&/ in progress/.test(card.textContent)).length}})()`);
    assert.ok(audit.height>=44);assert.equal(audit.visible,true);assert.match(audit.focus,/3px/);assert.ok(audit.font.includes('Inter'));assert.equal(audit.slot,'button');assert.equal(audit.rows,7);assert.equal(audit.counts,7,'every meter shows labelled remaining, used and in-progress amounts');evidence.push({theme,...audit});
    const shot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,`usage-focus-${theme}-1440.png`),Buffer.from(shot.data,'base64'));
  }
  holdReads.add('/v1/usage');
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',text:'\r',windowsVirtualKeyCode:13});
  await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  await waitFor('Refreshing usage...');assert.equal(await evaluate(`document.querySelector('${heading}').disabled`),true);
  const requests=commands.filter(r=>r==='GET /v1/usage').length;
  await refresh();await sleep(100);assert.equal(commands.filter(r=>r==='GET /v1/usage').length,requests);
  await screenshot('refreshing');setMode('error');await releaseReads();await waitFor('Showing the last loaded allowance.');await screenshot('cached-error');
  setMode('');await click('Try again');await ready();await waitUntil(`!document.querySelector('${page} [role=alert]')`,'retry recovers');
  for(const mode of ['error','malformed']) {
    setMode(mode);await navigate('/usage');await waitFor("Couldn't load your usage");await ready();
    assert.equal(await evaluate(`document.querySelectorAll('${page} article').length`),0,'invalid response shows no invented counts');
    await screenshot(mode);setMode('');await click('Try again');await waitFor('Current period');await ready();
  }
  const previous=structuredClone(usage);
  for(const field of ['consumed','reserved'])for(const key of Object.keys(usage[field]))usage[field][key]=0;
  usage.remaining={...usage.limits};await refresh();await ready();await screenshot('unused');
  Object.assign(usage,previous);
  Object.assign(usage,{accounting:{mode:'shared_credits',periodId:'paid_period_1'},limits:{sourceSeconds:18000,creationCredits:120},consumed:{sourceSeconds:70.5,creationCredits:5},reserved:{sourceSeconds:60,creationCredits:4},remaining:{sourceSeconds:17869.5,creationCredits:111}});
  await refresh();await ready();await waitFor('Creation credits');
  assert.equal(await evaluate(`document.querySelectorAll('${page} article').length`),2);
  assert.equal(await evaluate(`document.querySelector('#allowance-creationCredits').parentElement.textContent.includes('120 credits')`),true);
  assert.equal(await evaluate(`document.querySelector('[aria-labelledby="allowance-creationCredits"] strong').textContent.trim()`),'111');
  await screenshot('shared-credits');
  delete usage.accounting;Object.assign(usage,previous);
  setExpired(true);const before=commands.filter(r=>r==='GET /v1/usage').length;
  await navigate('/usage');await waitFor('Access expired');assert.equal(await evaluate(`document.querySelectorAll('${page} article').length`),0);assert.equal(await evaluate(`document.querySelector('${page} a[href="/projects"]').dataset.slot`),'button');
  await screenshot('expired');await ready();holdReads.add('/v1/capabilities');await click('Refresh access');await waitFor('Refreshing access...');assert.equal(await evaluate(`document.querySelector('${heading}').disabled`),true);await screenshot('refreshing-access');await releaseReads();await ready();assert.ok(commands.filter(r=>r==='GET /v1/usage').length>before,'inactive usage is read without activating access');
  const counts={sourceSeconds:2700,creationCredits:15},zero={sourceSeconds:0,creationCredits:0};
  const lifecycle={trial:{state:'eligible',startsAt:null,expiresAt:null},paid:{state:'none',plan:null,startsAt:null,expiresAt:null,cancelAtPeriodEnd:false,nextPlan:null},nextChangeAt:null};
  Object.assign(usage,{accounting:{mode:'shared_credits'},lifecycle,periods:[],startsAt:null,expiresAt:null,limits:zero,consumed:zero,reserved:zero,remaining:zero});
  // An unstarted trial account reports trial eligibility in capabilities as well as usage.
  setLifecycleCapabilities({lifecycle,subscription:{active:false,reason:'trial_eligible',expiresAt:null},intake:{available:true,reason:'trial_eligible'}});
  const beforeReadOnly=commands.length;
  await navigate('/usage');await waitFor('Trial not started');await ready();await waitFor('No allowance period has started.');
  assert.equal(await evaluate(`document.querySelectorAll('${page} article').length`),0);
  assert.deepEqual(commands.slice(beforeReadOnly).filter(call=>call.startsWith('POST ')),[],'viewing inactive usage never starts a trial');
  await screenshot('trial-unstarted');
  setLifecycleCapabilities(null);
  const trial={kind:'trial',active:false,accounting:{mode:'shared_credits',periodId:'trial_period_1'},startsAt:'2026-10-01T00:00:00Z',expiresAt:'2026-10-08T00:00:00Z',limits:counts,consumed:{sourceSeconds:200,creationCredits:10},reserved:zero,remaining:zero};
  const paid={...trial,kind:'paid',active:true,accounting:{mode:'shared_credits',periodId:'paid_period_1'},startsAt:'2026-10-03T00:00:00Z',expiresAt:'2026-11-03T00:00:00Z',limits:{sourceSeconds:18000,creationCredits:120},consumed:zero,remaining:{sourceSeconds:18000,creationCredits:120}};
  Object.assign(lifecycle,{trial:{state:'expired',startsAt:trial.startsAt,expiresAt:trial.expiresAt},paid:{state:'active',plan:'lower',startsAt:paid.startsAt,expiresAt:paid.expiresAt,cancelAtPeriodEnd:true,nextPlan:'lower'}});
  Object.assign(usage,{periods:[trial,paid],startsAt:paid.startsAt,expiresAt:paid.expiresAt,limits:paid.limits,consumed:zero,reserved:zero,remaining:paid.remaining});
  setExpired(false);await navigate('/usage');await waitFor('Trial period');await waitFor('Paid period');await ready();
  assert.equal(await evaluate(`document.querySelectorAll('${page} article').length`),4);
  assert.equal(await evaluate(`document.querySelectorAll('${page} [id]').length===new Set([...document.querySelectorAll('${page} [id]')].map(el=>el.id)).size`),true,'separate meters have unique labels');
  await waitFor('Expired');await waitFor('Cancellation is scheduled.');await screenshot('trial-paid-separate');
  const lifecycleStates=[];
  for(const scenario of [
    {name:'trial-only',trialState:'active',paidState:'none',active:true,kinds:['trial'],badge:'Active'},
    {name:'paid-only',trialState:'unavailable',paidState:'active',active:true,kinds:['paid'],badge:'Active'},
    {name:'trial-paid-active',trialState:'active',paidState:'active',active:true,kinds:['trial','paid'],badge:'Active'},
    {name:'expired',trialState:'expired',paidState:'expired',active:false,kinds:['trial','paid'],badge:'Expired'},
    {name:'withdrawn',trialState:'unavailable',paidState:'withdrawn',active:false,kinds:['paid'],badge:'Withdrawn'},
    {name:'scheduled',trialState:'unavailable',paidState:'scheduled',active:false,kinds:['paid'],badge:'Scheduled'},
  ]) {
    usage.lifecycle={trial:{state:scenario.trialState,startsAt:scenario.trialState==='unavailable'?null:trial.startsAt,expiresAt:scenario.trialState==='unavailable'?null:trial.expiresAt},paid:{state:scenario.paidState,plan:scenario.paidState==='none'?null:'lower',startsAt:scenario.paidState==='none'?null:paid.startsAt,expiresAt:scenario.paidState==='none'?null:paid.expiresAt,cancelAtPeriodEnd:false,nextPlan:null},nextChangeAt:null};
    usage.periods=scenario.kinds.map(kind=>{const original=kind==='trial'?trial:paid;const active=(kind==='trial'?scenario.trialState:scenario.paidState)==='active';return {...original,active,remaining:active?(kind==='trial'?{sourceSeconds:2500,creationCredits:5}:original.remaining):zero};});
    setExpired(!scenario.active);const before=commands.length;
    await navigate('/usage');await waitFor(scenario.badge);await ready();
    assert.equal(await evaluate(`document.querySelectorAll('${page} article').length`),scenario.kinds.length*2,scenario.name);
    assert.equal(await evaluate(`document.querySelectorAll('${page} article').length===[...document.querySelectorAll('${page} article')].filter(el=>!!document.getElementById(el.getAttribute('aria-labelledby'))).length`),true,'every meter has an accessible label');
    assert.deepEqual(commands.slice(before).filter(call=>call.startsWith('POST ')),[],scenario.name+' remains read-only');
    if(!scenario.active)assert.equal(await evaluate(`document.querySelector('${page} a[href="/projects"]').textContent`),'View projects');
    if(!scenario.active)assert.equal(await evaluate(`[...document.querySelectorAll('${page} article strong')].every(el=>el.textContent.trim()==='0'||el.textContent.trim()==='0m')`),true,'inactive history has zero spendable balances');
    lifecycleStates.push(scenario.name);
  }
  // A malformed lifecycle refresh retains clearly marked last-good usage and recovers.
  setExpired(false);usage.lifecycle.paid.state='active';usage.periods[0].active=true;
  await navigate('/usage');await waitFor('Paid period');await ready();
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
    await refresh();await waitFor('Showing the last loaded allowance.');await ready();
    assert.equal(await evaluate(`!!document.querySelector('${page} [role=alert]')`),true);
    assert.equal(await evaluate(`document.querySelectorAll('${page} article').length`),2,'last-good meters survive malformed refresh');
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
  await navigate('/usage');await waitUntil(`!!document.querySelector('${heading}')`,'usage refresh action');await command('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});await evaluate(`document.querySelector('${heading}').focus()`);assert.ok(await evaluate(`parseFloat(getComputedStyle(document.activeElement).outlineWidth)>=2`));await command('Emulation.setEmulatedMedia',{features:[]});
  await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'usage-checks.json'),JSON.stringify({evidence,lifecycleStates,states:['cold','loaded','refreshing','cached-error','error','malformed','unused','shared-credits','expired'],keyboard:true,disabledWhilePending:true,backendCounts:true,reducedMotion:true,forcedColors:true},null,2));
  console.log('PASS: Usage native shadcn actions, pending deduplication, keyboard/focus, backend counts, error/malformed recovery, cached allowance, unused/expired access, desktop/mobile light/dark, reduced motion and forced colors.');
}
