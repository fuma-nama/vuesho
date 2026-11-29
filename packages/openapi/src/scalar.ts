/**
 * Scalar's API client for `withScalar()` of `@vuesho/openapi/ui/scalar`, in place of `@scalar/api-client-react`, which
 * the UI of Fumadocs imports. An entry of its own, since `@scalar/api-client` is an optional peer.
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
 * The client once it has loaded with `content`, which `open()` opens on an operation of `content`: `useApiClient()` of
 * `@scalar/api-client-react`, which the source calls, for Vue. Scalar's client is a Vue app, so it is mounted with
 * `createApiClientModal()` of `@scalar/api-client/modal`, as the README of `@scalar/api-client` shows, without the
 * React wrapper. As in the wrapper, the app is made once the first card is mounted, is the last child of
 * `document.body`, and is never unmounted, so it keeps its state across navigations. Each document joins its workspace
 * once, named by the hash of its content.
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
    // The API client of the page, created once, and again after a failure.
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
        // The next card tries again.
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
