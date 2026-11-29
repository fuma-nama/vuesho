import { createBinding } from "../../shared";
import Ros2OperationBinding from "./Ros2OperationBinding.vue";
import Ros2ServerBinding from "./Ros2ServerBinding.vue";

export const ros2Binding = createBinding({
  label: "ROS 2",
  Server: Ros2ServerBinding,
  Operation: Ros2OperationBinding,
});
