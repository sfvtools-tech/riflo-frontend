import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { pluralize } from "../../../shared/lib/format";
import { Icon, type IconName } from "../../../shared/ui/Icon";
import { useExitPresence } from "../../../shared/ui/motion";
import { outputThread, threadPostText } from "../generation-response";
import { ActionButton, Avatar, ViewerFrame, card, useAuthor, useTextActions, type ViewerProps } from "./shared";

const reactions: IconName[] = ["message-circle", "repeat", "heart", "usage", "share"];

/** Top-right 3-dot menu with copy and download. */
function MoreMenu({ items }: { items: { label: string; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const shown = useExitPresence(open, "control");
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <div ref={root} className="relative">
      <Button variant="ghost" size="icon-sm" className="touch:size-11" aria-label="More actions" aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
        <Icon name="ellipsis" />
      </Button>
      {shown && (
        <div id={id} role="menu" data-motion="popover" {...(!open && { "data-closing": "true", "aria-hidden": true, inert: true })}
          className="absolute top-full right-0 z-20 mt-1 flex w-40 origin-top-right flex-col rounded-md border border-solid border-border-soft bg-surface p-1 shadow-[var(--elev-2)]">
          {items.map(item => (
            <button key={item.label} type="button" role="menuitem" onClick={() => { setOpen(false); item.onSelect(); }}
              className="h-9 cursor-pointer rounded-sm touch:h-11 border-0 bg-transparent px-2.5 text-left font-[inherit] text-ui text-ink outline-none transition-[background-color,color,scale] duration-[var(--motion-control-t)] ease-[var(--ease-hover)] hover:bg-subtle focus-visible:bg-subtle focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-solid motion-safe:active:scale-[0.99]">
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PostHeader({ suffix, extra }: { suffix: string; extra?: ReactNode }) {
  const { name, handle } = useAuthor();
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <p className="m-0 flex min-w-0 flex-1 items-baseline gap-1.5 truncate text-ui">
        <span className="font-medium text-ink">{name}</span>
        <span className="truncate text-label text-text-subtle">@{handle} · {suffix}</span>
      </p>
      {extra}
    </div>
  );
}

function Reactions() {
  return (
    <div aria-hidden="true" className="mt-3 flex justify-between pr-6 text-text-subtle max-md:hidden">
      {reactions.map(icon => <Icon key={icon} name={icon} size={14} />)}
    </div>
  );
}

/** X-P2 single post and X-T1 thread gutter. Deliberately no character counts. */
export function XViewer({ api, projectId, output }: ViewerProps) {
  const thread = outputThread(output);
  const { notice, busy, copy, download, copiedKey } = useTextActions(api, projectId, output);
  const menu = [
    { label: thread ? "Copy thread" : "Copy post", onSelect: () => void copy(output.text) },
    { label: "Download TXT", onSelect: () => void download() },
  ];
  const actions = <>
    <ActionButton primary icon="copy" label={thread ? "Copy thread" : "Copy post"} copied={copiedKey === "main"} onClick={() => void copy(output.text)} />
    <ActionButton icon="download" label={busy ? "Downloading" : "Download TXT"} disabled={busy} onClick={() => void download()} />
  </>;
  if (!thread) {
    return (
      <ViewerFrame label="X post" notice={notice} actions={actions}>
        <article className={`${card} flex gap-3 p-4`} aria-label="X post preview">
          <Avatar size="sm" />
          <div className="min-w-0 flex-1">
            <PostHeader suffix="now" extra={<MoreMenu items={menu} />} />
            <p className="mt-1 mb-0 text-body whitespace-pre-wrap text-ink [overflow-wrap:anywhere] [hanging-punctuation:first]">{output.text}</p>
            <Reactions />
          </div>
        </article>
      </ViewerFrame>
    );
  }
  const total = thread.posts.length;
  return (
    <ViewerFrame label="X thread" meta={pluralize(total, "post")} notice={notice} actions={actions}>
      <div className="relative @lg:pr-[90px]">
        <ol className={`${card} m-0 list-none p-4`} aria-label="Thread posts">
          {thread.posts.map((_, index) => {
            const text = threadPostText(thread, index);
            const last = index === total - 1;
            return (
              <li key={index} className="relative flex gap-3">
                <div className="flex flex-col items-center">
                  <Avatar size="sm" />
                  {!last && <span aria-hidden="true" className="my-1 w-0.5 flex-1 bg-border" />}
                </div>
                <div className={cn("min-w-0 flex-1", !last && "pb-5")}>
                  {/* Numbered posts already lead with "n/m"; otherwise the header carries it. */}
                  <PostHeader suffix={thread.numbering === "include" ? "now" : `${index + 1}/${total}`} extra={
                    <Button variant="ghost" size="icon-sm" className="touch:size-11 @lg:hidden" aria-label={`Copy post ${index + 1}`} onClick={() => void copy(text, `Post ${index + 1} copied`, `post-${index}`)}><Icon name={copiedKey === `post-${index}` ? "check" : "copy"} size={14} /></Button>
                  } />
                  <p className="mt-1 mb-0 text-body whitespace-pre-wrap text-ink [overflow-wrap:anywhere] [hanging-punctuation:first]">{text}</p>
                  <Reactions />
                </div>
                <Button variant="outline" size="compact" className="absolute top-0 left-[calc(100%+30px)] @max-lg:hidden" aria-label={`Copy post ${index + 1}`} onClick={() => void copy(text, `Post ${index + 1} copied`, `post-${index}`)}>
                  {copiedKey === `post-${index}` ? <><Icon name="check" />Copied</> : <><Icon name="copy" />Copy</>}
                </Button>
              </li>
            );
          })}
        </ol>
      </div>
    </ViewerFrame>
  );
}
