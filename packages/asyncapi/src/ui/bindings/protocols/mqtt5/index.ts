import { createBinding } from "../../shared";
import Mqtt5ServerBinding from "./Mqtt5ServerBinding.vue";

export const mqtt5Binding = createBinding({
  label: "MQTT 5",
  Server: Mqtt5ServerBinding,
});
