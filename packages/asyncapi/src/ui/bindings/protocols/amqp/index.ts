import { createBinding } from "../../shared";
import AmqpChannelBinding from "./AmqpChannelBinding.vue";
import AmqpMessageBinding from "./AmqpMessageBinding.vue";
import AmqpOperationBinding from "./AmqpOperationBinding.vue";

export const amqpBinding = createBinding({
  label: "AMQP",
  Channel: AmqpChannelBinding,
  Operation: AmqpOperationBinding,
  Message: AmqpMessageBinding,
});
