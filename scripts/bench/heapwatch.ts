// Preloaded with `--import` in every Node process and worker thread of a measured build. It samples
// `process.memoryUsage()` every 25 ms and writes the peaks to `$HEAPWATCH_OUT.<pid>.<thread>.json` when the process or
// the thread exits, so the runner can tell the processes of a build apart.
import { writeFileSync } from "node:fs";
import { threadId } from "node:worker_threads";

const out = process.env.HEAPWATCH_OUT;
if (out) {
  const peak = { heapUsed: 0, rss: 0 };
  const sample = () => {
    const { heapUsed, rss } = process.memoryUsage();
    if (heapUsed > peak.heapUsed) peak.heapUsed = heapUsed;
    if (rss > peak.rss) peak.rss = rss;
  };
  setInterval(sample, 25).unref();
  process.on("exit", () => {
    sample();
    const mb = Object.fromEntries(
      Object.entries(peak).map(([key, value]) => [key, value / 1048576]),
    );
    try {
      writeFileSync(
        `${out}.${process.pid}.${threadId}.json`,
        JSON.stringify({ pid: process.pid, threadId, argv: process.argv.slice(1, 3), ...mb }),
      );
    } catch {
      // The folder of the run is gone once the runner has read the files of a run.
    }
  });
}
