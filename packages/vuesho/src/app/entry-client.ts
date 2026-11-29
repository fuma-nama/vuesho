import { DOCUMENT, type DocumentPayload } from "../pages/app-data";
import { createLoad } from "./data-routes";
import { createSiteApp } from "./site-app";

const base = import.meta.env.BASE_URL;
const payload: DocumentPayload = JSON.parse(
  document.getElementById(DOCUMENT.payload)!.textContent!,
);
const { lang, loaded, shared, missing, fallback } = payload;
const { pathname, search, hash } = window.location;
const load = createLoad(base, loaded, missing);

// Preload the shared data routes the page read, so their values are in the app before it hydrates, like the values
// sent with the page. A failed request is retried and reported by the code that reads the route. This is a promise
// chain rather than a top-level `await`, which would turn off Rolldown's chunk optimizations in the builds of the site
// and of the package.
void Promise.all(shared.map((path) => load(path).catch(() => {})))
  // Static hosts serve the not found page at any URL without a file, so the URL can't tell that it is a 404.
  .then(() =>
    createSiteApp(pathname + search + hash, base, lang, load, { fallback, build: import.meta.url }),
  )
  .then(({ app }) => app.mount(document.getElementById(DOCUMENT.root)!));
