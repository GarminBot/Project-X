# Auftrag: Fundamentphase mit Ende — Wiedereinstieg, Einsteiger, Mindestdosis

Für eine neue Claude-Code-Session. Geschrieben am 11.11.2026, nach den zwei Audits vom 10.11. («Kraft vergessen», «Wiedereinstieg ohne Ende») und nach Fynns neuer Fassung des Trainingsdokuments.

## 1. Auftrag

Ein Athlet blieb rund sechs Monate in der Vorsichtslogik eines Wiedereinstiegs: die Qualitätsreize waren heruntergeregelt, und nichts im System sagte, wann das endet. Fynns neues Trainingsdokument nennt das beim Namen (Abschnitt 11.4: «ein Zustand ohne definierten Übergang») und gibt die Regel vor: Die Vorsichtsphase von Einsteigern und Wiedereinsteigern hat Ausstiegskriterien, Zeit-Leitplanken und einen Wächter, der eine zu lange Phase sichtbar macht. Dazu kommt eine Mindestdosis, ab der ein Qualitätsreiz überhaupt zählt.

Bau das so, dass der Zustand im Code gerechnet wird und ein Ende hat. Die vorige Session hat den kurzen Wiedereinstieg (Pause von Tagen bis wenigen Wochen) schon so gebaut; es fehlen der lange Wiedereinstieg, der Einsteiger und der Wächter.

Der Auftrag ist nicht «eine Prüfung mehr». Wo der neue Zustand etwas Bestehendes ersetzt, fällt das Bestehende weg. Fynn dazu wörtlich: «vielleicht musst du erst wieder viel code löschen, anstatt dass du einen fix für einen fix für einen fix baust».

## 2. Arbeitsweise

1. Lies zuerst, bau danach. Reihenfolge: CLAUDE.md (die Regeln «Wochenvertrag», «Eine Woche ist Montag bis Sonntag», «Die Trainingsgrundlagen sind intern», «Updates von Fynns Trainingsdokument»), dann die Dateien aus Abschnitt 3, dann die Stellen des neuen Dokuments aus Abschnitt 4.
2. Miss in der Produktion nach, nur lesend (Abschnitt 5). Die Zahlen dort sind vom 11.11.2026 und gehören in deine Rückfrage.
3. Stell Fynn die vier Fragen aus Abschnitt 7 in EINER Rückfrage, mit den echten Zahlen und der Empfehlung aus Abschnitt 7. Bau erst nach seiner Antwort.
4. Arbeite die Phasen aus Abschnitt 8 der Reihe nach ab. Nach jeder Phase: Typcheck, ESLint, die betroffenen Tests, Gegenproben, Commit, kurze Zusammenfassung, Stopp. Weiter erst, wenn Fynn es sagt, ausser er hat für die Session etwas anderes gesagt.
5. Höchstens fünf Subagenten in der ganzen Session, auch wenn Ultracode an ist. Prüfer höchstens auf Sonnet-Stufe, nur lesend, auf dem committeten Stand, nie während deine eigene volle Suite läuft.

## 3. Was schon steht (Stand main nach dem 11.11.2026)

Die vorige Session hat beide Audits umgesetzt. Darauf baust du auf, du baust es nicht ein zweites Mal:

- **Kurzer Wiedereinstieg, gerechnet:** `web/lib/wiedereinstieg.ts` (`wiedereinstiegAus`). Pause ab 14 Tagen ohne Training in den aufgezeichneten Einheiten, die ersten 14 Tage ohne Intensität, Ende sechs Wochen nach dem Wiederbeginn. Reicht der Verlauf keine acht Wochen zurück, heisst es «nicht zu rechnen» (`datenKurz`) statt «nicht aktiv». Der Block «## Wiedereinstieg (gerechnet …)» steht immer im Coach-Kontext (`web/lib/coach.ts`).
- **Gedächtnis ist kein Zustandsspeicher:** `web/lib/engines/episodisch.ts` lässt Zustandsnotizen ablaufen (eigene Dauer, «noch aktiv» nach 14 Tagen, eine Wiedereinstiegs-Notiz aus Chat oder coach-memo nach sechs Wochen).
- **Behauptung gegen Stand:** `web/lib/engines/phasenBehauptung.ts`. Sagt die Antwort «du bist im Wiedereinstieg» und der gerechnete Stand kennt keinen, fasst die Chat-Schleife einmal nach. `phasenTextOhneWiedereinstieg` nimmt das Wort aus Phasen-Label und Ausblick des Neuaufbaus.
- **Reiz-Bilanz:** `web/lib/reizBilanz.ts`, `web/lib/reizBilanzLaden.ts`, `getRundenZonenSeit` in `web/lib/repo.ts`. Laufminuten über, an und unter der Schwelle über 28 und 84 Tage, als Summen aus der Datenbank. Wichtig für dich: `getActivities` lädt die Runden nur für die 20 neusten Zeilen. Wer über Wochen rechnet, summiert in SQL.
- **Wochenvertrag:** `web/lib/wochenvertrag.ts` zählt Kraft und Qualität je Kalenderwoche, `web/lib/planPruefKontext.ts` (`baueWochenKontext`) baut den EINEN Prüf-Kontext für /plan, Chat, Neuaufbau, Nachtlauf, Edit-Werkzeug und Netz. Ausnahmen (Entlastungswoche, Taper, Wettkampf, Lager, Krankheit, kurzer Wiedereinstieg) kommen aus Struktur, nie aus dem Phasen-Label. Vereinbarte Wochenzahlen stehen als `wochenregeln` im Skelett.
- **Was es heute NICHT gibt:** einen strukturierten Stand für den langen Wiedereinstieg, ein Ende für das Level «Einsteiger», einen Wächter für Wochen ohne Reiz, eine Mindestdosis.

Weitere Bausteine, die du brauchen wirst und nicht neu erfinden sollst: `berechneDecoupling`, `DECOUPLING_SCHWELLE_PCT`, `efTrend`, `efReihe`, `ADHAERENZ_SCHWELLE` (alle `web/lib/execution.ts`); `web/lib/zustandstexte.ts` (feste Texte für Zustandswechsel, Abschnitt 5.10); `web/lib/levelRule.ts` (`schlageLevelVor`); `web/lib/zyklus.ts` (`istBlockwoche`, `testLage`, `TEST_INTERVALL_WOCHEN`); `web/lib/masters.ts` (`VO2MAX_SPAETESTENS_TAGE`, `R83_SPORTARTEN`); `web/lib/intensitaet.ts` (R-51); `update_athlete_settings` in `web/lib/settingsTool.ts`.

## 4. Was das neue Dokument ändert

Das neue Dokument liegt als Markdown unter `C:\Users\fynnz\OneDrive\Dokumente\AI-Coach\.local\framework-2026-11-11\trainings-wissenschafts-framework.md` (nicht im Git). Fynn hat es in zwei Fassungen geschickt; sie sind bis auf einen vorangestellten Auftragskopf wortgleich. Die Begleitdokumente (Athletinnen, Plan-Generierung) waren nicht dabei: frag Fynn, ob es auch davon neue Fassungen gibt.

Der Kopf des Dokuments empfiehlt, es «vollständig neu einzulesen statt zu diffen». Das gilt hier nicht. Die Regel in CLAUDE.md geht vor: abgleichen, nie überschreiben. Das Repo-Dokument (`web/docs/TRAININGSWISSENSCHAFT.md`) hat lokale Teile, die seine Fassung nicht kennt (0.7 und Abschnitt 19 Gelände, 5.4.1, 6.5 Punkt 1b, Quellenkorrekturen, die Auslegung zu R-83 in 1.3, Zusätze in den Registerzeilen R-03 und R-07).

Die vorige Session hat beide Fassungen abschnittsweise verglichen (Skript `abgleich-md.mjs` im selben Ordner; `web/scripts/framework-abgleich.mjs` erwartet PDF-Text und meldet bei Markdown Scheinänderungen). Prüf das Ergebnis nach, verlass dich nicht darauf:

| Stelle | Was neu ist | Seine Nummer | Nummer im Repo |
|---|---|---|---|
| 11.4 (neu) und Registerzeile | Fundamentphase mit definiertem Ende: Kriterien, Zeit-Leitplanken, Wächter | R-73 | **R-86** |
| 16.4.11 (neu) und Registerzeile | MX/SX in aktiver Rennserie: Mikrozyklus statt 3:1, gilt nur zwischen erstem und letztem Serienrennen | R-72 | **R-85** |
| 1.3 und Registerzeile | Masters: VO2max phasenabhängig (Entwicklungsblock 3–6 Wochen, sonst mindestens alle 1–2 Wochen ein echter Reiz, nie seltener als rund 14 Tage); neuer Punkt 4 Protein | R-70 | R-83 |
| 4.2, neuer Punkt 4 | Mindestdosis: ein Schwellenreiz zählt ab rund 15–25 Min, ein VO2max-Reiz ab rund 12–15 Min echter Arbeitszeit im Zielband, Pausen zählen nicht | R-71 | R-84 |
| 1.1, neuer Absatz «Messhinweis» | Die Prozente der Tabelle beschreiben die Verteilung der Einheiten, nicht Minuten im Zielband. Geprüft wird gegen Anzahl und Mindestdosis der Reize. 0 % über Wochen ist ein Befund | – | – |
| Registerzeile R-39 | Feldtest alle 4 Wochen bei schneller Entwicklung (Wiedereinstieg, Aufbau), Richtung 6 Wochen bei stabilen Werten. 8 Wochen ist die Elite-Regel | R-39 | R-39 |
| 18 Quellen | Neue Einträge, u. a. Mujika & Padilla 2000, Hickson, Moore 2015, Breen & Phillips 2011 | – | – |

Keine Änderungen, auch wenn der Abgleich sie zeigt: 5.13 (dort fehlt nur wieder die Überschrift «## 6.», der bekannte Export-Fehler), 8.1 (die Quellenkorrektur im Repo bleibt), 0.4, 5.4, 6.5 und die Zeilen R-03 und R-07 (lokale Zusätze bleiben).

Nummern: Seine nächsten neuen Regeln bekommen hier R-85 und R-86 (CLAUDE.md: «Eine vergebene Nummer ändert nie ihre Bedeutung»). Jeder Verweis im übernommenen Text wird mitgezogen: sein R-70 heisst hier R-83, sein R-71 R-84, sein R-72 R-85, sein R-73 R-86. Der Kopf des Repo-Dokuments nennt die Zuordnung.

Wozu das Dokument schweigt: Es regelt den Ausstieg aus der Vorsichtsphase (Einsteiger und Wiedereinsteiger in die reguläre Steuerung). Für den Schritt von Amateur zu Elite steht keine Regel darin. Im Code gilt heute: Elite wird nie automatisch vergeben, weil es an Laktatsteuerung hängt (`web/lib/levelRule.ts`). Das bleibt so. Erfinde dafür keine Regel; wenn Fynn eine will, gehört sie zuerst in sein Dokument.

## 5. Der Fehler als Klasse, mit Zahlen

Derselbe Fehler steckt an mehreren Stellen: ein Zustand, den jemand einmal setzt und den niemand je wieder prüft.

| Zustand | Wo er heute steht | Ende heute |
|---|---|---|
| Kurzer Wiedereinstieg | gerechnet aus den Trainingstagen | automatisch nach sechs Wochen |
| Langer Wiedereinstieg (Monate, Jahre; oft vor dem Konto) | nur als Freitext im Gedächtnis oder im Phasen-Label des Modells | keins. Seit dem 11.11. laufen solche Notizen nach sechs Wochen ab. Damit endet die Schutzlogik aber ohne Kriterien, statt sauber zu enden |
| Einsteiger | `athlete_profiles.level`, rund 45 Abzweigungen im Code (kein Blockzyklus, keine Doppeltage, nur einfache Formate, leichte Kraft) | keins. Nur der Athlet im Profil oder der Coach nach Bestätigung ändert es, und niemand prüft je |
| Wochen ohne Reiz ab der Schwelle | Reiz-Bilanz, nur Laufen, als Hinweis an den Coach nach 21 Tagen | kein Hinweis an den Athleten, nichts für Rad |

Gemessen in der Produktion am 11.11.2026, nur lesend (Skript `fundament-messung.mjs` im Ordner aus Abschnitt 4; Verbindung nur mit `BEGIN READ ONLY`, nie `SET`):

- 12 eingerichtete Konten: 10 Amateur, 2 Einsteiger (seit einer und seit vier Wochen), kein Elite-Konto. Das älteste Konto wurde am 01.08.2026 eingerichtet. Die Sechs-Monats-Grenze erreicht also noch niemand, frühestens Ende Januar 2027.
- Eines der zwei Einsteiger-Konten trägt 12 Trainingsjahre und trainiert zurzeit unter einer Stunde pro Woche. Das ist ein Wiedereinsteiger, den die Einstufung zum Einsteiger gemacht hat (`schlageLevelVor`: unter zwei Einheiten pro Woche gilt als Beleg für «Einsteiger»). Genau hier werden Leistungsklasse und Vorsichtsphase verwechselt.
- 4 Konten tragen zusammen 8 Gedächtnis-Einträge mit «Wiedereinstieg» (vom 10.08. bis 29.09.), alle älter als sechs Wochen.
- Die Pulszonen der Uhr taugen nicht als Mass für «Reiz». Beim Konto des bestätigten Falls zeigen sie in 84 Tagen 16 Einheiten mit mindestens 12 Minuten in Zone 4 und 5 (13.7 % der Zonenzeit, alle Sportarten). Nach Pace über der Schwelle waren es laut Audit 1.2 % der Laufzeit. Woran der Abstand liegt, ist nicht geprüft (vermutlich sind die Gerätezonen anders geschnitten als die Schwelle der App); geprüft ist nur, dass die zwei Masse weit auseinanderliegen. Ein Wächter auf den Gerätezonen hätte genau diesen Fall nie gemeldet.
- 4 von 11 Konten mit Einheiten in den letzten 84 Tagen haben keine oder fast keine Zonenminuten (kein Garmin-Detail). «Nicht messbar» muss deshalb ein eigener Zustand sein, kein stilles «0 %».

## 6. Zielbild: wie die Regeln aussehen sollen

### 6.1 Zwei Dinge trennen

- **Level** (`einsteiger`, `amateur`, `elite`) ist die Leistungsklasse. Heute ist es eine Angabe aus der Einrichtung, die niemand je wieder prüft.
- **Fundamentphase** ist ein Zustand auf Zeit mit Anfang, Kriterien und Ende. Zwei Arten: `einsteiger` (echter Neuling) und `wiedereinstieg` (lange Pause).

Ein Wiedereinsteiger mit Trainingsjahren ist kein Einsteiger. Er bekommt Level Amateur und eine Fundamentphase der Art `wiedereinstieg`. `schlageLevelVor` und die Einrichtung müssen das unterscheiden: wenig Training heute bei mindestens einem Trainingsjahr ist ein Wiedereinstieg, kein Beleg für «Einsteiger».

### 6.2 Die Fundamentphase

**Anfang, strukturiert gespeichert (nie im Gedächtnis):**
- Einsteiger: mit dem Abschluss der Einrichtung.
- Wiedereinstieg: wenn der Athlet es sagt (Einrichtung oder Chat, über das Werkzeug), oder wenn die Daten eine lange Pause zeigen (Grenze: Frage 2).
- Vorschlag für den Speicher: eine neue Spalte `athlete_profiles.fundament` (JSON) mit Art, Beginn, Quelle, begründeten Verlängerungen und dem Ende. Geschrieben nur über `updateAthleteProfile`. Wenn du einen besseren Ort findest, begründe ihn; ein zweiter Speicher neben der Datenbank ist keiner.

**Was gilt, solange sie läuft** (eine Funktion, die Planung und Prüfung gemeinsam lesen; läuft daneben ein kurzer Wiedereinstieg, gilt das Strengere):
- Kein Blockzyklus, lineare Steigerung um höchstens 10 % pro Woche. Für das Level Einsteiger gilt das schon, für die Art `wiedereinstieg` ist es neu.
- Qualität: nach den ersten Wochen ohne Intensität (11.3) genau eine Schwelleneinheit pro Woche, keine Formate über der Schwelle. Für echte Neulinge die Einsteiger-Formen aus Abschnitt 4: Steigerungsläufe oder Antritte von Anfang an, alle zwei bis drei Wochen eine moderate Tempo-Einheit. Fundament heisst nie monatelang nichts oberhalb der Grundlage.
- Feldtest alle vier Wochen (R-39).

**Kriterien für das Ende** (Kriterien vor Kalender), über die letzten vier bis sechs ganzen Kalenderwochen, alle drei zugleich:
1. Erfüllung mindestens 85 %, ohne muskuloskelettales Warnzeichen.
2. Grundlage stabil: Entkopplung unter 5 % auf langen Einheiten, Effizienz stabil oder steigend.
3. Die wöchentliche Schwelleneinheit wird problemlos vertragen. Für echte Neulinge ist das hier gelesen als «die Tempo-Einheit aus den Einsteiger-Formen»; lass dir diese Auslegung von Fynn bestätigen.

Jedes Kriterium kennt drei Antworten: erfüllt, nicht erfüllt, nicht messbar. Nicht messbar ist nie erfüllt. Wo das Dokument eine Spanne nennt (85–90 %, 4–6 Wochen), nimm das untere Ende als Schwelle und sag es in deiner Zusammenfassung.

**Ende:**
- Art `wiedereinstieg`: Die Phase endet, die reguläre Steuerung gilt (R-51 über den Wochenvertrag, R-52 mit Formaten über der Schwelle, bei Masters R-83). Der Athlet erfährt es in Klartext.
- Art `einsteiger`: Das Level wird Amateur (wie, entscheidet Frage 1).

**Zeit-Leitplanken:**
- Wiedereinsteiger: üblich sind 8 bis 16 Wochen. Nach rund sechs Monaten erzwingt das System einen begründeten Entscheid: beenden, oder verlängern mit Grund und Datum. Eine stille Verlängerung gibt es nicht (Frage 3).
- Neulinge: 6 bis 12 Monate sind laut Dokument normal. Vorschlag: nach sechs Monaten dieselbe Frage, die Antwort «läuft planmässig» zählt als Grund, nach zwölf Monaten ist sie fällig wie beim Wiedereinsteiger. Auch das lässt du dir bestätigen.

### 6.3 Der Wächter (R-86)

Unabhängig von Level und Phase: mehr als 12 Wochen ohne einen einzigen Reiz ab der Schwelle, bei unauffälligen Signalen (keine Krankheit, keine Verletzung, keine Trainingspause, keine erhöhte Belastungswarnung, keine begründete Verlängerung). Dann:
- steht es im Coach-Kontext,
- bekommt der Athlet einmal je Anlass eine Nachricht in Klartext (Muster 5.10, fester Kernsatz in `zustandstexte.ts`, einmalig über `sent_notifications`),
- steht es auf /plan.

Was ein Reiz ist, misst du an der Steuergrösse der Sportart, nicht an den Pulszonen der Uhr: Pace gegen die Schwellenpace beim Laufen (steht), Watt gegen die Schwelle auf dem Rad (fehlt noch), Puls nur als Rückfall und dann gegen die eigene Schwellenherzfrequenz, zuletzt der Plan (geplant und nicht als ausgefallen gemeldet). Für MX und Fussball sind die Moto-Tage und Vereinstermine die Reize, so wie der Wochenvertrag sie schon zählt.

### 6.4 Die Mindestdosis (R-84, Punkt 4)

Zwei Zahlen an einer Stelle: Schwellenreiz ab 15 Minuten, VO2max-Reiz ab 12 Minuten echter Arbeitszeit im Zielband, Pausen zählen nicht. Sie gilt an zwei Orten:
- **Aufzeichnung:** Ein Reiz zählt erst mit der Dosis in einer Einheit. `UEBER_REIZ_MIN = 5` in `reizBilanz.ts` war ein Entscheid der vorigen Session ohne Grundlage im Dokument und fällt weg.
- **Plan:** Eine geplante Qualitätseinheit muss die Dosis erreichen, sonst zählt sie nicht für die Mindestzahl der Woche. Dafür braucht die Planzeile die geplante Arbeitszeit als Zahl. Vorschlag: neue Spalte `planned_workouts.arbeit_min`, Pflichtfeld für `hit` und `schwelle` in den drei Schreibwegen (Neuaufbau, Nachtlauf, Edit-Werkzeug), geprüft in `planSanity.ts` und gezählt im Wochenvertrag. Das Beispiel des Dokuments ist dein Testfall: eine Serie 13×30/15 sind 6.5 Minuten und zählt nicht, drei Serien sind 19.5 Minuten und zählen.

### 6.5 Was der Coach sagt und was der Code prüft

- Ein Block «## Fundamentphase (gerechnet)» steht immer im Kontext, auch wenn keine läuft: Stand, seit wann, die drei Kriterien mit Zahlen, was diese Woche gilt, was fällig ist.
- Der Coach speichert Beginn, Verlängerung und Ende über `update_athlete_settings`, nie als Gedächtnis-Eintrag. Eine Verlängerung braucht Grund und Datum, geprüft im Code. Eine Nachricht, die der Coach von sich aus schreibt, ändert die Phase nie.
- `phasenBehauptung.ts` kennt beide Zustände: «du bist im Wiedereinstieg» stimmt, wenn der kurze läuft ODER eine Fundamentphase der Art `wiedereinstieg`. Neu geprüft wird die Behauptung einer Vorsichtsphase, die gerechnet nicht läuft. Halte die Muster eng und miss sie an echten Nachrichten, bevor du sie scharf schaltest.
- Texte an Athleten in eigenen Worten mit Umlauten, ohne Regelnummer, Abschnittsnummer oder das Wort für das Dokument (`ohneDokumentVerweise`).

Dieser Abschnitt ist ein Entwurf, kein Befehl. Wo der Code beim Lesen etwas Einfacheres oder Richtigeres nahelegt, sag es in der Rückfrage und begründe es.

## 7. Vier Fragen an Fynn (eine Rückfrage, vor dem Bauen)

1. **Wer beendet die Phase beim Einsteiger?** Sind die Kriterien erfüllt, wird aus «Einsteiger» «Amateur», und damit ändern sich rund 45 Verhaltensweisen. Empfehlung: Der Code stellt um und der Coach kündigt es mit Begründung an; der Athlet kann «noch nicht» sagen, das ist dann eine begründete Verlängerung. Alternative: erst nach seinem Ja. Dann braucht es eine Regel für «keine Antwort», sonst ist es wieder eine stille Verlängerung.
2. **Ab welcher Pause gilt die lange Fassung?** Das Dokument sagt «Tage bis wenige Wochen» gegen «Monate, Jahre», ohne Zahl. Empfehlung: ab 12 Wochen Pause die Fundamentphase, darunter der kurze Wiedereinstieg wie heute.
3. **Was gilt nach sechs Monaten ohne Antwort?** Empfehlung: Der Coach fragt, /plan zeigt es, und nach 14 Tagen ohne begründete Verlängerung endet die Phase.
4. **Umfang.** Das Dokument bringt zwei Dinge mit, die nichts mit dem Wiedereinstieg zu tun haben: die MX-Rennserie (R-85) und für Masters den VO2max-Entwicklungsblock samt Protein (R-83). Empfehlung: Den Text jetzt abgleichen, den Code dazu in einem eigenen Auftrag. In diesem Auftrag aus R-83 nur der Abstand (spätestens alle 14 Tage statt 21) und aus R-39 die Testkadenz, weil beide an der Fundamentphase hängen.

## 8. Phasen

**Phase 0 — Lesen, nachmessen, fragen.** Kein Code. Ergebnis: deine Rückfrage mit den vier Fragen und den Zahlen.

**Phase 1 — Dokument abgleichen.** Nur einfügen, was er geändert hat (Tabelle in Abschnitt 4), Nummern zuordnen, Verweise mitziehen, den Kopf des Repo-Dokuments nachführen. Die lokale Auslegung in 1.3 bleibt und wird an «vier Anpassungen» angepasst. `web/tests/frameworkRegister.test.mjs` bekommt die neuen Abschnitte und Nummern, die Wächter der internen Grundlagen bleiben grün. Neue Quellen prüfst du am Abstract, bevor du etwas darauf stützt; ob sie auf die Website kommen, entscheidet Fynn.

**Phase 2 — Reiz und Mindestdosis.** Eine Stelle, die sagt, was ein Reiz ist und ob er zählt, für Aufzeichnung und Plan (6.3, 6.4). Rad über Watt ergänzen. «Nicht messbar» als eigene Antwort. Migration für `arbeit_min`. Gegen die Produktion nachmessen (nur lesend): wie viele Reize der letzten zwölf Wochen zählen je Konto mit und ohne Dosis.

**Phase 3 — Die Fundamentphase rechnen.** Reine Funktion mit Tests, ein Lader, der Speicher (Migration), das Werkzeug, die Frage in der Einrichtung, die Korrektur in `schlageLevelVor`. Tests an den Grenzen: vier und sechs Wochen, 85 %, nicht messbar, ein Konto mit zwei Wochen Verlauf, der bestätigte Fall als Vorlage (ohne persönliche Werte).

**Phase 4 — Wirkung in der Planung.** `baueWochenKontext` (Soll und Ausnahme in der Phase), Zyklus und Blockwoche, Formate, Testkadenz, Masters-Abstand, Kontextblock, Auftrag an Neuaufbau und Nachtlauf. Alle drei Plan-Autoren lesen dieselbe Antwort. Zum Schluss ein echter Neuaufbau lokal für ein Konto in der Phase und eines danach; lies die Pläne, zähl sie nicht nur.

**Phase 5 — Übergänge sichtbar machen.** Ende der Phase (mit Level-Wechsel nach Frage 1 und angestossener Neuplanung), fälliger Entscheid, Wächter: Nachricht, /plan, Nachfass-Prüfung. Die bestehenden Sperren gelten (Abo-Pause, abgelaufene Probezeit: keine Nachricht, kein Fehler). Sichtprüfung auf /plan.

**Phase 6 — Bestand und Abschluss.** Vorschlag für die bestehenden Konten (die vier mit Wiedereinstiegs-Notizen, das Einsteiger-Konto mit zwölf Trainingsjahren) als Liste an Fynn; geschrieben wird in der Produktion nur mit seinem Ja. Regelblock in CLAUDE.md, Eintrag unter «Zuletzt», der älteste dort wandert in die Historie.

Für jede Phase gilt: Die Tests prüfen die Zusage, nicht den Wortlaut. Rot zählt nur mit Testname. Gegenproben laufen auf dem committeten Stand, je mit Exit-Code und Testzahl.

## 9. Randbedingungen

- **Produktion:** nur lesen, immer `BEGIN READ ONLY`, nie `SET`. Schreiben nur mit Fynns ausdrücklichem Ja.
- **Migration:** Eine neue Spalte geht zuerst gegen die Produktion, dann der Push. Vorher die anderen Worktrees auf wartende Migrationen prüfen (das `when` im Journal entscheidet). Nächste freie Nummer am 11.11.: 0120.
- **Keine eigene Wissenschaft:** Zahlen kommen aus dem Dokument. Wo es schweigt oder sich widerspricht, fragst du.
- **Ein Rechenweg:** Was die Fundamentphase und der Reiz sind, steht je an einer Stelle. Wer daneben zählt, baut die Abweichung, die die Audits gefunden haben.
- **Eine Woche ist Montag bis Sonntag**, auch beim Zählen der Kriterien.
- **Intern bleibt intern:** kein Dokumentname, keine Regel- oder Abschnittsnummer in App, Website, Marketing oder Athletentexten.
- **Vertraulich:** `.local/audit-erich-wiedereinstieg-2026-11-10.md` enthält Gesundheits- und Chatdaten. Nie committen, nichts Persönliches zitieren, in Tests keine echten Werte.
- **Handwerk:** eigener Worktree (`sh scripts/worktree.sh <name>`), UTF-8, «ss» statt «ß», Commit-Nachricht beschreibt den Befund, Pushen nach der Verifikation ist frei.

## 10. Nicht Teil dieses Auftrags

- Code für die MX-Rennserie, den Masters-Entwicklungsblock und die Protein-Vorgabe, solange Frage 4 nichts anderes ergibt.
- Die Zahlen von R-51 (ab wie vielen Wochenstunden ein oder zwei Reize verlangt sind). Der Wert im Code steht nicht im Dokument; das ist ein offener Entscheid aus dem Audit.
- Die Umstellung der Planerstellung auf ganze Wochen (Messung und drei Varianten stehen in CLAUDE-HISTORIE.md, Eintrag vom 11.11.2026). Fynn hat noch nicht entschieden.
- Ein Aufstieg von Amateur zu Elite.
