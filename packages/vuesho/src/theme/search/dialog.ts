import { defineAsyncComponent, h, type Component, type FunctionalComponent, type Ref } from "vue";
import type { IndexValues, SearchOptions } from "vuesho/search";
import type { UseSearchFunctionReturn } from "../../ui/search";

/**
 * The props every search dialog receives: the options of its plugin for the dialog. A dialog adds the values its plugin
 * gives, like `SearchPluginDialogProps & IndexValues`.
 */
export interface SearchPluginDialogProps {
  open: boolean;
  links?: SearchOptions["links"];
  tags?: SearchOptions["tags"];
  defaultTag?: string;
  allowClear?: boolean;
  delayMs?: number;
}

/**
 * The search of the default dialog: a composable of the props of the dialog with the values of its plugin, a reactive
 * object, and the tag the reader selected.
 */
export type DialogSearch<Values extends object> = (
  props: SearchPluginDialogProps & Values,
  tag: Ref<string | undefined>,
) => UseSearchFunctionReturn;

/** The props of the default dialog, which `defineDefaultSearchDialog()` renders. */
export interface DefaultDialogProps extends SearchPluginDialogProps {
  search: DialogSearch<any>;
}

/**
 * The default dialog of a search plugin, the one of the built-in engines and the search services, for the slot
 * `search-dialog`: the links and the tags of the plugin's options, with the results of the composable `search`, and the
 * slot `search-footer` of the themes in its footer. The values of the options are those of an engine with an index
 * unless `search` gives its own, as `useIndexSearch()` takes them.
 */
export function defineDefaultSearchDialog<Values extends object = IndexValues>(
  search: DialogSearch<Values>,
): Component {
  const Dialog = defineAsyncComponent(() => import("./SearchDialog.vue"));
  // Without props of its own, a functional component receives every prop it is given, like the values of the plugin.
  const own: FunctionalComponent<SearchPluginDialogProps> = (props) =>
    h(Dialog, { ...props, search });

  own.inheritAttrs = false;
  return own;
}
