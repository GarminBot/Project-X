# Produkt-Anzeige «Dein Trainingsplan kennt dein Leben nicht»

20 Sekunden für bezahlte Werbung auf Meta und TikTok. Die erste Anzeige, die nur die echte App zeigt: keine Menschen, keine KI-Bilder, keine Stimme. Verständlich ohne Ton.

| Zeit | Bild | Satz |
|---|---|---|
| 0.0–3.0 s | eine starre Woche, drei Termine kommen dazwischen | A: «Dein Trainingsplan kennt dein Leben nicht.» · B: «Montag geplant. Mittwoch überholt. Kennst du?» |
| 3.0–7.0 s | die App: Morgennachricht des Coachs | «Dein Coach schon.» · «Er sieht, wie du geschlafen hast.» |
| 7.0–12.0 s | eine Nachricht an den Coach, seine Antwort | «Kommt etwas dazwischen? Schreib es ihm.» · «Er plant um.» |
| 12.0–15.0 s | der Samstag vorher und nachher, Änderung beschriftet | «Und dein Samstag passt.» |
| 15.0–16.5 s | Analyse | «Laufen, Rad, Triathlon.» |
| 16.5–20.0 s | Schlusskarte | «14 Tage kostenlos testen» · «Ohne Karte · sniixx.com» |

Zeiten und Sätze stehen nur in `src/anzeige/daten.ts`; Bild, Musik und Prüfung lesen dieselbe Datei.

## Bauen

1. **App filmen** mit dem [product-demo-agent-toolkit](https://github.com/chapter-dev-pty-ltd/product-demo-agent-toolkit) (0.4.0). Das Toolkit filmt nur Fenster am Rechner. Für die Handyansicht lief eine kleine Hüllseite, die die App in 400 × 800 Punkten zeigt und verdoppelt. Demo-Konto: `aufnahme/saat-januar.mjs`. Die Antwort des Coachs ist einmal echt entstanden und danach für jede Aufnahme dieselbe, Wort für Wort (ausgewählt aus sechs Versuchen, sie dauerte 9 s; im Film gerafft). Der Plan danach ist der, den er dabei gespeichert hat. Die Hüllseite hielt den Chat beim Mitrollen im Bild; in der App rollte an dem Tag nach der Antwort noch die ganze Seite weg (`CoachChat.tsx`, `scrollIntoView`).
2. Die Aufnahmen liegen in `public/anzeige/` (lokal), ihre Schnitte in `src/anzeige/aufnahmen.ts`.
3. `node ton/baue-ton.mjs --anzeige`
4. `node werkzeug/anzeige.mjs LebenHoch MontagHoch LebenFeed MontagFeed LebenQuer`
5. `node ton/anzeige-mischen.mjs LebenHoch MontagHoch LebenFeed MontagFeed LebenQuer` legt die Musik darunter, −14 LUFS.
6. Den fertigen Film messen: `node anzeige/pruefe-film.mjs out/anzeige/fertig/*.mp4` (Länge, Bewegung ab Bild 0, Stillstand, Schwarz, Lautheit). Die Messung sieht keine überlappende Schrift: jede Fassung zusätzlich ansehen, vor allem den Einstieg.
7. Texte prüfen: `cd web && node --experimental-strip-types --import ./tests/register.mjs ../video/anzeige/pruefen.mjs`

Die Texte für den Anzeigenmanager stehen in `anzeige/anzeigentexte.json`. Musik und Klänge sind eigene Synthese (`ton/anzeige.js`), also ohne Lizenzfrage für bezahlte Werbung.

## Filme mit fester Besetzung

21.5 Sekunden, nur 9:16. Eine echte Geschichte aus der App, erzählt mit einer von drei erfundenen Personen: **Lea, Jan und Mia wechseln sich ab** (Fynn, 30.12.2026: «auch andere personen verwenden, abwecheseln»). Alle drei sind mit Higgsfield erzeugt, das Demo-Konto trägt im Film ihren Namen.

| Film | Person | Geschichte | Was der Coach wirklich getan hat |
|---|---|---|---|
| C `LeaHoch` | Lea | Turnier am Samstag um 14 Uhr | 60 statt 90 Minuten Rad |
| D `JanHoch` | Jan | kaum geschlafen, am Abend Intervalle | schlägt den Tausch vor, nach einem Tipp auf «Ja, tauschen» sind die Intervalle am Donnerstag |
| E `HotelHoch` | Lea | im Hotel, das Velo ist zu Hause | 60 Minuten Laufen statt 90 Minuten Rad |
| F `MiaHoch` | Mia | erkältet | beide Läufe von heute fallen weg, die Intervalle vom Donnerstag werden locker |

| Zeit | Bild |
|---|---|
| 0.0–3.0 s | die Person und was dazwischenkommt, drei Schnitte |
| 3.0–7.0 s | sie schreibt dem Coach |
| 7.0–14.0 s | die echte App: Nachricht, Antwort, Plan vorher und nachher |
| 14.0–18.0 s | was sie stattdessen tut, zwei Szenen |
| 18.0–21.5 s | Schlusskarte |

- **Bauen:** `node ton/baue-ton.mjs --anzeige=<lea|jan|hotel|mia>`, `node werkzeug/anzeige.mjs <Id>`, `node ton/anzeige-mischen.mjs <Id>` (je Film einzeln, jeder hat eigene Musik). Sätze in `FOLGEN` (`src/anzeige/daten.ts`), Szenen und Schnitte in `src/anzeige/personen.ts`, App-Aufnahme und Kamera in `src/anzeige/aufnahmen.ts`.
- **Neue Geschichte aufnehmen:** `FIGUR=<jan|hotel|mia> node aufnahme/saat-januar.mjs` füllt das lokale Demo-Konto. Dann den echten Coach fragen, **seine** Antwort aufzeichnen und erst danach die Sätze schreiben. Jans erste Antwort kürzte nur die Intervalle, weil das Demo-Konto drei schlechte Nächte hatte statt einer; die Daten müssen zur Geschichte passen, nicht der Satz zum Wunsch.
- **Szenen** liegen lokal in `public/anzeige/<szene>-1.mp4` bis `-4.mp4`: Startbild mit Seedream 5.5 aus Porträt und einer ersten Szene als Referenz, bewegt mit Kling 4.5 (1080p, 2.5 Credits je Sekunde). Je Film rund 45 Credits. Szene 3 und 4 erst drehen, wenn die Antwort des Coachs feststeht.
- **Regeln für die Personen:** erwachsen, erfunden, keiner echten Person nachgebildet, keine Aussagen über eigene Erfolge. Erkennungszeichen ist das dunkelrote Oberteil ohne Aufdruck. Bei Krankheit keine Diagnose und kein Versprechen.
- **Kennzeichnung:** «Filmszenen: KI-generiert» steht, solange erzeugte Szenen laufen, dazu das KI-Zeichen der Plattform beim Hochladen. Die App-Ansicht bleibt echt.
- **Marken:** jede Szene in voller Grösse ansehen. Entfernt mit `delogo`: ein erfundenes Schild am Velo (lea-1) und Linien auf dem Laufschuh, die an ein Markenzeichen erinnerten (jan-1).
- **Planwechsel:** ab Film D springt die Kamera sofort auf den Tag, um den es geht, und nach 22 Bildern (`WECHSEL`) steht die Änderung. Vorher sah man zuerst fremde Tage, und das Ergebnis stand nur eine Sekunde. Wird im Chat ein Vorschlag angetippt, liegt vorher das Licht auf dem Knopf.
- **Dunkle Szenen:** jan-4 ist nach dem Lichtlöschen leicht aufgehellt (`eq=gamma=1.32:contrast=1.08`), damit das Gesicht auf dem Handy erkennbar bleibt. `pruefe-film.mjs` meldet bei Film D trotzdem «schwarz 546»: ein einziges Bild in der Abblende zur Schlusskarte, angesehen und in Ordnung. Jede andere Meldung ist ein Fehler.
- **Titel nie über Gesichter:** Zoom mit Blickpunkt am oberen Rand (`y: 0`) schiebt den Kopf nach unten.
- **Schuss auf dem Feld (Film C):** gleich nach dem Ball wegschneiden, der Nachschritt wirkt unnatürlich.

## Mit Stimme (Probe)

`node ton/anzeige-stimme.mjs LebenHoch <Lesung.mp3> <Schnitte.json> <Ziel.mp4>` legt eine gesprochene Fassung unter einen fertigen Film: Die Musik weicht unter jedem Satz um 9 dB. Die Probe vom 30.12.2026 spricht eine Computerstimme (Eleven v4 über Higgsfield); auch sie braucht das KI-Zeichen.
