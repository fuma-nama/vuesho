import { createBinding } from "../../shared";
import HttpMessageBinding from "./HttpMessageBinding.vue";
import HttpOperationBinding from "./HttpOperationBinding.vue";

export const httpBinding = createBinding({
  label: "HTTP",
  Operation: HttpOperationBinding,
  Message: HttpMessageBinding,
});
