import assert from 'node:assert/strict';
import {readFile, readdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createDialog} from './create-dialog.mjs';
export async function checkThreads({command,evaluate,navigate,waitFor,waitUntil,capture,sleep,commands,outputs,setThreadAvailable}) {
  const start=commands.length;
  await navigate('/projects/thread_fixture');
  const creation=createDialog({evaluate,waitUntil});
  const viewer=`document.querySelector('.output-workspace article[tabindex]')`;
  await waitUntil(`${viewer}?.getAttribute('aria-label')==='X thread output'&&${viewer}.innerText.includes('6 posts')`,'six-post thread');
  assert.equal(await evaluate(`${viewer}.querySelectorAll('[aria-label="Thread posts"] > li').length`),6,'thread groups six delivered posts');
  await evaluate(`navigator.clipboard.writeText=async text=>{window.__copied=text}`);
  const click = text => evaluate(`Array.from(document.querySelectorAll('button')).find(button=>button.textContent.trim()===${JSON.stringify(text)}).click()`);
  await click('Copy thread');
  await waitFor('Copied');
  assert.equal(await evaluate('window.__copied'),outputs[0].text);
  await evaluate(`document.querySelector('[aria-label="Copy post 6"]').click()`);
  await waitUntil(`window.__copied===${JSON.stringify('6/6 '+outputs[0].data.posts[5])}`,'Individual post copy uses delivered count');
  await click('Download TXT');
  for(let i=0;i<100;i++) {
    if((await readdir(join(process.env.RIFLO_SMOKE_ARTIFACTS,'downloads'))).includes('x_posts.txt')) break;
    await sleep(50);
  }
  assert.equal(await readFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'downloads','x_posts.txt'),'utf8'),outputs[0].text);
  // Desktop thread gutter: each post's Copy sits outside the thread card.
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});await sleep(150);
  assert.equal(await evaluate(`(()=>{const list=${viewer}.querySelector('[aria-label="Thread posts"]').getBoundingClientRect();return [...${viewer}.querySelectorAll('[aria-label="Thread posts"] > li')].every((li,i)=>{const b=[...li.querySelectorAll('button[aria-label="Copy post '+(i+1)+'"]')].find(b=>b.checkVisibility());const r=b?.getBoundingClientRect();return b&&b.textContent.trim()==='Copy'&&r.left+r.width/2>list.right&&r.right<=innerWidth})})()`),true,'desktop per-post Copy sits in the outside gutter');
  for(const width of [375,1440]) {
    await command('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width===375});
    await capture(`thread-six-${width}`);
    if(width===375) {
      // Mobile replaces the draft rail with a sheet.
      await evaluate(`document.querySelector('.output-workspace button[aria-haspopup=dialog]').click()`);
      await waitUntil(`document.querySelector('dialog.sheet-panel[aria-label="X drafts"]')?.open`,'mobile draft sheet');
      assert.equal(await evaluate(`[...document.querySelector('dialog.sheet-panel[aria-label="X drafts"]').querySelectorAll('button')].filter(b=>b.textContent.includes('Thread ·')).length`),2,'sheet lists both drafts');
      await evaluate(`[...document.querySelector('dialog.sheet-panel[aria-label="X drafts"]').querySelectorAll('button')].filter(b=>b.textContent.includes('Thread ·'))[0].click()`);
      await waitUntil(`!document.querySelector('dialog.sheet-panel[aria-label="X drafts"]').open`,'choosing a draft closes the sheet');
    }
  }
  await evaluate(`[...document.querySelectorAll('.output-workspace nav[aria-label="X drafts"] button')].filter(b=>b.textContent.includes('Thread ·'))[1].click()`);
  await waitUntil(`${viewer}.innerText.includes('1 post')&&!${viewer}.innerText.includes('1 posts')`,'one-post thread');
  assert.equal(await evaluate(`document.querySelectorAll('[aria-label="Thread posts"] li').length`),1);
  await evaluate(`document.querySelector('[aria-label="Copy post 1"]').click()`);
  await waitUntil(`window.__copied===${JSON.stringify(outputs[1].text)}`,'One delivered post uses 1/1');
  await creation.choose('x_posts');
  await waitFor('Up to 10 credits');
  assert.equal(await evaluate(`document.getElementById('creation-x_posts-maxPosts').value`),'','Maximum inherits saved preference');
  assert.equal(await evaluate(`document.getElementById('creation-x_posts-maxPosts').selectedOptions[0].textContent`),'Up to 10 posts','Inherited maximum is shown');
  const radio=(group,label)=>`[...document.querySelector('.create-content-dialog[open] [role=radiogroup][aria-label="${group}"]').querySelectorAll('[role=radio]')].find(r=>r.textContent===${JSON.stringify(label)})`;
  assert.equal(await evaluate(`${radio('Style','Thread')}.getAttribute('aria-checked')`),'true','Style inherits saved Thread');
  assert.equal(await evaluate(`${radio('Numbering','Include (1/5)')}.getAttribute('aria-checked')`),'true','Numbering inherits saved preference');
  assert.equal(await evaluate(`${creation.submit}.disabled`),true,'Unaffordable maximum blocks creation');
  const change=async(id,value)=>evaluate(`(()=>{const input=document.getElementById(${JSON.stringify(id)});Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await change('creation-x_posts-maxPosts','6');
  await waitFor('Up to 6 credits');
  await waitUntil(`${creation.submit}?.disabled===false`,'Affordable maximum enables creation');
  await evaluate(`${radio('Numbering','Exclude')}.click()`);
  await waitUntil(`${radio('Numbering','Exclude')}.getAttribute('aria-checked')==='true'`,'Numbering override for this creation');
  assert.equal(await evaluate(`${creation.dialog}.open`),true,'Customization keeps chooser open');
  for(const width of [375,1440]) {
    await command('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width===375});
    await capture(`thread-controls-${width}`);
  }
  setThreadAvailable(false);
  await evaluate(`window.dispatchEvent(new Event('focus'))`);
  await waitFor('Threads are unavailable for this account.');
  assert.equal(await evaluate(`document.querySelector('#creation-x_posts-mode option[value="thread"]').disabled`),true,'Backend capability disables Thread');
  assert.equal(await evaluate(`${creation.submit}?.disabled===false`),false,'Unavailable inherited Thread cannot generate');
  await change('creation-x_posts-mode','single');
  await waitUntil(`${creation.submit}?.disabled===false`,'Explicit Single remains available');
  const reads=commands.slice(start);
  assert.equal(reads.some(call=>['/v1/generation-defaults','/v1/brand','/v1/usage','/v1/capabilities'].some(path=>call===`GET ${path}`)),false,'Thread detail does not fetch account settings');
  assert.ok(reads.every(call=>call.startsWith('GET ')),'Viewing, copying and customization never start paid work');
  await writeFile(join(process.env.RIFLO_SMOKE_ARTIFACTS,'threads-checks.json'),JSON.stringify({groupedSixPosts:true,oneDeliveredPost:true,numberingUsesActualCount:true,copyIndividualExact:true,copyAllExact:true,downloadExact:true,savedChoicesInherited:true,maximumCostChanges:true,unavailableThreadBlocked:true,explicitSingleAvailable:true,accountReads:[],commands:reads},null,2));
}
