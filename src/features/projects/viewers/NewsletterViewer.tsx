import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Icon } from "../../../shared/ui/Icon";
import { Blocks } from "./ArticleViewer";
import { parseBlocks, parseNewsletter, readMinutes, wordCount } from "./export";
import { ActionButton, ViewerFrame, card, useTextActions, type ViewerProps } from "./shared";

/** NL-3: envelope metadata (subject, preview) above the letter. */
export function NewsletterViewer({ api, projectId, output }: ViewerProps) {
  const { notice, busy, copy, download, copiedKey } = useTextActions(api, projectId, output);
  const { subject, preview, body } = parseNewsletter(output.text);
  const envelope = ([["Subject", subject], ["Preview", preview]] as [string, string | null][]).filter((row): row is [string, string] => !!row[1]);
  return (
    <ViewerFrame label="Newsletter" meta={`${wordCount(output.text)} words · ~${readMinutes(output.text)} min read`} notice={notice} wide
      actions={<>
        {/* With an envelope, the body is what gets pasted into an email tool; subject and preview copy on their own rows. */}
        <ActionButton primary icon="copy" label={envelope.length ? "Copy body" : "Copy email"} copied={copiedKey === "main"} onClick={() => void copy(envelope.length ? body : output.text)} />
        <ActionButton icon="download" label={busy ? "Downloading" : "Download TXT"} disabled={busy} onClick={() => void download()} />
      </>}>
      <article className="mx-auto flex w-full max-w-[680px] flex-col gap-3 max-md:gap-0 max-md:overflow-hidden max-md:rounded-xl max-md:border max-md:border-solid max-md:border-border-soft max-md:bg-surface" aria-label="Newsletter preview">
        {envelope.length > 0 ? (
          <dl className={`${card} m-0 divide-y divide-border-soft max-md:mx-4 max-md:rounded-none max-md:border-0 max-md:border-b max-md:shadow-none`}>
            {envelope.map(([label, value]) => (
              <div key={label} className="flex min-h-11 items-center gap-4 px-4 py-1.5 md:touch:py-0 max-md:relative max-md:flex-col max-md:items-start max-md:gap-0.5 max-md:px-0 max-md:py-3 max-md:pr-12">
                <dt className="w-14 shrink-0 max-md:w-auto text-label text-text-subtle max-md:font-mono max-md:text-caption max-md:uppercase max-md:tracking-[0.06em]">{label}{label === "Preview" && <span className="md:hidden"> text</span>}</dt>
                <dd className={label === "Subject" ? "m-0 min-w-0 flex-1 text-body-sm font-medium text-ink max-md:text-body" : "m-0 min-w-0 flex-1 text-ui text-muted-foreground"}>{value}</dd>
                <Button variant="outline" size="icon-sm" className={cn("touch:size-11 transition-colors motion-reduce:transition-none max-md:absolute max-md:top-1/2 max-md:right-0 max-md:-translate-y-1/2", copiedKey === label && "border-success-border bg-success-bg text-success hover:bg-success-bg hover:text-success")} aria-label={`Copy ${label.toLowerCase()}`} onClick={() => void copy(value, `${label} copied`, label)}><Icon name={copiedKey === label ? "check" : "copy"} size={14} /></Button>
              </div>
            ))}
          </dl>
        ) : (
          <p className={`${card} m-0 px-4 py-3 text-ui font-medium text-muted-foreground max-md:rounded-none max-md:border-0 max-md:border-b max-md:shadow-none`}>Newsletter draft</p>
        )}
        <div className={`${card} p-6 max-md:rounded-none max-md:border-0 max-md:p-4 max-md:shadow-none`}>
          <Blocks blocks={parseBlocks(body)} />
        </div>
      </article>
    </ViewerFrame>
  );
}
