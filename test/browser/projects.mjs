import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function checkProjects({command,evaluate,navigate,reloadDocument,waitFor,waitUntil,capture,sleep,click,commands,holdReads,releaseReads,setState,setRegression,regressionCalls}) {
  const evidence=[];
  const uuid7=/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const shots=async state=>{await evaluate(`document.querySelector('.firebase-emulator-warning')?.remove()`);for(const width of [375,1440]){await command('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width===375});await capture(`projects-${state}-${width}`);}};
  const fill=async value=>{await waitUntil(`!!document.querySelector('#import-form input[type=url]')`,'import link field');return evaluate(`(()=>{const input=document.querySelector('#import-form input[type=url]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);};
  const key=async(key,code,number)=>{for(const type of ['keyDown','keyUp'])await command('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:number,...(key==='Enter'?{text:'\r'}:{})});};
  // Figma import is a modal dialog: the page header button sits behind it, so dialog actions are scoped to #project-import.
  const dclick=async text=>{const button=`Array.from(document.querySelectorAll('#project-import button')).find(button=>!button.disabled&&button.textContent.includes(${JSON.stringify(text)}))`;await waitUntil(`!!${button}`,text);await evaluate(`${button}.click()`);};
  const closeImport=async()=>{await evaluate(`document.querySelector('.import-dialog button[aria-label=Close]').click()`);await waitUntil(`!document.querySelector('#project-import')`,'import dialog closed');};
  const submitButton=`document.querySelector('button[type=submit][form=import-form]')`;
  const feedback=`document.querySelector('#project-import [role=alert]')`;
  // The saved-request check card replaces the source choice and link form while an outcome is unknown.
  const savedCheck=`Array.from(document.querySelectorAll('#project-import button')).some(b=>/Check(ing)? import status/.test(b.textContent))`;
  const locked=`(${savedCheck})&&!document.querySelector('fieldset.source-choice:not(:disabled)')&&!document.querySelector('#import-form input:not(:disabled)')`;
  const editable=`!!document.querySelector('fieldset.source-choice:not(:disabled)')&&!!document.querySelector('#import-form input[type=url]:not(:disabled)')`;
  const listError=`document.querySelector('.project-library > [role=alert]')`;
  const firstCard=`document.querySelector('ul[aria-label="All projects"] a')`;
  const uncertainCopy="Your last import didn't finish confirming";
  async function checkAvailability() {
    setState({imported:true});await navigate('/projects');
  setState({driveMode:'error',youtubeOnly:true});await reloadDocument();await waitFor('A conversation worth keeping');
  assert.equal(await evaluate(`!!${firstCard}`),true,'cold project list renders while Drive returns 503 and is unconfigured');
  await click('New project');await waitFor('YouTube link');
  assert.equal(await evaluate(`document.querySelector('input[value=drive]').disabled`),true,'only unavailable source is disabled');
  setState({accessFails:true});await reloadDocument();await waitFor('New work is paused until account access can be checked.');await waitFor('A conversation worth keeping');
  assert.equal(await evaluate(`document.querySelector('[aria-controls="project-import"]').disabled`),true,'missing capabilities disable new work, not saved projects');
  setState({listMode:'error'});await reloadDocument();await waitUntil(`!!${listError}?.querySelector('button')`,'project list retry');
  assert.equal(await evaluate(`!!${listError}`),true,'genuine list failure remains visible with Drive and capabilities unavailable');
  setState({accessFails:false,driveMode:'ok',youtubeOnly:false,listMode:'ok'});await reloadDocument();await waitFor('A conversation worth keeping');
  evidence.push('cold Drive 503/unconfigured leaves projects readable and YouTube import available; cold access failure preserves projects with imports disabled; genuine projects failure stays visible');
  }
  if (process.env.RIFLO_SMOKE_PROJECTS_AVAILABILITY_ONLY === '1') {
    await checkAvailability();
    await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'projects-availability-checks.json'),JSON.stringify(evidence,null,2));
    console.log('PASS: Projects remain readable with Drive and access checks unavailable; imports stay gated and genuine list errors remain visible.');
    return;
  }
  await command('Page.bringToFront');await command('Emulation.setFocusEmulationEnabled',{enabled:true});
  holdReads.add('/v1/projects');await navigate('/projects');await waitUntil(`!!document.querySelector('[aria-label="Loading projects"]')`,'cold project list');await shots('loading');await releaseReads();await waitFor('No projects yet');await shots('empty');
  await evaluate(`document.querySelector('[aria-controls="project-import"]').focus()`);await key('Enter','Enter',13);await waitFor('Google Drive link');
  assert.equal(await evaluate(`document.activeElement.name`),'video-source');await key('ArrowRight','ArrowRight',39);await waitFor('YouTube link');assert.equal(await evaluate(`document.querySelector('input[value=youtube]').checked`),true);
  await key('Escape','Escape',27);await waitUntil(`!document.querySelector('#project-import')`,'import dialog closed by Escape');assert.equal(await evaluate(`document.activeElement.getAttribute('aria-controls')`),'project-import');assert.equal(await evaluate(`document.querySelector('.import-dialog').open`),false);
  await key('Enter','Enter',13);await waitFor('Google Drive link');
  await fill('https://example.com/not-drive');await click('Create project');await waitUntil(`document.querySelector('#import-form input[type=url]')?.getAttribute('aria-invalid')==='true'`,'invalid Drive link');
  assert.equal(await evaluate(`document.querySelector('#import-form input[type=url]').labels.length`),1);
  assert.equal(await evaluate(`document.querySelector('#import-form input[type=url]').getAttribute('aria-describedby').split(' ').every(id=>!!document.getElementById(id))`),true);await shots('invalid');
  const beforeStorageFailure=commands.filter(call=>call==='POST /v1/projects').length;
  await fill('https://drive.google.com/file/d/test_video/view');
  await evaluate(`window.__originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key.startsWith('riflo:import:'))throw new DOMException('Local fixture full','QuotaExceededError');return window.__originalSetItem.call(this,key,value)}`);
  await click('Create project');await waitUntil(`!!${feedback}`,'pending storage failure');
  assert.equal(commands.filter(call=>call==='POST /v1/projects').length,beforeStorageFailure,'storage failure prevents submission');
  assert.equal(await evaluate(`${editable}`),true,'unsent storage failure remains editable');
  assert.equal(await evaluate(`${savedCheck}`),false,'unsent storage failure does not offer replay');
  await evaluate(`Storage.prototype.setItem=window.__originalSetItem;delete window.__originalSetItem`);
  evidence.push('fresh persistence failure sends no command and keeps editable draft without replay lock');
  await fill('https://drive.google.com/file/d/test_video/view?resourcekey=original_key');
  await shots('draft');
  // Touch viewport keeps 44px targets; desktop pointer controls are at least the 32px compact card action (h-8).
  for(const width of [375,1440]){await command('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width===375});{const small=await evaluate(`Array.from(document.querySelectorAll('#project-import button,[aria-controls=project-import],#import-form input[type=url]')).filter(el=>el.getClientRects().length).map(el=>{const a=getComputedStyle(el,'::after'),tap=a.content!=='none'&&a.position==='absolute';return {label:el.getAttribute('aria-label')||el.textContent.trim()||el.id,height:Math.max(el.getBoundingClientRect().height,tap?parseFloat(a.height):0)}}).filter(t=>t.height<${width===375?44:32})`);assert.deepEqual(small,[],`import targets under ${width===375?'44px touch':'32px desktop'} at ${width}`);}assert.equal(await evaluate(`getComputedStyle(document.querySelector('#import-form input[type=url]')).fontFamily.includes('Inter')`),true);if(width===375)assert.equal(await evaluate(`getComputedStyle(document.querySelector('#import-form input[type=url]')).fontSize`),'16px');}
  await evaluate(`document.querySelector('#import-form input[type=url]').focus()`);await key('ArrowRight','ArrowRight',39);await waitUntil(`document.activeElement.getAnimations().every(a=>a.playState!=='running')`,'focus ring settled');assert.equal(await evaluate(`document.activeElement.matches(':focus-visible')`),true);assert.match(await evaluate(`getComputedStyle(document.activeElement).boxShadow`),/3px/);await shots('focus');
  await command('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});assert.equal(await evaluate(`getComputedStyle(document.activeElement).outlineStyle`),'solid');await command('Emulation.setEmulatedMedia',{features:[]});
  const beforeClearFailure=regressionCalls.length;
  setRegression({id:'projects_clear_failure',import:true,replies:[[403,'allowance_exceeded']]});
  await evaluate(`window.__clearUnhandled=[];window.__clearUnhandledListener=event=>window.__clearUnhandled.push(String(event.reason));window.addEventListener('unhandledrejection',window.__clearUnhandledListener);window.__originalRemoveItem=Storage.prototype.removeItem;Storage.prototype.removeItem=function(key){if(key.startsWith('riflo:import:'))throw new DOMException('Local fixture blocked','SecurityError');return window.__originalRemoveItem.call(this,key)}`);
  await click('Create project');await waitFor('We could not clear the saved request in this browser.');await sleep(100);
  assert.deepEqual(await evaluate(`window.__clearUnhandled`),[],'failed persistence cleanup does not reject the event handler');
  assert.equal(regressionCalls.length,beforeClearFailure+1);
  const uncleared=await evaluate(`JSON.parse(sessionStorage.getItem(Object.keys(sessionStorage).find(key=>key.startsWith('riflo:import:'))))`);
  assert.equal(uncleared.key,regressionCalls.at(-1).headers['Idempotency-Key']);
  assert.deepEqual(uncleared.input,JSON.parse(regressionCalls.at(-1).postData));
  assert.equal(await evaluate(`${locked}`),true,'failed cleanup preserves the lock');
  assert.equal(await evaluate(`${savedCheck}`),true);
  await evaluate(`Storage.prototype.removeItem=window.__originalRemoveItem;delete window.__originalRemoveItem;window.removeEventListener('unhandledrejection',window.__clearUnhandledListener);Object.keys(sessionStorage).filter(key=>key.startsWith('riflo:import:')).forEach(key=>sessionStorage.removeItem(key))`);
  evidence.push('failed saved-request cleanup retains exact payload/key and recovery lock without an unhandled rejection');
  await navigate('/projects');await click('New project');await fill('https://drive.google.com/file/d/test_video/view?resourcekey=original_key');
  const importFixture={id:'projects_import_test',import:true,replies:['held',[403,'allowance_exceeded']]};setRegression(importFixture);
  await evaluate(`(()=>{const form=document.querySelector('#import-form');form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));})()`);await waitFor('Checking video...');for(let attempt=0;attempt<120&&!importFixture.heldRequestId;attempt++)await sleep(50);assert.ok(importFixture.heldRequestId);assert.equal(regressionCalls.length,beforeClearFailure+2,'duplicate submit is blocked');assert.equal(await evaluate(`${submitButton}.getAttribute('aria-disabled')`),'true');assert.equal(await evaluate(`document.querySelector('#import-form button[type=button]').disabled`),true);await shots('starting');assert.equal(await evaluate(`document.querySelector('.import-dialog button[aria-label=Close]').disabled`),true,'Close is locked while the import request is unanswered');await key('Escape','Escape',27);await sleep(100);assert.equal(await evaluate(`document.querySelector('.import-dialog').open&&!!document.querySelector('#project-import')`),true,'Escape cannot dismiss an unanswered import');assert.equal(await evaluate(`Object.keys(sessionStorage).some(key=>key.startsWith('riflo:import:'))`),true,'an unanswered request retains its intent');await command('Fetch.failRequest',{requestId:importFixture.heldRequestId,errorReason:'Failed'}).catch(()=>undefined);await waitFor(uncertainCopy);await shots('uncertain');
  await closeImport();await click('Check import status');await waitFor(uncertainCopy);assert.equal(await evaluate(`${locked}`),true);
  await reloadDocument();await click('Check import status');await waitFor(uncertainCopy);await dclick('Check import status');await waitFor('Check usage');
  const replayCalls=regressionCalls.slice(beforeClearFailure+1);
  assert.match(replayCalls[0].headers['Idempotency-Key'],uuid7,'new source import uses UUID v7');
  assert.equal(replayCalls.length,2);assert.equal(new Set(replayCalls.map(r=>r.headers['Idempotency-Key'])).size,1);assert.equal(new Set(replayCalls.map(r=>r.postData)).size,1);assert.deepEqual(JSON.parse(replayCalls[1].postData),{fileId:'test_video',resourceKey:'original_key'});assert.equal(await evaluate(`${locked}`),true,'later rejection cannot release uncertain intent');await shots('limit-after-uncertain');
  // New fixture session for a definite first rejection, with no ambiguous prior operation.
  await evaluate(`Object.keys(sessionStorage).filter(key=>key.startsWith('riflo:import:')).forEach(key=>sessionStorage.removeItem(key))`);setRegression({id:'projects_import_quota',import:true,replies:[[403,'allowance_exceeded']]});await navigate('/projects');await click('New project');await fill('https://drive.google.com/file/d/test_video/view');await click('Create project');await waitFor('Check usage');assert.equal(await evaluate(`${editable}`),true);assert.equal(await evaluate(`${savedCheck}`),false);await shots('limit');
  for(const [status,code,message] of [[403,'trial_identity_required','verified Google account'],[403,'trial_already_used','already used its trial'],[429,'trial_rate_limited','Try again in 37 seconds.']]) {
    await evaluate(`Object.keys(sessionStorage).filter(key=>key.startsWith('riflo:import:')).forEach(key=>sessionStorage.removeItem(key))`);
    setRegression({id:'projects_'+code,import:true,replies:[[status,code,37]]});await navigate('/projects');await click('New project');await fill('https://drive.google.com/file/d/test_video/view');await click('Create project');await waitFor(message);
    assert.equal(await evaluate(`${editable}`),true,'definite trial rejection allows choosing a source');
    assert.equal(await evaluate(`${savedCheck}`),false);
    assert.equal(await evaluate(`${feedback}.textContent.includes('private provider')`),false);
  }
  await evaluate(`Object.keys(sessionStorage).filter(key=>key.startsWith('riflo:import:')).forEach(key=>sessionStorage.removeItem(key))`);
  setRegression({id:'projects_trial_uncertain',import:true,replies:['lost',[429,'trial_rate_limited',37]]});await navigate('/projects');await click('New project');await fill('https://drive.google.com/file/d/test_video/view');await click('Create project');await waitFor(uncertainCopy);await dclick('Check import status');await waitFor('Try again in 37 seconds.');
  assert.equal(await evaluate(`${locked}`),true,'trial rate rejection preserves earlier uncertain submission');
  assert.equal(regressionCalls.at(-1).headers['Idempotency-Key'],regressionCalls.at(-2).headers['Idempotency-Key']);
  assert.equal(regressionCalls.at(-1).postData,regressionCalls.at(-2).postData);
  await evaluate(`Object.keys(sessionStorage).filter(key=>key.startsWith('riflo:import:')).forEach(key=>sessionStorage.removeItem(key))`);
  evidence.push('safe trial identity/used/rate alerts; server Retry-After feedback; definite rejection versus unchanged uncertain key/payload');
  // Picker is a local SDK fixture: no Google script, credentials or network are used.
  setRegression({id:'projects_picker',import:true,replies:[[403,'allowance_exceeded'],[403,'allowance_exceeded']]});
  await navigate('/projects');await click('New project');
  await evaluate(`(()=>{
    window.__pickerDoc={id:'picked_B',resourceKey:'key_B'};
    window.gapi={load:(_name,options)=>options.callback()};
    class Builder {addView(){return this}setOAuthToken(){return this}setDeveloperKey(){return this}setAppId(){return this}setOrigin(){return this}setCallback(cb){this.cb=cb;return this}build(){const cb=this.cb;return {setVisible:visible=>{if(visible)queueMicrotask(()=>cb({action:'picked',docs:[window.__pickerDoc]}))},dispose(){}}}}
    window.google={picker:{PickerBuilder:Builder,DocsView:class {setMode(){return this}},DocsViewMode:{LIST:'list'},ViewId:{DOCS_VIDEOS:'videos'}}};
    const append=document.head.append.bind(document.head);document.head.append=(...nodes)=>{if(nodes[0]?.src==='https://apis.google.com/js/api.js'){queueMicrotask(()=>nodes[0].onload());return;}return append(...nodes)};
  })()`);
  await fill('https://drive.google.com/file/d/draft_A/view?resourcekey=key_A');
  const beforePicker=commands.filter(call=>call==='POST /v1/projects').length;
  const removePicked=`document.querySelector('#import-form button[aria-label="Remove selected video"]')`;
  await dclick('Browse');await waitUntil(`!!${removePicked}`,'Picker replaces draft A with the selected-video card');
  // The selected-video card replaces the picker card, divider and link field.
  assert.equal(await evaluate(`!document.querySelector('#drive-link')&&document.querySelector('#import-form').textContent.includes('Google Drive video')`),true,'picked file shows one selected-video card');
  assert.equal(commands.filter(call=>call==='POST /v1/projects').length,beforePicker,'Picker selection only changes draft');
  assert.equal(await evaluate(`${savedCheck}`),false,'Picker does not insert a metadata confirmation gate');
  await shots('picked');await click('Create project');await waitFor('Check usage');
  assert.deepEqual(JSON.parse(regressionCalls.at(-1).postData),{fileId:'picked_B',resourceKey:'key_B'},'picked file submits B with its resource key');
  await dclick('Change');await waitUntil(`!document.querySelector('#import-form button[type=button]').disabled&&!${removePicked}.disabled&&!${submitButton}.disabled`,'Picker finished');
  await evaluate(`${removePicked}.click()`);await waitUntil(`!!document.querySelector('#drive-link')&&document.querySelector('#drive-link').value===''`,'clearing the pick restores an empty link field');
  await fill('https://drive.google.com/file/d/edited_C/view?resourcekey=key_C');await click('Create project');await waitFor('Check usage');
  assert.deepEqual(JSON.parse(regressionCalls.at(-1).postData),{fileId:'edited_C',resourceKey:'key_C'},'clearing the pick and pasting C drops B and its resource key');
  evidence.push('Picker B replaces visible draft A with a selected-video card without validation/import; B key preserved; Change re-picks; Remove restores the link field and C replaces B');

  // Raw YouTube URL survives malformed response, reload, and a later definite rejection.
  const rawYoutube='https://youtu.be/abcdefghijk?si=Exact_CASE&t=17';
  const youtubeRegressionStart=regressionCalls.length;
  setRegression({id:'projects_raw_youtube',import:true,replies:['malformed',[422,'youtube_video_unavailable'],'lost']});
  await navigate('/projects');await click('New project');await waitUntil(`!!document.querySelector('input[value=youtube]')`,'import source choices');await evaluate(`document.querySelector('input[value=youtube]').click()`);await fill(rawYoutube);await click('Create project');await waitFor(uncertainCopy);
  const rawSaved=await evaluate(`JSON.parse(sessionStorage.getItem(Object.keys(sessionStorage).find(key=>key.startsWith('riflo:import:'))))`);
  assert.equal(rawSaved.submittedURL,rawYoutube);assert.deepEqual(rawSaved.input,{source:'youtube',url:rawYoutube});
  await reloadDocument();await click('Check import status');await waitFor(uncertainCopy);
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('#project-import p')).some(p=>p.textContent===${JSON.stringify(rawYoutube.replace(/^https:\/\//,''))})`),true,'saved check shows the exact raw URL');
  await dclick('Check import status');await waitFor('This YouTube video is unavailable.');
  assert.equal(await evaluate(`${locked}`),true);
  const rawCalls=regressionCalls.slice(youtubeRegressionStart);assert.equal(rawCalls.length,2);assert.equal(rawCalls[0].postData,rawCalls[1].postData);assert.equal(rawCalls[0].headers['Idempotency-Key'],rawCalls[1].headers['Idempotency-Key']);
  await evaluate(`Object.keys(sessionStorage).filter(key=>key.startsWith('riflo:import:')).forEach(key=>sessionStorage.removeItem(key))`);
  evidence.push('YouTube exact raw URL and UUID survive malformed response/reload/later provider rejection');
  setRegression(null);setState({imported:true});await navigate('/projects');await waitFor('A conversation worth keeping');assert.equal(await evaluate(`${firstCard}.getAttribute('href')`),'/projects/test_project');await shots('loaded');
  await checkAvailability();
  setState({listMode:'error'});await navigate('/projects');await waitUntil(`!!${listError}?.querySelector('button')`,'project list retry');await shots('error');setState({listMode:'ok'});await evaluate(`${listError}.querySelector('button').click()`);await waitFor('A conversation worth keeping');
  setState({driveMode:'error'});await navigate('/projects');await click('New project');await waitFor('Google Drive status is unavailable');await shots('drive-unavailable');setState({driveMode:'ok'});await waitUntil(`Array.from(document.querySelectorAll('#project-import button')).some(b=>!b.disabled&&b.textContent.includes('Try again'))`,'source-local Drive retry');await evaluate(`Array.from(document.querySelectorAll('#project-import button')).find(b=>b.textContent.includes('Try again')).click()`);await waitFor('Google Drive link');
  await evaluate(`document.querySelector('input[value=youtube]').click()`);await fill('https://youtu.be/abcdefghijk');await click('Create project');await waitUntil(`!!${feedback}`,'denied YouTube source');assert.equal(await evaluate(`${feedback}.textContent.includes('private fixture')`),false);await shots('youtube-denied');await click('Create project');await waitFor(uncertainCopy);await shots('youtube-uncertain');
  const youtubeSaved=await evaluate(`JSON.parse(sessionStorage.getItem(Object.keys(sessionStorage).find(key=>key.startsWith('riflo:import:'))))`);assert.deepEqual(youtubeSaved.input,{source:'youtube',url:'https://youtu.be/abcdefghijk'});assert.equal(youtubeSaved.submittedURL,'https://youtu.be/abcdefghijk');
  await evaluate(`Object.keys(sessionStorage).filter(key=>key.startsWith('riflo:import:')).forEach(key=>sessionStorage.removeItem(key))`);
  setState({youtubeOnly:true});await navigate('/projects');await click('New project');await waitFor('YouTube link');assert.equal(await evaluate(`document.querySelector('input[value=drive]').disabled`),true);await shots('youtube-only');
  setState({expired:true});await navigate('/projects');await waitFor('Your access has expired.');assert.equal(await evaluate(`document.querySelector('[aria-controls="project-import"]').disabled`),true);await shots('expired');
  const eligible={trial:{state:'eligible',startsAt:null,expiresAt:null},paid:{state:'none',plan:null,startsAt:null,expiresAt:null,cancelAtPeriodEnd:false,nextPlan:null},nextChangeAt:null};
  setState({lifecycleCapabilities:{lifecycle:eligible,subscription:{active:false,reason:'trial_eligible',expiresAt:null},intake:{available:false,reason:'trial_activation_disabled'}}});
  await navigate('/projects');await waitUntil(`document.querySelector('[aria-controls="project-import"]')?.disabled===true`,'eligible account respects disabled activation gate');
  setState({lifecycleCapabilities:{lifecycle:eligible,subscription:{active:true,reason:'active',expiresAt:null},intake:{available:false,reason:'intake_unavailable'}}});
  await navigate('/projects');await waitUntil(`document.querySelector('[aria-controls="project-import"]')?.disabled===true`,'explicit unavailable intake overrides active subscription');
  setState({lifecycleCapabilities:{lifecycle:eligible,subscription:{active:false,reason:'trial_eligible',expiresAt:null},intake:{available:true,reason:'trial_eligible'}}});
  const beforePreparation=commands.length;
  await navigate('/projects');await waitUntil(`document.querySelector('[aria-controls="project-import"]')?.disabled===false`,'eligible account can prepare import');
  await click('New project');await waitFor('YouTube link');await fill('https://youtu.be/abcdefghijk');
  assert.equal(await evaluate(`${submitButton}.disabled`),false,'eligible draft can be submitted');
  assert.deepEqual(commands.slice(beforePreparation).filter(call=>call.startsWith('POST ')),[],'browsing and drafting send no import or activation command');
  assert.equal(eligible.trial.startsAt,null);
  await closeImport();
  // Deliberately leave lifecycle identity unchanged: copy follows the server's effective bounds.
  for (const [maxSourceSeconds,maxSourceBytes,copy] of [[1800,3e9,'30 minutes · 3 GB'],[2700,5e9,'45 minutes · 5 GB'],[3600,6e9,'1 hour · 6 GB'],[1800,2*1024**3,'30 minutes · 2.147 GB']]) {
    setState({lifecycleCapabilities:{lifecycle:eligible,subscription:{active:false,reason:'trial_eligible',expiresAt:null},intake:{available:true,reason:'trial_eligible'},operationalLimits:{maxSourceSeconds,maxSourceBytes}}});
    await reloadDocument();await click('New project');
    await waitUntil(`!!Array.from(document.querySelectorAll('#import-form p')).find(p=>p.textContent.startsWith('Up to'))`,'fresh backend source bounds');
    assert.equal((await evaluate(`Array.from(document.querySelectorAll('#import-form p')).find(p=>p.textContent.startsWith('Up to')).textContent`)).replace(/\s+/g,' ').trim(),`Up to ${copy.split(' · ')[0]} · Public or unlisted videos you have permission to use`,'YouTube shows duration only; size and formats are Drive limits');
    await closeImport();
  }
  evidence.push('server-selected trial/lower/higher/legacy source durations rendered on the YouTube line, independently of lifecycle identity');
  setState({lifecycleCapabilities:null});
  evidence.push('eligible activation-disabled gate; enabled drafting without import/activation command');
  evidence.push('cold loading/empty/loaded/error/retry','native source arrow keys','keyboard open and Escape focus return','associated label and inline errors','44px targets and mobile 16px input','forced-color input focus','same-frame submission duplicate guards','close during held request preserves unknown outcome; exact replay across reload including resource key','backend allowance first rejection versus uncertain rejection','Drive unavailable/retry','YouTube denied/retry and Drive unconfigured','desktop/mobile light/dark');
  assert.equal(commands.some(call=>call.endsWith('/validate')),false,'direct import makes no metadata precheck request');
  await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'projects-checks.json'),JSON.stringify(evidence,null,2));
  console.log('PASS: Projects list and import controls, direct submission, duplicate guards, exact replay, source recovery, backend gates, keyboard/focus and desktop/mobile light/dark.');
}
