// The preview of `createSanity()`, which the source and the plugin import only when the site sets `preview`.
import { validateApiPerspective, type ClientPerspective, type SanityClient } from "@sanity/client";
import { validatePreviewUrl } from "@sanity/preview-url-secret";
import { LIVE_COOKIE } from "./live";
import { PREVIEW_COOKIE } from "./source";

const encoder = new TextEncoder();

/** A dataset of the site with `preview`: its client, and the token of its preview. */
export interface PreviewDataset {
  client: SanityClient;
  token: string;
}

/** The key of the signature: the token of the preview, so a new token ends every preview it signed. */
const importSigningKey = (token: string) =>
  crypto.subtle.importKey("raw", encoder.encode(token), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);

/**
 * The perspective of a preview from the one the Studio sends, like `drafts`, or `rABC,drafts` for a release, read as
 * `sanitizePerspective()` of next-sanity reads it. `raw`, which lists the drafts beside the published documents, falls
 * back to Sanity's drafts.
 */
export function parsePerspective(
  value: string | null | undefined,
): Exclude<ClientPerspective, "raw"> {
  const perspective = value?.includes(",") ? value.split(",") : value;
  if (!perspective || perspective === "raw") return "drafts";

  try {
    validateApiPerspective(perspective);
    return perspective as Exclude<ClientPerspective, "raw">;
  } catch {
    return "drafts";
  }
}

/** The perspective of a request whose cookie the server signed, which is the audience of the source. */
export async function readPreview(request: Request, token: string): Promise<string | undefined> {
  for (const part of request.headers.get("cookie")?.split(";") ?? []) {
    const at = part.indexOf("=");
    if (at < 0 || part.slice(0, at).trim() !== PREVIEW_COOKIE) continue;

    const match = /^(.+)\.([\da-f]{64})$/.exec(part.slice(at + 1).trim());
    if (!match) continue;

    let perspective: string;
    try {
      perspective = decodeURIComponent(match[1]!);
    } catch {
      continue;
    }

    const signature = Uint8Array.from(match[2]!.match(/../g)!, (hex) => Number.parseInt(hex, 16));
    // `verify()` compares in constant time, so the time of an answer reveals nothing of the signature.
    const key = await importSigningKey(token);
    if (await crypto.subtle.verify("HMAC", key, signature, encoder.encode(perspective))) {
      return perspective;
    }
  }
}

/**
 * The cookies of the preview, or the headers that clear them, with an empty value. In the Presentation tool of a Studio
 * on another site, a cookie is one of a cross-site iframe, which a browser only keeps with `SameSite=None`, and with
 * `Partitioned` when it blocks the cookies of other sites, as next-sanity sets it. Clearing it takes the same
 * attributes, since a partitioned cookie is another cookie than one of the same name.
 */
function createPreviewCookies(request: Request, base: string, value: string): string[] {
  const crossSite = request.headers.get("sec-fetch-site") === "cross-site";
  // A cookie for the base path without its trailing slash also reaches the root URL of the site, like `/docs`.
  const path = `Path=${base === "/" ? "/" : base.slice(0, -1)}`;

  const attributes = [crossSite ? "SameSite=None" : "SameSite=Lax"];
  if (crossSite || new URL(request.url).protocol === "https:") attributes.push("Secure");
  if (crossSite && request.headers.get("sec-fetch-dest") === "iframe")
    attributes.push("Partitioned");
  if (value === "") attributes.push("Max-Age=0");

  return [
    [`${PREVIEW_COOKIE}=${value}`, path, "HttpOnly", ...attributes].join("; "),
    [`${LIVE_COOKIE}=${value === "" ? "" : "1"}`, path, ...attributes].join("; "),
  ];
}

/** The response that sets the cookies of the preview, or clears them, and redirects to a path of the site. */
function redirectWithCookies(
  request: Request,
  base: string,
  value: string,
  location: string,
): Response {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const cookie of createPreviewCookies(request, base, value))
    headers.append("Set-Cookie", cookie);

  return new Response(null, { status: 307, headers });
}

/**
 * Answers the request of the Presentation tool, which carries a secret that the Studio stored in its dataset: when one
 * of the datasets has the secret, it sets the cookie of the preview, signed with the token of that dataset, and
 * redirects to the page that the Studio shows.
 */
export async function enablePreview(
  previews: readonly PreviewDataset[],
  request: Request,
  base: string,
): Promise<Response> {
  let found: { token: string; result: Awaited<ReturnType<typeof validatePreviewUrl>> } | undefined;
  for (const { client, token } of previews) {
    const result = await validatePreviewUrl(client.withConfig({ token }), request.url);
    if (!result.isValid) continue;
    found = { token, result };
    break;
  }
  if (!found) return new Response("Invalid secret", { status: 401 });

  const { token, result } = found;
  const perspective = [parsePerspective(result.studioPreviewPerspective)].flat().join(",");
  const signature = await crypto.subtle.sign(
    "HMAC",
    await importSigningKey(token),
    encoder.encode(perspective),
  );
  const hex = Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0"));

  const home = new URL(base, request.url);
  const target = new URL(result.redirectTo ?? base, home);
  // A path of the site, since a URL of another origin, or a path that starts with `//`, would redirect elsewhere.
  const location =
    target.origin === home.origin
      ? `/${target.pathname.replace(/^\/+/, "")}${target.search}${target.hash}`
      : base;

  const cookie = `${encodeURIComponent(perspective)}.${hex.join("")}`;
  return redirectWithCookies(request, base, cookie, location);
}

/** Ends the preview of a reader: clears its cookie and redirects to the home of the site, as next-sanity's route does. */
export function disablePreview(request: Request, base: string): Response {
  return redirectWithCookies(request, base, "", base);
}

/** How often the stream of changes sends a comment, so that a proxy doesn't close it as idle. */
const HEARTBEAT_INTERVAL = 20_000;

/**
 * The changes of the documents, for the pages of a reader in a preview, as server-sent events: an event `change` for
 * each change, after which a page loads itself again. `<SanityLive>` of next-sanity listens to the Live Content API of
 * Sanity in the browser, with a token of the browser for the drafts. The server listens to it here, for each dataset
 * whose token signed the cookie of the reader, with that token instead, which never leaves the server, and the page
 * needs no client of Sanity. A reader without a preview gets no stream, and loses the cookie that made its page ask for
 * one, so the browser doesn't ask again.
 *
 * A host that ends a response after a while, like a function of Vercel or Netlify, ends the stream, and the browser
 * opens it again, as `EventSource` does by itself.
 */
export async function streamLiveEvents(
  previews: readonly PreviewDataset[],
  request: Request,
  base: string,
): Promise<Response> {
  // The datasets whose token signed the cookie of the reader.
  const signed: PreviewDataset[] = [];
  for (const each of previews) {
    if ((await readPreview(request, each.token)) !== undefined) signed.push(each);
  }

  if (signed.length === 0) {
    const headers = new Headers({ "Cache-Control": "no-store" });
    headers.append("Set-Cookie", createPreviewCookies(request, base, "")[1]!);
    return new Response(null, { status: 204, headers });
  }

  const streams = signed.map(({ client, token }) =>
    client
      .withConfig({ token, useCdn: false })
      .live.events({ includeDrafts: true, tag: "vuesho.preview" }),
  );

  const encoder = new TextEncoder();
  let stop = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => controller.enqueue(encoder.encode(text));
      const subscriptions = streams.map((events) =>
        events.subscribe({
          next(event) {
            if (event.type === "message" || event.type === "restart") {
              send(`event: change\ndata: ${event.id}\n\n`);
            } else if (event.type === "goaway") {
              // Sanity closed a connection, so the browser opens the stream again.
              stop();
              try {
                controller.close();
              } catch {
                // The browser had left already.
              }
            }
          },
          error(error: unknown) {
            stop();
            controller.error(error);
          },
        }),
      );

      const heartbeat = setInterval(() => send(": heartbeat\n\n"), HEARTBEAT_INTERVAL);
      stop = () => {
        clearInterval(heartbeat);
        for (const subscription of subscriptions) subscription.unsubscribe();
      };
      request.signal.addEventListener("abort", () => stop(), { once: true });
    },
    cancel: () => stop(),
  });

  return new Response(body, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" },
  });
}
