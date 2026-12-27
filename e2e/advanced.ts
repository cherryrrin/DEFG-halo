import type { Page } from '@playwright/test'

/** Start the next page load with every section's "Advanced" part open. */
export async function openAllAdvanced(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'halo-advanced-open',
      JSON.stringify({
        colors: true,
        shapes: true,
        softness: true,
        light: true,
        grain: true,
        motion: true,
        export: true,
      }),
    )
  })
}
