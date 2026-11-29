import type { AsyncAPI } from "../../src";

/** A document whose descriptions are Markdown, HTML and expressions of the template syntax. */
export const chat: AsyncAPI.AsyncAPIObject = {
  asyncapi: "3.0.0",
  info: { title: "Chat", version: "1.0.0", description: "The **chat** API." },
  servers: { local: { host: "localhost:8080", protocol: "ws" } },
  channels: {
    room: {
      address: "/rooms/{roomId}",
      description: "The messages of a **room** <script>alert(1)</script> by {{ owner }}.",
      parameters: {
        roomId: {
          description: "The **room**.",
          enum: ["general", "random"],
          location: "$message.payload#/room",
        },
      },
      messages: {
        said: {
          title: "Said",
          summary: "Someone said something.",
          description: "A message, in `Markdown`.",
          payload: {
            type: "object",
            properties: {
              text: { type: "string", description: "The text, in **Markdown**." },
              room: { type: "string", examples: [{ description: "**data**, not Markdown" }] },
            },
          },
          examples: [{ name: "Hello", payload: { text: "Hello", description: "**data** too" } }],
        },
      },
    },
  },
  operations: {
    onSaid: {
      action: "send",
      title: "On said",
      description: "Receives **what is said**.",
      channel: { $ref: "#/channels/room" },
      messages: [{ $ref: "#/channels/room/messages/said" }],
    },
    say: {
      action: "receive",
      title: "Say",
      channel: { $ref: "#/channels/room" },
      messages: [{ $ref: "#/channels/room/messages/said" }],
    },
  },
};
