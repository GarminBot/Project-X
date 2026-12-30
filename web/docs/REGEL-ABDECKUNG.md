# Regel-Abdeckung: wo jede Regel durchgesetzt wird

Stand 23.12.2026, Code-Stand `a60a1510` (vor der Stabilisierung). Erste Lieferung aus dem
Auftrag «Stabilisierung nach Audit 22.12.2026», Abschnitt 1. Nur lesend erhoben; die Belege
zeigen auf Dateien unter `web/`.

**Nummern:** Die erste Spalte ist die Nummer in Fynns Fassung, die zweite die im Repo. Bis R-68
sind sie gleich. Repo R-69 bis R-81 ist das Gelände, Fynns R-69 bis R-98 sind im Repo R-82 bis R-111.
R-99 bis R-106 (Multisport-Delta vom 06.12.) fehlen hier: das Dokument lag nicht vor.

**Durchsetzung:** *Code* erzwingt oder rechnet · *Validator* findet einen Verstoss (sperrt aber nicht
unbedingt) · *gerechneter Kontext* gibt dem Modell das Ergebnis als Auftrag · *nur Prompt-Text* steht
nur in der Anweisung. **Rang:** Stufe 1 bis 5 nach R-107.

**Ergebnis:** 111 Regeln, davon 22 Validator, 6 nur Prompt-Text, 49 gerechneter Kontext, 34 Code.
64 Regeln prüft keiner der vier Wege, auf denen sich der Plan ändert.

| Fynn | Repo | Regel | Durchsetzung | Rang | Auslöser | Beleg | Lücke |
|---|---|---|---|---|---|---|---|
| R-01 | R-01 | Grundmodell der Intensitätsverteilung nach Sportart | Validator | 3 | Wochenplan | lib/plan.ts:424-425; lib/intensitaet.ts:140 | Nur Mindestzahl und Kontingent werden geprüft, die Blockform (HIT-Block, dann LIT-Wochen) nicht; der Formel-Rückfall beginnt zudem mit einer LIT-Woche (lib/zyklus.ts:399). |
| R-02 | R-02 | Deload-Woche nach Zyklen, Volumen −30–35 % | Validator | 4 | Wochenplan, Chat | lib/wochenumfang.ts:388-393; lib/planPruefKontext.ts:207-208 | Keine Differenzierung nach muskuloskelettaler Last und kein Laktattest-Schritt. |
| R-03 | R-03 | Einsteiger linear, +10 %, Lauf höchstens 1.10-fach | Validator | 4 | Wochenplan, Chat | lib/wochenumfang.ts:278; lib/intensitaet.ts:156 | Die 1.10-Laufgrenze (R-81) ist nur gerechneter Kontext (lib/gelaendeRegeln.ts:872). |
| R-04 | R-04 | CTL-Zieltrajektorie zum A-Wettkampf | **nur Prompt-Text** | 4 | keiner | lib/zyklus.ts:347 (ctlZielpfad; grep nach Aufrufern leer); lib/frameworkDoc.ts:190 | Die Funktion ist gebaut, aber nirgends angeschlossen. |
| R-05 | R-05 | Zu schneller CTL-Aufbau führt zu Deload | gerechneter Kontext | 4 | keiner | lib/coach.ts:3997; lib/zyklus.ts:305 | Nur Ramp-Satz ohne Zielpfad, Completion oder Vorziehen der Deload-Woche. |
| R-06 | R-06 | Verpasste Einheit: Rest der Woche neu verteilen | Code | 4 | Fortschreibung | app/api/cron/plan-review/route.ts:161-180; lib/plan.ts:1217 | Code löst die Neuplanung aus, die Verteilung macht das Modell; nur die Umfangsgrenze wird nachgeprüft. |
| R-07 | R-07 | Rückkehr nach Pause oder Krankheit dosiert | Code | 1 | Wochenplan, Chat, Lastprüfung | lib/plan.ts:3459; lib/wochenumfang.ts:287-292 | Code sperrt nur offene Krankheit beim Neuaufbau, der Chat warnt nur; Intensität erst nach 1–2 Wochen ist nicht erzwungen. |
| R-08 | R-08 | Taper überschreibt Zyklus vor A-Wettkampf | gerechneter Kontext | 4 | keiner | lib/coach.ts:3042; lib/framework.ts:714 | Die Volumenreduktion von 20 bis 60 % wird nicht geprüft. |
| R-09 | R-09 | Kalendermarker ersetzt Zyklus durch Spezialprofil | gerechneter Kontext | 2 | keiner | lib/coach.ts:4358; lib/framework.ts:730 | Kein Code prüft, dass der Plan dem Spezialprofil folgt. |
| R-10 | R-10 | Negativer TSB allein löst nichts aus | gerechneter Kontext | 4 | Lastprüfung | lib/gating.ts:421; lib/coach.ts:3475 | Kürzt das Modell trotzdem, meldet es nichts. |
| R-11 | R-11 | Z1/Z2 nur bei Krankheit oder NFOR reduzieren | gerechneter Kontext | 4 | Lastprüfung | lib/gating.ts:421; lib/coach.ts:3475 | Kein Schreibschutz für lockere Einheiten. |
| R-12 | R-12 | Schwelle nur bei TSB plus HRV/RHR reduzieren | gerechneter Kontext | 4 | Lastprüfung | lib/gating.ts:417; lib/coach.ts:3475 | Nur Empfehlung im Kontext. |
| R-13 | R-13 | HIT-Downgrade nach Gesamtbild der Signale | gerechneter Kontext | 4 | Lastprüfung | lib/gating.ts:399-407; lib/coach.ts:3475 | Kein Mehrheitsurteil aus fünf Signalen (TSB plus HRV/RHR, Stress separat) und keine Durchsetzung. |
| R-14 | R-14 | HRV zwei Tage tief: HIT ersetzen | gerechneter Kontext | 1 | Lastprüfung | lib/gating.ts:377; lib/coach.ts:3475 | Die HIT-Einheit wird nicht vom Code ersetzt. |
| R-15 | R-15 | Stress-Score reduziert abgestuft nach Session-Typ | gerechneter Kontext | 4 | Lastprüfung | lib/gating.ts:285; lib/coach.ts:3475 | Nur Empfehlung im Kontext. |
| R-16 | R-16 | NFOR: Entlastungswoche und ärztliche Abklärung | gerechneter Kontext | 1 | Lastprüfung, Fortschreibung | lib/gating.ts:356; lib/plan.ts:1308 | Code stösst die Neuplanung an, prüft aber weder die Entlastungswoche noch den Abklärungshinweis. |
| R-17 | R-17 | Wattspike am Hügel allein kein Downgrade | gerechneter Kontext | 4 | keiner | lib/execution.ts:243-251 | Keine kombinierte Prüfung HF, Pace und VI; das Gate kennt VI gar nicht. |
| R-18 | R-18 | NP, IF, VI, EF nach Session berechnen | Code | 5 | keiner | lib/execution.ts:191-219 | Gegen das geplante Ziel-Band der Einheit wird nicht geprüft. |
| R-19 | R-19 | Decoupling bei langer Z1/Z2-Einheit | Code | 5 | keiner | lib/execution.ts:118; lib/execution.ts:228 | keine gefunden |
| R-20 | R-20 | Kraft-Last in ATL/CTL einrechnen | Code | 4 | Lastprüfung | lib/trainingLoad.ts:158-166 | Kraft mit Pulsdaten rechnet nach Herzfrequenz statt Session-RPE mal Dauer. |
| R-21 | R-21 | Morgenbericht automatisch nach Nachtdaten | Code | 5 | keiner | lib/proactive.ts:605 | keine gefunden |
| R-22 | R-22 | Ernährungsbaustein mit Vorausschau im Morgenbericht | gerechneter Kontext | 5 | keiner | lib/briefing.ts:589-615 | Nur an ausgewählten Tagen und abschaltbar; die Vorausschau auf morgen wurde nicht als Rechnung gesehen. |
| R-23 | R-23 | Feste Texte bei Zustandswechseln | gerechneter Kontext | 5 | keiner | lib/zustandstexte.ts:59-65; lib/coach.ts:4455 | Der Text geht ans Modell und wird nicht wörtlich erzwungen. |
| R-24 | R-24 | Handlungsanweisung bei wenig Kalorien oder Schlaf | gerechneter Kontext | 1 | keiner | lib/coach.ts:3361; lib/coach.ts:4273 | Keine Prüfung, ob der Athlet die Anweisung erhält. |
| R-25 | R-25 | Ernährung oder Schlaf als Flaschenhals benennen | gerechneter Kontext | 5 | keiner | lib/coach.ts:3425; lib/execution.ts:539 | keine gefunden |
| R-26 | R-26 | Nie Gerätemarke nennen | **nur Prompt-Text** | 5 | keiner | lib/coach.ts:561; lib/briefing.ts:118 | Kein Ausgabefilter gefunden (grep ohneMarke/Geraetemarke in lib). |
| R-27 | R-27 | Vorsichtige Tonalität bei Trend und Ziel | **nur Prompt-Text** | 5 | keiner | lib/frameworkDoc.ts:190 (Dokument im Planprompt); grep R-27/Zielpfad in coach.ts und coachStil.ts leer | Keine Prüfung auf exakte Zahlenprognosen. |
| R-28 | R-28 | Trainingslager: mehr Volumen, engeres Gating, Abklingwoche | gerechneter Kontext | 4 | keiner | lib/framework.ts:808; lib/coach.ts:4358 | Gating wird im Lager nicht enger (lib/gating.ts kennt kein Lager), Abklingwoche nicht geprüft. |
| R-29 | R-29 | Höhenlager mit Re-Akklimatisation ohne Tests | gerechneter Kontext | 4 | keiner | lib/framework.ts:730; lib/mx.ts:231 | Test-Aussetzung nur als Satz, keine Planprüfung. |
| R-30 | R-30 | Hitzeakklimatisierung 7–14 Tage oder 4–6 Wochen | gerechneter Kontext | 4 | keiner | lib/framework.ts:730; lib/mx.ts:231 | Keine Planprüfung. |
| R-31 | R-31 | MX: Technik und Rad alternierend, Sharpening | gerechneter Kontext | 5 | keiner | lib/framework.ts:719; lib/framework.ts:738 | Keine Planprüfung. |
| R-32 | R-32 | Geplante Session in Step-Schema kompilieren | Validator | 5 | keiner | lib/watchStepGen.ts:270-280; lib/watchStepGen.ts:300 | Die Schritte schreibt das Modell, der Code prüft sie und lässt nachbessern. |
| R-33 | R-33 | Race-Day-Steps nach Streckenprofil und GAP | gerechneter Kontext | 5 | keiner | lib/racePlan.ts:125; lib/coach.ts:14 | Pacing je Abschnitt nur als Text; streckenbasierte Geräteschritte nicht gefunden (grep gpx/strecke in lib/watchStepGen.ts leer). Seit R-155 geht am Renntag ohnehin nur das Einlaufen aufs Gerät, eine Zielpace nur auf flacher Strecke. |
| R-34 | R-34 | Export als FIT/ZWO, Push, Anzeige als Band | Code | 5 | keiner | app/api/workout/[id]/fit/route.ts:59; lib/workoutFile.ts:185 | Keinen ZWO-Export gefunden (grep zwo in app und lib/workoutFile.ts). |
| R-35 | R-35 | Vereinbarte Wochenstruktur als dauerhaftes Skelett anwenden | Code | 2 | Wochenplan, Chat | lib/plan.ts:3384; lib/planEditTool.ts:900 | Im Chat nur ACHTUNG; Ausschlussregeln und belegte Tage werden nur geprüft, nicht umgesetzt. |
| R-36 | R-36 | Tagesbedarf deterministisch als Spanne rechnen | Code | 5 | keiner | lib/nutritionStore.ts:355; lib/tdee.ts:1 | keine gefunden |
| R-37 | R-37 | Essensvorschlag im Kurzformat mit Handmass | gerechneter Kontext | 5 | keiner | lib/briefing.ts:589; lib/briefing.ts:103 | Nur wenn der Tag es rechtfertigt, statt bei jedem Morgenbericht; Format nur Prompt. |
| R-38 | R-38 | Post-Training-Bericht nur bei Auffälligkeit | Code | 5 | keiner | lib/engines/decision.ts:275-291 | keine gefunden |
| R-39 | R-39 | Amateur-Feldtest ohne Deload, adaptive Kadenz | gerechneter Kontext | 5 | keiner | lib/coach.ts:4356; lib/fundament.ts:731 | Kadenz adaptiert nur in der Fundamentphase (4 Wochen), nicht nach EF-/KPI-Drift; kein Nachweis, dass der Test eingeplant wird. |
| R-40 | R-40 | Morgensignal und Puls-Verhalten konvergent rückmelden | gerechneter Kontext | 5 | keiner | lib/sync.ts:1224; lib/execution.ts:705 | Die vorsichtige Formulierung wird nicht geprüft. |
| R-41 | R-41 | Mehrsport: nur führende Disziplin hart, Gesamtkontingent | Validator | 4 | keiner | lib/planSanity.ts:1453-1459; lib/coach.ts:3758 | Befund nur in /plan und Chat-Kontext, kein Zweitversuch; Kraft zählt nicht ins Kontingent; die führende Disziplin ist nur Kontexttext. |
| R-42 | R-42 | MX hat Vorrang, Rad zuerst reduzieren | Validator | 4 | keiner | lib/planSanity.ts:1453-1459; lib/mx.ts:476 | Beim Downgrade entsteht nur ein Gate-Satz; dass wirklich zuerst das Rad gestrichen wird, prüft nichts. |
| R-43 | R-43 | Limiter gewichten, starke Disziplinen auf Erhaltungsdosis | gerechneter Kontext | 5 | keiner | lib/coach.ts:3758; lib/coach.ts:3647 | Die limiter-gewichtete Slot-Verteilung und die Erhaltungsdosis sind nicht als Sperre oder Zweitversuch geprüft. |
| R-44 | R-44 | MX und Fussball: RPE gleichrangig mit HF | **nur Prompt-Text** | 5 | keiner | lib/framework.ts:863; lib/trainingLoad.ts:155 | Code führt RPE nur bei der MX-Last; Zielvorgabe geplanter Einheiten und Fussball sind nicht abgedeckt. |
| R-45 | R-45 | Flüssigkeitsbedarf aus Wetter und Session rechnen | Code | 5 | keiner | lib/hydration.ts:259; lib/sync.ts:1265 | keine gefunden |
| R-46 | R-46 | Anpassung sofort im Plan, Dauerhaftes ins Gedächtnis | Validator | 2 | Chat | lib/coach.ts:574; lib/engines/nachfassen.ts:40 | Nachgefasst wird nur bei erkannter Behauptung oder Absicht; die Einordnung einmalig/dauerhaft bleibt beim Modell. |
| R-47 | R-47 | MX-Downgrade nie als lockeres MX, feste Leiter | gerechneter Kontext | 4 | Lastprüfung | lib/mx.ts:476; lib/coach.ts:3475 | Eine submaximale MX-Einheit im geschriebenen Plan wird nicht erkannt. |
| R-48 | R-48 | MX-Tag als Moto-Serie statt Zeitblock | **nur Prompt-Text** | 5 | keiner | lib/phasePlan.ts:328 | Keine Prüfung des Formats. |
| R-49 | R-49 | MX-Last als RPE mal Dauer, Rennen höher | Code | 4 | Lastprüfung | lib/trainingLoad.ts:102; lib/trainingLoad.ts:155 | keine gefunden |
| R-50 | R-50 | Morgenbericht zeigt immer die Rohwerte | gerechneter Kontext | 5 | keiner | lib/briefing.ts:474; lib/briefing.ts:184 | Keine Prüfung, ob die Nachricht alle Werte nennt. |
| R-51 | R-51 | Mindestzahl Qualitätsreize nach Wochenstunden | Validator | 3 | Wochenplan | lib/plan.ts:424-425; lib/intensitaet.ts:140 | Nur Zweitversuch beim Neuaufbau; Netz und Chat-Werkzeug prüfen die fehlende Qualität nicht. |
| R-52 | R-52 | Schwellenformat rotieren statt identisch wiederholen | gerechneter Kontext | 5 | keiner | lib/coach.ts:4398; lib/schwellenFormat.ts:128 | Keine Prüfung, ob der Plan das gerechnete Format nimmt. |
| R-53 | R-53 | MX-Zwischentage mit Grundlage und Athletik füllen | Code | 3 | Wochenplan | lib/planNormalize.ts:322; lib/plan.ts:3384 | Nur mit Skelett-Rollen grundlage/athletik; ohne Skelett nur Prompt. |
| R-54 | R-54 | MX-Baustein wählen, bei Vorlast Technik statt Moto | gerechneter Kontext | 5 | keiner | lib/coach.ts:3707; lib/mxBibliothek.ts:125 | Die Sicherheitsregel zu Drills mit eingeschränkter Bremse oder Kupplung ist nur Prompt-Text. |
| R-55 | R-55 | Grip-Decay messen und individuell auswerten | Code | 5 | keiner | lib/sync.ts:1103; lib/mxEingabe.ts:82 | Die Folgerung (Fokus MX10 bei wiederholtem Decay) bleibt Kontext. |
| R-56 | R-56 | Rundenkennzahlen und Lap Decay je Moto | Code | 5 | keiner | lib/sync.ts:1100 | keine gefunden |
| R-57 | R-57 | MX-Deutungen immer als Hypothese formulieren | gerechneter Kontext | 5 | keiner | lib/mxMessung.ts:245; lib/sync.ts:1127 | Keine Prüfung, ob die Antwort des Modells Kausalität, Overtraining oder Diagnose behauptet. |
| R-58 | R-58 | MX-Sechs-Säulen-Profil je Zyklus, schwächste Säule als Fokus | gerechneter Kontext | 5 | keiner | lib/mxLimiter.ts:203; lib/coach.ts:3634 | Ob der Bericht die Schwäche benennt und der Block sie aufgreift, prüft niemand. |
| R-59 | R-59 | Vier Morgen-Items abfragen, fliessen in Mehrsignal-Logik | Code | 5 | Lastprüfung | lib/briefing.ts:821; lib/overload.ts:294 | keine gefunden |
| R-60 | R-60 | Hyrox-Renn-Splits, Zeitbudget, Zielzeit als Spanne | gerechneter Kontext | 5 | keiner | lib/rennDiagnostik.ts:145; lib/coach.ts:3216 | Ob der Plan Fokus und Erhaltungsdosis umsetzt, wird nicht geprüft. |
| R-61 | R-61 | Ankereinheiten nie streichen, Streichreihenfolge, zwei harte Tage | Validator | 2 | Wochenplan, Chat | lib/planSanity.ts:759; lib/skeleton.ts:903 | Zwei harte Tage zählt nur Hyrox und Masters; Überspringen statt Umverteilen ist reiner Prompt-Text (lib/phasePlan.ts:300). |
| R-62 | R-62 | Hyrox Compromised-Running-Progression und Roxzone-Training | gerechneter Kontext | 5 | keiner | lib/hyrox.ts:100; lib/framework.ts:749 | Keine Prüfung, ob der Plan die gerechnete Stufe enthält. |
| R-63 | R-63 | Hyrox-Kraftblöcke, Übergewicht, Deload, Autoregulation, Testbatterie | gerechneter Kontext | 5 | keiner | lib/hyrox.ts:124; lib/coach.ts:3224 | Stationslasten, Halbierung der Sätze und Testbedingungen werden nicht geprüft. |
| R-64 | R-64 | Renntaktik fixieren, danach nichts Neues | gerechneter Kontext | 5 | keiner | lib/hyrox.ts:146; lib/rennDiagnostik.ts:185 | Nichts Neues in der Wettkampfwoche wird nicht geprüft. |
| R-65 | R-65 | Segment-Diagnostik aus Renndaten lenkt den Trainingsfokus | gerechneter Kontext | 5 | keiner | lib/rennDiagnostik.ts:145; lib/coach.ts:3216 | Die limiter-gewichtete Planung wird nicht nachgeprüft. |
| R-66 | R-66 | Kraftphase ableiten, Kraft nie auf null | Code | 3 | Wochenplan, Fortschreibung, Chat | lib/plan.ts:3414; app/api/cron/plan-review/route.ts:380 | Phasenparameter (Wiederholungen, Intensität) sind nur Kontext; der Chat warnt nur. |
| R-67 | R-67 | Plyometrie-Stufen, Bodenkontakte, frisch platzieren | Validator | 4 | keiner | lib/planSanity.ts:1927 | Meldet nur auf /plan und im Coach-Kontext; kein Zweitversuch; Stufenwechsel nach beschwerdefreien Wochen wird nicht geprüft. |
| R-68 | R-68 | Kraft als Verletzungsschutz, Nordics, Prävention bei Flag erhöhen | Validator | 3 | keiner | lib/planSanity.ts:1502; lib/coach.ts:3475 | Nordics-Befund ist nur ein Hinweis; Prävention erhöhen und die Begründung sind nur Kontext. |
| Gelände | R-69 | Höhenmeter-Spitze bergauf begrenzen, Wochenaufstieg nachfragen | gerechneter Kontext | 4 | Lastprüfung | lib/plan.ts:2461; lib/overload.ts:522 | Kein Plan wird gegen die Grenze geprüft; die Spitze zählt erst nachträglich im Verletzungsflag. |
| Gelände | R-70 | Flachland-Modus für bergiges A-Rennen | gerechneter Kontext | 5 | keiner | lib/gelaendeRegeln.ts:727; lib/coach.ts:2666 | Geländeblock und Verbot, Bandwerte zu übertragen, werden nicht geprüft. |
| Gelände | R-71 | Spezifischer Aufbau im renntypischen Gelände | gerechneter Kontext | 5 | keiner | lib/gelaendeRegeln.ts:735; lib/coach.ts:2666 | Keine Prüfung von Aufbaubeginn oder grösster Einheit. |
| Gelände | R-72 | Abfahrten dosiert aufbauen, 72 h zwischen Spitzen | gerechneter Kontext | 4 | Lastprüfung | lib/gelaendeRegeln.ts:865; lib/overload.ts:522 | Grenze und 72-h-Abstand werden am Plan nicht geprüft. |
| Gelände | R-73 | Abstiegs-Taper und Erholung nach Bergrennen | gerechneter Kontext | 4 | keiner | lib/gelaendeRegeln.ts:710; lib/plan.ts:2461 | Taper-Deckel und Sperre nach dem Rennen sind nicht validiert. |
| Gelände | R-74 | Abstieg als eigener Kanal, danach keine Schlüsseleinheit | gerechneter Kontext | 4 | keiner | lib/gelaendeRegeln.ts:237; lib/gelaendeRegeln.ts:865 | Die 48-72-h-Sperre und die halbierte Entlastungswoche prüft niemand am Plan. |
| Gelände | R-75 | Exzentrische Kraft für Quadrizeps und Waden | gerechneter Kontext | 3 | keiner | lib/gelaendeRegeln.ts:743; lib/coach.ts:2666 | Kein Check auf exzentrische Übungen, Abstand oder 10-Tage-Erhaltung. |
| Gelände | R-76 | Gehblöcke am Steilen trainieren | gerechneter Kontext | 5 | keiner | lib/gelaendeRegeln.ts:747 | Gehblock je Belastungswoche und Uhr-Vorgabe werden nicht geprüft. |
| Gelände | R-77 | Stöcke: Einsatzbereich und Training | gerechneter Kontext | 5 | keiner | lib/gelaendeRegeln.ts:749 | Nur ein Kurzsatz; Stocktraining und Abraten sind Sache des Modells. |
| Gelände | R-78 | Ein HIT als Bergintervall pro Belastungswoche | gerechneter Kontext | 5 | keiner | lib/gelaendeRegeln.ts:754; lib/plan.ts:2461 | Zahl und Form der Bergintervalle werden nicht validiert. |
| Gelände | R-79 | Bergauf nie ein Pace-Ziel auf der Uhr | Code | 5 | keiner | lib/watchStepGen.ts:526; lib/uhr/bergaufZiel.ts:32 | Wahl zwischen Leistung, Puls und RPE bleibt Prompt-Sache. |
| Gelände | R-80 | Ökonomie-Trends nur aus flachen Einheiten | Code | 5 | keiner | lib/execution.ts:63; lib/execution.ts:473 | keine gefunden |
| Gelände | R-81 | Kein Lauf über 1.10 mal längster der 30 Tage | gerechneter Kontext | 4 | Lastprüfung | lib/gelaendeRegeln.ts:847; lib/overload.ts:522 | Kein Schreibweg prüft die Distanzgrenze; nur das Verletzungsflag zählt eine gelaufene Spitze. |
| R-69 | R-82 | Arm-Pump-Baustein zweimal pro Woche im Kraft-Slot | Validator | 5 | keiner | lib/planSanity.ts:1897; lib/coach.ts:3731 | Nur Befund auf /plan und im Kontext; Wirksamkeit am Grip-Decay wird nicht automatisch ausgewertet. |
| R-70 | R-83 | Masters: VO2max phasenabhängig, 72 h, höchstens zwei Tage | Code | 4 | Wochenplan, Fortschreibung, Chat | lib/plan.ts:458; lib/wochenvertragNetz.ts:421 | Code erzwingt nur den Abstand; Höchstzahl harter Tage und VO2max-Takt sind Befunde (pruefeMasters, pruefeVo2maxErhalt), die reduzierte Blockwoche wird nur gemeldet. |
| R-71 | R-84 | Session-Varianten Rad und Lauf rotieren | Validator | 5 | keiner | lib/planSanity.ts:1828; lib/coach.ts:4406 | Nur Hinweise (Monotonie, Einsteigerformen), ohne Zweitversuch oder Sperre. |
| R-72 | R-85 | MX-Rennserie: kein 3:1, Frische vor Fahren | Validator | 4 | Wochenplan, Chat | lib/plan.ts:2730; lib/planEditTool.ts:977 | Der Mikrozyklus selbst ist nur Kontext; ein Verstoss kann stehen bleiben. |
| R-73 | R-86 | Einsteiger/Wiedereinstieg mit Exit-Kriterien, nie Dauerzustand | Code | 4 | Fortschreibung | lib/fundamentPflege.ts:138; app/api/cron/plan-review/route.ts:185 | Das Intensitätsverbot während der Phase ist nur ein Befund (lib/planSanity.ts:1212), ohne Zweitversuch und ohne Netz. |
| R-74 | R-87 | Grundmodell je Sportart statt 3:1 für alle | Code | 4 | Wochenplan | lib/framework.ts:430; lib/plan.ts:2194 | keine gefunden |
| R-75 | R-88 | Reiz-Mindestkatalog nach Wochenstunden | Validator | 3 | Wochenplan | lib/plan.ts:425; lib/intensitaet.ts:232 | Chat und Planpflege prüfen die Mindestzahl nicht; auf /plan nur Hinweis. |
| R-76 | R-89 | VO2max-Reiz spätestens alle 14 Tage | Validator | 3 | Wochenplan | lib/plan.ts:429; lib/planSanity.ts:1712 | Der Neuaufbau zählt nur den vereinbarten Entwicklungsblock; der 14-Tage-Erhalt ist nur Hinweis. |
| R-77 | R-90 | Einheitenfamilien, Form je Datum, Abwechslung | Validator | 5 | keiner | lib/planSanity.ts:1796; lib/coach.ts:4413 | Nur Hinweise zu Antritt und Monotonie; lange Einheit mit Block wird nicht geprüft. |
| R-78 | R-91 | Fortschrittspfad für Leistungsziel ohne Datum | gerechneter Kontext | 5 | keiner | lib/fortschrittspfad.ts:183; lib/coach.ts:4190 | Was der Coach daraus sagt, wird nicht geprüft. |
| R-79 | R-92 | Leistungstest ohne Zielwert, auch auf der Uhr | Code | 5 | Wochenplan, Fortschreibung, Chat | lib/wochenvertragNetz.ts:242; lib/watchStepGen.ts:531 | keine gefunden |
| R-80 | R-93 | Schmerz-Monitoring mit Sportsperre in jedem Schreibweg | Code | 1 | Wochenplan, Fortschreibung, Chat | lib/plan.ts:3437; lib/beschwerdenAblauf.ts:107 | Die Sperre greift nur, wenn die Beschwerde per Werkzeug erfasst wurde. |
| R-81 | R-94 | Doppelte Aktivitäten vor Lastberechnung zusammenführen | Code | 4 | Lastprüfung | lib/analyticsShaping.ts:661; lib/engines/state.ts:219 | keine gefunden |
| R-82 | R-95 | Steuergrössen, gelernte Erholung setzt Masters-Grenzen | Code | 4 | Wochenplan, Fortschreibung, Chat | lib/planPruefKontext.ts:453; lib/planPruefKontext.ts:574 | Zwei harte Tage je Woche nur als Befund; Double-Threshold-Freigabe nur als Kontext. |
| R-83 | R-96 | Kennzahlen genau wie im Kontext nennen | **nur Prompt-Text** | 5 | keiner | lib/coach.ts:516 | Keine Prüfung der genannten Zahlen. |
| R-84 | R-97 | Arbeitszeit im Zielband vor Intensität steigern | Validator | 5 | keiner | lib/planSanity.ts:1044; lib/plan.ts:2527 | Nur Auftrag beim Neuaufbau und Hinweis; kein Zweitversuch. |
| R-85 | R-98 | Zielwerte nur aus Plausibilitätsbändern des letzten Tests | Validator | 5 | Wochenplan, Chat | lib/plan.ts:2717; lib/wochenvertragNetz.ts:693 | Falsche Zielwerte können stehen bleiben; Testprotokoll und Wettkampftempo sind nur Kontext. |
| R-86 | R-99 | Fussball/MX belegt harten Tag, Last nach sRPE | Code | 4 | Wochenplan, Fortschreibung, Chat | lib/harteTage.ts:152; lib/planPruefKontext.ts:569 | keine gefunden |
| R-87 | R-100 | Schwere Beinkraft nicht vor Schlüsseleinheit, sonst leicht | Code | 4 | Wochenplan, Fortschreibung, Chat | lib/kraftAbstand.ts:487; lib/wochenvertragNetz.ts:551 | Im Chat nur ACHTUNG. |
| R-88 | R-101 | Sportwechsel: Struktur neu ableiten, bestätigen, neu planen | Code | 2 | Wochenplan, Chat | lib/repo.ts:610; lib/actions.ts:209 | keine gefunden |
| R-89 | R-102 | Abstand harter Tage geht vor Anzahl | Code | 4 | Wochenplan, Fortschreibung, Chat | lib/harteTage.ts:271; lib/wochenvertragNetz.ts:421 | Feste Termine bleiben stehen und im Chat wird nur gewarnt. |
| R-90 | R-103 | Ziel und Kennzahl in der Hauptsportart erfragen | gerechneter Kontext | 5 | keiner | lib/hauptsportZiel.ts:46; lib/coach.ts:3903 | Ob der Coach fragt, bevor er Phasen ableitet, wird nicht geprüft. |
| R-91 | R-104 | Load-Ratio-Flag ruht bei tiefer Grundlast | Code | 4 | Lastprüfung | lib/injuryKriterien.ts:33; lib/engines/state.ts:237 | keine gefunden |
| R-92 | R-105 | Wochenumfang aus Ist plus 10 Prozent, Entlastung 65-70 | Validator | 4 | Wochenplan, Chat | lib/plan.ts:547; lib/plan.ts:3475 | Der Code kürzt bewusst nicht; zu viel Umfang kann nach dem Zweitversuch stehen bleiben. |
| R-93 | R-106 | Lastmethode je Aktivitätstyp | Code | 4 | Lastprüfung | lib/trainingLoad.ts:131; lib/trainingLoad.ts:155 | keine gefunden |
| R-94 | R-107 | Warnsymptome: keine Intensität und kein Maximaltest | Code | 1 | Wochenplan, Fortschreibung, Chat | lib/beschwerden.ts:309; lib/plan.ts:3437 | Erkennen des Symptoms und Erfassen per Werkzeug hängt am Modell; die Abklärungs-Empfehlung ist Text. |
| R-95 | R-108 | Pflichttermin unverschiebbar, zwei Tage davor nichts Hartes | Validator | 2 | Wochenplan | lib/plan.ts:2720; lib/pflichttermin.ts:55 | Kein Netz und keine Chat-Prüfung; Folgetag locker und Testübernahme sind nur Text. |
| R-96 | R-109 | MX-Reize nach Zahl der Fahrtage | Validator | 3 | Wochenplan | lib/plan.ts:427; lib/wochenvertrag.ts:872 | mxLuecke meldet nur fehlende Reize; Tagesziel, MX-Bausteine und Strukturwiederholung sind Prompt-Text (lib/mx.ts:447). |
| R-97 | R-110 | Limiter-Gespräch nach Test, ein Fokus im Gedächtnis | gerechneter Kontext | 5 | keiner | lib/limiter.ts:58; lib/coach.ts:4238 | Ob Gespräch und Gedächtniseintrag stattfinden, prüft niemand. |
| R-98 | R-111 | MX Plan B je Fahrtag, Nachfrage, Absage baut um | Code | 2 | Wochenplan, Fortschreibung, Chat | lib/fahrtagAntwort.ts:68; lib/plan.ts:2741 | Fehlender Plan B ist nur Hinweis (lib/planSanity.ts:1841); Technik zuerst beim nächsten Fahrtag nicht geprüft. |

## Nachtrag: Stand nach Phase 1 der Stabilisierung (23.12.2026)

Die Tabelle oben ist der Stand davor. Phase 1 hat diese Regeln gebaut:

| Fynn | Repo | Regel | Durchsetzung | Auslöser | Beleg | Noch offen |
|---|---|---|---|---|---|---|
| R-107 | R-120 | Rangfolge der Regeln | Code | Wochenplan, Fortschreibung, Chat | lib/planAenderung.ts; lib/aenderungsQuelle.ts | Ein Trainer ist nirgends als Feld hinterlegt (kommt mit R-114); die Quelle «trainer» ist nur vorgesehen |
| R-108 | R-121 | Ein Weg für jede Planänderung | Code | alle | lib/planAenderungNetz.ts; lib/planProtokoll.ts; lib/planMeldung.ts | Der Neuaufbau speichert einen Verstoss, der auch den zweiten Versuch überlebt, und hält ihn als Konflikt fest |
| R-109 | R-122 | Krankheit als Zustand | Code | alle | lib/krankheit.ts; lib/krankheitSperre.ts; lib/krankheitAblauf.ts | Ob ein Symptom aus dem Gespräch erfasst wird, hängt am Modell; der tägliche Merk-Lauf fängt einen Teil auf |
| R-110 | R-123 | Rückfall und Sperrliste | Code | alle | lib/beschwerdeRueckkehr.ts; lib/bausteinSperre.ts | – |
| R-111 | R-124 | Wiederaufbau | Code | alle | lib/beschwerdeRueckkehr.ts | – |
| R-112 | R-125 | Messbare Zielgrössen und Geräte | Validator, gerechneter Kontext | Wochenplan, Chat | lib/messbar.ts; lib/planSanity.ts | Ohne Aufzeichnung und ohne Angabe bleibt unbekannt, was er sieht |
| R-113 | R-126 | Umrechnung und Plausibilität der Schwelle | Code | Chat, Sync | lib/schwellenPruefung.ts; lib/startwerte.ts | Alte Werte aus dem früheren Faktor rechnet niemand von selbst um |
| R-119 | R-132 | Eine Auswertung pro Einheit | Code | Sync | lib/auswertungReif.ts; lib/einheitBeleg.ts; lib/doppeltagZuordnung.ts | – |
| R-123 | R-136 | Ausgabefilter | Code | jeder Text | lib/ausgabeFilter.ts | Nur der Filter; Vorlieben, Zähler und die 6-Stunden-Regel gehören zu Phase 2 |

Aus dem zweiten Auftrag («Gespräch und Glaubwürdigkeit») ist damit schon ein Teil gebaut:

| Fynn | Repo | Regel | Durchsetzung | Auslöser | Beleg | Noch offen |
|---|---|---|---|---|---|---|
| R-117 | R-130 | Eingabe passt nicht zur Messung | Code | Sync, Chat, Knöpfe | lib/rpePruefung.ts; lib/rpeAblauf.ts | Nur Anstrengung gegen Puls; andere Eingaben prüft niemand gegen die Messung |
| R-130 | R-143 | Morgenbericht erst mit ganzer Nacht | Code | Morgenbericht, Kontext, Dashboard, Alarm | lib/nachtLage.ts; lib/nachtImText.ts; lib/nachtNachreichen.ts; lib/engines/wake.ts | Die Schlaf-Korrektur (lib/schlafKorrektur.ts) urteilt noch selbst über die Erholung |
| R-133 | R-146 | Nur genannte Werte, mit Quelle und Urheber | Code | Chat, Knöpfe, Sync | lib/wertBeleg.ts; lib/wertBelegWerkzeuge.ts; lib/engines/zitatPruefung.ts | «Du hast gesagt» wird für Skalenwerte geprüft, nicht für andere Angaben; Werte von vor dem 23.12.2026 haben keine Herkunft |
| R-134 | R-147 | Anstrengung vom Gerät | Code | Sync | lib/garminActivityDetail.ts (leseSelbstEinschaetzung); lib/rpePruefung.ts | – |
| R-140 | R-153 | Datenhygiene | Code | Sync, Nachrichten | lib/sportreihe.ts; lib/wetterPlausibel.ts; lib/einheitBeleg.ts; lib/inFolge.ts; lib/engines/einheitAussage.ts | Nächte in Folge stehen gezählt im Kontext, die Antwort dazu prüft niemand |
| R-141 | R-154 | Fehler ohne Technik | Code | jeder Text | lib/ausgabeFilter.ts; lib/fotoHinweis.ts; lib/coachStil.ts (namensSatz) | – |

Dadurch ändern sich auch Zeilen oben: R-07 setzt der Code jetzt in jedem Weg durch, auch zwischen
zwei Neuaufbauten. R-35, R-46, R-85, R-87 und R-92 prüft der Chat **vor** dem Speichern statt danach. R-94
sperrt zusätzlich bis zur bestätigten Abklärung.

**Validator:** Die Punkte 21 bis 26 sind gebaut (Gesundheitszustand, Sperrliste, Wiederaufbau, messbare
Vorgaben, Bänder, Schwellenstatus). 27 bis 32 gehören zu Phase 2 und 3.

## Nachtrag: Stand nach Phase 2 der Stabilisierung (live seit dem 26.12.2026)

| Fynn | Repo | Regel | Durchsetzung | Auslöser | Beleg | Noch offen |
|---|---|---|---|---|---|---|
| R-114 | R-127 | Vorgegebener Plan (Prüfpunkte 27 und 28) | Validator, Code | Wochenplan, Chat | lib/makroplan.ts; lib/planVorgabe.ts; lib/folgetage.ts | Ob eine Vorgabe aus dem Gespräch eingetragen wird, hängt am Modell; Zahlen aus einem Dokument gelten erst nach dem Ja des Athleten |
| R-115 | R-128 | Last je Sportart (Prüfpunkt 29) | Validator, Code | Lastprüfung, Wochenplan, Chat | lib/lastJeSportart.ts; lib/lastKuerzung.ts; lib/massnahmeHorizont.ts | Eine zu starke Steigerung im gespeicherten Plan ist ein Befund für den Coach; gekürzt wird erst, wenn die Lastprüfung anschlägt |
| R-116 | R-129 | Langzeitwert für Ruhepuls und HRV | Code | Planlauf | lib/langzeitBasis.ts; lib/langzeitPflege.ts | Meldet und fragt, ändert nichts am Plan |
| R-117 | R-130 | Eingaben und Messqualität | Code | Sync, Chat, Knöpfe | lib/pulsPruefung.ts; lib/morgenPruefung.ts; lib/rpePruefung.ts | – |
| R-118 | R-131 | Gedächtnis mit Feldern, Messreihen als Tabelle | Code | Chat, Merk-Lauf | lib/engines/gedaechtnisStruktur.ts; lib/engines/themen.ts; lib/messreihen.ts | Alte Einträge haben noch keine Felder |
| R-118 | R-131 | Sportart nur im Zeitfenster (Prüfpunkt 31) | Validator, Code | alle | lib/festeRegeln.ts; lib/festeRegelnPruefung.ts | Allgemeine Arbeitszeiten (Tagesblöcke) prüft niemand |
| R-122 | R-135 | Uhr-Schritte aus dem Plantext | Code | Wochenplan, Chat | lib/uhr/bauplan.ts; lib/watchStepGen.ts | Was der Code nicht ganz lesen kann, schreibt weiter das Modell (17 von 301 Einheiten seit dem 26.11.) |
| R-123 | R-136 | Vorlieben für den Text, wiederkehrende Hinweise (Prüfpunkt 32) | Code | jeder Text | lib/textVorlieben.ts; lib/engines/hinweise.ts | Erfasste Mahlzeiten und die Zahlen auf /ernaehrung bleiben |
| – | R-102, R-120 | Reiz verschoben statt gestrichen (Prüfpunkt 30) | Code | Wochenplan, Fortschreibung, Chat | lib/reizVerlegen.ts; lib/reizLuecke.ts; lib/reizVerfall.ts | Zwei harte Einheiten am selben Tag bleiben liegen; bei Krankheit und Beschwerden wird nicht verlegt. Der Auftrag verweist auf seine R-103 aus dem Multisport-Delta, das nicht vorliegt |

Dadurch ändern sich auch Zeilen oben: R-32 baut der Code, nicht mehr das Modell. Bei Fynns R-89 (Repo
R-102) wechselt eine harte Einheit zuerst den Tag, bevor sie locker wird. Bei R-92 (Repo R-105) kürzt der
Code jetzt selbst, wenn die Lastprüfung anschlägt; ein zu hoher Wochenumfang allein führt wie bisher zum
zweiten Versuch des Neuaufbaus. Bei R-75 (Repo R-88) lehnt das Werkzeug ab, wenn der Coach von sich aus einen Reiz streicht, der Platz hat.

## Nachtrag: Stand nach Phase 3 der Stabilisierung (live seit dem 26.12.2026)

| Fynn | Repo | Regel | Durchsetzung | Auslöser | Beleg | Noch offen |
|---|---|---|---|---|---|---|
| R-120 | R-133 | Aussagen-Schutz: Ziel, Gewicht, Urheber, Schwelle | Code | jeder Text des Coachs | lib/engines/zielurteil.ts; lib/aussagenPruefung.ts | Ein Wortlaut, den die Muster nicht kennen, bleibt stehen |
| R-121 | R-134 | Zielleiter mit Standort, Abstand und Stufen | gerechneter Kontext, Code | Chat, Wochenplan, Wochenzeile | lib/zielleiter.ts; lib/ziellage.ts; lib/prognoseSpanne.ts; lib/wochenbeitrag.ts | Ein Ziel ohne Zahl bekommt Standort und nächste Stufe, aber kein Urteil |
| R-124 | R-137 | Budget je Aufruf und Konto | Code | jeder Modellaufruf | lib/llm/eingabeGrenze.ts; lib/budget.ts | Das Ausweichmodell im Chat ist gebaut und ausgeschaltet |
| – | – | Aufnahme neuer Konten und die ersten vierzehn Tage | Code, Validator | Einrichtung, Planlauf, Wochenplan, Chat | lib/aufnahme.ts; lib/aufnahmePflege.ts; lib/kalibrierung.ts; lib/engines/formUrteil.ts | Gilt nur für Konten mit `aufnahme.ab`, also seit dem Livegang vom 26.12.2026 |

## Nachtrag: Fynns Entscheide nach Phase 3 (26.12.2026)

| Fynn | Repo | Regel | Durchsetzung | Auslöser | Beleg | Noch offen |
|---|---|---|---|---|---|---|
| R-98 | R-111 | Fahrtag-Frage nur vor dem ersten Tag eines Blocks | Code | Planlauf | lib/fahrtagPlanB.ts; lib/fahrtagFragePflege.ts | – |
| R-143 | R-156 | Ein Tag auf der Piste zählt nicht zum Umfang | Code | alle | lib/pistentag.ts | «Ski» ohne Zusatz in alten Einträgen zählt weiter |
| R-148 | R-161 | Golf gilt wie ein Spaziergang: keine Last, kein Umfang | Code | alle | lib/lastfrei.ts; lib/pistentag.ts | In der Sportarten-Tabelle von COROS (lib/coros.ts) steht kein Golf: Eine solche Runde käme als «Sonstiges» an |
| R-144 | R-157 | Fitness: mindestens zwei Krafteinheiten je Woche | Validator, Code | Wochenplan, Fortschreibung, Chat | lib/planPruefKontext.ts; lib/wochenvertragNetz.ts | – |

## Nachtrag: Renntag (26.12.2026)

| Fynn | Repo | Regel | Durchsetzung | Auslöser | Beleg | Noch offen |
|---|---|---|---|---|---|---|
| R-142 | R-155 | Renntag: ein Eintrag, Aufwärmen, Wahl für die Uhr, Rückmeldung zum Rennen | Code | Wochenplan, Chat, Uhr, Sync | lib/renntag.ts; lib/renntagPlan.ts; lib/renntagAblauf.ts; lib/renntagAufzeichnung.ts; lib/startzeitFrage.ts | Die Startzeit weiss nur der Athlet; Zielpace und «alles in einem» sind auf einer echten Uhr noch nicht gelaufen |

## Nachtrag: Normale Wochen und Aufbau nach Krankheit (28.12.2026)

| Fynn | Repo | Regel | Durchsetzung | Auslöser | Beleg | Noch offen |
|---|---|---|---|---|---|---|
| R-145 | R-158 | Umplanung unter der Woche statt Neuaufbau | Code | Planlauf | lib/umplanung.ts; lib/umplanungAblauf.ts | – |
| R-146 | R-159 | Fehlendes Gerät als feste Regel mit Ende, Nachfrage am letzten Tag | Code | Chat, Planlauf | lib/engines/geraetFehlt.ts; lib/radFrage.ts; lib/radFragePflege.ts | Nachgefragt wird nur beim Rad |
| R-147 | R-160 | Bezug für die +10 % sind die letzten normalen Wochen; nach einer Krankheit kommt der Umfang in Stufen zurück | Code, Validator | Wochenplan, Fortschreibung, Chat, Lastprüfung | lib/wochenumfang.ts; lib/krankheit.ts; lib/lastJeSportart.ts; lib/wochenvertragNetz.ts | Planzeilen älter als 35 Tage sind gelöscht: weiter zurück zählt nur, was aufgezeichnet ist. Entlastungs- und Testwochen verschieben sich nach einer Krankheit nicht |
