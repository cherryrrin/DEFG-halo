/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, test, type Page } from '@playwright/test'

const panel = (page: Page) => page.getByTestId('halo-panel')
const slider = (page: Page, name: string) =>
  panel(page).getByRole('slider', { name, exact: true })

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
})

test('the everyday controls are visible and the rare ones are folded under Advanced', async ({
  page,
}) => {
  for (const name of ['Position X', 'Position Y', 'Softness', 'Intensity', 'Amount']) {
    await expect(slider(page, name)).toBeVisible()
  }
  await expect(slider(page, 'Corner roundness')).toBeVisible()
  await expect(
    panel(page).getByRole('button', { name: 'Shuffle variation' }),
  ).toBeVisible()
  await expect(panel(page).getByRole('combobox', { name: 'Speed' })).toBeVisible()
  await expect(panel(page).getByRole('button', { name: 'Download PNG' })).toBeVisible()
  // Folded away to start with.
  for (const name of [
    'Rotation',
    'Shape retention',
    'Opacity',
    'Seed',
    'Halo layers',
    'Warp',
    'Direction',
    'Light softness',
    'Size',
    'Strength',
  ]) {
    await expect(slider(page, name), name).toHaveCount(0)
  }
  await expect(panel(page).getByRole('combobox', { name: 'Loop length' })).toHaveCount(0)
  await expect(
    panel(page).getByRole('combobox', { name: 'Image size (long side)' }),
  ).toHaveCount(0)
  await expect(panel(page).getByLabel('Paste HEX colors')).toHaveCount(0)
})

test('opening Advanced shows the rare controls, and the choice is remembered', async ({
  page,
}) => {
  await panel(page)
    .getByTestId('halo-advanced-shapes')
    .getByRole('button', { name: 'Advanced' })
    .click()
  for (const name of ['Rotation', 'Shape retention', 'Opacity', 'Seed']) {
    await expect(slider(page, name)).toBeVisible()
  }
  // Other sections stay folded.
  await expect(slider(page, 'Warp')).toHaveCount(0)
  await page.reload()
  await expect(slider(page, 'Rotation')).toBeVisible()
  await expect(slider(page, 'Warp')).toHaveCount(0)
  // Closing is remembered too.
  await panel(page)
    .getByTestId('halo-advanced-shapes')
    .getByRole('button', { name: 'Advanced' })
    .click()
  await page.reload()
  await expect(slider(page, 'Rotation')).toHaveCount(0)
})

test('Shuffle gives a new seed, the same way every time; there is no New seed button', async ({
  page,
}) => {
  await expect(panel(page).getByRole('button', { name: 'New seed' })).toHaveCount(0)
  const seed = () =>
    page.evaluate(() => (window as any).haloStore.getState().recipe.seed as number)
  const first = await seed()
  await panel(page).getByRole('button', { name: 'Shuffle variation' }).click()
  const second = await seed()
  expect(second).not.toBe(first)
  // Shuffling from the same seed gives the same next seed.
  await page.evaluate(
    (s) =>
      (window as any).haloStore.getState().update((r: object) => ({ ...r, seed: s })),
    first,
  )
  await panel(page).getByRole('button', { name: 'Shuffle variation' }).click()
  expect(await seed()).toBe(second)
})

test('Background and App theme are plain choices', async ({ page }) => {
  await panel(page).getByTestId('halo-background-swatch').click()
  await page.getByRole('button', { name: 'Light background' }).click()
  expect(
    await page.evaluate(() => (window as any).haloStore.getState().recipe.background),
  ).toEqual({ kind: 'solid', color: '#FFFFFF' })
  await page.keyboard.press('Escape')
  await panel(page).getByRole('combobox', { name: 'App theme' }).click()
  await page.getByRole('option', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByText('Dark canvas')).toHaveCount(0)
  await expect(page.getByText('Dark interface')).toHaveCount(0)
})

test('Speed is Slow, Medium or Fast, and matches the loop length', async ({ page }) => {
  const motion = () =>
    page.evaluate(() => (window as any).haloStore.getState().recipe.motion)
  await expect(panel(page).getByRole('combobox', { name: 'Speed' })).toBeDisabled()
  await panel(page).getByRole('combobox', { name: 'Motion' }).click()
  await page.getByRole('option', { name: 'Breathe' }).click()
  await panel(page).getByRole('combobox', { name: 'Speed' }).click()
  await page.getByRole('option', { name: 'Fast' }).click()
  expect((await motion()).duration).toBe(4)
  await panel(page).getByRole('combobox', { name: 'Speed' }).click()
  await page.getByRole('option', { name: 'Slow' }).click()
  expect((await motion()).duration).toBe(16)
})

test('Export hint says "section" on desktop and "tab" on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(page.getByText('in the Motion section to record a loop')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('tab', { name: 'Export' }).click()
  await expect(page.getByText('in the Motion tab to record a loop')).toBeVisible()
})

test('Shuffle variation has a short tooltip', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Shuffle variation' })).toHaveAttribute(
    'title',
    /different version/,
  )
})
