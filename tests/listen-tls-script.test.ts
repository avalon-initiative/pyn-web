import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const root = join(__dirname, '..')
const script = join(root, 'docker', 'entrypoint', '22-pyn-web-listen-tls.sh')
const dir = mkdtempSync(join(tmpdir(), 'pyn-listen-tls-'))
const cert = join(dir, 'tls.crt')
const key = join(dir, 'tls.key')
writeFileSync(cert, 'pem')
writeFileSync(key, 'pem')
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function run(env: Record<string, string>) {
  const out = join(dir, 'pyn-listen-tls.inc')
  rmSync(out, { force: true })
  const r = spawnSync('sh', [script], {
    env: { PATH: process.env.PATH ?? '', PYN_LISTEN_TLS_OUT: out, ...env },
    encoding: 'utf8',
  })
  const conf = r.status === 0 ? readFileSync(out, 'utf8') : ''
  const directives = conf.split('\n').filter((l) => l && !l.startsWith('#'))
  return { status: r.status, stderr: r.stderr, directives }
}

describe('22-pyn-web-listen-tls.sh', () => {
  it('adds no listener without a certificate', () => {
    for (const env of [
      {} as Record<string, string>,
      { PYN_TLS_CERT_FILE: '', PYN_TLS_KEY_FILE: '' },
    ]) {
      const r = run(env)
      expect(r.status).toBe(0)
      expect(r.directives).toEqual([])
    }
  })

  it('serves TLS 1.3 on 8443 from the mounted files', () => {
    const r = run({ PYN_TLS_CERT_FILE: cert, PYN_TLS_KEY_FILE: key })
    expect(r.status).toBe(0)
    expect(r.stderr).toBe('')
    expect(r.directives).toEqual([
      'listen 8443 ssl;',
      'listen [::]:8443 ssl;',
      'http2 on;',
      `ssl_certificate "${cert}";`,
      `ssl_certificate_key "${key}";`,
      'ssl_protocols TLSv1.3;',
    ])
  })

  it('stops the start when only one of the two is set', () => {
    for (const env of [{ PYN_TLS_CERT_FILE: cert }, { PYN_TLS_KEY_FILE: key }] as Record<
      string,
      string
    >[]) {
      const r = run(env)
      expect(r.status).toBe(1)
      expect(r.stderr).toContain('must be set together')
    }
  })

  it('stops the start for a file it cannot use', () => {
    for (const bad of [join(dir, 'missing.pem'), dir, 'relative.pem', `${cert}";`, `${dir}/$x`]) {
      expect(run({ PYN_TLS_CERT_FILE: bad, PYN_TLS_KEY_FILE: key }).status).toBe(1)
      expect(run({ PYN_TLS_CERT_FILE: cert, PYN_TLS_KEY_FILE: bad }).status).toBe(1)
    }
  })
})
