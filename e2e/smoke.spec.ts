import { expect, test } from '@playwright/test'

const SHOT_DIR = process.env.HALO_SHOT_DIR

test('shows a full-screen animated gradient with a speed slider', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')

  // The canvas exists and fills the window.
  const canvas = page.getByTestId('halo-canvas')
  await expect(canvas).toBeVisible()
  const box = await canvas.boundingBox()
  expect(box).toMatchObject({ x: 0, y: 0, width: 1280, height: 720 })

  // The panel and its speed slider are there.
  const panel = page.getByTestId('halo-panel')
  await expect(panel).toBeVisible()
  const speed = panel.getByRole('slider', { name: 'Speed' })
  await expect(speed).toBeVisible()

  // The gradient is moving: two frames a moment apart are not identical.
  const first = await canvas.screenshot()
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/halo-scaffold.png` })
  await page.waitForTimeout(600)
  const second = await canvas.screenshot()
  expect(second.equals(first)).toBe(false)

  // Setting the slider to 0 freezes it.
  await speed.focus()
  await speed.press('Home')
  await expect(speed).toHaveAttribute('aria-valuenow', '0')
  await page.waitForTimeout(300)
  const frozenA = await canvas.screenshot()
  await page.waitForTimeout(600)
  const frozenB = await canvas.screenshot()
  expect(frozenB.equals(frozenA)).toBe(true)

  expect(errors).toEqual([])
})
