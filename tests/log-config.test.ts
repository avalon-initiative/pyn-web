import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const root = join(__dirname, '..')
const script = join(root, 'docker', 'entrypoint', '26-pyn-web-log.sh')
const conf = readFileSync(join(root, 'docker', 'nginx', 'default.conf.template'), 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'pyn-log-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function run(format?: string) {
  const out = join(dir, 'pyn-log.inc')
  const env = { PATH: process.env.PATH ?? '', PYN_LOG_OUT: out }
  const r = spawnSync('sh', [script], {
    env: format === undefined ? env : { ...env, PYN_LOG_FORMAT: format },
    encoding: 'utf8',
  })
  const lines = readFileSync(out, 'utf8')
    .split('\n')
    .filter((l) => l && !l.startsWith('#'))
  return { status: r.status, stderr: r.stderr, lines }
}

describe('the access log settings', () => {
  it('writes the access log without queries for text, blank and unset', () => {
    for (const v of [undefined, '', 'text', 'TEXT']) {
      expect(run(v)).toEqual({
        status: 0,
        stderr: '',
        lines: [
          'access_log /var/log/nginx/access.log pyn_text;',
          'error_log /tmp/pyn-error.pipe notice;',
        ],
      })
    }
  })

  it('writes the JSON log and only critical error lines for json', () => {
    for (const v of ['json', 'JSON']) {
      expect(run(v).lines).toEqual([
        'access_log /var/log/nginx/access.log pyn_json if=$pyn_logged;',
        'error_log /tmp/pyn-error.pipe crit;',
      ])
    }
  })

  it('keeps the query, referrer and user name out of the text log', () => {
    const format = /log_format pyn_text[^;]*;/.exec(conf)![0]
    expect(format).not.toMatch(
      /\$(request\b|request_uri|args|query_string|http_referer|remote_user|uri)/,
    )
  })

  it('warns and stays on text for an unknown value', () => {
    const r = run('json; access_log off')
    expect(r.status).toBe(0)
    expect(r.stderr).toContain('PYN_LOG_FORMAT')
    expect(r.lines[0]).toBe('access_log /var/log/nginx/access.log pyn_text;')
  })

  it('logs no path, query, address or client header', () => {
    const format = /log_format pyn_json[^;]*;/.exec(conf)![0]
    expect([...format.matchAll(/\$\w+/g)].map((m) => m[0])).toEqual([
      '$time_iso8601',
      '$pyn_request_id',
      '$request_method',
      '$pyn_route',
      '$pyn_status',
      '$pyn_latency_ms',
      '$body_bytes_sent',
    ])
    expect(format).toContain('escape=json')
  })

  it('cuts the referrer and every query from nginx error lines', () => {
    const redact = readFileSync(join(root, 'docker/entrypoint/27-pyn-web-log-redact.sh'), 'utf8')
    const program = /awk '(.*)' \|\|/.exec(redact)![1]
    const line =
      '[error] request: "GET /a?t=s1 HTTP/1.1", upstream: "http://api/a%3ft=s2", host: "h", referrer: "http://h/a b?t=s3"\n'
    const r = spawnSync('awk', [program], { input: line, encoding: 'utf8' })
    expect(r.stdout).toBe(
      '[error] request: "GET /a?- HTTP/1.1", upstream: "http://api/a?-", host: "h"\n',
    )
  })

  it('passes the checked request id on every proxied path', () => {
    const passes = conf.match(/proxy_pass /g)!
    expect(conf.match(/proxy_set_header X-Request-Id \$pyn_request_id;/g)).toHaveLength(
      passes.length,
    )
  })
})
