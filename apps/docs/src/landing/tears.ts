import { h, type FunctionalComponent } from "vue";
import type { Box } from "./geometry";
import type { HeroIds } from "./ids";
import { findElement, type Draw, type Writer } from "./motion";
import { SCORE, since, ticks } from "./score";
import { SHEET } from "./sheet";

const { cycle, tears } = SCORE.loop;

export const HeroTear: FunctionalComponent<{ ids: HeroIds }> = ({ ids }) =>
  h("svg", { "data-tear": "", visibility: "hidden" }, [
    h("rect", { width: SHEET.width, height: SHEET.height, fill: "var(--bg)" }),
    h("use", { href: `#${ids.still}` }),
  ]);

HeroTear.props = ["ids"];

export function playTear(root: HTMLElement, write: Writer): Draw {
  const tear = findElement(root, "data-tear");

  return ({ tau }) => {
    let strip: Box | undefined;
    let shift = 0;
    for (const cue of tears.cues) {
      const k = ticks(since(tau, cycle, cue.at), tears.frame);
      if (k < cue.shifts.length) {
        strip = tears.strips[cue.strip];
        shift = cue.shifts[k];
      }
    }
    write.attribute(tear, "visibility", strip ? "visible" : "hidden");
    if (!strip) return;

    write.attribute(tear, "x", strip.x);
    write.attribute(tear, "y", strip.y);
    write.attribute(tear, "width", strip.w);
    write.attribute(tear, "height", strip.h);
    write.attribute(tear, "viewBox", `${strip.x - shift} ${strip.y} ${strip.w} ${strip.h}`);
  };
}
