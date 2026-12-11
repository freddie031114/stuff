#!/usr/bin/env bash
# Sends the owner one ntfy message. Usage: notify-owner.sh "Title" "Body" [click-url]
# Topic is read from ~/.ntfy-topic and never printed. Silent no-op if there is no topic file.
set -u
[ -s "$HOME/.ntfy-topic" ] || exit 0
curl -s -m 15 -o /dev/null -H "Title: ${1:-Engineer}" -H "Click: ${3:-}" -H "Priority: default" -d "${2:-}" \
  "https://ntfy.sh/$(tr -d '[:space:]' < "$HOME/.ntfy-topic")" || true
