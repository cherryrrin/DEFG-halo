/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, test, type Page } from '@playwright/test'
import { openAllAdvanced } from './advanced'
import fs from 'node:fs'

const ENGINE_EXPORT = '/src/engine/export.ts'

async function pixels(page: Page): Promise<string> {
  return page
    .getByTestId('halo-canvas')
    .evaluate((c: HTMLCanvasElement) => c.toDataURL('image/png'))
}

async function set(page: Page, patch: Record<string, unknown>) {
  await page.evaluate((p) => {
    const { shape, spread, ...rest } = p as any
    ;(window as any).haloStore.getState().update((r: any) => ({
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

const PICTURE = {
  seed: 31337,
  warp: 0.8,
  layers: 4,
  spread: 0.7,
  shape: { x: 0.4, y: 0.55, width: 0.55, height: 0.25, roundness: 0.6, rotation: 25 },
  light: { angle: -40, softness: 0.3, intensity: 0.7 },
  grain: { amount: 0.4, size: 3 },
  canvasBase: 'light',
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openAllAdvanced(page)
  await page.goto('/')
  await expect(page.getByTestId('halo-canvas')).toBeVisible()
  await set(page, PICTURE)
})

test('a downloaded recipe, opened again after a reload, renders identically', async ({
  page,
}) => {
  const before = await pixels(page)
  const panel = page.getByTestId('halo-panel')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Download recipe' }).click(),
  ])
  const file = (await download.path())!
  expect(download.suggestedFilename()).toMatch(/^halo-hero-seed31337\.json$/)

  await page.goto('/')
  await page.reload()
  expect(await pixels(page)).not.toBe(before) // the default picture is back
  await panel.getByLabel('Recipe file').setInputFiles(file)
  await expect(page.getByTestId('halo-notice')).toContainText('Opened')
  expect(await pixels(page)).toBe(before)
})

test('an invalid recipe file is refused in plain words', async ({ page }) => {
  const panel = page.getByTestId('halo-panel')
  await panel.getByLabel('Recipe file').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"hello": 1}'),
  })
  await expect(page.getByTestId('halo-notice')).toContainText('not version')
})

test('the shareable link restores the same picture in a new tab', async ({
  page,
  context,
}) => {
  const before = await pixels(page)
  await page
    .getByTestId('halo-panel')
    .getByRole('button', { name: 'Copy shareable link' })
    .click()
  const link = await page.getByLabel('Shareable link').inputValue()
  expect(link).toContain('#r=')
  expect(page.url()).toBe(link)

  const other = await context.newPage()
  await other.setViewportSize({ width: 1280, height: 900 })
  await other.goto(link)
  await expect(other.getByTestId('halo-canvas')).toBeVisible()
  expect(await pixels(other)).toBe(before)

  // And a plain reload of the address bar keeps it too.
  await page.reload()
  expect(await pixels(page)).toBe(before)
})

test('a damaged link shows a note and the default picture', async ({ page }) => {
  await page.goto('/#r=abcdef')
  await page.reload()
  await expect(page.getByTestId('halo-notice')).toContainText("can't be read")
})

test('a PNG at the artboard size is the very same picture as the preview', async ({
  page,
}) => {
  const preview = await pixels(page)
  const png = await page.evaluate(async (path) => {
    const m = await import(/* @vite-ignore */ path)
    const store = (window as any).haloStore.getState()
    const r = store.recipe
    const hex = r.canvasBase === 'dark' ? '#000000' : '#FFFFFF'
    const c = await m.renderToCanvas(r, hex, r.canvas.width, r.canvas.height)
    return c.toDataURL('image/png')
  }, ENGINE_EXPORT)
  expect(png).toBe(preview)
})

test('a picture drawn in tiles is identical to one drawn whole', async ({ page }) => {
  const same = await page.evaluate(async (path) => {
    const m = await import(/* @vite-ignore */ path)
    const r = (window as any).haloStore.getState().recipe
    const whole = await m.renderToCanvas(r, '#FFFFFF', 1100, 620, { tileSide: 4096 })
    const tiled = await m.renderToCanvas(r, '#FFFFFF', 1100, 620, { tileSide: 300 })
    return whole.toDataURL('image/png') === tiled.toDataURL('image/png')
  }, ENGINE_EXPORT)
  expect(same).toBe(true)
})

test('a bigger PNG is the same picture drawn finer', async ({ page }) => {
  const panel = page.getByTestId('halo-panel')
  await panel.getByRole('combobox', { name: 'Image size (long side)' }).click()
  await page.getByRole('option', { name: /3840 × 2160/ }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Download PNG' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('halo-hero-seed31337-3840x2160.png')
  const bytes = fs.readFileSync((await download.path())!)
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  // PNG header: width and height are at bytes 16 to 23.
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([3840, 2160])
})

test('records a looping WebM for a moving recipe, and not for Still', async ({
  page,
}) => {
  test.setTimeout(60000)
  const panel = page.getByTestId('halo-panel')
  const record = panel.getByRole('button', { name: 'Record looping WebM' })
  await expect(record).toBeDisabled()

  await page.evaluate(() => {
    ;(window as any).haloStore.getState().update((r: any) => ({
      ...r,
      motion: { mode: 'breathe', duration: 2 },
    }))
  })
  await panel.getByRole('combobox', { name: 'Video size (long side)' }).click()
  await page.getByRole('option', { name: /640 × 360/ }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    record.click(),
  ])
  expect(download.suggestedFilename()).toBe('halo-hero-seed31337-breathe-2s.webm')
  const bytes = fs.readFileSync((await download.path())!)
  expect(bytes.length).toBeGreaterThan(2000)
  expect(bytes.subarray(0, 4).toString('hex')).toBe('1a45dfa3') // WebM / Matroska header
})
