// Two-step Create content dialog: launcher -> six format cards -> Step 2 with a footer submit.
export function createDialog({evaluate,waitUntil}) {
  const dialog=`document.querySelector('.create-content-dialog')`;
  const submit=`document.querySelector('.create-content-dialog[open] footer button[type=submit]')`;
  const back=`document.querySelector('.create-content-dialog[open] button[aria-label="Change format"]')`;
  async function openChooser() {
    // The launcher is disabled while a batch runs; wait for it unless the dialog is already open.
    await waitUntil(`${dialog}?.open===true||document.querySelector('.create-content-chooser button')?.disabled===false`,'create content launcher');
    if(!await evaluate(`${dialog}?.open===true`)) await evaluate(`document.querySelector('.create-content-chooser button').click()`);
    await waitUntil(`${dialog}?.open===true`,'create content dialog');
    if(await evaluate(`!!${back}`)) await evaluate(`${back}.click()`);
    await waitUntil(`document.querySelectorAll('.create-content-dialog[open] [data-format]').length===6`,'six format cards');
  }
  async function choose(format) {
    await openChooser();
    await evaluate(`document.querySelector('.create-content-dialog[open] [data-format="${format}"]').click()`);
    await waitUntil(`!!${submit}`,`${format} step 2`);
  }
  async function close() {
    if(!await evaluate(`${dialog}?.open===true`)) return;
    await evaluate(`document.querySelector('.create-content-dialog[open] button[aria-label="Close creation"]').click()`);
    await waitUntil(`!${dialog}?.open`,'creation dialog closed');
  }
  return {dialog,submit,openChooser,choose,close};
}
