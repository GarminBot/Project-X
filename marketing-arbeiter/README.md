# marketing-arbeiter

Der Werkzeugkasten der Claude-Code-Routinen der Marketing-Zentrale
(Rollen mit dem Motor „Claude Code“, `/admin/marketing/team`).

**Hier ist die Quelle.** Die Routinen klonen nicht dieses Repo, sondern zwei
kleine eigene (ein grosses Repo mit `ultracode` in `.claude/settings.json`
wuerde jede lokale Session mitstellen, und ein Prompt koennte auf `main`
pushen und damit deployen). `veroeffentlichen.mjs` schreibt den Inhalt in
diese Repos:

```
node marketing-arbeiter/veroeffentlichen.mjs https://github.com/<besitzer>/sniixx-marketing.git kreativ
node marketing-arbeiter/veroeffentlichen.mjs https://github.com/<besitzer>/sniixx-marketing-cmo.git cmo
```

| Variante | Rollen (`start <rolle>`) | `.claude/settings.json` |
|---|---|---|
| `kreativ` | Designer (`designer`), Social-Media-Manager (`social`), SEO-Experte (`seo`), Analyst (`analyst`), Google-Ads-Experte (`google`), Meta-Ads-Experte (`meta`), Community & Partner (`community`), Lebenszyklus (`lebenszyklus`), Marke & Recht (`recht`) | `effortLevel: xhigh` |
| `cmo` | CMO (`cmo`) | `effortLevel: xhigh`, `ultracode: true` |

Ein Repo, viele Routinen: jede Rolle ist eine eigene Routine auf dem Repo ihrer
Variante, die Rolle steht in ihrem Prompt (`node werkzeug/sx.mjs start <rolle>`).
Ultracode bleibt beim CMO — nur er plant mit mehreren Agenten.

`xhigh` ist die hoechste Stufe, die eine Routine ueber `settings.json` bekommen
kann; `max` nimmt die Datei nicht an (code.claude.com/docs, model-config).

- `ANWEISUNG.md` — was jede Rolle tut, Ablauf, Design. Wird in den Routinen-Repos zur `CLAUDE.md` (die Routine liest sie zuerst). Hier bewusst NICHT `CLAUDE.md`: die laedt Claude Code sonst auch in jeder Entwicklungs-Session, die in diesem Ordner arbeitet.
- `rollen/<rolle>.md` — das Handwerk je Rolle.
- `skills/` — sechs Instagram-Anleitungen aus einem fremden Repo (MIT, unverändert, `skills/HERKUNFT.md`). Im Routinen-Repo stehen sie unter `.claude/skills/`, hier bewusst nicht, sonst lüde jede Entwicklungs-Session sie. Was bei uns anders gilt, steht in `ANWEISUNG.md`, „Instagram-Handwerk“.
- `werkzeug/sx.mjs` — der Draht zur App (`/api/marketing/arbeiter/…`), ueber curl.
- `werkzeug/render.mjs` — HTML → PNG in den Massen der App; warnt bei Schrift, die nicht geladen ist, bei Inhalt über dem Rand, wenn kein Bild die Folie deckt (unter 85 %; ein Foto, das in den Verlauf ausläuft, wird an seiner Kante im Bild nachgemessen), bei Bildern über 1.5-fach (App-Ansichten mit .scharf 1.8-fach), bei App-Ansichten unter ihrem Mindestmassstab (APP_MINDESTMASSSTAB, je Screenshot), ohne Demo-Hinweis oder Wortmarke und bei Text unter 36 px.
- `design/` — Signalrot als CSS; vier Vorlagen im Vollbild-Stil (`beispiele/vollbild-*.html`, Standard seit 11.10.2026) und drei ältere Beispiele, die nur noch die Tests des Renderers brauchen.
- `setup.sh` — das Setup-Skript der Cloud-Umgebung.

Die App-Seite: `web/lib/marketing/arbeiter.ts`. Die Einrichtung fuer den
Betreiber: `ANLEITUNG-MARKETING.md`, Teil „Claude Code“.

Lokal ausprobieren (gegen den Dev-Server):

```
SNIIXX_APP=http://localhost:3000 SNIIXX_SCHLUESSEL=sxm_… node werkzeug/sx.mjs lage
SX_PLAYWRIGHT=<pfad>/node_modules SX_FOTO_REGISTER=<kopie-des-registers.json> node werkzeug/render.mjs design/beispiele/vollbild-foto.html hoch ausgabe/vollbild-foto.png --beitrag=probe
# (die Vorlagen nehmen Fotos, die schon gepostet sind: im echten Register sperrt render.mjs sie)
```
