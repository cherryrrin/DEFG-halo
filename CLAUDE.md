# Halo

Internal studio tool that generates on-brand atmospheric "aura" gradients (color, light, texture) for use as backgrounds across brand projects. Inspired by lululemon's Aura system.

## How it works

A **base shape** generates a soft glowing gradient around and out of it. The shape is a single rounded box with these controls, all sliders:

- width
- height
- corner roundness
- rotation
- position (x, y)

Circle and rectangle are **presets** of this one shape (a circle is a square with full roundness; a rectangle is zero roundness). Don't build them as separate shape types.

## Stack

- Vite, React, TypeScript
- WebGL2 fragment shader for rendering
- culori for OKLCH color blending
- Zustand for state
- Vitest for unit tests, Playwright for browser tests

## Layout

- `/src/engine`: shader code and rendering logic (GLSL, WebGL2 setup, color blending, seeded randomness). No React in here.
- `/src/ui`: React components, controls, panels. No shader code in here.
- `/src/brands`: brand tokens as JSON, one file per brand. Default colors come from here.

## Rules

1. **Deterministic output.** Same seed + same recipe must always render identically. All randomness comes from the seed (use a seeded PRNG, never `Math.random()` or time-based values in the render path). A "recipe" is the full set of parameters: shape, colors, texture, seed. Keep it serializable so it can be saved and reloaded.
2. **Brand colors first.** Default colors come from the brand token JSON in `/src/brands`. A custom color picker is a secondary mode, not the default. Don't hardcode brand colors in components or shaders.
3. **No CMYK input.** Color input is screen-based only (brand tokens, hex, OKLCH). Don't add CMYK fields or conversions.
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

Fill in once the project is scaffolded:

- Dev server: `npm run dev`
- Unit tests: `npm test`
- Browser tests: `npx playwright test`
- Type check: `npx tsc --noEmit`
