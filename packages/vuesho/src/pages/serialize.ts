import { escapeUTF8 } from "entities/escape";
import { isVNode, type Component, type VNode } from "vue";
import { createCache } from "../site/cache";
import { describeValue, VueshoError } from "../site/error";
import type { LayoutProps } from "../site/plugin";
import type { PageTree, SerializedPageTree } from "../site/types";
import { mapIcons, type SerializedLayoutProps } from "./app-data";

function isNode(value: unknown): value is VNode | Component {
  if (typeof value === "function" || isVNode(value)) return true;
  if (typeof value !== "object" || value === null) return false;

  const { setup, render } = value as Record<string, unknown>;
  return typeof setup === "function" || typeof render === "function";
}

const rendered = createCache<Promise<string>>();

export async function renderNode(node: VNode | Component): Promise<string> {
  // Loaded once a node renders, since the config of the site imports this module in the build.
  const { renderComponent } = await import("../server/render");
  if (isVNode(node)) return renderComponent(node);

  return rendered([node], () => renderComponent(node));
}

export async function toJson<T = Record<string, unknown>>(
  value: unknown,
  owner: string,
  field = "",
): Promise<T> {
  const renders: Promise<void>[] = [];
  const walk = (item: unknown, path: string, set: (json: unknown) => void): unknown => {
    if (item === null || typeof item === "string" || typeof item === "boolean") return item;
    if (typeof item === "number" && Number.isFinite(item)) return item;

    if (isNode(item)) {
      renders.push(renderNode(item).then(set));
      return undefined;
    }

    if (Array.isArray(item)) {
      const out: unknown[] = [];

      for (const [i, each] of item.entries()) {
        out[i] =
          each === undefined
            ? null
            : walk(each, `${path}[${i}]`, (json) => {
                out[i] = json;
              });
      }

      return out;
    }

    if (typeof item === "object" && typeof (item as { toJSON?: unknown }).toJSON === "function") {
      return walk((item as { toJSON(): unknown }).toJSON(), path, set);
    }

    const prototype = typeof item === "object" && Object.getPrototypeOf(item);
    if (prototype === Object.prototype || prototype === null) {
      const out: Record<string, unknown> = {};

      for (const [key, each] of Object.entries(item as object)) {
        if (each === undefined) continue;

        out[key] = walk(each, `${path}.${key}`, (json) => {
          out[key] = json;
        });
      }

      return out;
    }

    throw new VueshoError(
      `${owner} has \`${path.replace(/^\./, "")}\`, ${describeValue(item)}, which the browser can't receive: give it JSON, a Vue component or a VNode.`,
    );
  };

  let out = walk(value, field, (json) => {
    out = json;
  });

  await Promise.all(renders);
  return out as T;
}

const toHtml = async (value: unknown, owner: string, field: string): Promise<unknown> =>
  typeof value === "string" || typeof value === "number"
    ? escapeUTF8(String(value))
    : toJson(value, owner, field);

export async function serializePageTree(tree: PageTree.Root): Promise<SerializedPageTree> {
  const serializeNode = async (item: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const name = typeof item.name === "string" ? ` "${item.name}"` : "";
    let at = "";
    if (typeof item.url === "string") at = ` at "${item.url}"`;
    else if (item.$id) at = ` (${item.$id})`;

    const owner =
      item.type === undefined || item.type === "root"
        ? "The root of the page tree"
        : `The ${item.type} node${name}${at} of the page tree`;

    const out: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(item)) {
      if (value === undefined) continue;
      if (key === "children") {
        out[key] = await Promise.all((value as Record<string, unknown>[]).map(serializeNode));
      } else if (key === "index" || key === "fallback") {
        out[key] = await serializeNode(value as Record<string, unknown>);
      } else if (key === "name" || key === "icon") {
        out[key] = value && (await toHtml(value, owner, key));
      } else out[key] = await toJson(value, owner, key);
    }

    return out;
  };
  return { $fumadocs_loader: "page-tree", data: await serializeNode(tree as never) };
}

export async function serializePageData(
  data: object,
  owner: string,
): Promise<Record<string, unknown>> {
  const { icon } = data as { icon?: unknown };
  const out = await toJson(icon ? { ...data, icon: undefined } : data, owner, "data");

  return icon ? { ...out, icon: await toHtml(icon, owner, "data.icon") } : out;
}

export async function serializeLayoutProps({
  nav,
  ...props
}: LayoutProps): Promise<SerializedLayoutProps> {
  const owner = "The layout props";
  const renders: Promise<void>[] = [];
  const out: SerializedLayoutProps = mapIcons(props, (item, field) => {
    if (!item.icon) return item;

    const own = { ...item };
    const render = toHtml(item.icon, owner, `${field}.icon`).then((html) => {
      own.icon = html as never;
    });

    renders.push(render);
    return own;
  });

  if (nav) {
    const title = isNode(nav.title) ? { html: await renderNode(nav.title) } : nav.title;
    out.nav = { ...nav, title };
  }

  await Promise.all(renders);
  return toJson(out, owner);
}
