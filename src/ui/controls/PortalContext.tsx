import { createContext, useContext } from 'react'

/**
 * Where dropdowns (Select) should open. Normally the page body. The styleguide sets it to
 * each themed box, so a dropdown inside the Dark box opens in Dark too.
 */
export const PortalContext = createContext<HTMLElement | null>(null)

export function usePortalContainer(): HTMLElement | undefined {
  return useContext(PortalContext) ?? undefined
}
