---
# Sniixx in KI-Apps (MCP, web/lib/mcp/). Preise und Probezeit sind
# Platzhalter aus lib/zahlen.ts (web/lib/mcp/zugang.ts) — nie tippen.
# Die Anleitung je App steht wortgleich mit dem Sinn der Seite /ki in der App;
# aendert sich ein Menue bei Claude oder ChatGPT, beides nachfuehren.
kicker: KI-Apps
seitentitel: Dein Training in Claude und ChatGPT (MCP)
titel: Dein Training in Claude und ChatGPT.
untertitel: Verbinde Sniixx mit deinem KI-Assistenten und frag ihn nach Plan, Trainings und Erholung. {{mcp_probe_tage}} Tage gratis, danach {{mcp_preis_monat}} CHF im Monat. Im Sniixx-Coach inbegriffen.
beschreibung: Sniixx als MCP-Server: Trainingsplan, Trainings, Schlaf und HRV in Claude, ChatGPT und Cursor. {{mcp_probe_tage}} Tage gratis, im Coach inbegriffen.
---

## Was es ist

Sniixx ist ein MCP-Server. MCP steht für Model Context Protocol, einen offenen Standard, über den KI-Assistenten wie Claude oder ChatGPT die Daten und Werkzeuge anderer Dienste nutzen. Verbindest du Sniixx, kennt dein Assistent deinen Trainingsplan, deine Trainings, deinen Schlaf, deine HRV und deine Wettkämpfe — und greift im Gespräch darauf zu, wenn deine Frage es braucht.

## Was dein Assistent damit kann

- **Fragen beantworten:** „Wie war meine Trainingswoche?“, „Wie hat sich meine HRV seit dem Marathon entwickelt?“, „Was steht morgen an?“
- **Den Plan ändern:** eine Einheit verschieben, einen Ruhetag einbauen, einen Wettkampf eintragen. Jede Änderung läuft durch dieselbe Prüfung wie im Chat mit dem Sniixx-Coach: Abstand zwischen harten Tagen, Kraft in der Woche, deine festen Termine.
- **Eintragen:** ein Training ohne Uhr, eine Mahlzeit, Gewicht oder Schlaf.
- **Auf die Uhr legen:** eine geplante Einheit auf die Garmin-Uhr schicken.

Ob dein Assistent Einträge ändern darf oder nur lesen, entscheidest du beim Verbinden.

## Welche Daten

Alles, was Sniixx von deiner Uhr und deinen Apps hat, zusammengeführt wie in der App: eine Einheit, die zwei Geräte liefern, steht einmal da. Dazu die Trainingsbelastung, gerechnet wie auf der Analyse-Seite der App. Aufzeichnungen, die nur von Strava kommen, gibt Sniixx nicht an KI-Apps weiter — das erlauben Stravas Regeln nicht.

## So verbindest du

1. Bei Sniixx ein Konto anlegen, falls du noch keins hast, und deine Uhr oder Trainings-App verbinden.
2. In der App unter „KI-Apps“ die Adresse kopieren.
3. In Claude unter „Customize“ › „Connectors“ einen eigenen Connector hinzufügen; in ChatGPT im Browser in den Einstellungen den Entwicklermodus einschalten und eine eigene App anlegen. Die Adresse einfügen, bei Sniixx anmelden, erlauben.

Claude Code, Cursor und andere Apps, die MCP mit Anmeldung können, verbinden sich über dieselbe Adresse. Im Gratis-Plan von Claude geht ein eigener Connector. Welche Pläne bei ChatGPT eigene Apps können und ob sie dort auch ändern dürfen, legt OpenAI fest.

## Preis

{{mcp_probe_tage}} Tage gratis ab der ersten Verbindung, ohne Karte. Danach {{mcp_preis_monat}} CHF im Monat oder {{mcp_preis_jahr}} CHF im Jahr, jederzeit zum Ende der Periode kündbar.

Das Abo umfasst nur die Verbindung mit KI-Apps. Neue Daten liest dein Assistent, die Auswertungen in der Sniixx-App gehören zum Coach: ohne ihn bleibt die App nach der Probezeit auf dem Stand stehen, an dem der Sync endet.

Mit dem Sniixx-Coach ({{preis_monat}} CHF im Monat) ist alles inbegriffen. Dazu kommen dann der Coach im Chat, auf Telegram und WhatsApp, die Morgennachricht und ein Plan, den Sniixx für dich schreibt und jede Woche weiterführt.

## Deine Daten

Deine Daten liegen in Zürich. Was dein Assistent abruft, verarbeitet danach sein Anbieter nach eigenen Regeln — bei Claude Anthropic, bei ChatGPT OpenAI. In der App siehst du jede verbundene App und trennst sie mit einem Klick. Mehr in der [Datenschutzerklärung](/datenschutz).
