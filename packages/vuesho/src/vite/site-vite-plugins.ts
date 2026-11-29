import { perEnvironmentPlugin, type Plugin, type ViteDevServer } from "vite";
import type { State } from "./state";

/**
 * The Vite plugins that the plugins of the site give with `vitePlugins`. Vite resolves the plugins of its config before
 * any `config` hook runs, so a plugin can't add others there. They join each environment once Vite creates it, through
 * `perEnvironmentPlugin()`, from the evaluated config. An edit of the config that changes which plugins give them
 * restarts the dev server, which creates them again.
 */
export function createSiteVitePlugins(state: State) {
  /** The plugins that gave Vite plugins to the environments, or nothing while the config fails to evaluate. */
  let given: string | undefined;
  let server: ViteDevServer | undefined;

  const plugins: Plugin[] = [
    perEnvironmentPlugin("vuesho:site-vite-plugins", async () => {
      let plugins;
      try {
        plugins = await state.getProject().config.getBuildPlugins();
      } catch {
        // A config that fails to evaluate fails the pages, which name its error, and its fix restarts the server.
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

  /** Restarts the dev server once an edit of the config changed the plugins that give Vite plugins. */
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
