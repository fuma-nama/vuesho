import { fileURLToPath } from "node:url";
import { packageTests } from "../../scripts/package.ts";

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));

export default packageTests(import.meta.dirname, {
  alias: [
    { find: "virtual:vuesho/routes", replacement: path("./test/app/routes.ts") },
    { find: "virtual:vuesho/theme", replacement: path("./test/app/theme.ts") },
    {
      find: "#vuesho/minisearch-modules",
      replacement: path("./test/search/minisearch-modules.ts"),
    },
    { find: "#vuesho/zbsearch-database", replacement: path("./test/search/zbsearch-database.ts") },
  ],
});
