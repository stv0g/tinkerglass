#!/bin/sh
# The bundle's CLI without the launcher: it sets LD_PRELOAD=libcef.so for everything it starts, which needs the CEF
# libraries (GTK, ...) even for a CLI call, and always opens the native core. The app's bundle is the CLI when the
# bundle's own Bun runs it directly (src/bun/index.ts). Keeps the caller's working directory.
d=$(dirname "$(readlink -f "$0")")
for bun in "$d/../../bin/bun" "$d/../../MacOS/bun"; do   # Linux, macOS
  [ -x "$bun" ] && exec "$bun" "$d/bun/index.js" "$@"
done
echo "tg: no bun next to $d" >&2
exit 1
