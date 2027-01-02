import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(__dirname, '..')
const snippet = readFileSync(join(root, 'docker', 'nginx', 'security-headers.conf'), 'utf8')
const doc = readFileSync(join(root, 'docs', 'headers.md'), 'utf8')
const fixed = [...snippet.matchAll(/^add_header (\S+) "([^"]*)" always;$/gm)].map((m) => [
  m[1],
  m[2],
])

describe('security headers', () => {
  it('sends the required set from the image', () => {
    expect(fixed.map(([name]) => name)).toEqual(
      expect.arrayContaining([
        'Content-Security-Policy',
        'X-Frame-Options',
        'X-Content-Type-Options',
        'Referrer-Policy',
        'Cross-Origin-Opener-Policy',
      ]),
    )
    expect(snippet).toMatch(/^add_header Strict-Transport-Security \$pyn_hsts always;$/m)
    const csp = Object.fromEntries(fixed)['Content-Security-Policy']
    for (const part of ["script-src 'self'", "object-src 'none'", "frame-ancestors 'none'"])
      expect(csp).toContain(part)
    expect(csp).not.toContain('unsafe-eval')
  })

  it('marks only files it finds under /assets/ as immutable', () => {
    const conf = readFileSync(join(root, 'docker', 'nginx', 'default.conf.template'), 'utf8')
    const lines = conf.split('\n').filter((l) => l.includes('immutable'))
    expect(lines.map((l) => l.trim())).toEqual([
      'add_header Cache-Control "public, max-age=31536000, immutable";',
    ])
  })

  it('documents every header the image sends with the same value', () => {
    for (const [name, value] of fixed) {
      expect(doc).toContain(`| \`${name}\``)
      expect(doc).toContain(`\`${value}\``)
    }
    expect(doc).toContain('`Strict-Transport-Security`')
  })
})
