import { createSSRApp } from "vue";
import { renderApps } from "@vuesho/testing/app";
import { App } from "./app";

export const render = () => renderApps({ page: async () => ({ app: createSSRApp(App) }) });
