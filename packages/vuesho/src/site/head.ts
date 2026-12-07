import { h, type FunctionalComponent } from "vue";
import { encodePath } from "../routes/paths";
import { toNotFoundPath } from "../routes/routes";
import type { Plugin } from "./plugin";
import type { SiteConfig } from "./types";

/** A tag of `<head>`, with HTML attribute names. A tag `html` or `body` sets attributes of that element. */
export interface HeadTag {
  tag: string;
  attrs?: Record<string, string | boolean | undefined>;
  content?: string;
}

const META_NAMES = ["name", "property", "http-equiv"];

function readTagKey(tag: HeadTag): string | undefined {
  const given = tag.attrs ?? {};

  if (tag.tag === "title" || tag.tag === "html" || tag.tag === "body") return tag.tag;

  if (tag.tag === "meta") {
    const name = META_NAMES.find((each) => typeof given[each] === "string");
    if (name) return `meta:${name}:${given[name]}`;
    if (given.charset !== undefined) return "meta:charset";
  }

  if (tag.tag === "link" && given.rel === "canonical") return "link:canonical";
  if (tag.tag === "link" && given.rel === "alternate" && typeof given.hreflang === "string") {
    return `link:alternate:${given.hreflang}`;
  }
}

export function mergeHead(...lists: readonly (readonly HeadTag[] | undefined)[]): HeadTag[] {
  const keyed = new Map<string, HeadTag>();
  const seen = new Set<string>();
  const out: (HeadTag | string)[] = [];

  for (const list of lists) {
    for (const tag of list ?? []) {
      const key = readTagKey(tag);

      if (key === undefined) {
        const id = JSON.stringify([tag.tag, tag.attrs ?? {}, tag.content ?? ""]);
        if (!seen.has(id)) out.push(tag);
        seen.add(id);
        continue;
      }

      const before = keyed.get(key);
      if (!before) out.push(key);

      const attrs = before &&
        (key === "html" || key === "body") && { ...before.attrs, ...tag.attrs };
      keyed.set(key, attrs ? { tag: key, attrs } : tag);
    }
  }

  return out.map((item) => (typeof item === "string" ? keyed.get(item)! : item));
}

export function addBaseToTags(tags: readonly HeadTag[] | undefined, base: string): HeadTag[] {
  return (tags ?? []).map((tag) => {
    let attrs: HeadTag["attrs"];

    for (const name of ["href", "src"]) {
      const value = tag.attrs?.[name];
      if (typeof value !== "string" || !/^\/(?!\/)/.test(value)) continue;

      attrs ??= { ...tag.attrs };
      attrs[name] = base + value.slice(1);
    }

    return attrs ? { ...tag, attrs } : tag;
  });
}

export function sitePlugin(): Plugin {
  return {
    name: "core:site",
    async head({ page, route, path, lang, pageData }) {
      const { name, description: ofSite, lang: tag, dir } = this.getSite(lang);
      const description = pageData.description ?? ofSite;
      const title = pageData.title ?? name;
      const tags: HeadTag[] = [{ tag: "html", attrs: { lang: tag, dir } }];
      const fullTitle =
        pageData.title === name ? (name ?? "") : [pageData.title, name].filter(Boolean).join(" | ");

      tags.push({ tag: "title", content: fullTitle });

      const pushMeta = (key: "name" | "property", value: string, content: string | undefined) => {
        if (content) tags.push({ tag: "meta", attrs: { [key]: value, content } });
      };

      pushMeta("name", "description", description);
      pushMeta("name", "robots", pageData.noindex ? "noindex" : undefined);

      if (pageData.markdownUrl) {
        const href = encodePath(pageData.markdownUrl);
        tags.push({ tag: "link", attrs: { rel: "alternate", type: "text/markdown", href } });
      }

      pushMeta("property", "og:title", title);
      pushMeta("property", "og:description", description);
      pushMeta("property", "og:site_name", name);
      if (route && route.path === toNotFoundPath(this, route.lang)) return tags;

      if (this.site.baseUrl) {
        const shown = page ? (this.getFallbackOrigin(page) ?? page) : undefined;
        const href = this.absoluteUrl(shown?.url ?? path);
        tags.push(
          { tag: "link", attrs: { rel: "canonical", href } },
          { tag: "meta", attrs: { property: "og:url", content: href } },
        );
      }

      const alternates = page ? this.getPageAlternates(page) : this.getPageAlternates(route!, path);
      const hrefs = alternates.map(({ url }) => this.absoluteUrl(url));
      if (new Set(hrefs).size < 2) return tags;

      const createLink = (hreflang: string, href: string) => ({
        tag: "link",
        attrs: { rel: "alternate", hreflang, href },
      });

      for (const [i, { lang }] of alternates.entries()) {
        tags.push(createLink(this.getSite(lang).lang, hrefs[i]!));
      }

      const fallback = alternates.findIndex((each) => each.lang === this.defaultLanguage);
      tags.push(createLink("x-default", hrefs[fallback === -1 ? 0 : fallback]!));

      return tags;
    },
    layoutProps({ lang }) {
      const { git, logo } = this.site;
      const siteName = this.getSite(lang).name;
      // The UI's stylesheet has only the classes of its own sources.
      const title = logo
        ? h("span", { style: "display: inline-flex; align-items: center; gap: 0.625rem" }, [
            h("img", {
              src: this.addBasePath(logo),
              alt: "",
              style: "height: 1.5rem; width: auto",
            }),
            siteName,
          ])
        : siteName;
      const nav = { title, url: this.getHomeUrl(lang) };
      if (!git) return { nav };

      const provider = git.provider ?? "github";
      if (provider === "github") return { nav, githubUrl: toRepositoryUrl(git) };
      const { name, icon } = hosts[provider];

      return {
        nav,
        links: [
          {
            type: "icon",
            icon,
            text: name,
            label: name,
            url: toRepositoryUrl(git),
            external: true,
          },
        ],
      };
    },
  };
}

type Git = NonNullable<SiteConfig["git"]>;

const createBrandIcon =
  (d: string): FunctionalComponent =>
  () =>
    h("svg", { "aria-hidden": "true", viewBox: "0 0 24 24", fill: "currentColor" }, [
      h("path", { d }),
    ]);

// The public instance of each host. The layouts have an icon of their own for GitHub, and the others come from Simple
// Icons (https://simpleicons.org, CC0-1.0), as in Fumapress.
const hosts = {
  github: { url: "https://github.com", name: "GitHub", icon: undefined },
  gitlab: {
    url: "https://gitlab.com",
    name: "GitLab",
    icon: createBrandIcon(
      "m23.6004 9.5927-.0337-.0862L20.3.9814a.851.851 0 0 0-.3362-.405.8748.8748 0 0 0-.9997.0539.8748.8748 0 0 0-.29.4399l-2.2055 6.748H7.5375l-2.2057-6.748a.8573.8573 0 0 0-.29-.4412.8748.8748 0 0 0-.9997-.0537.8585.8585 0 0 0-.3361.4049L.4332 9.5015l-.0325.0862a6.0657 6.0657 0 0 0 2.0119 7.0105l.0113.0087.03.0213 4.976 3.7264 2.4617 1.8633 1.4995 1.1321a1.0085 1.0085 0 0 0 1.2197 0l1.4995-1.1321 2.4616-1.8633 5.006-3.7489.0125-.01a6.0682 6.0682 0 0 0 2.0099-7.003z",
    ),
  },
  bitbucket: {
    url: "https://bitbucket.org",
    name: "Bitbucket",
    icon: createBrandIcon(
      "M.778 1.213a.768.768 0 0 0-.768.892l3.263 19.81c.084.5.515.868 1.022.873H19.95a.772.772 0 0 0 .77-.646l3.27-20.03a.768.768 0 0 0-.768-.891zM14.52 15.53H9.522L8.17 8.466h7.561z",
    ),
  },
};

const toRepositoryUrl = (git: Git) =>
  `${(git.url ?? hosts[git.provider ?? "github"].url).replace(/\/+$/, "")}/${git.user}/${git.repo}`;

export function toFileUrl(git: Git, file: string): string | undefined {
  const segments: string[] = [];

  for (const segment of `${git.dir ?? ""}/${file}`.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment !== "..") segments.push(segment);
    else if (segments.pop() === undefined) return;
  }

  const at = `${git.branch ?? "main"}/${segments.map(encodeURIComponent).join("/")}`;
  const kind = { github: "blob", gitlab: "-/blob", bitbucket: "src" }[git.provider ?? "github"];

  return `${toRepositoryUrl(git)}/${kind}/${at}`;
}
