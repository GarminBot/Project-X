---
# Jede Zahl hier ist ein Platzhalter aus lib/zahlen.ts (web/lib/abo.ts,
# web/lib/probezeit.ts, web/lib/empfehlungen.ts). Eine getippte Zahl vor
# "CHF" laesst tests/zusagen.test.mjs fallen.
kicker: Preise
seitentitel: Individueller Trainingsplan: Preise und Abo
titel: Ein Preis, zwei Laufzeiten.
untertitel: {{probezeit_tage}} Tage kostenlos, ohne Karte. Danach {{preis_monat}} CHF im Monat oder {{preis_jahr}} CHF im Jahr — bezahlt mit TWINT oder Karte.
beschreibung: Was ein individueller Trainingsplan bei Sniixx kostet: {{preis_monat}} CHF pro Monat oder {{preis_jahr}} CHF pro Jahr, nach {{probezeit_tage}} Tagen Probezeit ohne Karte. Kündbar zum Periodenende.
link: Alles zu Preisen und Abo
---

## Die Probezeit

{{probezeit_tage}} Tage, ohne Karte. Sie beginnt, wenn du die Einrichtung abgeschlossen hast — nicht schon bei der Registrierung. Hast du eine Einladung von jemandem, der Sniixx schon nutzt, kommen nach der ersten Zahlung deines Abos {{bonus_tage}} Tage gratis dazu.

Schliesst du früher ab, verlierst du nichts: die restlichen Probetage laufen vorne dran, die erste Belastung kommt erst danach. Dafür hinterlegst du beim Abschluss ein Zahlungsmittel; belastet wird es erst am Ende dieser Tage.

## Nach der Probezeit

Ohne Abo pausiert der Coach: keine Nachrichten, kein Chat, kein neuer Plan. Deine Daten bleiben, der Abgleich mit deinen Geräten läuft noch {{sync_nachlauf_tage}} Tage weiter — ein späterer Abschluss hat dann keine Lücke. Export und Löschung gehen jederzeit. Es wird nichts abgebucht, weil keine Karte hinterlegt ist.

## Zahlung und Kündigung

Bezahlt wird mit TWINT oder Kreditkarte, über Stripe. Mit TWINT bestätigst du das Abo einmal in der TWINT-App; die Verlängerungen bucht Stripe danach von dort ab. Deine Zahlungsdaten gibst du bei Stripe ein, Sniixx sieht sie nie. Die Rechnung kommt per E-Mail.

Kündbar jederzeit zum Ende der laufenden Periode, über das Kundenportal in der App. Danach wird nichts mehr belastet; der Zugang bleibt bis zum Periodenende. Schlägt eine Zahlung fehl, bleibt der Zugang {{zahlungsverzug_tage}} Tage bestehen, dann pausiert der Coach, bis die Zahlung nachgeholt ist.

## Freunde einladen

Über deine Abo-Seite erzeugst du Einladungen. Wer sich damit registriert und ein Abo abschliesst, bekommt nach der ersten Zahlung {{bonus_tage}} Tage gratis dazu. Behält diese Person ihr Abo nach der ersten Zahlung mindestens {{haltefrist_tage}} Tage, bekommst du {{belohnung_tage}} Gratistage im Wert von {{belohnung_chf}} CHF als Guthaben auf deine nächste Rechnung — bis zu {{max_belohnungen_jahr}} Mal im Jahr. Voraussetzung ist, dass du selbst ein bezahltes Abo hast. Die Einzelheiten stehen in den [AGB](/agb).
