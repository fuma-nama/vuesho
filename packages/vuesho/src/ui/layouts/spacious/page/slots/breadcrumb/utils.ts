import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from "vue";
import { useTreePath } from "../../../../../contexts/tree";
import {
  getBreadcrumbItemsFromPath,
  type BreadcrumbItem,
  type BreadcrumbOptions,
} from "../../../../../breadcrumb";

export function useBreadcrumbItems(
  options: MaybeRefOrGetter<BreadcrumbOptions> = {},
): ComputedRef<BreadcrumbItem[]> {
  const path = useTreePath();

  return computed(() => {
    const { includeRoot, includeSeparator, includePage } = toValue(options);

    return getBreadcrumbItemsFromPath(path.value, {
      includePage,
      includeSeparator,
      includeRoot,
    });
  });
}
