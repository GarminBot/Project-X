# Werbeclips im Stil der Testwebsite (23.12.2026)

Vier Anzeigen (12 bis 15 s) und eine Kurzfassung (6 s) für Reels, Stories und TikTok: 1080 × 1920, 24 Bilder je Sekunde, mit Ton.
Stil: schwarzweiss, ein rotes Ding je Bild (Socken, Mütze), Schnitt im Winkel der Marke (14°), Teko und Saira, Filmkorn.
Schwarz ist die Welt des Athleten, Weiss die des Coachs.

| Id | Titel | Idee | Schlägt mit |
|---|---|---|---|
| `ZweiWelten` | Run like a rebel | Derselbe Sprint im Regen und im Labor, am Ende gleichzeitig | 160 |
| `ZweiWeltenKurz` | Zwei Welten, 6 s | Vom Regen ins Labor mitten im selben Schritt | 160 |
| `BrichDenPlan` | Brich den Plan | Match, kurze Nacht, Sitzung: der Coach rechnet neu | 150 |
| `HeuteNicht` | Heute nicht | Motivationsvideo, bis der Coach bremst | 120 |
| `NeunSportarten` | Ride like a rebel | Neun Sportarten mit Zähler, ein Coach | 174 |

## Bauen

```
node werkzeug/werbung-farbe.mjs                 Rohaufnahmen -> public/werbung/clip (nur Geändertes)
node ton/werbung.mjs [Id ...]                   Tonspuren -> public/werbung/ton
node werkzeug/werbung-rendern.mjs bogen <Id> 0,30,60 250    Bildbogen, zum Prüfen
node werkzeug/werbung-rendern.mjs film <Id>     Film -> out/werbung (einzeln, 3 bis 5 Minuten)
node werkzeug/werbung-rendern.mjs ton <Id>      nur den Ton tauschen
```

`src/werbung/schnitt.ts` ist die eine Quelle für Schnitt, Farbe und Ton. Wer dort eine Zeit ändert, lässt alle drei Schritte laufen.

## Regeln

- **Sichere Fläche:** Text zwischen y 270 und 1250. Ab y 1000 abwärts rechts nur bis x 850, dort liegen die Knöpfe von Instagram.
- **Echt bleiben die App-Ansichten** (`public/screens`) und die Zahlen daraus. Die Szenen und Menschen sind mit KI erzeugt, das steht auf der Schlusskarte. Beim Hochladen zusätzlich das KI-Label der Plattform setzen.
- **Keine fremden Marken:** erkennbare Zeichen auf Schuhen und Stiefeln sind in `werbung-farbe.mjs` (Feld `weg`) abgedeckt. Neue Aufnahmen darauf prüfen, in voller Grösse.
- **Ton für das Handy:** unter 350 Hz gibt ein Handylautsprecher fast nichts wieder. `ton/baender.mjs` misst das; der Abstand zwischen «gesamt» und «Handy» soll unter 6 dB liegen. Ziel: −14 LUFS, wahre Spitze unter −1 dBTP.
- **Speicher:** nur einen Film auf einmal rendern, zwei gleichzeitig füllen die 8 GB.

## Herkunft

- Aufnahmen und Musik: Higgsfield (Kling 4.5, Seedance 2.6, Musikmodell), 23.12.2026, 354 Credits. Rohdaten liegen in `werbung-roh/` (nicht im Git, zu gross).
- Schriften Teko und Saira: SIL Open Font License, Lizenztexte in `public/fonts/`.
- Schläge, Nachrichtenton, Wischer und Klatscher: selbst gerechnet in `ton/werbung.mjs`.
