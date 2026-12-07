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

// A promise chain rather than a top-level `await`, which turns off Rolldown's chunk optimizations.
void Promise.all(shared.map((path) => load(path).catch(() => {})))
  .then(() =>
    createSiteApp(pathname + search + hash, base, lang, load, { fallback, build: import.meta.url }),
  )
  .then(({ app }) => app.mount(document.getElementById(DOCUMENT.root)!));
