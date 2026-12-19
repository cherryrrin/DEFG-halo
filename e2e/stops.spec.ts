import { expect, test } from '@playwright/test'

test('color stops can be dragged into a new order, up to 5', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto('/')
  const store = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            haloStore: { getState: () => { recipe: { palette: { stops: string[] } } } }
          }
        ).haloStore.getState().recipe,
    )
  await page.waitForSelector('[data-testid="halo-stops"]')

  // Fill the palette to 5 stops.
  const add = page.getByRole('button', { name: 'Add color', exact: true })
  while (await add.isEnabled()) await add.click()
  expect((await store()).palette.stops).toHaveLength(5)
  await expect(add).toBeDisabled()

  const before: string[] = (await store()).palette.stops
  const handles = page.getByRole('button', { name: /Drag to reorder color/ })
  await expect(handles).toHaveCount(5)

  // Drag the first stop down below the third with the mouse.
  await handles.nth(0).scrollIntoViewIfNeeded()
  const a = (await handles.nth(0).boundingBox())!
  const c = (await handles.nth(2).boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 2, a.y + 20, { steps: 5 })
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2 + 10, { steps: 20 })
  await page.waitForTimeout(300)
  await page.mouse.up()

  const after: string[] = (await store()).palette.stops
  expect(after).toEqual([before[1], before[2], before[0], before[3], before[4]])
})

test('a stop can be moved with the keyboard', async ({ page }) => {
  await page.goto('/')
  const store = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            haloStore: { getState: () => { recipe: { palette: { stops: string[] } } } }
          }
        ).haloStore.getState().recipe,
    )
  const before: string[] = (await store()).palette.stops
  await page.getByRole('button', { name: 'Drag to reorder color 1' }).focus()
  await page.keyboard.press('Space')
  await page.waitForTimeout(200)
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(300)
  await page.keyboard.press('Space')
  await page.waitForTimeout(200)
  const after: string[] = (await store()).palette.stops
  expect(after[1]).toBe(before[0])
  expect(after[0]).toBe(before[1])
})
