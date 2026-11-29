import { h, type FunctionalComponent, type VNode, type VNodeChild } from "vue";
import type { PortableTextComponentProps } from "@portabletext/vue";
import { File, Files, Folder } from "vuesho/ui/components/files";

// A port of `registry/files.component.tsx` of the Sanity integration of Fumadocs.

const typeComponent = <V>(render: (props: PortableTextComponentProps<V>) => VNodeChild) =>
  ((props: PortableTextComponentProps<V>) => render(props)) as FunctionalComponent<
    PortableTextComponentProps<any>
  >;

export interface FileValue {
  _key?: string;
  _type: "file";
  name?: string;
}

export interface FolderValue {
  _key?: string;
  _type: "folder";
  name?: string;
  defaultOpen?: boolean;
  items?: FileTreeItem[];
}

export interface FilesValue {
  _type: "files";
  items?: FileTreeItem[];
}

type FileTreeItem = FileValue | FolderValue;

function renderFileTree(items: FileTreeItem[] | undefined): VNode[] | undefined {
  return items?.map((item, index) => {
    const key = item._key ?? index;
    if (item._type === "folder") {
      return h(Folder, { key, name: item.name ?? "", defaultOpen: item.defaultOpen }, () =>
        renderFileTree(item.items),
      );
    }
    return h(File, { key, name: item.name ?? "" });
  });
}

export const filesComponents = {
  file: typeComponent<FileValue>(({ value }) => h(File, { name: value.name ?? "" })),
  folder: typeComponent<FolderValue>(({ value }) =>
    h(Folder, { name: value.name ?? "", defaultOpen: value.defaultOpen }, () =>
      renderFileTree(value.items),
    ),
  ),
  files: typeComponent<FilesValue>(({ value }) =>
    h(Files, null, () => renderFileTree(value.items)),
  ),
};
