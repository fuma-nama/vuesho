import { createBinding } from "../../shared";
import NatsOperationBinding from "./NatsOperationBinding.vue";

export const natsBinding = createBinding({
  label: "NATS",
  Operation: NatsOperationBinding,
});
