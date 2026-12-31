// Pure helpers for viewers: carousel export formats, a minimal JPEG-page PDF writer, and text parsing.

export const carouselFormats = [
  { value: "png", label: "PNG", detail: "Lossless slides", mime: "image/png" },
  { value: "jpg", label: "JPG", detail: "Smaller files", mime: "image/jpeg" },
  { value: "webp", label: "WebP", detail: "Web optimized", mime: "image/webp" },
  { value: "pdf", label: "PDF", detail: "LinkedIn doc", mime: "application/pdf" },
] as const;
export type CarouselFormat = (typeof carouselFormats)[number]["value"];

/** Human download names: "article.txt", "carousel-slide-01.png". */
const textNames: Record<string, string> = { linkedin_posts: "linkedin-post", x_posts: "x-post", blogs: "article", newsletters: "newsletter" };
export const textFileName = (feature: string) => `${textNames[feature] ?? feature}.txt`;
export const slideFileName = (index: number, extension: string) => `carousel-slide-${String(index + 1).padStart(2, "0")}.${extension}`;

export type PdfPage = { jpeg: Uint8Array; width: number; height: number };

/** One page per JPEG, each page sized to its image (1 px = 1 pt). */
export function buildPdf(pages: readonly PdfPage[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: string, stream?: Uint8Array) => {
    offsets[id] = length;
    push(`${id} 0 obj\n${body}\n`);
    if (stream) { push("stream\n"); push(stream); push("\nendstream\n"); }
    push("endobj\n");
  };
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const pageIds = pages.map((_, index) => 3 + index * 3);
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  pages.forEach((page, index) => {
    const id = pageIds[index]!;
    const draw = encoder.encode(`q ${page.width} 0 0 ${page.height} 0 0 cm /Im0 Do Q`);
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
    object(id + 1, `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>`, page.jpeg);
    object(id + 2, `<< /Length ${draw.length} >>`, draw);
  });
  const count = 3 + pages.length * 3;
  const xref = length;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const result = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) { result.set(chunk, at); at += chunk.length; }
  return result;
}

export function wordCount(text: string) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export function readMinutes(text: string) {
  return Math.max(1, Math.round(wordCount(text) / 230));
}

export function firstLine(text: string) {
  return text.split("\n").map(line => line.replace(/^[#>*\-\s]+/, "").replace(/\*\*/g, "").trim()).find(Boolean) ?? "";
}

/** Pulls "Subject:" and "Preview:" header lines off a newsletter draft when present. */
export function parseNewsletter(text: string): { subject: string | null; preview: string | null; body: string } {
  const lines = text.split("\n");
  let subject: string | null = null;
  let preview: string | null = null;
  let index = 0;
  for (; index < lines.length; index++) {
    const line = lines[index]!.trim();
    if (!line) continue;
    const match = /^\**(subject(?: line)?|preview(?: text| line)?|preheader)\**\s*:\s*\**\s*(.+?)\s*\**$/i.exec(line);
    if (!match) break;
    if (/^subject/i.test(match[1]!)) subject = match[2]!;
    else preview = match[2]!;
  }
  return { subject, preview, body: subject || preview ? lines.slice(index).join("\n").trim() : text };
}

export type Block =
  | { kind: "h1" | "h2" | "h3" | "p" | "quote"; text: string }
  | { kind: "ul" | "ol"; items: string[] };

/** Small Markdown subset: headings, quotes, bullet and numbered lists, paragraphs. */
export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => { if (paragraph.length) blocks.push({ kind: "p", text: paragraph.join(" ") }); paragraph = []; };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    const bullet = /^[-*•]\s+(.+)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.+)$/.exec(line);
    if (!line) { flush(); continue; }
    if (heading) { flush(); blocks.push({ kind: (["h1", "h2", "h3"] as const)[heading[1]!.length - 1]!, text: heading[2]! }); continue; }
    if (line.startsWith(">")) { flush(); blocks.push({ kind: "quote", text: line.replace(/^>\s?/, "") }); continue; }
    const item = bullet?.[1] ?? numbered?.[1];
    if (item) {
      flush();
      const kind = bullet ? "ul" : "ol";
      const last = blocks.at(-1);
      if (last && last.kind === kind) last.items.push(item);
      else blocks.push({ kind, items: [item] });
      continue;
    }
    paragraph.push(line);
  }
  flush();
  // A closing "- Name" is an email sign-off, not a one-item list.
  const last = blocks.at(-1);
  if (blocks.length > 1 && last?.kind === "ul" && last.items.length === 1 && wordCount(last.items[0]!) <= 3) blocks[blocks.length - 1] = { kind: "p", text: `- ${last.items[0]}` };
  return blocks;
}

export type ClipResume = { time: number; play: boolean };
export type ClipRecoveryState = { retried: boolean; resume: ClipResume | null };

/** Allows at most one automatic refresh per clip load and saves playback position across error resets. */
export function clipErrorRecovery(
  state: ClipRecoveryState,
  media: { currentTime: number; paused: boolean; ended: boolean },
  savedTime: number,
): boolean {
  if (state.retried) {
    state.resume = null;
    return false;
  }
  state.retried = true;
  state.resume = {
    time: (Number.isFinite(media.currentTime) && media.currentTime > 0 ? media.currentTime : 0) || savedTime,
    play: !media.paused && !media.ended,
  };
  return true;
}

/** Consumes a pending resume target on loadedmetadata and seeks the media element. */
export function applyClipResume(
  state: ClipRecoveryState,
  media: { duration: number; currentTime: number },
): ClipResume | null {
  const pending = state.resume;
  if (!pending) return null;
  state.resume = null;
  const target = Number.isFinite(media.duration) ? Math.min(pending.time, media.duration) : pending.time;
  if (target > 0) media.currentTime = target;
  return { time: target, play: pending.play };
}
