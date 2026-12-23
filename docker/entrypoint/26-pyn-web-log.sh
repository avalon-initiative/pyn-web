#!/bin/sh
# Writes the server's log settings from PYN_LOG_FORMAT: text (the nginx default) or json.
# In json mode error lines are limited to critical ones: they carry the client address, query string and referrer.
set -eu

out=${PYN_LOG_OUT:-/etc/nginx/conf.d/pyn-log.inc}

format=$(printf '%s' "${PYN_LOG_FORMAT:-}" | tr 'A-Z' 'a-z')
case "$format" in
  ''|text|json) ;;
  *)
    echo "pyn-web: PYN_LOG_FORMAT '$format' is not text or json, using text" >&2
    format=text ;;
esac

if [ "$format" = json ]; then
  cat > "$out" <<'CONF'
access_log /var/log/nginx/access.log pyn_json if=$pyn_logged;
error_log /var/log/nginx/error.log crit;
CONF
else
  echo '# PYN_LOG_FORMAT=text: the nginx default access log.' > "$out"
fi
