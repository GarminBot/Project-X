# Reels «Gleiche Frage»

Stand 02.11.2026. Instagram-Reels, in denen Fynn dieselbe Frage einem Chatbot
und Sniixx stellt — gedreht mit seinem eigenen Konto, geschnitten in Remotion.
Folge 5 hat ihren eigenen Schnitt (`GleicheFrage.tsx`); ab Folge 1 schneidet
`Schnitt.tsx` jede Folge aus ihren Daten, als langen Schnitt und als Kurzschnitt.
Drehbuch, Spielregeln und Beschriftungen stehen im Postingplan (Instagram-
Werkstatt, Datei «Beschriftungen-und-Drehbuch.txt»); hier steht, wie der
Schnitt gebaut ist.

## Rahmen

| | |
|---|---|
| Format | 1080×1920, 30 fps, H.264 + AAC, 28.0 s (Folge 5) |
| Tempo | 128.57 BPM wie der Launch-Reel: ein Schlag 14 Bilder, jeder Schnitt auf einem Schlag |
| Aufnahmen | `public/gleiche-frage/f<N>/` (a = Chatbot, b = Sniixx, c = App-Ansicht), **nicht versioniert**: echte Chats |
| Daten je Folge | `src/gleiche-frage/folge<N>.ts` (Typ `Folge` in `folge.ts`): Szenen, Posen, Zeitkarten, Markierungen, Kamera, Urteile, Faktenkarten, Belege, Fazit. Bild und Ton lesen nur diese Datei. `folge<N>kurz.ts` = Kurzschnitt aus denselben Daten |
| Aufnahmen ab Folge 1 | Originale per Kabel (1180×2556, `quelle.ts` ORIGINAL), umgewandelt mit `-bf 0 -g 15 -r 30` (ohne B-Frames: sonst findet Remotions Compositor einzelne Bilder nicht, «No frame found at position …») |
| Bausteine | `src/gleiche-frage/teile.tsx` (Telefon mit Aufnahme oder Bildschirmfoto, Markierung, Urteil, Zeitraffer, VS), `Schnitt.tsx` (Haken, Bühne mit Kamera, Kopf, Faktenkarte, Fazit, Schluss) |
| Ton | `ton/gleiche-frage.js` (Klänge der Bild-Ereignisse), ab Folge 1 `ton/gleiche-frage-signatur.js` (die Ton-Signatur der Serie): `node ton/baue-ton.mjs --gleiche-frage=1 --stil=signatur` |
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

## Ab Folge 1: geschnitten nach der Recherche vom 02.11.2026

Vier Rechercheure haben virale KI-Vergleiche und Lauf-Videos zerlegt (Husk «ChatGPT
stoppt meine Meile» 9.9 Mio. Views, «fünf KIs, vier Fallschirme» 9.8 Mio., laufvivi
«Apple Watch vs. Garmin» je rund 490'000 auf Deutsch). Was sie gemeinsam haben und
was der Schnitt daraus macht:

- **Die Lage ab Bild 0.** Kein Vorspann: die Frage als ruhiger Textkasten (dunkel auf
  hell, wie ein Titel auf TikTok), beide Handys, wer antwortet, und unter den Handys je
  ein wörtlicher Ausschnitt, der den Unterschied zeigt.
- **Eine Frage, deren Antwort man prüfen kann**, und eine **Wendung**: Folge 1 die
  Annahme des Chatbots («etwa 50 km pro Woche») gegen den Wert in der App (18.5 km,
  Faktenkarte), Folge 4 zwei Zahlen (18,5 und 41 km), die beide stimmen.
- **Je Antwort wenige markierte Zeilen auf dem echten Bildschirm**, kein scrollender
  Textblock: die Kamera fährt heran (Zoom 1.6–2.0), der Rest ist abgedunkelt. Keine
  nachgetippten Zitatkarten mehr — die echte Zeile ist glaubwürdiger.
- **Kein Song.** Die grossen Beispiele laufen alle ohne Musik; ein Firmenkonto darf
  Trend-Songs ohnehin nicht nutzen, und laut einer Studie zu 10'000 Marken-TikToks
  (Paekivi/Karjus 2026) gehen Trend-Sounds mit weniger Likes einher. Stattdessen der
  Ton-Schnitt: unter dem Chatbot tickt eine Uhr, die Wendung bremst das Band ab, mit
  Sniixx kommt die **Signatur** (zwei Glocken, E6 und H6) und ein warmer Groove, im
  Fazit fällt alles weg, am Ende kommt die Signatur noch einmal — in jeder Folge gleich.
- **Hart enden, ohne Abspann:** Fazit, die Frage «Wer hat besser geantwortet?», dann
  Zeichen, die nächste Frage der Serie und sniixx.com. Das Video endet auf dem letzten Bild.
- **Zwei Schnitte je Folge:** der lange (25–27 s, Beweis in der App, Ziel: Speichern)
  und der Kurzschnitt (14–15 s, je Antwort zwei Zeilen, harter Schnitt, Ziel: Teilen).
- Eine Fassung «ohne Musik» je Schnitt (nur Klänge ohne Tonhöhe): darunter in Instagram
  leise ein Titel der Sound Collection, auf TikTok einer aus der Commercial Music
  Library — jeweils nur auf dieser Plattform, nie mit eingebrannter Musik hinüber.

Noch offen und laut Recherche das Stärkste: **Fynns Stimme oder Gesicht in den ersten
zwei Sekunden** («Gleiche Frage an einen Chatbot und an meinen Coach»). Zwei Sätze
aufs Handy sprechen, der Schnitt legt sie auf die ersten Schläge.

Fair bleiben gilt weiter (oben). Dazu, nach der unabhängigen Prüfung vom 02.11.:

- Was Fynn beim Chatbot anders getippt hat, steht **schon im Haken** offen (Folge 4:
  «letzte Woche», Chip unter der Frage) und noch einmal im Kopf, solange er antwortet.
- Eine Faktenkarte ist kein Zitat, sondern ein Wert aus der App mit Quelle. Wer ihn gegen
  eine Annahme des Chatbots stellt, markiert auch, was der Chatbot selbst dazu sagt (Folge 1:
  sein Grund «Garmin verlangt die Zwei-Faktor-Bestätigung» und seine Bitte um den echten
  Umfang) — auch im Kurzschnitt.
- Eine Markierung beginnt nicht mitten in einem Satz, der sich auf einen falschen Satz davor
  bezieht (Folge 4: erst ab «ab morgen», nicht ab «Damit steht die Woche gut da»).
- **Keine Retusche an Sniixx:** ein Anzeigefehler bleibt sichtbar (das Typ-Kürzel im Plan,
  auch in Folge 5 seit 02.11.). Abgedeckt wird nur der Name des Chatbots.
- **Ton ohne Wertung:** beide Teile gleich laut (höchstens 1 dB Unterschied), keine tickende
  Uhr unter dem Chatbot (in Folge 4 antwortete er schneller). Unterschied nur in der Klangfarbe.
- Bestätigungen (ein Beleg stimmt) in Grün wie die Urteile, nie in Rot.
- Orte und Namen nicht markieren (Spielregel 5); eine Aufnahme setzt so ein, dass oben kein
  Ortsname aus der Woche davor hereinragt (Folge 1, /plan ab 4.75 s).
- **Ohne Nummer im Bild** («Gleiche Frage»): gepostet wird in anderer Reihenfolge als gedreht.
  Am Ende steht die Frage der nächsten geposteten Folge — ändert sich die Reihenfolge, den
  Schluss anpassen.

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

# Ab Folge 1: langer Schnitt (1) und Kurzschnitt (1kurz), Ton-Signatur und Fassung ohne Musik
node ton/baue-ton.mjs --gleiche-frage=1 --stil=signatur --spitze=-1.0   # public/ton/gleiche-frage-1-signatur.wav
node ton/baue-ton.mjs --gleiche-frage=1 --ohne-musik                    # public/ton/gleiche-frage-1-klaenge.wav
node werkzeug/gleiche-frage.mjs 1 --video
node werkzeug/mischen.mjs out/gleiche-frage-1.mp4 out/gleiche-frage-1-signatur.mp4 --ton=public/ton/gleiche-frage-1-signatur.wav
node werkzeug/gleiche-frage.mjs 1kurz --video    # dasselbe mit 1kurz (folge1kurz.ts)
```
