#!/usr/bin/env bash
# Runs the image with JSON logs against the stub API. Usage: tests/docker/smoke-logs.sh <image> <network>
set -euo pipefail

image=${1:?usage: smoke-logs.sh <image> <network>}
network=${2:?usage: smoke-logs.sh <image> <network>}
port=8092
url=http://127.0.0.1:$port
trap 'test $? -eq 0 || docker logs json-logs || true; docker rm -f json-logs >/dev/null 2>&1 || true' EXIT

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
