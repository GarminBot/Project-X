# Instagram-Handwerk — Herkunft

Sechs Anleitungen aus dem **„Instagram Agent Skill“** von Jake Schincariol, MIT-Lizenz (`LIZENZ`), Stand `d03c56bb598be770c60b201f94237e5d1a4268a6` vom 13.09.2026: https://github.com/Jakeschincariol/instagram-agent-skill. Übernommen am 03.11.2026 auf Fynns Wunsch („installier den und baue ihn sinnvoll in die autonome marketing abteilung ein“).

**Die Dateien sind unverändert.** Was bei Sniixx anders gilt (Sprache, höchstens 5 Hashtags, kein Kommentar-Aufruf, Design, keine Dateien unter `~/.claude/instagram/`), steht in `ANWEISUNG.md` unter „Instagram-Handwerk“. Angepasst wird dort, nicht hier, sonst ist ein neuer Stand nicht mehr vergleichbar.

`veroeffentlichen.mjs` schreibt diesen Ordner in jedem Routinen-Repo nach `.claude/skills/`. Im App-Repo liegt er bewusst ohne Punkt-Ordner, sonst lüde ihn jede Entwicklungs-Session als eigene Skills.

| Skill | Rolle | wofür |
|---|---|---|
| `ig-plan` | Social | die Woche planen: welche Aussage, welches Format, wann |
| `ig-carousel` | Social, Designer | ein Karussell Folie für Folie |
| `ig-caption` (+ `caption.py`) | Social | die Beschriftung, mit Prüfung der ersten 125 Zeichen |
| `ig-repurpose` | Social | aus einem Wissensartikel mehrere Beiträge |
| `ig-reel` (+ `hooks.json`, `hookscore.py`, `beats.py`) | Social | Haken-Formeln und Drehbuch für ein Video, das Fynn selbst dreht |
| `ig-audit` | Analyst | was gewirkt hat, gemessen am eigenen Median |

**Bewusst nicht übernommen:**
- `ig-comment`, `ig-reply`, `ig-dm`: schreiben Menschen an. Das tut bei uns keine Rolle von selbst.
- `ig-viral`: sucht auf Instagram mit dem Login des Nutzers. Eine Routine hat keins und soll keins haben.
- `ig-story`: Stories veröffentlicht die App nicht.
- `ig-human`: schreibt englische Typografie vor und macht aus „…“ gerade Anführungszeichen. Im Deutschen ist das falsch.
- `ig-profile`: braucht Name, Bio und Raster des Profils, und das liefert kein Werkzeug.

**Aktualisieren:**
1. Den neuen Stand in einen leeren Ordner holen und lesen, ohne etwas auszuführen.
2. Die sechs Ordner ersetzen und den Stand oben eintragen.
3. `tests/marketingArbeiterPaket.test.mjs` laufen lassen. Er prüft unter anderem, dass die Python-Helfer nur die Standardbibliothek nehmen, ohne Netz, Shell und Umgebung.
4. Mit `veroeffentlichen.mjs` in beide Routinen-Repos schreiben.
