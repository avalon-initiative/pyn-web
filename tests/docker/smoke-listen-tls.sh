#!/usr/bin/env bash
# Runs the image with a mounted certificate. Usage: tests/docker/smoke-listen-tls.sh <image> <network>
set -euo pipefail

image=${1:?usage: smoke-listen-tls.sh <image> <network>}
network=${2:?usage: smoke-listen-tls.sh <image> <network>}
certs=$(mktemp -d)
port=8091
tls_port=8453
trap 'test $? -eq 0 || { docker ps -a; docker logs listen-tls || true; ls -ln "$certs"; docker run --rm -v "$certs:/c:ro" --entrypoint ls "$image" -ln /c; }; docker rm -f listen-tls >/dev/null 2>&1 || true' EXIT

openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost' \
  -keyout "$certs/tls.key" -out "$certs/tls.crt" 2>/dev/null
chmod 755 "$certs"
chmod 644 "$certs"/*

run() {
  docker rm -f listen-tls >/dev/null 2>&1 || true
  docker run -d --name listen-tls --network "$network" --read-only --tmpfs /tmp --tmpfs /etc/nginx/conf.d:uid=101,gid=101 \
    --cap-drop ALL -e PYN_API_URL=http://pyn-core:8080 -v "$certs:/etc/pyn/tls:ro" \
    -p "$port:8080" -p "$tls_port:8443" "$@" "$image" >/dev/null
  local ready=
  for _ in $(seq 20); do
    curl -fs "http://127.0.0.1:$port/nginx-health" >/dev/null && ready=1 && break
    sleep 1
  done
  test -n "$ready"
}

run -e PYN_TLS_CERT_FILE=/etc/pyn/tls/tls.crt -e PYN_TLS_KEY_FILE=/etc/pyn/tls/tls.key
tls=(--cacert "$certs/tls.crt" --resolve "localhost:$tls_port:127.0.0.1")
test "$(curl -s "${tls[@]}" -o /dev/null -w '%{http_code}' "https://localhost:$tls_port/nginx-health")" = 200
test "$(curl -s "${tls[@]}" -o /dev/null -w '%{http_code}' "https://localhost:$tls_port/")" = 200
curl -fsS "${tls[@]}" -D - -o /dev/null "https://localhost:$tls_port/" | grep -qi '^strict-transport-security'
curl -fsS "${tls[@]}" --tlsv1.3 -o /dev/null "https://localhost:$tls_port/"
if curl -s "${tls[@]}" --tls-max 1.2 -o /dev/null "https://localhost:$tls_port/"; then
  echo 'TLS 1.2 was accepted' >&2
  exit 1
fi
# plain 8080 is unchanged
test "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port/")" = 200

# without a certificate nothing listens on 8443
run
if curl -s "${tls[@]}" -o /dev/null "https://localhost:$tls_port/nginx-health"; then
  echo 'TLS served without a certificate' >&2
  exit 1
fi

# an unreadable key stops the container
docker rm -f listen-tls >/dev/null
if timeout 30 docker run --name listen-tls --network "$network" -v "$certs:/etc/pyn/tls:ro" -e PYN_API_URL=http://pyn-core:8080 \
  -e PYN_TLS_CERT_FILE=/etc/pyn/tls/tls.crt -e PYN_TLS_KEY_FILE=/etc/pyn/tls/missing.key "$image"; then
  echo 'the container started without its key' >&2
  exit 1
fi
grep -q 'cannot read PYN_TLS_KEY_FILE' <<<"$(docker logs listen-tls 2>&1)"
