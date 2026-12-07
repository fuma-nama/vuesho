import { expectTypeOf, test } from "vitest";
import { h, type Ref } from "vue";
import { DataEngine, StfProvider, useFieldValue, useStf } from "@vuesho/stf";

test("the form is a data engine, which the composables read as refs", () => {
  const stf = useStf({ defaultValues: { name: "Rex" } });
  expectTypeOf(stf.dataEngine).toEqualTypeOf<DataEngine>();
  h(StfProvider, { value: stf });
  // @ts-expect-error: a form, not its values
  h(StfProvider, { value: { name: "Rex" } });
  expectTypeOf(useFieldValue<string>).returns.toEqualTypeOf<
    readonly [Readonly<Ref<string>>, (newValue: unknown) => boolean]
  >();
});
