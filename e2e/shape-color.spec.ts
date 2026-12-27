/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, test, type Page } from '@playwright/test'

const recipe = (page: Page) =>
  page.evaluate(() => (window as any).haloStore.getState().recipe)
const pick = async (page: Page, option: string) => {
  await page.getByLabel('Color', { exact: true }).first().click()
  await page.getByRole('option', { name: option, exact: true }).click()
}
const pixels = (page: Page) =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid="halo-canvas"]') as HTMLCanvasElement
    const t = document.createElement('canvas')
    t.width = 32
    t.height = 18
    const x = t.getContext('2d')!
    x.drawImage(c, 0, 0, 32, 18)
    return Array.from(x.getImageData(0, 0, 32, 18).data).join(',')
  })

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1100 })
  await page.goto('/')
})

test('a shape starts on "All colors", and the gradient editor stays hidden', async ({
  page,
}) => {
  await expect(page.getByLabel('Color', { exact: true }).first()).toContainText(
    'All colors',
  )
  expect((await recipe(page)).shapes[0].fill).toEqual({ mode: 'all' })
  await expect(page.getByTestId('halo-gradient')).toHaveCount(0)
})

test('"All colors" follows the palette: a changed color changes the picture', async ({
  page,
}) => {
  const before = await pixels(page)
  await page.evaluate(() => (window as any).haloStore.getState().editStop(1, '#00AA55'))
  await page.waitForTimeout(300)
  expect(await pixels(page)).not.toBe(before)
})

test('"Color 2" is one flat palette color, and follows it', async ({ page }) => {
  await pick(page, 'Color 2')
  let r = await recipe(page)
  expect(r.shapes[0].fill).toEqual({ mode: 'one', index: 1 })
  expect(r.shapes[0].ramp.stops.map((s: any) => s.link)).toEqual([1, 1])
  // Drag the palette so Color 2 becomes Color 1: the shape keeps the same color.
  await page.evaluate(() => (window as any).haloStore.getState().movePaletteStop(1, 0))
  r = await recipe(page)
  expect(r.shapes[0].fill).toEqual({ mode: 'one', index: 0 })
  // Remove that color: the shape goes back to All colors.
  await page.evaluate(() => (window as any).haloStore.getState().removePaletteStop(0))
  r = await recipe(page)
  expect(r.shapes[0].fill).toEqual({ mode: 'all' })
})

test('"Custom gradient" shows the editor, keeps the same picture, and keeps its own edits', async ({
  page,
}) => {
  const before = await pixels(page)
  await pick(page, 'Custom gradient')
  await expect(page.getByTestId('halo-gradient')).toBeVisible()
  await page.waitForTimeout(300)
  expect(await pixels(page)).toBe(before)
  await page.getByTestId('halo-gradient').scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: 'Reverse' }).click()
  const reversed = (await recipe(page)).shapes[0].ramp.stops.map((s: any) => s.link)
  expect(reversed).toEqual([2, 1, 0])
  // Palette changes no longer rebuild it.
  await page.evaluate(() => (window as any).haloStore.getState().addPaletteStop())
  expect((await recipe(page)).shapes[0].fill).toEqual({ mode: 'custom' })
  // Going back to All colors drops the custom gradient.
  await pick(page, 'All colors')
  await expect(page.getByTestId('halo-gradient')).toHaveCount(0)
})

test('Add shape stays on one line', async ({ page }) => {
  const box = (await page.getByRole('button', { name: 'Add shape' }).boundingBox())!
  const text = await page
    .getByRole('button', { name: 'Add shape' })
    .evaluate((el) => parseFloat(getComputedStyle(el).lineHeight))
  expect(box.height).toBeLessThan(text * 1.9 + 24)
})
