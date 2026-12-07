import { defineComponent, onBeforeUnmount, onMounted } from "vue";
import { useDataRoute, useRouter, addBasePath } from "vuesho/client";
import { LIVE_COOKIE, LIVE_DATA, LIVE_ROUTE, type LiveData } from "../live";

/** Follows the changes of the documents on a page of a preview, or with `live` of `createSanity()`. */
export default defineComponent({
  name: "SanityLive",
  setup() {
    const router = useRouter();
    const data = useDataRoute<LiveData>(LIVE_DATA);
    let stop: (() => void) | undefined;
    let unmounted = false;

    onMounted(async () => {
      const cookies = document.cookie.split(";").map((part) => part.trim());
      const preview = cookies.includes(`${LIVE_COOKIE}=1`);
      const events = data.value?.events ?? [];
      if (!preview && events.length === 0) return;

      const { follow, listen } = await import("./listen");
      if (unmounted) return;

      const route = addBasePath(LIVE_ROUTE);
      const refresh = () => router.refresh();
      stop = preview ? listen(route, refresh) : follow(events, route, refresh);
    });
    onBeforeUnmount(() => {
      unmounted = true;
      stop?.();
    });

    return () => null;
  },
});
