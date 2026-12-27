# Halo

Internal studio tool that generates on-brand atmospheric "aura" gradients (color, light, texture) for use as backgrounds across brand projects. The first (and so far only) brand is **DEFG (Designed for Good)**. lululemon's Aura system is visual inspiration for the look only. It is not a brand in this tool, so never use lululemon names, colors or tokens.

## How it works

A recipe holds a list of up to 6 **shapes**. Each shape generates a soft glowing gradient around and out of it, and shapes are drawn in order (the last is on top). Every shape has a **type** and its own sliders:

- **Rounded box**: width, height, corner roundness. Circle and rectangle are **presets** of this one type (a circle is a square with full roundness; a rectangle is zero roundness). Don't build them as separate types.
- **Ellipse**: width, height. **Capsule**: length, thickness. **Ring**: radius, thickness. **Arc**: radius, thickness, sweep angle. **Polygon**: 3 to 8 sides, size, roundness. **Blob**: size, irregularity (the lumps come from the recipe seed).
- **Every type** also has position (x, y), rotation, shape retention (0 = the glow rounds off, 1 = the glow keeps the shape), spread, opacity and a **glow gradient** (see below).

## Glow gradients

Each shape has a **ramp**: 2 to 8 stops from the core (0%) to the outer fade (100%). A stop has a position, a color and an opacity (0 = transparent), plus a midpoint that shifts where it meets the next stop. A stop's color is either **linked** to a palette color (palette changes reach it) or a **custom** color (typing a hex or using the picker detaches it). Stops stay sorted by position. Code is `src/engine/ramp.ts` (data, edits, baking, tests in `ramp.test.ts`) and `src/ui/GradientEditor.tsx`.

- Colors are mixed in OKLCH by default (sRGB is an option). Opacity is handled as premultiplied, so fading to transparent keeps the stop's color: no gray or dark fringe on a dark or a light canvas.
- The ramp is baked on the CPU into 256 samples of OKLab + opacity (cached) and sent to the shader as a small texture, one row per shape. The shader does no color math for the ramp.
- In the list, dragging a row's handle moves colors and opacities between positions; positions stay fixed. In the **Palette colors** section, dragging reorders the palette itself: a ramp nobody edited (still "the palette, evenly spaced") follows the new order, and edited ramps keep their colors (links follow the colors). A ramp that is still the plain palette also gets longer or shorter when palette colors are added or removed.
- Old recipes: a shape's old palette color setting becomes a ramp (whole palette: evenly spaced, fully opaque, linked stops; one stop: its three derived tones as custom stops).

Shape code is in `src/engine/shapes.ts` (types, limits, defaults, migration), the distance functions are in `src/engine/shaders/aura.frag` (`shapeDistance`). Recipes saved before there were several shapes (one `shape` plus a `spread`) still load: they become one rounded box.

## Background

The picture's background is `recipe.background` (`src/engine/background.ts`): a solid hex color, or a two-color gradient with an angle (CSS style: 0 = toward the top, 90 = toward the right). It replaces the old `canvasBase` Dark/Light setting. Old recipes, files and links that still say `canvasBase` are converted when read: Dark becomes the brand's Dark page color and Light the brand's Light page color (both from the brand JSON, Figma Surface/page), so they draw exactly as before. Starting looks store their background in the same field (`LookDefinition.background`).

- **Look:** the shader (`aura.frag`) blends the glow by the background's perceived lightness (OKLCH L): a tint (mixing toward the glow) on light backgrounds and emitted light (lightness added, screen-like) on dark mid-tones, smoothly in between. Pure black and white take the tint path, which is why the old pictures are unchanged. A gradient background is baked on the CPU in OKLCH (like a shape's ramp) into the last row of the ramp texture. Grain and light go on top.
- **Interface:** Canvas > Background is a swatch plus a HEX box (typing a valid hex applies at once). The swatch opens the shared picker popover (`src/ui/controls/ColorPicker.tsx`: `PickerPopover` and `PickerBody`) with Solid | Gradient tabs, Light / Dark buttons, the square and hue strip, a Hex / RGB / HSL field, an eyedropper (only where the browser has `EyeDropper`) and a swatch dropdown (Palette, Brand foundations, Recent). Palette swatches and the gradient editor use the same popover without the background-only parts. The popover opens inside the panel or sheet it belongs to (never over the canvas). Recent backgrounds (last 8) are an interface preference in localStorage, not part of the recipe.
- A hint appears when the glow colors are almost the background color (`hasLowContrast`).

## Stack

- Vite, React, TypeScript
- WebGL2 fragment shader for rendering
- culori for OKLCH color blending
- Zustand for state
- Vitest for unit tests, Playwright for browser tests

## Layout

- `/src/engine`: shader code and rendering logic (GLSL, WebGL2 setup, color blending, seeded randomness). No React in here.
- `/src/ui`: React components, controls, panels. No shader code in here. Reusable controls (Slider, Toggle, Select, Section, ColorField, Button) are in `/src/ui/controls`, built on Radix UI primitives.
- `/src/theme`: Halo's own interface theme (CSS custom properties generated from the DEFG tokens, fonts, Light/Dark). Not used for gradient colors.
- `/public/fonts`: The Future and The Future Mono font files, served at `/fonts/...`.
- `/src/brands`: one generated JSON file per brand (plus the loader and types). Default colors come from here. Halo reads brands from this folder only.
- `/tokens/figma/<brand>`: the Figma export for that brand (zips) plus its `mapping.json`. This is the source of truth.
- `/scripts`: the token importer (and its tests). Not part of the app.

## Brand tokens

**The Figma export is the source of truth.** Everything in `/src/brands/*.json` is generated and must **never be edited by hand**. A test fails if the committed JSON differs from what the importer produces. To change a color, font or size, change it in Figma, re-export, and re-run the importer.

1. Export the four Figma collections as zips (Brand, Alias, Mapped, Responsive) into `/tokens/figma/<brand>/`, replacing the old ones.
2. Run `npm run import-tokens` (every brand in `/tokens/figma`) or `npm run import-tokens -- <brand>` (just one). It prints a summary and writes `/src/brands/<brand>.json`.
3. Commit the zips and the JSON together.

What the importer reads (everything else is ignored on purpose: spacing scale, border widths, radii, Mobile sizes, paragraph spacing, Mapped colors other than the ones below):

- **Brand**: all color scales (any group of numbered steps, currently grey, red, blue, orange, green, yellow, iris), the four foundation colors, font families and weights. Each color keeps its Figma hex and also gets OKLCH values for blending. True greys (white, black) have `h: null` because they have no hue; treat null as "no hue" when blending.
- **Alias**: only used to label each scale by purpose (red = Primary, grey = Neutral, ...). Red is also named Error; the name covering the most steps wins and the other goes in `alsoLabeledAs`. Iris has no label and stays an extra scale.
- **Mapped** (Light and Dark): only `Surface/page` (the page color, which is Halo's canvas base color), `Text/headings` and `Text/body` (for the "preview text on top" toggle).
- **Responsive** (Desktop only): h1-h6 and paragraph font sizes and line heights, for previews. Figma doesn't say which font a heading uses, so that comes from `mapping.json` (below). In the brand JSON each heading carries its size, line height, font family (display name plus the Figma token name, e.g. `theFuture`) and weight.
- **`/tokens/figma/<brand>/mapping.json`** is the one file you edit by hand. It holds the brand's display name, the **font and weight for each heading level** (`typography.headings`, using Figma token names such as `theFuture` and `Bold`; DEFG uses The Future Bold for h1-h5 and The Future Mono for h6), and its starter **palettes**. Each palette has three roles, `base`, `accent` and `highlight`, written as `scale/step` (for example `"red/500"`, or `"foundation/white"`). These sit on the page color from Mapped. A typo gives a clear error naming the palette and listing what exists.

To add another brand: make `/tokens/figma/<brand>/` with the four zips and a `mapping.json`, then run the importer for it. Brand ids are lowercase letters, numbers and dashes.

Check the colors by eye at `/#/swatches` in the dev server (all scales, base colors, text and palettes).

## Interface theme

Halo's own interface (panel, controls, pages) is styled with the DEFG design system. This is separate from gradient colors, which come from `/src/brands`. The same Figma export is the source of truth, and the generated CSS is **never edited by hand**.

- `npm run import-theme` reads `/tokens/figma/defg` and writes `/src/theme/tokens.generated.css`. A test fails if the committed file differs from the generator's output.
- The CSS keeps the three tiers: **Brand** (`--brand-*`, raw values) <- **Alias** (`--alias-*`, purpose names) <- **Mapped** (`--text-*`, `--icon-*`, `--surface-*`, `--border-*`, where each color is used). Light and Dark swap only the Mapped tier, selected by `data-theme="light|dark"` on `<html>`.
- **Components may only use Mapped tokens for color.** Never use a raw color, and never a `--brand-*` or `--alias-*` color. Allowed outside Mapped: spacing `--brand-scale-*`, borders `--alias-border-width-*` and `--alias-border-radius-*`, fonts `--font-sans` / `--font-mono` / `--font-weight-*`, and type sizes `--responsive-*` (Desktop by default, Mobile under 768px). A test enforces this for everything in `/src/ui` and `theme.css`.
- Hand-written theme code is `src/theme/theme.css` (font loading with fallbacks, weights, base styles, `.text-h1` ... `.text-lg` classes) and `src/theme/theme.ts` (Light/Dark: follows the OS until the user picks one, remembered in localStorage). A small script in `index.html` sets the theme before first paint.
- The interface Light/Dark switch is unrelated to the canvas base color.
- `/#/styleguide` (temporary) shows every control in Light and Dark. Delete it when no longer needed.

## Responsive rule for all UI

Every new panel and control must work at **mobile (390px wide), tablet (820px) and desktop (1440px)**.

- **Touch-friendly:** every tap target is at least 44px by 44px (the visible control can be smaller if its hit area is padded to 44px). Nothing may depend on hover: anything shown on hover must also be reachable by tap and by keyboard. Dragging must have a non-drag alternative (keyboard, or typed values).
- **Tokens:** type sizes and spacing come from the DEFG **Responsive** tokens, so they follow the Desktop and Mobile modes (`--responsive-*`). Colors still come only from Mapped tokens (see Interface theme).
- **Mobile layout (under 640px):** controls live in a **bottom sheet with tabs: Shapes, Color, Light, Motion, Export**. Build new controls as content that fits inside one of those tabs (one column, no fixed widths, no horizontal scrolling), not as a new floating panel. From 640px up, the controls stay in the side panel, where the same sections are grouped as they are today.
- **Done means checked:** before saying new UI is done, open it at 390px, 820px and 1440px with Playwright, screenshot each, and look at them. Say plainly what looks off. Include the touch-target and no-hover check.
- The tab-based bottom sheet is not built yet (today the panel is always a side panel, and the Mobile type tokens switch at 768px). Building it is its own step; until then, new controls should already be written to fit inside a tab.

## Export and sharing

- **Export** (Export section of the panel, code in `src/engine/export.ts`): PNG at a chosen long side (1280 to 10240 px, same format as the artboard). Anything over 2048 px is drawn in 2048 px tiles and stitched; a test checks tiled and whole renders are pixel-identical. Bigger sizes are the same picture drawn finer (grain size scales with the image). Looping WebM is recorded in real time with MediaRecorder, one loop long (Breathe or Drift only). "Download recipe" saves the recipe JSON and "Open recipe" loads it.
- **Shareable link** (`src/engine/share.ts`): the whole recipe, deflated and base64url-encoded, goes in the URL hash as `#r=...` (nothing is uploaded). It is restored on load; a damaged link shows a plain-language note and the default picture. Hash routes `#/swatches` and `#/styleguide` are unaffected.

## Color import

"Import colors" in the panel (`src/engine/import/`, UI in `src/ui/ImportSection.tsx` and `importStore.ts`) turns files into swatches. **Everything runs in the browser; files are never uploaded**, and only the final hex palette goes into the recipe (never a source image or file).

- **Pictures** (JPG, PNG, WebP): scaled to 96 px, converted to OKLab/OKLCH, clustered into 5-8 dominant colors. Pixels count in proportion to their chroma so a big dull background doesn't dominate; near-duplicates are merged. Deterministic (no random starts).
- **Tokens**: `.zip` (opened with jszip, zips in zips too), `.json` (Figma variable exports, W3C design tokens, Tokens Studio sets and themes) and `.css` custom properties. Aliases like `{red.500}` and `var(--x)` are followed to real colors (loops are cut). Modes (Light/Dark) come from Figma mode names, Tokens Studio themes or sets, and CSS selectors/media queries; colors without a mode are shared by every mode. Colors are grouped by scale or by token name.
- **SVG**: fill, stroke and gradient stop colors, read as text (never inserted in the page).
- **Paste box**: HEX (and rgb()/hsl()) lists. No CMYK.
- **Auto-apply** (`roles.ts`): accent = most saturated, highlight = lightest vibrant, base = darkest quiet color on a dark canvas or lightest on a light one. The gradient stops are base, accent, highlight. "Use in this order" applies the switched-on swatches as arranged (up to 5).
- Tests use fixtures in `src/engine/import/fixtures` and the real Figma export in `tokens/figma/defg` (tests only; the app never reads `/tokens`).

## Rules

1. **Deterministic output.** Same seed + same recipe must always render identically. All randomness comes from the seed (use a seeded PRNG, never `Math.random()` or time-based values in the render path). A "recipe" is the full set of parameters: shape, colors, texture, seed. Keep it serializable so it can be saved and reloaded. Motion (Still, Breathe, Drift, plus loop length and strength) is part of the recipe. Breathe swells and settles in place; Drift moves the shape along a figure-eight, sways it and flows its outline. The engine never reads a clock: it draws the recipe at a **loop position** (`phase`, 0 to 1) that the UI supplies, and phase 1 is the same frame as phase 0, so loops are seamless. Same recipe + same phase = same pixels.
2. **Brand colors first.** Default colors come from the brand JSON in `/src/brands`, which is generated from Figma (see Brand tokens). A custom color picker is a secondary mode, not the default. Don't hardcode brand colors in components or shaders, and don't read `/tokens` from the app.
3. **No CMYK input.** Color input is screen-based only (brand tokens, hex, RGB). Don't add CMYK fields or conversions.
4. **Blend in OKLCH** via culori, so gradients stay smooth and don't go muddy.
5. **Keep the boundary.** Shader code lives in `/src/engine`, UI lives in `/src/ui`. The UI talks to the engine through the recipe, not by reaching into GL state.

## How to work with me

The user is a designer, not a developer.

- Explain changes in plain language: what changed visually or in behavior, and why. Skip jargon, or explain it in a few words when it's needed.
- Work in **commit-sized steps**: one small, coherent change at a time, each easy to review and undo. Don't bundle unrelated changes.
- **Verify visually before saying something works.** Run the dev server and check the result with Playwright (screenshot and look at it). Passing types or unit tests alone is not enough for anything that affects what's drawn.
- If something looks off, say so plainly, with what you saw.

## Testing

- Vitest: recipe handling, seeded randomness, color blending, brand token loading. Include a test that the same seed + recipe gives the same result.
- Playwright: load the app, change controls, screenshot the canvas. Compare same-seed renders to confirm they match.

## Commands

- Dev server: `npm run dev` (http://localhost:5173)
- Unit tests: `npm test`
- Browser tests: `npm run test:e2e` (starts the dev server itself if it isn't running)
- Type check: `npm run typecheck`
- Lint: `npm run lint`
- Format: `npm run format` (writes) or `npm run format:check`
- Production build: `npm run build`
- Import brand tokens: `npm run import-tokens` (all brands) or `npm run import-tokens -- defg` (writes `src/brands/defg.json`)
- Import the interface theme: `npm run import-theme` (writes `src/theme/tokens.generated.css`)

Setup notes:

- Node lives at `~/.nvm/versions/node/v26.15.1/bin` and is not on the shell's default path. Run `export PATH="$HOME/.nvm/versions/node/v26.15.1/bin:$PATH"` first in a fresh shell.
- TypeScript is pinned to 6.0.x because typescript-eslint doesn't support 7 yet. Don't bump it until it does.
- The animated gradient and the "speed" slider are a scaffold placeholder. They are replaced by the real aura renderer and recipe store in build steps 3 and 4.
