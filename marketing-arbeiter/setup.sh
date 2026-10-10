#!/bin/bash
# Setup-Skript der Cloud-Umgebung „Sniixx Marketing“ (claude.ai/code → Umgebung
# → Setup-Skript). Laeuft als root vor jeder Session und wird etwa 7 Tage
# zwischengespeichert, wenn es unter 5 Minuten bleibt.
#
# Playwright mit Chromium fuer werkzeug/render.mjs — dieselbe Version wie beim
# lokalen Probelauf. Die Netzfreigaben dafuer stehen in der Anleitung
# (npm, cdn.playwright.dev, playwright.download.prss.microsoft.com).
set -euo pipefail
npm install -g playwright@1.62.1
playwright install --with-deps chromium
