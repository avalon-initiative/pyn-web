#!/bin/sh
# nginx error lines cannot be formatted, so they pass through a pipe that drops the referrer and every query string.
set -eu

pipe=/tmp/pyn-error.pipe

rm -f "$pipe"
mkfifo -m 600 "$pipe"
# Read and write, so the pipe never reports its end; the loop holds it so nginx never blocks when awk dies.
# C locale: musl's regexes skip lines with a byte that is not UTF-8. An encoded ? starts a query too.
while :; do
  LC_ALL=C awk '{ sub(/, referrer: ".*$/, ""); gsub(/([?]|%3[Ff])[^ ]*", /, "\001\", "); gsub(/([?]|%3[Ff])[^ ]*/, "?-"); gsub(/\001/, "?-"); print; fflush() }' || sleep 1
done 0<>"$pipe" >&2 &
