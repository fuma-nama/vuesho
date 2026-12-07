import type { Components, ZBSearchPlugin } from "zbsearch";
import type { ZBSearchTokenizer } from "./engine";

export interface DatabaseModules {
  tokenizer?: ZBSearchTokenizer;
  components?: Components<any, any, any, any, any, any>;
  plugins?: ZBSearchPlugin[];
}

const modules: DatabaseModules | undefined = undefined;
export default modules;
