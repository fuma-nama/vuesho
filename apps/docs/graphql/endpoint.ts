import {
  assertEnumType,
  buildSchema,
  execute,
  getNamedType,
  getOperationAST,
  GraphQLError,
  isEnumType,
  isListType,
  isNonNullType,
  parse,
  specifiedRules,
  subscribe,
  validate,
  type DocumentNode,
  type ExecutionArgs,
  type ExecutionResult,
  type GraphQLSchema,
  type ValidationRule,
} from "graphql";
import { readFileSync } from "node:fs";
import type { AppShape, Plugin } from "vuesho/config";

/** A larger body is refused. */
const maxBodySize = 100 * 1024;

/** A deeper document is refused, which bounds the cost of an execution. */
const maxDepth = 15;

function depthLimit(max: number): ValidationRule {
  return (context) => {
    let depth = 0;
    let reported = false;

    return {
      SelectionSet: {
        enter() {
          if (++depth > max && !reported) {
            reported = true;
            context.reportError(new GraphQLError(`Document exceeds the maximum depth of ${max}.`));
          }
        },
        leave() {
          depth--;
        },
      },
    };
  };
}

/** The events of `orderUpdated`: the order goes through every status, half a second apart. */
async function* orderUpdates(schema: GraphQLSchema, signal: AbortSignal) {
  for (const { name } of assertEnumType(schema.getType("OrderStatus")).getValues()) {
    if (signal.aborted) return;
    yield { orderUpdated: { status: name } };
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

/** Streams the results of a subscription with the protocol of GraphQL over SSE. */
function eventStream(results: AsyncIterable<ExecutionResult>, signal: AbortSignal) {
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      for await (const result of results) {
        controller.enqueue(encoder.encode(`event: next\ndata: ${JSON.stringify(result)}\n\n`));
      }

      // The stream is canceled already when the client disconnected.
      if (signal.aborted) return;
      controller.enqueue(encoder.encode("event: complete\ndata:\n\n"));
      controller.close();
    },
  });
}

async function handle(request: Request, schema: GraphQLSchema): Promise<Response> {
  const raw = await request.text();
  if (raw.length > maxBodySize) {
    return Response.json({ errors: [{ message: "Request body too large." }] }, { status: 413 });
  }

  let body: { query?: unknown; variables?: Record<string, unknown> };
  try {
    body = JSON.parse(raw);
  } catch {
    body = {};
  }
  if (typeof body.query !== "string") {
    return Response.json(
      { errors: [{ message: "Expected a JSON body with a `query` string." }] },
      { status: 400 },
    );
  }

  let document: DocumentNode;
  try {
    document = parse(body.query);
  } catch (error) {
    return Response.json({ errors: [error] }, { status: 400 });
  }

  const errors = validate(schema, document, [...specifiedRules, depthLimit(maxDepth)]);
  if (errors.length > 0) {
    return Response.json({ errors }, { status: 400 });
  }

  const args: ExecutionArgs = {
    schema,
    document,
    variableValues: body.variables,
    fieldResolver(source: Record<string, unknown> | undefined, _args, _ctx, info) {
      if (source && info.fieldName in source) return source[info.fieldName];

      let type = info.returnType;
      if (isNonNullType(type)) type = type.ofType;
      const named = getNamedType(type);
      const sample = isEnumType(named)
        ? named.getValues()[0]?.name
        : ({
            ID: "1",
            String: "string",
            Int: 10,
            Float: 10.5,
            Boolean: true,
            DateTime: new Date(0).toISOString(),
          }[named.name] ?? {});

      return isListType(type) ? [sample] : sample;
    },
    typeResolver: (_value, _ctx, info, type) => info.schema.getPossibleTypes(type)[0]?.name,
  };

  if (getOperationAST(document)?.operation === "subscription") {
    const result = await subscribe({
      ...args,
      subscribeFieldResolver: () => orderUpdates(schema, request.signal),
    });
    // An error before the first event, like an invalid variable, is a single result.
    if (!(Symbol.asyncIterator in result)) return Response.json(result);

    return new Response(eventStream(result, request.signal), {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
    });
  }

  return Response.json(await execute(args));
}

/**
 * A mock GraphQL endpoint at `/api/graphql` for the playground of the example schema, which answers with sample values
 * and streams the events of subscriptions with Server-Sent Events. A real site points the playground at its own server.
 */
export function graphqlEndpointPlugin<C extends AppShape>(): Plugin<C> {
  return {
    name: "docs:graphql-endpoint",
    // The schema that a built server reads when its routes are made.
    serverFiles: () => ["graphql/store.graphql"],
    routes({ createApi }) {
      const schema = buildSchema(readFileSync("graphql/store.graphql", "utf8"));
      createApi({ path: "/api/graphql", POST: (request) => handle(request, schema) });
    },
  };
}
