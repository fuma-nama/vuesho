import { createBinding } from "../../shared";
import MqttMessageBinding from "./MqttMessageBinding.vue";
import MqttOperationBinding from "./MqttOperationBinding.vue";
import MqttServerBinding from "./MqttServerBinding.vue";

export const mqttBinding = createBinding({
  label: "MQTT",
  Server: MqttServerBinding,
  Operation: MqttOperationBinding,
  Message: MqttMessageBinding,
});
