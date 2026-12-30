# Sniixx (AI-Coach) — Kurzfassung für Claude

## Was das ist
Mehrbenutzer-Trainingscoach für Ausdauer- und Fitness-Sportarten (9 Sportarten), Marke „Sniixx Coach“, App unter app.sniixx.com, Website sniixx.com. Konzept: [KONZEPT.md](KONZEPT.md), Hosting: [DEPLOYMENT.md](DEPLOYMENT.md).

- `web/` — die App: Next.js 16 („Middleware“ heisst `proxy.ts`; vor Code die Doku unter `node_modules/next/dist/docs/` lesen, siehe `web/AGENTS.md`), TypeScript, Tailwind, Postgres/Drizzle (Supabase, Zürich), Anmeldung über Supabase Auth, Modelle über OpenRouter (gewählt nur in `lib/modelRouting.ts`).
- `site/` — die Website (statischer Export). `ios-sync/` — Sync-App für Apple Health und Health Connect. `marketing-arbeiter/` (Folien-Renderer), `druck/`, `video/` — Werbemittel. Das Marketing-Team läuft seit dem 28.12.2026 ausserhalb der App.

## Wo die Regeln stehen
- **[REGELN.md](REGELN.md)** — alle Entscheidungen und Regeln im Wortlaut (bis 23.11.2026 stand das hier). Sie gelten weiter. Vor einer Änderung an einem Bereich dort nach Modul oder Stichwort suchen (`grep -n "planSanity" REGELN.md`).
- **[CLAUDE-HISTORIE.md](CLAUDE-HISTORIE.md)** — was in welcher Session geschah, mit Messungen.
- Die Wächter in `web/tests/` halten die meisten Regeln fest. Ein roter Wächter heisst: die Regel lesen, nicht den Test anpassen.

## Was nie gebrochen wird
1. **Die Datenbank ist das Zentrum.** Den Plan liest nur `ladePlanSicht` (lib/plan.ts), Text daraus nur `lib/planRender.ts`. Wettkämpfe und gemeinsame Termine werden aufgelöst, nie in `planned_workouts` kopiert. Zustand ausserhalb der Datenbank braucht eine Begründung im Code.
2. **Migrationen:** Spalte hinzufügen → zuerst die Migration in Produktion, dann der Code. Spalte entfernen → zuerst der Code (Live-Stand auf /admin/technik nachsehen), dann der Drop. Vor dem Anwenden das `when` im Journal gegen alle Zweige prüfen (REGELN.md, „Migrationen“).
3. **Produktion:** nie `SET` auf der Verbindung (Transaction-Pooler). Nur lesen heisst `BEGIN READ ONLY … COMMIT`. Nichts in Produktion schreiben ohne Auftrag.
4. **Trainingslogik kommt aus `web/docs/TRAININGSWISSENSCHAFT.md`** über `lib/framework.ts`, nicht aus Modellwissen. Das Dokument ist intern: kein Text an Athleten oder Besucher nennt es oder seine Regelnummern (`ohneDokumentVerweise`). Updates von Fynns Fassung abgleichen, nie überschreiben, Nummern mappen.
5. **Was der Coach sagt, prüft der Code:** keine Diagnose, keine Änderung behaupten ohne Werkzeug (Nachfass-Prüfungen in `lib/engines/`). Eine Planbeschreibung (`detail`) enthält nur die Ausführung der Einheit, keine Begründung und keinen Bezug auf andere Tage (`nurAusfuehrung`, lib/nurAusfuehrung.ts).

## Kurz zu Design und Marketing
- Design „Signalrot“ (Tokens in `web/app/globals.css`): Rot heisst nie „gut“, Weiss nur auf `bg-brand-fill`, Knöpfe über die Basisklassen (`knopf`, `knopf-zweit`, `feld`, `chip`), Radien 10/16/Pille, Schrift Schibsted Grotesk.
- Preise nur in `PREISE` (web/lib/abo.ts). Jedes Foto nur einmal: Register `web/lib/marketing/fotoVerwendung.json`, gerendert mit `render.mjs --beitrag= --folie=`.

## Arbeitsweise
- Deutsch (Schweiz, „ss“ statt „ß“), Entscheide kurz begründen — Fynn entwickelt mit. Dateien als UTF-8.
- Dev: `cd web && npm run dev` (Port 3000), vorher lokale Postgres und `npm run db:migrate`. Secrets in `web/.env.local`, nie committen.
- Tests: `cd web && npm test` (alles, rund 17 Minuten) oder nur einzelne Dateien mit `npm test -- tests/abo.test.mjs`, Website `cd site && npm test`, Typecheck `npx tsc --noEmit`. Nach Änderungen an `app/api/**` bei einem 404 zuerst `rm -rf web/.next`.
- **Gezielt oder voll** (Fynn, 09.12.2026): Bei einer kleinen Änderung laufen die zugehörigen Tests, dazu jede Testdatei, die eine geänderte Datei oder einen geänderten Namen nennt (grep in `web/tests`, Pflicht), und `tsc`. Die volle Suite läuft bei Schema/Migration, Planungslogik, Prompts und Athletentexten, Testhilfen und vor grösseren Merges. Ein CI dafür gibt es nicht. Details: REGELN.md, «Arbeitsweise».
- Produktions-Logs über das Vercel-MCP (`get_runtime_errors`, `get_runtime_logs`).
- Ehrlich trennen zwischen „gebaut und getestet“ und „nicht verifizierbar“. Bei Session-Ende committen und pushen.
- **Eigene PRs selbst mergen, ohne zu fragen** (Fynn, 26.11. und 06.12.2026: „Merge in zukunft von alleine. Hiermitt erzeile ich dir die erlaubnis“): sobald auf dem aktuellen Stand alles grün ist, als Squash, danach die Produktion nachsehen. Bedingungen und Ausnahmen (Migration noch nicht in Produktion, etwas offen gelassen): REGELN.md, «Arbeitsweise».
- **Modellwechsel nur mit Fynns Ja** (26.12.2026: „bevor du das ki modell änderst oder so etwas. frage mich zuerst … wegen den kosten“): nichts daran ändern, welches KI-Modell antwortet oder was ein Aufruf kostet, auch nicht automatisch im Code, bevor Fynn Modell und Kosten gesehen hat. Das Selbst-Mergen deckt das nicht.

## Wohin neue Einträge gehören
- Eine Regel, die man sonst verletzt → in den passenden Abschnitt von REGELN.md.
- Was eine Session getan hat → ans Ende von CLAUDE-HISTORIE.md.
- Diese Datei bleibt kurz: nur, was jede Session braucht.
