/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, test, type Page } from '@playwright/test'

// The Background row (swatch + HEX) and its picker, and how the glow looks on many
// backgrounds. Old recipes must stay pixel-identical: their saved pictures are in the other
// specs (aura, shapes, gradient), which draw on the old Light and Dark backgrounds.

const panel = (page: Page) => page.getByTestId('halo-panel')
const hexBox = (page: Page) => page.getByTestId('halo-background-hex')
const swatch = (page: Page) => page.getByTestId('halo-background-swatch')
const background = (page: Page) =>
  page.evaluate(() => (window as any).haloStore.getState().recipe.background)

async function pixels(page: Page): Promise<Buffer> {
  const url = await page
    .getByTestId('halo-canvas')
    .evaluate((c: HTMLCanvasElement) => c.toDataURL('image/png'))
  return Buffer.from(url.split(',')[1], 'base64')
}

/** Three shapes (an orb, a ring and a capsule) on the given background, at a fixed seed. */
async function threeShapes(page: Page, bg: unknown) {
  await page.evaluate(async (b) => {
    const path: string = '/src/engine/recipe.ts'
    const m = await import(/* @vite-ignore */ path)
    ;(window as any).haloStore.getState().update((r: any) => ({
      ...r,
      seed: 7,
      background: b,
      shapes: [
        m.createShape('box', {
          x: 0.3,
          y: 0.55,
          width: 0.26,
          height: 0.26,
          roundness: 1,
          spread: 0.45,
        }),
        m.createShape('ring', {
          x: 0.68,
          y: 0.5,
          radius: 0.18,
          thickness: 0.05,
          spread: 0.4,
        }),
        m.createShape('capsule', {
          x: 0.5,
          y: 0.22,
          length: 0.45,
          thickness: 0.07,
          spread: 0.35,
        }),
      ],
    }))
  }, bg)
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(page.getByTestId('halo-canvas')).toBeVisible()
})

test('the row shows the current background, so nothing changes by default', async ({
  page,
}) => {
  await expect(hexBox(page)).toHaveValue('#000000')
  await expect(swatch(page)).toHaveAttribute('aria-label', /#000000/)
  expect(await background(page)).toEqual({ kind: 'solid', color: '#000000' })
})

test('typing a valid hex applies at once; a bad one is flagged and changes nothing', async ({
  page,
}) => {
  const before = await pixels(page)
  await hexBox(page).fill('#0B1F4B')
  expect(await background(page)).toEqual({ kind: 'solid', color: '#0B1F4B' })
  expect((await pixels(page)).equals(before)).toBe(false)
  await hexBox(page).fill('#0B1F')
  await expect(hexBox(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(panel(page).getByRole('alert')).toBeVisible()
  expect(await background(page)).toEqual({ kind: 'solid', color: '#0B1F4B' })
  await hexBox(page).blur()
  await expect(hexBox(page)).toHaveValue('#0B1F4B')
})

test('Light and Dark set exactly the old Light and Dark backgrounds', async ({
  page,
}) => {
  await swatch(page).click()
  await page.getByRole('button', { name: 'Light background' }).click()
  expect(await background(page)).toEqual({ kind: 'solid', color: '#FFFFFF' })
  await page.getByRole('button', { name: 'Dark background' }).click()
  expect(await background(page)).toEqual({ kind: 'solid', color: '#000000' })
})

test('the Gradient tab has two colors and an angle; Solid brings the first color back', async ({
  page,
}) => {
  await hexBox(page).fill('#0B1F4B')
  await swatch(page).click()
  await page.getByRole('tab', { name: 'Gradient' }).click()
  const g = await background(page)
  expect(g).toMatchObject({ kind: 'gradient', from: '#0B1F4B', angle: 180 })
  // Edit the end color (the second swatch), then the angle.
  await page.getByRole('button', { name: /^End color/ }).click()
  await page.getByLabel('End hex').fill('#F7F0B5')
  await page.getByLabel('Gradient angle').fill('45')
  expect(await background(page)).toEqual({
    kind: 'gradient',
    from: '#0B1F4B',
    to: '#F7F0B5',
    angle: 45,
  })
  await expect(hexBox(page)).toHaveValue(/Gradient, 45/)
  await page.getByRole('tab', { name: 'Solid' }).click()
  expect(await background(page)).toEqual({ kind: 'solid', color: '#0B1F4B' })
  // Back to Gradient: what was there is still there.
  await page.getByRole('tab', { name: 'Gradient' }).click()
  expect(await background(page)).toMatchObject({ to: '#F7F0B5', angle: 45 })
})

test('swatches: Palette, Brand foundations and Recent', async ({ page }) => {
  await swatch(page).click()
  const grid = page.getByTestId('ctl-picker-swatches')
  await expect(grid.getByRole('button')).toHaveCount(3) // the palette
  await grid.getByRole('button').nth(1).click()
  expect((await background(page)).color).toBe('#F6333F')
  await page.getByRole('combobox', { name: 'Background swatches' }).click()
  await page.getByRole('option', { name: 'Brand foundations' }).click()
  await expect(grid.getByRole('button')).toHaveCount(4)
  await expect(grid.getByRole('button', { name: /^Off-white, #F6F5F8/ })).toBeVisible()
  await expect(grid.getByRole('button', { name: /^Off-black, #111111/ })).toBeVisible()
  await grid.getByRole('button', { name: /^Off-white/ }).click()
  expect((await background(page)).color).toBe('#F6F5F8')
  await page.keyboard.press('Escape')
  // Closing remembers what was used (newest first), also after a reload.
  await swatch(page).click()
  await page.getByRole('combobox', { name: 'Background swatches' }).click()
  await page.getByRole('option', { name: 'Recent' }).click()
  await expect(grid.getByRole('button').first()).toHaveAttribute('aria-label', /#F6F5F8/)
  await page.reload()
  await swatch(page).click()
  await page.getByRole('combobox', { name: 'Background swatches' }).click()
  await page.getByRole('option', { name: 'Recent' }).click()
  await expect(grid.getByRole('button').first()).toHaveAttribute('aria-label', /#F6F5F8/)
})

test('Recent keeps the last 8 backgrounds', async ({ page }) => {
  for (let i = 1; i <= 10; i++) {
    await hexBox(page).fill(`#0${i % 10}0${(i * 3) % 10}0${(i * 7) % 10}`)
    await hexBox(page).blur()
  }
  const recent = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('halo-recent-backgrounds') ?? '[]'),
  )
  expect(recent).toHaveLength(8)
})

test('the palette swatches use the same picker, without the background-only parts', async ({
  page,
}) => {
  await page.getByTestId('halo-color-swatch').first().click()
  await expect(page.getByRole('tab', { name: 'Solid' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Light background' })).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Color 1 swatches' }).click()
  await expect(page.getByRole('option', { name: 'Recent' })).toHaveCount(0)
  await expect(page.getByRole('option', { name: 'Brand foundations' })).toBeVisible()
  await page.getByRole('option', { name: 'Brand foundations' }).click()
  await expect(page.getByLabel('Color 1 hex')).toBeVisible()
})

test('the popover stays inside the panel and never covers the canvas', async ({
  page,
}) => {
  await swatch(page).click()
  const pop = page.getByRole('dialog')
  await expect(pop).toBeVisible()
  const box = (await pop.boundingBox())!
  const side = (await panel(page).boundingBox())!
  const canvas = (await page.getByTestId('halo-canvas').boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(side.x)
  expect(box.x + box.width).toBeLessThanOrEqual(side.x + side.width + 1)
  expect(box.x).toBeGreaterThanOrEqual(canvas.x + canvas.width)
})

test('the eyedropper shows only where the browser has one', async ({ page }) => {
  await swatch(page).click()
  const has = await page.evaluate(() => 'EyeDropper' in window)
  await expect(
    page.getByRole('button', { name: 'Pick a color from the screen' }),
  ).toHaveCount(has ? 1 : 0)
})

test('without an eyedropper in the browser, there is no button', async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as any).EyeDropper
  })
  await page.reload()
  await swatch(page).click()
  await expect(page.getByLabel('Background hex')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Pick a color from the screen' }),
  ).toHaveCount(0)
})

test('the eyedropper sets the color it picks', async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as any).EyeDropper = class {
      open() {
        return Promise.resolve({ sRGBHex: '#336699' })
      }
    }
  })
  await page.reload()
  await swatch(page).click()
  await page.getByRole('button', { name: 'Pick a color from the screen' }).click()
  expect(await background(page)).toEqual({ kind: 'solid', color: '#336699' })
})

test('a hint appears when the background is nearly the glow color, and only then', async ({
  page,
}) => {
  const hint = page.getByTestId('halo-background-hint')
  await expect(hint).toHaveCount(0)
  // One flat red glow on a background of almost the same red.
  await page.evaluate(() => {
    const s = (window as any).haloStore.getState()
    s.update((r: any) => ({
      ...r,
      background: { kind: 'solid', color: '#F7343F' },
      shapes: r.shapes.map((sh: any) => ({ ...sh, fill: { mode: 'one', index: 1 } })),
    }))
  })
  await expect(hint).toBeVisible()
  await expect(hint).toContainText('very close')
  await hexBox(page).fill('#000000')
  await expect(hint).toHaveCount(0)
})

test('the background travels in the share link, the recipe file and the PNG', async ({
  page,
}) => {
  const gradient = { kind: 'gradient', from: '#0B1F4B', to: '#F7F0B5', angle: 135 }
  await threeShapes(page, gradient)
  const preview = (await pixels(page)).toString('base64')
  // Link: a fresh page opened on the link shows the same picture.
  const link = await page.evaluate(async () => {
    const path: string = '/src/engine/share.ts'
    const m = await import(/* @vite-ignore */ path)
    return m.buildRecipeLink(location.href, (window as any).haloStore.getState().recipe)
  })
  await page.goto(link)
  await page.reload()
  expect(await background(page)).toEqual(gradient)
  expect((await pixels(page)).toString('base64')).toBe(preview)
  // File: save and load again.
  const same = await page.evaluate(async () => {
    const path: string = '/src/engine/recipe.ts'
    const m = await import(/* @vite-ignore */ path)
    const r = (window as any).haloStore.getState().recipe
    return JSON.stringify(m.parseRecipe(m.serializeRecipe(r)).background)
  })
  expect(JSON.parse(same)).toEqual(gradient)
  // PNG at the artboard size is the very same picture as the preview.
  const png = await page.evaluate(async () => {
    const path: string = '/src/engine/export.ts'
    const m = await import(/* @vite-ignore */ path)
    const r = (window as any).haloStore.getState().recipe
    const c = await m.renderToCanvas(r, r.canvas.width, r.canvas.height)
    return c.toDataURL('image/png')
  })
  expect(png.split(',')[1]).toBe(preview)
})

test('an old recipe with a Dark or Light canvas loads with the matching background', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const path: string = '/src/engine/recipe.ts'
    const m = await import(/* @vite-ignore */ path)
    const r = (window as any).haloStore.getState().recipe
    const old = JSON.parse(m.serializeRecipe(r))
    delete old.background
    return ['dark', 'light'].map((base) => {
      old.canvasBase = base
      return m.parseRecipe(JSON.stringify(old)).background
    })
  })
  expect(result).toEqual([
    { kind: 'solid', color: '#000000' },
    { kind: 'solid', color: '#FFFFFF' },
  ])
})

// The glow on different backgrounds, three shapes each. Same seed, same recipe, same pixels.
const LOOKS = {
  light: { kind: 'solid', color: '#FFFFFF' },
  dark: { kind: 'solid', color: '#000000' },
  'deep-blue': { kind: 'solid', color: '#0B1F4B' },
  'mid-grey': { kind: 'solid', color: '#808080' },
  'pale-yellow': { kind: 'solid', color: '#F7F0B5' },
  'saturated-red': { kind: 'solid', color: '#D9232E' },
  'two-color-gradient': { kind: 'gradient', from: '#0B1F4B', to: '#F7F0B5', angle: 135 },
} as const

for (const [name, bg] of Object.entries(LOOKS)) {
  test(`three shapes on ${name} match their saved picture`, async ({ page }) => {
    await threeShapes(page, bg)
    expect(await pixels(page)).toMatchSnapshot(`bg-${name}.png`, {
      maxDiffPixelRatio: 0.002,
    })
  })
}

test('the same background renders the same pixels twice', async ({ page }) => {
  await threeShapes(page, LOOKS['mid-grey'])
  const a = await pixels(page)
  await threeShapes(page, LOOKS['two-color-gradient'])
  await threeShapes(page, LOOKS['mid-grey'])
  expect((await pixels(page)).equals(a)).toBe(true)
})
