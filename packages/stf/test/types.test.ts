import { expectTypeOf, test } from "vitest";
import { h, type Ref } from "vue";
import { DataEngine, StfProvider, useFieldValue, useStf } from "@vuesho/stf";

// The types come from the declarations of the build, as a site reads them. A type error fails `types:check`. The
// composables that read a provided form aren't called, since they run in the setup of a component.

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
