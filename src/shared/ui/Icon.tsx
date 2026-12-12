import {
  BarChart3,
  Briefcase,
  ExternalLink,
  FileText,
  Folder,
  Layers,
  Link2,
  Mail,
  MessageSquare,
  Play,
  Plus,
  SlidersHorizontal,
  Video,
  X,
  type LucideIcon,
} from "lucide-react";

export type IconName =
  | "message"
  | "briefcase"
  | "article"
  | "mail"
  | "slides"
  | "video"
  | "external"
  | "settings"
  | "projects"
  | "usage"
  | "link"
  | "play"
  | "plus"
  | "close";

const icons: Record<IconName, LucideIcon> = {
  message: MessageSquare,
  briefcase: Briefcase,
  article: FileText,
  mail: Mail,
  slides: Layers,
  video: Video,
  external: ExternalLink,
  settings: SlidersHorizontal,
  projects: Folder,
  usage: BarChart3,
  link: Link2,
  play: Play,
  plus: Plus,
  close: X,
};

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  const Glyph = icons[name];
  return <Glyph size={size} strokeWidth={1.5} aria-hidden="true" />;
}
