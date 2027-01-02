#!/usr/bin/env bash
# Checks that a served app sends the required response headers (docs/headers.md) on its shell page.
# Usage: scripts/check-headers.sh <url> [curl args...]; HSTS is required when the URL is https.
set -euo pipefail

url=${1:?usage: check-headers.sh <url> [curl args...]}
shift
headers=$(curl -fsS -D - -o /dev/null "$@" "$url" | tr -d '\r')
fail=0
need() {
  grep -qiE "^$1" <<<"$headers" || { echo "check-headers: $url lacks $2" >&2; fail=1; }
}

need "content-security-policy: .*script-src 'self'" "a Content-Security-Policy with script-src 'self'"
need "content-security-policy: .*object-src 'none'" "object-src 'none' in the Content-Security-Policy"
need "content-security-policy: .*frame-ancestors 'none'" "frame-ancestors 'none' in the Content-Security-Policy"
need 'x-frame-options: deny' 'X-Frame-Options: DENY'
need 'x-content-type-options: nosniff' 'X-Content-Type-Options: nosniff'
need 'referrer-policy: ' 'a Referrer-Policy'
need 'cross-origin-opener-policy: same-origin' 'Cross-Origin-Opener-Policy: same-origin'
if [[ $url == https://* ]]; then
  need 'strict-transport-security: max-age=[1-9]' 'Strict-Transport-Security'
fi
exit "$fail"
