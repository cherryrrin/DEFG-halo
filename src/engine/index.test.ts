import { describe, expect, it } from 'vitest'
import { RECIPE_VERSION } from './index'

describe('engine', () => {
  it('reports the recipe version', () => {
    expect(RECIPE_VERSION).toBe(1)
  })
})
