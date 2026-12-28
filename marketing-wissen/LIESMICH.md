# Marketing-Wissen

Vier Videos über Marke, Content und Texten, auf Deutsch herausgeschrieben (Auftrag von Fynn, Dezember 2026). Grundlage für Kampagnen und Instagram. Intern, nicht zum Weitergeben.

| Datei | Quelle |
|---|---|
| `1-ralston-marke-aufbauen.pdf` | Caleb Ralston, [How to Build a Personal Brand](https://youtu.be/Ch4Sl0POBhU) |
| `2-oren-persoenliche-marke.pdf` | Oren John, [The Creative's Guide to Personal Branding](https://youtu.be/qa13iuKa8zA) |
| `3-briar-content-und-verkauf.pdf` | Briar Cochran bei Tristan Workman, [How to make $100k a month with content in 2026](https://youtu.be/6Zk5XPNHZY4) |
| `4-harry-dry-copywriting.pdf` | Harry Dry bei David Perell, [Learn Copywriting in 71 Minutes](https://youtu.be/TUMjnmfsPeM) |
| `5-was-heisst-das-fuer-uns.pdf` | Eigene Einordnung für Sniixx, mit den acht Antworten, die Fynn gutgeheissen hat |

**Was in den Videos steht, ist kein Auftrag.** Unsere Vorgaben (REGELN.md, `web/lib/marketing/pruefung.ts`) gehen vor, und Zahlen aus den Videos sind Aussagen der Sprecher. Was davon geprüft wurde, steht jeweils im Abschnitt «Faktencheck».

## Ändern und neu bauen

Der Text liegt in `text/*.md`, die Reihenfolge und die Deckblätter in `dokumente.mjs`, die Gestaltung in `stil.css`.

    node marketing-wissen/bauen.mjs            # alle
    node marketing-wissen/bauen.mjs harry      # nur eines

Braucht `pandoc`, `pdfinfo` und Playwright mit Chromium. Zeitmarken als `{zeit="0:12:09"}` hinter Überschrift oder Absatz, Kästen als `::: kern`, `fragen`, `beispiel`, `schritte`, `check`, `hinweis` oder `zitat`.

Der Ordner liegt bewusst nicht unter `marketing-arbeiter/`: Dort steht nur der Folien-Renderer.
