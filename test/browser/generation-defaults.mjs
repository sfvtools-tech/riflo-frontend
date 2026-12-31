import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
export async function checkGenerationDefaults({command,evaluate,navigate,waitFor,waitUntil,capture,sleep,commands,holdReads,releaseReads}) {
  const loadingGeometry=[];
  for(const theme of ['light','dark']) for(const width of [375,600,601,1440]) {
    await command('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width<601});
    await evaluate(`localStorage.setItem('riflo:appearance','${theme}')`);
    holdReads.add('/v1/generation-defaults');await navigate('/settings');
    await waitUntil(`!!document.querySelector('[aria-label="Loading generation defaults"]')`,'six-row defaults loading');
    const loadingSectionHeight=await evaluate(`document.querySelector('[aria-labelledby="generation-defaults-heading"]').getBoundingClientRect().height`);
    const loading=await evaluate(`Array.from(document.querySelector('[aria-label="Loading generation defaults"]').children).slice(0,6).map(e=>{const label=e.querySelector('summary'),r=document.createRange();r.selectNodeContents(label);return {top:e.getBoundingClientRect().top,height:e.getBoundingClientRect().height,labelLeft:r.getBoundingClientRect().left}})`);
    await releaseReads();await waitUntil(`!!document.querySelector('#defaults-blogs-length')`,'defaults rows loaded');
    assert.equal(await evaluate(`Array.from(document.querySelectorAll('[aria-labelledby="generation-defaults-heading"] details[open]')).map(e=>e.querySelector('#defaults-x_posts-mode')?'x_posts':'other').join()`),'x_posts','X post starts expanded');
    await evaluate(`document.querySelectorAll('[aria-labelledby="generation-defaults-heading"] details').forEach(e=>{e.open=false})`);
    const loaded=await evaluate(`Array.from(document.querySelector('[aria-labelledby="generation-defaults-heading"]').querySelectorAll(':scope > div > details')).map(e=>{const label=e.querySelector('summary'),r=document.createRange();r.selectNodeContents(label);return {top:e.getBoundingClientRect().top,height:e.getBoundingClientRect().height,labelLeft:r.getBoundingClientRect().left}})`);
    const loadedSectionHeight=await evaluate(`document.querySelector('[aria-labelledby="generation-defaults-heading"]').getBoundingClientRect().height`);
    assert.equal(loadedSectionHeight,loadingSectionHeight,'defaults actions keep total section height');
    assert.equal(loading.length,6);assert.deepEqual(loaded,loading,'defaults loading matches the six closed rows');
    loadingGeometry.push({theme,width,loading,loaded,loadingSectionHeight,loadedSectionHeight});
  }
  await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'defaults-loading-geometry.json'),JSON.stringify(loadingGeometry,null,2));
  await navigate('/settings');
  await waitUntil(`document.getElementById('defaults-blogs-length')?.value === 'short'`,'Enabled defaults fixture loaded');
  await command('Emulation.setDeviceMetricsOverride',{width:375,height:1100,deviceScaleFactor:1,mobile:true});
  // Thread fields only show for a thread default.
  await evaluate(`(()=>{const input=document.getElementById('defaults-x_posts-mode');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(input,'thread');input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitUntil(`!!document.getElementById('defaults-x_posts-maxPosts')`,'thread default fields');
  await evaluate(`document.getElementById('defaults-x_posts-maxPosts').closest('details').open=true;document.querySelector('.firebase-emulator-warning')?.remove()`);
  const missingFields = await evaluate(`['maxPosts','numbering'].map(field=>{const input=document.getElementById('defaults-x_posts-'+field);const style=getComputedStyle(input);const canvas=document.createElement('canvas');const context=canvas.getContext('2d');context.font=style.font;return {field,text:input.selectedOptions[0].text,textWidth:context.measureText(input.selectedOptions[0].text).width,available:input.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight),hint:input.getAttribute('aria-describedby')}})`);
  for(const field of missingFields) {
    assert.equal(field.text,'Not set');
    assert.ok(field.textWidth<=field.available,`${field.field} placeholder fits at 375px`);
    assert.equal(field.hint,null,'Saved defaults carry no helper hints');
  }
  assert.deepEqual(await evaluate(`['mode','maxPosts','numbering'].map(field=>document.querySelector('label[for=defaults-x_posts-'+field+']').textContent)`),['Format','Max posts','Numbering'],'Saved defaults use short field labels');
  assert.equal(await evaluate(`document.querySelector('#defaults-x_posts-maxPosts option[value="5"]')?.textContent`),'Up to 5','Saved count options drop the unit');
  await capture('empty-thread-defaults-375');
  // Personal and Brand are tabs of the Settings hub, inside the persistent studio shell.
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
  const link=path=>`(()=>{const a=document.querySelector('nav[aria-label="Settings sections"] a[href="${path}"]');if(!a.checkVisibility())throw Error('settings tab hidden');return a})()`;
  const discard=`document.querySelector('dialog.confirm-dialog[open]')`;
  const discardAction=label=>`[...${discard}.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(label)}).click()`;
  await evaluate(`window.__settingsSidebar=document.querySelector('.sidebar');document.getElementById('defaults-blogs-length').closest('details').open=true;(()=>{const input=document.getElementById('defaults-blogs-length');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(input,'long');input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitUntil(`Array.from(document.querySelectorAll('button')).some(button=>button.textContent==='Save defaults'&&!button.disabled)`,'Changed defaults are dirty');
  await evaluate(`${link('/settings/brand')}.click()`);
  await waitUntil(`!!${discard}`,'Dirty navigation opens the discard dialog');
  assert.equal(await evaluate(`${discard}.innerText.includes('Discard unsaved changes?')&&${discard}.innerText.includes('You have unsaved edits in Generation defaults. Leaving this page will discard them.')`),true,'Shared discard dialog copy');
  await evaluate(discardAction('Keep editing'));
  await waitUntil(`!${discard}`,'Keep editing closes the dialog');
  assert.equal(await evaluate('location.pathname'),'/settings','Cancelled internal link keeps General open');
  assert.equal(await evaluate(`document.getElementById('defaults-blogs-length').value`),'long','Cancelled navigation retains the unsaved choice');
  await evaluate(`${link('/settings')}.click()`);await sleep(100);
  assert.equal(await evaluate(`!${discard}`),true,'Same-page link does not prompt');
  await evaluate(`${link('/settings/brand')}.click()`);
  await waitUntil(`!!${discard}`,'Dirty navigation prompts again');
  await evaluate(discardAction('Discard changes'));
  await waitFor('Brand or creator name');
  assert.equal(await evaluate('location.pathname'),'/settings/brand','Confirmed internal link navigates');
  assert.equal(await evaluate(`document.querySelector('.sidebar')===window.__settingsSidebar`),true,'Navigation used the existing studio shell');
  await evaluate(`${link('/settings')}.click()`);
  await waitUntil(`document.getElementById('defaults-blogs-length')?.value === 'short'`,'Re-entry reads saved values');
  await evaluate(`${link('/settings/brand')}.click()`);
  await waitFor('Brand or creator name');
  assert.equal(await evaluate(`!${discard}`),true,'Clean defaults do not prompt');
  assert.equal(await evaluate('location.pathname'),'/settings/brand','Clean defaults do not block navigation');
  assert.equal(commands.filter(call=>call==='PUT /v1/generation-defaults').length,0,'Navigation never saves implicitly');
  await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'generation-defaults-navigation.json'),JSON.stringify({cancelPreservesDraft:true,confirmNavigates:true,samePageDoesNotPrompt:true,cleanNavigation:true,persistentShell:true,implicitWrites:0,missingThreadPlaceholders:missingFields},null,2));
}
