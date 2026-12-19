import { create } from 'zustand'

// PLACEHOLDER state for the scaffold: one slider. In build step 4 this becomes the
// store that holds the whole recipe.
interface HaloState {
  speed: number
  setSpeed: (speed: number) => void
}

export const useHaloStore = create<HaloState>((set) => ({
  speed: 1,
  setSpeed: (speed) => set({ speed }),
}))
