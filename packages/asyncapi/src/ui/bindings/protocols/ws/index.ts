import { createBinding } from "../../shared";
import WsChannelBinding from "./WsChannelBinding.vue";

export const wsBinding = createBinding({
  label: "WebSocket",
  Channel: WsChannelBinding,
});
