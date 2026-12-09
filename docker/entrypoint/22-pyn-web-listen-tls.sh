#!/bin/sh
# Writes the TLS listener (8443, TLS 1.3 only) when PYN_TLS_CERT_FILE and PYN_TLS_KEY_FILE name a mounted certificate and key.
# Port 8080 stays plain HTTP either way; no certificate is ever generated here.
set -eu

out=${PYN_LISTEN_TLS_OUT:-/etc/nginx/conf.d/pyn-listen-tls.inc}
cert=${PYN_TLS_CERT_FILE:-}
key=${PYN_TLS_KEY_FILE:-}

if [ -z "$cert" ] && [ -z "$key" ]; then
  echo '# No certificate mounted: plain HTTP on 8080 only.' > "$out"
  exit 0
fi

if [ -z "$cert" ] || [ -z "$key" ]; then
  echo "pyn-web: PYN_TLS_CERT_FILE and PYN_TLS_KEY_FILE must be set together" >&2
  exit 1
fi

for pair in "PYN_TLS_CERT_FILE:$cert" "PYN_TLS_KEY_FILE:$key"; do
  name=${pair%%:*}
  file=${pair#*:}
  case "$file" in
    *'"'*|*'\'*|*';'*|*'$'*|[!/]*)
      echo "pyn-web: $name must be an absolute path without quotes, backslashes, semicolons or dollar signs" >&2
      exit 1 ;;
  esac
  if [ ! -f "$file" ] || [ ! -r "$file" ]; then
    echo "pyn-web: cannot read $name '$file'" >&2
    exit 1
  fi
done

cat > "$out" <<CONF
listen 8443 ssl;
listen [::]:8443 ssl;
http2 on;
ssl_certificate "$cert";
ssl_certificate_key "$key";
ssl_protocols TLSv1.3;
CONF
