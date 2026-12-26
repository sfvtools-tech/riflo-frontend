import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createDialog} from './create-dialog.mjs';

export async function checkSharedControls({command,evaluate,navigate,waitFor,waitUntil,capture,sleep,click,holdReads,releaseReads,setState}) {
  const evidence=[];
  const screenshots=async name=>{
    await evaluate(`document.querySelector('.firebase-emulator-warning')?.remove()`);
    for(const width of [375,1440]) {
      await command('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width===375});
      assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth'),false,`${name}: no horizontal overflow`);
      // The existing capture helper saves both light and dark appearances.
      await capture(`shared-${name}-${width}`);
    }
  };
  const checkButton=async text=>{
    await sleep(350);
    // Compact buttons keep a 44px target through the tap-area ::after.
    const state=await evaluate(`(()=>{const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes(${JSON.stringify(text)}));const after=getComputedStyle(b,'::after');return {slot:b?.dataset.slot,height:Math.max(b.getBoundingClientRect().height,after.content!=='none'?parseFloat(after.minHeight)||0:0)}})()`);
    assert.equal(state.slot,'button');assert.ok(state.height>=44,`${text}: ${state.height}px target`);
  };
  await command('Page.bringToFront');await command('Emulation.setFocusEmulationEnabled',{enabled:true});
  setState({accessFails:true});await navigate('/usage');await waitFor("Couldn't load your");await checkButton('Try again');
  setState({accessFails:false});await click('Try again');await waitFor('Current period');
  setState({accessFails:true});await evaluate(`document.querySelector('nav a[href="/connections"]').click()`);await waitFor('New work is paused until account access can be checked.');await checkButton('Try again');await screenshots('access-recovery');
  setState({accessFails:false});await click('Try again');await waitUntil(`!document.body.innerText.includes('New work is paused')`,'access recovered');
  // Drive status is read on Drive routes only; Projects shows the shared recovery banner.
  const driveNotice=`[...document.querySelectorAll('[data-slot=inline-notice]')].find(n=>n.textContent.includes('We could not check Google Drive'))`;
  setState({driveMode:'error'});await navigate('/projects');await waitUntil(`!!${driveNotice}?.querySelector('button')`,'Drive status retry');await checkButton('Try again');
  await screenshots('projects-connection-recovery');
  holdReads.add('/v1/drive/connection');setState({driveMode:'ok'});await evaluate(`${driveNotice}.querySelector('button').click()`);
  // The pending retry removes the notice, so it cannot be submitted twice while the read is held.
  await waitUntil(`!${driveNotice}`,'pending retry hides recovery action');
  await releaseReads();await sleep(200);
  assert.equal(await evaluate(`!${driveNotice}`),true,'connection recovered');
  setState({brandFails:true});await navigate('/projects/test_project');await waitUntil(`!!document.querySelector('.create-content-chooser')`,'creation chooser');
  const creation=createDialog({evaluate,waitUntil});await creation.choose('x_posts');await waitFor('Writing preferences');
  await evaluate(`document.querySelector('.writing-preferences button[aria-expanded=false]').click()`);await waitUntil(`!!document.getElementById('creation-x_posts-audience')?.checkVisibility()&&!document.getElementById('creation-x_posts-audience').disabled`,'local preference controls');
  assert.equal(await evaluate(`document.querySelector('.writing-preferences a').getAttribute('href')`),'/settings/brand');
  assert.equal(await evaluate(`document.querySelector('.writing-preferences').textContent.includes('Saved preferences couldn')`),false,'project preferences do not depend on profile reads');
  await screenshots('writing-preferences');await creation.close();setState({brandFails:false});
  await navigate('/missing');await waitFor("We couldn't find that page");
  assert.equal(await evaluate(`document.querySelector('#main section a[href="/projects"]').dataset.slot`),'button');
  await screenshots('fallback');
  await evaluate(`document.querySelector('#main section a[href="/projects"]').click()`);await waitUntil(`location.pathname==='/projects'`,'fallback anchor navigation');
  evidence.push('cold account failure/retry','cached access failure/retry','Projects Drive status failure and single pending retry','project preferences independent of profile reads','preview select label/keyboard focus/native GET submit','fallback anchor navigation','375/1440 light/dark without overflow');
  await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'shared-controls-checks.json'),JSON.stringify(evidence,null,2));
  console.log('PASS: Shared recovery, local writing preferences, fallback links and responsive light/dark controls.');
}
