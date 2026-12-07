import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const root = join(__dirname, '..')
const script = join(root, 'docker', 'entrypoint', '23-pyn-web-upstream-tls.sh')
const dir = mkdtempSync(join(tmpdir(), 'pyn-upstream-tls-'))
const ca = join(dir, 'private ca.pem')
writeFileSync(ca, 'pem')
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function run(env: Record<string, string>) {
  const out = join(dir, 'pyn-upstream-tls.inc')
  rmSync(out, { force: true })
  const r = spawnSync('sh', [script], {
    env: { PATH: process.env.PATH ?? '', PYN_UPSTREAM_TLS_OUT: out, ...env },
    encoding: 'utf8',
  })
  const conf = r.status === 0 ? readFileSync(out, 'utf8') : ''
  const directives = conf.split('\n').filter((l) => l && !l.startsWith('#'))
  return { status: r.status, stderr: r.stderr, directives }
}

const https = { PYN_API_URL: 'https://pyn.example.com' }
const strict = (file = '/etc/ssl/certs/ca-certificates.crt') => [
  'proxy_ssl_server_name on;',
  'proxy_ssl_protocols TLSv1.3;',
  'proxy_ssl_verify on;',
  'proxy_ssl_verify_depth 5;',
  `proxy_ssl_trusted_certificate "${file}";`,
]

describe('23-pyn-web-upstream-tls.sh', () => {
  it('verifies, sends SNI and requires TLS 1.3 by default', () => {
    for (const url of ['https://pyn.example.com', 'HTTPS://pyn.example.com:8443', '"https://a"']) {
      const r = run({ PYN_API_URL: url })
      expect(r.status).toBe(0)
      expect(r.stderr).toBe('')
      expect(r.directives).toEqual(strict())
    }
  })

  it('writes no directive for plain http, whatever the TLS settings say', () => {
    for (const url of ['http://pyn-core:7878', 'HTTP://pyn-core:7878']) {
      const r = run({ PYN_API_URL: url, PYN_API_CA_FILE: join(dir, 'missing.pem') })
      expect(r.status).toBe(0)
      expect(r.stderr).toBe('')
      expect(r.directives).toEqual([])
    }
  })

  it('trusts the CA file instead of the public authorities', () => {
    expect(run({ ...https, PYN_API_CA_FILE: ca }).directives).toEqual(strict(ca))
  })

  it('stops the start for a CA file it cannot use', () => {
    for (const bad of [
      join(dir, 'missing.pem'),
      dir,
      'ca.pem',
      `${ca}"; proxy_ssl_verify off; "`,
    ]) {
      const r = run({ ...https, PYN_API_CA_FILE: bad })
      expect(r.status).not.toBe(0)
      expect(r.stderr).toContain('PYN_API_CA_FILE')
    }
  })

  it('turns verification off only on request, keeping SNI and TLS 1.3', () => {
    for (const v of ['true', 'Yes', 'on', '1']) {
      const r = run({ ...https, PYN_API_ALLOW_UNVERIFIED: v })
      expect(r.status).toBe(0)
      expect(r.stderr).toContain('PYN_API_ALLOW_UNVERIFIED')
      expect(r.directives).toEqual([
        'proxy_ssl_server_name on;',
        'proxy_ssl_protocols TLSv1.3;',
        'proxy_ssl_verify off;',
      ])
    }
    for (const v of ['', 'false', 'OFF', 'no', '0']) {
      const r = run({ ...https, PYN_API_ALLOW_UNVERIFIED: v })
      expect(r.stderr).toBe('')
      expect(r.directives).toEqual(strict())
    }
  })

  it('allows TLS 1.2 only on request, still verifying', () => {
    const r = run({ ...https, PYN_API_ALLOW_TLS12: 'true' })
    expect(r.directives).toEqual(strict().map((l) => l.replace('TLSv1.3;', 'TLSv1.2 TLSv1.3;')))
  })

  it('warns and keeps the checks for an unknown opt-out value', () => {
    for (const name of ['PYN_API_ALLOW_UNVERIFIED', 'PYN_API_ALLOW_TLS12']) {
      const r = run({ ...https, [name]: 'maybe' })
      expect(r.status).toBe(0)
      expect(r.stderr).toContain(name)
      expect(r.directives).toEqual(strict())
    }
  })

  it('is copied into the image and required by the template', () => {
    const read = (...p: string[]) => readFileSync(join(root, ...p), 'utf8')
    expect(read('Dockerfile')).toContain('/docker-entrypoint.d/23-pyn-web-upstream-tls.sh')
    expect(read('docker', 'nginx', 'default.conf.template')).toContain(
      'include /etc/nginx/conf.d/pyn-upstream-tls.inc;',
    )
  })
})
