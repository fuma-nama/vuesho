import { createBinding } from "../../shared";
import IbmmqChannelBinding from "./IbmmqChannelBinding.vue";
import IbmmqMessageBinding from "./IbmmqMessageBinding.vue";
import IbmmqServerBinding from "./IbmmqServerBinding.vue";

export const ibmmqBinding = createBinding({
  label: "IBM MQ",
  Server: IbmmqServerBinding,
  Channel: IbmmqChannelBinding,
  Message: IbmmqMessageBinding,
});
