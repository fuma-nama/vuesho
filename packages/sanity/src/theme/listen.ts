/** Runs `refresh` on each call, one run at a time, with one more run after it for the calls made meanwhile. */
function createSerialRunner(refresh: () => Promise<void>): () => void {
  let running = false;
  let again = false;
  const run = () => {
    if (running) {
      again = true;
      return;
    }

    running = true;
    refresh()
      .catch((error: unknown) => console.error(error))
      .finally(() => {
        running = false;
        if (!again) return;

        again = false;
        run();
      });
  };

  return run;
}

/**
 * Opens the stream of the changes of the documents in a preview (`streamLiveEvents()` of `../preview.ts`), and loads the page
 * again on each change, one load at a time, as `<SanityLive>` of next-sanity refreshes the router. The stream ends with
 * its response, like when a host ends a function, and `EventSource` opens it again, so the page loads again then too,
 * for a change made while it was closed. It returns a function that closes the stream.
 */
export function listen(url: string, refresh: () => Promise<void>): () => void {
  const source = new EventSource(url);
  const run = createSerialRunner(refresh);

  let opened = false;
  source.addEventListener("open", () => {
    if (opened) run();
    opened = true;
  });
  source.addEventListener("change", run);

  return () => source.close();
}

/** How often a page loads itself again once Sanity refuses its stream, as `<SanityLive>` of next-sanity does. */
const POLL_INTERVAL = 30_000;

/**
 * Follows the changes of the published documents on the page of any reader, from the stream of the Live Content API of
 * each dataset at `events`, as `<SanityLive>` of next-sanity does: the browser listens to Sanity itself, so the server
 * keeps no connection per reader. The tags of each event go to `route`, the route of `sanityPlugin()`, which marks the
 * documents stale and answers `200` when the page should load again, one load at a time.
 *
 * `EventSource` opens a stream again after a network error, with the ID of the last event, and Sanity sends the events
 * that the page missed, or `restart` when it can't, which loads the page again, as `onRestart` of `<SanityLive>` does by
 * default. Sanity sends `goaway` when the project has too many connections, after which the page loads itself again
 * every 30 seconds until Sanity welcomes the stream again, as `onGoAway` does (`dist/SanityLive.js` of next-sanity
 * 13.4).
 */
export function follow(
  events: readonly string[],
  route: string,
  refresh: () => Promise<void>,
): () => void {
  const run = createSerialRunner(refresh);

  const stops = events.map((url) => {
    const source = new EventSource(url);
    let polling: ReturnType<typeof setInterval> | undefined;

    // The tags of a change come as a message without a type of event, which the page posts to the route.
    source.addEventListener("message", (event) => {
      const { tags } = JSON.parse(event.data) as { tags?: unknown };
      fetch(route, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags }),
      }).then(
        (response) => {
          if (response.status === 200) run();
          else if (!response.ok) console.error(`${route} answered ${response.status}.`);
        },
        (error: unknown) => console.error(error),
      );
    });
    source.addEventListener("restart", run);

    source.addEventListener("welcome", () => {
      clearInterval(polling);
      polling = undefined;
    });
    source.addEventListener("goaway", (event) => {
      if (polling) return;

      polling = setInterval(run, POLL_INTERVAL);
      console.warn(
        `Sanity refused the stream of the live updates (${(event as MessageEvent).data}), so the page loads itself again every ${POLL_INTERVAL / 1000} seconds.`,
      );
    });

    // An `error` event of Sanity carries its message, while the one of `EventSource` carries none. `EventSource` closes
    // for good on an answer that isn't a stream, like the `403` of an origin that the project doesn't allow.
    source.addEventListener("error", (event) => {
      if (event instanceof MessageEvent) {
        console.error(`The Live Content API of Sanity: ${event.data}`);
      } else if (source.readyState === EventSource.CLOSED) {
        console.error(
          `The page can't follow the changes of Sanity at ${url}: add the origin of the site to the CORS origins of the project.`,
        );
      }
    });

    return () => {
      clearInterval(polling);
      source.close();
    };
  });

  return () => {
    for (const stop of stops) stop();
  };
}
