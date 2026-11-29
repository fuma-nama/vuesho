import { createBinding, DestinationChannelBinding, HeadersMessageBinding } from "../../shared";
import JmsServerBinding from "./JmsServerBinding.vue";

export const jmsBinding = createBinding({
  label: "JMS",
  Server: JmsServerBinding,
  Channel: DestinationChannelBinding,
  Message: HeadersMessageBinding,
});
