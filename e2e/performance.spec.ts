/* eslint-disable @typescript-eslint/no-explicit-any -- the test pokes the dev-only window.haloStore */
import { expect, test, type Page } from '@playwright/test'

const canvas = (page: Page) => page.getByTestId('halo-canvas')
const draws = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { haloDebug: { draws: number } }).haloDebug.draws,
  )
const setMotion = (page: Page, mode: string) =>
  page.evaluate((m) => {
    const store = (window as unknown as { haloStore: any }).haloStore
    const r = store.getState().recipe
    store.getState().update((x: any) => ({ ...x, motion: { ...r.motion, mode: m } }))
  }, mode)

test('a phone draws the idle preview smaller than the artboard; a desktop does not', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.waitForTimeout(500)
  const phone = Number(await canvas(page).getAttribute('data-render-scale'))
  expect(phone).toBeLessThan(1)
  expect(phone).toBeGreaterThanOrEqual(0.3)
  // The picture's shape on screen does not depend on how finely it is drawn.
  const box = (await canvas(page).boundingBox())!
  expect(box.width / box.height).toBeCloseTo(16 / 9, 1)

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(500)
  expect(Number(await canvas(page).getAttribute('data-render-scale'))).toBe(1)
})

test('a phone starts with one halo layer fewer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const layers = await page.evaluate(
    () => (window as unknown as { haloStore: any }).haloStore.getState().recipe.layers,
  )
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/?again')
  const desktop = await page.evaluate(
    () => (window as unknown as { haloStore: any }).haloStore.getState().recipe.layers,
  )
  expect(layers).toBe(desktop - 1)
})

test('drawing stops while the tab is hidden and resumes when it is back', async ({
  page,
}) => {
  await page.goto('/')
  await setMotion(page, 'breathe')
  await page.evaluate(() => (window as any).haloStore.getState().setPlaying(true))
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForTimeout(100)
  const before = await draws(page)
  await page.waitForTimeout(400)
  expect(await draws(page)).toBe(before)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForTimeout(300)
  expect(await draws(page)).toBeGreaterThan(before)
})

test('the picture comes back after the graphics context is lost', async ({ page }) => {
  await page.goto('/')
  await page.waitForTimeout(300)
  const lost = await page.evaluate(async () => {
    const c = document.querySelector('[data-testid="halo-canvas"]') as HTMLCanvasElement
    const gl = c.getContext('webgl2')!
    const ext = gl.getExtension('WEBGL_lose_context')
    if (!ext) return false
    ext.loseContext()
    await new Promise((r) => setTimeout(r, 150))
    ext.restoreContext()
    await new Promise((r) => setTimeout(r, 400))
    return true
  })
  test.skip(!lost, 'this browser cannot simulate a lost context')
  const before = await draws(page)
  await page.evaluate(() => {
    const s = (window as any).haloStore
    s.getState().update((x: any) => ({ ...x, seed: 4242 }))
  })
  await page.waitForTimeout(300)
  expect(await draws(page)).toBeGreaterThan(before)
  const nonBlank = await page.evaluate(() => {
    const c = document.querySelector('[data-testid="halo-canvas"]') as HTMLCanvasElement
    const t = document.createElement('canvas')
    t.width = 8
    t.height = 8
    const x = t.getContext('2d')!
    x.drawImage(c, 0, 0, 8, 8)
    return x.getImageData(0, 0, 8, 8).data.some((v, i) => i % 4 !== 3 && v > 0)
  })
  expect(nonBlank).toBe(true)
})

test('reduced motion starts paused, and Play starts it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  expect(await page.evaluate(() => (window as any).haloStore.getState().playing)).toBe(
    false,
  )
  await setMotion(page, 'breathe')
  const before = await draws(page)
  await page.waitForTimeout(400)
  expect(await draws(page)).toBe(before)
  await page.evaluate(() => (window as any).haloStore.getState().setPlaying(true))
  await page.waitForTimeout(400)
  expect(await draws(page)).toBeGreaterThan(before + 3)
})
