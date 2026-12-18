import { createRequire } from "node:module";
import path from "node:path";
import type { DiagnosticDirectiveMapping, TransformResult } from "@vue/content-mapper";
import type { ContentMapper } from "@vue/content-mapper/mapper";
import {
  DiagnosticDirectivePolicy,
  SpanMap,
  SpanMapFidelity,
  type SpanMapFeature,
} from "typescript/ast";
import { peerDependencies } from "../package.json";
import { TwoslashError } from "./notations";

interface MappedDiagnostic {
  start: number;
  length: number;
  code: number;
  text: string;
}

/** A Vue file as the code that TypeScript checks, and the map of its positions back to the file. */
export interface MappedFile {
  text: string;
  /** the extension of `text`, like `.ts` */
  extension: string;
  /** a position of the file in `text`, if the code there has `feature` */
  toVirtual: (position: number, feature: SpanMapFeature) => number | undefined;
  /** a range of `text` in the file, if it comes from the file, with `feature` when given */
  toOriginalRange: (
    start: number,
    end: number,
    feature?: SpanMapFeature,
  ) => [start: number, end: number] | undefined;
  /** the errors of the mapper, in positions of the file */
  diagnostics: MappedDiagnostic[];
  /**
   * The diagnostics of `text` that `@vue-ignore` and `@vue-expect-error` keep, and an error, in positions of the file,
   * for each `@vue-expect-error` that hides none.
   */
  applyDirectives: <T extends { pos: number }>(
    diagnostics: readonly T[],
  ) => { kept: T[]; unused: MappedDiagnostic[] };
}

/**
 * Reads Vue files through `@vue/content-mapper` of the project, which gives the code that TypeScript checks of a Vue
 * file, as `tsc` does with the `contentMappers` of `tsconfig.json`.
 */
export function createVueFileReader(
  cwd: string,
  options: Record<string, unknown> = {},
): (fileName: string, content: string) => MappedFile {
  let mapper: ContentMapper | undefined;

  function open(): ContentMapper {
    let module: typeof import("@vue/content-mapper/mapper");
    try {
      module = createRequire(path.join(cwd, "package.json"))("@vue/content-mapper/mapper");
    } catch (error) {
      throw new TwoslashError(
        "Missing @vue/content-mapper",
        `A \`vue\` code block is read by \`@vue/content-mapper\`, which doesn't resolve from ${cwd}: ${(error as Error).message}`,
        `Install it with \`npm i -D @vue/content-mapper@${peerDependencies["@vue/content-mapper"].replace(/^\^/, "")}\`.`,
      );
    }

    const created = module.createContentMapper({ name: "twoslash" });
    // Its options resolve from the folder of the config, like the `contentMappers` of a `tsconfig.json` there.
    const { optionDiagnostics = [] } = created.openProject({
      configFileName: path.join(cwd, "tsconfig.json"),
      projectHandle: "twoslash",
      options,
      compilerOptions: {},
    });
    if (optionDiagnostics.length > 0) {
      throw new TwoslashError(
        "Invalid Vue compiler options",
        optionDiagnostics
          .map(({ path, messageText }) => `${path.join(".") || "options"}: ${messageText}`)
          .join("\n"),
        "Check `vueCompilerOptions` of `twoslashOptions`.",
      );
    }
    return created;
  }

  return (fileName, content) => {
    mapper ??= open();
    return toMappedFile(mapper.transform({ fileName, content, projectHandle: "twoslash" }));
  };
}

/** The version of `@vue/content-mapper` of the project, which reads its Vue files. */
export function getVueMapperVersion(cwd: string): string {
  try {
    const manifest = createRequire(path.join(cwd, "package.json"))(
      "@vue/content-mapper/package.json",
    ) as { version: string };
    return manifest.version;
  } catch {
    return "missing";
  }
}

/** A Vue file from what `@vue/content-mapper` gives for it. */
export function toMappedFile(result: TransformResult): MappedFile {
  const segments = result.mappings.map(
    ([virtualStart, virtualLength, originalStart, originalLength, kind, features]) => ({
      virtualStart,
      virtualEnd: virtualStart + virtualLength,
      originalStart,
      originalEnd: originalStart + originalLength,
      kind,
      features,
    }),
  );
  const map = new SpanMap(segments);
  const directives = result.diagnosticDirectives?.directives ?? [];
  const shared = result.diagnosticDirectives?.unusedExpectDirectiveDiagnostics ?? [];

  // the error of each expect directive that hides none
  const expectations = new Map<DiagnosticDirectiveMapping, MappedDiagnostic>();
  for (const directive of directives) {
    const [start, length, , , policy, index] = directive;
    if (policy !== DiagnosticDirectivePolicy.Expect) continue;
    // In the protocol, an expect directive without an index has the only shared diagnostic.
    if (index === undefined && shared.length !== 1) {
      throw new Error(
        `@vue/content-mapper gave an expect directive without the index of its diagnostic, beside ${shared.length} diagnostics instead of one.`,
      );
    }
    const diagnostic = shared[index ?? 0];
    if (!diagnostic) {
      throw new Error(
        `@vue/content-mapper gave an expect directive with the index ${index} of its diagnostic, beside ${shared.length} diagnostics.`,
      );
    }
    expectations.set(directive, {
      start,
      length,
      code: diagnostic.code,
      text: diagnostic.messageText,
    });
  }

  return {
    text: result.text,
    extension: result.extension,
    toVirtual(position, feature) {
      const [mapped] = map.originalToVirtualPositions(position, feature);
      return mapped && SpanMap.isExact(mapped.fidelity) ? mapped.position : undefined;
    },
    toOriginalRange(pos, end, feature) {
      const { range, fidelity } =
        feature === undefined
          ? map.virtualToOriginalSpan({ pos, end })
          : map.virtualToOriginalSpanForFeature({ pos, end }, feature);
      return fidelity === SpanMapFidelity.None ? undefined : [range.pos, range.end];
    },
    diagnostics: (result.diagnostics ?? []).map(({ start, length, code, messageText }) => ({
      start,
      length,
      code,
      text: messageText,
    })),
    applyDirectives(diagnostics) {
      const used = new Set<DiagnosticDirectiveMapping>();
      const kept = diagnostics.filter((diagnostic) => {
        const directive = directives.find(
          ([, , start, end]) => start <= diagnostic.pos && diagnostic.pos < end,
        );
        if (directive) used.add(directive);
        return !directive;
      });

      const unused: MappedDiagnostic[] = [];
      for (const [directive, diagnostic] of expectations) {
        if (!used.has(directive)) unused.push(diagnostic);
      }
      return { kept, unused };
    },
  };
}
