import type { HeadTag } from "vuesho/config";
import type {
  MintlifyDocsJson,
  MintlifyFont,
  MintlifyFonts,
  MintlifyIntegrations,
} from "./docs-json";

/** The font of the headings and of the text, which one font of `fonts` gives both. */
function splitFonts(fonts: MintlifyFonts): { heading?: MintlifyFont; body?: MintlifyFont } {
  if ("family" in fonts && typeof fonts.family === "string") {
    const font = fonts as MintlifyFont;
    return { heading: font, body: font };
  }

  const split = fonts as { heading?: MintlifyFont; body?: MintlifyFont };
  return { heading: split.heading, body: split.body };
}

/** A readable color of text on a background of `hex`. */
export function pickForeground(hex: string): string {
  const value = hex.replace("#", "");
  if (value.length !== 3 && value.length !== 6) return "#ffffff";

  const size = value.length === 3 ? 1 : 2;
  const parseChannel = (i: number) => {
    const part = value.slice(i * size, (i + 1) * size);
    return parseInt(size === 1 ? part + part : part, 16) / 255;
  };
  const luminance = 0.2126 * parseChannel(0) + 0.7152 * parseChannel(1) + 0.0722 * parseChannel(2);
  return luminance > 0.55 ? "#0a0a0a" : "#ffffff";
}

/** The CSS of `colors`, `background` and `fonts`. A path of an image or a font gets the base path from `withBase`. */
export function renderThemeCss(docs: MintlifyDocsJson, withBase: (path: string) => string): string {
  const { primary, light } = docs.colors;
  const dark = light ?? primary;
  const background = docs.background;

  const lightVariables = [
    `--color-fd-primary: ${primary};`,
    `--color-fd-primary-foreground: ${pickForeground(primary)};`,
    `--color-fd-ring: ${primary};`,
  ];
  const darkVariables = [
    `--color-fd-primary: ${dark};`,
    `--color-fd-primary-foreground: ${pickForeground(dark)};`,
    `--color-fd-ring: ${dark};`,
  ];
  if (background?.color?.light) {
    lightVariables.push(`--color-fd-background: ${background.color.light};`);
  }
  if (background?.color?.dark) {
    darkVariables.push(`--color-fd-background: ${background.color.dark};`);
  }
  const rules = [`:root{${lightVariables.join("")}}`, `.dark{${darkVariables.join("")}}`];

  const image = background?.image;
  if (image) {
    const renderBackgroundCss = (url: string) =>
      `background-image:url(${JSON.stringify(withBase(url))});background-size:cover;background-position:center;background-attachment:fixed;`;
    if (typeof image === "string") {
      rules.push(`body{${renderBackgroundCss(image)}}`);
    } else {
      rules.push(
        `body{${renderBackgroundCss(image.light)}}`,
        `.dark body{${renderBackgroundCss(image.dark)}}`,
      );
    }
  }

  if (docs.fonts) {
    const { heading, body } = splitFonts(docs.fonts);
    for (const font of new Set([heading, body])) {
      if (!font?.source) continue;

      const format = font.format ? ` format(${JSON.stringify(font.format)})` : "";
      const url = JSON.stringify(withBase(font.source));
      rules.push(
        `@font-face{font-family:${JSON.stringify(font.family)};src:url(${url})${format};font-weight:${font.weight ?? "100 900"};font-display:swap;}`,
      );
    }

    if (body) {
      const weight = body.weight ? `font-weight:${body.weight};` : "";
      rules.push(
        `body{font-family:${JSON.stringify(body.family)},ui-sans-serif,system-ui,sans-serif;${weight}}`,
      );
    }

    if (heading) {
      const weight = heading.weight ? `font-weight:${heading.weight};` : "";
      rules.push(
        `h1,h2,h3,h4,h5,h6{font-family:${JSON.stringify(heading.family)},ui-sans-serif,system-ui,sans-serif;${weight}}`,
      );
    }
  }

  return rules.join("\n");
}

/**
 * The tags of every page: the CSS of the theme, the favicon, the fonts, `seo.metatags` and the integrations. The server
 * gives a path of the site in an attribute the base path, while the URLs in the CSS of the theme get it from `withBase`.
 */
export function createSiteHead(
  docs: MintlifyDocsJson,
  withBase: (path: string) => string,
): HeadTag[] {
  const tags: HeadTag[] = [{ tag: "style", content: renderThemeCss(docs, withBase) }];

  const favicon = docs.favicon;
  if (typeof favicon === "string") {
    tags.push({ tag: "link", attrs: { rel: "icon", href: favicon } });
  } else if (favicon) {
    tags.push(
      {
        tag: "link",
        attrs: {
          rel: "icon",
          href: favicon.light,
          media: "(prefers-color-scheme: light)",
        },
      },
      {
        tag: "link",
        attrs: { rel: "icon", href: favicon.dark, media: "(prefers-color-scheme: dark)" },
      },
    );
  }

  if (docs.fonts) {
    // The stylesheet of Google Fonts of the fonts without a source of their own.
    const { heading, body } = splitFonts(docs.fonts);
    const families = new Set<string>();
    for (const font of new Set([heading, body])) {
      if (!font || font.source) continue;

      const weight = font.weight ? `:wght@${font.weight}` : ":wght@400;500;600;700";
      families.add(`family=${encodeURIComponent(font.family).replace(/%20/g, "+")}${weight}`);
    }

    if (families.size > 0) {
      const href = `https://fonts.googleapis.com/css2?${[...families].join("&")}&display=swap`;
      tags.push(
        { tag: "link", attrs: { rel: "preconnect", href: "https://fonts.googleapis.com" } },
        {
          tag: "link",
          attrs: { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: "anonymous" },
        },
        { tag: "link", attrs: { rel: "stylesheet", href } },
      );
    }
  }

  for (const [key, content] of Object.entries(docs.seo?.metatags ?? {})) {
    const name = /^(og|article|fb|profile|book|music|video):/.test(key) ? "property" : "name";
    tags.push({ tag: "meta", attrs: { [name]: key, content } });
  }

  // The scripts of the analytics of `integrations` in `docs.json`, from `@fumapress/mintlify`.
  const integrations: MintlifyIntegrations = docs.integrations ?? {};

  if (integrations.ga4) {
    const id = integrations.ga4.measurementId;
    tags.push(
      createExternalScript({
        async: true,
        src: `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`,
      }),
      createInlineScript(
        `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${JSON.stringify(id)});`,
      ),
    );
  }

  if (integrations.gtm) {
    const id = integrations.gtm.tagId;
    tags.push(
      createInlineScript(
        `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer',${JSON.stringify(id)});`,
      ),
    );
  }

  if (integrations.plausible) {
    const { domain, server = "plausible.io" } = integrations.plausible;
    tags.push(
      createExternalScript({
        defer: true,
        "data-domain": domain,
        src: `https://${server.replace(/^https?:\/\//, "")}/js/script.js`,
      }),
    );
  }

  if (integrations.fathom) {
    tags.push(
      createExternalScript({
        src: "https://cdn.usefathom.com/script.js",
        "data-site": integrations.fathom.siteId,
        defer: true,
      }),
    );
  }

  if (integrations.pirsch) {
    tags.push(
      createExternalScript({
        defer: true,
        src: "https://api.pirsch.io/pa.js",
        id: "pianjs",
        "data-code": integrations.pirsch.id,
      }),
    );
  }

  if (integrations.posthog) {
    const { apiKey, apiHost = "https://us.i.posthog.com" } = integrations.posthog;
    tags.push(
      createInlineScript(
        `!function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="init capture register register_once register_for_session unregister unregister_for_session getFeatureFlag getFeatureFlagPayload isFeatureEnabled reloadFeatureFlags updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures on onFeatureFlags onSessionId getSurveys getActiveMatchingSurveys renderSurvey canRenderSurvey identify setPersonProperties group resetGroups setPersonPropertiesForFlags resetPersonPropertiesForFlags setGroupPropertiesForFlags resetGroupPropertiesForFlags reset get_distinct_id getGroups get_session_id get_session_replay_url alias set_config startSessionRecording stopSessionRecording sessionRecordingStarted captureException loadToolbar get_property getSessionProperty createPersonProfile opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing clear_opt_in_out_capturing debug".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);posthog.init(${JSON.stringify(apiKey)},{api_host:${JSON.stringify(apiHost)}});`,
      ),
    );
  }

  if (integrations.mixpanel) {
    const { projectToken, region } = integrations.mixpanel;
    // The host of the region of the data, which only the regions besides the US have.
    const apiHost =
      region === "eu" || region === "in" ? `https://api-${region}.mixpanel.com` : undefined;
    tags.push(
      createExternalScript({
        async: true,
        src: "https://cdn.mxpnl.com/libs/mixpanel-2-latest.min.js",
      }),
      createInlineScript(
        `window.addEventListener('load',function(){if(window.mixpanel)mixpanel.init(${JSON.stringify(projectToken)}${apiHost ? `,{api_host:${JSON.stringify(apiHost)}}` : ""});});`,
      ),
    );
  }

  if (integrations.amplitude) {
    tags.push(
      createExternalScript({
        async: true,
        src: "https://cdn.amplitude.com/libs/analytics-browser-2.11.1-min.js.gz",
      }),
      createInlineScript(
        `window.addEventListener('load',function(){if(window.amplitude)amplitude.init(${JSON.stringify(integrations.amplitude.apiKey)});});`,
      ),
    );
  }

  if (integrations.clarity) {
    tags.push(
      createInlineScript(
        `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script",${JSON.stringify(integrations.clarity.projectId)});`,
      ),
    );
  }

  if (integrations.heap) {
    tags.push(
      createInlineScript(
        `window.heap=window.heap||[],heap.load=function(e,t){window.heap.appid=e,window.heap.config=t=t||{};var r=document.createElement("script");r.type="text/javascript",r.async=!0,r.src="https://cdn.heapanalytics.com/js/heap-"+e+".js";var a=document.getElementsByTagName("script")[0];a.parentNode.insertBefore(r,a);for(var n=function(e){return function(){heap.push([e].concat(Array.prototype.slice.call(arguments,0)))}},p=["addEventProperties","addUserProperties","clearEventProperties","identify","resetIdentity","removeEventProperty","setEventProperties","track","unsetEventProperty"],o=0;o<p.length;o++)heap[p[o]]=n(p[o])};heap.load(${JSON.stringify(integrations.heap.appId)});`,
      ),
    );
  }

  if (integrations.hotjar) {
    const { hjid, hjsv } = integrations.hotjar;
    tags.push(
      createInlineScript(
        `(function(h,o,t,j,a,r){h.hj=h.hj||function(){(h.hj.q=h.hj.q||[]).push(arguments)};h._hjSettings={hjid:${JSON.stringify(hjid)},hjsv:${JSON.stringify(hjsv)}};a=o.getElementsByTagName('head')[0];r=o.createElement('script');r.async=1;r.src=t+h._hjSettings.hjid+j+h._hjSettings.hjsv;a.appendChild(r);})(window,document,'https://static.hotjar.com/c/hotjar-','.js?sv=');`,
      ),
    );
  }

  if (integrations.intercom) {
    const appId = integrations.intercom.appId;
    tags.push(
      createInlineScript(
        `window.intercomSettings={api_base:"https://api-iam.intercom.io",app_id:${JSON.stringify(appId)}};(function(){var w=window;var ic=w.Intercom;if(typeof ic==="function"){ic('reattach_activator');ic('update',w.intercomSettings);}else{var d=document;var i=function(){i.c(arguments);};i.q=[];i.c=function(args){i.q.push(args);};w.Intercom=i;var l=function(){var s=d.createElement('script');s.type='text/javascript';s.async=true;s.src='https://widget.intercom.io/widget/'+${JSON.stringify(appId)};var x=d.getElementsByTagName('script')[0];x.parentNode.insertBefore(s,x);};if(document.readyState==='complete'){l();}else if(w.attachEvent){w.attachEvent('onload',l);}else{w.addEventListener('load',l,false);}}})();`,
      ),
    );
  }

  if (integrations.koala) {
    tags.push(
      createInlineScript(
        `!function(t){if(window.ko)return;window.ko=[],["identify","track","removeListeners","on","off","qualify","ready"].forEach(function(t){ko[t]=function(){var n=[].slice.call(arguments);return n.unshift(t),ko.push(n),ko}});var n=document.createElement("script");n.async=!0,n.setAttribute("src","https://cdn.getkoala.com/v1/"+t+"/sdk.js"),(document.body||document.head).appendChild(n)}(${JSON.stringify(integrations.koala.publicApiKey)});`,
      ),
    );
  }

  if (integrations.logrocket) {
    tags.push(
      createExternalScript({
        async: true,
        src: "https://cdn.logrocket.io/LogRocket.min.js",
        crossorigin: "anonymous",
      }),
      createInlineScript(
        `window.addEventListener('load',function(){if(window.LogRocket)window.LogRocket.init(${JSON.stringify(integrations.logrocket.appId)});});`,
      ),
    );
  }

  if (integrations.segment) {
    const key = integrations.segment.key;
    tags.push(
      createInlineScript(
        `!function(){var i="analytics",analytics=window[i]=window[i]||[];if(!analytics.initialize)if(analytics.invoked)window.console&&console.error&&console.error("Segment snippet included twice.");else{analytics.invoked=!0;analytics.methods=["trackSubmit","trackClick","trackLink","trackForm","pageview","identify","reset","group","track","ready","alias","debug","page","screen","once","off","on","addSourceMiddleware","addIntegrationMiddleware","setAnonymousId","addDestinationMiddleware","register"];analytics.factory=function(e){return function(){if(window[i].initialized)return window[i][e].apply(window[i],arguments);var n=Array.prototype.slice.call(arguments);if(["track","screen","alias","group","page","identify"].indexOf(e)>-1){var c=document.querySelector("link[rel='canonical']");n.push({__t:"bpc",c:c&&c.getAttribute("href")||void 0,p:location.pathname,u:location.href,s:location.search,t:document.title,r:document.referrer})}n.unshift(e);analytics.push(n);return analytics}};for(var n=0;n<analytics.methods.length;n++){var key=analytics.methods[n];analytics[key]=analytics.factory(key)}analytics.load=function(key,n){var t=document.createElement("script");t.type="text/javascript";t.async=!0;t.setAttribute("data-global-segment-analytics-key",i);t.src="https://cdn.segment.com/analytics.js/v1/"+key+"/analytics.min.js";var r=document.getElementsByTagName("script")[0];r.parentNode.insertBefore(t,r);analytics._loadOptions=n};analytics._writeKey=key="${key.replace(/[^\w-]/g, "")}";analytics.SNIPPET_VERSION="5.2.0";analytics.load(key);analytics.page()}}();`,
      ),
    );
  }

  return tags;
}

function createInlineScript(code: string): HeadTag {
  return { tag: "script", content: code };
}

function createExternalScript(attrs: Record<string, string | boolean>): HeadTag {
  return { tag: "script", attrs };
}
