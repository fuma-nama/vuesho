import { renderApps } from "@vuesho/testing/app";
import { createStoryApp } from "./app";

export const render = () =>
  renderApps({
    panel: async () => ({ app: createStoryApp("panel") }),
    frame: async () => ({ app: createStoryApp("frame") }),
    page: async () => ({ app: createStoryApp("page") }),
  });
