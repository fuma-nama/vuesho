import type { InjectionKey, Ref } from "vue";
import type { TOCItemType } from "../../toc";

export const TOCKey: InjectionKey<Readonly<Ref<TOCItemType[]>>> = Symbol.for("fd-toc-items");
