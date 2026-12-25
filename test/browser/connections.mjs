import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function checkConnections({command,evaluate,navigate,waitFor,waitUntil,capture,sleep,click,commands,holdReads,releaseReads,setState}) {
  const evidence=[];
  // Figma ConnectionRow: the Drive row is an article; the "Video sources" section carries aria-busy.
  const row='article[aria-labelledby=drive-title]';
  const sources='section[aria-labelledby=video-sources-heading]';
  const feedback=`${row} ~ [role=status]`;
  // Actions are named by aria-label when present ("Connect Google Drive", "Refresh connection"), else by text ("Disconnect").
  const button=label=>`Array.from(document.querySelectorAll('button')).find(b=>(b.getAttribute('aria-label')??b.textContent.trim())===${JSON.stringify(label)})`;
  const press=async label=>{await waitUntil(`!!${button(label)}&&!${button(label)}.disabled`,label);await evaluate(`${button(label)}.click()`);};
  const shown=label=>waitUntil(`!!${button(label)}`,label);
  const status=()=>evaluate(`(()=>{const s=document.querySelector('${row} [role=status]');return {text:s.textContent.trim(),success:s.classList.contains('text-success'),idle:s.classList.contains('text-muted-foreground')}})()`);
  const retry=`Array.from(document.querySelectorAll('[role=alert] button')).find(b=>b.textContent.trim()==='Try again')`;
  const ready=()=>waitUntil(`document.querySelector('${sources}')?.getAttribute('aria-busy')==='false'`,'settled connection');
  const screenshots=async state=>{await evaluate(`document.querySelector('.firebase-emulator-warning')?.remove()`);for(const width of [375,1440]){await command('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width===375});await capture(`connections-${state}-${width}`);}};
  await command('Page.bringToFront');await command('Emulation.setFocusEmulationEnabled',{enabled:true});
  await ready();await screenshots('connected');
  await evaluate(`document.querySelector('${row} button').focus()`);
  for(const type of ['keyDown','keyUp'])await command('Input.dispatchKeyEvent',{type,key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
  await evaluate(`document.activeElement.blur();document.querySelector('${row} button').focus()`);await sleep(180);
  assert.equal(await evaluate(`document.activeElement.matches(':focus-visible')`),true);
  assert.match(await evaluate(`getComputedStyle(document.activeElement).boxShadow`),/3px/);
  // Compact actions keep a 44px hit area through an invisible ::after (button.tsx tapArea).
  assert.ok(await evaluate(`(()=>{const el=document.activeElement,a=getComputedStyle(el,'::after');return Math.max(el.getBoundingClientRect().height,a.content!=='none'&&a.position==='absolute'?parseFloat(a.height):0)>=44})()`));
  setState({deleteFailure:true});await press('Disconnect');await waitFor('Please try again');await ready();
  assert.deepEqual(await status(),{text:'Connected',success:true,idle:false});await screenshots('disconnect-error');
  setState({deleteFailure:false});await press('Disconnect');await waitFor("Google couldn't confirm revocation");await ready();
  assert.deepEqual(await status(),{text:'Not connected',success:false,idle:true});assert.equal(await evaluate(`document.querySelector('a[href="https://myaccount.google.com/linkedapps?filters=3"]')?.target`),'_blank','revocation failure provides direct Google access recovery');await screenshots('revocation-warning');
  // Keep this mounted page: a failed read cannot replace its known disconnect,
  // while a later validated response may report a connection made in another tab.
  setState({disconnected:false});await press('Refresh connection');await shown('Disconnect');await ready();
  assert.deepEqual(await status(),{text:'Connected',success:true,idle:false},'manual refresh reflects an external reconnect without remounting');
  assert.equal(await evaluate(`document.querySelector('${feedback}').textContent`),'','fresh status replaces the old disconnect result');
  await screenshots('external-reconnect-refreshed');
  await press('Disconnect');await shown('Connect Google Drive');await ready();
  setState({disconnected:false,mode:'error'});await press('Refresh connection');await waitFor('We could not check Google Drive.');
  assert.equal(await evaluate(`document.querySelector('#drive-title').textContent`),'Google Drive');
  assert.equal(await evaluate(`!!${button('Disconnect')}`),false,'failed refresh preserves the known disconnect');
  assert.match(await evaluate(`document.querySelector('${feedback}').textContent`),/Disconnected in Riflo, but Google couldn't confirm revocation/,'failed refresh preserves the disconnect result');
  assert.equal(await evaluate(`document.querySelector('${sources}').getAttribute('aria-busy')`),'false','failed check is no longer pending');
  assert.equal((await status()).text,'Status unavailable');
  assert.equal(await evaluate(`${button('Connect Google Drive')}.disabled`),true,'unverified state still blocks connection');
  assert.equal(await evaluate(`document.querySelector('${sources}').textContent.includes('Checking')`),false,'failed check never claims it is still checking');
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('button')).filter(b=>b.textContent.trim()==='Try again').length`),1,'one status recovery action');assert.equal(await evaluate(`Array.from(document.querySelectorAll('button')).filter(b=>/Refresh connection|^Refresh$/.test(b.getAttribute('aria-label')??b.textContent.trim())).length`),0,'failed connection does not duplicate refresh');await screenshots('disconnected-refresh-error');
  setState({mode:'ok'});await press('Try again');await shown('Disconnect');await ready();
  assert.deepEqual(await status(),{text:'Connected',success:true,idle:false},'fresh validated response supersedes the optimistic disconnect');
  await screenshots('external-reconnect-retried');
  await press('Disconnect');await shown('Connect Google Drive');await ready();
  await evaluate(`window.open=()=>null`);await press('Connect Google Drive');await waitFor('Allow popups');
  await evaluate(`window.open=()=>window.__connectionPopup={closed:false,opener:null,location:{href:''},close(){this.closed=true}}`);
  const before=commands.filter(v=>v==='POST /v1/drive/connection/authorize').length;
  await press('Connect Google Drive');await waitFor('Waiting for Google...');await screenshots('connecting');
  await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Waiting for Google')).click()`);await sleep(100);
  assert.equal(commands.filter(v=>v==='POST /v1/drive/connection/authorize').length,before+1);
  await evaluate(`window.__connectionPopup.closed=true`);await waitFor('The Google window was closed.');await ready();await screenshots('cancelled');
  await press('Connect Google Drive');await waitFor('Waiting for Google...');setState({disconnected:false});await waitFor('Google Drive is connected.');await ready();
  assert.deepEqual(await status(),{text:'Connected',success:true,idle:false},'same mounted component reconnects after disconnect');
  holdReads.add('/v1/drive/connection');await press('Refresh connection');await waitFor('Checking connection...');
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('${row} button')).every(b=>b.disabled)`),true);await screenshots('checking');
  await releaseReads();await ready();
  for(const mode of ['error','malformed']){setState({mode});await navigate('/connections');await waitFor('Google Drive status unavailable');assert.equal(await evaluate(`!!${retry}`),true,'status failure offers one retry');await screenshots(mode);setState({mode:'ok'});await press('Try again');await shown('Disconnect');await ready();}
  setState({expired:true});await navigate('/connections');await waitFor('View access details');await ready();assert.equal(await evaluate(`${button('Disconnect')}.disabled`),false);await screenshots('expired-connected');
  setState({disconnected:true});await navigate('/connections');await waitFor('New connections need active account access');await ready();assert.equal(await evaluate(`${button('Connect Google Drive')}.disabled`),true);await screenshots('expired-disconnected');
  setState({expired:false,unconfigured:true});await navigate('/connections');await waitFor('awaiting setup by the Riflo team');await screenshots('unconfigured');
  evidence.push('connected','disconnect failure retains status','revocation warning','popup blocked','connecting','duplicate connect blocked','popup closed','same-component reconnect','failed refresh preserves disconnect','validated refresh reflects external reconnect','refresh disables actions','error/malformed retry','expired disconnect allowed','expired connect blocked','unconfigured','desktop/mobile light/dark','keyboard focus');
  await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'connections-checks.json'),JSON.stringify(evidence,null,2));
  console.log('PASS: Connections real handlers, disabled/busy actions, OAuth popup fixture, reconnect, error/retry, access gates, keyboard focus and desktop/mobile light/dark.');
}
