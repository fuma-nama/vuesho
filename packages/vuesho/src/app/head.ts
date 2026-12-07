import type { HeadTag } from "../site/head";
import { VueshoError } from "../site/error";

function createHeadElement(tag: HeadTag): Element {
  const element = document.createElement(tag.tag);

  for (const [name, value] of Object.entries(tag.attrs ?? {})) {
    if (value !== undefined && value !== false) {
      element.setAttribute(name, value === true ? "" : value);
    }
  }

  if (tag.content) element.textContent = tag.content;
  return element;
}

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
        if (add) {
          element.style.setProperty(property, declared, parsed.getPropertyPriority(property));
        } else if (element.style.getPropertyValue(property) === declared) {
          element.style.removeProperty(property);
        }
      }
    } else if (add) element.setAttribute(name, value);
    else if (element.getAttribute(name) === value) element.removeAttribute(name);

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

const stylesheets = new Map<string, Promise<void>>();

export function addLink(rel: string, href: string, as?: string): Promise<void> | undefined {
  if (document.head.querySelector(`link[rel="${rel}"][href="${CSS.escape(href)}"]`)) {
    return rel === "stylesheet" ? stylesheets.get(href) : undefined;
  }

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
