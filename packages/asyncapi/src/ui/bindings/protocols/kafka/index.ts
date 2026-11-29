import { createBinding } from "../../shared";
import KafkaChannelBinding from "./KafkaChannelBinding.vue";
import KafkaMessageBinding from "./KafkaMessageBinding.vue";
import KafkaOperationBinding from "./KafkaOperationBinding.vue";
import KafkaServerBinding from "./KafkaServerBinding.vue";

export const kafkaBinding = createBinding({
  label: "Kafka",
  Server: KafkaServerBinding,
  Channel: KafkaChannelBinding,
  Operation: KafkaOperationBinding,
  Message: KafkaMessageBinding,
});
