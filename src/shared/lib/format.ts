const localDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const localDateTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function formatDate(value: string) {
  return localDateFormat.format(new Date(value));
}

const localShortDateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/** "Dec 18" */
export function formatShortDate(value: string) {
  return localShortDateFormat.format(new Date(value));
}

/** "Dec 18 - Dec 30, 2026"; both years only when they differ. */
export function formatDateRange(start: string, end: string) {
  const sameYear = new Date(start).getFullYear() === new Date(end).getFullYear();
  return `${sameYear ? formatShortDate(start) : formatDate(start)} - ${formatDate(end)}`;
}

export function formatDateTime(value: string) {
  return localDateTimeFormat.format(new Date(value));
}

export function formatTimestamp(seconds: number) {
  const rounded = Math.max(0, Math.round(seconds * 10) / 10);
  const whole = Math.floor(rounded);
  const fraction = Math.round((rounded - whole) * 10);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = String(whole % 60).padStart(2, "0");
  const base = hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
  return fraction > 0 ? `${base}.${fraction}` : base;
}

export function formatExactTimestamp(seconds: number) {
  const totalMs = Math.round(Math.max(0, seconds) * 1000);
  const whole = Math.floor(totalMs / 1000);
  const ms = totalMs % 1000;
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = String(whole % 60).padStart(2, "0");
  const base = hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
  const fraction = ms > 0 ? String(ms).padStart(3, "0").replace(/0+$/, "") : "";
  return fraction ? `${base}.${fraction}` : base;
}

export function formatDuration(seconds: number) {
  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const remaining = whole % 60;
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  if (minutes === 0 && remaining > 0) return `${remaining}s`;
  return remaining > 0 ? `${minutes}m ${remaining}s` : `${minutes}m`;
}

export function pluralize(count: number, singular: string, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Draft-card age: "2m ago", "1h ago", "Yesterday", then the date. */
export function relativeAge(value: string, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(value)) / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  if (minutes < 2880) return "Yesterday";
  return formatDate(value);
}

/** Avatar initials from a display name or email: "Ada Lovelace" / "ada.lovelace@x.com" -> "AL". */
export function initials(identity?: string) {
  const words = (identity || "").replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "U").slice(0, 2)).toUpperCase();
}
