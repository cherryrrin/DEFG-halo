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
const picked = (page: Page) => page.getByTestId('halo-picked').getByRole('listitem')

test('a picture gives a handful of swatches, keeps vivid colors, and nothing leaves the browser', async ({
  page,
}) => {
  const outside: string[] = []
  page.on('request', (r) => {
    if (!/^(http:\/\/localhost:5173|data:|blob:)/.test(r.url())) outside.push(r.url())
  })
  const png = await samplePng(page)
  await panel(page)
    .getByLabel('Color files')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png })
  await expect(message(page)).toContainText('Found')
  const count = await chips(page).count()
  expect(count).toBeGreaterThanOrEqual(4)
  expect(count).toBeLessThanOrEqual(8)
  // Few colors, so they all start switched on.
  await expect(picked(page)).toHaveCount(count)
  const hexes = await page
    .getByTestId('halo-picked')
    .locator('.halo-picked-hex')
    .allTextContents()
  const near = (target: number[]) =>
    hexes.some((h) => {
      const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
      return Math.hypot(v[0] - target[0], v[1] - target[1], v[2] - target[2]) < 45
    })
  for (const rgb of [
    [225, 29, 72],
    [37, 99, 235],
    [22, 163, 74],
    [250, 204, 21],
  ]) {
    expect(near(rgb), `no swatch near ${rgb}`).toBe(true)
  }
  expect(outside).toEqual([])
})

test('Auto-apply gives the shapes new colors, and the recipe keeps only the hex palette', async ({
  page,
}) => {
  const before = await pixels(page)
  const png = await samplePng(page)
  await panel(page)
    .getByLabel('Color files')
    .setInputFiles({ name: 'secret-photo.png', mimeType: 'image/png', buffer: png })
  await expect(message(page)).toContainText('Found')
  await panel(page).getByRole('button', { name: 'Auto-apply' }).click()
  await expect(message(page)).toContainText('Applied: base')
  const s = await stops(page)
  expect(s.length).toBeGreaterThanOrEqual(2)
  expect(s.every((h) => /^#[0-9A-F]{6}$/.test(h))).toBe(true)
  expect(await pixels(page)).not.toBe(before)

  const json = await page.evaluate(() =>
    JSON.stringify((window as any).haloStore.getState().recipe),
  )
  expect(json).not.toContain('secret-photo')
  expect(json).not.toContain('data:')
  expect(json.length).toBeLessThan(1200)
})

test('the Figma Mapped export offers Light and Dark and groups by token name', async ({
  page,
}) => {
  await panel(page)
    .getByLabel('Color files')
    .setInputFiles(path.join(FIGMA, 'Mapped.zip'))
  await expect(message(page)).toContainText('Found')
  const mode = panel(page).getByRole('combobox', { name: 'Mode' })
  await expect(mode).toBeVisible()
  await mode.click()
  await expect(page.getByRole('option', { name: 'Light' })).toBeVisible()
  await page.getByRole('option', { name: 'Dark' }).click()
  // Dark page color is black.
  await expect(chips(page).filter({ hasText: '' }).first()).toBeVisible()
  await expect(page.getByLabel('Surface/page #000000').first()).toBeVisible()
  await mode.click()
  await page.getByRole('option', { name: 'Light' }).click()
  await expect(page.getByLabel('Surface/page #FFFFFF').first()).toBeVisible()
  await panel(page).getByRole('combobox', { name: 'Group by' }).click()
  await page.getByRole('option', { name: 'Token name' }).click()
  await expect(page.getByTestId('halo-import-swatches')).toContainText('Surface')
})

test('the Figma Brand export: many colors start off, Auto-apply uses them all', async ({
  page,
}) => {
  await panel(page).getByLabel('Color files').setInputFiles(path.join(FIGMA, 'Brand.zip'))
  await expect(message(page)).toContainText('Found')
  expect(await chips(page).count()).toBeGreaterThan(50)
  await expect(picked(page)).toHaveCount(0)
  await panel(page).getByRole('button', { name: 'Auto-apply' }).click()
  await expect(message(page)).toContainText('Applied')
  const s = await stops(page)
  expect(s).toHaveLength(3)
  expect(new Set(s).size).toBe(3)
})

test('Auto-apply follows the canvas: darkest quiet color on dark, lightest on light', async ({
  page,
}) => {
  await panel(page).getByLabel('Paste HEX colors').fill('#101010 #EEEEEE #F6333F #FBADB2')
  await panel(page).getByRole('button', { name: 'Add pasted colors' }).click()
  await panel(page).getByRole('button', { name: 'Auto-apply' }).click()
  expect(await stops(page)).toEqual(['#101010', '#F6333F', '#FBADB2'])

  await page.evaluate(() =>
    (window as any).haloStore
      .getState()
      .update((r: object) => ({ ...r, canvasBase: 'light' })),
  )
  await panel(page).getByRole('button', { name: 'Auto-apply' }).click()
  expect(await stops(page)).toEqual(['#EEEEEE', '#F6333F', '#FBADB2'])
})

test('swatches toggle on and off and reorder, and "Use in this order" applies them', async ({
  page,
}) => {
  await panel(page).getByLabel('Paste HEX colors').fill('#112233, #AABBCC, #FF0000')
  await panel(page).getByRole('button', { name: 'Add pasted colors' }).click()
  await expect(picked(page)).toHaveCount(3)

  await panel(page).getByRole('button', { name: 'Move #FF0000 earlier' }).click()
  await panel(page).getByRole('button', { name: 'Move #FF0000 earlier' }).click()
  await expect(page.getByTestId('halo-picked').locator('.halo-picked-hex')).toHaveText([
    '#FF0000',
    '#112233',
    '#AABBCC',
  ])
  await page.getByLabel('#112233 #112233').click() // toggle off from the swatches
  await expect(picked(page)).toHaveCount(2)
  await page.getByLabel('#112233 #112233').click() // and back on, at the end
  await expect(page.getByTestId('halo-picked').locator('.halo-picked-hex')).toHaveText([
    '#FF0000',
    '#AABBCC',
    '#112233',
  ])
  await panel(page).getByRole('button', { name: 'Use in this order' }).click()
  expect(await stops(page)).toEqual(['#FF0000', '#AABBCC', '#112233'])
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
        {
          type: 'image/svg+xml',
        },
      ),
    )
    zone.dispatchEvent(
      new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }),
    )
  })
  await expect(message(page)).toContainText('Found 2 colors')
  await expect(picked(page)).toHaveCount(2)
})

test('CSS custom properties import, and unknown files are refused politely', async ({
  page,
}) => {
  await panel(page)
    .getByLabel('Color files')
    .setInputFiles({
      name: 'brand.css',
      mimeType: 'text/css',
      buffer: Buffer.from(
        ':root{--brand-red:#F6333F;--brand-ink:var(--brand-red);--gap:4px}',
      ),
    })
  await expect(message(page)).toContainText('Found 1 colors')
  await panel(page).getByRole('button', { name: 'Clear' }).click()
  await panel(page)
    .getByLabel('Color files')
    .setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('hello'),
    })
  await expect(message(page)).toContainText("can't read notes.txt")
})
