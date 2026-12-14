import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const conf = readFileSync(join(__dirname, '..', 'docker', 'nginx', 'default.conf.template'), 'utf8')
const block = (head: string) => {
  const start = conf.indexOf(head)
  expect(start).toBeGreaterThan(-1)
  return conf.slice(start, conf.indexOf('\n    }\n', start))
}

describe('the sign-in pictures folder in the nginx template', () => {
  it('lists one folder as JSON, without a path to anything else', () => {
    const list = block('location = /sign-in-pictures/ {')
    expect(list).toContain('alias /usr/share/pyn/sign-in-pictures/;')
    expect(list).toContain('autoindex_format json;')
    expect(list).toContain('Cache-Control "no-cache"')
  })

  it('serves only the four image types, never a dot file', () => {
    const pic = block('location ~* "^/sign-in-pictures/')
    const re = new RegExp(/"(\^\/sign-in-pictures\/[^"]+)"/.exec(pic)![1], 'i')
    for (const ok of [
      '/sign-in-pictures/a.svg',
      '/sign-in-pictures/a.dark.PNG',
      '/sign-in-pictures/b.jpeg',
      '/sign-in-pictures/c.webp',
    ])
      expect(re.test(ok)).toBe(true)
    for (const bad of [
      '/sign-in-pictures/.a.svg',
      '/sign-in-pictures/a.txt',
      '/sign-in-pictures/a.html',
      '/sign-in-pictures/a.svg/b',
      '/sign-in-pictures/sub/a.svg',
      '/sign-in-pictures/../index.html',
      '/sign-in-pictures/a.gif',
    ])
      expect(re.test(bad)).toBe(false)
    expect(conf).toMatch(/location \/sign-in-pictures\/ \{\s+return 404;/)
  })

  it('serves with its own policy, nosniff, a short cache and no link out of the folder', () => {
    const pic = block('location ~* "^/sign-in-pictures/')
    expect(pic).toContain('disable_symlinks if_not_owner;')
    expect(pic).toContain('X-Content-Type-Options "nosniff"')
    expect(pic).toContain(
      `Content-Security-Policy "default-src 'none'; style-src 'unsafe-inline'; sandbox"`,
    )
    expect(pic).toContain('Cache-Control "public, max-age=60"')
    expect(pic).not.toContain('snippets/security-headers.conf')
  })
})
