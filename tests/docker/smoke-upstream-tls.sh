#!/usr/bin/env bash
# Runs the image against TLS stubs of the API. Usage: tests/docker/smoke-upstream-tls.sh <image> <network>
set -euo pipefail

image=${1:?usage: smoke-upstream-tls.sh <image> <network>}
network=${2:?usage: smoke-upstream-tls.sh <image> <network>}
python=python:3.14-alpine3.24@sha256:5862d971d1f0ae26b258cefa4e893556b1d3aba81bd2ff30888704ad378bab67
here=$(cd "$(dirname "$0")" && pwd)
certs=$(mktemp -d)
port=8090
trap 'test $? -eq 0 || { docker ps -a; for c in tls-web tls-api tls-api12; do echo "== $c"; docker logs "$c" || true; done; }' EXIT

# A private authority and a leaf for the names tls-api and tls-api12.
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj '/CN=smoke authority' \
  -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign' \
  -keyout "$certs/ca.key" -out "$certs/ca.pem" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -subj '/CN=tls-api' -keyout "$certs/api.key" -out "$certs/api.csr" 2>/dev/null
printf 'subjectAltName=DNS:tls-api,DNS:tls-api12\nextendedKeyUsage=serverAuth\n' > "$certs/api.ext"
openssl x509 -req -in "$certs/api.csr" -CA "$certs/ca.pem" -CAkey "$certs/ca.key" -CAcreateserial -days 2 \
  -extfile "$certs/api.ext" -out "$certs/api.pem" 2>/dev/null
chmod 755 "$certs"
chmod 644 "$certs"/*

# tls-wrong reaches the same stub under a name its certificate does not carry.
stub() {
  local name=$1
  shift
  docker run -d --name "$name" --network "$network" "$@" -v "$here/stub-api.py:/stub.py:ro" -v "$certs:/certs:ro" \
    -e STUB_CERT=/certs/api.pem -e STUB_KEY=/certs/api.key "$python" python3 -I /stub.py >/dev/null
}
stub tls-api --network-alias tls-wrong
stub tls-api12 -e STUB_TLS12=1
for name in tls-api tls-api12; do
  ready=
  for _ in $(seq 20); do
    docker exec "$name" python3 -c 'import socket; socket.create_connection(("127.0.0.1", 8443), 1)' 2>/dev/null && ready=1 && break
    sleep 1
  done
  test -n "$ready"
done

web() {
  docker rm -f tls-web >/dev/null 2>&1 || true
  docker run -d --name tls-web --network "$network" --read-only --tmpfs /tmp --tmpfs /etc/nginx/conf.d:uid=101,gid=101 \
    --cap-drop ALL -v "$certs/ca.pem:/etc/pyn/ca.pem:ro" -p "$port:8080" "$@" "$image" >/dev/null
  local ready=
  for _ in $(seq 20); do
    curl -fs "http://127.0.0.1:$port/nginx-health" >/dev/null && ready=1 && break
    sleep 1
  done
  test -n "$ready"
}

status() { curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port$1"; }

# Every proxied path is refused; with a pattern, nginx also gives that reason.
refused() {
  for path in /v1/ /healthz /readyz /openapi.json; do
    test "$(status "$path")" = 502
  done
  if test $# -gt 0; then grep -q "$1" <<<"$(docker logs tls-web 2>&1)"; fi
}

# the stub's own answers: it was reached, and was sent the name from PYN_API_URL
reached() {
  test "$(status /healthz)" = 200
  test "$(status /v1/)" = 404
  curl -s "http://127.0.0.1:$port/v1/" | grep -q "\"sni\": \"$1\""
}

ca=(-e PYN_API_CA_FILE=/etc/pyn/ca.pem)

web -e PYN_API_URL=https://tls-api:8443 "${ca[@]}"
reached tls-api
web -e PYN_API_URL=https://tls-api:8443
refused 'upstream SSL certificate verify error'
web -e PYN_API_URL=https://tls-wrong:8443 "${ca[@]}"
refused 'upstream SSL certificate does not match'
web -e PYN_API_URL=https://tls-wrong:8443 -e PYN_API_ALLOW_UNVERIFIED=true
reached tls-wrong
web -e PYN_API_URL=https://tls-api12:8443 "${ca[@]}"
refused
web -e PYN_API_URL=https://tls-api12:8443 "${ca[@]}" -e PYN_API_ALLOW_TLS12=true
reached tls-api12

# a CA file that is not there stops the container instead of falling back
docker rm -f tls-web >/dev/null
if timeout 30 docker run --name tls-web --network "$network" -e PYN_API_URL=https://tls-api:8443 \
  -e PYN_API_CA_FILE=/etc/pyn/missing.pem "$image"; then
  echo 'the container started without its CA file' >&2
  exit 1
fi
grep -q 'cannot read PYN_API_CA_FILE' <<<"$(docker logs tls-web 2>&1)"
docker rm -f tls-web tls-api tls-api12 >/dev/null
