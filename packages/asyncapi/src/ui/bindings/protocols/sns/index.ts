import { createBinding } from "../../shared";
import SnsChannelBinding from "./SnsChannelBinding.vue";
import SnsOperationBinding from "./SnsOperationBinding.vue";

export const snsBinding = createBinding({
  label: "Amazon SNS",
  Channel: SnsChannelBinding,
  Operation: SnsOperationBinding,
});
