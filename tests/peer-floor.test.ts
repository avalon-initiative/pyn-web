import { describe, expect, it } from 'vitest'
import pkg from '../package.json'

describe('published package', () => {
  it('asks consumers for the pyn-common-ui the app is built against', () => {
    const name = '@avalon-initiative/pyn-common-ui'
    expect(pkg.peerDependencies[name]).toBe(pkg.devDependencies[name])
  })
})
