#!/bin/sh
# Writes the host configuration the app reads at start (/config.json) from the environment.
# Blank or bad settings warn and fall back to the defaults; only a failed write is fatal.
set -eu

out=${PYN_CONFIG_OUT:-/etc/nginx/conf.d/config.json}
font=$(printf '%s' "${PYN_FONT_SET:-}" | tr 'A-Z' 'a-z')
pack=null

case "$font" in
  '') font=default ;;
  *[!a-z0-9-]*)
    echo "pyn-web: PYN_FONT_SET '$font' is not a font set id, using the default" >&2
    font=default ;;
esac

support=$(printf '%s' "${PYN_SUPPORT:-}" | tr 'A-Z' 'a-z')
case "$support" in
  ''|true|on|yes|1) support=true ;;
  false|off|no|0) support=false ;;
  *)
    echo "pyn-web: PYN_SUPPORT '$support' is not true or false, showing the support button" >&2
    support=true ;;
esac

builtin=$(printf '%s' "${PYN_BUILT_IN_PICTURES:-}" | tr 'A-Z' 'a-z')
case "$builtin" in
  ''|true|on|yes|1) builtin=true ;;
  false|off|no|0) builtin=false ;;
  *)
    echo "pyn-web: PYN_BUILT_IN_PICTURES '$builtin' is not true or false, using the built-in sign-in pictures" >&2
    builtin=true ;;
esac

if [ -n "${PYN_ICON_PACK_FILE:-}" ]; then
  if [ ! -r "$PYN_ICON_PACK_FILE" ]; then
    echo "pyn-web: cannot read PYN_ICON_PACK_FILE '$PYN_ICON_PACK_FILE', using the built-in icons" >&2
  elif [ "$(tr -d ' \t\r\n' < "$PYN_ICON_PACK_FILE" | cut -c1)" != '{' ]; then
    echo "pyn-web: PYN_ICON_PACK_FILE '$PYN_ICON_PACK_FILE' is not a JSON object, using the built-in icons" >&2
  else
    pack=$(cat "$PYN_ICON_PACK_FILE")
  fi
fi

printf '{"font_set":"%s","icon_pack":%s,"support":%s,"built_in_pictures":%s}\n' "$font" "$pack" "$support" "$builtin" > "$out"
