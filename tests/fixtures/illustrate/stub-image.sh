#!/usr/bin/env bash
# Stand-in for codex-image.sh in tests: same flags (-o, -s, -r, final prompt).
# Copies the fixture to -o, exits 3 when the prompt contains REFUSE, sleeps
# 5 s when it contains SLOW. Writes one line per -r to $STUB_LOG when set.
set -u
OUT=""; SIZE="square"; REFS=()
while getopts ":o:s:r:n" opt; do
  case "$opt" in
    o) OUT="$OPTARG" ;;
    s) SIZE="$OPTARG" ;;
    r) REFS+=("$OPTARG") ;;
    n) ;;
    *) exit 2 ;;
  esac
done
shift $((OPTIND - 1))
PROMPT="${*:-}"
[[ -n "$OUT" && -n "$PROMPT" ]] || exit 2
if [[ -n "${STUB_LOG:-}" ]]; then
  echo "size=$SIZE refs=${#REFS[@]}" >> "$STUB_LOG"
fi
for r in ${REFS[@]+"${REFS[@]}"}; do [[ -f "$r" ]] || exit 1; done
case "$PROMPT" in
  *REFUSE*) echo "safety system refused" >&2; exit 3 ;;
  *SLOW*)
    # Grandchild that must die with the process group; its pid goes to $STUB_PID.
    sleep 30 &
    [[ -n "${STUB_PID:-}" ]] && echo $! > "$STUB_PID"
    wait ;;
esac
cp "$(dirname "$0")/fake-image.png" "$OUT"
echo "$OUT"
