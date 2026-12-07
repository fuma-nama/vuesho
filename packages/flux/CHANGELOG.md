## @vuesho/flux@0.3.0

### Animations in CSS

- The layout animates with CSS transitions, without `motion-v`.
- `NavigationPanel` no longer has an `animate` prop. Style it with `class`.
- Animations respect `prefers-reduced-motion`.
- The page fills the layout width.

## @vuesho/flux@0.2.0

### Tailwind CSS Built In

- A Tailwind CSS class works in any file of a site, like a custom page, a component or a Markdown page, with no setup.
- `src/theme.css` can use the directives of Tailwind CSS, like `@theme`, after its `@import "vuesho/style/<preset>.css"`.
- A site that set up Tailwind CSS removes `tailwindcss()` from `vite.config.ts`, and imports `vuesho/style/ui.css` in place of `vuesho/css/preset.css`, `shared.css` and `layouts/*`.
- A plugin package ships no list of its classes: its `stylesheet` names the files that hold them with `@source`.

## @vuesho/flux@0.1.0

### First Release
