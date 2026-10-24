# Auftrag: Die Datenbank ist das Zentrum

Stand: **abgearbeitet am 26.08.2026**, Phasen 0-10 · Entscheidung Wettkämpfe: **Weg A** (eine Auflösung, keine Duplikat-Zeilen)

> **Ergebnis in einer Zeile:** die gemessenen Abweichungen zwischen App und Coach sind von 11 auf 0 gefallen — dasselbe Skript, dieselben Konten, Phase 0 gegen Phase 5. Was daraus dauerhaft gilt, steht in [CLAUDE.md](CLAUDE.md) im Abschnitt zur Datenbank als Zentrum.

> Die Phasen bleiben hier stehen, samt der Befunde, die sich als **falsch** herausgestellt haben (Gruppe C, vollständig zurückgezogen). Ein Auftragsdokument, aus dem die Irrtümer herausgeputzt werden, lehrt die nächste Runde nichts.

---

## Warum

Der Coach sagt Dinge, die nicht zu dem passen, was in der App steht. Die Vermutung war, dass Daten an mehreren Orten liegen. Das stimmt nicht — es gibt genau eine Datenbank und keinen zweiten Speicher.

Das Problem sitzt eine Ebene höher: **was der Athlet sieht, wird nirgends gespeichert, sondern bei jedem Aufruf neu zusammengesetzt — an über einem Dutzend Stellen, die es unterschiedlich tun.** Sobald zwei dieser Stellen anders rechnen, widersprechen sich App und Coach, ohne dass irgendwo ein Fehler auftritt.

Ziel ist deshalb nicht "eine Tabelle", sondern **eine Auflösung**: genau ein Ort, an dem aus Datenbankzeilen ein Plan, eine Zahl, ein Satz wird. Jede Seite, jeder Kanal und der Coach lesen dieselbe Funktion.

---

## Arbeitsregeln (gelten für dieses Dokument)

1. **Stopp nach jeder Phase.** Zusammenfassung, was gemacht wurde und was geprüft ist — dann warten. Nicht durchlaufen.
2. **Jede Phase ist einzeln deploybar und einzeln revertierbar.** Kleine Commits.
3. **Keine Streifzüge.** Was nicht in der Phase steht, wird notiert, nicht gebaut.
4. **Bei Designfragen nachfragen statt wählen.**
5. **Migrationen im selben Schritt gegen Produktion fahren**, nicht als offenen Punkt stehen lassen (`npm run db:migrate -- .env.production.local`).
6. **Verhalten, das sich nicht ändern soll, wird durch einen Test festgehalten, bevor es angefasst wird.** Ein Typecheck bemerkt eine stille Verhaltensänderung nicht.

---

## Befundlage

Alles am Code belegt, nicht aus dem Gedächtnis.

### A — Der Plan

| # | Befund | Beleg |
|---|---|---|
| A1 | Der Standardplan existiert **nur im Arbeitsspeicher**. `generateWeekPlan(...)` läuft bei jedem Seitenaufruf und jedem Kontextaufbau neu und wird nie gespeichert. Solange kein individueller Plan existiert, sieht der Coach Einheiten, zu denen es keine Zeile gibt — `edit_planned_workouts` kann sie deshalb nicht ändern. | `lib/plan.ts:322`, `lib/plan.ts:875` |
| A2 | Wettkämpfe sind ein Anzeige-Overlay. Zwei Tabellen werden beim Rendern übereinandergelegt, an zwei Stellen unabhängig voneinander. Der Code sagt es selbst. | `lib/coach.ts:1531`, `app/plan/page.tsx:414` |
| A3 | Die Essensanalyse sieht einen **7-Tage-Plan**, alle anderen Kanäle 14 Tage. | `lib/meal.ts:100` (`getActivePlan`) gegen `getExtendedPlan` überall sonst |
| A4 | Der Kontext wird **vor** dem Werkzeug-Aufruf gebaut und veraltet im selben Zug. Behelf ist ein Textbaustein, der das Modell bittet, dem einen von zwei widersprüchlichen Plänen zu glauben. | `lib/planEditTool.ts:482`, `lib/coach.ts:455` |
| A5 | Kalendertermine, Wochenskelett und Soll-Ist sind drei weitere Ebenen, die je Aufrufer unterschiedlich dazukommen. | `app/plan/page.tsx:120,162`, `lib/plan.ts` |

### B — Die Zahlen

| # | Befund | Beleg |
|---|---|---|
| B1 | Das **Dashboard filtert auf eine Quelle**, der Coach-Kontext gruppiert Duplikate über alle Quellen. Zwei verschiedene Verfahren für dasselbe Problem — die Wochenkilometer können deshalb auseinanderlaufen. | `app/page.tsx:90` gegen `groupLikelyDuplicateActivities` in `lib/coach.ts` |
| B2 | Die Aktivitätstiefe schwankt je Aufrufer: 30 / 40 / 60 / 100 / 500 Zeilen. Bei CTL/ATL (42-Tage-Fenster) ergibt das unterschiedliche Werte für dieselbe Frage. | `nutritionStore.ts:84,236`, `plan-review:174`, `plan/page.tsx:119`, `LAST_ZEILEN=500` in `trainingLoad.ts:282` |
| B3 | `/analytics` gruppiert Duplikate nur über die **jüngsten 60** Aktivitäten, der Rest der Seite rechnet über 500. | `app/analytics/page.tsx:192` |
| B4 | Zwei Formeln heissen beide "Readiness": Dashboard und Coach nutzen `computeReadiness` (7 Tage), `/analytics` nutzt `computeTrainingReadiness` (60-Tage-Z-Wert). Die Trennung ist gewollt, die **Benennung** führt in die Irre — genau das wurde schon einmal gemeldet. | `lib/coach.ts:1652`, `app/page.tsx:10` gegen `app/analytics/page.tsx:19` |

### C — Zustand ausserhalb der Datenbank — ⚠️ **die ganze Gruppe war ein Fehlbefund**

**Vollständig zurückgezogen am 25.08.2026 (Phase 6).** Beim Nachlesen war **keine** der fünf Stellen ein Fehler — jede ist bewusst so gebaut und im Code begründet:

| # | ursprünglicher Befund | was tatsächlich stimmt |
|---|---|---|
| ~~C1~~ | Token-Spur liegt in einer Map, `/admin` sieht sie nicht | Sie sammelt innerhalb **eines** proaktiven Laufs und wird am Ende in die Datenbank geschrieben (`proactive_last_run`). `/admin` liest sie von dort. |
| ~~C2~~ | Die Neuplanungs-Sperre existiert doppelt | Zweistufig und dokumentiert: Stufe 1 im Prozess spart die Datenbankrunde im häufigen Fall, Stufe 2 greift über Invocations hinweg. |
| ~~C3~~ | Anstoss-Sperren greifen zwischen Invocations nicht | Sie zielen auf die Häufung **innerhalb** einer Werkzeug-Runde — und die teilt sich immer eine Invocation. Steht so im Code. |
| ~~C4~~ | 60-s-Caches wirken verzögert | Beide haben eine Invalidierung (`leereEngineSettings`, `leereWahlCache`) und fallen bei jedem Datenbankfehler auf die Code-Vorgaben. |
| ~~C5~~ | Budget- und Rückfall-Zustand liegen im Prozess | Beide ausdrücklich als „ehrlich begrenzte Lösung" beschrieben, mit dem Grund daneben. |

**Der Fehler lag in der Methode, und er ist lehrreich:** ich hatte nach den Deklarationszeilen gegrept (`^let`, `^const … = new Map`) und die Treffer als Befund notiert, ohne die Kommentare darüber zu lesen. Ein Grep zeigt die Zeile, nicht den Grund. Fünf von fünf Befunden entstanden so.

Phase 6 baut deshalb nichts um, sondern sichert das ab, was gefehlt hat — siehe unten.

### D — Der Kontext des Coachs

| # | Befund | Beleg |
|---|---|---|
| D1 | Der gerenderte Kontext wird **nirgends festgehalten**. `coach_last_turn` protokolliert Runden, Werkzeuge, Tokens und Fehler — aber nicht, was der Coach gesehen hat. Bei "der Bot hat X behauptet" ist nicht rekonstruierbar, ob X im Kontext stand oder erfunden war. | `db/schema.ts:424ff` |
| D2 | Jeder Aufrufer sammelt die rund zwanzig Kontext-Bausteine selbst zusammen. Ein vergessener Baustein fällt lautlos weg (so fehlten dem Planer schon einmal die Kalendertermine). | `buildAthleteContext` — 8 Aufrufstellen |

**Nicht als Befund gewertet** (geprüft, in Ordnung): die Chat-Verdichtung ist abgeschafft, der Verlauf wird nur noch begrenzt (`lib/conversation.ts`). Das Referenzdokument und der System-Prompt liegen bewusst im Code, nicht in der Datenbank — das ist die ursprüngliche Design-Entscheidung (Trainingslogik ist nicht Modellwissen) und bleibt.

---

## Zielbild

Wenn das Dokument abgearbeitet ist, gilt:

1. **Jede Einheit, die irgendwo angezeigt oder genannt wird, hat eine Zeile in `planned_workouts`** und damit eine `id`, die der Coach anfassen kann.
2. **Es gibt genau eine Funktion, die aus Datenbankzeilen eine Plansicht macht.** Seiten, Kanäle und Coach rufen nur diese.
3. **Der Text für den Coach und der Text für die Seite entstehen aus derselben Sicht** — festgehalten durch einen Test, der bei Abweichung scheitert.
4. **Nach jeder Änderung sieht der Coach den neuen Stand im selben Zug.** Der "STAND JETZT"-Behelf entfällt.
5. **Zahlen sind eindeutig**: eine Aktivitätstiefe, ein Duplikat-Verfahren, zwei Readiness-Werte mit zwei unterscheidbaren Namen.
6. **Kein Zustand mehr im Arbeitsspeicher**, der über eine Anfrage hinaus gelten soll.
7. **Der Kontext jedes Zuges ist nachträglich belegbar.**
8. **Der Coach kann alles ändern, was dem Athleten gehört.** Für jede Grenze, die bleibt, steht der Grund in diesem Dokument — nicht nur im Kopf dessen, der sie gezogen hat.

### Die Regel dahinter

> **Was der Coach ändern können muss, wird gespeichert. Was daraus folgt, wird gerechnet — aber nur an einer einzigen Stelle.**

Nicht jede Zahl wird vorberechnet abgelegt, und das ist Absicht: eine gespeicherte CTL ist in dem Moment falsch, in dem ein Training nachsynchronisiert wird. Dann bräuchte es eine Invalidierung, und eine vergessene Invalidierung ist genau die zweite Wahrheit, die dieses Dokument beseitigen soll.

- **Gespeichert:** Plan-Einheiten, Aktivitäten, Gesundheitswerte, Mahlzeiten, Wettkämpfe, Gedächtnis, Profil — alles, was eine `id` hat und angefasst werden kann.
- **Gerechnet, zur Lesezeit, an genau einer Stelle:** Wochensummen, CTL/ATL/TSB, Readiness, Soll-Ist, Überlastung, Phase. Das Dashboard rechnet sie nicht mehr selbst, es ruft dieselbe Auflösung wie der Coach.

**Was auch danach nicht in der Datenbank liegt** (vollständig): Session-Cookie und OAuth-Zwischenzustände (Zugangsmittel, keine Daten); Trainingswissenschaft und System-Prompt (bewusst im Code, Leitplanke gegen Modell-Halluzination); Wetter und Live-Garmin-Abrufe (der Moment, kein Speicherstand); Fotos aus dem Chat (bewusst nicht gespeichert).

---

## Phasen

### Phase 0 — Divergenz-Register

**Ziel:** messen statt behaupten. Am Ende soll belegbar sein, dass die Divergenzen weg sind — dafür braucht es den Ist-Stand.

**Aufgaben**
- Ein Prüfskript, das für ein Konto beide Seiten derselben Frage rechnet und vergleicht: Wochenkilometer (Dashboard gegen Kontext), Aktivitätsanzahl je Aufrufer-Tiefe, Plan-Horizont je Kanal, Readiness beider Formeln.
- Ergebnis als Tabelle in dieses Dokument, mit echten Zahlen.

**Abnahme:** die Tabelle steht, jede Zahl stammt aus einem Lauf gegen echte Daten.
**Risiko:** keins (kein Produktionscode).

#### Ergebnis — gemessen am 25.08.2026 gegen Produktion, 4 Konten

`npm run divergenz -- .env.production.local` (`web/scripts/divergenz.mjs`, liest nur). Gerechnet wird mit den **echten** Funktionen, die auch Seite und Kontext benutzen — eine Nachbildung würde genau die Abweichung verstecken, die gesucht wird.

**11 von 20 Prüfungen weichen ab.**

**1. Wochenkilometer — bei einem von vier Konten um 50 % auseinander**

| Konto | Dashboard | Coach | Abweichung |
|---|---|---|---|
| erich | 91.3 km | 91.3 km | identisch |
| noe | 108.3 km | 108.3 km | identisch |
| fynn | 88.4 km | 88.4 km | identisch |
| **auktion.mail** | **176.1 km** | **264.1 km** | **88.0 km** |

Ursache direkt in der Datenbank belegt: dieses Konto hat in der laufenden Woche **6 Garmin-Einheiten (176.1 km) und 7 Strava-Einheiten (264.1 km)** — eine Fahrt existiert nur bei Strava. Das Dashboard filtert auf die Primärquelle Garmin und sieht sie nie; der Coach merged über alle Quellen und zählt sie mit. Bei den anderen drei Konten sind Garmin und Strava deckungsgleich, deshalb fällt es dort nicht auf. **Das ist B1, an echten Daten, und es ist kein Randfall — es trifft jeden, der eine Einheit nur in einer Quelle hat.**

**2. Plan-Horizont — bei allen vier Konten**

Die Essensanalyse sieht **7 Tage**, Chat und Telegram **14 bis 16**. Durchgehend, jedes Konto. (B: A3)

**3. Duplikate — rund die Hälfte aller Zeilen**

| Konto | Zeilen roh | nach Merge | Duplikat-Anteil |
|---|---|---|---|
| erich | 183 | 116 | 37 % |
| noe | 181 | 121 | 33 % |
| fynn | 108 | 56 | 48 % |
| auktion.mail | 321 | 167 | 48 % |

Solange zwei Stellen unterschiedlich damit umgehen, ist jede Summe Glückssache.

**4. Datentiefe beisst wirklich**

Bei allen vier Konten liefern die Aufrufe mit Limit 30, 40, 60 und 100 exakt diese Anzahl — es sind also überall mehr Aktivitäten vorhanden als das jeweilige Limit. Der Ernährungsspeicher (30 Zeilen) sieht bei `auktion.mail` mit 321 Aktivitäten weniger als zwei Wochen. (B2)

**5. Readiness — zwei Formeln, ein Name**

| Konto | Dashboard + Coach | /analytics | Abweichung |
|---|---|---|---|
| erich | 81 | 47 (MODERATE) | 34 |
| noe | 83 | 73 (READY) | 10 |
| fynn | 67 | 78 (READY) | 11 |
| auktion.mail | 46 | 22 (LOW) | 24 |

**Wichtige Präzisierung gegenüber der ursprünglichen Befundlage:** der Coach benutzt dieselbe Formel wie das Dashboard. Die Divergenz liegt also zwischen zwei **Seiten**, nicht zwischen App und Bot. Die Trennung der Formeln ist gewollt und bleibt — was in Phase 5 geändert wird, sind die Namen: bei erich stehen 81 ("gut") und 47 ("mässig") für denselben Tag unter derselben Bezeichnung.

---

### Phase 1 — Der Standardplan wird echt

**Ziel:** A1 schliessen. Kein Plan mehr, der nur im Arbeitsspeicher existiert.

**Aufgaben**
- `generateWeekPlan` wird vom Anzeige- zum **Saat-Pfad**: braucht ein Athlet einen Plan und hat keinen, wird er einmal erzeugt und in `planned_workouts` geschrieben, danach nur noch gelesen.
- Das Säen läuft über eine Reservierung in der Datenbank, damit zwei gleichzeitige Seitenaufrufe nicht zwei Pläne anlegen (Muster: `plan_regen_claimed_at`).
- Kennzeichnung an der Zeile, dass sie aus dem Standardplan stammt und nicht vom Coach — die Unterscheidung "generiert / individuell" muss erhalten bleiben.
- `getActivePlan` und `getExtendedPlan` greifen nicht mehr auf `generateWeekPlan` zurück.

**Abnahme**
- Neues Konto anlegen, `/plan` öffnen: jede angezeigte Einheit hat eine Zeile.
- Der Coach kann eine dieser Einheiten im Chat verschieben, ohne dass vorher eine Neuplanung nötig war.
- Fünf gleichzeitige Aufrufe erzeugen genau einen Plan.
- Ein Konto **mit** individuellem Plan verhält sich unverändert (Regressionstest).

**Risiko:** mittel. Betrifft jedes neue Konto. Migration wahrscheinlich nötig (Herkunfts-Kennzeichen).

#### Erledigt am 25.08.2026 (`e6e66cb`)

Migration `0071` (`planned_workouts.herkunft`, additiv) lokal und produktiv. 25 Prüfungen gegen die echte Datenbank; ein echter Seitenaufruf auf `/plan` sät nachweislich (0 Zeilen vorher, 14 nachher) und weist den Plan weiterhin korrekt als Standard-Rhythmus aus.

**Zwei Regeln haben sich beim Bauen geändert, beide durch Tests aufgedeckt:**

1. Der Entwurf sagte "nie mitten in einen bestehenden Plan säen". Die dahinterliegende Sorge — eine Lücke könnte ein bewusst freier Tag sein — greift ins Leere: ein freier Tag ist in diesem Projekt eine Ruhetag-**Zeile**, keine Lücke (`normalisierePlan` ergänzt sie, `clear` legt sie an). Gesät wird jetzt auf jeden leeren Tag im Fenster; belegte bleiben unangetastet. Die vorsichtige Variante liess nach jedem Verwerfen der Saat die ersten Tage leer.
   **Nachtrag 24.10.2026:** In einen Plan des Coachs wird seither gar nicht mehr gesät (Grenze 4 in `saeeStandardplan`, Merkmal `planPhaseLabel`). Die Regel oben hatte eine Nebenwirkung, die zwei Monate niemand sah: sie füllte auch den neuen Tag am Ende, den der nächtliche Planlauf anhängen sollte — der fand das Ende deshalb immer voll und hängte nie etwas an. Lücken in einem Coach-Plan füllt jetzt der Planlauf, ein verschobener Tag wird ein Ruhetag.
2. `setPlannedWorkout` liess die Herkunft auf `standard` stehen. Eine im Chat geänderte Einheit galt damit weiter als Saat — der nächste Sportartwechsel hätte genau diese Änderung weggeworfen.

**Offen geblieben, notiert statt gebaut:** eine gesäte Einheit ist nicht uhr-tauglich (`watchEligible` bleibt false). Das ist keine Verschlechterung — vorher gab es gar keine Zeile —, aber die Regel aus R-35 ("pushbar ist der Regelfall") gilt für sie noch nicht.

---

### Phase 2 — Eine Auflösung

**Ziel:** A2, A3, A5 schliessen. Der Kern des Umbaus.

**Aufgaben**
- Neue Funktion `ladePlanSicht(userId, von, bis)` liefert ein fertiges Objekt: Einheiten (mit `id`, Slot, Dauer, Session-Typ, Uhr-Status), Wettkämpfe und Trainingslager (mit `raceId`, **Weg A: aufgelöst, nicht dupliziert**), Kalender-Fixtermine (mit Quelle), Soll-Ist, Wochensummen, Phase.
- Jede Zeile trägt ihre **Herkunft** und damit die Information, welches Werkzeug sie ändern kann.
- `getActivePlan`, `getExtendedPlan` und die Eigenrechnungen in `app/plan/page.tsx` und `app/page.tsx` verschwinden dahinter.
- Alle Aufrufer umstellen — auch `lib/meal.ts`, das damit dieselben 14 Tage sieht wie alle anderen.

**Abnahme**
- Kein Aufrufer ausser der neuen Funktion baut noch selbst eine Plansicht aus `getPlannedWorkouts` / `getRaces`.
- Dashboard, `/plan`, Chat, Telegram, Morgengruss, Ernährung zeigen für dasselbe Konto denselben Zeitraum und dieselben Einheiten.
- Alle bestehenden Tests grün.

**Risiko:** hoch. Grösste Phase, rein mechanisch, aber ein Verhalten kann sich still ändern. Deshalb folgt Phase 3 unmittelbar.

#### Erledigt am 25.08.2026 (`5df95e6`)

`ladePlanSicht` (lib/plan.ts) ist die eine Auflösung; alle vierzehn Aufrufer sind umgestellt. Kein Aufrufer ausserhalb von `lib/plan.ts` ruft noch `getActivePlan` oder `getExtendedPlan`.

**Die gemessene Divergenz fällt von 11 auf 7 von 20 Prüfungen.** Der Plan-Horizont ist bei allen vier echten Konten identisch — die Essensanalyse sah als einzige 7 statt 14 Tage. Die verbleibenden sieben sind Wochen-km und Readiness-Benennung, beides Phase 5.

Ein Detail, das vorher jeder Renderer selbst entschied: bei einem AM/PM-Doppeltag trägt nur **ein** Slot den Wettkampf. `/plan` löste das über `plan[i-1]`, der Coach-Kontext gar nicht. Jetzt entscheidet es die Auflösung, über beide Horizonte hinweg.

11 neue Prüfungen gegen die echte Datenbank, darunter die Zusage von Weg A (keine Kopie in `planned_workouts`) und der Doppeltag.

**Nebenbei belegt: Phase 1 arbeitet in Produktion.** Ein Konto hatte einen Coach-Plan bis zum 06.09., das Fenster reicht bis zum 07.09. — genau dieser eine leere Tag wurde gesät, die 13 Coach-Zeilen blieben unberührt. *(Nachtrag 24.10.2026: Das war der Fehler, nicht der Beleg — dieser Tag gehörte dem Planlauf, der ihn als Coach-Tag hätte anhängen sollen. Siehe den Nachtrag bei Phase 1.)*

---

### Phase 3 — Ein Renderer, ein Nachweis

**Ziel:** festhalten, dass Seite und Coach dasselbe sagen — dauerhaft.

**Aufgaben**
- Der Plan-Block für das Modell und die Plan-Anzeige der Seite entstehen aus derselben Sicht, über denselben Renderer mit zwei Ausgabeformen.
- **Gleichheits-Test**: für einen festen Datensatz werden Seitentext und Kontexttext erzeugt und auf dieselben Fakten geprüft (Daten, Titel, Dauern, Wettkämpfe, Uhr-Status). Weicht einer ab, scheitert der Test.

**Abnahme:** der Test läuft im normalen Testlauf mit und ist nachweislich in der Lage zu scheitern (einmal absichtlich brechen, dann zurücknehmen).
**Risiko:** niedrig.

#### Erledigt am 25.08.2026 (`c89d549`)

`lib/planRender.ts` ist der gemeinsame Renderer, `tests/planGleichheit.test.mjs` der Nachweis. Die Gegenprobe ist Teil des Tests: ein Fakt wird aus dem Kontext entfernt, und der Vergleich **muss** das merken — ohne sie könnte er alles bestätigen.

**Der Test hat drei echte Divergenzen gefunden, alle behoben:**

1. `/plan` zeigte weder Dauer noch Session-Typ, während der Coach beides nannte. Auf „wie lang ist der Longrun am Freitag?" sagte er „90 Min", auf der Seite stand nur der Titel.
2. In der **zweiten Woche** rendert der Kontext eine eigene Zeile, die weder Kennzahlen noch Uhr-Status noch Wettkampf kannte — und `/plan` rendert die Wettkampf-Zeile nur im ersten Block. Ein Match in neun Tagen war damit in **beiden** Ausgaben unsichtbar.
3. Die Kennzahlen wurden an zwei Stellen bestimmt. Jetzt einmal: der Kontext nimmt die interne Kennung (`z1z2`, die Sprache der Gate-Matrix), die Seite die lesbare („Grundlage").

**Dazu ein Live-Bug**, aufgedeckt weil der Test den echten Kontext baut statt ihn nachzubilden: `athlete_profiles.secondary_sports` ist jsonb **ohne Default**, und in Produktion steht bei einem Konto mit abgeschlossenem Kennenlernen null. Der Spread in `disziplinenVon` warf dort `secondary is not iterable`, ein zweites `.length` ebenso. Betroffen war **jeder** Kontext-Aufbau dieses Athleten: Chat, Morgennachricht, Post-Workout.

**Nicht visuell verifiziert:** der Browser-Pane war in dieser Sitzung nicht sichtbar („not compositing frames"), Screenshots und Formular-Eingaben gingen dadurch nicht. Der Beleg kam über HTTP mit echter Sitzung — gezielt geprüft, dass alle fünf Fakten auf der Seite stehen (Dauer und Art in beiden Wochen, Wettkampf in Woche 2).

---

### Phase 4 — Frische im selben Zug

**Ziel:** A4 schliessen. Der "STAND JETZT"-Behelf verschwindet.

**Aufgaben**
- Alle Schreibpfade auf den Plan gehen durch eine Schicht, die danach die Sicht neu lädt.
- Der Plan-Block im laufenden Zug wird durch den neuen Stand **ersetzt**, statt einen zweiten, widersprechenden Block anzuhängen.
- Die Prompt-Regel, die das Modell um Vertrauen bittet, entfällt.

**Abnahme**
- Ein Zug, der eine Einheit verschiebt, enthält danach nur noch **einen** Plan-Stand, und zwar den neuen.
- Test über den echten Werkzeug-Pfad gegen die Datenbank.

**Risiko:** mittel. Kosten messen: der Plan-Block wird pro Zug einmal zusätzlich gerendert — Zahl im Commit festhalten.

#### Erledigt am 25.08.2026 (`1f8adc2`)

**Eine Abweichung von der ursprünglichen Aufgabe, mit Zahlen begründet.** Der Entwurf sagte „der Plan-Block im laufenden Zug wird **ersetzt**". Das hätte geheissen, den Kontext neu zu bauen — und damit den gecachten Prefix zu entwerten: rund 8'500 Tokens, neu schreiben (2× bei 1h-TTL) statt lesen (0.1×), also **rund 16'000 Token-Äquivalente pro Zug mit Änderung**. Der frische Stand als eigener, klar markierter Block kostet an den echten Konten gemessen **96 bis 331 Tokens**. Faktor 50 bis 170.

Der alte Block bleibt deshalb stehen und wird **überschrieben statt gelöscht**. Die Prompt-Regel ist damit keine Bitte um Vertrauen mehr, sondern eine Aussage über die Reihenfolge: der spätere Block gilt, weil er später kommt — und für alle anderen Tage gilt der Block oben unverändert weiter. Genau das stand vorher nirgends und ist der Grund, warum ein Ausschnitt genügt.

**Beim Aufräumen kam ein dritter Renderer zum Vorschein:** `planAusschnitt` in `planEditTool.ts` baute seine Kennzahlen selbst und kannte weder Uhr-Status noch Wettkampf. Ausgerechnet der Text, der dem Modell den *neuen* Stand mitteilt, wich vom Kontext ab. Beide bauen die Zeile jetzt mit `planZeileText`; die Ausgabe ist byte-identisch zur bisherigen (in zehn Fällen gegengeprüft, bevor umgestellt wurde). Der Lint meldete danach drei tot gewordene Bausteine, die entfernt sind.

7 neue Prüfungen, darunter der Beweis, dass es kein zweiter Rechenweg ist: die Zeile aus dem Werkzeug-Ergebnis muss Zeichen für Zeichen der entsprechen, die `planZeileText` aus der frischen Sicht baut.

---

### Phase 5 — Zahlen vereinheitlichen

**Ziel:** B1 bis B4 schliessen.

**Aufgaben**
- **Eine** Aktivitätstiefe und **ein** Duplikat-Verfahren für alle Aufrufer. Wo eine geringere Tiefe absichtlich ist, steht der Grund als Kommentar an der Stelle.
- Das Dashboard hört auf, quellengefiltert zu laden, und benutzt dieselbe Duplikat-Gruppierung wie der Kontext (die Quellenauswahl bleibt als Anzeige-Umschalter erhalten).
- `/analytics` gruppiert über denselben Datensatz wie der Rest der Seite.
- Die beiden Readiness-Werte bekommen unterscheidbare Namen in **allen** Ausgaben, auch im Coach-Kontext, samt einem Satz, worin sie sich unterscheiden.

**Abnahme:** das Prüfskript aus Phase 0 zeigt für jede Zeile "identisch".
**Risiko:** mittel. Die Tiefe wirkt auf CTL/ATL — Vorher/Nachher-Werte vergleichen und im Commit dokumentieren.

#### Erledigt am 25.08.2026 (`f3578b2`) — **Abnahme erfüllt: 0 von 16 Abweichungen**

**Dashboard und Coach rechneten verschieden.** 30 Zeilen gefiltert auf eine Quelle gegen 500 Zeilen über alle Quellen mit zusammengeführten Duplikaten — an echten Daten 88 km auseinander. Der Quellenfilter war die Lösung von damals für ein echtes Problem (dieselbe Einheit doppelt); `mergeDuplicateActivities` löst dasselbe besser und behält, was nur in einer Quelle steht. Der Umschalter bleibt mit besserer Bedeutung: er entscheidet nicht mehr, *welche* Einheiten sichtbar sind, sondern welche Quelle die Messwerte führt.

**Die Datentiefe war nicht nur Unordnung.** `/plan` rechnet die Trainingsrealität über **acht Wochen**, bekam aber 100 Rohzeilen — nach dem Zusammenführen blieben bei zwei von vier Konten nur 42 bzw. **31 Tage** übrig. Der Vergleich prüfte also gegen einen deutlich kürzeren Zeitraum, als er behauptet.

| Konto | Zeitraum vorher | nachher | reichte für 8 Wochen? |
|---|---|---|---|
| erich | 63 d | 114 d | ja → ja |
| noe | 42 d | 111 d | **nein** → ja |
| fynn | 93 d | 100 d | ja → ja |
| auktion.mail | **31 d** | 98 d | **nein** → ja |

**Readiness: die Zahlen sollen abweichen, die Namen nicht.** Es sind zwei verschiedene Grössen; sie gleichzumachen wäre falsch. Der Coach-Kontext nennt sie jetzt „Tagesform (aus Schlaf/HRV/Ruhepuls der letzten Nächte)". Im Messskript stand dafür ein Zahlenvergleich, der zuverlässig eine Abweichung meldete — und das Falsche mass; die Benennung prüft jetzt ein Test gegen den echten Kontext.

**Im Browser belegt:** ein Konto mit derselben Einheit in zwei Quellen plus einer Nur-Strava-Fahrt zeigt auf dem Dashboard **50.0 km** (10 + 40) — die zuvor unsichtbare Fahrt ist da, ohne Doppelzählung (die wären 60).

---

### Phase 6 — Zustand aus dem Arbeitsspeicher in die Datenbank

**Ziel:** C1 bis C5 schliessen.

**Aufgaben**
- Token-Spur der ungefragten Nachrichten in die Datenbank (sie ist heute für `/admin` praktisch unsichtbar).
- ~~Das doppelte Neuplanungs-Set entfernen.~~ Entfällt — siehe zurückgezogener Befund C2.
- Anstoss-Sperren (Neuplanung, Uhr-Abgleich) in die Datenbank.
- Einstellungs- und Modellwahl-Cache: entweder ganz weg (eine Abfrage ist billig) oder mit ehrlichem Hinweis auf `/admin`, dass eine Änderung bis zu 60 Sekunden braucht. **Entscheidung in der Phase, mit gemessener Abfragedauer.**
- Budget- und Rückfall-Zustand prüfen: wo Prozess-lokal vertretbar ist, steht der Grund als Kommentar; sonst in die Datenbank.

**Abnahme:** kein `let`/`Map`/`Set` im Modulscope mehr, der über eine Anfrage hinaus gelten soll, ohne begründenden Kommentar. Test, der das prüft.
**Risiko:** niedrig bis mittel. Migration nötig.

#### Erledigt am 25.08.2026 (`3d01fd3`) — **ohne Umbau, denn es gab nichts umzubauen**

Alle fünf Aufgaben oben fielen weg: die Befunde C1–C5 waren falsch (siehe Befundlage). **Keine Migration nötig.** Was blieb, ist die Abnahme — und die war das eigentlich Wertvolle.

`tests/modulzustand.test.mjs` prüft jeden veränderlichen Modulzustand auf eine Begründung. Er unterscheidet Nachschlagetabellen (in einer Zeile befüllt) von echtem Zustand (leere Map/Set oder `let`) und verlangt einen erklärenden Kommentar davor. **Nachweislich in der Lage zu scheitern:** mit einer testweise eingefügten unbegründeten Map wird er rot, danach wieder grün.

**Der Test hat sich beim Bauen zweimal selbst korrigiert** — und das ist der Beleg, dass seine eingebaute Sicherung nötig ist. Erst scheiterte der Regex an verschachtelten Generics (`Map<string, Record<string, X>>` enthält selbst ein `>`), dann frass das greedy `<.*>` so weit, dass auch die *leere* Klammer als „befüllt" galt. Beide Male fand die Suche nur fünf statt elf Stellen — und hätte ohne die Mindestzahl-Prüfung trotzdem „alles begründet" gemeldet. **Genau diese Sicherung fehlte in Phase 0.**

Vier Stellen hatten wirklich keine Begründung und haben jetzt eine: die Log-Entpreller in `polar.ts` und `suunto.ts` (kein fachlicher Zustand — ohne sie schreibt jeder Sync dieselbe Warnung erneut), der Einstellungs-Cache und der Athleten-Cache der Modellwahl.

---

### Phase 7 — Kontext-Herkunft und Zug-Protokoll

**Ziel:** D1 und D2 schliessen. Der Wunsch "der Kontext soll in der Datenbank liegen" — in der Form, die ihn löst, ohne eine neue zweite Wahrheit zu erzeugen.

**Wichtige Abgrenzung vorweg**

Der Kontext wird **nicht** als Kopie in der Datenbank abgelegt, aus der dann gelesen wird. Das wäre ein Cache mit Invalidierungsproblem — also genau eine zweite Wahrheit. Es gab das schon einmal (`coach_brain`), es lief veraltet und wurde deshalb abgeschafft. Stattdessen zwei Dinge:

**Aufgaben**
- **Herkunft:** jeder Baustein des Kontexts wird nachweislich aus der Datenbank geladen — über eine Sammelfunktion, die alle Bausteine holt, statt dass jeder der acht Aufrufer sie einzeln zusammensucht. Ein vergessener Baustein wird damit unmöglich. Ausnahmen bleiben ausdrücklich benannt und begründet: Referenzdokument und System-Prompt (Code, bewusst), Wetter und Live-Garmin-Daten (live abgerufen, per Definition nicht speicherbar).
- **Protokoll:** der tatsächlich abgeschickte Kontext wird pro Zug in der Datenbank festgehalten (gekürzt oder als Hash plus Kennzahlen — Entscheidung in der Phase, Speicherbedarf vorher messen). Damit ist bei jeder künftigen Beschwerde belegbar, ob der Coach etwas übersehen oder erfunden hat.
- Anzeige auf `/admin` beim letzten Wortwechsel.

**Abnahme**
- Ein Zug erzeugt einen Protokolleintrag, aus dem hervorgeht, was der Coach gesehen hat.
- Ein absichtlich weggelassener Baustein fällt im Test auf.

**Risiko:** niedrig. Migration nötig. **Datenschutz beachten** — der Kontext enthält Gesundheitsdaten; Aufbewahrungsdauer begrenzen.

#### Erledigt am 25.08.2026 (`b3b9363`) — **ohne Migration**

Beide Befunde wurden vorher am Code bestätigt (nach Phase 6 nicht mehr übernommen, sondern geprüft). D2 hat sich dabei präzisiert: von acht Aufrufern liess jeder andere Bausteine weg, aber **nicht jede Auslassung war ein Fehler** — der Kalender fehlt im Chat mit gutem Grund (er kommt über `jetztBlock` in den flüchtigen Teil, weil er fremde Handlungen spiegelt). Echte Fehler waren `mealsToday` bei den proaktiven Kanälen und der Kalender bei der Plan-Erstellung.

**Die offene Entscheidung ist gemessen beantwortet: Struktur statt Inhalt.** An echten Konten ist der volle Kontext 17'747 bzw. 19'382 Zeichen, die Struktur 841 bzw. 859 — Faktor 20. Wichtiger als die Grösse: der Kontext enthält Gesundheitsdaten, Abschnittsnamen beantworten die Frage („war der Trainingsplan drin, und wie lang?") ohne sie zu speichern.

**Und damit auch die Aufbewahrungsfrage:** es steht immer nur der letzte Zug im Feld, wie beim Rest von `coach_last_turn`. Es entsteht keine Historie — deshalb **keine Migration und keine Frist nötig**.

Mit dabei ist ausdrücklich, ob die heutige Einheit als aufgezeichnet drinstand: genau diese Zeile war der Kern einer Beschwerde, bei der der Coach dreimal sagte, die Einheit sei „noch nicht vorgeladen", während sie mit Dauer und Puls im Kontext stand.

13 Prüfungen, darunter beide Gegenproben: eine Mahlzeit von heute landet im Kontext statt geleugnet zu werden, und ein entfernter Abschnitt fällt in der Beschreibung auf.

---

### Phase 8 — Aufräumen und absichern

**Ziel:** verhindern, dass die Unordnung zurückkommt.

**Aufgaben**
- **Guard-Test** nach dem Vorbild aus der Prompt-Routing-Runde: er scheitert, sobald jemand ausserhalb der Auflösung eine eigene Plansicht baut oder direkt auf die Plan-Tabellen zugreift, um daraus etwas anzuzeigen.
- Tote Spalten entfernen: `mesocycle_week`, `weekly_goal_km`, `training_history_notes`, `coach_brain*`, `meals.verdict/tip`, `status`.
- CLAUDE.md fortschreiben: was jetzt gilt, damit die nächste Session nicht wieder eine zweite Auflösung baut.

**Abnahme:** Guard-Test greift nachweislich (einmal absichtlich verletzen).
**Risiko:** niedrig. Migration nötig — vorher gegen Produktion prüfen, dass die Spalten wirklich ungenutzt sind.

#### Erledigt am 25.08.2026 (`763b5f0`)

**Der Guard** (`tests/planAufloesung.test.mjs`) prüft vier Regeln: die Tabelle `planned_workouts` wird nur in `repo`/`schema` angefasst; `generateWeekPlan` läuft nur in `lib/plan.ts` (Saat); die Bausteine einer Plan-Zeile werden nur in `planRender` **definiert**; und wer die Rohzeilen holt, steht mit Grund in `HANDELT_AUF_ZEILEN`.

Die vierte ist die interessante. Es gibt legitime Verbraucher, die nichts anzeigen, sondern auf den Zeilen **handeln** — Uhr, Kalender, Aufräumen. Der Test fällt darüber kein Urteil, er erzwingt eine Entscheidung: wer neu dazukommt, muss sagen, warum er keine Sicht braucht. Dasselbe Muster wie der Zustands-Guard aus Phase 6.

**Abnahme wie verlangt:** vier echte Verstösse in eine echte Datei (`lib/nutrition.ts`) geschrieben — alle vier Regeln wurden rot, danach zurückgerollt. Dazu eine Gegenprobe im Test selbst, die einen nicht mehr greifenden Regex bemerkt (der häufigste Weg, wie ein Guard wertlos wird, ohne dass es jemand merkt).

**Tote Spalten — mit zwei Korrekturen an der Liste oben.** Jede Spalte vorher gegen Produktion geprüft, nicht nur gegen den Code:

| Spalte | Befund in Produktion | Ergebnis |
|---|---|---|
| `weekly_goal_km` | 4/4 Konten auf dem Default | entfernt |
| `mesocycle_week` | 4/4 auf 1 (nie fortgeschrieben) | entfernt |
| `training_history_notes` | 4/4 leer (Session 4 abgelöst) | entfernt |
| `coach_brain*` | 4/4 null (`lib/brain.ts` abgeschafft) | entfernt |
| `planned_workouts.status` | 89/89 `"geplant"`, nie gelesen | entfernt |
| `meals.verdict/tip` | **10/10 gefüllt** | **bleibt** |

`meals.verdict/tip` stand als tot in der Liste und ist es nicht: `lib/meal.ts` verlangt beide im Antwortschema, `mealTool` schreibt sie, `NutritionPanel` zeigt `verdict` an.

`status` war insofern besonders, als der **angezeigte** Wert quicklebendig ist — nur eben abgeleitet. Er kommt jetzt aus `planStatus(date)`, einer Funktion statt einer Spalte: eine gespeicherte Angabe „heute" ist am Tag darauf falsch, eine Spalte, die nur altern kann, ist keine Wahrheit.

**Zwei Migrationen, und die Reihenfolge ist der Punkt.** `status` war NOT NULL ohne Default. Ein Code-Stand, der sie nicht mehr schreibt, lässt dann jeden INSERT scheitern, solange die Spalte da ist — und ein Stand, der sie noch schreibt, scheitert, sobald sie weg ist. Es gibt keinen Zeitpunkt, an dem sich Drop und Deploy gefahrlos treffen. Deshalb: **0072** (nullable) verträgt sich mit beiden Ständen und lief sofort lokal UND produktiv; **0073** (die Drops) erst nach dem Deploy. Das ist die Umkehrung der bekannten Migrations-Lektion — beim Hinzufügen muss die Migration vor dem Code kommen, beim Entfernen danach. Steht jetzt so in CLAUDE.md.

Belegt, dass der neue Code mit der **alten** Datenbankform läuft: das Messskript gegen Produktion (Spalten noch vorhanden, Code kennt sie nicht mehr) meldete unverändert 0 von 16 Abweichungen — genau die Lage im Deploy-Fenster.

**CLAUDE.md** hat einen eigenen Abschnitt ganz oben bekommen („Die Datenbank ist das Zentrum — bitte zuerst lesen") mit den sieben Regeln, den vier Guard-Tests und dem Messbefehl.

1601 Prüfungen grün, Typecheck sauber, Lint bei den 17 vorbestehenden Warnungen (eine neue durch ein ungenutztes `today` gefunden und beseitigt).


---

### Phase 9 — Der Coach kann alles ändern, was dem Athleten gehört

**Ziel:** Punkt 8 des Zielbilds. Heute schreibt der Coach über 14 Werkzeuge in **10 von 24 Tabellen**. Die Lücken, die kein Sicherheitsgrund rechtfertigt, werden geschlossen; die übrigen Grenzen bekommen eine Begründung, die man nachlesen kann.

#### 9.1 — Chatverlauf gezielt löschen

Heute gibt es nur "Coach-Wissen löschen & neu starten" auf `/profil`: alles oder nichts. Der Coach bekommt eine Lösch-Operation für eine einzelne Nachricht oder einen Zeitraum, auf ausdrückliche Bitte des Athleten.

**Ändern ausdrücklich nicht.** Eine bereits gefallene Aussage umzuschreiben wäre Geschichtsfälschung — der Coach könnte eine falsche Auskunft nachträglich verschwinden lassen, und niemand würde es merken. Ein Löschen ist sichtbar, ein Umschreiben nicht.

Beim Bauen beachten: nach dem Löschen darf kein Verlauf entstehen, in dem zwei gleiche Rollen aufeinanderfolgen. `toAlternatingMessages` fängt das ab, aber sauberer ist, paarweise zu löschen (Frage samt zugehöriger Antwort).

#### 9.2 — Kalendertermine schreiben

Der Schreibweg existiert (`lib/calendar/write.ts`), wird aber nur automatisch als Plan-Spiegel benutzt. Der Coach bekommt Anlegen, Ändern und Löschen von Terminen.

Drei Grenzen, die nicht verhandelbar sind:
- **Nur im ausdrücklich gesetzten Schreibziel.** Es gibt höchstens eines, und der Athlet setzt es selbst.
- **Nur Termine, die von uns stammen** (an unserer Kennung erkennbar). Ein fremder Termin wird nie geändert und nie gelöscht.
- **Nur CalDAV.** Google und Microsoft sind mit reinem Lese-Scope angebunden; ein Schreibrecht dort würde den Zustimmungsbildschirm für alle Athleten aufblähen, auch für die, die gar nicht schreiben lassen wollen.

Der Grund für die Strenge: ein Kalender ist oft geteilt. Ein Bot, der in einen Firmenkalender schreibt, ist ein Risiko, das der Athlet bewusst freischalten muss.

#### 9.3 — Streckenprofil hochladen

Löschen kann er bereits. Hochladen läuft heute über den Browser, weil eine Marathon-GPX (rund 3.5 MB) an Vercels nicht konfigurierbarer Grenze für Anfragekörper liegt.

**Vorschlag:** GPX als Telegram-Anhang. Der Download läuft dort serverseitig — dieselbe Kette wie bei Fotos, die Vercel-Grenze greift gar nicht. Damit ist die Lücke geschlossen, ohne die Grössenbeschränkung zu umgehen. Im Web-Chat bleibt der Upload-Verweis.

#### 9.4 — Vollständigkeits-Prüfung

Für **jede** der 24 Tabellen wird festgehalten: darf der Coach lesen, darf er schreiben, und wenn nein — warum. Die Tabelle kommt in dieses Dokument. Was dabei als unbegründete Lücke auffällt, wird in dieser Phase mitgeschlossen.

Bereits geprüft und vorhanden: Quellen-Priorität, Wettkampfkalender-Einstufung, Kalender-Freigaben, Uhr-Auto-Push, Verbindung trennen.

#### Grenzen, die bleiben

| Bereich | Warum |
|---|---|
| Passwörter, Session- und OAuth-Tokens | Zugangsmittel, kein Athletendatum. Ein Werkzeug, das sie liest, macht jede eingeschleuste Anweisung zum Kontoverlust. |
| Andere Athleten | Die Trennung nach `userId` ist die Grundlage des Mehrbenutzer-Systems. |
| Modellwahl, Kostenbudget, Engine-Schwellen | Betreiber-Einstellungen. Ein Coach, der sein eigenes Budget hochsetzt oder seine Überlastungs-Schwellen lockert, ist kein Schutz mehr. |
| Kostenabrechnung (`api_usage`) | Buchhaltung. Schreibrecht hiesse, er könnte seine eigenen Kosten verändern. |
| Betriebsprotokolle (`sent_notifications`, `rate_limits`, `deleted_activities`) | Sie existieren, um Doppelversand, Missbrauch und die Wiederauferstehung gelöschter Aktivitäten zu verhindern. Schreibrecht hebelt genau das aus. |
| Konto anlegen oder löschen, E-Mail ändern | Irreversibel bzw. zugangsrelevant. Gehört hinter eine bewusste Bestätigung im Browser. |
| Geräte **verbinden** | Braucht einen OAuth-Redirect im Browser oder ein Passwort. Passwörter gehören nie in einen Chat. **Trennen** kann er. |
| Sync auslösen | Webhook und 10-Minuten-Cron decken es ab; häufigere Zugriffe auf Garmins inoffizielle Schnittstelle riskieren eine Kontosperre. `get_live_garmin_data` deckt "sieh jetzt nach" bereits ab. |
| Garmin-Kennzahlen überschreiben | Das sind Messwerte des Geräts. Sie zu ändern hiesse, eine Messung zu fälschen. |

**Abnahme**
- Die Vollständigkeits-Tabelle steht im Dokument, alle 24 Zeilen ausgefüllt.
- Jede neue Operation ist über den echten Werkzeug-Pfad gegen die Datenbank geprüft — **einschliesslich des Verweigerungsfalls** (fremder Kalendertermin, Verlauf eines anderen Athleten).

**Risiko:** mittel bei 9.2 (fremder Kalender), niedrig sonst.

#### Erledigt am 25.08.2026 (`79c1b26`)

**9.1 — Chatverlauf löschen.** Neu in `manage_memory` (`list_chat`, `delete_chat`), nicht als eigenes Werkzeug: es sind zwei Speicher, aber eine Frage. Sagt der Athlet „vergiss das", kann er den gemerkten Fakt meinen, den Wortwechsel — oder beides; in einem Werkzeug sieht das Modell beide Möglichkeiten auf einmal.

Die Einheit des Löschens ist immer ein **ganzer Wortwechsel** (Frage samt allem, was darauf geantwortet wurde). Das ist keine Bequemlichkeit: bliebe eine Antwort ohne ihre Frage stehen, wäre der Verlauf für den nächsten Aufruf eine Stolperstelle — genau die Fehlerklasse aus Session 7 und 28. Eine proaktive Nachricht bildet einen eigenen Wortwechsel, sonst wäre sie nicht ansprechbar.

**Geändert wird nie.** Ein Umschreiben wäre unsichtbar, ein Löschen ist es nicht — der Coach könnte sonst eine falsche Auskunft nachträglich verschwinden lassen. Die Prompt-Regel sagt zusätzlich: nur auf ausdrückliche Bitte, nie von sich aus.

**9.2 — Kalendertermine.** Neues Werkzeug `manage_calendar` (15. Werkzeug, im vereinbarten Korridor). Die drei Grenzen sind einzeln geprüft, jede mit dem Fall, in dem **nichts** passieren darf:
- Ohne gesetztes Schreibziel geht kein einziger Aufruf ans Netz.
- Ein Google-Kalender als Ziel wird abgelehnt — dort ist der Scope bewusst nur lesend.
- Ein fremder Termin wird weder geändert noch gelöscht. Geprüft wird **gegen die Liste aus dem Kalender selbst**, nicht gegen die Kennung im Werkzeug-Aufruf: die ist Modellausgabe.

Eigene Termine tragen den Präfix `aicoach-t-`. Eine Kollision mit dem Plan-Spiegel ist ausgeschlossen — dessen Kennung ist `aicoach-` plus Hex, und Hex enthält kein „t". Ohne diese Trennung hätte der nächste Spiegellauf jeden frei angelegten Termin weggeräumt, weil an dem Tag kein Training steht. Beim Trennen des Kalenders werden sie mit entfernt (sie haben keine berechenbare Kennung, also müssen sie gelesen werden).

**9.3 — Streckenprofil über Telegram.** Löschen konnte der Coach schon, hochladen nicht. Über Telegram lädt der **Server** die Datei herunter — Vercels Grenze für Anfragekörper greift auf diesem Weg gar nicht, sie wird also nicht umgangen. Erkannt wird am **Dateinamen**, nicht am Mime-Typ: Streckendateien kommen je nach Quelle als `application/gpx+xml`, `text/xml` oder — am häufigsten — `application/octet-stream`.

Welchem Wettkampf die Strecke gehört, wird nicht geraten: erst die Bildunterschrift, dann der einzige künftige Wettkampf, erst zuletzt der nächste — und dann steht der Hinweis dabei, wie man es korrigiert. Ohne künftigen Wettkampf wird nichts hinterlegt, aber die Datei trotzdem gelesen und ihr Inhalt genannt.

**Mitgeschlossen:** der Anzeigename. Er steht im Kontext und in jeder Anrede, war aber über **kein** Interface änderbar — auch nicht auf `/profil`. Jetzt über `update_athlete_settings`, und ausdrücklich nur der Name: E-Mail und Passwort-Hash liegen in derselben Tabelle und sind Zugangsmittel.

---

#### 9.4 — Vollständigkeit: alle 25 Tabellen

Das Dokument sprach von 24; es sind **25** (`db/schema.ts`, `pgTable`-Aufrufe gezählt).

| Tabelle | Lesen | Schreiben | Begründung, wo etwas fehlt |
|---|---|---|---|
| `users` | Name | Name | E-Mail und Passwort-Hash sind Zugangsmittel. Konto löschen ist irreversibel und gehört hinter eine Bestätigung im Browser. |
| `athlete_profiles` | ✓ | ✓ | `update_athlete_settings`, `update_performance_settings`, `manage_nutrition_targets` |
| `connections` | ob verbunden | trennen, Auto-Push | **Verbinden** braucht OAuth-Redirect oder Passwort — Passwörter gehören nie in einen Chat. Tokens liegen verschlüsselt und werden nie gelesen. |
| `calendars` | ✓ | Freigaben, Wettkampf-Einstufung | Das **Schreibziel** setzt der Athlet selbst. Der Coach dürfte sich sonst selbst Schreibrecht auf einen geteilten Kalender geben — und Termintitel sind untrusted input. |
| `calendar_events` | ✓ | — (Spiegel) | Das ist unsere Kopie des fremden Kalenders. Geschrieben wird in den **echten** Kalender (`manage_calendar`), nicht in den Spiegel. |
| `activities` | ✓ | ✓ | `log_training` (add/update/rate/delete) |
| `health_metrics` | ✓ | ✓ | `log_health_metric` |
| `engine_settings` | — | — | Betreiber-Einstellungen. Ein Coach, der seine eigenen Überlastungs-Schwellen lockert, ist kein Schutz mehr. |
| `deleted_activities` | — | indirekt | Grabsteine gegen die Wiederauferstehung gelöschter Aktivitäten. Schreibrecht hebelt genau das aus. |
| `sent_notifications` | — | — | Betriebsprotokoll gegen Doppelversand. |
| `scheduled_messages` | ✓ | ✓ | `schedule_message` |
| `races` | ✓ | ✓ | `manage_races` inkl. Strecke setzen/entfernen |
| `planned_workouts` | ✓ | ✓ | `edit_planned_workouts`, `update_training_plan`, `push_workout_to_watch` |
| `memory_entries` | ✓ | ✓ | `manage_memory` |
| `coach_messages` | ✓ | anlegen, **löschen** | Ändern nie — siehe 9.1. |
| `meals` | ✓ | ✓ | `log_meal` |
| `link_codes` | — | — | Verknüpfungscodes sind Zugangsmittel. |
| `garmin_metrics` | ✓ | — | Messwerte des Geräts. Sie zu ändern hiesse, eine Messung zu fälschen. |
| `api_usage` | — | — | Buchhaltung. Schreibrecht hiesse, er könnte seine eigenen Kosten verändern. |
| `user_model_settings` | — | — | Betreiber. Ein Coach, der sein eigenes Modell hochsetzt, umgeht das Budget. |
| `rate_limits` | — | — | Missbrauchsschutz. |
| `invite_codes` | — | — | Betreiber. |
| `password_reset_tokens` | — | — | Zugangsmittel. |
| `system_pulse` | — | — | Betriebsüberwachung. |
| `verarbeitete_updates` | — | — | Entprellung eingehender Webhooks. |

**Beim Zusammenstellen aufgefallen — nachgeholt am 26.08.2026 (`3a98b3c`):** `chat_summary`, `chat_summary_upto` und `chat_summary_at` auf `athlete_profiles` waren seit dem Wegfall von `lib/chatSummary.ts` tot. Entfernt im zweistufigen Ablauf (Code zuerst, Drop nach dem Deploy).

Dabei kam heraus, dass sie **nicht leer** waren: bei drei von vier Konten standen dort 369 bis 810 Zeichen alte Gesprächs-Zusammenfassungen. Abgeleitet und von niemandem gelesen — aber Inhalt des Athleten, und deshalb vor dem Drop nach `Dokumente/AI-Coach-Sicherung/` gesichert. **Tot hiess hier: der Code kennt sie nicht mehr — nicht: da steht nichts.**


---

### Phase 10 — Live-Zugriff auf jede verbundene App

**Ziel:** was noch nicht in der Datenbank steht, soll der Coach sich holen können — bei **jedem** verbundenen Anbieter, nicht nur bei Garmin.

#### Ausgangslage

| Anbieter | Live-Werkzeug heute |
|---|---|
| Garmin | `get_live_garmin_data`, rund 30 Kategorien |
| Strava | **keines** |
| Whoop | **keines** |
| Oura | **keines** |
| Polar | **keines** |
| Suunto | **keines** |
| Kalender | **keines** (nur das gespeicherte 21-Tage-Fenster) |
| Apple Health | **nicht möglich** — HealthKit hat keine Lese-API, Daten kommen ausschliesslich per Push vom Gerät |

Bei sechs von sieben abrufbaren Anbietern endet der Blick des Coachs also am letzten Sync.

#### Die Kostenfrage — frühere Begründung überholt

Bisher galt die Regel "wenige Werkzeuge, weil jede Definition bei jeder Nachricht mitgeht". Gemessen: rund 430 Tokens pro Werkzeug im Prompt-Prefix — 124 Werkzeuge wären rund 53'000 Tokens **pro Nachricht**, unbezahlbar.

Mit `defer_loading` (Tool Search, seit Session 43 aktiv) gilt das nicht mehr: die API schliesst zurückgehaltene Werkzeuge **aus dem Prefix aus**. Gemessen wurde der Sprung von 5'586 auf 613 Tokens. Zurückgehaltene Werkzeuge kosten im Ruhezustand nichts; bezahlt wird erst, was die Suche tatsächlich expandiert.

**Damit ist die alte Begründung gegen viele Werkzeuge weg.** Was bleibt, sind drei andere Grenzen:
- Anthropic nennt als Faustregel, dass die Treffsicherheit ab 30-50 Werkzeugen leidet. Mit Suche ist das entschärft, aber nicht aufgehoben.
- Jedes Schema muss gepflegt werden.
- **Rate-Limits.** Garmin ist eine inoffizielle Schnittstelle; ihre Anti-Bot-Systeme haben in diesem Projekt schon nach zwei Versuchen zugeschlagen. Ein Werkzeug, das 30 Abrufe in einem Zug auslöst, ist ein Kontosperr-Risiko.

#### Aufgaben

- **Korridor: 15 bis 20 zusätzliche Live-Werkzeuge**, verteilt auf die abrufbaren Anbieter (Strava, Whoop, Oura, Polar, Suunto, Kalender) — also grob zwei bis drei je Anbieter, thematisch geschnitten statt einzeln je Endpunkt. Das ist eine bewusste Obergrenze für den Moment, keine technische Grenze; die Begründung und das Signal zum Erhöhen stehen als Notiz im Code (`lib/coachTools.ts`, oberhalb von `ALLE_WERKZEUGE`).
- **Erst Datenbank, dann live.** Jedes Werkzeug sagt in seiner Beschreibung, welche Daten bereits im Kontext stehen und nicht abgerufen werden müssen. Ein Live-Abruf ist für "gerade eben" und für Felder, die der Sync nicht speichert — nicht für das, was ohnehin dasteht. Das ist die Regel dieses Dokuments, eine Ebene weiter gedacht.
- **Suchbegriffe an jedes Werkzeug.** Zurückgehaltene Werkzeuge findet das Modell nur über Name und Beschreibung. In Session 43 waren 12 von 24 Kategorien nicht auffindbar, weil der Suchbegriff schlicht nicht im Text stand ("Wettkämpfe" fand nichts, weil dort nur der Singular stand). Das kostet nichts und ist der Unterschied zwischen "vorhanden" und "benutzbar".
- **Garmin vervollständigen:** die 8 Einträge mit Status `teilweise` schliessen und die 37 mit `verzichtet` einmal daraufhin durchgehen, ob der Verzicht heute noch stimmt. Der Katalog auf `/admin` ist die Arbeitsliste.
- **Mutierende Aufrufe bleiben gesperrt** (26 im Garmin-Katalog). Ein versehentliches Löschen gegen das echte Konto ist nicht rückgängig zu machen. Ausnahme sind die bereits gebauten, gezielten Schreibwege (Uhr-Push, Workout löschen mit genannter id).
- **Abruf-Budget je Zug.** Kein Werkzeug darf beliebig viele Abrufe auslösen; bei Garmin gilt weiterhin sequenziell und mit Abbruch beim ersten Rate-Limit-Fehler.

#### Was jeder Anbieter zusätzlich hergibt

Grob, als Arbeitsgrundlage — die genaue Liste entsteht in der Phase am jeweiligen API-Dokument:

- **Strava:** Segmente und Segment-Bestzeiten, Ausrüstung samt Kilometerstand (Schuhwechsel), Routen, Athleten-Zonen, Clubs.
- **Whoop:** Zyklen, Recovery- und Schlaf-Details feiner als der Sync sie ablegt.
- **Oura:** Tags, Sessions, Herzfrequenz-Zeitreihen, Activity-Details.
- **Polar:** Übungs-Details, Nightly Recharge, Physical Info.
- **Suunto:** Workouts und Schlaf. **Achtung:** hier fehlt weiterhin der Partner-Zugang — das Werkzeug wäre gebaut, aber bis zur Freigabe nicht nutzbar.
- **Kalender:** Termine über das gespeicherte 21-Tage-Fenster hinaus (die Datensparsamkeits-Regel bleibt: geholt wird auf Nachfrage, gespeichert wird nur das Fenster).

#### Abnahme

- Für jeden verbundenen Anbieter kann der Coach einen Wert abrufen, der nicht im Kontext steht.
- Jedes neue Werkzeug ist über die Suche auffindbar — geprüft mit den Begriffen, die ein Athlet benutzen würde, nicht mit den Feldnamen.
- Der Prompt-Prefix wächst **nicht** (messen und im Commit festhalten).
- Ein Rate-Limit-Fehler bricht sauber ab und erzeugt eine verständliche Meldung statt einer Kontosperre.

**Risiko:** mittel. Der grösste Faktor ist nicht der Code, sondern die Zahl der Abrufe gegen fremde Schnittstellen.

#### Erledigt am 26.08.2026 (`25c6f84`)

**Dreizehn Werkzeuge, verteilt auf sechs Anbieter** — jedes liefert etwas, das die Datenbank nicht hat:

| Anbieter | Werkzeuge | Was daran nicht im Kontext steht |
|---|---|---|
| Strava | `get_strava_gear`, `get_strava_zones`, `get_strava_segment` | Schuh- und Radkilometer, die **in Strava** eingestellten Zonen, eigene Segment-Bestzeit |
| WHOOP | `get_whoop_recovery`, `get_whoop_strain` | SpO2 und Hauttemperatur; Tages-Strain (zählt den ganzen Tag, nicht nur Einheiten) |
| Oura | `get_oura_readiness`, `get_oura_activity`, `get_oura_sessions` | Die **Bestandteile** der Readiness, Schritte/Sitzzeit, Nickerchen und Notizen |
| Polar | `get_polar_recharge`, `get_polar_thresholds`, `get_polar_cardio_load` | ANS-Ladung, Schwellen laut Polar, Polars **eigenes** Lasturteil |
| Suunto | `get_suunto_workouts` | Trainings — ohne Partner-Zugang aber nicht nutzbar |
| Kalender | `get_calendar_events` | Termine über die gespeicherten 21 Tage hinaus |

**Die Abnahme „der Prefix wächst nicht" ist gemessen:** 3'463 Zeichen mit und ohne die neuen Werkzeuge, weil alle dreizehn zurückgehalten sind. Ein Test hält das fest und scheitert, sobald eines nicht mehr `defer_loading` trägt.

**Dabei eine Falle gefunden, die ich selbst aufgestellt hätte.** Der Notausgang (`werkzeugeNachladen = 0`) schickt ALLE Definitionen bei JEDER Nachricht mit — mit den neuen wären das 32'449 statt 27'792 Zeichen gewesen, also fast doppelt so teuer wie vor dieser Phase. Der Zweig existiert aber, um den Zustand von **vorher** herzustellen. Die Live-Werkzeuge bleiben dort jetzt draussen.

**Warum dreizehn und nicht zwanzig.** Der Korridor ist eine Obergrenze, kein Soll. Bei dreizehn war die Liste zu Ende; die nächsten Kandidaten wären Wiederholungen dessen, was der Sync ohnehin ablegt. Aufzufüllen hätte einen Preis: Anthropic nennt als Faustregel, dass die Treffsicherheit ab 30-50 Werkzeugen leidet, und die wiederkehrende Störung dieses Projekts ist nicht „das Werkzeug fehlt", sondern „das Modell hat es nicht aufgerufen". Stand jetzt: **28 Werkzeuge gesamt**.

**Token-Erneuerung mit denselben Sperren, nicht daneben.** WHOOPs Refresh-Token ist einweg — erneuern zwei Läufe gleichzeitig, hält einer danach ein ungültiges. Die Live-Werkzeuge nutzen deshalb dieselbe Datenbank-Sperre wie der Sync.

**Nachgeholt am 26.08.2026 (`3a98b3c`):** die fünf Kopien in `lib/sync.ts` sind zusammengelegt, alles läuft jetzt über `lib/anbieterZugang.ts`. Beim Zusammenlegen zeigte sich, dass die Kopien **bereits auseinandergelaufen** waren — die Live-Fassung wartete 15 Sekunden im 500-ms-Takt auf einen fremden Refresh, `sync.ts` 30 Sekunden im 250-ms-Takt, und der Kommentar dort erklärt warum. Genau die Sorte Fehler, die man in einer von sechs Kopien korrigiert.

**Garmin-Katalog** (teilweise 8 → 6): die Trainingsbereitschaft nimmt jetzt gezielt den Stand **nach dem Aufwachen** (`inputContext` WAKEUP) statt des erstbesten Eintrags — für die Morgennachricht ist genau dieser Zeitpunkt gemeint. Und die Trinkmenge stand als „erreicht nie den Chat-Coach" im Katalog; das stimmt nicht mehr, seit die Tageszähler im flüchtigen Block stehen. Die übrigen sechs bleiben mit ihrer Begründung stehen (Intraday-Serien, unbekannte Einheiten der Bestleistungen, Körperanalyse-Waage). Die 37 `verzichtet`-Einträge wurden durchgesehen — Golf, Zyklus-Tracking und Geräte-Wecker sind für einen Ausdauercoach unverändert ohne Nutzen.

**47 neue Prüfungen, 1824 gesamt grün.** Darunter jedes Werkzeug mit den Wörtern, die ein **Athlet** benutzt („schuhe", „nickerchen", „ferien") statt mit Feldnamen — genau daran ist es in Session 43 gescheitert. Dazu die Verweigerungsfälle: nicht verbunden ist eine Auskunft und keine Störung, ein Rate-Limit bricht sauber ab, eine unbrauchbare Segment-id geht gar nicht erst ans Netz, und ein 500er des Anbieters liefert einen Satz statt eines rohen Objekts.

**Nicht verifizierbar, unverändert seit Session 1:** ob das Modell die neuen Werkzeuge im echten Gespräch findet und zum richtigen Zeitpunkt aufruft. Die Auffindbarkeit ist am Suchtext geprüft, die Abrufe sind gegen nachgebaute Antwortformen geprüft — was fehlt, ist der echte Betrieb. Messbar wird es über `coach_last_turn` auf `/admin`: steht dort oft `suchen > 0` bei leerem `tools`, hat das Modell gesucht und nichts Passendes gefunden.


---

## Was ausdrücklich nicht gemacht wird

- **Keine Duplikat-Zeilen für Wettkämpfe.** Weg A: `races` bleibt die Quelle, die Auflösung legt sie an genau einer Stelle über den Plan. Zwei Zeilen für dieselbe Sache müssten synchron gehalten werden — daran sind schon einmal vierzehn doppelte Fussballmatches entstanden.
- **Kein Kontext-Cache in der Datenbank** (siehe Phase 7).
- **Keine Änderung an der Trainingswissenschaft**, an der Modellwahl, an den Kosten oder an den Geräte-Anbindungen. Das ist ein Umbau der Verkabelung, nicht der Fachlogik.
- **Das Referenzdokument bleibt im Code.** Es ist die Leitplanke gegen Modell-Halluzination und keine Athletendaten.

---

## Offene Entscheidungen

| Phase | Frage |
|---|---|
| 6 | Einstellungs-Cache ganz entfernen oder behalten und die Verzögerung ehrlich anzeigen? Entscheidung nach gemessener Abfragedauer. |
| ~~7~~ | ~~Kontext im Protokoll vollständig, gekürzt oder als Hash?~~ **Entschieden am 25.08.2026:** Struktur statt Inhalt (Faktor 20 kleiner, keine Gesundheitsdaten). Aufbewahrung erledigt sich selbst — es steht nur der letzte Zug im Feld. |
| 9 | GPX über Telegram — bauen oder beim Browser-Upload bleiben? Entscheidung, sobald die anderen drei Lücken zu sind. |
| 10 | ~~Viele einzelne Werkzeuge oder eines je Anbieter?~~ **Entschieden am 25.08.2026:** dazwischen, Korridor 15-20 zusätzliche Werkzeuge, thematisch geschnitten. Erhöhbar, sobald das Signal im Code dafür spricht. |

---

## Reihenfolge und Zwischenstopp

Phasen 1 bis 4 lösen das gemeldete Problem. **Nach Phase 4 ist ein Zwischenstopp vorgesehen**: am echten Coach beurteilen, ob es reicht.

Phasen 5 bis 8 sind Absicherung dagegen, dass es zurückkommt — sinnvoll, aber nicht dringend.

Phasen 9 und 10 sind eigenständiger Ausbau und hängen an keiner der anderen. Sie lassen sich vorziehen, wenn eine Lücke im Alltag stört. **Phase 10 sollte allerdings nicht vor Phase 2 laufen:** solange es mehrere Auflösungen gibt, weiss ein neues Live-Werkzeug nicht verlässlich, was schon in der Datenbank steht — und holt dann Daten, die längst da sind.
