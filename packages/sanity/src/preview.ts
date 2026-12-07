import { validateApiPerspective, type ClientPerspective, type SanityClient } from "@sanity/client";
import { validatePreviewUrl } from "@sanity/preview-url-secret";
import { LIVE_COOKIE } from "./live";
import { PREVIEW_COOKIE } from "./source";

const encoder = new TextEncoder();

export interface PreviewDataset {
  client: SanityClient;
  token: string;
}

// A new token ends every preview that the old one signed.
const importSigningKey = (token: string) =>
  crypto.subtle.importKey("raw", encoder.encode(token), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);

// As `sanitizePerspective()` of next-sanity 13.4 reads it.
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

// A browser keeps the cookie of a cross-site iframe, like the Presentation tool of a Studio on another site, only with
// `SameSite=None`, and with `Partitioned` when it blocks third-party cookies, as next-sanity sets it. Clearing it takes
// the same attributes, since a partitioned cookie is another cookie than one of the same name.
function createPreviewCookies(request: Request, base: string, value: string): string[] {
  const crossSite = request.headers.get("sec-fetch-site") === "cross-site";
  // A cookie for the base path without its trailing slash also reaches the root URL of the site, like `/docs`.
  const path = `Path=${base === "/" ? "/" : base.slice(0, -1)}`;

  const attributes = [crossSite ? "SameSite=None" : "SameSite=Lax"];
  if (crossSite || new URL(request.url).protocol === "https:") attributes.push("Secure");
  if (crossSite && request.headers.get("sec-fetch-dest") === "iframe") {
    attributes.push("Partitioned");
  }
  if (value === "") attributes.push("Max-Age=0");

  return [
    [`${PREVIEW_COOKIE}=${value}`, path, "HttpOnly", ...attributes].join("; "),
    [`${LIVE_COOKIE}=${value === "" ? "" : "1"}`, path, ...attributes].join("; "),
  ];
}

function redirectWithCookies(
  request: Request,
  base: string,
  value: string,
  location: string,
): Response {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const cookie of createPreviewCookies(request, base, value)) {
    headers.append("Set-Cookie", cookie);
  }

  return new Response(null, { status: 307, headers });
}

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

export function disablePreview(request: Request, base: string): Response {
  return redirectWithCookies(request, base, "", base);
}

// A proxy closes a stream that stays idle.
const HEARTBEAT_INTERVAL = 20_000;

export async function streamLiveEvents(
  previews: readonly PreviewDataset[],
  request: Request,
  base: string,
): Promise<Response> {
  const signedPreviews: PreviewDataset[] = [];
  for (const each of previews) {
    if ((await readPreview(request, each.token)) !== undefined) signedPreviews.push(each);
  }

  if (signedPreviews.length === 0) {
    const headers = new Headers({ "Cache-Control": "no-store" });
    // The page loses the cookie that made it ask for a stream, so it doesn't ask again.
    const [, clearLiveCookie] = createPreviewCookies(request, base, "");
    headers.append("Set-Cookie", clearLiveCookie!);
    return new Response(null, { status: 204, headers });
  }

  const streams = signedPreviews.map(({ client, token }) =>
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
