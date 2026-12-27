import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

const SHOT_DIR = process.env.HALO_SHOT_DIR

const MODES = [
  { mode: 'light', page: 'rgb(255, 255, 255)', ink: 'rgb(0, 0, 0)' },
  { mode: 'dark', page: 'rgb(0, 0, 0)', ink: 'rgb(255, 255, 255)' },
] as const

async function scope(page: Page, mode: string): Promise<Locator> {
  return page.getByTestId(`sg-${mode}`)
}

test.describe('styleguide', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 1000 })
    await page.goto('/#/styleguide')
    await expect(page.getByTestId('styleguide')).toBeVisible()
  })

  test('shows both modes side by side, using the Mapped tokens', async ({ page }) => {
    for (const { mode, page: pageColor, ink } of MODES) {
      const box = await scope(page, mode)
      await expect(box).toHaveCSS('background-color', pageColor)
      await expect(box.getByRole('heading', { level: 2, name: /Light|Dark/ })).toHaveCSS(
        'color',
        ink,
      )
    }
    if (SHOT_DIR)
      await page.screenshot({ path: `${SHOT_DIR}/halo-styleguide.png`, fullPage: true })
  })

  for (const { mode, page: pageColor } of MODES) {
    test.describe(`${mode} controls`, () => {
      test('Slider moves with the keyboard and can be disabled', async ({ page }) => {
        const box = await scope(page, mode)
        const slider = box.getByRole('slider', { name: 'Amount', exact: true })
        await slider.focus()
        await slider.press('Home')
        await expect(slider).toHaveAttribute('aria-valuenow', '0')
        await slider.press('End')
        await expect(slider).toHaveAttribute('aria-valuenow', '100')
        await expect(
          box.getByRole('slider', { name: 'Amount (disabled)' }),
        ).toHaveAttribute('data-disabled', '')
      })

      test('Toggle switches and respects disabled', async ({ page }) => {
        const box = await scope(page, mode)
        const toggle = box.getByRole('switch', { name: 'Enabled' })
        await expect(toggle).toBeChecked()
        await toggle.click()
        await expect(toggle).not.toBeChecked()
        await expect(box.getByRole('switch', { name: 'Disabled' })).toBeDisabled()
      })

      test('Select opens inside its own mode and picks an option', async ({ page }) => {
        const box = await scope(page, mode)
        await box.getByRole('combobox', { name: 'Palette', exact: true }).click()
        const list = page.getByRole('listbox')
        await expect(list).toBeVisible()
        // The dropdown is in this box's mode, not the page's.
        await expect(list).toHaveCSS('background-color', pageColor)
        await list.getByRole('option', { name: 'Cool' }).click()
        await expect(
          box.getByRole('combobox', { name: 'Palette', exact: true }),
        ).toContainText('Cool')
        await expect(
          box.getByRole('combobox', { name: 'Palette (disabled)' }),
        ).toBeDisabled()
      })

      test('Section folds and unfolds', async ({ page }) => {
        const box = await scope(page, mode)
        const folded = box.getByRole('button', { name: 'Collapsed section' })
        await expect(box.getByText('You opened it.')).toBeHidden()
        await folded.click()
        await expect(box.getByText('You opened it.')).toBeVisible()
        const open = box.getByRole('button', { name: 'Slider', exact: true })
        await open.click()
        await expect(
          box.getByRole('slider', { name: 'Amount', exact: true }),
        ).toBeHidden()
      })

      test('ColorPicker opens from its swatch, takes hex and RGB, and refuses anything else', async ({
        page,
      }) => {
        const box = await scope(page, mode)
        const swatch = box.getByRole('button', { name: /^Accent, #/ })
        // The boxes live inside the picker, not on the page.
        await expect(box.getByLabel('Accent hex')).toHaveCount(0)
        await swatch.click()
        const hex = box.getByLabel('Accent hex')
        const red = box.getByLabel('Accent red')
        const chooseFormat = async (name: string) => {
          const format = box.getByRole('combobox', { name: 'Accent format' })
          await format.click()
          await page.getByRole('option', { name }).click()
          // The dropdown hands focus back to itself when it closes; wait for that.
          await expect(format).toBeFocused()
        }

        await hex.fill('#3182F6')
        await chooseFormat('RGB')
        await expect(red).toHaveValue('49')
        await expect(box.getByLabel('Accent green')).toHaveValue('130')
        await expect(box.getByLabel('Accent blue')).toHaveValue('246')
        await expect(swatch).toHaveAttribute('aria-label', /#3182F6/)

        await red.fill('255')
        await chooseFormat('Hex')
        await expect(hex).toHaveValue('#FF82F6')

        // CMYK is not a thing here.
        await hex.fill('cmyk(0,100,100,0)')
        await expect(hex).toHaveAttribute('aria-invalid', 'true')
        await expect(box.getByRole('alert')).toContainText('hex')
        await expect(swatch).toHaveAttribute('aria-label', /#FF82F6/) // unchanged

        // Leaving the box puts the real value back.
        await hex.blur()
        await expect(hex).toHaveValue('#FF82F6')
        await expect(box.getByRole('alert')).toHaveCount(0)

        // The square and the hue strip change the color too.
        const square = box.getByRole('application', { name: /saturation and brightness/ })
        await square.scrollIntoViewIfNeeded()
        await page.waitForTimeout(150)
        const area = (await square.boundingBox())!
        await page.mouse.click(area.x + area.width * 0.9, area.y + area.height * 0.1)
        await expect(hex).toHaveValue(/^#[0-9A-F]{6}$/)
        await box.getByLabel('Accent hue').fill('240')
        await chooseFormat('RGB')
        await expect(box.getByLabel('Accent blue')).toHaveValue(/^2[3-5]\d$/)
        await page.keyboard.press('Escape')
        await expect(box.getByLabel('Accent hex')).toHaveCount(0)
        await expect(
          box.getByRole('button', { name: /^Accent \(disabled\), #/ }),
        ).toBeDisabled()
      })
    })
  }

  test('Light and Dark controls are painted differently', async ({ page }) => {
    const color = (mode: string) =>
      scope(page, mode).then((box) =>
        box.getByRole('button', { name: 'Secondary' }).evaluate((el) => {
          const style = getComputedStyle(el)
          return `${style.backgroundColor}|${style.color}`
        }),
      )
    expect(await color('light')).toBe('rgb(255, 255, 255)|rgb(28, 28, 30)')
    expect(await color('dark')).toBe('rgb(0, 0, 0)|rgb(249, 250, 251)')
  })

  test('has no console errors', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await page.reload()
    await expect(page.getByTestId('styleguide')).toBeVisible()
    expect(errors).toEqual([])
  })
})
