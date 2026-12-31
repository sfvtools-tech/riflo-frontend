import { Fragment } from "react";
import { cn } from "@/lib/utils";
import { parseBlocks, readMinutes, wordCount, type Block } from "./export";
import { ActionButton, Avatar, ViewerFrame, card, useAuthor, useTextActions, type ViewerProps } from "./shared";

function Inline({ text }: { text: string }) {
  return <>{text.split(/\*\*(.+?)\*\*/g).map((part, index) => index % 2 ? <strong key={index} className="font-semibold text-ink">{part}</strong> : <Fragment key={index}>{part}</Fragment>)}</>;
}

/** Renders parsed Markdown blocks; H1 in the editorial display face. */
export function Blocks({ blocks, className }: { blocks: Block[]; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3 text-body text-ink [overflow-wrap:anywhere]", className)}>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case "h1": return <h2 key={index} className="m-0 font-display text-display font-normal text-ink">{block.text}</h2>;
          case "h2": return <h3 key={index} className="m-0 mt-3 font-sans text-heading-md font-semibold tracking-normal text-ink">{block.text}</h3>;
          case "h3": return <h4 key={index} className="m-0 mt-2 font-sans text-body font-semibold text-ink">{block.text}</h4>;
          case "quote": return <blockquote key={index} className="m-0 border-0 border-l-2 border-solid border-editorial pl-4 text-muted-foreground [hanging-punctuation:first]"><Inline text={block.text} /></blockquote>;
          case "ul": case "ol": {
            const List = block.kind;
            return <List key={index} className={cn("m-0 flex flex-col gap-2 pl-5", block.kind === "ul" ? "list-disc" : "list-decimal")}>
              {block.items.map((item, itemIndex) => <li key={itemIndex} className="pl-1 marker:text-text-subtle"><Inline text={item} /></li>)}
            </List>;
          }
          default: return <p key={index} className="m-0 [hanging-punctuation:first]"><Inline text={block.text} /></p>;
        }
      })}
    </div>
  );
}

/** AR-1: centred editorial reading sheet. */
export function ArticleViewer({ api, projectId, output }: ViewerProps) {
  const { name } = useAuthor();
  const { notice, busy, copy, download, copiedKey } = useTextActions(api, projectId, output);
  const blocks = parseBlocks(output.text);
  const [title, rest] = blocks[0]?.kind === "h1" ? [blocks[0].text, blocks.slice(1)] : [null, blocks];
  const meta = `${wordCount(output.text)} words · ~${readMinutes(output.text)} min read`;
  return (
    <ViewerFrame label="Article" meta={meta} notice={notice} wide center={false}
      actions={<>
        <ActionButton primary icon="copy" label="Copy article" copied={copiedKey === "main"} onClick={() => void copy(output.text)} />
        <ActionButton icon="download" label={busy ? "Downloading" : "Download TXT"} disabled={busy} onClick={() => void download()} />
      </>}>
      <article className={`${card} mx-auto w-full max-w-[680px] p-7 max-md:px-4 max-md:py-5`} aria-label="Article preview">
        <p className="mt-0 mb-2 font-mono text-mono text-text-subtle md:hidden">{meta}</p>
        {title && <h2 className="m-0 font-display text-display font-normal text-ink max-md:border-0 max-md:border-b max-md:border-solid max-md:border-border-soft max-md:pb-4 max-md:text-heading-lg">{title}</h2>}
        {title && <p className="mt-4 mb-0 flex items-center gap-2 text-label text-muted-foreground max-md:hidden">
          <Avatar size="sm" className="size-6 text-[9px]" />
          <span className="font-medium text-ink">{name}</span><span aria-hidden="true">·</span>Riflo
        </p>}
        <Blocks blocks={rest} className={cn("text-[16px] leading-[26px] [&>p:first-child]:text-muted-foreground md:[&>p:first-child]:border-0 md:[&>p:first-child]:border-b md:[&>p:first-child]:border-solid md:[&>p:first-child]:border-border-soft md:[&>p:first-child]:pb-5", title && "mt-5")} />
      </article>
    </ViewerFrame>
  );
}
