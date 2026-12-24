#!/bin/sh
# nginx error lines cannot be formatted, so they pass through a pipe that drops the referrer and every query string.
set -eu

pipe=/tmp/pyn-error.pipe

rm -f "$pipe"
mkfifo -m 600 "$pipe"
# Read and write, so the pipe never reports its end when nginx closes it.
awk '{ sub(/, referrer: ".*$/, ""); gsub(/[?][^ ]*", /, "\001\", "); gsub(/[?][^ ]*/, "?-"); gsub(/\001/, "?-"); print; fflush() }' 0<>"$pipe" >&2 &
