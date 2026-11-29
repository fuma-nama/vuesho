import { createBinding } from "../../shared";
import SqsChannelBinding from "./SqsChannelBinding.vue";
import SqsOperationBinding from "./SqsOperationBinding.vue";

export const sqsBinding = createBinding({
  label: "Amazon SQS",
  Channel: SqsChannelBinding,
  Operation: SqsOperationBinding,
});
