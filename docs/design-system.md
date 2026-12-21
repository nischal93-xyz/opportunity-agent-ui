# Design system

OpportunityAgent uses **[shadcn/ui](https://ui.shadcn.com)** (new-york style) on
**[Radix UI](https://www.radix-ui.com)** primitives, with Tailwind CSS v4 and the
**zinc** base color. The goal is a calm, credible tool: neutral surfaces, 1px borders,
one type family, no gradients, glows or decorative effects.

If you add UI, use a primitive from `src/components/ui/` first. Only write custom
markup when no primitive fits, and then build it from the same tokens.

## Setup

| Piece | Where |
| --- | --- |
| Config | `components.json` (style `new-york`, base color `zinc`, CSS variables, lucide icons) |
| Tokens | `src/index.css` (`:root`, `.dark`, `@theme inline`) |
| Primitives | `src/components/ui/*.tsx`, copied from the shadcn/ui registry unchanged except import paths |
| `cn()` helper | `src/lib/utils.ts` (clsx + tailwind-merge) |
| Theme | `src/components/theme-provider.tsx` + the inline script in `index.html` |
| Path alias | `@/` = `src/` (tsconfig, Vite, Vitest) |

To add a component, use the CLI from a machine with network access
(`npx shadcn@latest add <name>`) or copy it from
`apps/v4/registry/new-york-v4/ui/` in the shadcn/ui repo. Don't restyle primitives in
place; pass `className` at the call site instead.

Primitives in use: Alert, Badge, Button, Card, Command (cmdk), Dialog,
DropdownMenu, Input, Kbd, Label, ScrollArea, Select, Separator, Sheet, Skeleton,
Switch, Table, Tabs, Textarea, Tooltip.

## Tokens

Stock shadcn/ui zinc values, light and dark, unchanged. The whole palette is
`background`, `foreground`, `card`, `popover`, `primary`, `secondary`, `muted`,
`accent`, `destructive`, `border`, `input`, `ring` and the `sidebar-*` set.

**Project additions** (the only overrides):

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--success` | `oklch(0.527 0.137 150)` | `oklch(0.765 0.177 163)` | "facts checked against sources", Open status |
| `--warning` | `oklch(0.555 0.163 49)` | `oklch(0.828 0.189 84)` | Closing soon, citizenship notes, unverified claims |

Both pass WCAG AA (4.5:1) as text on `background` and `card` in their mode; the axe
scan in `tests/e2e/a11y.spec.ts` checks every page in light and dark.

One call-site adjustment: keyboard hints (`Kbd`) sit on `bg-background` with a border,
because stock `Kbd` text on the sidebar's muted surface measured 4.39:1.

## Typography

- Sans: **Geist** (variable, self-hosted via `@fontsource-variable/geist`). All UI and
  answer text.
- Mono: **Geist Mono** (variable). Numbers in citation chips, keyboard hints, record
  ids, small uppercase labels.
- No display or serif face. Headings are Geist at `font-semibold` with
  `tracking-tight`.
- Sizes follow Tailwind defaults: `text-sm` for UI, `text-[0.9375rem]` with
  `leading-7` for answers, `text-xs` for metadata.

## Rules

- **Spacing and radii:** Tailwind's default scale and the shadcn radius tokens
  (`rounded-md` for controls, `rounded-lg`/`rounded-xl` for cards). No arbitrary
  pixel values for layout.
- **Borders:** 1px `border` token. No shadows beyond what the primitives ship with
  (`shadow-xs` on inputs and outline buttons, `shadow-lg` on overlays).
- **Color:** neutral only. Status uses `success`, `warning` or `destructive`. Never
  gradients, glows, colored backgrounds for decoration, or accent colors on large areas.
- **Overlays:** Dialog (palette, profile), Sheet (source record drawer, mobile
  sidebar). They use the Radix overlay, focus trap, Esc to close and return focus.
- **Focus:** keep the primitives' `focus-visible:ring-[3px] ring-ring/50`. Never
  remove an outline without replacing it.
- **Motion:** only the primitives' enter/exit animations (tw-animate-css). Theme
  changes disable transitions for one frame so background and text swap together.
  `prefers-reduced-motion` turns animation off.
- **Icons:** lucide-react, `size-4` by default.

## Theme switching

`ThemeProvider` follows the OS until the user picks light or dark (stored in
`localStorage` as `oa-theme`). An inline script in `index.html` sets the `dark` class
before first paint. On every change it injects
`*{transition:none!important}` for one frame (the `disableTransitionOnChange`
technique from next-themes), so there is no light-to-dark contrast flash.

## Patterns specific to this app

| Pattern | Built from |
| --- | --- |
| Citation chip `[1]` | `Button` variant `outline`, size `icon`, mono digits, wrapped in `Tooltip` |
| Record drawer | `Sheet` (right on desktop, bottom on mobile), `Table` for facts |
| Scope tag | `Badge` variant `secondary` ("National") or `outline` ("State", "School-specific") |
| Status tag | `Badge` variant `outline` with `text-success` / `text-warning` |
| Answer tables | `Table` primitives inside a bordered `rounded-lg` wrapper |
| Command palette | `CommandDialog` (cmdk inside Radix Dialog, viewport-centered) |
| Explorer filters | `Input`, `Select`, `Switch`, `Label`; tabs are `Tabs` |
