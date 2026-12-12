import { Icon, type IconName } from "./Icon";

const previewSheets: ReadonlyArray<readonly [string, IconName, string]> = [
  ["x_posts", "message", "X posts"],
  ["linkedin_posts", "briefcase", "LinkedIn"],
  ["blogs", "article", "Blog"],
  ["newsletters", "mail", "Newsletter"],
  ["carousels", "slides", "Carousel"],
  ["short_videos", "video", "Short video"],
];

/** One recording becoming six pieces: the product's own picture, drawn where a page would otherwise be empty. */
export function Sheets({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "sheets sheets-compact" : "sheets"} aria-hidden="true">
      <span className="sheets-reel"><Icon name="play" size={18} /><i /><i /><i /><i /><i /><i /><i /></span>
      <span className="sheets-thread" />
      <span className="sheets-grid">
        {previewSheets.map(([key, icon, label]) => (
          <span className="sheet" key={key}><b><Icon name={icon} size={14} /><span>{label}</span></b><i /><i /><i /></span>
        ))}
      </span>
    </div>
  );
}
