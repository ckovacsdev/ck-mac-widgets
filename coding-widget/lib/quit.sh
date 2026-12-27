#!/bin/bash
# Stops Übersicht and its local server. Run by the widget's close button.
# Übersicht ignores AppleScript's "quit", so this walks up from the server that
# ran this script to the app. It matches the program path (comm), not the full
# command line, so an unrelated process that merely mentions the app is safe.
pids=()
pid=$PPID
while [ "${pid:-0}" -gt 1 ]; do
  case "$(ps -o comm= -p "$pid")" in
    /*bersicht.app/Contents/*) pids=("$pid" ${pids[@]+"${pids[@]}"}) ;;
  esac
  pid=$(ps -o ppid= -p "$pid" | tr -d ' ')
done
if [ ${#pids[@]} -eq 0 ]; then
  echo "Übersicht is not running this script" >&2
  exit 1
fi
kill "${pids[@]}"
