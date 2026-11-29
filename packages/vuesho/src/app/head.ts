import type { HeadTag } from "../site/head";
import { VueshoError } from "../site/error";

function createHeadElement(tag: HeadTag): Element {
  const element = document.createElement(tag.tag);

  for (const [name, value] of Object.entries(tag.attrs ?? {})) {
    if (value !== undefined && value !== false)
      element.setAttribute(name, value === true ? "" : value);
  }

  if (tag.content) element.textContent = tag.content;
  return element;
}

/**
 * Sets or removes only the attributes that a tag gives to `html` or `body`. Other code sets attributes on these
 * elements too, like the class and the `color-scheme` of the color mode. So `class` changes token by token and `style`
 * declaration by declaration, and any other attribute is removed only while it still has the value the tag gave it.
 */
function applyRootTag(element: HTMLElement, tag: HeadTag, add: boolean): void {
  for (const [name, attr] of Object.entries(tag.attrs ?? {})) {
    if (attr === undefined || attr === false) continue;

    const value = attr === true ? "" : attr;

    if (name === "class") {
      const tokens = value.split(/\s+/).filter(Boolean);
      if (add) element.classList.add(...tokens);
      else element.classList.remove(...tokens);
    } else if (name === "style") {
      const parsed = document.createElement("div").style;
      parsed.cssText = value;

      for (const property of Array.from(parsed)) {
        const declared = parsed.getPropertyValue(property);
        if (add)
          element.style.setProperty(property, declared, parsed.getPropertyPriority(property));
        else if (element.style.getPropertyValue(property) === declared) {
          element.style.removeProperty(property);
        }
      }
    } else if (add) element.setAttribute(name, value);
    else if (element.getAttribute(name) === value) element.removeAttribute(name);

    // Remove an attribute left empty, so the element is as it was before the page set it.
    if (!add && (name === "class" || name === "style") && !element.getAttribute(name)) {
      element.removeAttribute(name);
    }
  }
}

export function swapHead(previous: readonly HeadTag[], next: readonly HeadTag[]): void {
  const previousKeys = previous.map((tag) => JSON.stringify(tag));
  const nextKeys = next.map((tag) => JSON.stringify(tag));
  const before = new Set(previousKeys);
  const after = new Set(nextKeys);

  // A tag of `html` or `body` sets the attributes of that element, which the document has already.
  const findRootElement = (tag: HeadTag) => {
    if (tag.tag === "html") return document.documentElement;
    if (tag.tag === "body") return document.body;
    return undefined;
  };

  for (const [i, tag] of previous.entries()) {
    if (after.has(previousKeys[i]!)) continue;

    const element = findRootElement(tag);
    if (element) {
      applyRootTag(element, tag, false);
      continue;
    }

    const own = createHeadElement(tag);
    for (const shown of document.head.children) {
      if (!shown.isEqualNode(own)) continue;
      shown.remove();
      break;
    }
  }

  for (const [i, tag] of next.entries()) {
    if (before.has(nextKeys[i]!)) continue;

    const element = findRootElement(tag);
    if (element) applyRootTag(element, tag, true);
    else document.head.append(createHeadElement(tag));
  }
}

// The stylesheets the app added, by URL, until they load, so a navigation that needs one that another navigation added
// waits for it too.
const stylesheets = new Map<string, Promise<void>>();

/**
 * Adds a `<link>` to the head, unless the document has one of the same `rel` and `href`, since a page that a reader
 * points at again, or comes back to, gives its files again. A stylesheet resolves once it loads, and rejects when it
 * fails to, also for a navigation that finds it added.
 */
export function addLink(rel: string, href: string, as?: string): Promise<void> | undefined {
  if (document.head.querySelector(`link[rel="${rel}"][href="${CSS.escape(href)}"]`))
    return rel === "stylesheet" ? stylesheets.get(href) : undefined;

  const link = document.createElement("link");
  link.rel = rel;
  if (as) link.as = as;
  link.href = href;

  if (rel === "stylesheet") {
    const loaded = new Promise<void>((resolve, reject) => {
      link.addEventListener("load", () => resolve());
      link.addEventListener("error", () =>
        reject(new VueshoError(`The stylesheet "${href}" failed to load.`)),
      );
    });

    stylesheets.set(href, loaded);
    loaded.then(
      () => stylesheets.delete(href),
      () => stylesheets.delete(href),
    );
  }

  document.head.append(link);
  return rel === "stylesheet" ? stylesheets.get(href) : undefined;
}
