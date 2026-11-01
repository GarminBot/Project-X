# Reels «Gleiche Frage»

Stand 01.11.2026. Instagram-Reels, in denen Fynn dieselbe Frage einem Chatbot
und Sniixx stellt — gedreht mit seinem eigenen Konto, geschnitten in Remotion.
Drehbuch, Spielregeln und Beschriftungen stehen im Postingplan (Instagram-
Werkstatt, Datei «Beschriftungen-und-Drehbuch.txt»); hier steht, wie der
Schnitt gebaut ist.

## Rahmen

| | |
|---|---|
| Format | 1080×1920, 30 fps, H.264 + AAC, 28.0 s (Folge 5) |
| Tempo | 128.57 BPM wie der Launch-Reel: ein Schlag 14 Bilder, jeder Schnitt auf einem Schlag |
| Aufnahmen | `public/gleiche-frage/f<N>/` (a = Chatbot, b = Sniixx, c = App-Ansicht), **nicht versioniert**: echte Chats |
| Daten je Folge | `src/gleiche-frage/folge<N>.ts`: Szenen, Posen der Handys, Zeitkarten, Zitate, Urteile, Markierungen, Cues. Bild und Ton lesen nur diese Datei |
| Bausteine | `src/gleiche-frage/teile.tsx` (Telefon mit Aufnahme, Zitatkarte, Markierung, Urteil, Zeitraffer, VS) |
| Ton | `ton/gleiche-frage.js`, gebaut mit `node ton/baue-ton.mjs --gleiche-frage=N` |
| Sicherheitszonen | oben 200 px frei, unten ab 1440 px nichts Wichtiges, rechts 140 px frei |

## Ablauf (Folge 5)

| Schläge | Szene | Was passiert |
|---|---|---|
| 0–6 | Haken | Die Frage steht ab Bild 0 gross, beide Handys mit ihrer Antwort, «VS» schlägt auf Schlag 2 ein |
| 6–22 | Chatbot | Frage geschickt, Nachdenken und Scrollen im Zeitraffer (angeschrieben), vier wörtliche Zitate, Urteile «Gut erklärt» und «Kennt dein Ziel» |
| 22–38 | Sniixx | Antwort, drei markierte Stellen (Rest abgedunkelt), fünf Zitate, Urteile «Gut erklärt» und «Kennt dein Training» |
| 38–46 | Plan | Wischen zur nächsten Woche, die Tage leuchten nacheinander auf (locker/Kraft), «6× locker · 1× Kraft» |
| 46–54 | Fazit | «Erklären: unentschieden. Sniixx kennt dazu dein Training und plant danach.» |
| 54–60 | Ende | Hängebrücke, «Gleiche Frage. Du entscheidest.», sniixx.com, Link in Bio |

## Fair bleiben (Spielregeln aus dem Drehbuch, im Schnitt umgesetzt)

- Beide bekommen gleich viel Zeit (16 Schläge), gleich viele Urteile (zwei), und die Urteile
  stehen gleich lange im Bild.
- Das Warten ist bei **beiden** herausgeschnitten; beide steigen mit der Frage oben und der Antwort
  darunter ein. Schneller als echt läuft nur, was als «Zeitraffer» angeschrieben ist (hier das
  Durchscrollen der langen Chatbot-Antwort) — bis zu ihrem letzten Satz.
- Zitate nur **wörtlich** aus der Aufnahme, in «…»; was fehlt, steht als «…». Zahlen in Weiss, Rot
  nur als Akzent der Marke.
- Name und Logo des Chatbots stehen nur beim Tippen (und in Folge 5 ab 53.9 s als Fusszeile) im
  Bild: diese Teile kommen nicht in den Schnitt. Die Frage zeigt der Haken selbst.
- «Fynns eigenes Konto» steht, sobald echte Sniixx-Daten im Bild sind — auch schon im Haken.
- Das Fazit sagt nur, was im Video zu sehen ist. Folge 5: Die gezeigte Woche stand schon vor der
  Frage (Entlastungswoche) — deshalb «Und im Plan» und «plant auch so», nicht «danach».

## Musik: keine Chart-Hits (Stand 01.11.2026, recherchiert)

- Sniixx ist eine Firma: Auf Instagram bekommt ein Business-Konto in der Regel nur die lizenzfreie
  **Meta Sound Collection**. Auch wenn die App einen Hit anzeigt, ist die lizenzierte Bibliothek laut
  Meta nur für «persönliche, nicht kommerzielle Nutzung» (Musik-Richtlinien seit 26.03.2024). Ein
  Wechsel zu Creator ändert die Rechte nicht. Auf TikTok haben Business-Konten nur die Commercial
  Music Library (gilt nur innerhalb von TikTok).
- Einen Hit selbst ins Video schneiden: Rights Manager erkennt ihn, Ton stumm, Sperre möglich,
  Abmahnung nach URG. Auch ein Nachbau der Hit-Melodie braucht die Zustimmung (URG Art. 11).
- Deshalb drei Fassungen je Folge, derselbe Schnitt: zwei **eigene Songs im Trend-Stil**
  (`ton/gleiche-frage-stile.js`: Dembow, Phonk — Stil ja, fremde Melodie nein) und eine **ohne Musik**
  (nur Effekte ohne Tonhöhe, `--ohne-musik`), unter die man in Instagram einen Titel der Sound
  Collection legt. Die alte Musik (`ton/gleiche-frage.js` ohne Option) klingt wie der Launch-Reel
  (gleiche Instrumente, d-Moll) — Fynn: «haben wir schonmal verwendet».

## Fallen

- **`<Freeze>` kappt das Bild auf die Länge der Komposition.** Sekunde 52 einer
  Aufnahme wurde in einem 28-s-Reel stillschweigend zu 27.97 (kein Fehler, nur
  ein falsches Bild). `Telefon` startet deshalb auf jedem Bild eine
  `<Sequence from={f} durationInFrames={1}>` mit `startFrom` = gewünschtes Bild.
  Gefunden über `werkzeug/gf-pruefbild.mjs` (Remotion-Bild gegen ffmpeg-Bild).
- **WhatsApp verkleinert Bildschirmaufnahmen auf 384×848.** Die Koordinaten in
  `folge<N>.ts` sind in diesen Pixeln; die Originale (1179×2556) skalieren
  gleich, nur die Dateien tauschen. Originale verlustfrei: USB-Kabel (Explorer →
  iPhone → DCIM) oder in WhatsApp als «Dokument» senden.
- **Eine Antwort scrollt nach dem Erscheinen nach.** Markierungen nur auf ein
  Bild setzen, auf dem die Aufnahme steht, und die Zeilen dort messen (helle
  Spalten je Zeile), nicht schätzen.
- Die echte Statusleiste (Uhr, roter Aufnahme-Punkt) deckt ein Streifen im Grund
  der App ab; das Handy zeichnet darüber seine eigene (`statusFarbe`).

## Bauen

```bash
cd video
node ton/baue-ton.mjs --gleiche-frage=5 --stil=dembow   # eigener Song A -> public/ton/gleiche-frage-5-dembow.wav
node ton/baue-ton.mjs --gleiche-frage=5 --stil=phonk    # eigener Song B
node ton/baue-ton.mjs --gleiche-frage=5 --ohne-musik    # nur Effekte (Song kommt in Instagram dazu)
node werkzeug/mischen.mjs out/gleiche-frage-5.mp4 out/gleiche-frage-5-dembow.mp4 --ton=public/ton/gleiche-frage-5-dembow.wav
node ton/baue-ton.mjs --gleiche-frage=5          # die erste Musik (klingt wie der Launch-Reel, nicht mehr verwenden)
node ton/analyse.mjs --gleiche-frage=5           # LUFS, Spitze, Einschläge gegen die Cues
node werkzeug/gleiche-frage.mjs 5 --standbilder=0,36,190,430,600,700,800
node werkzeug/gleiche-frage.mjs 5 --video        # out/gleiche-frage-5.mp4 (Bild stumm, Ton über mischen.mjs)
```
