#!/bin/sh
# Writes the proxy_ssl_* settings for an https PYN_API_URL: certificate verified, SNI sent, TLS 1.3 only.
# PYN_API_CA_FILE names a private authority; PYN_API_ALLOW_TLS12 and PYN_API_ALLOW_UNVERIFIED relax the checks.
set -eu

out=${PYN_UPSTREAM_TLS_OUT:-/etc/nginx/conf.d/pyn-upstream-tls.inc}
roots=/etc/ssl/certs/ca-certificates.crt

# Only a plain http address is left alone, so an unexpected spelling still gets the checks.
case "$(printf '%s' "${PYN_API_URL:-}" | tr 'A-Z' 'a-z')" in
  http://*)
    echo '# PYN_API_URL is plain http: no TLS settings.' > "$out"
    exit 0 ;;
esac

# An opt-out is on only for a recognised true value.
allowed() {
  value=$(printf '%s' "$2" | tr 'A-Z' 'a-z')
  case "$value" in
    true|on|yes|1) return 0 ;;
    ''|false|off|no|0) return 1 ;;
    *)
      echo "pyn-web: $1 '$value' is not true or false, treating it as false" >&2
      return 1 ;;
  esac
}

protocols=TLSv1.3
if allowed PYN_API_ALLOW_TLS12 "${PYN_API_ALLOW_TLS12:-}"; then
  protocols='TLSv1.2 TLSv1.3'
fi

ca=${PYN_API_CA_FILE:-}
if allowed PYN_API_ALLOW_UNVERIFIED "${PYN_API_ALLOW_UNVERIFIED:-}"; then
  echo "pyn-web: PYN_API_ALLOW_UNVERIFIED is on, the certificate of PYN_API_URL is not checked" >&2
  verify='proxy_ssl_verify off;'
else
  if [ -n "$ca" ]; then
    case "$ca" in
      *'"'*|*'\'*|[!/]*)
        echo "pyn-web: PYN_API_CA_FILE must be an absolute path without quotes or backslashes" >&2
        exit 1 ;;
    esac
    if [ ! -f "$ca" ] || [ ! -r "$ca" ]; then
      echo "pyn-web: cannot read PYN_API_CA_FILE '$ca'" >&2
      exit 1
    fi
  fi
  verify="proxy_ssl_verify on;
proxy_ssl_verify_depth 5;
proxy_ssl_trusted_certificate \"${ca:-$roots}\";"
fi

cat > "$out" <<CONF
proxy_ssl_server_name on;
proxy_ssl_protocols $protocols;
$verify
CONF
