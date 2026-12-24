#!/usr/bin/env bash
# Runs the image with JSON and then text logs against the stub API. Usage: tests/docker/smoke-logs.sh <image> <network>
set -euo pipefail

image=${1:?usage: smoke-logs.sh <image> <network>}
network=${2:?usage: smoke-logs.sh <image> <network>}
port=8092
url=http://127.0.0.1:$port
trap 'test $? -eq 0 || { docker logs json-logs; docker logs text-logs; } || true; docker rm -f json-logs text-logs >/dev/null 2>&1 || true' EXIT

docker run -d --name json-logs --network "$network" --read-only --tmpfs /tmp --tmpfs /etc/nginx/conf.d:uid=101,gid=101 \
  --cap-drop ALL -e PYN_API_URL=http://pyn-core:8080 -e PYN_LOG_FORMAT=json -p "$port:8080" "$image" >/dev/null
ready=
for _ in $(seq 20); do
  curl -fs "$url/nginx-health" >/dev/null && ready=1 && break
  sleep 1
done
test -n "$ready"

sent() { curl -sS "$@" | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["request_id"])'; }

# a well formed id reaches the API as sent; anything else is replaced
test "$(sent -H 'X-Request-Id: smoke-id-1' "$url/v1/a?token=smoke-secret")" = smoke-id-1
test "$(sent -H 'X-Request-Id: q"u\o' "$url/v1/b")" = 'q"u\o'
for bad in 'two words' "$(printf 'a%.0s' $(seq 129))" $'caf\xc3\xa9' $'tab\there'; do
  sent -H "X-Request-Id: $bad" "$url/v1/c" | grep -qE '^[0-9a-f]{32}$'
done
sent "$url/v1/d" | grep -qE '^[0-9a-f]{32}$'
curl -sS -o /dev/null -H 'Referer: http://x/?token=smoke-secret' -A smoke-agent "$url/some/smoke-path?token=smoke-secret"
curl -sS -o /dev/null "$url/healthz"
# HTTP/0.9 has the status 009
python3 -I -c "import socket; s = socket.create_connection(('127.0.0.1', $port)); s.sendall(b'GET /old\r\n'); s.recv(100)"

sleep 1
docker logs json-logs 2>/dev/null | grep '^{' | python3 -I -c '
import json, sys
lines = [json.loads(line) for line in sys.stdin]
fields = {"timestamp", "level", "target", "message", "request_id", "method", "route", "status", "latency_ms", "response_bytes"}
assert all(set(line) == fields for line in lines), lines
assert [line["route"] for line in lines] == ["/v1/"] * 7 + ["/", "/"], lines
assert lines[0]["request_id"] == "smoke-id-1" and lines[1]["request_id"] == "q\"u\\o", lines
assert lines[0]["status"] == 404 and isinstance(lines[0]["latency_ms"], int), lines
'
logs=$(docker logs json-logs 2>&1)
if grep -qE 'smoke-secret|smoke-path|smoke-agent|127\.0\.0\.1' <<<"$logs"; then
  echo 'the log holds a path, query, header or address' >&2
  exit 1
fi

# text: no query, referrer or user name, in access or error lines; nothing listens on port 9, so /v1 logs an error
docker rm -f json-logs >/dev/null
docker run -d --name text-logs --network "$network" --read-only --tmpfs /tmp --tmpfs /etc/nginx/conf.d:uid=101,gid=101 \
  --cap-drop ALL -e PYN_API_URL=http://pyn-core:9 -p "$port:8080" "$image" >/dev/null
ready=
for _ in $(seq 20); do
  curl -fs "$url/nginx-health" >/dev/null && ready=1 && break
  sleep 1
done
test -n "$ready"

referer="http://x/reset-password?token=smoke-secret"
for path in 'reset-password?token=' 'verify-email?token=' '?invite=' 'assets/missing.js?v=' 'v1/oidc/callback?state=s&code='; do
  curl -sS -o /dev/null -u smoke-secret: -H "Referer: $referer" "$url/${path}smoke-secret"
done
curl -sS -o /dev/null -H 'Referer: http://x/a", b?token=smoke-secret' "$url/v1/e?q=a\"smoke-secret"

curl -sS -o /dev/null "$url/reset-password%3Ftoken=smoke-secret"
curl -sS -o /dev/null "$url/v1/f%3ftoken=smoke-secret"
# a byte that is not UTF-8, in the query and the referrer of a line that is logged as an error
python3 -I -c "import socket; s = socket.create_connection(('127.0.0.1', $port)); s.sendall(b'GET /v1/raw?q=\\xffsmoke-secret HTTP/1.0\\r\\nReferer: http://x/\\xff?token=smoke-secret\\r\\n\\r\\n'); s.recv(100)"

sleep 1
logs=$(docker logs text-logs 2>&1)
grep -q '"GET /reset-password HTTP/1.1" 200 ' <<<"$logs"
grep -q '"GET /v1/oidc/callback HTTP/1.1" 502 ' <<<"$logs"
grep -q '\[error\].*request: "GET /v1/oidc/callback?- HTTP/1.1", upstream: "[^ ]*?-", host: ' <<<"$logs"
grep -q '"GET /reset-password HTTP/1.1" 200 [0-9]* "-" "curl' <<<"$logs"
grep -q 'request: "GET /v1/raw?- HTTP/1.0"' <<<"$logs"
if LC_ALL=C grep -qaE 'smoke-secret|referrer:' <<<"$logs"; then
  echo 'the text log holds a query, referrer or user name' >&2
  exit 1
fi

# the filter killed: it is started again, and nginx still reloads and quits
docker exec text-logs pkill -9 awk
sleep 3
curl -sS -o /dev/null "$url/v1/after-kill?token=smoke-secret"
timeout 20 docker exec text-logs nginx -s reload
sleep 2
curl -sS -o /dev/null "$url/v1/after-reload?token=smoke-secret"
sleep 1
logs=$(docker logs text-logs 2>&1)
grep -q '\[error\].*request: "GET /v1/after-kill?- ' <<<"$logs"
grep -q '\[error\].*request: "GET /v1/after-reload?- ' <<<"$logs"
if LC_ALL=C grep -qa 'smoke-secret' <<<"$logs"; then
  echo 'the restarted filter let a query through' >&2
  exit 1
fi
docker exec text-logs nginx -s quit
test "$(timeout 20 docker wait text-logs)" = 0
