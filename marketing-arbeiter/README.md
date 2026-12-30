# marketing-arbeiter

Der Folien-Werkzeugkasten: HTML-Vorlagen im Vollbild-Stil und der Renderer, der
daraus PNGs in den Massen von Instagram macht. `video/` baut seine Karussells
damit (`video/mx-karussell/baue.mjs`) und führt über `werkzeug/fotos.mjs` das
Foto-Register.

Bis zum 28.12.2026 lag hier auch das Material der Claude-Code-Routinen des
Marketing-Teams (Anweisung, Rollen, Skills, Client zur App, Veröffentlichen in
zwei eigene Repos). Fynn führt das Team seither getrennt von der App weiter. Der
letzte Stand mit allem ist Commit `0bc188a`:

```
git show 0bc188a --stat -- marketing-arbeiter
git archive 0bc188a marketing-arbeiter web/lib/marketing | tar -x -C <zielordner>
```

## Was hier liegt

- `werkzeug/render.mjs`: HTML → PNG, hoch 1080×1350 oder quadrat 1080×1080. Er
  warnt bei Schrift, die nicht geladen ist, bei Inhalt über dem Rand, wenn kein
  Bild die Folie deckt (unter 85 %), bei Bildern über 1.5-fach (App-Ansichten
  mit `.scharf` 1.8-fach), bei App-Ansichten unter ihrem Mindestmassstab, ohne
  Demo-Hinweis oder Wortmarke und bei Text unter 36 px.
- `werkzeug/fotos.mjs` und `werkzeug/fotoSperre.mjs`: das Foto-Register.
- `design/`: Signalrot als CSS, vier Vorlagen im Vollbild-Stil
  (`beispiele/vollbild-*.html`) und drei ältere Beispiele, die nur noch die Tests
  des Renderers brauchen.

## Jedes Foto nur einmal

Jedes Foto steht in genau einem Beitrag auf genau einer Folie (Fynn, 09.11.2026).
Das Register ist `web/lib/marketing/fotoVerwendung.json`. Darum braucht jede
Folie mit Foto `--beitrag=<name>` und `--folie=<nummer>`. Ein verwendetes Foto
ergibt kein PNG.

```
node marketing-arbeiter/werkzeug/fotos.mjs liste                       # was frei ist
node marketing-arbeiter/werkzeug/render.mjs folie.html hoch folie.png --beitrag=<name> --folie=1
node marketing-arbeiter/werkzeug/fotos.mjs gepostet <name>             # nach dem Posten
node marketing-arbeiter/werkzeug/fotos.mjs freigeben <name>            # Entwurf verworfen
```

Zum Ausprobieren mit einer Kopie des Registers: `SX_FOTO_REGISTER=<kopie.json>`.
Playwright kommt aus der globalen Installation oder aus `SX_PLAYWRIGHT=<node_modules>`.

Tests: `web/tests/folienRenderer.test.mjs` und `web/tests/fotoSperre.test.mjs`.
