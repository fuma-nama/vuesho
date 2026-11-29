import { createBinding } from "../../shared";
import SolaceOperationBinding from "./SolaceOperationBinding.vue";
import SolaceServerBinding from "./SolaceServerBinding.vue";

export const solaceBinding = createBinding({
  label: "Solace",
  Server: SolaceServerBinding,
  Operation: SolaceOperationBinding,
});
