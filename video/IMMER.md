# Anzeige «Irgendwas ist immer»

15 Sekunden, 1080×1920, 30 Bilder, für Meta und TikTok (bezahlt). Idee: Der Plan ist nie das Problem, das Leben ist es.
Turnier, Umzug, Überstunden, Erkältung: eine Nachricht an den Coach, und die Woche passt wieder.

Das ist die zweite Fassung. Die erste (Flut aus Fussbällen, Bett auf dem Laufweg, Krete, ohne Menschen) hat Fynn am 22.12.2026
abgelehnt: «das sieht zu sehr nach ki aus. es dürfen schon auch leute zu sehen sein, oder zumindest teile von menschen.»
Damit gilt «keine KI-Menschen» (AUFTRAG-MARKETING-AGENTUR.md) für diese Anzeige nicht. Sonst bleibt die Regel, wie sie ist.

Ziel-Adresse: `https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=immer-winter-2026&utm_content=immer-turnier`

## Ablauf

| Zeit | Bild | Text |
|---|---|---|
| 0–1 | Schuss im Matsch, Logo oben links bis 3 s | «Samstag Turnier.» ab Bild 0 |
| 1–2.5 | er steht im Flur, Ball unter dem Arm, Laufschuhe in der Hand, schaut ratlos in die Kamera | «Und mein Longrun?» |
| 2.5–4.5 | Sofa klemmt im Treppenhaus, Überstunden in der Küche, sie niest | «Irgendwas ist immer.» |
| 4.5–5 | er sitzt am Boden und tippt, die Musik reisst ab | «Schreib es deinem Coach.» |
| 5–9.1 | App-Ansicht aus dem Demo-Konto, er bleibt unscharf dahinter | «Eine Nachricht. Der Plan ist neu.» |
| 9.1–10 | er schmunzelt | |
| 10–12.5 | Lauf von hinten, Pfütze, Selfie | «Dein Coach denkt voraus. Du trainierst.» |
| 12.5–15 | Schlusskarte dunkel, Original-Logo | «14 Tage kostenlos testen», «Ohne Karte · sniixx.com» |

## Regeln, die man sonst verletzt

- **Nach Handy aussehen, nicht nach Kino.** Normale Leute, volle Räume, graues Licht, Echtzeit, harte Schnitte. Keine Zooms, Blitze oder
  Lichteffekte über dem Film. Kinolook, Nebelmeer und surreale Bilder waren der Grund für die Ablehnung.
- **Die Leute sind erfunden.** Nie als Kunden, Tester oder mit einem Ergebnis zeigen oder zitieren.
- **Jede Szene Bild für Bild nach Marken absuchen.** Das Modell malt von sich aus bekannte Zeichen auf Hosen, Schuhe und Pullover
  (in «kick» übermalt, siehe `ZEICHEN` in `werkzeug/immer-szenen.py`; in «kueche» steht ab 1.9 s Schrift auf dem Pullover, darum endet das Stück vorher).
- **Logo nur aus [`marke/logo/`](../marke/logo/LIESMICH.md)**, als Datei eingebunden (`public/logo/`), nie als nachgebaute Pfade.
- **«Filmszenen: KI-generiert» bleibt im Bild**, solange eine KI-Szene läuft (AI Act Art. 50, AUFTRAG-MARKETING-AGENTUR.md).
  Beim Hochladen zusätzlich den KI-Schalter der Plattform setzen.
- **Hellrot im Text nur für das Problem** (Longrun?), nie für die Lösung.
- Jeder Satz geht durch `pruefeText` (`web/lib/marketing/pruefung.ts`). Ändert sich die Probezeit, stimmen Knopf und Stimme nicht mehr.
- Nichts Wichtiges unter 1440 px und in den rechten 140 px, oben 200 px frei ([REEL.md](REEL.md)).

## Neu bauen

```bash
cd video
python werkzeug/immer-szenen.py <Ordner mit den neun Originalen>   # nur, wenn public/immer/*.mp4 fehlen; braucht opencv-python-headless
node werkzeug/immer.mjs ImmerTurnier                               # Bild, stumm (rund 80 s)
node ton/baue-ton.mjs --immer=ja && node ton/immer-mischen.mjs     # out/immer/sniixx-immer-turnier.mp4, mit und ohne Stimme
                                                                   # braucht ein vollständiges ffmpeg im Pfad (afade, acompressor, alimiter, ebur128); das von Remotion reicht nicht
```

`node werkzeug/immer.mjs ImmerTurnier --bilder=0,75,240` macht Standbilder. Zeiten, Sätze und Schnittliste stehen nur in
`src/immer/daten.ts`; Bild, Musik und Originalton lesen sie dort. Wer dort etwas verschiebt, schiebt die Stimme in
`ton/immer-mischen.mjs` (`STIMME`) mit.

Die Originale haben 24 Bilder pro Sekunde, der Film 30. `immer-szenen.py` rechnet Zwischenbilder in Echtzeit: Schneller abspielen sieht bei
Menschen gehetzt aus. Der Bewegungsfluss ist absichtlich stark geglättet, sonst reissen schnelle Schuhe auseinander.

## Quellen (Higgsfield)

Rund 42 Credits für diese Fassung, 107 für die abgelehnte. Verfahren: Standbild mit Soul V2, Stil «Old smartphone» (0.12 Credits), Fehler und Marken
mit Seedream 5.5 korrigiert (1 Credit), dann mit Grok Imagine Video 1.5 Lite bewegt (1 Credit je Sekunde, 720×1280, mit Ton).
Die Originale liegen nicht im Repo, sie sind bei Higgsfield über die Kennung abrufbar.

| Datei | Kennung | Länge |
|---|---|---|
| `kick.mp4` | `342bab4a-2815-4cfe-b396-ddaa23dc3a94` | 3 s |
| `flur.mp4` | `4de226bf-3d26-4152-b0e1-107ebc3917ac` | 3 s |
| `sofa.mp4` | `337d9e7e-6684-4320-ae10-a14566f0cea1` | 3 s |
| `kueche.mp4` | `f35f2171-433f-4048-abba-5481a529a435` | 3 s |
| `niesen.mp4` | `05dcec47-c686-4352-a788-ea827fec9a2b` | 3 s |
| `tippen.mp4` | `7fac24e7-8ff7-41a1-8339-9976b961ea33` | 6 s |
| `strasse.mp4` | `a4e3b350-529e-4acd-ae78-32c0624d32da` | 3 s |
| `pfuetze.mp4` | `ac6f867c-353d-4910-985d-1dad4a1bfc0e` | 3 s |
| `selfie.mp4` | `f989531e-68ec-48da-8d75-ff7f471812c1` | 4 s |
| `stimme.mp3` (versioniert) | Stimme «Nora», `d081b915-6623-4a44-bacf-80d0f1c90a03`, Eleven v4 | |

Die Musik ist eigene (`ton/immer.js` auf `ton/synth.js`), die Geräusche sind der Originalton der Szenen (`*.m4a`, versioniert).
In «kick» rufen Zuschauer Englisch, dort bleibt nur der Schuss.
