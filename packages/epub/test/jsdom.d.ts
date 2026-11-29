// jsdom ships no types of its own, and the tests use only the parser of its window, which checks that XHTML is
// well-formed as a reader does.
declare module "jsdom" {
  export class JSDOM {
    readonly window: { DOMParser: typeof DOMParser };
  }
}
