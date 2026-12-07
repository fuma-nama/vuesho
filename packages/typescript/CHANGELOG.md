## @vuesho/typescript@0.3.0

### Type Tables

- A `@param` tag without a hyphen, like `@param value The new value`, gives the parameter its description. A hyphen inside the description stays.
- A property of type `boolean`, optional or not, shows `boolean` as its short type instead of `union`.

### JavaScript Tabs as Written

- The JavaScript tab preserves the original formatting: blank lines, quotes and comments stay. A type-only import block no longer ends with `export {};`.
- A block that `disableTrigger` converts but that can't be converted stays TypeScript instead of failing.
- An `enum`, a namespace with values or a parameter property in a `ts2js` block fails the build, since it needs types to run. Before, an `enum` compiled to a function.

## @vuesho/typescript@0.1.2

### Faster Type Tables

- Type tables take less time to build: on the tsdown docs, 96 tables (53 different ones) generate in about 1.0 s instead of 1.15 s.

## @vuesho/typescript@0.1.1

### Links of Doc Comments in Type Tables

- A type table shows `{@linkcode Name}` as code, a `{@link}` or `{@linkplain}` with a text as that text, and a link to a URL as a link, where they showed as written or lost the space before their text.

## @vuesho/typescript@0.1.0

### First Release
