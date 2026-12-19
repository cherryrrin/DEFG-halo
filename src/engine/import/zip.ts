import JSZip from 'jszip'

export interface InputFile {
  name: string
  bytes: Uint8Array
}

const MAX_ENTRIES = 500
const MAX_BYTES = 50 * 1024 * 1024

/**
 * Open a .zip (in memory, in the browser) and return the files inside it that we can read.
 * Zips inside zips are opened too. The name of each file starts with its zip's name, so
 * "Brand.zip" holding "Mode 1.tokens.json" gives "Brand/Mode 1.tokens.json".
 */
export async function unzipInput(file: InputFile, depth = 0): Promise<InputFile[]> {
  if (depth > 2) return []
  const zip = await JSZip.loadAsync(file.bytes)
  const stem = file.name.replace(/\.zip$/i, '')
  const out: InputFile[] = []
  let total = 0
  const entries = Object.values(zip.files).filter(
    (e) => !e.dir && !e.name.startsWith('__MACOSX') && !/(^|\/)\.[^/]*$/.test(e.name),
  )
  if (entries.length > MAX_ENTRIES) {
    throw new Error(`${file.name} has too many files in it (${entries.length}).`)
  }
  for (const entry of entries) {
    if (!/\.(json|css|svg|zip|png|jpe?g|webp)$/i.test(entry.name)) continue
    const bytes = await entry.async('uint8array')
    total += bytes.length
    if (total > MAX_BYTES) throw new Error(`${file.name} is too big to read here.`)
    const input = { name: `${stem}/${entry.name}`, bytes }
    if (/\.zip$/i.test(entry.name)) out.push(...(await unzipInput(input, depth + 1)))
    else out.push(input)
  }
  return out
}
