## @vuesho/openapi@0.4.0

### Description Under the Title on API Pages

- The description of an operation follows its title, before the playground, the connection or the endpoint bar.
- The description of a GraphQL type follows its title, before its definition.
- The title of an OpenAPI operation has space between it and the endpoint bar.

### AsyncAPI Fixes

- Search finds the titles and descriptions of reply messages, and links to the reply.
- A message referenced with a percent-encoded `$ref` appears once in the playground.
- The playground and WebSocket code samples keep the trailing slash of a server path when the channel has no path.
- AMQP code samples connect to the virtual host of the channel binding when the server URL already has a path.
- Python MQTT code samples connect to IPv6 brokers.
- Markdown exports keep a payload type for each message whose ID differs from another only in its separators.

### GraphQL Fixes

- The comment description of an example keeps the indentation of its code blocks.
- An example fails with an error that names the fix when only a default lets a nullable variable fill a required argument.
- Clearing an input of the playground keeps a variable that has a default or that another selection uses.

### Playgrounds

- A union field shows the member that its value is valid against, and the AsyncAPI message composer reports a message that a schema shared by the members of a union rejects.

### Generated Examples

- An array without an item schema has the number of values that `minItems` asks for.
- The items after the `prefixItems` of a tuple follow its `items` schema.
- An integer stays within its minimum and maximum when a bound is fractional, and a number satisfies mixed inclusive and exclusive bounds.
- An object with additional properties keeps the values of its declared fields.

## @vuesho/openapi@0.3.0

### OpenAPI Parameters and Headings

- Parameters described with `content` instead of `schema` now appear in the parameter list.
- Operations without an `operationId` have headings in the table of contents and search index.

### Invalid JSON Bodies in the Playground

- The playground rejects an invalid JSON body, shows the Request view and reports the error instead of sending the last valid value.

### OpenAPI Requests

- Example requests and the playground substitute every occurrence of a path parameter, like both `{id}` in `/users/{id}/roles/{id}`.
- A query parameter with `style: spaceDelimited` or `pipeDelimited` and no `explode` sends as `id=3 4 5` or `id=3|4|5`. Before, it sent as `id=3&id=4&id=5`.
- cURL examples of `HEAD` operations use `--head`.

### Schemas

- A variant of `oneOf` or `anyOf` keeps the required properties of its parent.
- A titled schema with a list of types, and a schema with `const`, show their types in full.
- Generated examples respect exclusive bounds, map property limits and a primitive `$ref` in `allOf`.

### Type Labels by Type

- Schema type labels carry a `data-type` attribute (`string`, `array`, `or`, etc.) for CSS styling.
- `SchemaData` of a primitive keeps its JSON Schema type in `primitive`.

### Language Packs in 77 Languages

- The UI, AI chat, API docs and story panel have texts in 77 languages.
- The server loads only the packs of the site's languages.
- A plugin's `translations` accepts lazy loaders, like `ja: () => import("./ja.json").then((pack) => pack.default)`.
- `apiDocumentsPlugin()` accepts the same lazy format.

### Meta Files of Several Documents

- Documents that share a folder produce one meta file listing every document's pages. Before, each document wrote its own.

### OpenAPI Request Bodies and Examples

- Request body examples of `false`, `0`, `""` or `null` show in example requests and fill the playground.
- Response examples with a `null` value are listed.
- NDJSON bodies send one compact JSON record per line.
- A JSON body whose example is a string is sent as a JSON string.
- C# examples keep the declared media type, like `application/merge-patch+json`, without parameters.

### API Playgrounds with Blocked Storage

- The playground, its OAuth form and the server selector work when `localStorage` and `sessionStorage` are blocked. Stored values last until the page reloads.

### Example Requests with Auth

- Example requests show the playground's auth from the server render, instead of waiting for the playground to mount.

## @vuesho/openapi@0.2.0

### Tailwind CSS Built In

- A Tailwind CSS class works in any file of a site, like a custom page, a component or a Markdown page, with no setup.
- `src/theme.css` can use the directives of Tailwind CSS, like `@theme`, after its `@import "vuesho/style/<preset>.css"`.
- A site that set up Tailwind CSS removes `tailwindcss()` from `vite.config.ts`, and imports `vuesho/style/ui.css` in place of `vuesho/css/preset.css`, `shared.css` and `layouts/*`.
- A plugin package ships no list of its classes: its `stylesheet` names the files that hold them with `@source`.

## @vuesho/openapi@0.1.0

### First Release
