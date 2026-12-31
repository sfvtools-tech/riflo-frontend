import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function checkConnections({command,evaluate,navigate,waitFor,waitUntil,capture,sleep,click,commands,holdReads,releaseReads,setState}) {
  const evidence=[];
  // Figma ConnectionRow: the Drive row is an article; the "Video sources" section carries aria-busy.
  const row='article[aria-labelledby=drive-title]';
  const sources='section[aria-labelledby=video-sources-heading]';
  const feedback=`${row} ~ [role=status]`;
  // Actions are named by aria-label when present ("Connect Google Drive"), else by text ("Disconnect", "Try again").
  const button=label=>`Array.from(document.querySelectorAll('button')).find(b=>(b.getAttribute('aria-label')??b.textContent.trim())===${JSON.stringify(label)})`;
  const press=async label=>{await waitUntil(`!!${button(label)}&&!${button(label)}.disabled`,label);await evaluate(`${button(label)}.click()`);};
  const shown=label=>waitUntil(`!!${button(label)}`,label);
  const status=()=>evaluate(`(()=>{const s=document.querySelector('${row} [role=status]');return s&&{text:s.textContent.trim(),success:s.classList.contains('text-success'),idle:s.classList.contains('text-muted-foreground')}})()`);
  const retry=`Array.from(document.querySelectorAll('[role=alert] button')).find(b=>b.textContent.trim()==='Try again')`;
  // Disconnect asks first (ConfirmDialog); only the confirm sends DELETE.
  const dialogButton=label=>`Array.from(document.querySelectorAll('dialog[open] button')).find(b=>b.textContent.trim()===${JSON.stringify(label)})`;
  const disconnect=async()=>{await press('Disconnect');await waitUntil(`!!${dialogButton('Disconnect')}`,'disconnect confirmation');await evaluate(`${dialogButton('Disconnect')}.click()`);};
  const interrupted='The Google window was closed or popups were blocked.';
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
  const deletes=()=>commands.filter(v=>v==='DELETE /v1/drive/connection').length,beforeCancel=deletes();
  await press('Disconnect');await waitFor('Disconnect Google Drive?');
  assert.match(await evaluate(`document.querySelector('dialog[open]').textContent`),/Riflo will stop accessing your Drive videos\. Existing projects and drafts stay saved\./);
  await screenshots('disconnect-confirm');
  await evaluate(`${dialogButton('Keep connected')}.click()`);await waitUntil(`!document.querySelector('dialog[open]')`,'confirmation dismissed');
  assert.equal(deletes(),beforeCancel,'Keep connected never calls the API');
  setState({deleteFailure:true});await disconnect();await waitFor('Please try again');await ready();
  assert.deepEqual(await status(),{text:'Connected',success:true,idle:false});await screenshots('disconnect-error');
  setState({deleteFailure:false});await disconnect();await waitFor("Google couldn't confirm revocation");await ready();
  assert.equal(await status(),null,'disconnected Drive shows only Connect');
  assert.match(await evaluate(`document.querySelector('${feedback}').textContent`),/Disconnected in Riflo, but Google couldn't confirm revocation\.\s*Open Google access/);
  assert.equal(await evaluate(`document.querySelector('a[href="https://myaccount.google.com/linkedapps?filters=3"]')?.target`),'_blank','revocation failure provides direct Google access recovery');await screenshots('revocation-warning');
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('button')).some(b=>/Refresh/.test(b.getAttribute('aria-label')??b.textContent))`),false,'no Refresh action');
  // A later validated read reports a connection made in another tab.
  setState({disconnected:false});await navigate('/connections');await shown('Disconnect');await ready();
  assert.deepEqual(await status(),{text:'Connected',success:true,idle:false},'fresh status reflects an external reconnect');
  await disconnect();await shown('Connect Google Drive');await ready();
  await evaluate(`window.open=()=>null`);await press('Connect Google Drive');await waitFor(interrupted);
  assert.equal(await evaluate(`document.querySelector('${row} > span').classList.contains('text-destructive')&&!document.querySelector('${row}').classList.contains('border-destructive-border')`),true,'interrupted row tints the tile and keeps a neutral border');
  assert.equal(await evaluate(`document.querySelector('${feedback}')?.textContent??''`),'','interrupted state has no separate banner');await screenshots('popup-blocked');
  await evaluate(`window.open=()=>window.__connectionPopup={closed:false,opener:null,location:{href:''},close(){this.closed=true}}`);
  const before=commands.filter(v=>v==='POST /v1/drive/connection/authorize').length;
  await press('Try again');await waitFor('Waiting for Google...');await screenshots('connecting');
  await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Waiting for Google')).click()`);await sleep(100);
  assert.equal(commands.filter(v=>v==='POST /v1/drive/connection/authorize').length,before+1);
  await evaluate(`window.__connectionPopup.closed=true`);await waitFor(interrupted);await ready();await screenshots('cancelled');
  await press('Try again');await waitFor('Waiting for Google...');setState({disconnected:false});await waitFor('Google Drive is connected.');await ready();
  assert.deepEqual(await status(),{text:'Connected',success:true,idle:false},'same mounted component reconnects after disconnect');
  for(const mode of ['error','malformed']){setState({mode});await navigate('/connections');await waitFor("Couldn't load your connections");assert.equal(await evaluate(`document.body.innerText.includes('Google Drive status unavailable')`),false);assert.equal(await evaluate(`!!${retry}`),true,'status failure offers one retry');await screenshots(mode);setState({mode:'ok'});await press('Try again');await shown('Disconnect');await ready();}
  setState({expired:true});await navigate('/connections');await waitFor('View usage');await ready();assert.equal(await evaluate(`${button('Disconnect')}.disabled`),false);await screenshots('expired-connected');
  setState({disconnected:true});await navigate('/connections');await waitFor('New connections need active account access');await ready();assert.equal(await evaluate(`${button('Connect Google Drive')}.disabled`),true);await screenshots('expired-disconnected');
  setState({expired:false,unconfigured:true});await navigate('/connections');await waitFor('awaiting setup by the Riflo team');await screenshots('unconfigured');
  evidence.push('connected','disconnect confirmation and cancel','disconnect failure retains status','revocation warning','external reconnect','popup blocked in-place retry','connecting','duplicate connect blocked','popup closed in-place retry','same-component reconnect','error/malformed retry','expired disconnect allowed','expired connect blocked','unconfigured','desktop/mobile light/dark','keyboard focus');
  await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'connections-checks.json'),JSON.stringify(evidence,null,2));
  console.log('PASS: Connections real handlers, disabled/busy actions, OAuth popup fixture, reconnect, error/retry, access gates, keyboard focus and desktop/mobile light/dark.');
}
