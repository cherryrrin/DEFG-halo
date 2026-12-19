import { expect, test, type Page } from '@playwright/test'

// Renders the aura at a fixed seed and compares it with saved pictures. The picture is
// read straight from the artboard, so the window size doesn't matter.

async function setRecipe(page: Page, patch: Record<string, unknown>) {
  await page.evaluate((p) => {
    const store = (window as any).haloStore // eslint-disable-line @typescript-eslint/no-explicit-any
    store.getState().update((r: object) => ({ ...r, ...p }))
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
