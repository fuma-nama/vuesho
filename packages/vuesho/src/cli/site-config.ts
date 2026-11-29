// The config of a site without a `vite.config`, which the `vuesho` command gives Vite as a file, since Vite loads a
// file again when the server restarts, which creates the plugins again.
import vuesho from "../vite/index";

export default { plugins: [vuesho()] };
