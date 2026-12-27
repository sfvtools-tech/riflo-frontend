import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function checkProjectSettings({command,evaluate,navigate,reloadDocument,waitFor,waitUntil,capture,sleep,click,commands,releaseReads,setFixture,getFixture,streamEvidence}) {
  const path='/projects/detail_fixture/settings';
  const key=async(key,code,number)=>{for(const type of ['keyDown','keyUp'])await command('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:number,...(key==='Enter'?{text:'\r'}:{})});};
  const details=`document.querySelector('.project-workspace-page header button[aria-label="Project details"]')`;
  const drawer=`document.querySelector('dialog.sheet-panel[aria-label="Project details"]')`;
  const inspector=`document.querySelector('aside[aria-label="Project details"]')`;
  // Details content: inline inspector from 1024px, native drawer below.
  const panel=`(${inspector}??${drawer})`;
  const resize=async width=>{await command('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width===375});await evaluate(`document.querySelector('.firebase-emulator-warning')?.remove()`);await sleep(200);};
  // /settings renders the project workspace with Details open by default.
  await waitUntil(`!!document.querySelector('.project-workspace-page .project-state-skeleton')`,'settings loading route');
  await capture('project-settings-loading');
  await releaseReads(['/v1/projects/detail_fixture']);
  await waitFor('A conversation worth keeping');
  await waitFor('Delete project');
  await resize(1440);
  assert.equal(await evaluate(`!!${inspector}&&!${drawer}?.open`),true,'desktop Details is an inline inspector, not a modal');
  assert.equal(await evaluate(`getComputedStyle(${inspector}).width`),'304px','compiled inspector width');
  assert.equal(await evaluate(`getComputedStyle(${inspector}.querySelector('dl > div')).display`),'flex','compiled metadata layout');
  assert.equal(await evaluate(`${inspector}.innerText.includes('Origin')&&!${inspector}.querySelector('section p.break-words')`),true,'source rows without repeated title');
  await waitFor('Transcript\nAvailable');
  assert.equal(commands.filter(call=>call==='GET /v1/projects/detail_fixture').length,1,'one canonical cold project read');
  assert.equal(commands.some(call=>/\/v1\/(capabilities|usage|brand|drive\/connection)$/.test(call)),false,'settings avoids account reads');
  for(const theme of ['light','dark']) {
    await evaluate(`document.documentElement.dataset.theme='${theme}'`);
    for(const width of [375,1440]) {
      await resize(width);await capture(`project-settings-${theme}-${width}`);
      assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),true,'settings fits viewport');
      assert.equal(await evaluate(width===375?`${drawer}.open&&!${inspector}`:`!!${inspector}&&!${drawer}.open`),true,`${width}px Details surface`);
    }
  }
  const original=await evaluate(`(()=>{const a=${panel}.querySelector('a[target="_blank"]');return a&&{href:a.href,rel:a.rel}})()`);
  assert.equal(original.href,'https://drive.google.com/file/d/test_video/view');assert.match(original.rel,/noopener/);
  await evaluate(`${panel}.querySelector('button[aria-label="Close project details"]').click()`);
  await waitUntil(`location.pathname==='/projects/detail_fixture'&&!${inspector}`,'closing settings Details returns to the project');
  await waitFor('Saved content');
  for(const width of [375,1440]) {
    await resize(width);
    await capture(`project-settings-main-${width}`);
    // Small icon buttons keep a 44px target through the tap-area ::after.
    assert.equal(await evaluate(`(()=>{const b=${details};const r=b.getBoundingClientRect(),a=getComputedStyle(b,'::after');return Math.max(r.width,parseFloat(a.minWidth)||0)>=44&&Math.max(r.height,parseFloat(a.minHeight)||0)>=44&&r.right<=innerWidth})()`),true,'details control is accessible and fits header');
  }
  assert.equal(await evaluate(`Math.round(${details}.getBoundingClientRect().width)`),32,'desktop Details toggle is 32px icon-only');
  assert.equal(await evaluate(`!document.querySelector('.project-source-details,.source-original-link')&&!${drawer}.open&&!${inspector}&&[...document.querySelectorAll('.project-workspace-page button')].filter(b=>b.textContent.includes('Delete project')).every(b=>!b.checkVisibility())`),true,'source metadata and deletion left main project surface');
  await evaluate(`${details}.click()`);await waitUntil(`!!${inspector}&&!${drawer}.open`,'desktop toggle opens inline inspector');
  assert.equal(await evaluate(`${details}.getAttribute('aria-expanded')`),'true');
  await evaluate(`${details}.click()`);await waitUntil(`!${inspector}`,'desktop toggle closes inspector');
  await resize(375);
  await evaluate(`${details}.focus()`);
  await key('Enter','Enter',13);await waitUntil(`${drawer}.open&&${drawer}.contains(document.activeElement)`,'details drawer owns focus');
  assert.equal(await evaluate(`${drawer}.innerText.includes('Delete project')&&${drawer}.innerText.includes('Source video')`),true,'details drawer carries source and deletion');
  assert.equal(await evaluate(`${details}.getAttribute('aria-expanded')`),'true');
  await key('Escape','Escape',27);await waitUntil(`!${drawer}.open`,'Escape closes details');
  await waitUntil(`document.activeElement===${details}`,'closing details restores trigger focus');
  assert.equal(await evaluate(`location.pathname`),'/projects/detail_fixture','details drawer keeps project route');
  await resize(1440);
  const spaLink=href=>evaluate(`(()=>{const a=document.createElement('a');a.href=${JSON.stringify(href)};document.body.append(a);a.click();a.remove()})()`);
  await spaLink(path);await waitFor('Delete project');
  assert.equal(await evaluate(`location.pathname`),path,'settings route remains linkable');
  assert.equal(await evaluate(`!!${inspector}`),true,'linking to settings opens Details over the same workspace');
  assert.equal(await evaluate(`document.querySelector('nav a[aria-current=page]')?.textContent.trim()`),'Projects');
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await reloadDocument();await waitFor('Delete project');await capture('project-settings-reduced-motion');
  getFixture().availabilityBroken=true;await reloadDocument();await waitFor('Availability could not be checked.');
  assert.equal(await evaluate(`!!${inspector}.querySelector('button[aria-haspopup=dialog]')`),true,'availability failure preserves settings controls');
  getFixture().availabilityBroken=false;
  await evaluate(`[...${inspector}.querySelectorAll('button')].find(b=>b.textContent==='Retry availability').click()`);await waitFor('Transcript\nAvailable');
  getFixture().projectBroken=true;await reloadDocument();await waitUntil(`!!document.querySelector('.project-workspace-page section[role=alert]')`,'load failure');
  assert.equal(await evaluate(`!document.querySelector('.project-workspace-page header')`),true,'load failure has no placeholder header');
  await capture('project-settings-error');
  getFixture().projectBroken=false;
  await evaluate(`document.querySelector('.project-workspace-page section[role=alert] button').click()`);await waitFor('Delete project');
  getFixture().deleted=true;await reloadDocument();await waitFor("This project isn't available");
  assert.equal(await evaluate(`!document.querySelector('.project-workspace-page header')&&[...document.querySelectorAll('button')].some(b=>b.textContent==='Switch account')&&!!document.querySelector('a[href="/projects"]')`),true,'unavailable project offers recovery without the workspace header');
  assert.equal(await evaluate(`!!document.querySelector('.project-workspace-page button[aria-haspopup=dialog]')`),false,'unavailable project has no deletion');await capture('project-settings-not-found');
  getFixture().deleted=false;
  setFixture({mode:'ready',importing:true,empty:true});await navigate('/projects/detail_fixture');await waitFor('Importing your video');
  await waitUntil(`!!${details}`,'active project details control');
  const active=streamEvidence.filter(item=>item.path.includes('/detail_fixture/')&&!item.closed);
  assert.ok(active.length>0,'main owns active import stream');
  await spaLink(path);await waitFor('Delete project');await sleep(300);
  assert.ok(active.every(item=>!item.closed),'opening Details keeps the workspace import observer');
  await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'project-settings-checks.json'),JSON.stringify({directAuthLoad:true,loadingErrorRetryNotFound:true,nativeKeyboard:true,metadataMoved:true,responsiveThemes:true,inlineInspector:true,drawerRoute:true,requests:commands},null,2));
  console.log('PASS: Project settings opens Details over the workspace (desktop inline inspector, drawer below 1024px), closes to the project, metadata, loading/error/retry/unavailable and responsive themes.');
}
