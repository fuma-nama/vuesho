// The props of the UI's components and the attributes of the Markdown tags, for `<auto-type-table cwd path="src/props.ts" />`.
// A component's props include the attributes of its element, which the tables leave out, as Fumadocs' docs do.
import type { HTMLAttributes, ImgHTMLAttributes, AnchorHTMLAttributes, PublicProps } from "vue";
import type { Accordion, Accordions } from "vuesho/ui/components/accordion";
import type { Callout } from "vuesho/ui/components/callout";
import type { CardProps as RawCardProps } from "vuesho/ui/components/card";
import type {
  FileProps as RawFileProps,
  FolderProps as RawFolderProps,
} from "vuesho/ui/components/files";
import type { ImageZoomProps as RawImageZoomProps } from "vuesho/ui/components/image-zoom";
import type { TabsProps as RawTabsProps } from "vuesho/ui/components/tabs";
import type { DocsLayoutProps as RawDocsLayoutProps } from "vuesho/ui/layouts/docs";
import type { DocsPageProps as RawDocsPageProps } from "vuesho/ui/layouts/docs/page";
import type { TwoslashPopups } from "@vuesho/twoslash/popups";
import type { SiteLayoutProps } from "vuesho/client";
import type { StoryFrameOptions, VariantInfo } from "@vuesho/story/ui/provider";
import type { Story } from "@vuesho/story/client";

type StoryArgs = Exclude<NonNullable<InstanceType<typeof Story>["$props"]["args"]>, unknown[]>;

type VueBuiltins = keyof PublicProps | "class" | "style";

/** Strips Vue built-in props and base DOM attributes while keeping explicitly named keys like `title`, `id`, `href`. */
export type OwnProps<T, Keep extends keyof any = never, Base = HTMLAttributes> = Omit<
  T,
  Exclude<keyof Base | VueBuiltins, Keep>
>;

export type CalloutProps = OwnProps<InstanceType<typeof Callout>["$props"], "title">;
export type CardProps = OwnProps<
  RawCardProps,
  "title" | "href",
  HTMLAttributes & AnchorHTMLAttributes
>;
export type TabsProps = OwnProps<RawTabsProps>;
export type AccordionProps = OwnProps<InstanceType<typeof Accordion>["$props"], "title" | "id">;
export type AccordionsProps = OwnProps<InstanceType<typeof Accordions>["$props"]>;
export type FolderProps = OwnProps<RawFolderProps>;
export type FileProps = OwnProps<RawFileProps>;
export type ImageZoomProps = OwnProps<
  RawImageZoomProps,
  "src" | "alt" | "width" | "height" | "sizes",
  ImgHTMLAttributes
>;
// The props a site passes, with `colorModeSwitch` in place of the UI's `themeSwitch`.
export type DocsLayoutProps = SiteLayoutProps<RawDocsLayoutProps>;
export type DocsSidebarProps = OwnProps<NonNullable<RawDocsLayoutProps["sidebar"]>>;
// A layout passes the table of contents of the page itself.
export type DocsPageProps = OwnProps<Omit<RawDocsPageProps, "toc">>;
export type TwoslashPopupsProps = OwnProps<InstanceType<typeof TwoslashPopups>["$props"], "id">;

/** Attributes of `<auto-files>` in Markdown. */
export interface AutoFilesProps {
  /** The folder to list, relative to the Markdown file. */
  dir?: string;
  /** A glob pattern for the files to list. Repeat it to combine patterns, or start one with `!` to exclude files. */
  pattern: string;
  /** Opens every folder of the tree by default. @defaultValue false */
  defaultOpenAll?: boolean;
}

/** Attributes of `<auto-story>` in Markdown. */
export interface AutoStoryProps {
  /** A module specifier or a path to the component, relative to the Markdown file. */
  path: string;
  /** The component's named export to preview. @defaultValue "default" */
  name?: string;
  /** The name shown in the story's header. */
  displayName?: string;
  /** Initial and fixed args for the component, or a list of named variants. */
  args?: StoryArgs | (StoryArgs & VariantInfo)[];
  /** Renders the component in an iframe at this page of the site. */
  frame?: StoryFrameOptions;
}

/** Attributes of `<auto-type-table>` in Markdown. */
export interface AutoTypeTableProps {
  /** The TypeScript or `.vue` file, relative to the page, or to the working directory with `cwd`. */
  path?: string;
  /** The exported type or component to document. */
  name?: string;
  /** A TypeScript type, or declarations on several lines that follow the file at `path`. */
  type?: string;
  /** Resolves `path` from the working directory instead of the page. @defaultValue false */
  cwd?: boolean;
}
