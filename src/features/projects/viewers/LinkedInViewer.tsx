import { Icon, type IconName } from "../../../shared/ui/Icon";
import { readMinutes, wordCount } from "./export";
import { ActionButton, Avatar, ViewerFrame, card, useAuthor, useTextActions, type ViewerProps } from "./shared";

const reactions: [IconName, string][] = [["thumbs-up", "Like"], ["message-circle", "Comment"], ["repeat", "Repost"], ["send", "Send"]];

/** LI-P2: native-feeling LinkedIn post card. */
export function LinkedInViewer({ api, projectId, output }: ViewerProps) {
  const { name } = useAuthor();
  const { notice, busy, copy, download } = useTextActions(api, projectId, output);
  const words = wordCount(output.text);
  return (
    <ViewerFrame label="LinkedIn post" meta={`${words} words · ~${readMinutes(output.text)} min read`} notice={notice}
      actions={<>
        <ActionButton primary icon="copy" label="Copy text" onClick={() => void copy(output.text)} />
        <ActionButton icon="download" label={busy ? "Downloading" : "Download TXT"} disabled={busy} onClick={() => void download()} />
      </>}>
      <article className={`${card} px-5 pt-5 pb-2 max-md:px-4 max-md:pt-4`} aria-label="LinkedIn post preview">
        <header className="flex items-center gap-3">
          <Avatar className="md:size-11" />
          <div className="min-w-0 flex-1">
            <p className="m-0 truncate text-body font-medium text-ink">{name}</p>
            <p className="m-0 flex items-center gap-1 text-label text-muted-foreground">Riflo · Now<span className="contents max-md:hidden"> ·<Icon name="globe" size={12} /></span></p>
          </div>
          <span aria-hidden="true" className="grid size-6 place-items-center rounded-xs bg-primary-tint text-caption font-semibold text-primary max-md:hidden">in</span>
          <span aria-hidden="true" className="text-muted-foreground md:hidden"><Icon name="ellipsis" /></span>
        </header>
        <p className="mt-4 mb-0 text-body whitespace-pre-wrap text-ink [overflow-wrap:anywhere] [hanging-punctuation:first]">{output.text}</p>
        <p className="mt-4 mb-2 font-mono text-mono text-text-subtle md:hidden">{words} words · LinkedIn post</p>
        <footer aria-hidden="true" className="mt-4 flex justify-between border-0 border-t border-solid border-border-soft pt-1 text-label text-text-subtle max-md:hidden">
          {reactions.map(([icon, label]) => <span key={label} className="inline-flex items-center gap-1.5 px-2 py-2"><Icon name={icon} size={14} />{label}</span>)}
        </footer>
      </article>
    </ViewerFrame>
  );
}
