import { ArrowUpRight, Bookmark, Download, FileText, Music, Play, Table2 } from "../../icons";

export type NotionLinkKind =
  | "audio"
  | "bookmark"
  | "database"
  | "embed"
  | "file"
  | "link-preview"
  | "page"
  | "pdf"
  | "video";

export const icons = {
  audio: Music,
  bookmark: Bookmark,
  database: Table2,
  embed: ArrowUpRight,
  file: Download,
  "link-preview": ArrowUpRight,
  page: FileText,
  pdf: FileText,
  video: Play,
} satisfies Record<NotionLinkKind, unknown>;
