import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function checkProjectMotion({command,evaluate,waitUntil,releaseReads,holdReads,setState}) {
  const evidence=[];
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const media=motion=>command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:motion}]});
  const load=()=>command('Page.navigate',{url:'http://127.0.0.1:5188/projects'});
  const key=async(key,code,number)=>{for(const type of ['keyDown','keyUp'])await command('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:number,...(key==='Enter'?{text:'\r'}:{})});};
  // Figma "New project" is a modal dialog (bottom sheet below md/768px). Below lg the page header button is hidden and the topbar "New" launches it.
  const launcher=`[document.querySelector('[aria-controls="project-import"]'),...document.querySelectorAll('.topbar button')].find(el=>el&&el.getClientRects().length&&/^(New|New project)$/.test(el.textContent.trim()))`;
  const open=async()=>{await evaluate(`${launcher}.click()`);await waitUntil(`document.querySelector('.import-dialog')?.open&&!!document.querySelector('#drive-link')`,'import dialog open');};
  const close=async()=>{await evaluate(`document.querySelector('.import-dialog button[aria-label=Close]').click()`);await waitUntil(`!document.querySelector('.import-dialog').open&&!document.querySelector('#project-import')`,'import dialog closed');};
  const fill=value=>evaluate(`(()=>{const input=document.querySelector('#drive-link');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const check=()=>evaluate(`document.querySelector('#import-form').requestSubmit()`);
  const alert=`document.querySelector('#project-import [role=alert]')`;
  // The first block below the page header: the skeleton while cold, then the search/filter row.
  const rects=()=>evaluate(`(()=>{const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {top:r.top,left:r.left,right:r.right,width:r.width,height:r.height,bottom:r.bottom}};const library=document.querySelector('.project-library');return {heading:rect(library?.firstElementChild),content:rect(library&&[...library.children].find((e,i)=>i>0&&e.tagName!=='DIALOG')),dialog:rect(document.querySelector('.import-dialog[open]')),box:(d=>d&&{width:d.offsetWidth,height:d.offsetHeight})(document.querySelector('.import-dialog[open]')),input:rect(document.querySelector('#drive-link')),picker:rect(document.querySelector('#import-form button[type=button]')),submit:rect(document.querySelector('button[type=submit][form=import-form]')),viewport:{width:innerWidth,height:innerHeight},overflow:document.documentElement.scrollWidth>innerWidth}})()`);
  const running=`[...document.querySelectorAll('.import-dialog, .import-dialog *')].flatMap(e=>e.getAnimations()).filter(a=>a.playState==='running').length`;
  for(const theme of ['light','dark']) for(const width of [375,767,768,1440]) {
    const sheet=width<768;
    await command('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:sheet});
    await media('reduce');
    await evaluate(`localStorage.setItem('riflo:appearance',${JSON.stringify(theme)})`);
    holdReads.add('/v1/capabilities');holdReads.add('/v1/projects');holdReads.add('/v1/drive/connection');
    await load();await waitUntil(`!!document.querySelector('[aria-label="Loading projects"]')`,'cold library shell');
    const cold=await rects();
    await releaseReads(['/v1/capabilities']);await waitUntil(`document.querySelector('[aria-controls="project-import"]')?.disabled===false&&!!document.querySelector('[aria-label="Loading projects"]')`,'library with held list');
    const listLoading=await rects();
    assert.ok(Math.abs(cold.content.top-listLoading.content.top)<1,`${width} ${theme}: capability handoff preserves list position`);
    assert.equal(await evaluate(`document.querySelectorAll('#main [data-slot=inline-notice]').length`),0,'checking Drive does not insert a temporary page band');
    await releaseReads();await waitUntil(`!!document.querySelector('ul[aria-label="All projects"]')&&!document.querySelector('[aria-controls="project-import"]').disabled`,'loaded list');
    const loaded=await rects();assert.ok(Math.abs(loaded.content.top-cold.content.top)<1,'loaded list matches cold geometry');
    await media('no-preference');await evaluate('window.__motion=[]');await open();
    // The sheet slides (translateY) and desktop settles (opacity/scale) on the compositor; layout size must never change mid-transition.
    const frames=[await rects()];for(const ms of [60,80,80])frames.push((await sleep(ms),await rects()));
    await waitUntil(`${running}===0`,'import dialog settled');const opened=await rects();
    for(const frame of frames)assert.deepEqual(frame.box,opened.box,`${width}: opening never animates dialog layout`);
    assert.equal(opened.overflow,false);
    assert.ok(opened.dialog.left>=0&&opened.dialog.right<=width&&opened.dialog.bottom<=opened.viewport.height+0.5,'dialog stays within the viewport');
    if(sheet){
      assert.ok(Math.abs(opened.dialog.bottom-opened.viewport.height)<1&&Math.abs(opened.dialog.width-width)<1,'mobile import is a full-width bottom sheet');
      // Browse fills the stacked picker card above the link field.
      assert.ok(opened.picker.bottom<=opened.input.top,'Picker card sits above the link field');
      assert.ok(Math.abs((opened.picker.left-opened.input.left)-(opened.input.right-opened.picker.right))<1,'Browse is centered full-width in its card');
      for(const target of ['input','picker','submit'])assert.ok(opened[target].height>=44,`${width}: ${target} keeps a 44px touch target`);
    } else {
      assert.ok(opened.picker.bottom<=opened.input.top,'Picker card sits above the link field');assert.ok(opened.picker.right<opened.input.right&&opened.picker.right>opened.input.right-24,'Browse ends the picker card row');
      assert.ok(opened.input.height>=40,`${width}: link field keeps the 40px desktop control height`);
      assert.ok(opened.picker.height>=32,`${width}: Browse keeps the 32px compact card action`);
      assert.ok(opened.submit.height>=36,`${width}: submit keeps the 36px desktop CTA height`);
    }
    const animations=await evaluate(`window.__motion.filter(r=>/import|dialog/.test(String(r.target)))`);
    assert.ok(animations.every(row=>row.frames.every(f=>Math.abs(f.height-row.frames[0].height)<1)),'opening never animates height');
    assert.equal(await evaluate(running),0,'settled import dialog has no running animation');
    await fill('https://example.com/not-drive');await check();await waitUntil(`!!${alert}`,'inline invalid link');await sleep(360);
    const invalid=await rects();assert.equal(invalid.overflow,false);assert.ok(invalid.dialog.bottom<=invalid.viewport.height+0.5,'inline error keeps the dialog in view');
    await fill('https://drive.google.com/file/d/test_video/view');await waitUntil(`!${alert}`,'valid draft clears inline feedback');await sleep(360);
    const confirmed=await rects();assert.equal(await evaluate(running),0);
    // Switching source glides #project-import's height (clipped only mid-glide) while the panel still fades in; it settles with nothing running.
    const tab=value=>`document.querySelector('input[name=video-source][value=${value}]').click()`;
    const glide=value=>evaluate(`new Promise(done=>{const s=document.querySelector('#project-import');const from=s.getBoundingClientRect().height;${tab(value)};const seen=[];const t0=performance.now();const tick=()=>{seen.push({h:s.getBoundingClientRect().height,clip:getComputedStyle(s).overflow==='clip',fade:s.querySelector('fieldset + div')?.getAnimations().length>0});performance.now()-t0<120?requestAnimationFrame(tick):done({from,seen})};tick();})`);
    const toYoutube=await glide('youtube');await waitUntil(`${running}===0`,'source glide settled');
    const to=await evaluate(`document.querySelector('#project-import').getBoundingClientRect().height`);
    assert.ok(Math.abs(toYoutube.from-to)>=1,`${width}: Drive and YouTube differ in height`);
    assert.ok(toYoutube.seen.some(f=>Math.min(toYoutube.from,to)+1<f.h&&f.h<Math.max(toYoutube.from,to)-1&&f.clip),`${width}: Drive → YouTube glides height with clipping`);
    assert.ok(toYoutube.seen.some(f=>f.fade),`${width}: panel still fades in during the height glide`);
    assert.notEqual(await evaluate(`getComputedStyle(document.querySelector('#project-import')).overflow`),'clip','settled glide leaves no clipping');
    await media('reduce');const reduced=await glide('drive');await media('no-preference');
    assert.equal(await evaluate(running),0,'reduced-motion source switch has nothing running');
    assert.ok(reduced.seen.every(f=>Math.abs(f.h-reduced.seen[0].h)<1&&!f.clip),'reduced-motion source switch snaps height');
    await close();await open();await close();await open();await close();
    assert.equal(await evaluate(`!!document.querySelector('#project-import')`),false,'rapid open/close settles closed');await sleep(360);assert.equal(await evaluate(running),0,'rapid open/close exit transition settles');
    await open();await media('reduce');await sleep(50);
    assert.equal(await evaluate(running),0,'changing reduced motion leaves nothing animating');
    await close();
    await evaluate('window.__motion=[]');await open();await sleep(40);await close();await sleep(40);
    assert.equal(await evaluate(`window.__motion.filter(r=>/import|dialog/.test(String(r.target))).length`),0,'reduced motion open/close is immediate');
    // Keyboard: the visible launcher opens the dialog, Escape closes it and focus returns to that launcher.
    await evaluate(`window.__launcher=${launcher};window.__launcher.focus()`);await key('Enter','Enter',13);
    await waitUntil(`document.querySelector('.import-dialog')?.open&&!!document.querySelector('#drive-link')`,'keyboard opened import');
    await evaluate(`document.querySelector('#drive-link').focus()`);await key('Escape','Escape',27);
    await waitUntil(`!document.querySelector('#project-import')`,'Escape closes import');
    assert.equal(await evaluate(`document.activeElement===window.__launcher`),true,`${width}: Escape returns focus to the launcher`);
    evidence.push({theme,width,cold,listLoading,loaded,opened,invalid,confirmed,animations});
  }
  const listError=`document.querySelector('.project-library > [role=alert]')`;
  setState({listMode:'error'});await load();await waitUntil(`!!${listError}?.querySelector('button')`,'project error');
  setState({listMode:'ok'});await evaluate(`${listError}.querySelector('button').click()`);await waitUntil(`!!document.querySelector('ul[aria-label="All projects"]')&&!${listError}`,'project retry');
  const driveNotice=`[...document.querySelectorAll('#main [data-slot=inline-notice]')].find(e=>e.textContent.includes('We could not check Google Drive'))`;
  setState({driveMode:'error'});await load();await waitUntil(`!!${driveNotice}?.querySelector('button:not(:disabled)')`,'closed-import Drive recovery');
  setState({driveMode:'ok'});await evaluate(`${driveNotice}.querySelector('button').click()`);await waitUntil(`!${driveNotice}`,'Drive recovery');
  await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'project-motion-checks.json'),JSON.stringify(evidence,null,2));
  console.log('PASS: project skeleton geometry, modal import without layout animation, validation in view, rapid open/close, dynamic reduced motion, keyboard Escape focus return, Drive/list retries, responsive Picker 375/639/640/1440 light/dark.');
}
