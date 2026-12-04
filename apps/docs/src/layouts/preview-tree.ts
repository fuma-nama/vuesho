import { Book, Palette, Rocket, Server, Terminal } from "@lucide/vue";
import { flattenTree } from "vuesho/page-tree";
import type * as PageTree from "vuesho/page-tree";

/** The URL of the story frame of the layouts, `src/pages/story/layouts/[...path].vue`. */
export const frameUrl = "/story/layouts";

function createPage(name: string, path: string, description: string, icon?: PageTree.Item["icon"]) {
  return {
    type: "page",
    name,
    url: path ? `${frameUrl}/${path}` : frameUrl,
    description,
    icon,
  } satisfies PageTree.Item;
}

/**
 * The page tree of the preview, as in the layout previews of Fumadocs' docs. Its pages are paths of the frame, so
 * navigating in the preview keeps the story on screen. Its two root folders are the tabs of the layouts.
 */
export const tree: PageTree.Root = {
  name: "Docs",
  children: [
    {
      type: "folder",
      name: "Framework",
      description: "Build your docs site",
      root: true,
      icon: Book,
      children: [
        { type: "separator", name: "Introduction" },
        createPage("Overview", "", "An introduction to the framework.", Book),
        createPage("Quick Start", "quick-start", "Create your first docs site.", Rocket),
        createPage("Themes", "themes", "Customize the colors of your site.", Palette),
        { type: "separator", name: "Writing" },
        createPage("Markdown", "markdown", "The syntax of Markdown."),
        createPage("Search", "search", "Make your content searchable."),
        {
          type: "folder",
          name: "Components",
          children: [
            createPage("Callout", "components/callout", "Highlight important information."),
            createPage("Cards", "components/cards", "Link to other pages."),
            createPage("Tabs", "components/tabs", "Switch between content."),
          ],
        },
        {
          type: "folder",
          name: "Deployment",
          children: [
            createPage("Static Export", "deployment/static", "Export your site as static files."),
            createPage("Docker", "deployment/docker", "Deploy your site in a container."),
          ],
        },
      ],
    },
    {
      type: "folder",
      name: "API Reference",
      description: "Endpoints of the REST API",
      root: true,
      icon: Server,
      children: [
        createPage("Introduction", "api", "Get started with the REST API.", Terminal),
        createPage("Authentication", "api/authentication", "Authorize your requests."),
        {
          type: "folder",
          name: "Pages",
          defaultOpen: true,
          children: [
            createPage("List Pages", "api/pages", "Get the pages of a site."),
            createPage("Get Page", "api/pages/get", "Get the content of a page."),
            createPage("Delete Page", "api/pages/delete", "Delete a page."),
          ],
        },
      ],
    },
  ],
};

/** The pages of the tree, in sidebar order. */
export const pages = flattenTree(tree.children);
