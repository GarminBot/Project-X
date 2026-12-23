# Werbeclips im Stil der Testwebsite (23.12.2026)

Sieben Anzeigen (12 bis 18 s) und zwei Kurzfassungen (6 s) für Reels, Stories und TikTok: 1080 × 1920, 24 Bilder je Sekunde, mit Ton.
Stil: schwarzweiss, ein rotes Ding je Bild (Socken, Mütze), Schnitt im Winkel der Marke (14°), Teko und Saira, Filmkorn.
Schwarz ist die Welt des Athleten, Weiss die des Coachs.

| Id | Titel | Idee | Schlägt mit |
|---|---|---|---|
| `ZweiWelten` | Run like a rebel | Derselbe Sprint im Regen und im Labor, am Ende gleichzeitig | 160 |
| `ZweiWeltenKurz` | Zwei Welten, 6 s | Vom Regen ins Labor mitten im selben Schritt | 160 |
| `BrichDenPlan` | Brich den Plan | Match, kurze Nacht, Sitzung: der Coach rechnet neu | 150 |
| `HeuteNicht` | Heute nicht | Motivationsvideo, bis der Coach bremst | 120 |
| `NeunSportarten` | Ride like a rebel | Neun Sportarten mit Zähler, ein Coach | 174 |

Zu den Festtagen, mit Ablaufdatum:

| Id | Idee | Einsetzen |
|---|---|---|
| `FondueChinoise` | Drei Tage dasselbe Essen, danach 30 Minuten locker mit Oma, sie ist schneller | 24. bis 30. Dezember |
| `VergissVorsaetze` | Die Liste brennt, drei Vorsätze werden gestrichen, am 1. Januar läuft er | 30. Dezember bis 6. Januar |
| `ErsterJanuar` | Dasselbe Gym am 1. Januar, 15. Januar und 2. Februar: am Ende ist nur noch sie da | ab 1. Januar |
| `ErsterJanuarKurz` | dasselbe in 6 s | ab 1. Januar |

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

- **«Filmszenen: KI-generiert» steht im Bild**, solange eine erzeugte Szene läuft (`KiHinweis`, AI Act Art. 50). Auf hellem Grund den Hinweis nach oben setzen (`oben`, `links`).
- **Der Titel verdeckt nie den Witz.** Wo Gesichter in der Mitte sind, stehen Datum und Wort oben, mit `Decke` darunter.
- **Umlaut in der unteren Zeile:** `luft` an der Zeile setzen, sonst laufen die Punkte in die Zeile darüber.
- **App-Bild:** Der Wochenkopf im Demo-Konto zeigt «KW 40». In datierten Clips beginnt der Ausschnitt darunter (ab 2800).
- **Sichere Fläche:** Text zwischen y 270 und 1250. Ab y 1000 abwärts rechts nur bis x 850, dort liegen die Knöpfe von Instagram.
- **Echt bleiben die App-Ansichten** (`public/screens`) und die Zahlen daraus. Die Szenen und Menschen sind mit KI erzeugt, das steht auf der Schlusskarte. Beim Hochladen zusätzlich das KI-Label der Plattform setzen.
- **Keine fremden Marken:** erkennbare Zeichen auf Schuhen und Stiefeln sind in `werbung-farbe.mjs` (Feld `weg`) abgedeckt. Neue Aufnahmen darauf prüfen, in voller Grösse.
- **Ton für das Handy:** unter 350 Hz gibt ein Handylautsprecher fast nichts wieder. `ton/baender.mjs` misst das; der Abstand zwischen «gesamt» und «Handy» soll unter 6 dB liegen. Ziel: −14 LUFS, wahre Spitze unter −1 dBTP.
- **Speicher:** nur einen Film auf einmal rendern, zwei gleichzeitig füllen die 8 GB.

## Herkunft

- Aufnahmen und Musik: Higgsfield (Kling 4.5, Seedance 2.6, Musikmodell), 23.12.2026, 454 Credits (354 für die ersten fünf, 100 für die Festtage). Rohdaten liegen in `werbung-roh/` (nicht im Git, zu gross).
- Schriften Teko und Saira: SIL Open Font License, Lizenztexte in `public/fonts/`.
- Schläge, Nachrichtenton, Wischer und Klatscher: selbst gerechnet in `ton/werbung.mjs`.
