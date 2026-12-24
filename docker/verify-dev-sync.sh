#!/usr/bin/env bash
set -euo pipefail

probe=src/docker-watch-probe.txt
test ! -e "$probe"
docker compose --profile dev watch --no-up dev > qa-output/docker-watch.log 2>&1 &
watch_pid=$!
trap 'kill "$watch_pid" 2>/dev/null || true; rm -f "$probe"' EXIT
for attempt in {1..15}; do
    expected="source-sync-$attempt"
    printf '%s' "$expected" > "$probe"
    actual=$(curl -fsS --max-time 2 "http://127.0.0.1:5173/$probe" 2>/dev/null || true)
    if [ "$actual" = "$expected" ]; then
        echo 'Compose Watch delivered a source change to Vite.'
        exit 0
    fi
    sleep 1
done
cat qa-output/docker-watch.log
exit 1
