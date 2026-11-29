import { createBinding } from "../../shared";
import PulsarChannelBinding from "./PulsarChannelBinding.vue";
import PulsarServerBinding from "./PulsarServerBinding.vue";

export const pulsarBinding = createBinding({
  label: "Apache Pulsar",
  Server: PulsarServerBinding,
  Channel: PulsarChannelBinding,
});
