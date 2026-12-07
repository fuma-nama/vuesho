import { perEnvironmentPlugin, type Plugin, type ViteDevServer } from "vite";
import type { State } from "./state";

// Vite resolves the plugins of its config before any `config` hook runs, so these join each environment through
// `perEnvironmentPlugin()`.
export function createSiteVitePlugins(state: State) {
  let given: string | undefined;
  let server: ViteDevServer | undefined;

  const plugins: Plugin[] = [
    perEnvironmentPlugin("vuesho:site-vite-plugins", async () => {
      let plugins;
      try {
        plugins = await state.getProject().config.getBuildPlugins();
      } catch {
        given = undefined;
        return false;
      }

      given = plugins.vite.plugins.join("\n");
      return plugins.vite.create();
    }),
    {
      name: "vuesho:site-vite-plugins-server",
      configureServer(own) {
        server = own;
      },
    },
  ];

  async function update() {
    if (!server) return;

    let names: string | undefined;
    try {
      const plugins = await state.getProject().config.getBuildPlugins();
      names = plugins.vite.plugins.join("\n");
    } catch {
      return;
    }

    if (names !== given && (names !== "" || given !== undefined)) await server.restart();
  }

  return { plugins, update };
}
