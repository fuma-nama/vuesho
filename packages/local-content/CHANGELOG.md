## @vuesho/local-content@0.4.0

### Books in Other Languages

- `epubPlugin({ lang })` makes a book of a language's pages, with that language's site name and language tag.
- A `lang` that isn't a language of the site fails the build.

### Obsidian Links

- Links to notes whose names have `%` or `#`, like `[[100%]]` and `[API](C%23.md#C%23%20API)`, lead to their pages and headings.
- Images and files of the vault whose names have spaces or `%` load.

### Local Files

- Images and files whose names have spaces load, in Markdown and in HTML documents.
- `src()` of `createLocalContent()` gives a site path, like `/files/my img.png`, in place of an encoded URL. Encode it with `addBasePath()`.

### Python API Reference

After you run `pip install ./node_modules/@vuesho/python` and `fumapy-generate` again:

- A class that inherits its constructor shows the constructor's parameters.
- A function shows every return value that its docstring documents.
- Return types keep their type arguments, like `list[int]`.
- Documented attributes that are set at runtime show, and undocumented private attributes are hidden.

### Blog Tags

- A post counts once for tags that differ only in case, like `News` and `news`.

### 75 More Languages

- The texts of the blog and of the feedback form come in 75 more languages, 77 in all.

### Mintlify Icons

- Icons of docs.json named by an alias of Lucide, like `alert-triangle`, or by a Font Awesome name like `warning` or `circle-question`, show.

## @vuesho/local-content@0.3.0

### Meta Files in Code

- A `meta.ts` of a folder in brackets validates with an asynchronous schema.

## @vuesho/local-content@0.1.0

### First Release
