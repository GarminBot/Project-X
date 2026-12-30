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
