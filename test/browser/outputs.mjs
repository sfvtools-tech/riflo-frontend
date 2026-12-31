import assert from 'node:assert/strict';
import {readFile, readdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createDialog} from './create-dialog.mjs';

export async function checkOutputs({command,evaluate,waitFor,waitUntil,capture,sleep,click,commands,outputs,png,mp4,publicOutputResponses}) {
  const artifacts=process.env.RIFLO_SMOKE_ARTIFACTS;
  await waitFor('literal only');
  await evaluate(`window.__revoked=[];const revoke=URL.revokeObjectURL.bind(URL);URL.revokeObjectURL=url=>{window.__revoked.push(url);revoke(url)};navigator.clipboard.writeText=async text=>{window.__copied=text}`);
  const creation=createDialog({evaluate,waitUntil});
  await click('Copy post');await waitFor('Copied');
  assert.equal(await evaluate('window.__copied'),outputs[0].text);
  await click('Download TXT');
  const shots=async name=>{
    for(const width of [375,1440]) {
      await command('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width===375});
      await evaluate(`document.querySelector('.firebase-emulator-warning')?.remove();window.scrollTo(0,document.querySelector('.output-workspace')?.offsetTop??0)`);
      await capture(`outputs-${name}-${width}`);
    }
  };
  await shots('text');
  // Format tabs replace the old output index.
  const choose=async name=>evaluate(`[...document.querySelectorAll('.output-workspace [role=tab]')].find(tab=>tab.firstChild.textContent===${JSON.stringify(name)}).click()`);
  const viewer=`document.querySelector('.output-workspace article[tabindex]')`;
  await choose('Carousel');await waitFor('Download PDF');
  await waitUntil(`${viewer}.querySelector('figure img')?.naturalWidth===1`,'private PNG decoded');
  assert.match(await evaluate(`${viewer}.querySelector('figure img').src`),/^blob:/);
  assert.equal(await evaluate(`[...document.querySelector('.output-workspace [role=radiogroup][aria-label="Slide layout"]').querySelectorAll('[role=radio]')].map(r=>r.textContent).join('|')`),'Grid|Strip','carousel Grid/Strip layouts');
  assert.equal(await evaluate(`!!${viewer}.querySelector('button[aria-label^="Export format"]')`),true,'carousel export format picker');
  assert.equal(await evaluate(`(()=>{const b=${viewer}.querySelector('figure button[aria-label="Download slide 1"]');return !!b&&b.textContent.trim()===''&&!b.disabled})()`),true,'per-slide download is icon-only with an accessible name');
  // Downloads default to one PDF; switch to PNG so the per-slide file matches the fixture bytes.
  await evaluate(`${viewer}.querySelector('button[aria-label^="Export format"]').click()`);
  await waitUntil(`!!${viewer}.querySelector('[role=option] button')`,'export formats');
  await evaluate(`[...${viewer}.querySelectorAll('[role=option] button')].find(b=>b.textContent.startsWith('PNG')).click()`);
  await evaluate(`${viewer}.querySelector('figure button[aria-label="Download slide 1"]').click()`);
  await shots('carousel');
  await choose('Clip');await waitUntil(`[...${viewer}.querySelectorAll('a[download]')].some(a=>a.getAttribute('download')==='clip1.mp4')`,'clip download ready');
  await waitUntil(`document.querySelector('video')?.videoWidth===160&&document.querySelector('video')?.videoHeight===90`,'private MP4 metadata decoded');
  assert.equal(await evaluate(`(()=>{const r=document.querySelector('video').parentElement.getBoundingClientRect();return Math.abs(r.width/r.height-9/16)<0.01})()`),true,'clip frame is 9:16');
  assert.equal(await evaluate(`(()=>{const frame=document.querySelector('video').parentElement,dock=[...${viewer}.querySelectorAll('button[aria-label=Play]')].find(b=>b.checkVisibility()).parentElement;return !frame.contains(dock)&&dock.getBoundingClientRect().top>=frame.getBoundingClientRect().bottom})()`),true,'clip controls sit in a detached dock below the frame');
  const safeZones=`[...${viewer}.querySelectorAll('button[aria-pressed]')].find(b=>b.textContent.includes('safe zones'))`;
  await evaluate(`${safeZones}.click()`);
  await waitUntil(`${safeZones}.getAttribute('aria-pressed')==='true'&&document.querySelector('video').parentElement.textContent.includes('Top UI')`,'safe zones overlay');
  assert.equal(await evaluate(`(async()=>{const video=document.querySelector('video');video.muted=true;const frame=new Promise((resolve,reject)=>{video.requestVideoFrameCallback(()=>resolve(true));setTimeout(()=>reject(Error('MP4 frame decode stalled')),3000)});await video.play();const decoded=await frame;video.pause();return decoded})()`),true,'native video playback presents a decoded frame');
  await evaluate(`${viewer}.querySelector('a[download="clip1.mp4"]').click()`);
  await shots('video');
  await creation.choose('x_posts');
  await evaluate(`[...document.querySelectorAll('.create-content-dialog[open] button')].find(b=>b.textContent==='View saved X post').click()`);
  await waitUntil(`!${creation.dialog}.open`,'View saved closes creation');
  await waitFor('literal only');
  assert.ok(await evaluate('window.__revoked.length>=2'),'switching saved outputs revokes image and video URLs');
  const reads=await evaluate(`(async()=>{const{firebaseAuth}=await import('/src/shared/auth/firebase.ts');const{readOutputs}=await import('/src/features/projects/generation-response.ts');const token=await firebaseAuth().currentUser.getIdToken();const get=async path=>(await(await fetch(path,{headers:{authorization:'Bearer '+token}})).json()).data;const list=await get('/v1/projects/test_project/outputs');const singles=await Promise.all(list.map(o=>get('/v1/projects/test_project/outputs/'+o.id)));readOutputs(list,'test_project');readOutputs(singles,'test_project');const old=list.map(o=>({...o,model:'cached-model',promptVersion:'cached-version'}));readOutputs(old,'test_project');return {list,singles,oldAccepted:true}})()`);
  assert.deepEqual(reads.list,outputs);assert.deepEqual(reads.singles,outputs);
  assert.ok(publicOutputResponses.length>=4);
  for(const {body} of publicOutputResponses)for(const output of Array.isArray(body)?body:[body]) {
    assert.deepEqual(Object.keys(output).sort(),['id','feature','text','createdAt','expiresAt',...(output.data?['data']:[]),...(output.assets?['assets']:[])].sort());
    for(const asset of output.assets??[])assert.deepEqual(Object.keys(asset).sort(),['id','contentType','bytes','width','height','downloadPath',...(asset.durationSeconds===undefined?[]:['durationSeconds'])].sort());
    assert.equal('model' in output,false);assert.equal('promptVersion' in output,false);
  }
  const forbidden=['/v1/usage','/v1/brand','/v1/drive/connection','/v1/capabilities'];
  assert.deepEqual(commands.filter(call=>forbidden.some(path=>call===`GET ${path}`)),[]);
  assert.ok(commands.every(call=>call.startsWith('GET ')),'view/copy/download never starts paid work');
  for(let i=0;i<100;i++) {
    const files=await readdir(join(artifacts,'downloads'));
    if(['x-post.txt','carousel-slide-01.png','clip1.mp4'].every(file=>files.includes(file)))break;
    await sleep(50);
  }
  assert.equal(await readFile(join(artifacts,'downloads','x-post.txt'),'utf8'),outputs[0].text);
  assert.deepEqual(await readFile(join(artifacts,'downloads','carousel-slide-01.png')),png);
  assert.deepEqual(await readFile(join(artifacts,'downloads','clip1.mp4')),mp4);
  await writeFile(join(artifacts,'outputs-checks.json'),JSON.stringify({copyExact:true,txtExact:true,pngExact:true,mp4Exact:true,decodedImage:{width:1,height:1},decodedVideo:{width:160,height:90,framePresented:true},savedView:true,oldCacheAccepted:reads.oldAccepted,forbiddenProjectReads:[],publicOutputResponses,commands},null,2));
  console.log('PASS: public outputs render, copy, View and download exact saved bytes with private authenticated media, no provider metadata or account reads.');
}
