import { useRef, useState } from 'react'
import {
  exportSize,
  IMAGE_SIZES,
  MAX_EXPORT_SIDE,
  recordLoopWebm,
  renderPng,
  TILE_SIDE,
  VIDEO_SIZES,
} from '../engine/export'
import { parseRecipe, serializeRecipe } from '../engine/recipe'
import { buildRecipeLink } from '../engine/share'
import { Advanced } from './Advanced'
import { Button, Section, Select } from './controls'
import { useLayout } from './layout'
import { canvasBaseHex, useHaloStore } from './store'

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

const fileStem = (seed: number, preset: string) => `halo-${preset}-seed${seed}`

/** Everything that gets the picture out of Halo: PNG, looping WebM, recipe file, link. */
export function ExportSection() {
  const recipe = useHaloStore((s) => s.recipe)
  const layout = useLayout()
  const notice = useHaloStore((s) => s.notice)
  const { setNotice, loadRecipe } = useHaloStore.getState()
  const [imageSide, setImageSide] = useState(String(IMAGE_SIZES[1]))
  const [videoSide, setVideoSide] = useState(String(VIDEO_SIZES[1]))
  const [busy, setBusy] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const sizeLabel = (side: number) => {
    const { width, height } = exportSize(recipe.canvas, side)
    const tiled = Math.max(width, height) > TILE_SIDE ? ', drawn in tiles' : ''
    return `${width} × ${height}${tiled}`
  }

  const run = async (what: string, job: () => Promise<void>) => {
    setBusy(what)
    setNotice(null)
    try {
      await job()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Something went wrong.')
    } finally {
      setBusy(null)
    }
  }

  const stem = () => fileStem(recipe.seed, recipe.canvas.preset)

  const savePng = () =>
    run('png', async () => {
      const { width, height } = exportSize(recipe.canvas, Number(imageSide))
      const blob = await renderPng(recipe, canvasBaseHex(recipe), width, height, {
        onProgress: (done, total) =>
          total > 1 && setNotice(`Drawing tile ${done} of ${total}…`),
      })
      download(blob, `${stem()}-${width}x${height}.png`)
      setNotice(`Saved a ${width} × ${height} PNG.`)
    })

  const saveWebm = () =>
    run('webm', async () => {
      const { width, height } = exportSize(recipe.canvas, Number(videoSide))
      const blob = await recordLoopWebm(recipe, canvasBaseHex(recipe), width, height, {
        onProgress: (f) => setNotice(`Recording the loop… ${Math.round(f * 100)}%`),
      })
      download(blob, `${stem()}-${recipe.motion.mode}-${recipe.motion.duration}s.webm`)
      setNotice(`Saved a ${recipe.motion.duration}-second looping WebM.`)
    })

  const saveRecipe = () => {
    download(
      new Blob([serializeRecipe(recipe)], { type: 'application/json' }),
      `${stem()}.json`,
    )
    setNotice('Saved the recipe file.')
  }

  const openRecipe = async (file: File | undefined) => {
    if (!file) return
    try {
      loadRecipe(parseRecipe(await file.text()))
      setNotice(`Opened ${file.name}.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "That file can't be opened.")
    }
  }

  const copyLink = async () => {
    const url = buildRecipeLink(window.location.href, recipe)
    // Put it in the address bar too, so a reload brings the same picture back.
    history.replaceState(null, '', url)
    setLink(url)
    try {
      await navigator.clipboard.writeText(url)
      setNotice('Link copied. It holds the whole recipe.')
    } catch {
      setNotice('Could not copy automatically. Copy the link below.')
    }
  }

  return (
    <Section title="Export">
      <Button variant="primary" disabled={busy !== null} onClick={savePng}>
        {busy === 'png' ? 'Drawing…' : 'Download PNG'}
      </Button>
      <Button
        disabled={busy !== null || recipe.motion.mode === 'still'}
        onClick={saveWebm}
      >
        {busy === 'webm' ? 'Recording…' : 'Record looping WebM'}
      </Button>
      {recipe.motion.mode === 'still' && (
        <p className="halo-note">
          Pick Breathe or Drift in{' '}
          {layout === 'mobile' ? 'the Motion tab' : 'the Motion section'} to record a
          loop.
        </p>
      )}
      <Button onClick={copyLink}>Copy shareable link</Button>
      {link && (
        <input
          className="halo-link"
          readOnly
          value={link}
          aria-label="Shareable link"
          onFocus={(event) => event.target.select()}
        />
      )}
      <Advanced id="export">
        <Select
          label="Image size (long side)"
          value={imageSide}
          onChange={setImageSide}
          options={IMAGE_SIZES.filter((s) => s <= MAX_EXPORT_SIDE).map((s) => ({
            value: String(s),
            label: sizeLabel(s),
          }))}
        />
        <Select
          label="Video size (long side)"
          value={videoSide}
          onChange={setVideoSide}
          options={VIDEO_SIZES.map((s) => ({ value: String(s), label: sizeLabel(s) }))}
        />
        <div className="halo-row">
          <Button onClick={saveRecipe}>Download recipe</Button>
          <Button onClick={() => fileInput.current?.click()}>Open recipe</Button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label="Recipe file"
          onChange={(event) => {
            void openRecipe(event.target.files?.[0])
            event.target.value = ''
          }}
        />
      </Advanced>
      {notice && (
        <p className="halo-note" role="status" data-testid="halo-notice">
          {notice}
        </p>
      )}
    </Section>
  )
}
