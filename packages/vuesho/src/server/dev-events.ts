// The events between the server of development, which runs in a module runner of Vite, and the Vite plugin, through the
// HMR channel of the runner.

/** The server asks the dev server to reload the browser, like after `invalidateLoader()`. */
export const RELOAD_EVENT = "vuesho:reload";
