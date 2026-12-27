import { expect, test } from '@playwright/test'
import { openAllAdvanced } from './advanced'

test('shows the artboard and the control panel without errors', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  await page.setViewportSize({ width: 1280, height: 720 })
  await openAllAdvanced(page)
  await page.goto('/')

  const canvas = page.getByTestId('halo-canvas')
  await expect(canvas).toBeVisible()
  // The picture itself is always 1280 x 720, whatever the window size.
  expect(await canvas.evaluate((c: HTMLCanvasElement) => [c.width, c.height])).toEqual([
    1280, 720,
  ])

  const panel = page.getByTestId('halo-panel')
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('slider', { name: 'Softness', exact: true })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Circle' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Rectangle' })).toBeVisible()

  expect(errors).toEqual([])
})
