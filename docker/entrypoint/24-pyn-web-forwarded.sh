#!/bin/sh
# Writes the http-level maps that pick the X-Forwarded-Proto and X-Forwarded-Host sent to the API (PYN_BEHIND_PROXY).
# At the edge the client's own headers are replaced; only behind a trusted proxy are its values kept.
# Also maps the HSTS header (PYN_HSTS_MAX_AGE), sent only when that scheme is https.
set -eu

out=${PYN_FORWARDED_OUT:-/etc/nginx/conf.d/pyn-forwarded.conf}

behind=$(printf '%s' "${PYN_BEHIND_PROXY:-}" | tr 'A-Z' 'a-z')
case "$behind" in
  ''|false|off|no|0) behind=false ;;
  true|on|yes|1) behind=true ;;
  *)
    echo "pyn-web: PYN_BEHIND_PROXY '$behind' is not true or false, replacing forwarded headers" >&2
    behind=false ;;
esac

max_age=${PYN_HSTS_MAX_AGE:-31536000}
case "$max_age" in
  ''|*[!0-9]*)
    echo "pyn-web: PYN_HSTS_MAX_AGE '$max_age' is not a number of seconds, using 31536000" >&2
    max_age=31536000 ;;
esac

if [ "$behind" = true ]; then
  cat > "$out" <<'CONF'
# Behind a trusted proxy: keep the scheme and host it set, else use the request's own.
map $http_x_forwarded_proto $pyn_proto {
    default $http_x_forwarded_proto;
    ""      $scheme;
}
map $http_x_forwarded_host $pyn_host {
    default $http_x_forwarded_host;
    ""      $http_host;
}
CONF
else
  cat > "$out" <<'CONF'
# At the edge: the client's X-Forwarded-Proto and X-Forwarded-Host are never passed on.
map $scheme $pyn_proto {
    default $scheme;
}
map $http_host $pyn_host {
    default $http_host;
}
CONF
fi

cat >> "$out" <<CONF
map \$pyn_proto \$pyn_hsts {
    https   "max-age=$max_age";
    default "";
}
CONF
