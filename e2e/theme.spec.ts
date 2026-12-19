import { expect, test } from '@playwright/test'

const SHOT_DIR = process.env.HALO_SHOT_DIR

const dataTheme = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.dataset.theme)

const bodyBackground = (page: import('@playwright/test').Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor)

test.describe('interface theme', () => {
  test('follows the operating system: dark', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/#/swatches')
    expect(await dataTheme(page)).toBe('dark')
    expect(await bodyBackground(page)).toBe('rgb(0, 0, 0)') // Mapped Surface/page, Dark
    if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/halo-theme-dark.png` })
  })

  test('follows the operating system: light', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/#/swatches')
    expect(await dataTheme(page)).toBe('light')
    expect(await bodyBackground(page)).toBe('rgb(255, 255, 255)') // Mapped Surface/page, Light
    if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/halo-theme-light.png` })
  })

  test('changes live when the operating system changes', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/#/swatches')
    expect(await dataTheme(page)).toBe('light')
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect.poll(() => dataTheme(page)).toBe('dark')
  })

  test('a saved choice wins over the operating system', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('halo-theme', 'dark'))
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/#/swatches')
    expect(await dataTheme(page)).toBe('dark')
    expect(await bodyBackground(page)).toBe('rgb(0, 0, 0)')
  })

  test('loads The Future and The Future Mono from /fonts', async ({ page }) => {
    await page.goto('/#/swatches')
    const loaded = await page.evaluate(async () => {
      // Ask for each face the page uses, then wait for the downloads.
      await Promise.all([
        document.fonts.load('400 16px "The Future"'),
        document.fonts.load('700 16px "The Future"'),
        document.fonts.load('400 16px "The Future Mono"'),
      ])
      return {
        regular: document.fonts.check('400 16px "The Future"'),
        bold: document.fonts.check('700 16px "The Future"'),
        mono: document.fonts.check('400 16px "The Future Mono"'),
      }
    })
    expect(loaded).toEqual({ regular: true, bold: true, mono: true })
  })

  test('shows H1-H5 in The Future Bold and H6 in The Future Mono (brand file)', async ({
    page,
  }) => {
    await page.goto('/#/swatches')
    const h2 = page.getByTestId('preview-light-h2')
    const h6 = page.getByTestId('preview-light-h6')
    await expect(h2).toHaveCSS('font-family', /The Future/)
    await expect(h2).toHaveCSS('font-weight', '700')
    await expect(h2).toHaveCSS('font-size', '32px')
    await expect(h2).toHaveCSS('line-height', '40px')
    await expect(h6).toHaveCSS('font-family', /The Future Mono/)
    await expect(h6).toHaveCSS('font-size', '17px')
    await expect(h6).toHaveCSS('line-height', '22px')
  })

  test('type sizes switch between Desktop and Mobile', async ({ page }) => {
    const h1Size = () =>
      page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue(
          '--responsive-h1-font-size',
        ),
      )
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/#/swatches')
    expect(await h1Size()).toBe('36px')
    await page.setViewportSize({ width: 400, height: 800 })
    expect(await h1Size()).toBe('32px')
  })

  test('no console errors while loading themed pages', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await page.goto('/#/swatches')
    await page.goto('/')
    expect(errors).toEqual([])
  })
})
