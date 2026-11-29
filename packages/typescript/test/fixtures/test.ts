import type { VNode } from "vue";
import type { Player } from "./test-2";

export interface Test1 {
  name: string;
  /**
   * @defaultValue 4
   */
  age?: number;
}

export type Test2 = Test1 & {
  generic: GenericType<string, string, string>;
};

export type { Player as Test3 } from "./test-2";

interface GenericType<A, B, C> {
  A: A;
  B: B;
  C: C;
}

export type Test4<T> = {
  get prop(): Complicated<T>;

  node: VNode;
  partial: Partial<Player>;
  another: Complicated<{ A: string }>;
};

type Complicated<T> = T extends { [K in keyof T]: T[K] }
  ? {
      [K in keyof T as Lowercase<string & K>]: T[K];
    }
  : never;
