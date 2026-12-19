import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { parseRecipe, serializeRecipe, type Recipe } from './recipe'

// The shareable link keeps the whole recipe in the URL hash (#r=...), so nothing is
// uploaded anywhere and the link restores the exact picture. The recipe is deflated and
// base64url-encoded to keep the link short.

const KEY = 'r='
const MAX_TOKEN_LENGTH = 20000

export class ShareError extends Error {}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(token: string): Uint8Array {
  const base64 = token.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

export function encodeRecipe(recipe: Recipe): string {
  const compact = JSON.stringify(JSON.parse(serializeRecipe(recipe)))
  return toBase64Url(deflateSync(strToU8(compact), { level: 9 }))
}

export function decodeRecipe(token: string): Recipe {
  if (token.length > MAX_TOKEN_LENGTH || !/^[A-Za-z0-9_-]+$/.test(token)) {
    throw new ShareError("The recipe in this link can't be read.")
  }
  try {
    return parseRecipe(strFromU8(inflateSync(fromBase64Url(token))))
  } catch {
    throw new ShareError("The recipe in this link can't be read. It may be cut off.")
  }
}

/** The address to share: this page with the recipe in the hash. */
export function buildRecipeLink(pageUrl: string, recipe: Recipe): string {
  const url = new URL(pageUrl)
  url.search = ''
  url.hash = KEY + encodeRecipe(recipe)
  return url.toString()
}

/** The recipe in a page hash like "#r=...", or null if the hash has none. */
export function readRecipeFromHash(hash: string): Recipe | null {
  const text = hash.replace(/^#/, '')
  if (!text.startsWith(KEY)) return null
  return decodeRecipe(text.slice(KEY.length))
}
