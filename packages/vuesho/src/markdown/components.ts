// The components that `core:markdown` gives every page by name: the Markdown elements map as in `mdx.tsx` of Fumadocs
// UI, and its components of content. A page imports those it uses from here, so it loads only them.
export { Link as a } from "vuesho/client";
export { default as img } from "./elements/img";
export { default as table } from "./elements/table";
export { default as pre } from "./elements/pre";
export { h1, h2, h3, h4, h5, h6 } from "./elements/headings";
export { Accordion, Accordions } from "../ui/components/accordion";
export {
  Callout,
  CalloutContainer,
  CalloutDescription,
  CalloutTitle,
} from "../ui/components/callout";
export { Card, Cards } from "../ui/components/card";
export {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
} from "../ui/components/codeblock";
export { File, Files, Folder } from "../ui/components/files";
export { ImageZoom } from "../ui/components/image-zoom";
export { default as InlineTOC } from "./inline-toc";
export { Step, Steps } from "../ui/components/steps";
export { Tab, Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/components/tabs";
export { TypeTable } from "../ui/components/type-table";
