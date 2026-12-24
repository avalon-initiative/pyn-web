#!/bin/sh
# Writes the server's log settings from PYN_LOG_FORMAT: text or json. Error lines go through the pipe of 27-pyn-web-log-redact.sh.
# In json mode they are limited to critical ones, since they still carry the client address.
set -eu

out=${PYN_LOG_OUT:-/etc/nginx/conf.d/pyn-log.inc}
pipe=/tmp/pyn-error.pipe

format=$(printf '%s' "${PYN_LOG_FORMAT:-}" | tr 'A-Z' 'a-z')
case "$format" in
  ''|text|json) ;;
  *)
    echo "pyn-web: PYN_LOG_FORMAT '$format' is not text or json, using text" >&2
    format=text ;;
esac

if [ "$format" = json ]; then
  cat > "$out" <<CONF
access_log /var/log/nginx/access.log pyn_json if=\$pyn_logged;
error_log $pipe crit;
CONF
else
  cat > "$out" <<CONF
access_log /var/log/nginx/access.log pyn_text;
error_log $pipe notice;
CONF
fi
