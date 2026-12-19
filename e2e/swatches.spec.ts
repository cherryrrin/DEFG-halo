import { expect, test } from '@playwright/test'

const SHOT_DIR = process.env.HALO_SHOT_DIR

test('swatch page shows every imported DEFG color', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  await page.setViewportSize({ width: 1200, height: 900 })
  await page.goto('/#/swatches')

  await expect(page.getByRole('heading', { level: 1 })).toContainText('DEFG')

  // Seven scales, 65 steps in all, plus the four foundation colors.
  for (const id of ['grey', 'red', 'blue', 'orange', 'green', 'yellow', 'iris']) {
    await expect(page.getByTestId(`scale-${id}`)).toBeVisible()
  }
  await expect(page.getByTestId('swatch')).toHaveCount(65)
  await expect(page.getByTestId('foundation-swatch')).toHaveCount(4)

  // Labels come from the Alias collection; iris has none.
  await expect(page.getByTestId('scale-red')).toContainText('Primary · also Error')
  await expect(page.getByTestId('scale-iris')).toContainText('no purpose label')

  // The brand's real red shows up as an actual background color.
  const red500 = page.getByTestId('scale-red').getByTestId('swatch').nth(5)
  await expect(red500).toContainText('#F6333F')
  await expect(red500).toHaveCSS('background-color', 'rgb(246, 51, 63)')

  // Base colors and the three starter palettes.
  await expect(page.getByTestId('preview-light')).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  )
  await expect(page.getByTestId('preview-dark')).toHaveCSS(
    'background-color',
    'rgb(0, 0, 0)',
  )
  for (const id of ['defg-red', 'red-iris', 'cool']) {
    await expect(page.getByTestId(`palette-${id}`)).toBeVisible()
  }

  if (SHOT_DIR)
    await page.screenshot({ path: `${SHOT_DIR}/halo-swatches.png`, fullPage: true })
  expect(errors).toEqual([])
})
