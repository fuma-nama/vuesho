/**
 * Scalar's API client for `withScalar()` of `@vuesho/openapi/ui/scalar`.
 *
 * @module
 */
import type { ApiClientModal, RoutePayload } from "@scalar/api-client/modal";
import type { WorkspaceStore } from "@scalar/workspace-store/client";
import { generateHash } from "@scalar/helpers/string/generate-hash";
import { onMounted, shallowRef } from "vue";

interface Client {
  apiClient: ApiClientModal;
  workspaceStore: WorkspaceStore;
}

let client: Promise<Client> | undefined;
const documents = new Map<string, Promise<unknown>>();
const slugs = new WeakMap<object, string>();

/**
 * Scalar's API client, loaded with `content`, whose `open()` opens it on an operation of `content`. It mounts once, at
 * the end of `document.body`, and keeps its state across navigations.
 */
export function useApiClient(content: object) {
  const ready = shallowRef<ApiClientModal>();
  let slug = slugs.get(content);
  if (slug === undefined) {
    slug = generateHash(JSON.stringify(content));
    slugs.set(content, slug);
  }
  const documentSlug = slug;

  onMounted(() => {
    client ??= (async () => {
      const container = document.createElement("div");
      container.className = "scalar-app";
      document.body.appendChild(container);

      try {
        const [{ createApiClientModal }, { createWorkspaceStore }] = await Promise.all([
          import("@scalar/api-client/modal"),
          import("@scalar/workspace-store/client"),
        ]);
        const workspaceStore = createWorkspaceStore();
        return {
          apiClient: createApiClientModal({ el: container, workspaceStore }),
          workspaceStore,
        };
      } catch (error) {
        container.remove();
        client = undefined;
        throw error;
      }
    })();

    client.then(
      async ({ apiClient, workspaceStore }) => {
        let added = documents.get(documentSlug);
        if (!added) {
          added = workspaceStore.addDocument({ name: documentSlug, document: content as never });
          documents.set(documentSlug, added);
        }
        await added;
        ready.value = apiClient;
      },
      (error: unknown) => console.error(error),
    );
  });

  return {
    open: (payload: RoutePayload) => ready.value?.open({ documentSlug, ...payload }),
  };
}
