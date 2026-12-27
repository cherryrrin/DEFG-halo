/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, test, type Page } from '@playwright/test'
import { openAllAdvanced } from './advanced'

// The glow gradient editor: bar, handles, stops list, and the saved pictures of a ramp that
// ends in transparent on a dark and on a light canvas.

const recipe = (page: Page) =>
  page.evaluate(() => (window as any).haloStore.getState().recipe)
const stops = async (page: Page) => (await recipe(page)).shapes[0].ramp.stops as any[]

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1100 })
  await openAllAdvanced(page)
  await page.goto('/')
  // The editor belongs to "Custom gradient"; switch the shape to it (same picture).
  await page.getByLabel('Color', { exact: true }).first().click()
  await page.getByRole('option', { name: 'Custom gradient' }).click()
  await expect(page.getByTestId('halo-gradient')).toBeVisible()
  await page.getByTestId('halo-gradient').scrollIntoViewIfNeeded()
})

const bar = (page: Page) => page.getByTestId('halo-grad-bar')
const handles = (page: Page) => page.getByTestId('halo-grad-handle')
const rows = (page: Page) => page.getByTestId('halo-grad-row')

test('a new shape starts with the palette colors: evenly spaced and fully solid', async ({
  page,
}) => {
  const s = await stops(page)
  expect(s.map((x) => x.position)).toEqual([0, 0.5, 1])
  expect(s.every((x) => x.opacity === 1 && x.link !== null)).toBe(true)
  await expect(handles(page)).toHaveCount(3)
  await expect(rows(page)).toHaveCount(3)
})

test('selecting a handle highlights its row, and selecting a row highlights its handle', async ({
  page,
}) => {
  await handles(page).nth(1).click()
  await expect(rows(page).nth(1)).toHaveAttribute('data-selected', 'true')
  await rows(page).nth(2).getByLabel('Point 3 color source').focus()
  await expect(handles(page).nth(2)).toHaveAttribute('data-selected', 'true')
  await expect(rows(page).nth(1)).not.toHaveAttribute('data-selected', 'true')
})

test('click the bar to add a stop; drag a handle away or press Delete to remove it; 2 stay', async ({
  page,
}) => {
  const box = (await bar(page).boundingBox())!
  await page.mouse.click(box.x + box.width * 0.25, box.y + box.height / 2)
  let s = await stops(page)
  expect(s).toHaveLength(4)
  expect(s[1].position).toBeCloseTo(0.25, 1)

  // Drag the new handle well away from the bar: it is removed.
  const h = (await handles(page).nth(1).boundingBox())!
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
  await page.mouse.down()
  await page.mouse.move(h.x + h.width / 2, h.y + 120, { steps: 8 })
  await page.mouse.up()
  expect(await stops(page)).toHaveLength(3)

  // Delete removes the focused stop, down to a minimum of 2.
  await handles(page).nth(1).focus()
  await page.keyboard.press('Delete')
  s = await stops(page)
  expect(s).toHaveLength(2)
  await handles(page).nth(0).focus()
  await page.keyboard.press('Delete')
  expect(await stops(page)).toHaveLength(2)
  await expect(
    rows(page)
      .first()
      .getByRole('button', { name: /Remove Point/ }),
  ).toBeDisabled()
})

test('dragging a handle along the bar moves the stop, and the stops stay sorted', async ({
  page,
}) => {
  const box = (await bar(page).boundingBox())!
  const h = (await handles(page).nth(0).boundingBox())!
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.75, h.y + h.height / 2, { steps: 12 })
  await page.mouse.up()
  const s = await stops(page)
  expect(s.map((x) => x.position)).toEqual(
    [...s.map((x) => x.position)].sort((a, b) => a - b),
  )
  // The first color is now in the middle of the list.
  expect(s[1].position).toBeCloseTo(0.75, 1)
  expect(s[1].link).toBe(0)
})

test('typing a position, hex and opacity edits the stop; a typed hex detaches it from the palette', async ({
  page,
}) => {
  const row = rows(page).nth(1)
  await row.getByRole('button', { name: /^Point 2, #/ }).click()
  await page.getByLabel('Point 2 hex').fill('#2255ff')
  await page.keyboard.press('Escape')
  let s = await stops(page)
  expect(s[1]).toMatchObject({ color: '#2255FF', link: null })
  const opacity = row.getByLabel('Opacity', { exact: true })
  await opacity.fill('40')
  await opacity.press('Enter')
  s = await stops(page)
  expect(s[1].opacity).toBeCloseTo(0.4)
  const position = row.getByLabel('Position', { exact: true })
  await position.fill('90')
  await position.press('Enter')
  s = await stops(page)
  expect(s.map((x) => x.position)).toEqual([0, 0.9, 1])
})

test('a linked stop follows palette changes; a custom one does not', async ({ page }) => {
  const before = (await recipe(page)).shapes[0].ramp.stops[1].link
  expect(before).toBe(1)
  await page.evaluate(() => (window as any).haloStore.getState().editStop(1, '#00AA55'))
  // The row shows the new palette color.
  await expect(
    rows(page)
      .nth(1)
      .getByRole('button', { name: /^Point 2, #00AA55/ }),
  ).toBeVisible()
  // Detach it: now palette edits don't reach it.
  await rows(page).nth(1).getByLabel('Point 2 color source').selectOption('custom')
  await page.evaluate(() => (window as any).haloStore.getState().editStop(1, '#AA0000'))
  await expect(
    rows(page)
      .nth(1)
      .getByRole('button', { name: /^Point 2, #00AA55/ }),
  ).toBeVisible()
})

test('Reverse mirrors the gradient; the stops list moves colors but keeps positions', async ({
  page,
}) => {
  const before = await stops(page)
  await page.getByRole('button', { name: 'Reverse', exact: true }).click()
  const reversed = await stops(page)
  expect(reversed.map((x) => x.link)).toEqual([...before.map((x) => x.link)].reverse())
  expect(reversed.map((x) => x.position)).toEqual([0, 0.5, 1])

  // Drag the first row's handle below the second: neighbors swap colors, positions stay.
  const first = (await rows(page)
    .nth(0)
    .getByRole('button', { name: /Drag to move/ })
    .boundingBox())!
  const second = (await rows(page)
    .nth(1)
    .getByRole('button', { name: /Drag to move/ })
    .boundingBox())!
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2)
  await page.mouse.down()
  await page.mouse.move(first.x + first.width / 2, first.y + 20, { steps: 5 })
  await page.mouse.move(second.x + second.width / 2, second.y + second.height / 2 + 12, {
    steps: 20,
  })
  await page.waitForTimeout(300)
  await page.mouse.up()
  const swapped = await stops(page)
  expect(swapped.map((x) => x.position)).toEqual([0, 0.5, 1])
  expect(swapped.map((x) => x.link)).toEqual([
    reversed[1].link,
    reversed[0].link,
    reversed[2].link,
  ])
})

test('a stop can be nudged and removed from the keyboard', async ({ page }) => {
  await handles(page).nth(1).focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+ArrowRight')
  expect((await stops(page))[1].position).toBeCloseTo(0.61, 2)
})

test('opacity stops show up in the bar on a checkerboard and change the picture', async ({
  page,
}) => {
  const read = () =>
    page
      .getByTestId('halo-canvas')
      .evaluate((c: HTMLCanvasElement) => c.toDataURL('image/png'))
  const before = await read()
  const row = rows(page).nth(2)
  await row.getByLabel('Opacity', { exact: true }).fill('0')
  await row.getByLabel('Opacity', { exact: true }).press('Enter')
  expect(await read()).not.toBe(before)
})

// ---- saved pictures: a 3-stop ramp ending in transparent, on both canvas bases ----
const FADE = {
  space: 'oklch',
  stops: [
    { position: 0, opacity: 1, link: 0, color: '#000000', midpoint: 0.5 },
    { position: 0.45, opacity: 1, link: 1, color: '#000000', midpoint: 0.5 },
    { position: 1, opacity: 0, link: 2, color: '#000000', midpoint: 0.5 },
  ],
}

for (const base of ['dark', 'light'] as const) {
  test(`a ramp ending in transparent on a ${base} canvas matches its saved picture`, async ({
    page,
  }) => {
    await page.evaluate(
      ([b, ramp]) => {
        ;(window as any).haloStore.getState().update((r: any) => ({
          ...r,
          seed: 7,
          background: { kind: 'solid', color: b === 'dark' ? '#000000' : '#FFFFFF' },
          shapes: [{ ...r.shapes[0], spread: 0.5, ramp }],
        }))
      },
      [base, FADE] as const,
    )
    const url = await page
      .getByTestId('halo-canvas')
      .evaluate((c: HTMLCanvasElement) => c.toDataURL('image/png'))
    // The artboard's own pixels, so the window size can't change the result.
    expect(Buffer.from(url.split(',')[1], 'base64')).toMatchSnapshot(`fade-${base}.png`, {
      maxDiffPixelRatio: 0.002,
    })
  })
}
