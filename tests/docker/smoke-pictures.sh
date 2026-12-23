#!/usr/bin/env bash
# Runs the image with a mounted picture folder. Usage: tests/docker/smoke-pictures.sh <image> <network>
set -euo pipefail

image=${1:?usage: smoke-pictures.sh <image> <network>}
network=${2:?usage: smoke-pictures.sh <image> <network>}
dir=$(mktemp -d)
port=8092
trap 'test $? -eq 0 || { docker ps -a; docker logs pictures || true; }; docker rm -f pictures >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT

printf '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>' > "$dir/a.svg"
printf '<svg xmlns="http://www.w3.org/2000/svg"/>' > "$dir/a.dark.svg"
printf 'png' > "$dir/b.png"
printf 'secret' > "$dir/notes.txt"
printf 'png' > "$dir/.hidden.png"
chmod 755 "$dir"
chmod 644 "$dir"/*
ln -s /etc/hostname "$dir/link.png"

docker run -d --name pictures --network "$network" --read-only --tmpfs /tmp --tmpfs /etc/nginx/conf.d:uid=101,gid=101 \
  --cap-drop ALL -e PYN_API_URL=http://pyn-core:8080 -v "$dir:/usr/share/pyn/sign-in-pictures:ro" \
  -p "$port:8080" "$image" >/dev/null
ready=
for _ in $(seq 20); do
  curl -fs "http://127.0.0.1:$port/nginx-health" >/dev/null && ready=1 && break
  sleep 1
done
test -n "$ready"
base="http://127.0.0.1:$port/sign-in-pictures"

list=$(curl -fsS "$base/")
grep -q '"name":"a.svg"' <<<"$list"
grep -q '"name":"b.png"' <<<"$list"
if grep -q 'hidden' <<<"$list"; then echo 'a dot file was listed' >&2; exit 1; fi
if grep -q 'sign-in-pictures\|/usr' <<<"$list"; then echo 'the listing names a path' >&2; exit 1; fi
curl -fsS -D - -o /dev/null "$base/" | grep -qi '^cache-control: no-cache'

svg=$(curl -fsS -D - "$base/a.svg")
grep -qi '^content-type: image/svg+xml' <<<"$svg"
grep -qi '^x-content-type-options: nosniff' <<<"$svg"
grep -qi "^content-security-policy: default-src 'none'.*sandbox" <<<"$svg"
grep -qi '^cache-control: public, max-age=60' <<<"$svg"
curl -fsS -D - -o /dev/null "$base/b.png" | grep -qi '^content-type: image/png'

for path in notes.txt .hidden.png link.png missing.png a.svg/../notes.txt '%2e%2e/%2e%2e/%2e%2e/etc/hostname.png'; do
  code=$(curl -s --path-as-is -o /dev/null -w '%{http_code}' "$base/$path")
  # nginx answers 400 to a path above the root
  test "$code" = 404 -o "$code" = 403 -o "$code" = 400 || { echo "$path answered $code" >&2; exit 1; }
done
echo 'pictures ok'
