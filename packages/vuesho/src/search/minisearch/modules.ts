import type { MiniSearchStemmer } from "./engine";

export interface IndexModules {
  stemmer?: MiniSearchStemmer;
}

const modules: IndexModules | undefined = undefined;
export default modules;
