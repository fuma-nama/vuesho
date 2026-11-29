import { createBinding } from "../../shared";
import GooglepubsubChannelBinding from "./GooglepubsubChannelBinding.vue";
import GooglepubsubMessageBinding from "./GooglepubsubMessageBinding.vue";

export const googlepubsubBinding = createBinding({
  label: "Google Pub/Sub",
  Channel: GooglepubsubChannelBinding,
  Message: GooglepubsubMessageBinding,
});
