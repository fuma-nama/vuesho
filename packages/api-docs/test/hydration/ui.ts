// The components of the UI, which the server renders and the browser hydrates without a warning.
import { Braces, Send } from "@lucide/vue";
import { defineComponent, h } from "vue";
import { DialogRoot } from "reka-ui";
import { dereferenceBundledDocument, type JsonSchema } from "@vuesho/api-docs/json-schema";
import { StfProvider, useStf } from "@vuesho/stf";
import { Badge } from "@vuesho/api-docs/ui/components/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../src/ui/components/collapsible";
import { CopyTypeScript } from "@vuesho/api-docs/ui/components/copy-typescript";
import { createPageComponents } from "@vuesho/api-docs/ui/components/defaults";
import { DialogPopup, PlaygroundTrigger } from "@vuesho/api-docs/ui/components/dialog";
import { ExampleHeader, ExampleSelect } from "@vuesho/api-docs/ui/components/example";
import { Segmented, SegmentedList, SegmentedPanel } from "@vuesho/api-docs/ui/components/segmented";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vuesho/api-docs/ui/components/select";
import { SelectTab, SelectTabs, SelectTabTrigger } from "@vuesho/api-docs/ui/components/select-tab";
import { Spinner } from "@vuesho/api-docs/ui/components/spinner";
import { Schema, SchemaUI } from "@vuesho/api-docs/ui/components/schema";
import {
  CellSelect,
  CheckRow,
  FieldRow,
  FieldRows,
  LinkRow,
  Row,
  SelectRow,
  TextRow,
  ValueRow,
} from "@vuesho/api-docs/ui/components/playground/fields";
import { JsonEditor } from "@vuesho/api-docs/ui/components/playground/json-editor";
import {
  DataEntry,
  LogList,
  LogTime,
  StatusDot,
  StatusEntry,
} from "@vuesho/api-docs/ui/components/playground/log";
import {
  Crumb,
  FieldPanel,
  OverviewLayer,
  Panel,
  PanelHeader,
  PanelNav,
  Placeholder,
  RequestExampleSelect,
  Section,
  SendButton,
  SendingOverlay,
  SendShortcut,
  useFieldStack,
  ViewSwitch,
} from "@vuesho/api-docs/ui/components/playground/panels";
import { ParamInput } from "@vuesho/api-docs/ui/components/playground/param-input";
import { RequestError, ResponseView } from "@vuesho/api-docs/ui/components/playground/result";
import { SchemaProvider } from "@vuesho/api-docs/ui/components/playground/schema";
import {
  ServerPopover,
  ServerVariables,
} from "@vuesho/api-docs/ui/components/playground/server-select";
import { AnchorSection } from "@vuesho/api-docs/ui/auto-anchor";

const document = dereferenceBundledDocument({
  components: {
    schemas: {
      Planet: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", description: "The name of the planet" },
          kind: { type: ["string", "null"] },
          moons: { type: "array", items: { $ref: "#/components/schemas/Moon" } },
          size: { type: "string", enum: ["small", "large"] },
          star: { $ref: "#/components/schemas/Star" },
        },
      },
      Moon: { type: "object", properties: { name: { type: "string" } } },
      Star: {
        type: "object",
        description: "The star it orbits",
        properties: { name: { type: "string", description: "The name of the star" } },
      },
    },
  },
}).dereferenced as { components: { schemas: Record<string, JsonSchema> } };
const planet = document.components.schemas.Planet!;
const moons = (planet as { properties: Record<string, JsonSchema> }).properties.moons!;

const time = Date.UTC(2026, 0, 1, 12, 30);
const page = createPageComponents({});

/** The panel of the moons, which its setup opens. */
const Fields = defineComponent({
  setup() {
    const fields = useFieldStack();
    fields.navigate([{ fieldName: ["body", "moons"], name: "moons", schema: moons }]);
    return () => [
      h(OverviewLayer, { covered: true }, () =>
        h(FieldRows, { entry: { fieldName: ["body"], name: "body", schema: planet } }),
      ),
      h(FieldPanel, { fields, root: "Body" }),
    ];
  },
});

export const UI = defineComponent({
  setup() {
    const stf = useStf({ defaultValues: { body: { name: "Mars", moons: [] }, id: 1 } });
    const items = [
      { value: "json", label: "JSON" },
      { value: "xml", label: "XML" },
    ];

    return () =>
      h("div", { "data-ui": "" }, [
        h(Badge, { color: "green" }, () => "GET"),
        h(Collapsible, { defaultOpen: true }, () => [
          h(CollapsibleTrigger, () => "Toggle"),
          h(CollapsibleContent, () => "Collapsible"),
        ]),
        h(CopyTypeScript, { name: "Planet", generate: () => "type Planet = {}" }),
        h(page.Markdown, { md: "A **planet**" }),
        h(page.Heading, { id: "planets", depth: 2 }, () => "Planets"),
        h(page.CodeBlock, { lang: "text", code: "GET /planets" }),
        h(DialogRoot, () => [h(PlaygroundTrigger), h(DialogPopup, () => "Playground")]),
        h(ExampleHeader, { title: "Example", description: "A request", copy: "{}" }, () =>
          h(ExampleSelect, { items, value: "json", "aria-label": "Format" }),
        ),
        h(Segmented, { defaultValue: "body" }, () => [
          h(SegmentedList, { items: [{ value: "body", label: "Body" }] }),
          h(SegmentedPanel, { value: "body" }, () => "Body"),
        ]),
        h(Select, { items, defaultValue: "xml" }, () => [
          h(SelectTrigger, () => h(SelectValue)),
          h(SelectContent, () =>
            items.map((item) => h(SelectItem, { value: item.value }, () => item.label)),
          ),
        ]),
        h(SelectTabs, { defaultValue: "json" }, () => [
          h(SelectTabTrigger, { items }),
          h(SelectTab, { value: "json", anchorSegments: ["json"] }, () => "JSON"),
          h(SelectTab, { value: "xml" }, () => "XML"),
        ]),
        h(Spinner),
        h(Schema, {
          root: planet,
          renderMarkdown: (md: string) => h(page.Markdown, { md }),
          renderCodeblock: ({ lang, code }: { lang: string; code: string }) =>
            h(page.CodeBlock, { lang, code }),
          client: { rootId: "planet", name: "Planet", as: "body" },
        }),
        h(SchemaUI, {
          rootId: "id",
          name: "id",
          required: true,
          selector: "integer",
          generated: {
            $root: "id",
            refs: { id: { type: "primitive", typeName: "integer", aliasName: "integer" } },
          },
        }),
        h(AnchorSection, { segments: ["Section"] }, () => "Anchored"),
        h(StfProvider, { value: stf }, () =>
          h(SchemaProvider, { docRoot: {}, readOnly: false, writeOnly: true }, () => [
            h(Fields),
            h(Row, { name: "Row" }, () => "Cell"),
            h(ValueRow, {
              name: "Name",
              description: "The name of the planet",
              fieldName: ["body", "name"],
              field: { type: "string" },
              type: "string",
            }),
            h(CellSelect, { items, value: "json" }),
            h(SelectRow, { name: "Format", items, value: null }),
            h(TextRow, { name: "URL", copyable: true }, () => "https://example.com"),
            h(LinkRow, { name: "auth" }, () => "Authorization"),
            h(CheckRow, { name: "Enabled", checked: true }, () => "On"),
            h(FieldRow, {
              entry: {
                fieldName: ["body", "size"],
                name: "size",
                schema: { type: "string", enum: ["small", "large"] },
              },
            }),
            h(JsonEditor, { fieldName: ["body"] }),
            h(ParamInput, { fieldName: ["id"], name: "id", schema: { type: "integer" } }),
          ]),
        ),
        h(StatusDot, { status: "open", label: "Open" }),
        h(LogTime, { time }),
        h(
          LogList,
          { label: "Messages", entries: [{ id: 0, time }] },
          {
            default: ({ entry }: { entry: { id: number; time: number } }) =>
              h(StatusEntry, { label: "Opened", detail: "wss://example.com", time: entry.time }),
          },
        ),
        h(DataEntry, { received: true }, { default: () => "Message", details: () => "Details" }),
        h(PanelHeader, () => "Header"),
        h(
          Panel,
          { id: "panel", motion: "forward" },
          {
            nav: () => h(PanelNav, { root: "Body" }, () => h(Crumb, () => "name")),
            default: () => "Panel",
          },
        ),
        h(Section, { icon: Braces, title: "Body", count: 2 }, () => "Fields"),
        h(ViewSwitch, { value: "body", items }),
        h(RequestExampleSelect, { items, value: "json" }),
        h(SendShortcut),
        h("form", h(SendButton, { sending: false })),
        h(Placeholder, { icon: Send }, () => "Send a request"),
        h("div", { class: "relative" }, h(SendingOverlay)),
        h(RequestError, { message: "Failed to fetch", url: "https://example.com" }),
        h(
          ResponseView,
          {
            status: 200,
            duration: 12,
            size: 2,
            url: "https://example.com",
            headers: [["content-type", "application/json"]],
          },
          () => "{}",
        ),
        h(ServerPopover, {
          label: "https://example.com",
          title: "Servers",
          options: [{ value: "a", label: "A" }],
          value: "a",
        }),
        h(ServerVariables, {
          defaultValues: { region: "eu" },
          variables: { region: { enum: ["eu", "us"] }, version: {} },
        }),
      ]);
  },
});
