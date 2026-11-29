import { defineConfig } from "vitest/config";

// One Vitest for the workspace, with the tests of each package as projects.
export default defineConfig({ test: { projects: ["packages/*/vitest.config.ts"] } });
