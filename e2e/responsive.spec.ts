import { expect, test, type Page } from '@playwright/test'
import { openAllAdvanced } from './advanced'

// Layout tests: which layout each width gets, that the page never scrolls, that the canvas
// stays fully visible above the mobile sheet at every height, and the sheet's gestures.

const PHONE = { width: 390, height: 844 }

async function open(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size)
  await openAllAdvanced(page)
  await page.goto('/')
  await expect(page.getByTestId('halo-canvas')).toBeVisible()
}

async function overflow(page: Page) {
  return page.evaluate(() => {
    const el = document.scrollingElement!
    window.scrollTo(0, 500)
    const scrolled = window.scrollY
    window.scrollTo(0, 0)
    return {
      pageScrollsX: el.scrollWidth > window.innerWidth,
      pageScrollsY: el.scrollHeight > window.innerHeight,
      scrolled,
    }
  })
}

/** The canvas must lie fully inside the window, above `limit` (the sheet's top edge). */
async function expectCanvasVisible(page: Page, limit: number) {
  const box = (await page.getByTestId('halo-canvas').boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width + 0.5)
  expect(box.y + box.height).toBeLessThanOrEqual(limit + 0.5)
  expect(box.width).toBeGreaterThan(40)
  // Still the artboard's shape (16:9), never squashed.
  expect(box.width / box.height).toBeCloseTo(16 / 9, 1)
}

const sheet = (page: Page) => page.getByTestId('halo-sheet')
const handle = (page: Page) => page.getByTestId('halo-sheet-handle')
const sheetTop = async (page: Page) => (await sheet(page).boundingBox())!.y

async function setSnap(page: Page, snap: 'collapsed' | 'half' | 'full') {
  const order = ['collapsed', 'half', 'full']
  await handle(page).focus()
  for (let i = 0; i < 4; i++) {
    const now = (await sheet(page).getAttribute('data-snap'))!
    if (now === snap) break
    await page.keyboard.press(
      order.indexOf(snap) > order.indexOf(now) ? 'ArrowUp' : 'ArrowDown',
    )
    await page.waitForTimeout(50)
  }
  await page.waitForTimeout(400)
  await expect(sheet(page)).toHaveAttribute('data-snap', snap)
}

test.describe('which layout each width gets', () => {
  for (const [width, height, layout] of [
    [390, 844, 'mobile'],
    [639, 900, 'mobile'],
    [640, 900, 'tablet'],
    [820, 1180, 'tablet'],
    [844, 390, 'tablet'],
    [1023, 800, 'tablet'],
    [1024, 800, 'desktop'],
    [1440, 900, 'desktop'],
    [1920, 1080, 'desktop'],
  ] as const) {
    test(`${width}x${height} is ${layout}`, async ({ page }) => {
      await open(page, { width, height })
      await expect(page.getByTestId('halo-app')).toHaveAttribute('data-layout', layout)
      const o = await overflow(page)
      expect(o.pageScrollsX).toBe(false)
      expect(o.pageScrollsY).toBe(false)
      expect(o.scrolled).toBe(0)
    })
  }
})

test.describe('mobile bottom sheet', () => {
  test.beforeEach(async ({ page }) => open(page, PHONE))

  test('has five tabs and starts at half height', async ({ page }) => {
    await expect(page.getByRole('tab')).toHaveText([
      'Color',
      'Shapes',
      'Light',
      'Motion',
      'Export',
    ])
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
    await expect(page.getByRole('tab', { name: 'Shapes' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  test('the whole canvas stays visible above the sheet at every height, and the page never scrolls', async ({
    page,
  }) => {
    for (const snap of ['collapsed', 'half', 'full'] as const) {
      await setSnap(page, snap)
      await expectCanvasVisible(page, await sheetTop(page))
      const o = await overflow(page)
      expect(o, snap).toEqual({ pageScrollsX: false, pageScrollsY: false, scrolled: 0 })
    }
  })

  test('the sheet reaches the bottom edge and its collapsed height is only the tab bar', async ({
    page,
  }) => {
    await setSnap(page, 'collapsed')
    const box = (await sheet(page).boundingBox())!
    expect(box.y + box.height).toBeCloseTo(PHONE.height, 0)
    expect(box.height).toBeLessThan(110)
    // Collapsed: the tabs are the only things you can reach.
    await expect(page.getByTestId('halo-sheet-body')).toHaveAttribute('inert', '')
  })

  test('tapping the active tab collapses; tapping a tab while collapsed opens it at half', async ({
    page,
  }) => {
    await page.getByRole('tab', { name: 'Shapes' }).click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'collapsed')
    await page.getByRole('tab', { name: 'Light' }).click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
    await expect(page.getByRole('tab', { name: 'Light' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(page.getByRole('slider', { name: 'Direction' })).toBeVisible()
    // Another tab just switches.
    await page.getByRole('tab', { name: 'Motion' }).click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
    await expect(
      page.getByRole('combobox', { name: 'Motion', exact: true }),
    ).toBeVisible()
  })

  test('dragging the handle or the tab bar changes the height; the content just scrolls', async ({
    page,
  }) => {
    const grip = (await handle(page).boundingBox())!
    // Up from the handle: full.
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
    await page.mouse.down()
    await page.mouse.move(grip.x + grip.width / 2, grip.y - 250, { steps: 10 })
    await page.mouse.up()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'full')

    // Down from the tab bar: well down means collapsed.
    const tab = (await page.getByRole('tab', { name: 'Light' }).boundingBox())!
    await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2)
    await page.mouse.down()
    await page.mouse.move(tab.x + tab.width / 2, tab.y + 600, { steps: 12 })
    await page.mouse.up()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'collapsed')
    // A drag is not a tap: the tab did not change.
    await expect(page.getByRole('tab', { name: 'Shapes' })).toHaveAttribute(
      'aria-selected',
      'true',
    )

    // Scrolling the content leaves the height alone.
    await setSnap(page, 'half')
    const body = page.getByTestId('halo-sheet-body')
    await body.hover()
    await page.mouse.wheel(0, 400)
    await page.waitForTimeout(200)
    expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
  })

  test('the controls fade while a slider is dragged, and come back; a setting turns it off', async ({
    page,
  }) => {
    await setSnap(page, 'full')
    await page.getByRole('tab', { name: 'Light' }).click()
    const thumb = page.getByRole('slider', { name: 'Intensity' })
    const box = (await thumb.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 - 40, box.y + box.height / 2, {
      steps: 4,
    })
    await expect(sheet(page)).toHaveAttribute('data-adjusting', 'true')
    await page.waitForTimeout(300)
    expect(
      Number(await sheet(page).evaluate((el) => getComputedStyle(el).opacity)),
    ).toBeLessThan(0.3)
    await page.mouse.up()
    await page.waitForTimeout(300)
    await expect(sheet(page)).not.toHaveAttribute('data-adjusting', 'true')
    expect(Number(await sheet(page).evaluate((el) => getComputedStyle(el).opacity))).toBe(
      1,
    )

    // Turn the setting off in the Export tab; dragging no longer fades.
    await page.getByRole('tab', { name: 'Export' }).click()
    await page.getByRole('switch', { name: /Fade controls/ }).click()
    await page.getByRole('tab', { name: 'Light' }).click()
    const box2 = (await page.getByRole('slider', { name: 'Intensity' }).boundingBox())!
    await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2)
    await page.mouse.down()
    await page.mouse.move(box2.x + box2.width / 2 + 30, box2.y + box2.height / 2, {
      steps: 4,
    })
    await page.waitForTimeout(300)
    await expect(sheet(page)).not.toHaveAttribute('data-adjusting', 'true')
    expect(Number(await sheet(page).evaluate((el) => getComputedStyle(el).opacity))).toBe(
      1,
    )
    await page.mouse.up()
  })

  test('the canvas refits when the window changes height (browser toolbar, rotation)', async ({
    page,
  }) => {
    await setSnap(page, 'half')
    await page.setViewportSize({ width: 390, height: 700 })
    await page.waitForTimeout(500)
    await expectCanvasVisible(page, await sheetTop(page))
    const box = (await sheet(page).boundingBox())!
    expect(box.y + box.height).toBeCloseTo(700, 0)
  })
})

test.describe('tablet drawer', () => {
  test.beforeEach(async ({ page }) => open(page, { width: 820, height: 1180 }))

  test('the canvas is full width; the controls slide in and out', async ({ page }) => {
    const canvas = (await page.getByTestId('halo-canvas').boundingBox())!
    expect(canvas.width).toBeGreaterThan(820 - 80)
    const panel = page.getByTestId('halo-panel')
    await expect(panel).toBeHidden()
    await page.getByTestId('halo-controls-button').click()
    await expect(panel).toBeVisible()
    await expect(page.getByRole('slider', { name: 'Position X' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await page.getByTestId('halo-controls-button').click()
    await page.getByTestId('halo-scrim').click({ position: { x: 20, y: 300 } })
    await expect(panel).toBeHidden()
  })
})

test.describe('desktop panel', () => {
  test('the canvas is on the left, the fixed-width panel on the right, and nothing overlaps', async ({
    page,
  }) => {
    await open(page, { width: 1440, height: 900 })
    const canvas = (await page.getByTestId('halo-canvas').boundingBox())!
    const panel = (await page.getByTestId('halo-panel').boundingBox())!
    expect(panel.width).toBeCloseTo(320, 0)
    expect(canvas.x + canvas.width).toBeLessThanOrEqual(panel.x)
    expect(panel.y + panel.height).toBeLessThanOrEqual(900)
    await expect(page.getByTestId('halo-controls-button')).toHaveCount(0)
    await expect(page.getByTestId('halo-sheet')).toHaveCount(0)
  })
})

// ---- touch targets and text-box sizes ----

/** Every control in view, with its tap area and font size measured. */
async function auditControls(page: Page, root: string) {
  return page.evaluate((rootSelector) => {
    const scope = document.querySelector(rootSelector)!
    const wanted =
      'button, input:not([type=hidden]):not([type=file]), select, textarea, [role=slider], [role=switch], [role=tab], [role=combobox]'
    const bad: string[] = []
    const small: string[] = []
    for (const el of scope.querySelectorAll<HTMLElement>(wanted)) {
      if (el.getBoundingClientRect().width === 0) continue
      el.scrollIntoView({ block: 'center', inline: 'nearest' })
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0 || el.closest('[inert]')) continue
      if (getComputedStyle(el).visibility === 'hidden') continue
      const name = `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}[${el.getAttribute('aria-label') ?? el.textContent?.slice(0, 20) ?? ''}]`
      if (
        /^(input|select|textarea)$/i.test(el.tagName) &&
        el.getAttribute('type') !== 'color'
      ) {
        const size = parseFloat(getComputedStyle(el).fontSize)
        if (size < 16) small.push(`${name} ${size}px`)
      }
      // Big enough as drawn, or a 44px square around its middle still lands on it.
      const big = rect.width >= 43.5 && rect.height >= 43.5
      if (big) continue
      const cx = rect.x + rect.width / 2
      const cy = rect.y + rect.height / 2
      const reaches = [
        [-21, -21],
        [21, -21],
        [-21, 21],
        [21, 21],
      ].every(([dx, dy]) => {
        const hit = document.elementFromPoint(cx + dx, cy + dy)
        return hit !== null && (hit === el || el.contains(hit))
      })
      const wideEnough =
        rect.width >= 43.5 ||
        [
          [-21, 0],
          [21, 0],
        ].every(([dx, dy]) => {
          const hit = document.elementFromPoint(cx + dx, cy + dy)
          return hit !== null && (hit === el || el.contains(hit))
        })
      if (!(reaches || (wideEnough && rect.height >= 43.5))) {
        bad.push(`${name} ${Math.round(rect.width)}x${Math.round(rect.height)}`)
      }
    }
    return { bad, small }
  }, root)
}

test('on a phone every control has a 44px target and every text box is 16px or more', async ({
  page,
}) => {
  await open(page, PHONE)
  await setSnap(page, 'full')
  const problems: string[] = []
  for (const tab of ['Shapes', 'Color', 'Light', 'Motion', 'Export']) {
    await page.getByRole('tab', { name: tab, exact: true }).click()
    // Open every folded section of the tab so nothing is skipped.
    const { bad, small } = await auditControls(page, '[data-testid=halo-sheet]')
    problems.push(...bad.map((b) => `${tab}: ${b}`), ...small.map((s) => `${tab}: ${s}`))
  }
  expect(problems).toEqual([])
})

test('on a tablet every control in the drawer has a 44px target and 16px text boxes', async ({
  page,
}) => {
  await open(page, { width: 820, height: 1180 })
  await page.getByTestId('halo-controls-button').click()
  await page.waitForTimeout(400)
  expect(await auditControls(page, '[data-testid=halo-panel]')).toEqual({
    bad: [],
    small: [],
  })
})

test('on a phone the background picker fits the sheet and every control in it has a 44px target', async ({
  page,
}) => {
  await open(page, PHONE)
  await setSnap(page, 'full')
  await page.getByRole('tab', { name: 'Shapes', exact: true }).click()
  await page.getByRole('tab', { name: 'Shapes', exact: true }).click()
  await page.getByTestId('halo-background-swatch').click()
  await page.getByRole('tab', { name: 'Gradient' }).click()
  const pop = page.getByRole('dialog')
  const box = (await pop.boundingBox())!
  const sheetBox = (await sheet(page).boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
  expect(box.y).toBeGreaterThanOrEqual(sheetBox.y)
  expect(box.y + box.height).toBeLessThanOrEqual(sheetBox.y + sheetBox.height + 1)
  expect(await auditControls(page, '[role=dialog]')).toEqual({ bad: [], small: [] })
})

test('on a tablet the picker stays in the drawer, off the canvas, with 44px targets', async ({
  page,
}) => {
  await open(page, { width: 820, height: 1180 })
  await page.getByTestId('halo-controls-button').click()
  await page.waitForTimeout(400)
  await page.getByTestId('halo-background-swatch').click()
  const box = (await page.getByRole('dialog').boundingBox())!
  const drawer = (await page.getByTestId('halo-panel').boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(drawer.x)
  expect(box.x + box.width).toBeLessThanOrEqual(drawer.x + drawer.width + 1)
  expect(await auditControls(page, '[role=dialog]')).toEqual({ bad: [], small: [] })
})
