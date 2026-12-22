# Anzeige «Irgendwas ist immer»

15 Sekunden, 1080×1920, 30 Bilder, für Meta und TikTok (bezahlt). Freigegeben von Fynn am 22.12.2026 («Passt, Clip bauen»).
Idee: Der Plan ist nie das Problem, das Leben ist es. Was dazwischenkommt, liegt buchstäblich auf dem Laufweg, und der
Coach räumt es weg. Blick aus den eigenen Augen, **keine Menschen, keine Hände, keine KI-Gesichter**.

| Fassung | Haken | Auflösung | `utm_content` |
|---|---|---|---|
| A `ImmerTurnier` | «Samstag Turnier. Und mein Longrun?» (Flut aus Fussbällen) | Chat: Turnier dazu, Radtour auf Freitag (60 statt 90), Longrun 80 statt 100 | `immer-turnier` |
| B `ImmerNacht` | «Dritte kurze Nacht. Heute Intervalle?» (Bett auf dem Weg) | HRV drei Nächte unter der Norm, Intervalle werden zum lockeren Lauf | `immer-nacht` |

Ziel-Adresse: `https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=immer-winter-2026&utm_content=<oben>`

## Ablauf

| Zeit | Bild | Text |
|---|---|---|
| 0–2.5 | Flut (A) oder Bett (B), Logo oben links bis 3 s | Haken ab Bild 0 |
| 2.5–4.5 | die anderen Hindernisse | «Irgendwas ist immer.» |
| 4.5–5.5 | alles steht, die Musik auch, die App-Karte fährt ein | «Schreib es deinem Coach.» / «Dein Coach sieht es.» |
| 5.5–10 | App-Ansicht aus dem Demo-Konto, die Bälle rollen zurück | «Eine Nachricht. / Intervalle raus. Der Plan ist neu.» |
| 10–12.5 | Krete über dem Nebelmeer | «Dein Coach denkt voraus. Du trainierst.» |
| 12.5–15 | Schlusskarte dunkel, Original-Logo | «14 Tage kostenlos testen», «Ohne Karte · sniixx.com» |

## Regeln, die man sonst verletzt

- **Logo nur aus [`marke/logo/`](../marke/logo/LIESMICH.md)**, als Datei eingebunden (`public/logo/`), nie als nachgebaute Pfade.
- **«Filmszenen: KI-generiert» bleibt im Bild**, solange eine KI-Szene läuft (AI Act Art. 50, AUFTRAG-MARKETING-AGENTUR.md).
  Beim Hochladen zusätzlich den KI-Schalter der Plattform setzen.
- **Hellrot im Text nur für das Problem** (Longrun?, Intervalle?), nie für die Lösung.
- Jeder Satz geht durch `pruefeText` (`web/lib/marketing/pruefung.ts`). Ändert sich die Probezeit, stimmen Knopf und Stimme nicht mehr.
- Nichts Wichtiges unter 1440 px und in den rechten 140 px, oben 200 px frei ([REEL.md](REEL.md)).

## Neu bauen

```bash
cd video
node werkzeug/immer-szenen.mjs <Ordner mit den drei Originalen>   # nur, wenn public/immer/*.mp4 fehlen
node werkzeug/immer.mjs ImmerTurnier ImmerNacht                   # Bild, stumm (je rund 90 s)
node ton/baue-ton.mjs --immer=a && node ton/baue-ton.mjs --immer=b
node ton/immer-mischen.mjs a && node ton/immer-mischen.mjs b      # out/immer/sniixx-immer-*.mp4, mit und ohne Stimme
```

`node werkzeug/immer.mjs ImmerTurnier --bilder=0,75,240` macht Standbilder. Zeiten und Sätze stehen nur in
`src/immer/daten.ts`; Bild, Musik und Geräusche lesen sie dort. Wer dort etwas verschiebt, schiebt die Stimme in
`ton/immer-mischen.mjs` (`STIMME`) mit.

## Quellen (Higgsfield)

Rund 107 Credits. Die Originale (720×1280, 24 Bilder, mit Ton) liegen nicht im Repo, sie sind bei Higgsfield über die Kennung abrufbar.

| Datei | Kennung | Modell |
|---|---|---|
| `baelle.mp4` (5 s, vom leeren Weg zur Flut) | `2c608e9b-a735-4692-85e2-fb3b2e9e6268` | Seedance 2.6 |
| `bett.mp4` (5 s) | `8f5bf0ac-225d-4c53-b267-d31d3e0121f2` | Seedance 2.6 |
| `krete.mp4` (4 s) | `1abb7176-f433-495c-9889-a4e92953d6a1` | Seedance 2.6 |
| `stimme-a.mp3`, `stimme-b.mp3` (versioniert) | Stimme «Nora», `d081b915-6623-4a44-bacf-80d0f1c90a03` | Eleven v4 |

Startbilder: `94c853f4-2fab-439e-86e1-ac65282fbef4` (leerer Weg), `eed6b586-5731-416f-9e85-16852a7e8b6a` (Flut),
`19921d5d-9f4d-4c1e-b336-bc70c89ec8b1` (Bett), `728add6e-d627-48d4-9bc9-5d76cd149ceb` (Krete), alle Seedream 5.5 oder Nano Banana 3.
Die Musik ist eigene (`ton/immer.js` auf `ton/synth.js`), die Geräusche stammen aus den Filmszenen.
