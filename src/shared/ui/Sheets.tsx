import { Icon } from "./Icon";

const formats = [
  ["message", "X posts"],
  ["briefcase", "LinkedIn"],
  ["article", "Blog"],
  ["mail", "Newsletter"],
  ["slides", "Carousel"],
  ["video", "Short video"],
] as const;

/** One recording becoming six pieces: the product's own picture, drawn where a page would otherwise be empty. */
export function Sheets({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "sheets sheets-compact" : "sheets"} aria-hidden="true">
      <span className="sheets-reel"><Icon name="play" size={18} /><i /><i /><i /><i /><i /><i /><i /></span>
      <span className="sheets-thread" />
      <span className="sheets-grid">
        {formats.map(([icon, label]) => (
          <span className="sheet" key={label}><b><Icon name={icon} size={14} /><span>{label}</span></b><i /><i /><i /></span>
        ))}
      </span>
    </div>
  );
}
