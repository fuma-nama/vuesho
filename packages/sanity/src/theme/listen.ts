function createSerialRunner(refresh: () => Promise<void>): () => void {
  let running = false;
  let rerunRequested = false;
  const run = () => {
    if (running) {
      rerunRequested = true;
      return;
    }

    running = true;
    refresh()
      .catch((error: unknown) => console.error(error))
      .finally(() => {
        running = false;
        if (!rerunRequested) return;

        rerunRequested = false;
        run();
      });
  };

  return run;
}

/** Opens the stream of the changes of a preview, and loads the page again on each change. It returns a function that closes the stream. */
export function listen(url: string, refresh: () => Promise<void>): () => void {
  const source = new EventSource(url);
  const run = createSerialRunner(refresh);

  let openedBefore = false;
  // `EventSource` opens the stream again when its response ends, like when a host ends a function, and a change may
  // have come meanwhile.
  source.addEventListener("open", () => {
    if (openedBefore) run();
    openedBefore = true;
  });
  source.addEventListener("change", run);

  return () => source.close();
}

// As `<SanityLive>` of next-sanity 13.4 (`dist/SanityLive.js`): `restart` loads the page again, and after `goaway` the
// page loads itself again every 30 seconds until Sanity sends `welcome`.
const POLL_INTERVAL = 30_000;

/** Follows the changes of the published documents from the Live Content API, and loads the page again when one changes it. */
export function follow(
  events: readonly string[],
  route: string,
  refresh: () => Promise<void>,
): () => void {
  const run = createSerialRunner(refresh);

  const stops = events.map((url) => {
    const source = new EventSource(url);
    let polling: ReturnType<typeof setInterval> | undefined;

    // Sanity sends the tags of a change as a message without a type of event.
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
