import type { AsyncAPI } from "../../src";

/** A document whose operation has a reply on another channel. */
export const billing: AsyncAPI.AsyncAPIObject = {
  asyncapi: "3.0.0",
  info: { title: "Billing", version: "1.0.0" },
  channels: {
    requests: { address: "billing.requests", messages: { query: { title: "Query" } } },
    replies: {
      address: "billing.replies",
      messages: {
        InvoiceFound: { title: "Invoice found", description: "A reply with the invoice." },
      },
    },
  },
  operations: {
    find: {
      title: "Find invoice",
      action: "receive",
      channel: { $ref: "#/channels/requests" },
      reply: { channel: { $ref: "#/channels/replies" } },
    },
  },
};
