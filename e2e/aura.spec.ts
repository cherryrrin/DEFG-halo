/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, test, type Page } from '@playwright/test'
import { openAllAdvanced } from './advanced'

// Renders the aura at a fixed seed and compares it with saved pictures. The picture is
// read straight from the artboard, so the window size doesn't matter.

async function setRecipe(page: Page, patch: Record<string, unknown>) {
  await page.evaluate((p) => {
    const store = (window as any).haloStore
    // The old tests describe one shape with `shape` and `spread`: apply them to shape 1.
    const { shape, spread, ...rest } = p as any
    store.getState().update((r: any) => ({
      ...r,
      ...rest,
      shapes: r.shapes.map((s: any, i: number) =>
        i === 0
          ? { ...s, ...(shape ?? {}), ...(spread === undefined ? {} : { spread }) }
          : s,
      ),
    }))
  }, patch)
}

async function pixels(page: Page): Promise<Buffer> {
  const url = await page
    .getByTestId('halo-canvas')
    .evaluate((c: HTMLCanvasElement) => c.toDataURL('image/png'))
  return Buffer.from(url.split(',')[1], 'base64')
}

const SHAPES = {
  circle: {
    shape: { x: 0.5, y: 0.5, width: 0.4, height: 0.4, roundness: 1, rotation: 0 },
  },
  pill: {
    shape: { x: 0.5, y: 0.5, width: 0.7, height: 0.28, roundness: 1, rotation: 0 },
  },
  rectangle: {
    shape: { x: 0.5, y: 0.5, width: 0.6, height: 0.4, roundness: 0, rotation: 0 },
  },
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openAllAdvanced(page)
  await page.goto('/')
  await expect(page.getByTestId('halo-canvas')).toBeVisible()
  await setRecipe(page, { seed: 7 })
})

for (const [name, patch] of Object.entries(SHAPES)) {
  test(`${name} matches its saved picture`, async ({ page }) => {
    await setRecipe(page, patch)
    expect(await pixels(page)).toMatchSnapshot(`${name}.png`, {
      maxDiffPixelRatio: 0.002,
    })
  })
}

test('the same recipe renders the same pixels twice', async ({ page }) => {
  await setRecipe(page, SHAPES.pill)
  const first = await pixels(page)
  await setRecipe(page, SHAPES.rectangle)
  await setRecipe(page, SHAPES.pill)
  expect((await pixels(page)).equals(first)).toBe(true)
})

test('a different seed changes the picture', async ({ page }) => {
  await setRecipe(page, SHAPES.circle)
  const a = await pixels(page)
  await setRecipe(page, { seed: 8 })
  expect((await pixels(page)).equals(a)).toBe(false)
})

test('the Circle and Rectangle buttons only set the sliders', async ({ page }) => {
  const panel = page.getByTestId('halo-panel')
  await panel.getByRole('button', { name: 'Rectangle' }).click()
  await expect(panel.getByRole('slider', { name: 'Corner roundness' })).toHaveAttribute(
    'aria-valuenow',
    '0',
  )
  await panel.getByRole('button', { name: 'Circle' }).click()
  await expect(panel.getByRole('slider', { name: 'Corner roundness' })).toHaveAttribute(
    'aria-valuenow',
    '1',
  )
})

test('moving a slider changes the picture', async ({ page }) => {
  const before = await pixels(page)
  const slider = page.getByTestId('halo-panel').getByRole('slider', { name: 'Intensity' })
  await slider.focus()
  await slider.press('End')
  expect((await pixels(page)).equals(before)).toBe(false)
})

const FORMATS = [
  ['hero', 1280, 720],
  ['story', 720, 1280],
  ['square', 1000, 1000],
  ['banner', 1600, 400],
] as const

for (const [id, width, height] of FORMATS) {
  test(`the ${id} format sets the artboard to ${width} x ${height}`, async ({ page }) => {
    await page.evaluate(
      (f) => (window as any).haloStore.getState().setCanvasPreset(f),
      id,
    )
    const size = await page
      .getByTestId('halo-canvas')
      .evaluate((c: HTMLCanvasElement) => [c.width, c.height])
    expect(size).toEqual([width, height])
  })
}

test('formats keep the same look (a circle stays a circle) and match saved pictures', async ({
  page,
}) => {
  await setRecipe(page, SHAPES.circle)
  for (const id of ['story', 'banner']) {
    await page.evaluate(
      (f) => (window as any).haloStore.getState().setCanvasPreset(f),
      id,
    )
    expect(await pixels(page)).toMatchSnapshot(`format-${id}.png`, {
      maxDiffPixelRatio: 0.002,
    })
  }
})

async function setMotion(page: Page, mode: string, phase: number | null) {
  await page.evaluate(
    ([m, ph]) => {
      const store = (window as any).haloStore
      store.getState().update((r: any) => ({ ...r, motion: { mode: m, duration: 8 } }))
      store.getState().setPhase(ph)
    },
    [mode, phase] as const,
  )
}

for (const mode of ['breathe', 'drift']) {
  test(`${mode}: the loop's last frame is its first frame`, async ({ page }) => {
    await setMotion(page, mode, 0)
    const start = await pixels(page)
    await setMotion(page, mode, 0.5)
    expect((await pixels(page)).equals(start)).toBe(false)
    await setMotion(page, mode, 1)
    expect((await pixels(page)).equals(start)).toBe(true)
  })

  test(`${mode}: the same loop position renders the same pixels`, async ({ page }) => {
    await setMotion(page, mode, 0.3)
    const a = await pixels(page)
    await setMotion(page, mode, 0.8)
    await setMotion(page, mode, 0.3)
    expect((await pixels(page)).equals(a)).toBe(true)
  })
}

test('Still does not move, but Breathe moves with the clock', async ({ page }) => {
  await setMotion(page, 'still', null)
  const a = await pixels(page)
  await page.waitForTimeout(500)
  expect((await pixels(page)).equals(a)).toBe(true)

  await setMotion(page, 'breathe', null)
  const b = await pixels(page)
  await page.waitForTimeout(700)
  expect((await pixels(page)).equals(b)).toBe(false)
})

test('the panel offers the formats, motion and loop lengths', async ({ page }) => {
  const panel = page.getByTestId('halo-panel')
  await expect(panel.getByRole('combobox', { name: 'Format' })).toBeVisible()
  await expect(panel.getByRole('combobox', { name: 'Motion' })).toBeVisible()
  await expect(panel.getByRole('combobox', { name: 'Loop length' })).toBeDisabled()
})

// ---- shape retention: does the glow keep the shape as it fades? ----
const RETENTION_SHAPES = {
  'wide-box': { x: 0.5, y: 0.5, width: 0.7, height: 0.22, roundness: 0, rotation: 0 },
  'tall-pill': { x: 0.5, y: 0.5, width: 0.2, height: 0.6, roundness: 1, rotation: 0 },
  circle: { x: 0.5, y: 0.5, width: 0.4, height: 0.4, roundness: 1, rotation: 0 },
}

for (const [name, shape] of Object.entries(RETENTION_SHAPES)) {
  for (const retention of [0, 0.5, 1]) {
    test(`${name} at retention ${retention} matches its saved picture`, async ({
      page,
    }) => {
      await setRecipe(page, { shape: { ...shape, retention } })
      expect(await pixels(page)).toMatchSnapshot(`retention-${name}-${retention}.png`, {
        maxDiffPixelRatio: 0.002,
      })
    })
  }
}

test('retention changes a wide box, and survives the shareable link', async ({
  page,
}) => {
  const shape = RETENTION_SHAPES['wide-box']
  await setRecipe(page, { shape: { ...shape, retention: 0 } })
  const round = await pixels(page)
  await setRecipe(page, { shape: { ...shape, retention: 1 } })
  const kept = await pixels(page)
  expect(kept.equals(round)).toBe(false)

  await page
    .getByTestId('halo-panel')
    .getByRole('button', { name: 'Copy shareable link' })
    .click()
  await page.reload()
  await expect(page.getByTestId('halo-canvas')).toBeVisible()
  expect((await pixels(page)).equals(kept)).toBe(true)
  await expect(
    page.getByTestId('halo-panel').getByRole('slider', { name: 'Shape retention' }),
  ).toHaveAttribute('aria-valuenow', '1')
})
