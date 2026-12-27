/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, test, type Page } from '@playwright/test'
import { openAllAdvanced } from './advanced'

async function pixelsOf(page: Page): Promise<string> {
  return page
    .getByTestId('halo-canvas')
    .evaluate((c: HTMLCanvasElement) => c.toDataURL('image/png'))
}

async function setShapes(
  page: Page,
  shapes: Record<string, unknown>[],
  extra: object = {},
) {
  await page.evaluate(
    ([list, more]) => {
      const store = (window as any).haloStore.getState()
      store.update((r: any) => ({
        ...r,
        ...(more as object),
        shapes: (list as any[]).map((s) => ({ ...r.shapes[0], ...s })),
      }))
    },
    [shapes, extra] as const,
  )
}

const OTHER_RAMP = {
  space: 'oklch',
  stops: [
    { position: 0, opacity: 1, link: null, color: '#2255FF', midpoint: 0.5 },
    { position: 1, opacity: 1, link: null, color: '#FF2288', midpoint: 0.5 },
  ],
}

const panel = (page: Page) => page.getByTestId('halo-panel')

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openAllAdvanced(page)
  await page.goto('/')
  await expect(page.getByTestId('halo-canvas')).toBeVisible()
})

// ---- one saved picture per shape type: same seed, position and glow, tight spread ----
const TYPES = ['box', 'ellipse', 'capsule', 'ring', 'arc', 'polygon', 'blob'] as const
const SAME = {
  x: 0.5,
  y: 0.5,
  spread: 0.12,
  retention: 0,
  rotation: 0,
  opacity: 1,
  // The default gradient (the helper keeps the previous shape's settings otherwise).
  ramp: null,
  fill: { mode: 'all' },
}
const OWN: Record<string, object> = {
  box: { width: 0.5, height: 0.3, roundness: 0.3 },
  polygon: { sides: 6, size: 0.45, roundness: 0.1 },
}

for (const type of TYPES) {
  test(`${type} matches its saved picture`, async ({ page }) => {
    await setShapes(page, [{ ...SAME, type, ...(OWN[type] ?? {}) }], { seed: 7 })
    expect(Buffer.from((await pixelsOf(page)).split(',')[1], 'base64')).toMatchSnapshot(
      `type-${type}.png`,
      { maxDiffPixelRatio: 0.002 },
    )
  })
}

test('every type draws something different from the others', async ({ page }) => {
  const seen = new Set<string>()
  for (const type of TYPES) {
    await setShapes(page, [{ ...SAME, type, ...(OWN[type] ?? {}) }], { seed: 7 })
    seen.add(await pixelsOf(page))
  }
  expect(seen.size).toBe(TYPES.length)
})

test('retention, rotation, position, spread, gradient and opacity work on every type', async ({
  page,
}) => {
  for (const type of TYPES) {
    await setShapes(page, [{ ...SAME, type, spread: 0.3 }], { seed: 7 })
    const base = await pixelsOf(page)
    for (const patch of [
      { retention: 1 },
      { rotation: 60 },
      { x: 0.3 },
      { spread: 0.15 },
      { ramp: OTHER_RAMP, fill: { mode: 'custom' } },
      { opacity: 0.4 },
    ]) {
      await setShapes(page, [{ ...SAME, type, spread: 0.3, ...patch }], { seed: 7 })
      const changed = await pixelsOf(page)
      // Rotation of a circle-like shape (ellipse default is round) can look the same.
      if (type === 'ellipse' && 'rotation' in patch) continue
      if (type === 'ring' && ('rotation' in patch || 'retention' in patch)) continue
      expect(changed === base, `${type} ignored ${JSON.stringify(patch)}`).toBe(false)
    }
  }
})

// ---- the layer panel ----
test('the type dropdown shows each type its own sliders', async ({ page }) => {
  const p = panel(page)
  const type = p.getByRole('combobox', { name: 'Shape type' })
  const expected: Record<string, string[]> = {
    Capsule: ['Length', 'Thickness'],
    Ring: ['Radius', 'Thickness'],
    Arc: ['Radius', 'Thickness', 'Sweep angle'],
    Polygon: ['Sides', 'Size', 'Corner roundness'],
    Blob: ['Size', 'Irregularity'],
    Ellipse: ['Width', 'Height'],
  }
  for (const [label, sliders] of Object.entries(expected)) {
    await type.click()
    await page.getByRole('option', { name: label }).click()
    for (const name of sliders)
      await expect(p.getByRole('slider', { name, exact: true }).first()).toBeVisible()
    if (label !== 'Ellipse')
      await expect(p.getByRole('slider', { name: 'Width', exact: true })).toHaveCount(0)
    // Every type keeps the shared sliders.
    for (const name of [
      'Position X',
      'Position Y',
      'Rotation',
      'Shape retention',
      'Softness',
      'Opacity',
    ]) {
      await expect(p.getByRole('slider', { name, exact: true })).toBeVisible()
    }
    await expect(p.getByLabel('Color', { exact: true }).first()).toBeVisible()
  }
})

test('add, select, reorder, duplicate and remove shapes', async ({ page }) => {
  const p = panel(page)
  const rows = page.getByTestId('halo-shapes').getByRole('button')
  await expect(rows).toHaveCount(1)
  await p.getByRole('button', { name: 'Add shape' }).click()
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(1)).toHaveAttribute('aria-pressed', 'true')

  // Make shape 2 a ring, then move it down so it is drawn first.
  await p.getByRole('combobox', { name: 'Shape type' }).click()
  await page.getByRole('option', { name: 'Ring' }).click()
  await expect(rows.nth(1)).toContainText('Ring')
  await p.getByRole('button', { name: 'Move down' }).click()
  await expect(rows.nth(0)).toContainText('Ring')
  expect(
    await page.evaluate(() =>
      (window as any).haloStore.getState().recipe.shapes.map((s: any) => s.type),
    ),
  ).toEqual(['ring', 'box'])

  await p.getByRole('button', { name: 'Duplicate' }).click()
  await expect(rows).toHaveCount(3)
  await p.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(rows).toHaveCount(2)

  // Selecting a row edits that shape.
  await rows.nth(1).click()
  await p.getByRole('slider', { name: 'Opacity' }).focus()
  await p.getByRole('slider', { name: 'Opacity' }).press('Home')
  const opacities = await page.evaluate(() =>
    (window as any).haloStore.getState().recipe.shapes.map((s: any) => s.opacity),
  )
  expect(opacities).toEqual([1, 0])

  // Limits: at most 6, at least 1.
  for (let i = 0; i < 6; i++) {
    if (await p.getByRole('button', { name: 'Add shape' }).isEnabled())
      await p.getByRole('button', { name: 'Add shape' }).click()
  }
  await expect(rows).toHaveCount(6)
  await expect(p.getByRole('button', { name: 'Add shape' })).toBeDisabled()
})

test('the Circle and Rectangle buttons change only the selected shape', async ({
  page,
}) => {
  const p = panel(page)
  await setShapes(page, [{ type: 'box' }, { type: 'ring', x: 0.3 }])
  await page.getByTestId('halo-shapes').getByRole('button').nth(1).click()
  await p.getByRole('button', { name: 'Rectangle' }).click()
  const shapes = await page.evaluate(
    () => (window as any).haloStore.getState().recipe.shapes,
  )
  expect(shapes[0]).toMatchObject({ type: 'box', roundness: 1 })
  expect(shapes[1]).toMatchObject({ type: 'box', roundness: 0, x: 0.3 })
})

// ---- old recipes, files and links ----
test('a recipe file saved before several shapes existed opens and looks the same', async ({
  page,
}) => {
  await setShapes(
    page,
    [
      {
        x: 0.4,
        y: 0.55,
        width: 0.5,
        height: 0.25,
        roundness: 0.6,
        rotation: 20,
        retention: 0.5,
        spread: 0.45,
      },
    ],
    { seed: 99, warp: 0.6 },
  )
  const expected = await pixelsOf(page)
  const old = await page.evaluate(() => {
    const r = JSON.parse(JSON.stringify((window as any).haloStore.getState().recipe))
    const { x, y, width, height, roundness, rotation, retention } = r.shapes[0]
    const spread = r.shapes[0].spread
    delete r.shapes
    return {
      ...r,
      shape: { x, y, width, height, roundness, rotation, retention },
      spread,
    }
  })
  await page.goto('/')
  await expect(page.getByTestId('halo-canvas')).toBeVisible()
  expect(await pixelsOf(page)).not.toBe(expected)
  await panel(page)
    .getByLabel('Recipe file')
    .setInputFiles({
      name: 'old.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(old)),
    })
  await expect(page.getByTestId('halo-notice')).toContainText('Opened')
  expect(await pixelsOf(page)).toBe(expected)
})

test('a recipe with several shapes survives the shareable link and a recipe file', async ({
  page,
  context,
}) => {
  await setShapes(
    page,
    [
      {
        type: 'ring',
        x: 0.3,
        radius: 0.2,
        thickness: 0.06,
        ramp: OTHER_RAMP,
        spread: 0.3,
      },
      {
        type: 'blob',
        x: 0.65,
        size: 0.3,
        irregularity: 0.9,
        ramp: { ...OTHER_RAMP, space: 'srgb' },
        opacity: 0.8,
      },
      { type: 'arc', y: 0.7, sweep: 160, rotation: 40, retention: 0.4 },
      { type: 'polygon', x: 0.5, y: 0.3, sides: 7, size: 0.25 },
    ],
    { seed: 2024 },
  )
  const expected = await pixelsOf(page)

  await panel(page).getByRole('button', { name: 'Copy shareable link' }).click()
  const link = await page.getByLabel('Shareable link').inputValue()
  const other = await context.newPage()
  await other.setViewportSize({ width: 1280, height: 900 })
  await other.goto(link)
  await expect(other.getByTestId('halo-canvas')).toBeVisible()
  expect(await pixelsOf(other)).toBe(expected)
  await expect(other.getByTestId('halo-shapes').getByRole('button')).toHaveCount(4)

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel(page).getByRole('button', { name: 'Download recipe' }).click(),
  ])
  await page.goto('/')
  await panel(page)
    .getByLabel('Recipe file')
    .setInputFiles((await download.path())!)
  await expect(page.getByTestId('halo-notice')).toContainText('Opened')
  expect(await pixelsOf(page)).toBe(expected)
})

test('shapes loop seamlessly in Breathe and Drift', async ({ page }) => {
  await setShapes(
    page,
    [
      { type: 'ring', x: 0.35 },
      { type: 'blob', x: 0.65 },
    ],
    { seed: 3 },
  )
  for (const mode of ['breathe', 'drift']) {
    await page.evaluate((m) => {
      const s = (window as any).haloStore.getState()
      s.update((r: any) => ({ ...r, motion: { mode: m, duration: 8, strength: 0.8 } }))
      s.setPhase(0)
    }, mode)
    const start = await pixelsOf(page)
    await page.evaluate(() => (window as any).haloStore.getState().setPhase(0.5))
    expect(await pixelsOf(page)).not.toBe(start)
    await page.evaluate(() => (window as any).haloStore.getState().setPhase(1))
    expect(await pixelsOf(page)).toBe(start)
  }
})
