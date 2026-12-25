import { Button } from "@/components/ui/button";
import { Icon } from "../../../shared/ui/Icon";
import { Blocks } from "./ArticleViewer";
import { parseBlocks, parseNewsletter, readMinutes, wordCount } from "./export";
import { ActionButton, ViewerFrame, card, useTextActions, type ViewerProps } from "./shared";

/** NL-3: envelope metadata (subject, preview) above the letter. */
export function NewsletterViewer({ api, projectId, output }: ViewerProps) {
  const { notice, busy, copy, download } = useTextActions(api, projectId, output);
  const { subject, preview, body } = parseNewsletter(output.text);
  const envelope = ([["Subject", subject], ["Preview", preview]] as [string, string | null][]).filter((row): row is [string, string] => !!row[1]);
  return (
    <ViewerFrame label="Newsletter" meta={`${wordCount(output.text)} words · ~${readMinutes(output.text)} min read`} notice={notice} output={output} wide
      actions={<>
        <ActionButton primary icon="copy" label="Copy email" onClick={() => void copy(output.text)} />
        <ActionButton icon="download" label={busy ? "Downloading" : "Download TXT"} disabled={busy} onClick={() => void download()} />
      </>}>
      <article className="mx-auto flex w-full max-w-[680px] flex-col gap-3 max-md:gap-0 max-md:overflow-hidden max-md:rounded-xl max-md:border max-md:border-solid max-md:border-border-soft max-md:bg-surface" aria-label="Newsletter preview">
        {envelope.length > 0 ? (
          <dl className={`${card} m-0 divide-y divide-border-soft max-md:rounded-none max-md:border-0 max-md:border-b max-md:shadow-none`}>
            {envelope.map(([label, value]) => (
              <div key={label} className="flex items-center gap-4 px-4 py-2 max-md:flex-col max-md:items-start max-md:gap-0.5 max-md:py-3">
                <dt className="w-16 shrink-0 text-label text-text-subtle max-md:font-mono max-md:text-caption max-md:uppercase max-md:tracking-[0.06em]">{label}</dt>
                <dd className="m-0 min-w-0 flex-1 text-ui text-ink max-md:text-body">{value}</dd>
                <Button variant="ghost" size="icon-sm" className="max-md:hidden" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => void copy(value, `${label} copied`)}><Icon name="copy" size={14} /></Button>
              </div>
            ))}
          </dl>
        ) : (
          <p className={`${card} m-0 px-4 py-3 text-ui font-medium text-muted-foreground max-md:rounded-none max-md:border-0 max-md:border-b max-md:shadow-none`}>Newsletter draft</p>
        )}
        <div className={`${card} px-8 py-7 max-md:rounded-none max-md:border-0 max-md:px-4 max-md:py-5 max-md:shadow-none`}>
          <Blocks blocks={parseBlocks(body)} className="[&>p]:text-ink" />
        </div>
      </article>
    </ViewerFrame>
  );
}
