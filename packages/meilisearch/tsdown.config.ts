import { packageBuild, REACT_SHIM } from "../../scripts/package.ts";

export const entries = { index: "src/index.ts", theme: "src/theme.ts" };

export default packageBuild({ entries, alias: { react: REACT_SHIM } });
