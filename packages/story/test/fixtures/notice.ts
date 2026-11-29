import { stringify } from "@ungap/structured-clone/json";
import type { GeneratedControls } from "../../src/client/types";

/** What `<auto-story>` writes for `components/Notice.vue`, which `auto-story.test.ts` checks against the build. */
export const notice: GeneratedControls = {
  controls: {
    type: "object",
    properties: [
      { name: "text", required: true, type: { type: "string" } },
      {
        name: "level",
        required: false,
        type: {
          type: "enum",
          members: [
            { label: '"info"', value: "info" },
            { label: '"warn"', value: "warn" },
          ],
        },
      },
      {
        name: "value",
        required: false,
        type: { type: "union", types: [{ type: "string" }, { type: "number" }] },
      },
      { name: "items", required: false, type: { type: "array", elementType: { type: "string" } } },
      { name: "broken", required: false, type: { type: "boolean" } },
      { name: "#default", required: false, type: { type: "string" } },
    ],
  },
  keys: ["text", "level", "value", "items", "broken", "onDismiss", "#default"],
  attributes: [],
};

/** `generated` of `Story` for `components/Notice.vue`. */
export const noticeGenerated = stringify(notice);
