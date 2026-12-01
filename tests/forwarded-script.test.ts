import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const script = join(__dirname, '..', 'docker', 'entrypoint', '24-pyn-web-forwarded.sh')
const dir = mkdtempSync(join(tmpdir(), 'pyn-forwarded-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function run(env: Record<string, string>) {
  const out = join(dir, 'pyn-forwarded.conf')
  const r = spawnSync('sh', [script], {
    env: { PATH: process.env.PATH ?? '', PYN_FORWARDED_OUT: out, ...env },
    encoding: 'utf8',
  })
  return { status: r.status, stderr: r.stderr, conf: readFileSync(out, 'utf8') }
}

const edge = (conf: string) =>
  !conf.includes('$http_x_forwarded_') &&
  /map \$scheme \$pyn_proto \{\s+default \$scheme;\s+\}/.test(conf) &&
  /map \$http_host \$pyn_host \{\s+default \$http_host;\s+\}/.test(conf)

describe('24-pyn-web-forwarded.sh', () => {
  it('replaces the client headers by default and for false values', () => {
    for (const v of [undefined, '', 'false', 'OFF', 'no', '0']) {
      const r = run(v === undefined ? {} : { PYN_BEHIND_PROXY: v })
      expect(r.status).toBe(0)
      expect(r.stderr).toBe('')
      expect(edge(r.conf)).toBe(true)
    }
  })

  it('keeps the proxy values, falling back to the request, behind a proxy', () => {
    for (const v of ['true', 'Yes', 'on', '1']) {
      const r = run({ PYN_BEHIND_PROXY: v })
      expect(r.stderr).toBe('')
      expect(r.conf).toMatch(/default \$http_x_forwarded_proto;\s+""\s+\$scheme;/)
      expect(r.conf).toMatch(/default \$http_x_forwarded_host;\s+""\s+\$http_host;/)
    }
  })

  it('warns and stays in edge mode for an unknown value', () => {
    const r = run({ PYN_BEHIND_PROXY: 'maybe' })
    expect(r.status).toBe(0)
    expect(r.stderr).toContain('PYN_BEHIND_PROXY')
    expect(edge(r.conf)).toBe(true)
  })

  it('maps HSTS for https only, with the configured age', () => {
    const hsts = (conf: string) =>
      /map \$pyn_proto \$pyn_hsts \{\s+https\s+"max-age=(\d+)";\s+default "";\s+\}/.exec(conf)?.[1]
    for (const behind of ['false', 'true']) {
      expect(hsts(run({ PYN_BEHIND_PROXY: behind }).conf)).toBe('31536000')
      expect(hsts(run({ PYN_BEHIND_PROXY: behind, PYN_HSTS_MAX_AGE: '0' }).conf)).toBe('0')
    }
    for (const bad of ['1y', '-1', '1; includeSubDomains', '']) {
      const r = run({ PYN_HSTS_MAX_AGE: bad })
      expect(r.status).toBe(0)
      expect(hsts(r.conf)).toBe('31536000')
      if (bad) expect(r.stderr).toContain('PYN_HSTS_MAX_AGE')
    }
  })

  it('fails when the output cannot be written', () => {
    const r = spawnSync('sh', [script], {
      env: { PATH: process.env.PATH ?? '', PYN_FORWARDED_OUT: join(dir, 'no', 'such', 'f.conf') },
      encoding: 'utf8',
    })
    expect(r.status).not.toBe(0)
  })
})
