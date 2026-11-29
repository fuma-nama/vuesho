import { icons } from "@lucide/vue";
import type { Component } from "vue";
import { warn } from "../site/error";
import type { Plugin } from "../site/plugin";
import type { PageTree } from "../site/types";

/**
 * Converts icon names into Lucide icons, and requires `@lucide/vue`. Each node of the page tree whose icon is a name
 * gets the component of that name. With `defaultIcon`, a node without an icon gets that one.
 */
export function lucideIconsPlugin(
  options: {
    defaultIcon?: keyof typeof icons;
  } = {},
): Plugin {
  const { defaultIcon } = options;
  // Like the `icon` option of the loader, a node whose icon is already a component keeps it.
  function replaceIcon<T extends PageTree.Node>(node: T): T {
    if (node.icon === undefined || typeof node.icon === "string") {
      const icon = node.icon ?? defaultIcon;
      const Icon: Component | undefined =
        icon === undefined ? undefined : icons[icon as keyof typeof icons];

      if (icon !== undefined && !Icon) {
        warn(
          `The icon "${icon}" isn't an icon of Lucide: use the name of one from https://lucide.dev/icons, like "BookOpen".`,
        );
      }
      node.icon = Icon;
    }

    return node;
  }

  return {
    name: "lucide-icons",
    transformPageTree: {
      file: replaceIcon,
      folder: replaceIcon,
      separator: replaceIcon,
    },
  };
}
