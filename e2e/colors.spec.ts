import { expect, test, type Page } from '@playwright/test'

/* eslint-disable @typescript-eslint/no-explicit-any */
const palette = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as any).haloStore.getState().recipe.palette.stops)
const swatches = (page: Page) => page.getByTestId('halo-color-swatch')

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1100 })
  await page.goto('/')
  await page.waitForSelector('[data-testid="halo-colors"]')
})

test('the colors are one row of swatches named Color 1, Color 2 ... with no Stop or Palette words', async ({
  page,
}) => {
  const row = page.getByTestId('halo-colors')
  await expect(swatches(page)).toHaveCount(3)
  await expect(swatches(page).nth(1)).toHaveAttribute('aria-label', /^Color 2, #/)
  await expect(row).toContainText('Center')
  await expect(row).toContainText('Edge')
  await expect(page.getByTestId('halo-colors')).not.toContainText(/stop|palette/i)
  // No HEX or RGB boxes sit in the panel until a picker is open.
  await expect(page.getByLabel(/^Color \d hex$/)).toHaveCount(0)
})

test('a swatch opens a picker with HEX and RGB inside; typing changes the color', async ({
  page,
}) => {
  await swatches(page).nth(0).click()
  await page.getByLabel('Color 1 hex').fill('#123456')
  expect((await palette(page))[0]).toBe('#123456')
  // Hex, RGB and HSL are one dropdown; the boxes change with it.
  await page.getByRole('combobox', { name: 'Color 1 format' }).click()
  await page.getByRole('option', { name: 'RGB' }).click()
  await expect(page.getByLabel('Color 1 red')).toHaveValue('18')
  await page.getByLabel('Color 1 green').fill('255')
  expect((await palette(page))[0]).toBe('#12FF56')
  await page.getByRole('combobox', { name: 'Color 1 format' }).click()
  await page.getByRole('option', { name: 'HSL' }).click()
  await expect(page.getByRole('textbox', { name: 'Color 1 hue' })).toHaveValue('137')
  await page.getByLabel('Color 1 lightness').fill('10')
  expect((await palette(page))[0]).toMatch(/^#[0-9A-F]{6}$/)
  expect((await palette(page))[0]).not.toBe('#12FF56')
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Color 1 hex')).toHaveCount(0)
})

test('add up to 5 colors, then a "5 max" hint replaces the add button', async ({
  page,
}) => {
  const add = page.getByRole('button', { name: 'Add a color' })
  await add.click()
  await add.click()
  await expect(swatches(page)).toHaveCount(5)
  await expect(add).toHaveCount(0)
  await expect(page.getByTestId('halo-colors-max')).toHaveText('5 max')
  expect(await palette(page)).toHaveLength(5)
})

test('colors can be dragged into a new order', async ({ page }) => {
  const add = page.getByRole('button', { name: 'Add a color' })
  await add.click()
  const before = await palette(page)
  const first = (await swatches(page).nth(0).boundingBox())!
  const third = (await swatches(page).nth(2).boundingBox())!
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2)
  await page.mouse.down()
  await page.mouse.move(first.x + first.width / 2 + 10, first.y + first.height / 2, {
    steps: 4,
  })
  await page.mouse.move(third.x + third.width / 2, third.y + third.height / 2, {
    steps: 20,
  })
  await page.waitForTimeout(250)
  await page.mouse.up()
  const after = await palette(page)
  expect(after).toEqual([before[1], before[2], before[0], before[3]])
  // The picker did not pop open from the drag.
  await expect(page.getByLabel(/^Color \d hex$/)).toHaveCount(0)
})

test('without dragging: Earlier, Later and Remove sit inside the picker', async ({
  page,
}) => {
  const before = await palette(page)
  await swatches(page).nth(0).click()
  await page.getByRole('button', { name: 'Move Color 1 later' }).click()
  expect(await palette(page)).toEqual([before[1], before[0], before[2]])
  await expect(page.getByRole('button', { name: 'Move Color 1 earlier' })).toBeDisabled()
  await page.getByRole('button', { name: 'Remove Color 1' }).click()
  expect(await palette(page)).toHaveLength(2)
  await page.keyboard.press('Escape')
  await swatches(page).nth(0).click()
  await expect(page.getByRole('button', { name: 'Remove Color 1' })).toBeDisabled()
})
