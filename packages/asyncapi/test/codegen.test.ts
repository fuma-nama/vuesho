import { expect, test } from "vitest";
import {
  createCodeUsageGeneratorRegistry,
  registerDefaultCodeUsages,
  createOperationRegistry,
  type CodeUsageData,
} from "../src/codegen";

const registry = registerDefaultCodeUsages(createCodeUsageGeneratorRegistry());
const data: CodeUsageData = {
  protocol: "wss",
  server: "wss://api.example.com/v1",
  address: "/lights",
  received: true,
  message: { name: "Light measured", payload: { lumens: 3 } },
  bindings: {},
};

test("the default generators write a sample of a supported protocol, and none of another", () => {
  expect(Array.from(registry.map().keys())).toEqual(["js", "python"]);
  for (const generator of registry.map().values()) {
    expect(generator.generate(data, { url: "wss://api.example.com/v1/lights" })).toContain(
      "wss://api.example.com/v1/lights",
    );
    expect(generator.generate({ ...data, protocol: "redis" }, {})).toBe("");
  }
});

test.each([
  [undefined, "amqps://broker.example.com:5671/city"],
  ["city", "amqps://broker.example.com:5671/city"],
  ["events/eu", "amqps://broker.example.com:5671/events%2Feu"],
  ["/", "amqps://broker.example.com:5671/%2F"],
])("AMQP samples connect to one virtual host when the binding gives %s", (vhost, url) => {
  const amqp: CodeUsageData = {
    protocol: "amqps",
    server: "amqps://broker.example.com:5671/city",
    address: "measurements",
    received: true,
    bindings: { channel: { is: "queue", queue: { name: "measurements", vhost } } },
  };

  expect(registry.get("js")!.generate(amqp, {})).toContain(`connect("${url}")`);
  expect(registry.get("python")!.generate(amqp, {})).toContain(`pika.URLParameters("${url}")`);
});

test.each([
  ["[2001:db8::1]:1884", 'client.connect("2001:db8::1", 1884)'],
  ["[::1]", 'client.connect("::1", 1883)'],
])("Python MQTT samples connect to the IPv6 host %s", (host, connect) => {
  const mqtt: CodeUsageData = {
    protocol: "mqtt",
    server: `mqtt://${host}`,
    address: "lights",
    received: true,
    bindings: {},
  };

  expect(registry.get("python")!.generate(mqtt, {})).toContain(connect);
});

test("x-codeSamples of operations", () => {
  const generators = createOperationRegistry(registry, {
    action: "receive",
    channel: {},
    "x-codeSamples": [
      { lang: "python", source: false },
      { lang: "js", label: "SDK", source: "lights.publish()" },
      { lang: "go", source: "package main" },
    ],
  });

  expect(Array.from(generators.map().keys())).toEqual(["js", "go"]);
  expect(generators.get("js")?.label).toBe("SDK");
  expect(generators.get("js")?.generate(data, {})).toBe("lights.publish()");
  expect(registry.map().size).toBe(2);
});
