---
name: port-ui
description: Port or update a UI module of Fumadocs or Fumapress in Vue, like a component, layout or page of Fumadocs UI or a plugin's UI. Use when porting UI from React, following an upstream UI change, or reviewing a UI port.
---

# Port a UI of Fumadocs or Fumapress

A UI port is an honest mirror of its source, so that each change of the source can be followed file by file. Its UI module names its source in its first comment.

## Mirror the Source

- The DOM, classes, attributes, texts, behavior and look are those of the source. Don't restyle, rename, reorder, simplify or add features, and keep every branch.
- A problem of the source is fixed upstream first, then followed.
- Paths mirror the source. A source module that exports components becomes a folder with one `.vue` file per component and an `index.ts`; another module stays a script.

## Map React to Vue

| React                        | Vue                                                         |
| ---------------------------- | ----------------------------------------------------------- |
| A Base UI primitive          | The Reka UI primitive                                       |
| `children`                   | The default slot                                            |
| A prop that takes a node     | A slot                                                      |
| `value` with `onValueChange` | `v-model:value`                                             |
| A hook                       | A composable that returns refs                              |
| A context                    | An object of refs, provided under `Symbol.for("fd-<name>")` |
| Suspense                     | A ref that fills, on the server with `onServerPrefetch()`   |
| `dangerouslySetInnerHTML`    | `v-html`, and nowhere else                                  |

Keep class strings in `<script setup>` or a static `class`.

## Leave Out

What is mirrored is the UI, not the React API. Don't port:

- deprecated modules, and React's providers and contexts;
- the parts that Vuesho's own systems replace;
- hooks and types that exist only for React's render model, like subscriptions, selectors and dependency lists.

## Check

`packages/vuesho/scripts/check-port.ts` lists the classes that a port lost against its source; a lost class is a bug. To read the source at the commit Vuesho follows, see the `sync-upstream` skill.
