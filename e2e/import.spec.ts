/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'

const FIGMA = path.join(import.meta.dirname, '..', 'tokens', 'figma', 'defg')

async function stops(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as any).haloStore.getState().recipe.palette.stops)
}

async function pixels(page: Page): Promise<string> {
  return page
    .getByTestId('halo-canvas')
    .evaluate((c: HTMLCanvasElement) => c.toDataURL('image/png'))
}

/** A picture made in the page: a big grey wall with a few vivid patches. */
async function samplePng(page: Page): Promise<Buffer> {
  const bytes = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 200
    c.height = 200
    const g = c.getContext('2d')!
    g.fillStyle = '#808080'
    g.fillRect(0, 0, 200, 200)
    const patches: [string, number, number][] = [
      ['#E11D48', 0, 0],
      ['#2563EB', 100, 0],
      ['#16A34A', 0, 100],
      ['#FACC15', 100, 100],
    ]
    for (const [color, x, y] of patches) {
      g.fillStyle = color
      g.fillRect(x + 10, y + 10, 50, 50)
    }
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'))
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  })
  return Buffer.from(bytes)
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  await expect(page.getByTestId('halo-canvas')).toBeVisible()
})

const panel = (page: Page) => page.getByTestId('halo-panel')
const message = (page: Page) => page.getByTestId('halo-import-message')
const chips = (page: Page) => page.getByTestId('halo-import-swatches').getByRole('button')
const files = (page: Page) => panel(page).getByLabel('Color files')
const openMore = (page: Page) =>
  page.getByTestId('halo-more-colors').getByRole('button').first().click()
const paste = async (page: Page, text: string) => {
  const advanced = page.getByTestId('halo-advanced-colors')
  if (!(await page.getByLabel('Paste HEX colors').isVisible()))
    await advanced.getByRole('button', { name: 'Advanced' }).click()
  await page.getByLabel('Paste HEX colors').fill(text)
  await panel(page).getByRole('button', { name: 'Use pasted colors' }).click()
}

test('a picture fills the palette at once with its vivid colors, and nothing leaves the browser', async ({
  page,
}) => {
  const outside: string[] = []
  page.on('request', (r) => {
    if (!/^(http:\/\/localhost:5173|data:|blob:)/.test(r.url())) outside.push(r.url())
  })
  const before = await pixels(page)
  const png = await samplePng(page)
  await files(page).setInputFiles({
    name: 'secret-photo.png',
    mimeType: 'image/png',
    buffer: png,
  })
  await expect(message(page)).toContainText('Filled the palette with')
  const s = await stops(page)
  expect(s.length).toBeGreaterThanOrEqual(3)
  expect(s.length).toBeLessThanOrEqual(5)
  expect(s.every((h) => /^#[0-9A-F]{6}$/.test(h))).toBe(true)
  expect(await pixels(page)).not.toBe(before)
  // The vivid patches made it in; the big grey wall did not take over.
  const near = (target: number[]) =>
    s.some((h) => {
      const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
      return Math.hypot(v[0] - target[0], v[1] - target[1], v[2] - target[2]) < 45
    })
  expect(near([225, 29, 72]) || near([37, 99, 235]) || near([250, 204, 21])).toBe(true)

  const json = await page.evaluate(() =>
    JSON.stringify((window as any).haloStore.getState().recipe),
  )
  expect(json).not.toContain('secret-photo')
  expect(json).not.toContain('data:')
  expect(json.length).toBeLessThan(2000)
  expect(outside).toEqual([])
})

test('Undo puts the old colors back, and goes away once you change the palette', async ({
  page,
}) => {
  const original = await stops(page)
  await paste(page, '#112233, #AABBCC, #FF0000')
  expect((await stops(page)).slice().sort()).toEqual(['#112233', '#AABBCC', '#FF0000'])
  await message(page).getByRole('button', { name: 'Undo' }).click()
  expect(await stops(page)).toEqual(original)
  await expect(message(page).getByRole('button', { name: 'Undo' })).toHaveCount(0)

  await paste(page, '#112233, #AABBCC, #FF0000')
  await page.evaluate(() => (window as any).haloStore.getState().editStop(0, '#000000'))
  await expect(message(page).getByRole('button', { name: 'Undo' })).toHaveCount(0)
})

test('the Figma Mapped export offers Light and Dark and groups by token name', async ({
  page,
}) => {
  await files(page).setInputFiles(path.join(FIGMA, 'Mapped.zip'))
  await expect(message(page)).toContainText('Filled the palette')
  await openMore(page)
  const mode = panel(page).getByRole('combobox', { name: 'Mode' })
  await expect(mode).toBeVisible()
  await mode.click()
  await expect(page.getByRole('option', { name: 'Light' })).toBeVisible()
  await page.getByRole('option', { name: 'Light' }).click()
  await mode.click()
  await page.getByRole('option', { name: 'Dark' }).click()
  await expect(message(page)).toContainText('Dark')
  await panel(page).getByRole('combobox', { name: 'Group by' }).click()
  await page.getByRole('option', { name: 'Token name' }).click()
  await expect(page.getByTestId('halo-import-swatches')).toContainText('Surface')
})

test('the Figma Brand export: the best 3 to 5 colors fill the palette; the rest can be tapped in', async ({
  page,
}) => {
  await files(page).setInputFiles(path.join(FIGMA, 'Brand.zip'))
  await expect(message(page)).toContainText('Filled the palette')
  const s = await stops(page)
  expect(s.length).toBeGreaterThanOrEqual(3)
  expect(s.length).toBeLessThanOrEqual(5)
  expect(new Set(s).size).toBe(s.length)
  await openMore(page)
  expect(await chips(page).count()).toBeGreaterThan(50)
  // Tap colors in until the palette is full, then the next tap says why nothing happened.
  while ((await stops(page)).length < 5) await chips(page).first().click()
  await chips(page).first().click()
  await expect(message(page)).toContainText('holds 5 colors')
  expect(await stops(page)).toHaveLength(5)
})

test('with three colors the roles decide the order; the canvas decides the quiet color', async ({
  page,
}) => {
  await paste(page, '#101010 #F6333F #FBADB2')
  expect(await stops(page)).toEqual(['#101010', '#F6333F', '#FBADB2'])
  await page.evaluate(() =>
    (window as any).haloStore
      .getState()
      .update((r: object) => ({ ...r, background: { kind: 'solid', color: '#FFFFFF' } })),
  )
  await paste(page, '#101010 #EEEEEE #F6333F #FBADB2')
  const light = await stops(page)
  expect(light[0]).toBe('#EEEEEE')
  expect(light.slice(-2)).toEqual(['#F6333F', '#FBADB2'])
})

test('dropping a file on the drop zone imports it', async ({ page }) => {
  await page.evaluate(() => {
    const zone = document.querySelector('[data-testid="halo-dropzone"]')!
    const data = new DataTransfer()
    data.items.add(
      new File(
        [
          '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#FF5500"/><circle fill="#0000FF"/></svg>',
        ],
        'logo.svg',
        { type: 'image/svg+xml' },
      ),
    )
    zone.dispatchEvent(
      new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }),
    )
  })
  await expect(message(page)).toContainText(
    'Filled the palette with 2 colors from logo.svg',
  )
  expect((await stops(page)).slice().sort()).toEqual(['#0000FF', '#FF5500'])
})

test('CSS custom properties import, and unknown files are refused politely', async ({
  page,
}) => {
  await files(page).setInputFiles({
    name: 'brand.css',
    mimeType: 'text/css',
    buffer: Buffer.from(
      ':root{--brand-red:#F6333F;--brand-ink:var(--brand-red);--gap:4px}',
    ),
  })
  // One color is not enough for a palette.
  await expect(message(page)).toContainText('at least two different colors')
  await files(page).setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello'),
  })
  await expect(message(page)).toContainText("can't read notes.txt")
})
