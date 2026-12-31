# Trainings-Wissenschafts-Framework
## Periodisierung (3:1-Modell), Messbarkeit & Sport-Cocktails

**Version:** 2026-08-10 · **Status:** Vollständig überarbeitet gegenüber der letzten Claude-Code-Ingestion – substanzielle Erweiterungen seit der Vorgängerversion (u. a. TSB/Gating-Korrektur, Execution-Layer, Workout-Compiler, Nährstoff-/Kommunikations-Bausteine, Höhen-/Hitze-/MX-Spezialfälle). **Empfehlung: Dokument vollständig neu einlesen statt zu diffen** – zu viele Abschnitte wurden inhaltlich verändert, nicht nur ergänzt, um einen zuverlässigen Teil-Import zu erlauben.

**Für die Programmierung:** Abschnitt 0 (unten) ist das kompakte Regel-Register – als primäre Referenz zur Implementierung gedacht. Die Abschnitte 1–18 enthalten die volle Begründung/Wissenschaft dahinter; bei Unklarheiten im Register dort nachschlagen.

**Nummern im Repo (Update vom 24.10.2026):** Das Update führt drei neue Regeln als R-69, R-70 und R-71. Diese Nummern tragen hier seit dem 24.09.2026 die Gelände-Regeln (0.7, Abschnitt 19). Die drei neuen heissen deshalb **R-82** (Arm-Pump-Prävention, 16.4.10), **R-83** (Masters-Modifier, 1.3) und **R-84** (Session-Varianten Rad/Lauf, 4.2); jeder Verweis im Text ist mitgezogen. Eine vergebene Nummer ändert nie ihre Bedeutung.

**Nummern im Repo (Update vom 11.11.2026):** Das Update führt zwei neue Regeln als R-72 (MX/SX-Rennserie, 16.4.11) und R-73 (Fundamentphase mit definiertem Ende, 11.4). Auch diese Nummern tragen hier Gelände-Regeln (Abschnitt 19). Die zwei neuen heissen deshalb **R-85** (Rennserie) und **R-86** (Fundamentphase); seine R-70 und R-71 sind wie bisher R-83 und R-84. Geändert hat das Update ausserdem 1.1 (Messhinweis), 1.3 (VO2max phasenabhängig, Protein als Punkt 4), 4.2 (Punkt 4, Mindestdosis), die Registerzeile R-39 (Testkadenz) und die Quellen. Übernommen wurde nur, was er geändert hat; die lokalen Teile (0.7, 5.4.1, 6.5 Punkt 1b, Abschnitt 19, die Quellenkorrekturen und die Auslegung zu R-83 in 1.3) bleiben.

**Übernahme des Deltas vom 14.11.2026 (Repo, 17.11.2026):** Sein Delta bringt 25 neue Regeln. Sie heissen hier **R-87 bis R-111**, mit demselben Versatz wie die früheren Updates (seine R-74 ist hier R-87, seine R-98 hier R-111); seine nächsten neuen Regeln bekommen hier R-112 ff. Nachgeführt sind schon das **Grundmodell nach Sportart** (Kasten am Anfang von Abschnitt 1), der **Reiz-Mindestkatalog nach Wochenstunden** (1.1, ersetzt die Level-Tabellen der Ausdauersportarten in Abschnitt 4 und den Begriff «Fundament-Schwelle»), der **VO2max-Erhalt für alle mit Ausdauerkern** (1.3) und die Registerzeilen R-01, R-51, R-52 und R-83. Wo der Text weiter unten noch vom Blockmodell für alle spricht, gilt dieser Stand.

**Nummern im Repo (Aufträge vom 22. und 23.12.2026, Repo 23.12.2026):** Der Auftrag «Stabilisierung nach Audit» bringt seine R-107 bis R-124, der Auftrag «Gespräch und Glaubwürdigkeit» seine R-125 bis R-141. Mit demselben Versatz heissen sie hier **R-120 bis R-137** und **R-138 bis R-154**. **R-112 bis R-119 sind reserviert** für seine R-99 bis R-106 (Multisport-Delta vom 06.12.2026): dieses Dokument lag im Repo noch nicht vor. Korrigiert ist ausserdem der Faktor des reinen 20-Minuten-Lauftests in 3.2.

**Nummern im Repo (26.12.2026):** Drei Regeln sind im Repo entstanden: **R-155** (Renntag: Aufwärmen und Uhr, 7.4), **R-156** (Tage auf der Piste, 5.1) und **R-157** (Kraft bei Fitness, Abschnitt 4). In Fynns Fassung heissen sie mit demselben Versatz R-142 bis R-144.

**Nummern im Repo (28.12.2026):** Drei weitere kamen dazu: **R-158** (Umplanung unter der Woche, 0.8), **R-159** (fehlendes Gerät, 0.8) und **R-160** (normale Wochen und Aufbau nach einer Krankheit, Abschnitte 3 und 11.3). In Fynns Fassung heissen sie mit demselben Versatz R-145 bis R-147.

**Nummern im Repo (30. und 31.12.2026):** Dazu kamen **R-161** (Golf, 5.1) und **R-162** (Umfang nach einer Verletzung, 11.3), in Fynns Fassung R-148 und R-149. Die nächste neue Regel ist hier R-163, dort R-150.

**Begleitdokument für Athletinnen:** `TRAININGSWISSENSCHAFT-ATHLETINNEN.md` erweitert dieses Framework um zyklus-, verhütungs- und menopausenspezifische Evidenz (Regeln RF-01 bis RF-16). Es ersetzt nichts – alle Regeln hier gelten für Athletinnen unverändert, sofern dort kein Delta definiert ist. Wichtigstes Delta: phasenadjustierte HRV-/RHR-Baseline für 5.2 (RF-01), ohne die die Downgrade-Logik bei Athletinnen systematisch Fehlalarme erzeugt.

**Architektur-Grundsatz – Produktvision:** Dieses Framework treibt einen Coach an, der Trainings, Hinweise, Berichte und Rückmeldungen **proaktiv** liefert – gesteuert von Claude selbst zur Laufzeit, nicht nur einmalig zur Entwicklungszeit hart programmiert. Daraus folgt eine wichtige Arbeitsteilung für die Umsetzung:

- **Reine Berechnungen (CTL/ATL/TSB, NP/IF/VI/TSS, Decoupling, Workout-Compiler-Export – v. a. Abschnitt 0.1, 0.3, 0.6):** Klassischer, deterministischer Code. Niemals von Claude als LLM ausrechnen lassen – Arithmetik über viele Datenpunkte ist kein LLM-Stärkefeld und muss reproduzierbar sein.
- **Interpretation, Abwägung mehrerer Signale und Kommunikation (v. a. Abschnitt 0.2, 0.4):** Das ist Claudes eigentliche Aufgabe zur Laufzeit. Die deterministisch berechneten Werte werden Claude als strukturierter Input übergeben, Abschnitt 0 dient dabei als Reasoning-Grundlage/Kontext, aus dem Claude die tägliche Coaching-Entscheidung und deren sprachliche Formulierung ableitet – nicht als starre if/else-Kette, die die Nuancen eines menschlichen Coaches verliert.

---

## 0. Engine-Regeln-Register (Kurzreferenz für die Implementierung)

**Zweck:** Jede konkrete Trigger→Aktion-Regel aus dem gesamten Dokument an einem Ort, maschinenlesbar strukturiert. Der Rest des Dokuments bleibt die Begründungs-/Wissenschaftsebene – hier steht nur, was tatsächlich programmiert werden muss. **Nutzung zur Laufzeit:** Abschnitte 0.1/0.3/0.6 werden von deterministischem Code ausgeführt und liefern Zahlen; Abschnitte 0.2/0.4 werden Claude als Kontext übergeben, damit Claude auf Basis dieser Zahlen die eigentliche Coaching-Entscheidung trifft und kommuniziert (siehe Architektur-Grundsatz oben).

### 0.1 Wochendosierung (Makro-/Mesozyklus-Ebene)

| ID | Trigger | Aktion | Referenz |
|---|---|---|---|
| R-01 | Standard-Zykluslauf | **Grundmodell nach Sportart (Übernahme 14.11.2026):** Laufen, Triathlon, Langlauf, Rad und MTB kontinuierlich – Qualitätsreize jede Woche nach Wochenstunden (1.1), der 4-Wochen-Rhythmus regelt dort nur Umfang, Entlastung und Test. Hyrox, MX, Fussball, Fitness: 4-Wochen-Rhythmus wie bisher – Woche 1 HIT-Block (70–80 % Volumen), Woche 2–4 LIT mit je 1 HIT-/Schwelleneinheit | 1 |
| R-51 | Athlet mit etabliertem Fundament (nicht Einsteiger), Wochenvolumen bekannt | LIT:HIT-Verhältnis nach Volumen (80:20 bei >8-10h bis Floor 65:35 bei <4h) als Folge der Mindestanzahl Qualitätsreize nach Wochenstunden (Reiz-Mindestkatalog 1.1, Übernahme 14.11.2026: unter 6 h 2, 6–10 h 2–3, über 10 h 3), nicht als direkte Prozentvorgabe. Nicht für Einsteiger (R-03) | 1.1 |
| R-52 | Aufeinanderfolgende Wochen mit Schwellenarbeit (kontinuierliches Modell) bzw. HIT-Blockwochen (Blockmodell) | Schwellen-Format nicht identisch wiederholen – zwischen kurzen Bakken-Intervallen, längeren Sub-Schwellen-Intervallen und Über-Schwellen-Mikrointervallen rotieren, Intensitätsband und Pausenlänge zyklusübergreifend variieren | 1.2 |
| R-83 | Athlet ≥ ~45 J. (Masters), Ausdauersteuerung | Verteilung bleibt R-51; zusätzlich: (1) VO2max **phasenabhängig**: Entwicklungsblock 3–6 Wochen mit VO2max-Formaten auf den 1–2 harten Tagen, wenn VO2max Limiter ist (z. B. 5.13-Trend fällt); sonst Erhaltungsmodus mit VO2max-Reiz mind. alle 1–2 Wochen – nie pauschal dauerhaft wöchentlich (verdrängt Schwellenarbeit), nie seltener als ~14 Tage (Erhalt und Entwicklungsblock gelten seit dem 14.11.2026 für alle mit Ausdauerkern ausser Einsteigern, 1.3); bei 2 harten Tagen pro Woche ist der Masters-Standard 1× VO2max + 1× Schwelle; (2) ≥72h zwischen harten Tagen, Ceiling 1–2/Woche (präzisiert R-61; gilt ausserhalb der Blockwoche, Auslegung in 1.3); (3) Blockwoche für ≥~50 J. oder <8h Volumen auf 3 Qualitätseinheiten reduzieren oder verteiltes Modell (Heuristik – Block-Evidenz stammt von jüngeren Probanden); (4) Proteinempfehlungen fix am oberen Ende (0,4 g/kg post-workout, Tagesziel oberes Ende 1,6–2,0 g/kg, auf 3–4 Mahlzeiten verteilt) wegen anaboler Resistenz – Kraft (8.5–8.7) bleibt das primäre Gegenmittel | 1.3 |
| R-84 | Rad-/Lauf-Session wird für einen Plan-Slot ausgestaltet | Variante aus der Session-Bibliothek (4.2) rotieren: LIT-Slot → V1–V5 (physiologisch gleichwertig, Monotonie-Guardrail: dieselbe Einheit max. 2× in Folge), VO2max-Slot → (a) klassisch / (b) Rønnestad 30/15 / (c) Bossi-Variation / (d) Hügel. **Slot-Zweck, Zonenbudget (R-51) und Wochenskelett (R-35) bleiben unangetastet** – Variation betrifft nur den Inhalt im Slot. Einsteiger: V1–V3 bzw. (a)/(d); Masters: (b)/(c) erfüllen den R-83-Pflichtreiz | 4.2 |
| R-41 | Mehrsport-Athlet (nicht Triathlon), Wochenplanung | Nur eine führende Disziplin trägt HIT/Schwelle pro Zyklus-Woche, andere Disziplinen auf LIT/Erhaltung; Gesamt-HIT-Kontingent inkl. Kraft-TSS (R-20) darf Level-Obergrenze nicht überschreiten | 4.1 |
| R-42 | MX-Athlet mit Rad-Ergänzung, Konflikt um Qualitäts-Slot **oder** Downgrade wegen Überlastungssignalen (5.4/5.5) nötig | MX erhält immer Priorität, Rad wird auf LIT gesetzt bzw. **bei Downgrade-Bedarf zuerst reduziert/gestrichen** – unabhängig vom Rad-Fitnessstand. **Bestätigter Fehlerfall:** Ein Downgrade, das MX auf "submaximal" reduzierte und ein volles Rad-Z1 unangetastet ließ, verletzt diese Regel direkt – korrekt wäre gewesen, das Rad zu streichen und MX unverändert oder in reduzierter Moto-Zahl zu fahren (16.4.1–16.4.3) | 4.1, 16.4, 16.4.1 |
| R-43 | Triathlon/Hyrox, nach KPI-Test (3.2) | Relativ schwächste Disziplin/Station identifizieren, HIT-Slot-Verteilung der nächsten Zyklus-Wochen limiter-gewichtet statt gleichmäßig zuteilen, starke Disziplinen auf Erhaltungsdosis (mind. 1×/Woche) halten | 4.1 |
| R-47 | MX-Session soll heruntergestuft werden (bestätigter Downgrade-Bedarf, 5.4/5.5) | **Kein Downgrade auf "Z1/Z2 MX"** (physiologisch nicht sinnvoll, 16.4.1) – stattdessen: (1) **Intensitäts-/Qualitätsanteile** der Support-Sportart streichen (R-42) – nicht deren Z1/Z2-Grundlagenvolumen, das bleibt R-10/R-11-geschützt, (2) Anzahl/Dauer der Motos reduzieren, (3) MX-Tag komplett aussetzen. Nie eine künstlich "submaximale" MX-Einheit erzeugen, nie pauschal alle Zwischentage löschen | 16.4.1, 16.4.4 |
| R-53 | MX-Athlet mit 2–3 MX-Einheiten/Woche, Wochengenerierung | Zwischentage standardmäßig mit Z1/Z2-Grundlage (Rad/Lauf) + Athletik gemäß Trainingsskelett (R-35) füllen – **keine automatischen Ruhetage**, obwohl die MX-Einheiten das HIT-Kontingent (R-41/R-51) planmäßig belegen. Reduktion der Zwischentage nur bei: Mehrsignal-Verschlechterung (5.2, mehrheitlich auffällig – nicht Einzelsignal), formalem Deload (R-02/R-05), NFOR (R-16) oder Krankheit/Verletzung (R-07). Stabile 2–3 MX-Einheiten/Woche sind chronisches Grundniveau, kein Load-Spike | 16.4.4 |
| R-54 | MX-Session wird geplant (Ziel: Technik / Speed / Starts / Race Endurance / Schwäche) | Passenden Baustein aus der Trainingsbibliothek MX01–MX12 wählen (16.4.7); Race Motos (MX09) bleiben Kern, Drills sind Bausteine davor/dazwischen. Bei normaler Readiness + hoher Cardio-Vorlast der letzten 48–72h: Technik/Starts statt zusätzlichem Race Moto. **Sicherheitsregel:** nie Drills anweisen, die Brems-/Kupplungsfähigkeit oder Kontrolle einschränken | 16.4.7 |
| R-55 | MX-Einheit mit verfügbarem Hand-Dynamometer | Grip PRE (2 Versuche/Hand) / POST 30–60s (1/Hand) / +10min erfassen, Grip Decay & Recovery rechts/links getrennt berechnen; **individuelle Normalreaktion** lernen, keine universelle Schwelle; wiederholt hoher Grip Decay + spätes Lap Decay → Fokus MX10 + lokale Haltearbeit | 16.4.6 |
| R-56 | MX-Moto/Drill abgeschlossen | Best/Ø/Median/CV + Lap Decay (Ø letzte 5 vs. erste 5 Runden) berechnen – MX-Pendant zu R-19; Sturz-/Verkehrs-Runden markieren, nicht löschen; Handstoppungs-Zeiten mit Zeitstempel erfassen und der Garmin-Session zuordnen | 16.4.8 |
| R-57 | MX-Bericht/Interpretation (5.12) | Muster-Tabelle A/B/C (16.4.8) anwenden, **immer als Hypothese** formuliert; nie Kausalität aus Korrelation, nie Overtraining-Urteil aus Einzelwert, nie Diagnose aus Readiness-Daten – individuelle Baselines vor Gruppengrenzwerten | 16.4.8 |
| R-58 | MX als Hauptsportart (alle Level), einmal pro Zyklus (an Test-/Deload-Woche gekoppelt, 3.2) | Sechs-Säulen-Trend gegen individuelle Baseline auswerten (Readiness/Cardio/Kraft/MX-Muscular/MX-Performance/MX-Control), schwächste Säule identifizieren → Trainingsfokus des nächsten Blocks über Bibliothek-Mapping (16.4.9) setzen, Schwäche im Bericht **benannt + begründet** (Hypothesen-Sprache R-57); starke Säulen auf Erhaltungsdosis, nie streichen | 16.4.9 |
| R-59 | Morgenbericht wird erstellt (alle Athleten) | Vier subjektive Kurz-Items abfragen (Müdigkeit/Muskelkater/Stress/Motivation, je 1–5): Stress speist 15.3, Rest fließt als Zusatzsignal in die Mehrsignal-Logik 5.2 – kein neuer Gate-Mechanismus. Optional CMJ (3 Sprünge, Mittelwert vs. Baseline) v. a. bei MX/Kraft-/Sprungsport, opt-in | 5.8 |
| R-60 | Hyrox-Athlet mit vorliegendem Rennresultat, Planerstellung | Renn-Splits erfassen (8 Läufe, 8 Stationen, Roxzone + Perzentile), "Wo-liegt-die-Zeit"-Analyse, Zielzeit als **Zeitbudget** aus Komponenten-Zielen mit Maßnahme herleiten (Spanne: Ziel + Stretch), Penalties in Technik-Regeln übersetzen; Stärken (gute Perzentile) auf Erhaltungsdosis mit reduziertem Umfang | 16.5.1 |
| R-61 | **Jede** Planerstellung (universell, nicht nur Hyrox) | 1–2 **Ankereinheiten** benennen (werden nie gestrichen) + **Streichreihenfolge vorab definieren**, als Teil des Trainingsskeletts (R-35); bei hoher Einheitendichte (≥8–9/Woche) wird ein verpasster Einzeltag **übersprungen, nicht umverteilt** (dichteabhängige Verfeinerung zu R-06), bei niedrigerer Dichte gilt R-06-Rebalancing; max. 2 harte Tage/Woche, Masters konservativer; Readiness-Kurzregel im Athleten-Wortlaut mitliefern | 16.5.2, 16.6 |
| R-65 | Wettkampfresultat mit segmentierten Daten liegt vor (Hyrox, Triathlon, MX-Rundenzeiten, Straßenlauf-Splits) | Segment-Diagnostik nach Sportart-Tabelle 16.6: Splits + Feld-Benchmark erfassen, Zeitbudget aus Komponenten-Zielen herleiten (Spanne), Trainingsfokus limiter-gewichtet (R-43/R-58) aus **Renn-Daten** statt nur internen Tests; Fußball/Ski: nicht anwendbar, internes Monitoring | 16.6 |
| R-66 | Kraftplanung, Makrozyklus-Position bekannt (10) | Kraftphase automatisch ableiten: Anatomische Anpassung → Maximalkraft → Umwandlung (Power/Kraftausdauer) → **In-Season-Erhalt 1×/Woche** (nie auf null – 1×/Woche hält die Gewinne nachweislich, 0× führt zum Verlust) | 8.5 |
| R-67 | Plyometrie-Baustein im Kraft-Slot | Stufenprogression verbindlich (Landing → reaktiv beidbeinig → reaktiv einbeinig), Bodenkontakte als Dosierungsgröße zählen und in Belastungssumme (R-20) einbeziehen, immer frisch platzieren, Stufenwechsel nur nach 2–4 beschwerdefreien Wochen; Einsteiger nur Stufe 1–2, Masters langsamer | 8.6 |
| R-68 | Kraft-Slot-Begründung + Sprint-/Pivot-Sportart | Kraft-Slot gegenüber Athlet auch als **Verletzungsschutz** begründen (stärkste Präventions-Evidenz); Nordic Hamstring Curls 1–2×/Woche fester Bestandteil für alle Athleten in Sprint-/Pivot-Sportarten (geschlechtsneutrale Erweiterung von RF-14); bei muskuloskelettalem Injury-Flag (5.4/15.4) Präventionsanteil **erhöhen statt streichen** | 8.7 |
| R-82 | MX-Athlet, Kraft-Slot-Planung **oder** Muster A / wiederholt hoher Grip-Decay (R-55) | Arm-Pump-Präventionsprotokoll 2×/Woche als 10–15-Min-Baustein im Kraft-Slot (isometrische Haltekraft, exzentrische Unterarm-Arbeit, Griff-Kraftausdauer, Schultergürtel); Wirksamkeit am Grip-Decay-Trend über 4–8 Wochen prüfen, sonst anpassen; keine generischen Off-Bike-Neuro-Tools als Modul (schwache Transfer-Evidenz – sportartspezifische Wahrnehmung läuft über die Drill-Bibliothek MX01–MX12) | 16.4.10 |
| R-85 | MX-/SX-Athlet in aktiver Rennserie (wöchentlicher Renntag, Kalendermarker analog 16.2) | 3:1-Aufbauzyklus aussetzen, Rennserien-Mikrozyklus anwenden (Sa Rennen = Spitzenreiz der Woche mit R-49-Multiplikator; Mo/Di Fahrtage; Mi Rad Z1/Z2; Do kurz/scharf Sprints+Starts; Kraft nur Erhalt) – kein CTL-Aufbau-Anspruch, Ziel Erhalt + Frische. **Frische-Hierarchie verbindlich:** intensives Fahren nie in ermüdetem Zustand ansetzen (Sturzrisiko, nicht nur Qualität) – Support-Training absorbiert Resterschöpfung, nie umgekehrt; dosierte Ausnahme MX10. **Gilt nur vom ersten bis zum letzten Serienrennen** – nach Serienende: Übergangsperiode 2–6 Wochen Dirt-Bike-Pause, danach Off-/Preseason wieder im 3:1-Mesozyklus mit MX-Adaptionen (16.4, R-83(3)) (Evidenz C, dokumentierte Trainerpraxis) | 16.4.11 |
| R-86 | Athlet im Status Einsteiger-/Wiedereinstiegs-Vorsicht (reduzierte Qualitätsreize, lineare Progression) | Status hat **definierte Exit-Kriterien, nie Dauerzustand:** Graduierung, wenn über 4–6 Wochen gleichzeitig Completion ≥85–90 % ohne muskuloskelettales Flag + Z1/Z2-Qualität stabil (Decoupling <5 %, EF stabil) + Schwelleneinheit problemlos toleriert → reguläre R-51/R-52-Steuerung inkl. Über-Schwellen-Formaten (Masters: +R-83). Zeit-Leitplanke: Wiedereinsteiger typisch 8–16 Wochen, nach ~6 Monaten erzwungene begründete Entscheidung statt stiller Verlängerung. **Guard: >12 Wochen ohne einen Z4/Z5-Reiz bei unauffälligen Signalen → Audit-Flag an Coach + Athlet ("Fundament-Falle")** | 11.4 |
| R-87 | Wochengenerierung, Grundmodell der Intensitätsverteilung | **Grundmodell nach Sportart statt 3:1 für alle:** Laufen, Triathlon, Langlauf, Rad, MTB kontinuierlich (Qualitätsreize jede Woche, 3:1 nur für Umfang, Entlastung, Test); Rad/MTB: Blockwoche als Option in der spezifischen Vorbereitung, nur mit Zustimmung, mit Ende (4–12 Wochen, Masters reduziert); Hyrox, MX, Fussball, Fitness behalten ihren Zyklus mit Blockwoche | 1, 1.1 |
| R-88 | Jede Wochengenerierung mit Ausdauerkern (nicht Einsteiger, nicht Fundamentphase) | **Reiz-Mindestkatalog nach Wochenstunden:** unter 6 h 2, 6–10 h 2–3, über 10 h 3 (+1 nur als Double-Threshold-Tag, R-95); Untergrenze, kein Ziel; Abstand geht vor Anzahl (R-102); Masters höchstens 2 harte Tage, ein weiterer Reiz nur als kurzer Sub-Schwellen-Block in einer lockeren Einheit | 1.1 |
| R-89 | Alle mit Ausdauerkern ausser Einsteigern und Fundamentphase | **VO2max-Erhalt universell:** spätestens alle 14 Tage ein VO2max-Reiz mit Mindestdosis; Entwicklungsblock 3–6 Wochen (Wochenregel mit Grund und Ende), wenn VO2max der Limiter ist (fallender Trend, Vorbereitungsphase, R-110); ab 45 bei 2 harten Tagen 1× VO2max + 1× Schwelle | 1.3 |
| R-90 | Session wird für einen Slot ausgestaltet (Laufen, Rad, Triathlon) | **Einheitenfamilien:** Grundlage (V1–V5), Schwelle (Formate 1.2 + Tempodauerlauf/Cruise-Intervalle bzw. Sweet Spot/Over-Unders, wochenweise rotierend), VO2max (a–d), Antritt und Sprint (jede Woche einmal am Ende einer lockeren Einheit, kein harter Tag), Wettkampfspezifisch (in spezifischer Vorbereitung und Wettkampfphase wochenweise im Wechsel mit VO2max), Kraft (8.3–8.7, Wiederholung ist dort Methode). Form je Datum gerechnet; keine Form dreimal in Folge am selben Wochentag (Hinweis). Ab 6 h jede zweite Woche die lange Einheit mit Block in der zweiten Hälfte (voll als Reiz, Masters knapp unter der Schwelle). Gewichtung nach Saisonphase | 4.2, 1.2 |
| R-91 | Leistungsziel ohne Wettkampfdatum, kein A-Wettkampf | **Fortschrittspfad:** Ziel → Kennwert (Laufen: Zielzeit auf eine Stunde, Riegel 1.06; Rad: FTP), Abstand vom letzten Test, Spanne je Testzyklus nach Trainingsalter und Abstand, nach jedem Test im Pfad/darunter; zweimal darunter → Ursachen in fester Reihenfolge (Umsetzung, Reizdosis, Erholung/Ernährung, dann Ziel); über ein Jahr → Zwischenziel; nie ein Datum. Text in Klammern zählt nicht zum Ziel; keine Zahl aus einer widersprochenen Schwelle. Seit dem 26.12.2026 rechnet die Zielleiter (R-134) damit, auch für Ziele mit Wettkampf | 3.2, 10 |
| R-92 | Leistungstest wird geplant (präzisiert 3.2) | **Test ohne Zielvorgabe:** kein Zielwert und kein Bezug auf den letzten Wert, nur Protokoll, Pacing-Hinweis und Auswertungsregel; gilt auch für die Schritte auf der Uhr (Rampen- und Stufenprotokoll ausgenommen) | 3.2 |
| R-93 | Schmerz oder Beschwerde ohne Diagnose | **Schmerz-Monitoring:** über 3/10 bei Belastung oder am Morgen danach schlechter → die Sportart pausiert, Ersatz mit geringerer Last; Intensität erst mit schmerzfreiem Alltag und Belastungstest; Sperre im Code in jedem Schreibweg; nach zwei Wochen ohne Besserung Abklärung empfehlen; keine Diagnose | 11.2 |
| R-94 | Aktivitäten aus mehreren Quellen | **Deduplizierung vor jeder Lastberechnung:** mindestens 50 % zeitliche Überlappung = eine Einheit; es führt die Quelle, die der Athlet vorn hat, nie ein Stummel unter 3 Min | 5.1, 9.1 |
| R-95 | Profil und Planung | **Steuergrössen neben dem Level:** Wochenstunden wählen die Katalogzeile, Alter ab 45 die Masters-Regeln, der Double-Threshold-Tag über 10 h nur mit 3 Jahren Trainingsalter und sicherer Steuerung (Schwelle aus einem Test oder Laktat). Das Level ändert sich nur mit der Antwort des Athleten (Entscheid 17.11.2026). Gelernte Erholungsfähigkeit: bleibt die HRV nach harten Tagen im Median zwei Morgen oder länger unter dem eigenen Band (ab 6 gemessenen harten Tagen), gelten die Grenzen ab 45 — höchstens 2 harte Tage je Woche, 72 h Abstand; nicht bei MX und Fussball; bei Athletinnen nicht gelernt (HRV und Ruhepuls steuern dort allein nichts, RF-01.3) | 1, 3 |
| R-96 | Coach nennt Kennzahlen | **Single Source of Truth:** Kennzahlen einer Einheit so, wie sie im Kontext stehen (dieselben Werte wie in der App); ein Teilwert nur als solcher benannt | 5.1 |
| R-97 | Qualitätsreiz wird über Wochen wiederholt | **Progression innerhalb der Reizart:** die Arbeitszeit im Zielband steigt über den Block, bevor die Intensität steigt (Rad: Schwelle 30/40/50/60, VO2max 15/20/25 Min); ein neues Format beginnt mit der erreichten Arbeitszeit; eine Stufe zurück nur nach Entlastung oder Test | 3, 1.2 |
| R-98 | Zielwerte für Intervalle und Tests | **Plausibilitätsbänder aus dem letzten Test:** Sub-Schwelle 88–95 %, Schwelle 95–102 %, Über-Schwelle 103–108 %, VO2max 108–120 %, Kurzintervalle 120–140 % FTP (Laufen analog in Pace); Zielwerte nur aus den Bändern, sonst «Test fällig, Zonen prüfen»; ein Block knapp unter der Schwelle in einer lockeren Einheit passt ins Sub-Schwellen-Band. Rampentest mit 1-Min-Stufen: 75 % der letzten ganzen Minute; pro Athlet dasselbe Protokoll. Wettkampftempo aus der Zielzeit erst, wenn es innerhalb von 3 % des Testniveaus liegt, sonst im Tempo, das die heutige Schwelle für die Strecke ergibt | 3.2, 9.2 |
| R-99 | Intensive Nebensportart (Fussball, MX) | **Nebensportart zählt mit:** ihr fester Termin belegt einen harten Tag im Kontingent und beim Abstand (R-102), Last nach sRPE | 4.1 |
| R-100 | Schwere Beinkraft und eine Qualitätseinheit in derselben Woche | **Abstand Kraft → Schlüsseleinheit:** schwere Beinkraft nie in den 24 h vor Schwelle, VO2max oder Wettkampf, nie an zwei Tagen in Folge, höchstens zwei Tage je Woche; sonst wird sie leicht (moderate Beinarbeit), nie gestrichen | 8.3–8.7 |
| R-101 | Sportart endet, pausiert oder kommt dazu | **Sportwechsel nie still:** Kontingent und Wochenstruktur neu ableiten, feste Termine und Wochenzahlen der Sportart zur Bestätigung vorlegen statt still weiterführen; Neuaufbau sofort | 4.1 |
| R-102 | Ein Qualitätsreiz fehlt gegen Wochenende | **Abstand geht vor Anzahl:** zwischen zwei harten Tagen 48 h, ab 45 Jahren 72 h, über die Wochengrenze; ein Reiz ohne Platz verfällt, er wird nicht nachgeholt | 1.3, 5.2 |
| R-103 | Hauptsportart ohne Ausdauerkern (MX, Fussball, Hyrox) | **Ziel und Kennzahl in der Hauptsportart:** ein Support-Ziel (FTP) nie als einziges; der Coach fragt nach Ziel und Kennzahl (Rundenzeit, Sprintzeit, Stationszeiten) und bei MX ohne Rennkalender nach Rennserie und A-Rennen, bevor er Phasen ableitet | 16.4.6–16.4.9 |
| R-104 | Load-Ratio oder TSB soll eine Reduktion auslösen | **Guard bei tiefer Grundlast:** unter 6 Wochen Daten oder chronischer Last 25 ruht das ganze Verletzungsflag; dann gelten Wochenumfang (R-105) und Mehrsignal-Logik | 5.4, 5.6 |
| R-105 | Wochenziel weicht vom Ist ab, oder eine Woche wird als Entlastung geplant | **Wochenvolumen aus dem Ist:** realer Schnitt der letzten normalen Wochen (R-160) + 10 % je Woche (unter 4 h + 30 Min) bis zum Wochenziel; nach einer Verletzung der Weg zurück (R-162); Entlastung 65–70 % des Schnitts, höchstens 75 % | 3, 5.2 |
| R-106 | Last einer Aktivität | **Lastmethode je Typ:** Ausdauer TSS-Variante, Kraft sRPE × Dauer, MX sRPE × Dauer (ohne Angabe RPE 8), Stretching, Mobilität, Spaziergänge und Golf (R-161) Last 0 | 5.1, 16.4.3 |
| R-156 | Tag auf der Piste (Abfahrt, Snowboard), geplant oder aufgezeichnet | **Zählt nicht zum Trainingsumfang:** nicht in Einheiten, Minuten, Stunden, Wochenschnitt und Wochensprung; die Belastung rechnet weiter über den Puls (Entscheid Fynn, 26.12.2026) | 5.1 |
| R-161 | Runde Golf, geplant oder aufgezeichnet | **Gilt wie ein Spaziergang:** Last 0, und sie zählt nicht zum Trainingsumfang; sie ersetzt keine Einheit, und nach der Anstrengung fragt niemand (Entscheid Fynn, 30.12.2026) | 5.1 |
| R-157 | Sportart Fitness, ausgeplante Woche | **Mindestens zwei Krafteinheiten pro Woche:** auf jedem Level und in jeder Phase; weniger nur nach Abmachung mit dem Athleten, bei Krankheit, im Trainingslager oder bei einer Beschwerde, die Kraft ausschliesst (Entscheid Fynn, 26.12.2026) | 4, 8.2 |
| R-160 | Steigerung des Wochenumfangs, davor krank oder eine Woche ausgefallen | **Normale Wochen und Aufbau danach:** Bezug für die +10 % ist der Schnitt der letzten normalen Wochen (mindestens drei), nie die letzte allein; Krankheits-, Ausfall-, Entlastungs- und Lagerwochen zählen nicht. Nach einer Krankheit zuerst rund 60 % (nur oberhalb des Halses 70 %) und nur Grundlage, dann rund 90 % (100 %) und wieder Intensität, danach die normale Steigerung bis zum Wochenziel; nach einer Ausfallwoche eine Woche ohne Steigerung (Fynn, 28.12.2026, aus der Praxis abgeleitet) | 3, 11.3 |
| R-162 | Rückkehr nach einer Verletzung, davor war der Umfang höher | **Weg zurück in Stufen:** Start bei rund 60 % des Umfangs vor der Verletzung, nach jeder geschafften Woche +10 % (unter 4 h +30 Min), bis er wieder dort ist. Eine Sportart mit Stossbelastung, die eingeschränkt war, bekommt dabei ihre eigene Wochengrenze aus ihren eigenen Minuten davor. Entlastungswochen bleiben und messen sich an der zuletzt geschafften Stufe (Entscheid Fynn, 31.12.2026) | 11.3 |
| R-107 | Warnsymptom (Atemnot, Brustschmerz, Herzstolpern, Schwindel, Ohnmacht, Fieber) | **Warnsymptome vor Trainingslogik:** keine intensive Belastung und kein Maximaltest bis zur Abklärung, ärztliche Abklärung empfehlen, keine Diagnose; fällt es auf einen Pflichttermin (R-108), meldet der Athlet es vor der Belastung der Betreuung vor Ort | 11.2, 12.2 |
| R-108 | Termin von Dritten, nicht verschiebbar | **Pflichttermin als eigener Typ:** nie verschieben oder auslassen, harter Tag ohne Taper, die 2 Tage davor ohne harte Einheit, am Tag danach locker oder Ruhe; bei unklarer Art nachfragen; Testresultate übernehmen, soweit das Protokoll vergleichbar ist | 3.2 |
| R-109 | MX-Athlet ausserhalb einer Rennserie | **Reize nach Fahrtagen:** harte Tage höchstens 3; 2–3 Fahrtage → Rad/Lauf nur Grundlage; 1 Fahrtag → dazu ein Reiz im Support (Schwelle/VO2max im Wechsel); 0 Fahrtage → Katalog nach Wochenstunden; jeder Fahrtag mit Tagesziel und Bausteinen aus MX01–MX12, dieselbe Tagesstruktur höchstens zweimal in Folge | 16.4.4, 16.4.7 |
| R-110 | Nach jedem Test (und bei Zieländerung), alle Sportarten | **Limiter-Gespräch:** Daten als Hypothese (Laufen: Schwelle gegen die Geschwindigkeit an der VO2max; ab 90 % eher die Decke, unter 80 % die Schwelle. Rad: FTP gegen die beste Leistung über 5 Minuten der letzten 90 Tage; ab 88 % eher die Decke, unter 75 % die Schwelle, ab 95 % war kein maximaler Einsatz dabei. Fehlt ein Wert, Zusatztest 5–6 Min in der Testwoche), dann die Selbsteinschätzung des Athleten, EIN Fokus für den nächsten Block, festgehalten im Gedächtnis («Fokus dieses Blocks: …, weil …»); Stärken auf Erhalt; keine Diagnose | 3.2, 16.4.9 |
| R-111 | Hauptsportart hängt von äusseren Bedingungen ab (MX) | **Plan B je Fahrtag:** vorab ein Ersatz mit gleichem Reizcharakter (Ergometer- oder Rad-Intervalle mit Griffarbeit, nie nur ein lockerer Lauf); 2 Tage vorher fragt der Coach, ob er stattfindet, bei Fahrtagen mit höchstens einem Tag dazwischen nur vor dem ersten (Entscheid Fynn, 26.12.2026; Startwerte 1 Tag Pause, nach einer ganzen Woche ohne längere Pause wieder am ersten Fahrtag der Kalenderwoche); bei Absage wandert der Reiz ins Rad (die Antwort wird Struktur: an dem Datum kein Fahrtag, ein fester MX-Termin fällt aus, der Plan wird neu gebaut); Technik kommt beim nächsten Fahrtag zuerst | 16.4.11 |
| R-62 | Hyrox-Wochenplanung, sportartspezifische Schlüsseleinheit | Compromised-Running-Progression über den Makrozyklus (Technikblock → 4 → 6 Runden → Halbsim → 8 Runden → Vollsimulation → scharf/kurz), Pace im Renntempo-Korridor; Roxzone-Transitionen ab Planmitte mit Uhr und progressiven Zielwerten trainieren | 16.5.3 |
| R-63 | Hyrox-Kraftplanung | Blockfolge Basis → Maximalkraft → Kraftausdauer/Spezifik → Taper; Stationslasten regelmäßig **über** Renngewicht; Deload = Sätze halbieren, Gewichte halten; Autoregulations-Regel im Athleten-Wortlaut ("Gewicht bleibt eine Woche stehen, Plan bricht nicht"); Testbatterie in Deload-Woche unter identischen Bedingungen | 16.5.4 |
| R-64 | Hyrox, nach Vollsimulation / vor Wettkampf | Vier Renntaktik-Entscheidungen final fixieren und kommunizieren: Pacing-Korridor alle 8 Runden (Run 1 gedeckelt), Satzpläne für Schwächen-Stationen ab Rep 1, Penalty-Technikregeln, Transition-Prozess; danach "nichts Neues in der Wettkampfwoche" | 16.5.5, 7.3 |
| R-48 | MX-Trainingstag wird geplant | Standardmäßig als Moto-Serie (3–4× 15–30min mit Pausen), nicht als einzelner Zeitblock | 16.4.2 |
| R-49 | MX-Belastung wird berechnet (Training oder Rennen) | RPE × Dauer (Session-RPE-Methode, analog R-20 Krafttraining) statt Zonen-TSS; Rennen erhält Multiplikator +20–30 % ggü. Training. hrTSS nur als Zusatzsignal, nie führend (Anknüpfung 9.3). Fließt in Injury-Risk-Flag (5.4) statt reiner Streckenzeit | 16.4.3 |
| R-02 | Nach 2 Zyklen (Elite) | Test-/Deload-Woche einplanen, Volumen −30–35 %, differenziert nach muskuloskelettaler Last (Rad/Schwimmen schwächer kürzen als Laufen), gefolgt vom Laktat-Stufentest (3.2) | 1, 15.4, 3.2 |
| R-39 | Amateur, 4–6 Wochen seit letztem Test | Leichter 20–30-Min-Feldtest **ohne** vorgezogene Deload-Woche – ersetzt die reguläre Qualitätseinheit an diesem Tag (kein Zusatzstress), keine Volumenreduktion der Woche nötig. **Kadenz adaptiv:** 4 Wochen bei schneller Progression (Wiedereinstieg/Aufbau, deutliche EF-/KPI-Drift – Zonen veralten dort schnell), Richtung 6 Wochen bei stabilen KPIs. Die 8-Wochen-Kadenz ist die Elite-Regel (R-02, Laktattest + Deload-Kopplung), kein Amateur-Standard | 3.2 |
| R-03 | Athlet ist Einsteiger (Level-Flag) | Kein 3:1-Block-Zyklus – lineare Progression, max. +10 %/Woche; zusätzlich kein Lauf über 1.10 × dem längsten der letzten 30 Tage (R-81) | 1, 3, 5.4.1 |
| R-04 | A-Wettkampf angelegt | CTL-Zieltrajektorie vom aktuellen CTL zum geschätzten Ziel-CTL berechnen; bei Konflikt mit +10 %-Regel transparent melden, nicht überschreiben | 10.3 |
| R-05 | Wöchentlicher CTL-Ist-Check | CTL-Wachstum vs. Zieltrajektorie vergleichen: Athlet läuft voraus + Completion <90 % oder auffällige Recovery-Signale → nächste Zyklus-Woche als Deload klassifizieren/vorziehen; läuft hinterher → Ziel/Zeitplan anpassen, nie Progressionsregel brechen | 10.3.1 |
| R-06 | Einzelne Einheit verpasst/verändert | Rest der Woche automatisch neu verteilen (anteilig auf verbleibende Tage, innerhalb 10 %-Regel) statt Plan unverändert stehen zu lassen | 5.5 |
| R-07 | Rückkehr nach Pause (Krankheit >48h/Verletzung/geplante Pause) | Start bei ~50–70 % des Vor-Pause-Volumens, +10 %/Woche zurück zum Ausgangsniveau, Intensität erst nach 1–2 Wochen; nach einer Krankheit unter 14 Tagen die zwei Stufen aus R-160; nach einer Verletzung der Weg zurück aus R-162; zusätzlich kein Lauf über 1.10 × dem längsten der letzten 30 Tage (R-81), Höhenmeter erst nach dem flachen Volumen (R-69) | 11, 5.4.1, 19.2 |
| R-08 | A-Wettkampf rückt in 8–14-Tage-Fenster | 3:1-Zyklus wird durch Taper-Profil überschrieben (Volumen schrittweise −20 % → −60 %, Intensität konstant) | 7 |
| R-09 | Trainingslager-/Höhen-/Hitze-/MX-Technik-Zeitraum im Kalender markiert | Regulärer Zyklus wird durch das jeweilige Spezialprofil ersetzt (siehe 0.5) | 16, 16.3, 16.4 |
| R-35 | Athlet/Coach vereinbart explizit eine wiederkehrende Struktur- oder Termin-Präferenz – **jede Form**, nicht nur AM/PM-Kombinationen: z. B. "Di/Do: Lauf morgens + Athletik abends" **oder** "jeden Mittwoch Social Ride" **oder** "Freitag nie Schwelleneinheiten" | Als **dauerhaftes Athleten-Trainingsskelett** speichern (Wochentag→Aktivität/Slot-Zuordnung), nicht nur für die aktuelle Woche anwenden. Bei jeder Wochengenerierung – nah oder fern – zuerst prüfen, ob ein gespeichertes Skelett existiert, und Session-**Typ**-Zuweisung (Abschnitt 1/4) darin einsetzen, statt Struktur pauschal neu abzuleiten. Skelett bleibt gültig, bis Athlet/Coach es explizit ändert – nicht automatisch verwerfen, sobald der Planungshorizont über die unmittelbare Woche hinausgeht, und **nicht nach einer einzelnen Woche stillschweigend fallen lassen** | 8.4, 0 (neu) |
| R-46 | Coach erklärt/bespricht **jede Art** von Anpassung mit dem Athleten (Zonenkorrektur, Übungstausch, Volumenänderung, Session-Verschiebung etc.) – Verallgemeinerung von R-35 über Terminstruktur hinaus | Zweistufig: (1) Anpassung wird **sofort im aktuellen Trainingsplan übernommen**, nicht nur im Chat besprochen und dort belassen. (2) Klassifizieren: einmalig vs. dauerhaft/fortlaufend. Bei "dauerhaft" (Athlet signalisiert das explizit oder es ist erkennbar eine Standing-Regel, z. B. "generell keine Kniebeugen wegen Knieproblem") → zusätzlich ins **Athleten-Profil-Gedächtnis** schreiben, damit sie auch bei späteren, unabhängigen Planungssitzungen automatisch gilt – nicht erneut nachfragen | 0 (neu) |

### 0.2 Tages-Gate (heute pushen oder zurücknehmen)

| ID | Trigger | Aktion | Referenz |
|---|---|---|---|
| R-10 | TSB < 0 allein, keine weiteren Auffälligkeiten | **Kein Trigger** – TSB negativ ist Normalzustand im Aufbau, nur Monitoring | 5.1, 15.1 |
| R-11 | Geplante Z1/Z2-Einheit | Wird **nur** durch Krankheits-/Verletzungssignale (R-07) oder NFOR-Eskalation (R-16) reduziert – nie durch TSB/HRV/Stress allein | 15.1 |
| R-12 | Geplante Schwellen-Einheit | Downgrade nur bei TSB-Verschlechterung **und** abweichenden HRV/RHR-Werten gemeinsam | 5.2, 15.1 |
| R-13 | Geplante HIT-Einheit | Downgrade bei TSB + HRV + RHR + Schlaf + Stress als Gesamtbild (mehrheitlich auffällig) | 5.2, 5.4, 15.1 |
| R-14 | HRV < Baseline −1,5 SD, 2 Tage in Folge | HIT-Einheit → LIT-Ersatz oder echter Ruhetag (keine 20–30-Min-Alibi-Einheit) | 5.2 |
| R-15 | Stress-Score 4–6 / 7–8 / 9–10 | Abgestufte Reduktion nach Session-Typ (Z1/Z2 kaum betroffen, HIT am stärksten) laut Modulationsmatrix | 15.3 |
| R-16 | Injury-Risk-Flag 3+ Wochen in Folge trotz Reduktion | Eskalation zu NFOR: vollständige Entlastungswoche + Hinweis auf ärztliche/sportmedizinische Abklärung | 12.2 |
| R-17 | Wattspike am Hügel bei HF im Band und Pace/RPE unverändert | **Kein Downgrade** – VI-Toleranzband statt Alarm, nur bei gleichzeitiger Abweichung von HF+Pace+VI greift Downgrade | 5.7.1 |
| R-40 | Morgensignal auffällig (HRV↓+RHR↑, 5.2) **und** Pace/Power:HF-Verhältnis der Einheit weicht von Baseline ab (egal in welche Richtung) | Konvergentes Signal im Post-Training-Bericht (5.12) rückmelden – **vorsichtig formuliert** ("spricht für", nicht "ist"), erst bei Wiederholung über mehrere Einheiten bestimmter werden (Anknüpfung 12.2) | 5.7.2 |

### 0.3 Execution-Kontrolle (nachgelagert, pro Session)

| ID | Trigger | Aktion | Referenz |
|---|---|---|---|
| R-18 | Session abgeschlossen | NP/IF/VI/EF berechnen, gegen geplantes Ziel-Band prüfen | 5.7 |
| R-19 | Lange Z1/Z2-Einheit (v. a. vor Marathon/Langdistanz) | Intra-Session-Decoupling (Pace/Power:HF 1. vs. 2. Hälfte) berechnen, Ziel <5 % | 5.7 |
| R-20 | Krafttraining-Session | Eigene TSS-Näherung (Session-RPE × Dauer) berechnen, in dieselbe ATL/CTL-Summe wie Ausdauer einrechnen | 5.1, 8 |

### 0.4 Proaktive Kommunikation

| ID | Trigger | Nachricht (Kurzform) | Referenz |
|---|---|---|---|
| R-21 | Nacht-Daten (HRV/RHR/Schlaf) synchronisiert | Morgenbericht automatisch generieren & pushen, vor dem üblichen Trainingsfenster | 5.8 |
| R-50 | Morgenbericht wird erstellt | **Immer** Rohwerte zeigen (nicht nur Einschätzung): HRV-Wert + Abweichung, Ruhepuls + Abweichung, Schlafdauer, Schlafqualitäts-Score – wo vom Gerät verfügbar. Athlet sieht die Datenbasis, nicht nur das Ergebnis | 5.8 |
| R-22 | Morgenbericht wird erstellt | Ernährungs-Baustein ergänzen: heutige Session-Fueling-Hinweise + Vorausschau, falls morgen Blockwoche/lange Einheit ansteht | 5.9 |
| R-37 | Morgenbericht wird erstellt | Zusätzlich Kurzformat-Essensvorschlag (Frühstück/Mittag/Abend, 2-3 Beispiele je Slot, Hand-Maß statt Gramm) auf Basis 6.5-Zielspanne + heutiger Session-Timing ausgeben | 5.11 |
| R-38 | Session-Ende erkannt (Gerätedaten synchronisiert) | Post-Training-Bericht **nur bei Auffälligkeit** (Execution außerhalb Band, Decoupling >5 %, harte/lange Einheit) proaktiv senden – bei unauffälliger Z1/Z2-Einheit keine Nachricht (Benachrichtigungsmüdigkeit vermeiden). Inhalt: Execution-Kurzfeedback + ggf. Decoupling + sofortige Post-Workout-Fueling-Erinnerung | 5.12 |
| R-23 | Taper-Start / Return-Start / NFOR-Eskalation / Lager-Start-Ende / Test fällig | Feste Beispieltexte je Trigger ausgeben (siehe Tabelle) | 5.10 |
| R-24 | Kalorienzufuhr mehrfach unter Bedarf / Schlaf mehrfach unter Norm / kombiniertes Muster | Konkrete Handlungsanweisung statt stillem Flag (Wortlaut siehe 6.3) | 6.3 |
| R-25 | Adhärenz >85 % **und** KPI stagniert 2 Testzyklen **und** Ernährungs-/Schlafsignale auffällig | "Nicht das Training, sondern Ernährung/Schlaf ist aktuell dein Flaschenhals" | 6.4 |
| R-36 | Täglicher Kalorien-/Makro-Zielwert wird berechnet | **Reine Berechnung, deterministischer Code:** TDEE = BMR (Mifflin-St-Jeor; mit frischer Körperfettmessung Cunningham aus der fettfreien Masse, 6.5 Punkt 1b) + MET×Gewicht×Dauer je strukturierter Einheit + NEAT/PAL (nicht doppelt zählen) + TEF. g/kg-Vorgaben aus 13/14 gegen dieses TDEE gegenchecken (max. ±10–15 % Abweichung), sonst an tatsächliche Tagesbelastung anpassen. Ausgabe als Spanne, nicht als Einzelwert | 6.5 |
| R-45 | Täglicher Flüssigkeitsbedarf wird berechnet | **Reine Berechnung:** 30–35 ml/kg Basis + Hitze-Zuschlag nach stundenaufgelösten Bedingungen + Trainingszuschlag aus **GPS+Zeitstempel der Session gegen historische Wetter-API** (Temperatur/Luftfeuchtigkeit am exakten Ort/Zeitfenster, nicht Tageshöchsttemperatur), Fallback auf gestaffelte Richtwerte bei Indoor/kein GPS. Individuelle Schweißratenmessung bevorzugen wo vorhanden. Ausgabe als Spanne | 14.2.1 |
| R-26 | Alle Kommunikation an den Athleten, unabhängig vom Trigger | Nie Gerätemarke nennen (Garmin/Polar/etc.) – device-agnostische Formulierung | 5.6 |
| R-27 | Alle Trend-/Ziel-Kommunikation (CTL-Zielpfad etc.) | Vorsichtige Tonalität ("im Plan" statt exakter Zahlen-Prognose) | 10.3.2 |

### 0.5 Sonderprofile (Kalendermarker überschreibt Standardzyklus)

| ID | Profil | Kernparameter | Referenz |
|---|---|---|---|
| R-28 | Trainingslager (generisch) | Volumen +30–50 %, AM/PM häufiger, Gating **enger** nicht weiter, Abklingwoche danach | 16.1/16.2 |
| R-29 | Höhenlager | 3 Wochen Camp (1600–2500m) → 12–14 Tage Re-Akklimatisation (keine Tests/B-Rennen in diesem Fenster) → Taper | 16.3 |
| R-30 | Hitzeakklimatisierung | 7–14 Tage (kurzfristig) oder 4–6 Wochen + 3–4 Tage Re-Akklimatisation (langfristig) | 16.3 |
| R-31 | MX Fahrtechnik/Rad-Grundlage | Alternierend 1 Technikwoche : 2 Rad-Grundlagenwochen, in später Vorbereitung häufiger Technik, Sharpening-Block statt Ausdauer-Taper vor A-Wettkampf | 16.4 |

### 0.6 Workout-Compiler (Session → Geräte-Datei)

| ID | Trigger | Aktion | Referenz |
|---|---|---|---|
| R-32 | Geplante Session wird finalisiert | Step-Schema kompilieren (Typ/Dauer/Zielgröße/Ziel-Band/Kadenz/Wiederholung) aus Zonen (3.2) + Sport-Cocktail (4) | 17.1/17.2 |
| R-33 | Race-Day-Session mit hinterlegtem Streckenprofil | Streckenbasierte statt zeitbasierte Steps generieren, Zielband nach Höhenprofil (GAP) | 7.3, 17.2 |
| R-34 | Export | FIT (Garmin) / ZWO (Zwift) / kompatible Formate, Push über Plattform-API, Anzeige als Band nicht Einzelwert | 17.3 |
| R-44 | MX-Fahreinheit oder Fußball-Spielform geplant | RPE als gleichrangige Steuergröße mit HF behandeln, nicht als Rückfalloption bei fehlendem Sensor – abweichend von der generischen Power>Pace>HF-Priorität (9.2) | 9.3 |
| R-155 | Ein Rennen steht im Kalender | **Renntag:** EIN Eintrag im Plan, das Rennen mit dem Aufwärmen darin, nie zwei Trainings; Aufwärmen nach Sportart, Distanz und Level; auf das Gerät kommt nur das Einlaufen, auf Wunsch je Rennen die Zielpace (nur flach), alles in einem oder nichts; die Rückmeldung gilt dem Rennen, nicht dem Einlaufen, und misst das Ziel an der Zeit, nicht am Tempo der Uhr | 7.4, 17.2 |

### 0.7 Gelände und Einheiten-Spitze (Abschnitt 19, 5.4.1 — neu, 24.09.2026)

| ID | Trigger | Aktion | Referenz |
|---|---|---|---|
| R-69 | Planung mit Höhenmetern (Einheit zu Fuss) | Spitze bergauf: höchstens `max(1.10 × grösster Aufstieg der letzten 30 Tage, dieser + 150 Hm)`, nie über das Doppelte, ohne Vorgeschichte 150 Hm; keine Umrechnung in km (der Volumensprung bleibt zeitbasiert); Wochenaufstieg über `max(1.3 × Ø4 Wochen, Ø + 300 Hm)` → Hinweis und Frage nach Achillessehne, Wade, Knie, kein Gate; Einsteiger oder Verletzung in den letzten 12 Monaten: Sockel halbiert (+75 Hm / +50 m) | 19.2 |
| R-70 | A-Rennen ≥ 20 Hm/km, Training der letzten 8 Wochen unter der Hälfte davon | Flachland-Modus: Laufband, Treppe oder Hügel nach Steilheit der Rennabschnitte; Band über Puls und RPE, Band-Tempo und -Hm/h nie ins Gelände übertragen; ab 40 Hm/km ein Geländeblock von 2–4 Tagen, spätestens 3 Wochen vorher abgeschlossen | 19.3 |
| R-71 | A-Rennen ≥ 20 Hm/km | Aufbau spätestens 16 Wochen vorher; spezifische Phase 10–3 Wochen vorher: langer Lauf im renntypischen Gelände (≥ 0.75 × Hm/km des Rennens), grösste Einheit bis 3 Wochen vorher 60–75 % des Rennaufstiegs (längere Rennen: zwei Tage zusammen 50–75 %); nicht erreichbar → Konflikt melden wie R-04; über 150 km: Umfang und Durchhaltefähigkeit vor Laborwerten | 19.4 |
| R-72 | A/B-Rennen mit einer Abfahrt am Stück ≥ 300 m (ohne Streckenprofil vorsorglich ab 20 Hm/km und 300 m Abstieg) | Abfahrten aufbauen: Beginn 100–150 m locker, 1–2 Einheiten pro Woche, neue Spitze höchstens `max(1.10 ×, +100 m)` über der grössten der 30 Tage, nie über das Doppelte, 72 h zwischen zwei neuen Spitzen; Ziel: halbe Rennabfahrt spätestens 10 Tage vorher und vor dem Taper; nicht aufholen, sondern ehrlich sagen; ab 8 Wochen vorher alle 14 Tage auffrischen; 4 Wochen ohne 200 m Abstieg = ungewohnt, Aufbau von vorn | 19.5 |
| R-73 | Taper und Zeit nach einem Rennen aus R-72 | letzte grosse Abfahrt 10–28 Tage vorher, am besten 14–21; ab Taperbeginn keine neue Abstiegsspitze und keine Einheit mit der halben Rennabfahrt, Wochenabstieg −50–60 %, nicht auf null; 5–9 Tage vorher nur gewohnte Abfahrten bis zur Hälfte des 6-Wochen-Maximums; letzte 4 Tage höchstens 150 m am Stück; Kraft schwer/exzentrisch ≥ 10 Tage vorher, Erhaltung 5–7 Tage vorher; keine automatische isometrische Vorbelastung; nach ≥ 1000 m Rennabstieg 7 Tage (≥ 5000 m oder > 100 km: 10–14 Tage) keine Abstiegsspitze und keine Schlüsseleinheit | 19.6 |
| R-74 | Jede Fuss-Einheit | Abstieg als eigener Kanal (je Einheit, Woche, 6-Wochen-Maximum, Abdeckung), nie als Faktor auf Minuten oder TSS; Rundlauf (Start–Ziel ≤ 200 m) ⇒ Abstieg = Aufstieg, Laufband ⇒ 0, sonst unbekannt; Abdeckung < 80 % ⇒ die "zu wenig"-Regeln fragen nach statt zu melden; muskulär belastend ab `max(300 m, 1.5 × Median der 6 Wochen)` oder neuer Spitze ab 200 m ⇒ 48 h (neue Spitze 72 h) keine Schlüsseleinheit, die Folgetage nicht als Formverlust lesen; Entlastungswoche: Abstieg höchstens die Hälfte, eine lockere Abfahrt bleibt | 19.7 |
| R-75 | Rennen aus R-72 oder Trail als Hauptsportart | exzentrische Kraft für Quadrizeps und Waden in jeder Kraftphase (R-66), beidseitig, neue Übung mit kleiner Erstdosis; ≥ 48 h vor Schlüsseleinheiten (neue Übung oder Volumensprung 72 h); Erhaltung nie länger als 10 Tage ohne; Kraft zählt nicht als Bergab-Gewöhnung | 19.8, 8.5 |
| R-76 | Rennen mit ≥ 1 km über 20 % oder einem Anstieg am Stück ≥ 300 Hm mit ≥ 15 % | über 20 % zügig gehen als Strategie, laufen erst ab ~1'400 Hm/h; 10–20 %: gehen, wenn das Lauftempo unter ~6 km/h fiele, am Steileren früher; letzte ~8 Wochen eine Gehblock-Einheit pro Belastungswoche, Entlastungswoche halbiert; Uhr: Puls in der Rennzone, RPE im Namen, nie Pace | 19.9 |
| R-77 | Stöcke im Rennen geplant, Strecke mit Abschnitten über 20 % | Stöcke ab ~25 %, unter ~15 % verstauen; kein Energiesparen versprechen; ab 6–8 Wochen vorher die Hälfte der Gehblöcke mit Stöcken, dazu Oberkörper-Kraftausdauer; Uhr mit Stöcken: Puls statt RPE; ohne Abschnitte über 20 % abraten, steile Abstiege gehend: empfehlen | 19.10 |
| R-78 | A-Rennen mit ≥ 15 % der Distanz über 3 % oder einem Anstieg am Stück ≥ 300 Hm (ohne Streckenprofil vorsorglich ab 20 Hm/km) | letzte 6–10 Wochen: genau ein HIT-Slot pro Belastungswoche als Bergintervall (lang 4–6 × 3–5 min bei 5–10 %, kurz 10–14 × 30 s bei ~10 %, Ultra 2–3 × 8–12 min an der Schwelle), der zweite HIT flach (ausser reinen Bergaufrennen); Pausen bergab gehen | 19.11 |
| R-79 | Uhr-Schritt bergauf | nie ein Pace-Ziel im Gelände; Leistung, wenn Laufleistungsmesser und ≤ 10 %; Puls ab 2–3 min, gewertet ab der zweiten Hälfte; RPE im Schrittnamen; eine feste Nachprüfung im Code nimmt Anstiegen das Pace-Ziel | 19.11, 17.2 |
| R-80 | Ökonomie-Trend (EF auf Tempo-Basis), aerobe Drift, Puls-Abgleich nach der Einheit (R-40) | nur Einheiten unter 10 Hm/km; der Watt-Trend bleibt; 1–3 Tage nach einer muskulär belastenden Abfahrt (R-74) raus; leert das Gelände die Reihe, sagt der Kontext "kein Trend" statt einer Zahl | 19.12, 5.7 |
| R-81 | Jede Laufplanung, jeder Läufer | Einheiten-Spitze Distanz: kein Lauf über 1.10 × dem längsten der letzten 30 Tage (zusätzlich zu R-03/R-07); im Verletzungsflag (5.4) zählt eine Spitze der letzten 7 Tage (Distanz R-81, Aufstieg R-69, Abstieg R-72) als Kriterium 1 wie der Wochensprung | 5.4.1 |

### 0.8 Verlässlichkeit und Gespräch (Aufträge vom 22. und 23.12.2026)

Diese Regeln setzt der Code durch (Entscheid, Sperre, Prüfung); das Modell fragt, erklärt und formuliert. Sie stehen darum nicht im Auftrag der Planung. Zahlen sind Startwerte (`lib/startwerte.ts`). Was schon gebaut ist, steht in `REGEL-ABDECKUNG.md`.

| ID | Trigger | Aktion | Referenz |
|---|---|---|---|
| R-120 | Zwei Regeln widersprechen sich | **Rangfolge:** 1 Sicherheit · 2 ausdrückliche Vorgabe (Trainer, Wochenskelett, Verfügbarkeit, Abmachungen) · 3 Mindestreiz (Qualität wird verschoben oder verkleinert, nicht gestrichen) · 4 Lastbegrenzung · 5 Optimierung. Eine tiefere Stufe ändert nie still, was eine höhere gesetzt hat, sondern fragt mit den verwendeten Werten | 0.8 |
| R-121 | Jede Planänderung | **Ein Weg:** Quelle und Stufe erfassen, Rangfolge anwenden, die ganze betroffene Woche prüfen, ins Änderungsprotokoll schreiben, genau eine Nachricht. Bricht die Änderung eine Vorgabe, wird sie nicht gespeichert; der Coach nennt den Konflikt und höchstens zwei Varianten | 0.8 |
| R-122 | Krankheitssymptome gemeldet | **Krankheit als Zustand:** krank → Freigabe offen → Wiedereinstieg → frei; bis zur Freigabe nichts über locker, unterhalb des Halses kein Training; die Freigabe gibt nur der Athlet («48 Stunden beschwerdefrei»); Wiedereinstieg so lang wie die Krankheit (3 bis 14 Tage), das erste Drittel kurz; Symptome über 10 Tage oder Rückkehr → Intensität erst nach Abklärung | 11.2, 11.3 |
| R-123 | Beschwerde in derselben Region kehrt zurück | **Rückfall und Sperrliste:** zweiter Rückfall innert 8 Wochen → Intensität in der Sportart erst nach Abklärung; je Region gesperrte Bausteine für 6 Wochen nach «frei»; vom Athleten ausgeschlossene Übungen dauerhaft | 11.2 |
| R-124 | Beschwerde in einer Sportart mit Stossbelastung wird «frei» | **Wiederaufbau:** durchgehend locker, je Woche länger (30 → 40 → 50 → 60 Min), Obergrenze ist der Stand vor der Verletzung; nie mit Gehen auf eine Zieldauer aufgefüllt | 11.3 |
| R-125 | Zielwerte werden ausgegeben | **Messbare Zielgrössen:** nur in einer Grösse, die der Athlet an diesem Gerät sieht (Watt oder Tempo → Puls → Anstrengung); «das Gerät zeigt weniger» ändert nur den Versatz dieses Geräts, nie die Schwelle | 9.2 |
| R-126 | Ein Schwellenwert wird gesetzt oder geändert | **Umrechnung und Plausibilität:** Faktor je Testprotokoll (3.2); mehr als 5 % bei Tempo oder Leistung, mehr als 5 Schläge oder gegen die Richtung der Leistung → nachfragen; ein unplausibler Wert sperrt die Bänder daraus | 3.2 |
| R-127 | Trainer oder Athlet gibt einen Plan über mehrere Wochen vor | **Vorgegebener Plan als Objekt:** Wochenstunden, Ankereinheit, Anzahl je Art, Regeln; jede Planänderung wird dagegen geprüft, Eingelesenes zuerst bestätigt | 0.8 |
| R-128 | Lastprüfung läuft | **Last je Sportart:** Steigerungsgrenze je Sportart (nach einer Verletzung der Weg zurück, R-162), Distanzen nie über Sportarten addiert; zuerst Umfang kürzen, dann Dichte, zuletzt Intensität; ein geplanter grosser Tag bei guter Erholung ist ein Hinweis, keine Kürzung | 5.4 |
| R-129 | Morgenwerte werden beurteilt | **Langzeit-Basis:** bester 4-Wochen-Schnitt der letzten 6 Monate als zweiter Bezug; 4 Schläge Ruhepuls darüber oder 10 % HRV darunter → einmal melden und nachfragen | 5.2 |
| R-130 | Eingabe passt nicht zu den Messwerten | **Eingaben prüfen:** zuerst bestätigen lassen, bis dahin ohne Wirkung auf die Lastprüfung; Kennzahlen aus dem Puls nur bei geprüfter Messung | 5.3 |
| R-131 | Etwas soll dauerhaft gemerkt werden | **Gedächtnis:** Art, Urheber, «ersetzt», «gültig bis»; je Thema ein gültiger Stand; was der Plan beachten muss, ist ein Feld und kein Text | 0.8 |
| R-132 | Eine erledigte Einheit trifft ein | **Eine Auswertung pro Einheit:** erst, wenn alle Quellen gemeldet haben oder eine Weile nichts mehr kam; Soll-Ist auf Runden; an Doppeltagen Zuordnung über Sportart und Tageszeit | 5.12 |
| R-133 | Aussage über den Athleten | **Aussagen-Schutz:** Zahlen nur aus dem gerechneten Datensatz; «das hast du festgelegt» nur mit dem Athleten als Urheber; ein Ziel wird aus dem Test mit Spanne beurteilt, nie aus einer Einheit; in den 14 Tagen vor einem Wettkampf keine ungefragte Abwertung des Ziels, stattdessen eine Renneinteilung mit Spanne (7.3); Aussagen zum Gewicht nur in Richtung des erklärten Ziels; nennt der Coach selbst eine Schwelle falsch, gilt sie als unplausibel (R-126) | 7.3, 10.3.2 |
| R-134 | Ziel angelegt oder Test ausgewertet | **Zielleiter:** für jedes Ziel, mit oder ohne Datum: Standort aus Test oder Schätzung, Abstand, Zwischenstufen, erwartete Spanne je Testzyklus (R-91); ein grosser Abstand wird einmal offen angesprochen, mit Stufen; danach einmal pro Woche eine Zeile zum Beitrag der Woche | 3.2, 10.3 |
| R-135 | Einheit geht auf die Uhr | **Uhr-Export:** Schritte aus der Planstruktur, nach dem Senden zurücklesen, erst bei Übereinstimmung bestätigen, alte Einträge entfernen | 0.6 |
| R-136 | Jeder Text an den Athleten | **Ausgabe:** Filter für Werkzeug-Befehle und Feldnamen, gespeicherte Vorlieben, wiederkehrende Hinweise höchstens einmal pro Woche | 0.4 |
| R-137 | Jeder Modellaufruf | **Budget:** Eingabe je Aufruf-Art begrenzt, kein Aufruf über 100'000 Token; Kostengrenze je Athlet und Monat, ab 80 % ein Ausweichmodell im Chat, Plan und Sicherheit unverändert | 0.8 |
| R-138 | Jeder Aufruf im Gespräch | **Gesprächsfaden:** direkt vor der Nachricht des Athleten stehen die letzte Nachricht des Coachs im Wortlaut, die offene Frage mit ihrem Feld, das offene Angebot mit seiner Aktion, die Fragen der letzten 48 Stunden und offene Zusagen; kurze Antworten beziehen sich darauf, bei unklarem Bezug fragt der Coach nach | 0.8 |
| R-139 | Kurze Antwort ohne Modell («👍») | **Sofort-Antwort:** nur, wenn weder Frage noch Angebot offen ist; ein «Ja» auf ein Angebot führt die hinterlegte Aktion aus | 0.8 |
| R-140 | Automatische Nachricht ist fällig | **Keine Kollision, eine Frage:** zuerst die Antwort auf den Athleten, dann die automatische Nachricht; eine Nachricht, deren Antwort in einen Zustand geschrieben wird, stellt genau eine Frage | 0.4 |
| R-141 | Mehrere Schreiber an denselben Athleten | **Ein Coach:** alle Schreiber lesen denselben Zustand und denselben Verlauf; ein Modell je Gespräch und Tag | 0.4 |
| R-142 | Urteil über die Erholung | **Ein Erholungsstand:** nur der eigene, gerechnete Stand zählt; Werte der Uhr nur auf Frage und gekennzeichnet | 5.2 |
| R-143 | Morgenbericht | **Nur mit vollständiger Nacht:** sonst kein Urteil über die Erholung und keine Planänderung; kommt die Nacht später, einmal nachliefern | 5.8 |
| R-144 | Der Coach sagt etwas zu | **Zusage als Datensatz:** Art, Inhalt, Auslöser, gültig bis, Urheber; eine Planregel daraus ist eine Vorgabe nach R-120 | 0.8 |
| R-145 | Aussage über Plan oder Uhr | **Gelesener Zustand:** «steht im Plan», «ist auf der Uhr» nur nach einem Lesen im selben Schritt; warum etwas früher so war, nur aus dem Änderungsprotokoll | 0.8 |
| R-146 | Ein Zustandswert wird geschrieben | **Nur Genanntes:** Zahl oder Antwortknopf des Athleten für genau dieses Feld, mit Quelle und Urheber; sonst nachfragen | 5.3 |
| R-147 | Anstrengung kommt vom Gerät | **Skala prüfen:** Zehnerschritte umrechnen (10 = Stufe 1); höchste Anstrengung bei ruhigem Puls zuerst bestätigen | 5.3 |
| R-148 | Der Athlet bittet um eine Änderung | **Umfang:** nur die genannten Einheiten und Felder; Folgeänderungen an anderen Tagen nur nach einem Ja | 0.8 |
| R-149 | Jede Einheit mit Zielwert | **Eine führende Vorgabe:** weitere Angaben sind Kontrolle; gemessen wird an der führenden | 9.2 |
| R-150 | Vorgabe oder Urteil zu einer Grösse | **Nur Prüfbares:** nur Grössen, die beim Athleten ankommen; sonst ein Gefühlshinweis ohne Wertung | 9.2 |
| R-151 | Frage oder Hinweis wiederholt sich | **Bremse:** dieselbe Frage höchstens einmal am Tag, nach zwei Tagen ohne Antwort ruht sie; derselbe Hinweis höchstens einmal pro Woche | 0.4 |
| R-152 | Gefühl und Messwert widersprechen sich | **Ton:** eine Frage statt eines Vorwurfs; eine Frage des Athleten ist keine Forderung | 0.4 |
| R-153 | Zahlen in Nachrichten | **Datenhygiene:** Kilometer nie über Sportarten addieren, Temperatur nur vom Wetterdienst, Zählungen («Tage in Folge») und Angaben zu vergangenen Einheiten nur aus dem Datensatz, leere Aufzeichnungen und ein erneuter Import lösen keine Nachricht aus | 0.8 |
| R-154 | Gespeicherte Nachrichten und Ausfälle | **Sauberer Verlauf:** interne Hinweise nie in der Nachricht des Athleten, Ausfalltext ohne Technik, verdorbener Text wird neu erzeugt | 0.8 |
| R-158 | Unter der Woche fällt etwas aus oder kommt dazu | **Umplanung statt Neuaufbau:** angepasst wird nur die betroffene Woche und darin nur, was sich ändern muss; eine harte Einheit ohne Platz verfällt | 0.8 |
| R-159 | Ein Gerät fehlt, oder der Athlet ist unterwegs | **Feste Regel mit Ende:** bis dahin steht diese Sportart nicht im Plan; beim Rad fragt der Coach am letzten Tag nach | 0.8 |

---

## 1. Kern-Periodisierungsmodell: 3:1 Mesozyklus (1 HIT-Blockwoche / 3 LIT-Fokus-Wochen)

**Grundmodell nach Sportart (Übernahme aus dem Delta vom 14.11.2026, geht dem Rest dieses Abschnitts vor):** Das Blockmodell unten stammt aus Studien mit trainierten Radfahrern (Rønnestad 2012/2014); die Norweger-Methode ist dagegen ein kontinuierliches Laufmodell. Läufer bekamen mit dem Blockmodell in drei von vier Wochen nur einen Qualitätsreiz. Seither gilt je Sportart:

| Sportart | Grundmodell | Der 4-Wochen-Rhythmus regelt |
|---|---|---|
| Laufen, Triathlon, Langlauf | Kontinuierlich: Qualitätsreize jede Woche nach Wochenstunden (Katalog 1.1), Schwellenformat rotiert von Woche zu Woche (1.2), VO2max-Erhalt (1.3) | Umfang, Entlastung und Test – nicht die Intensität |
| Rad, MTB | Kontinuierlich wie Laufen. Als Option eine **Blockphase** von 4–12 Wochen in der spezifischen Vorbereitung bzw. vor dem Saisonhöhepunkt: nur mit Zustimmung des Athleten, mit vereinbartem Ende, dann gilt dort das Blockmodell unten | wie Laufen; in der Blockphase Blockwoche und LIT-Wochen, die erste Woche der Phase ist die Blockwoche |
| Hyrox, MX, Fussball, Fitness | Blockmodell wie unten (MX 16.4, Hyrox 16.5) | Blockwoche und LIT-Wochen wie bisher |

Was unten über die Blockwoche und über «LIT-Wochen mit 1 HIT-/Schwelleneinheit» steht, gilt nur noch für das Blockmodell. **Evidenzgrad:** B/C – Norweger-Methode aus Praxis und beschreibenden Studien (Kelemen 2023, Casado 2023), keine grossen RCTs; Blockmodell A/B für trainierte Radfahrer, Übertragung auf andere Gruppen unklar.

**Revidiert gegenüber der ursprünglichen 2:1-Annahme** – die tatsächlich validierte Struktur (Rønnestad, Hansen & Ellefsen 2012/2014) ist ein **3:1-Verhältnis**, nicht 2:1, und arbeitet nicht mit einer Nulldosis an Intensität in den Basis-Wochen.

**Prinzip:** Eine konzentrierte Woche mit 5 HIT-Einheiten, gefolgt von drei Wochen mit LIT-Fokus und **hohem Volumen, aber weiterhin 1 HIT-/Schwelleneinheit pro Woche** – kein vollständiger Intensitätsentzug.

**Wissenschaftliche Verankerung:**
- **Block-Periodisierung nach Rønnestad et al. (2012, 2014):** Original-Protokoll bei trainierten Radfahrern: 1 Woche mit 5 HIT-Sessions, danach 3 Wochen LIT-Fokus mit je 1 HIT-Session/Woche. Ergebnis: größere Zuwächse bei VO2max, Wmax und Leistung an der Laktatschwelle als bei traditioneller, gleichmäßiger Verteilung.
- **Wichtige Einschränkung:** Evidenz stammt aus 4–12-wöchigen Interventionen bei **bereits gut trainierten** Athleten (VO2max ~58–63 ml/kg/min). Für Einsteiger, Dauerbetrieb über viele Zyklen oder andere Sportarten ist sie nicht direkt übertragbar. Eine Frontiers-Studie (2022) fand über 12 Wochen zudem **keinen** signifikanten Unterschied zu traditioneller Periodisierung – die Literatur ist nicht einheitlich.
- **Superkompensation/Erholungsfenster:** HIT-Reize brauchen 48–72h Erholung zur vollen Adaptation; die LIT-Wochen davor/danach senken die Ermüdung, sodass die Blockwoche mit höherer Qualität gefahren werden kann.
- **80/20-Prinzip (Seiler):** Bleibt über den gesamten Mesozyklus (4 Wochen) als *Durchschnittsverteilung* erhalten.
- **Bakken Double-Threshold (2022/2025) – bewusst getrennt vom Block-Modell:** Das Double-Threshold-Prinzip ist ein **kontinuierliches, ganzjähriges** Modell (2–4 Schwelleneinheiten/Woche das ganze Jahr), kein Block-Ansatz. Beide Konzepte sind methodisch unterschiedliche Philosophien – wir verwenden Double-Threshold als **Format** der HIT-Einheiten (submaximal, lactatgesteuert), nicht als Begründung für eine Block-Woche alle paar Wochen.

**Struktur eines Zyklus:**

| Woche | Fokus | Volumen | Intensitätsanteil | Ziel |
|---|---|---|---|---|
| 1 | HIT-Block | 70–80 % | ~40–50 % Zone 1–2, Rest Schwelle/VO2max (bis 5 Einheiten) | Reizsetzung |
| 2 | LIT | 100 % (Referenz) | ~85–90 % Zone 1–2, **1 HIT-/Schwelleneinheit** | Aerobe Basis, Ermüdungsabbau |
| 3 | LIT | 100–110 % | ~85–90 % Zone 1–2, **1 HIT-/Schwelleneinheit** | Volumensteigerung, Ökonomie |
| 4 | LIT+ | 100–110 % | ~85–90 % Zone 1–2, **1 HIT-/Schwelleneinheit** | Konsolidierung vor nächstem Block |

Nach 2–3 Zyklen (8–12 Wochen, primär für Elite mit vollem Laktat-Stufentest relevant – siehe Level-Differenzierung in 3.2): **Test- und Deload-Woche** (Issurin: geplante Entlastung zur Superkompensation vor Retest). **Magnitude (Präzisierung):** Gesamtvolumen um **~30–35 %** gegenüber der letzten Aufbauwoche reduzieren – nicht als pauschale Kürzung über alle Disziplinen gleich, sondern **differenziert nach muskuloskelettaler Last** (siehe 15.4): Laufanteil stärker kürzen als Rad/Rudern/Schwimmen bei gleicher Zone, da Letztere die Beine ohnehin schon schonen und der Deload-Grund meist Ermüdung/Erholung, nicht spezifisch muskuloskelettale Überlastung ist. Auslöser für vorgezogene/verlängerte Deload-Woche: siehe 10.3.1 (CTL-Delta gegen Zieltrajektorie). Amateur/Einsteiger folgen einer eigenen, leichteren Testfrequenz ohne zwingende Kopplung an diese volle Deload-Woche (Details 3.2).

**Anwendung nach Sportart und Trainingsstand (Übernahme 14.11.2026):**
- **Blockmodell (Hyrox, MX, Fussball, Fitness), mit Trainingserfahrung:** 3:1 wie oben, HIT-Format nach Double-Threshold-Logik (submaximal, mehrfach pro Woche in der Blockwoche).
- **Kontinuierliches Modell (Laufen, Triathlon, Langlauf, Rad, MTB), mit Trainingserfahrung:** Qualitätsreize jede Woche nach dem Katalog in 1.1, keine Blockwoche.
- **Blockphase für Rad und MTB (Option, Übernahme 14.11.2026):** Der Coach schlägt sie in der spezifischen Vorbereitung oder vor dem Saisonhöhepunkt vor; sie gilt erst mit dem Ja des Athleten und dauert 4–12 Wochen (ein bis drei Zyklen, wie die Interventionen bei Rønnestad). Ihr Zyklus zählt ab ihrem Beginn: die erste Woche ist die Blockwoche, danach drei LIT-Wochen. Sie beginnt nie mit der Test- und Deload-Woche. In der Blockwoche gilt der Abstand harter Tage nicht (für Masters die reduzierte Fassung, 1.3), der Katalog nach Wochenstunden ruht während der Phase. Danach wieder kontinuierlich.
- **Einsteiger:** Kein Block-Zyklus – daher lineare Progression (Abschnitt 3, Progressionsregeln) statt 3:1-Rhythmus, da für diese Gruppe keine Evidenz zur Block-Periodisierung vorliegt; von Beginn an Steigerungen und alle 2–3 Wochen eine moderate Tempoeinheit (11.4).

### 1.1 Volumenabhängige Intensitätsverteilung (neu – Korrektur/Verfeinerung des starren 80/20)

**Herleitung:** Seilers 80/20 wurde an **Hochvolumen-Elitepopulationen** (15–25h+/Woche) beobachtet – kein universeller Fixwert. Wenn ein Athlet unabhängig vom Gesamtvolumen eine **fixe Mindestanzahl** qualitativ hochwertiger Reize braucht (siehe Pyramidal-Modell, Stöggl & Sperlich, bereits als Quelle im Framework), wird dieser fixe Anteil bei sinkendem Gesamtvolumen automatisch zu einem größeren Prozentsatz – mathematisch zwingend, zusätzlich gestützt durch die Minimum-Effective-Dose-Forschung zu niedrig-volumigem Training.

| Wochenvolumen | Verhältnis LIT:HIT (Richtwert) | Einordnung |
|---|---|---|
| >8–10h | 80:20 (klassisch polarisiert) | Nahe an der Ursprungsevidenz (Seiler) |
| 6–8h | ~75:25 | Leichte Verschiebung, noch im validierten Bereich |
| 4–6h | ~70:30 | Deckt sich mit dem etablierten Pyramidal-Modell (70-20-10) |
| <4h | **Floor bei ca. 65:35 – nicht weiter absenken** | Unterhalb dieser Schwelle fehlt Evidenz; Gefahr des schwellenlastigen Musters, das in derselben Quelle (Stöggl & Sperlich) nachweislich **schlechter** abschnitt als polarisiert |

**Praktische Umsetzung – Mindestanzahl statt Prozentrechnung (Reiz-Mindestkatalog, Übernahme 14.11.2026):** Statt die Prozentzahl direkt vorzugeben, wird die **Mindestanzahl qualitativ unterschiedlicher Reize/Woche** nach Wochenstunden gesteuert. Alle mit Trainingserfahrung brauchen dieselben Reizarten (Schwelle, VO2max, neuromuskulär, spezifisch); die Zahl folgt dem Volumen, nicht einem Level:

| Wochenstunden (Ausdauer) | Qualitätsreize/Woche | Zusammensetzung (Rotation über 2 Wochen) | Zusätzlich |
|---|---|---|---|
| unter 6 h | 2 | 1× Schwelle + 1× VO2max oder wettkampfspezifisch im Wechsel | Steigerungen/Antritte in einer Grundlageneinheit |
| 6–10 h | 2–3 | 1–2× Schwelle (Format-Rotation 1.2) + 1× VO2max/spezifisch | dazu alle 2 Wochen eine lange Einheit mit Belastungsblöcken in der zweiten Hälfte |
| über 10 h | 3 (+1) | 2× Schwelle + 1× VO2max/spezifisch; ein Double-Threshold-Tag (zwei Schwelleneinheiten am selben Tag) nur mit ≥ 3 Jahren Trainingsalter und sicherer Steuerung (Laktat oder bewährte Zonen) | wie oben |

Die Zahlen sind **Untergrenzen**; nach oben begrenzen Erholung (5.2), der Abstand harter Tage (48 h, Masters 72 h) und das Gesamt-Kontingent (4.1). Masters und niedrige Erholungsfähigkeit: höchstens 2 harte Tage, ein dritter Reiz nur als kurzer Sub-Schwellen-Block (90–95 % LT2, ≤ 20 Min Arbeitszeit) in einer lockeren Einheit – er zählt nicht als harter Tag. Ohne bekannte Wochenstunden gilt die kleinste Zeile. Rückkehr nach Pause oder Beschwerde (Abschnitt 11, R-07) geht vor, Einsteiger behalten die lineare Progression. Die Prozentverteilung in der Tabelle oben ist die **Konsequenz** dieser Mindestanzahl bei sinkendem Volumen, nicht ein separat vorgegebener Zielwert.

**Messhinweis (verhindert Fehlinterpretation von Zonen-Reports):** In **Zeit-in-Zone** gemessen liegt der harte Anteil real deutlich unter den Tabellenwerten – bei 8–9h und 2 Reizen à 15–25min echter Arbeitszeit sind ~8–12 % Zeit über der Schwelle normal und korrekt. Die Tabellen-Prozente beschreiben die **Session-/Slot-Verteilung** (inkl. Ein-/Auslaufen und Pausen der Qualitätseinheiten), nie wörtliche Minuten im Zielband. Ein Athleten-Report "nur X % in Z4/Z5" wird deshalb gegen **Reiz-Anzahl und Mindestdosis** geprüft (4.2/R-84 Punkt 4), nicht gegen die Tabellen-Prozente – 0 % über Wochen ist dagegen ein echter Befund (R-86-Guard, 11.4).

**Wichtige Einschränkung:** Gilt **nur nach Aufbau eines aeroben Fundaments** – deckt sich mit der bestehenden Einsteiger-Ausnahme oben (kein Block-Zyklus, keine Intensitäts-Feinsteuerung dieser Art für Einsteiger, R-03). **Status: Heuristik, keine validierte Formel** – analog zu anderen dünn belegten Feinsteuerungen in diesem Framework (z. B. MX-Belastungsberechnung, 16.4.3), mit Kalibrierungsbedarf anhand echter Athletendaten.

### 1.2 Variation innerhalb der Schwellenarbeit (Blockrotation, Intensitätsband, Pausenlänge)

**Bisherige Lücke:** Das Framework definierte bisher, *dass* und *wie oft* Schwellenarbeit stattfindet, aber nicht, dass sich das **Format der Schwellenarbeit selbst über aufeinanderfolgende Zyklen abwechseln sollte** – ein Risiko für Monotonie/Plateau-Effekte und eine verpasste Chance, unterschiedliche physiologische Teilaspekte gezielt anzusprechen.

**Drei Rotationsachsen, die bewusst variiert werden sollten:**

| Achse | Varianten | Zweck |
|---|---|---|
| **Intervall-Format über Zyklen rotieren** | (a) Bakken-Style kurze Intervalle (z. B. 5×6min @ LT2, 1min Pause) · (b) Längere Sub-Schwellen-Intervalle (2–3×12–15min @ 90–95 % LT2, 2–3min Pause) · (c) Über-Schwellen-Mikrointervalle (z. B. 8–10×3min leicht über LT2, 1min Pause, oder 30/30-Format) | (a) hochfrequenter submaximaler Reiz · (b) aerobe Kapazität/Durability · (c) Toleranz gegenüber schwankender Intensität – relevant für hügeliges Terrain/Renn-Surges (Anknüpfung 7.3 GAP) |
| **Intensitätsband innerhalb "Schwelle" variieren** | Nicht jede Schwelleneinheit exakt auf LT2 – bewusst zwischen leicht sub-schwellig (~90–95 %), an der Schwelle (100 %) und leicht supra-schwellig (105–110 %) wechseln | Unterschiedliche Anpassungen (Laktat-Produktion vs. -Clearance), verhindert Gewöhnungseffekt |
| **Pausenlänge als eigener Steuerhebel** | Kurze Pausen (1–2min, HF/Laktat bleibt erhöht) vs. lange Pausen (3–5min, vollständigere Erholung ermöglicht härtere/längere Wiederholungen) | Kurze Pausen trainieren Steady-State-Toleranz bei erhöhter Belastung, lange Pausen ermöglichen höhere Einzelreiz-Qualität – beides hat unterschiedlichen Trainingswert |

**Engine-Regel:** Von Woche zu Woche (kontinuierliches Modell) bzw. von Blockwoche zu Blockwoche (Blockmodell, Abschnitt 1) wird das Schwellen-Format **nicht identisch wiederholt** – die Engine rotiert zwischen den drei Format-Varianten (a/b/c oben) und variiert Intensitätsband/Pausenlänge zyklusübergreifend, statt jedes Mal dasselbe Intervall-Schema mit nur leicht gestiegenen Zielwerten auszugeben. Das gilt für Elite/Amateur mit etablierter Schwellenarbeit – bei Einsteigern (kein Double-Threshold-Format, siehe oben) nicht relevant.

### 1.3 Masters-Modifier (≥ ~45 Jahre) für die Ausdauersteuerung (neu)

**Was sich mit dem Alter ändert – und was nicht:** Die volumenabhängige Verteilung (1.1) bleibt unverändert gültig; das Alter kippt nicht die Verteilung, sondern zwei andere Stellgrößen. Erstens: VO2max verfällt ab ~40 deutlich schneller als die Schwellenleistung (~1 %/Jahr ohne gezielten Gegenreiz) – Intensität ist das wirksamste Gegenmittel, und der Verfall ist bei Masters-Athleten, die Intensität beibehalten, deutlich abgeschwächt (Tanaka & Seals 2008). Zweitens: Die Erholungskinetik verlangsamt sich, v. a. nach muskulär schädigender/intensiver Belastung (Borges et al. 2016 – Richtung gut belegt, konkrete Prozentzahlen wie "30–40 % langsamer" sind nicht literaturfest).

**Vier konkrete Anpassungen (Engine-Regel R-83):**
1. **VO2max phasenabhängig – Entwicklung vs. Erhalt (präzisiert):** Eine fixe Frequenz greift zu kurz, weil Steigern und Halten unterschiedliche Dosen brauchen:
   - **Entwicklungsblock** (wenn VO2max der Limiter ist – z. B. fallender VO2max-Trend (5.13), Limiter-Befund oder Vorbereitungsphase): 3–6 Wochen, in denen die 1–2 harten Tage der Woche (Ceiling aus Punkt 2 bleibt unangetastet) **VO2max-Formate** sind (4.2 (a)–(d) rotierend), Schwellenarbeit solange nur auf Erhalt. Das entspricht den Interventionsprotokollen, die VO2max-Verbesserungen auch bei Älteren zeigen (HIIT-Meta-Analysen: typischerweise 2–3 Einheiten/Woche über Wochenblöcke) – ein Reiz alle 2–3 Wochen *steigert* kein VO2max, er verlangsamt nur den Verfall.
   - **Erhaltungsmodus** (Standard zwischen Blöcken): mind. **alle 1–2 Wochen** ein echter VO2max-Reiz in der Rotation (1.2/R-52) – nie monatelang ausschließlich Sub-Schwellen-Formate, auch wenn diese sich "machbarer" anfühlen. Erhalt hängt an der wiederkehrenden Intensität, nicht an hoher Frequenz (Hickson-Studienreihe: VO2max bleibt bei auf 1/3 reduzierter Frequenz/Dauer erhalten, solange die Intensität bleibt – Evidenz von jüngeren Probanden, als Übertragung gekennzeichnet).
   - **Für alle mit Ausdauerkern (Übernahme 14.11.2026):** Erhaltungsmodus und Entwicklungsblock gelten seither für alle ausser Einsteigern, nicht nur für Masters – Hickson und die HIIT-Literatur sind altersunabhängig, und ohne Pflichtreiz verdrängt die Schwellenrotation (1.2) den VO2max-Reiz über Monate. Masters zusätzlich: bei 2 harten Tagen pro Woche ist der Standard **wöchentlich 1× VO2max + 1× Schwelle**, bei nur 1 hartem Tag im Wechsel; gelenkschonende Formate bevorzugen.
   - **Warum nicht pauschal wöchentlich:** Bei nur 1–2 Qualitäts-Slots/Woche (R-51/R-83) würde ein permanenter wöchentlicher VO2max-Pflichtreiz die Schwellenarbeit dauerhaft verdrängen – und die trägt FTP-Entwicklung und Wettkampfspezifik (Double-Threshold-Kern, Abschnitt 1). Der Wechsel Entwicklungsblock ↔ Erhaltungsmodus liefert die Adaptationsdichte, ohne die Schwelle zu opfern.
2. **Längere Abstände zwischen harten Tagen:** ≥72h statt der generellen 48–72h; harte-Tage-Ceiling 1–2/Woche (präzisiert das bestehende "Masters konservativer" aus R-61).
3. **Blockwoche reduzieren (nur in Sportarten mit Blockwoche):** Die 5-HIT-Blockwoche (Abschnitt 1) stammt aus Studien mit jüngeren, trainierten Fahrern (Rønnestad 2012/2014) – für Masters ≥~50 oder bei Wochenvolumen <8h wird die Blockwoche auf **3 Qualitätseinheiten mit vollen Erholungsabständen** reduziert oder durch das verteilte Modell (1 Qualitätsreiz alle 2–3 Tage) ersetzt. **Status: Heuristik** – die Block-Evidenz für Masters fehlt schlicht, das ist eine Vorsichts-Übertragung, keine belegte Formel.
4. **Protein ans obere Ende (anabole Resistenz):** Alternde Muskulatur reagiert schwächer auf Protein-/Trainingsreize ("anabole Resistenz") – für eine maximale Muskelproteinsynthese brauchen Ältere ~0,40 g/kg Protein **pro Mahlzeit** statt ~0,25 g/kg bei Jüngeren (Moore et al. 2015; Breen & Phillips 2011). Konsequenz für die Engine: Bei Masters werden die bestehenden Proteinempfehlungen **fix am oberen Ende** ausgegeben – Post-Workout 0,4 g/kg (oberes Ende der 14.1-Spanne), Tagesziel am oberen Ende der 1,6–2,0 g/kg (14.3), verteilt auf 3–4 proteinhaltige Mahlzeiten statt einer großen Dosis. **Wichtig:** Das wirksamste Gegenmittel gegen anabole Resistenz bleibt Krafttraining (8.5–8.7, RF-15) – die Proteinanpassung ergänzt es, sie ersetzt es nicht. Keine neue Mechanik, nur Masters-Präzisierung bestehender Werte.

**Klarstellung zur Qualitäts-Zusammensetzung (gilt für alle, nicht nur Masters):** Der Qualitätsanteil aus 1.1 (bis 35 % am Floor) ist **nicht** 35 % Vollgas – er verteilt sich über die R-52-Formate, also auch Sub-Schwellen-/Sweet-Spot-Arbeit (Variante b, 90–95 % LT2). Die "Grauzone bewusst minimieren"-Regel (Abschnitt 2) meint unstrukturiertes Dahinfahren zwischen den Schwellen, nicht geplante Sub-Schwellen-Intervalle.

**Auslegung im Repo (Entscheid vom 24.10.2026):** Punkt 2 und Punkt 3 widersprechen sich in der Blockwoche (1–2 harte Tage gegen 3 bzw. bis zu 5 Qualitätseinheiten). Es gilt: In der **Blockwoche** gilt Punkt 3 – ab ~50 J. oder unter 8 h Wochenvolumen 3 Qualitätseinheiten mit ≥72h Abstand oder das verteilte Modell; mit 45–49 J. und ≥8 h die Blockwoche aus Abschnitt 1. In **allen übrigen Wochen** gilt Punkt 2: höchstens 2 harte Tage mit ≥72h Abstand. "Unter 8 h" betrifft Masters (R-83 gilt ab ~45). R-83 betrifft die Ausdauersteuerung: bei MX sind die Moto-Tage die Qualitätsreize (R-53, 16.4.4), bei Fussball die Vereinstermine (9.3) – dort gilt R-83 nicht.

---

## 2. Gemeinsames Zonenmodell (sportartübergreifend)

| Zone | Physiolog. Marker | Level-abhängige Steuerung |
|---|---|---|
| LIT (Zone 1–2) | < LT1, Laktat < 2 mmol | Elite: Laktat/Pace/Watt · Amateur: HF/Pace · Einsteiger: RPE/Talk-Test |
| Grauzone (Zone 3) | zwischen LT1–LT2 | bewusst minimieren (alle Level) |
| HIT (Zone 4–5) | ≥ LT2 bis VO2max | Elite: Laktat 2,5–4 mmol · Amateur: Pace/Power aus Test · Einsteiger: RPE 7–8/10 |

**Sportart-Ausnahme MX:** Dieses Zonenmodell gilt **nicht** für MX-Streckenzeit – dort existiert praktisch kein Z1/Z2 (Details und Belastungsberechnung: 16.4.1–16.4.3). Für die Rad-Grundlage-Anteile von MX-Athleten (16.4) gilt das Zonenmodell dagegen normal.

### 2.1 Trittfrequenz als zusätzlicher Zonenparameter

Zone-Vorgaben sollten nicht nur HF/Pace/Watt, sondern auch die Trittfrequenz umfassen – niedrige Kadenz bei gleicher Leistung erhöht die muskuläre (statt kardiovaskuläre) Belastung, was besonders in Z1/Z2 dem eigentlichen Trainingsziel widerspricht.

| Sportart | Z1/Z2-Zielkadenz | Begründung |
|---|---|---|
| Radsport/MTB | 85–95 U/min | Verlagert Belastung von Muskulatur auf Herz-Kreislauf-System – typische Empfehlung für Grundlagenfahrten |
| Laufen | 85–90 Schritte/min pro Fuß (≈170–180 Schritte/min gesamt) | Assoziiert mit geringerer Stoßbelastung/Verletzungsrisiko (kürzere Bodenkontaktzeit, geringere Überschritt-Länge) |

**Engine-Regel:** Kadenz-Zielband als Teil der Session-Vorgabe ausgeben (z. B. "Z2, 85–95 U/min"), nicht nur HF/Pace/Watt – und bei der Execution-Auswertung (5.7) mit berücksichtigen.

---

## 3. Messbarkeit – KPI-Framework je Level

| Level | Testfrequenz | Primäre KPIs | Methode |
|---|---|---|---|
| Leistungssportler | alle 6–8 Wochen | Laktatkurve, VDOT/FTP, VO2max-Proxy | Stufentest, Feldtest |
| Amateur (berufstätig) | alle 4–6 Wochen | Pace/Power @ festem RPE, CTL/TSS-Trend (falls Wearable) | Feldtest, Trainingstagebuch |
| Einsteiger | alle 4 Wochen | Zeit über feste Distanz @ fixer HF, RPE-Konsistenz, Trainingsadhärenz | Standard-Testeinheit |

Jeder Fortschritt muss an mind. einer KPI sichtbar sein, bevor die nächste Progressionsstufe freigeschaltet wird (**doppelte Progression**: erst Volumen stabil, dann Intensität steigern).

**Progressionsregeln:**
- Max. +10 % Wochenvolumen zyklusübergreifend, ab dem Schnitt der letzten normalen Wochen (R-160)
- Intensität erst erhöhen, wenn Zielumfang 2 Zyklen stabil toleriert wurde
- Deload alle 3–4 Zyklen ist nicht optional, sondern Teil der Progression

**Bezug für die 10 % (R-160, Ergänzung von Fynn, 28.12.2026):** Das ist eine Ableitung aus der Praxis, keine Zahl aus einer einzelnen Studie. Wie schwach die 10 % selbst belegt sind, steht in 5.4.1.
- Gerechnet wird ab dem Schnitt der letzten normalen Wochen, nie ab der letzten Woche allein. Wer 10 Stunden gewohnt ist und krank auf 2 fällt, bräuchte sonst rund 17 Wochen zurück.
- Es zählen die normalen der letzten vier Kalenderwochen. Sind es weniger als drei, kommen die nächsten davor dazu, höchstens acht Wochen zurück. Gibt es auch dort keine drei, zählen die stärksten der übrigen mit.
- Nicht normal sind: krank und weniger trainiert als üblich, Ausfall (unter 60 % des Üblichen), Entlastung, Trainingslager, nichts aufgezeichnet. Mehr als zwei tiefe Wochen ohne Krankheit sind der neue Umfang und zählen alle.
- Nach einer Ausfallwoche bleibt die nächste beim Schnitt, gesteigert wird danach. Das entspricht einem Schritt zurück im Mesozyklus. Nach mehr als zwei schwachen Wochen am Stück kommt der Umfang in Schritten von 30 % des Schnitts zurück, beginnend bei mindestens 60 %.
- Die 60 % und die 30 % sind Startwerte ohne eigene Quelle in Abschnitt 18.

### 3.1 Strava-Segmente als Zwischen-Signal (sportartübergreifend – nicht als Ersatz für den Test)

**Korrektur zur bisherigen Doku:** In Abschnitt 4 war das Segment-Konzept nur beim Radsport sichtbar verankert – das ist eine Dokumentationslücke, kein inhaltlicher Unterschied. Strava-Segmente existieren technisch für **Rad, MTB und Lauf gleichermaßen** (auf Strava als "Segmente" für beide Aktivitätstypen geführt). Für **Triathlon** gilt das kombiniert: Rad- und Lauf-Segmente getrennt pro Teildisziplin, Schwimmsegmente sind auf Strava nicht sinnvoll erfasst (GPS unter Wasser unzuverlässig) – dort bleibt der Pool-Zeitmessung/CSS-Test die KPI-Quelle.

**Konzept:** Nutzer wählen 1–3 feste, für sie relevante Strava-Segmente aus, die bei jeder Befahrung/jedem Lauf automatisch als Fortschritts-Datenpunkt erfasst werden – ähnlich wie Garmins kontinuierlicher VO2max-Trend (5.6) zwischen den formalen Tests.

**Einschätzung:** Sinnvolle Ergänzung, aber mit Einschränkungen, die wir in der App klar kommunizieren sollten:

| Aspekt | Bewertung |
|---|---|
| Motivation/Alltagstauglichkeit | Hoch – kein separater Test nötig, Fortschritt "passiert nebenbei" |
| Ökologische Validität | Hoch – reale Bedingungen statt Labor/Rolle |
| Zuverlässigkeit | Eingeschränkt – Wind, Verkehr, Gruppenfahrten/Windschatten (v. a. Rad, flach), Untergrund, Temperatur verfälschen den Vergleich |
| Eignung nach Segment-Typ | Anstiege sind deutlich zuverlässiger als Flach-/Windschatten-Segmente, da gradient-dominiert und weniger windabhängig |

**Empfehlung für die Umsetzung:**
- **Anstiegs-Segmente bevorzugen** (Rad/MTB/Lauf) – geringere externe Störfaktoren als Flachsegmente.
- Segment-Zeiten als **Trendlinie über mehrere Wiederholungen**, nicht als Einzelvergleich zweier Fahrten, werten.
- Die **offiziellen KPI-Tests aus der Tabelle oben bleiben die primäre Progressions-Freigabe** – Segmente sind ergänzendes Signal, kein Ersatz für den kontrollierten Test.
- Wo verfügbar, Wetter-/Winddaten mit erfassen, um Ausreißer zu erklären statt fälschlich als Formverlust zu werten.

### 3.2 Test-Befehl nach Zyklusende – ja, das gehört fest in die Engine

**Zur Frage nach "Tom Flaksis":** Diesen Namen/dieses Protokoll kann ich nicht verifizieren – vermutlich eine Verwechslung oder ein sehr regionaler/wenig dokumentierter Begriff. Ich beschreibe stattdessen, was aktuell als methodisch modern und evidenzbasiert gilt; falls ihr eine konkrete Quelle im Kopf habt, gerne nachreichen, dann prüfe ich das gezielt.

**Ja, ein Test-Befehl gehört fest an das Zyklusende** (Anknüpfung an Abschnitt 1 "Test- und Deload-Woche" nach 2–3 Zyklen sowie Abschnitt 3 KPI-Testfrequenz) – aktuell war das in der Doku als Konzept vorhanden, aber nicht als konkreter, sportartspezifischer Testbefehl spezifiziert. Das holen wir hier nach:

| Sportart | Moderner Testansatz | Warum |
|---|---|---|
| Laufen (Elite/Amateur mit Laktatmessgerät) | **Submaximaler 4–5-Stufen-Laktat-Stufentest** (steigende Pace, je 4–5min pro Stufe, Kapillarblut) statt einem einzigen Erschöpfungstest | Liefert direkt LT1/LT2 statt nur einen einzelnen Schwellenwert, geringere Ermüdung als All-out-Test, direkt kompatibel mit unserem lactatgesteuerten Double-Threshold-Format (Abschnitt 1). Portable Laktatmessgeräte sind mittlerweile erschwinglich genug für den Alltagseinsatz außerhalb des Labors. |
| Laufen (ohne Laktatgerät) | **Primär: 30-min-Zeitfahren, Auswertung nur letzte 20 Minuten** (Durchschnittspace/-HF) – schließt die "nicht eingeschwungene" Anfangsphase aus. **Alternative: reiner 20-min-Test** (gesamte Dauer gewertet), dann **Schwellentempo = Testtempo ÷ 0,95** (rund 5 % langsamer; Kontrolle nach Daniels: 5-km-Renntempo + 15–19 s/km) und **Schwellenpuls ≈ 98 % des Durchschnittspulses**. Ein voll gelaufener 20-min-Test entspricht etwa dem 5-km-Renntempo; die frühere Regel (~98 % auch auf das Tempo) setzte die Schwelle rund 8–10 s/km zu schnell *(Korrektur 22.12.2026)*. Nach jeder Neuberechnung prüfen: Der erste Schwellenlauf muss mit RPE 6–7 durchlaufbar sein, sonst Schwelle um 2–3 % zurücknehmen (R-126). Beide Varianten: **10min Einlaufen + 3–4× 20–30 Sek. Steigerungsläufe** unmittelbar davor, um Nervensystem/Kreislauf vollständig zu aktivieren, bevor der Test beginnt | Zugänglich ohne Zusatzequipment, ausreichend präzise für Trainingssteuerung; 30min-Variante methodisch sauberer, 20min-Variante zeitsparender bei vertretbarem Genauigkeitsverlust |
| Radsport | **Rampentest** (stufenweise Steigerung bis Abbruch, z. B. Zwift-/Ramp-Test-Format), 10min Einlaufen davor – bei Elite ergänzt um Laktat-Stufentest analog Laufen. Falls stattdessen ein 20-min-Test gefahren wird: **95 % der Durchschnittsleistung** als FTP ansetzen (etablierter Korrekturfaktor), nicht den Rohwert | Zeiteffizienter, psychologisch leichter durchzuhalten als Dauerbelastungstest, weniger pacing-abhängig |
| MTB | Wie Radsport, zusätzlich Segment-Trend (3.1) zwischen den Tests | Reiner Rampentest bildet Renn-Gelände nicht ab, daher Segment-Ergänzung sinnvoller als bei der Straße |
| Triathlon | Alle drei Disziplinen getrennt testen, nicht kombiniert – Schwimmen via CSS-Test (Critical Swim Speed, 2×400m oder 2×200m Zeitfahren) | Disziplinen haben unabhängige limitierende Faktoren, ein kombinierter Test verwässert die Aussagekraft |

**Engine-Regel:** Nach jeder Test-/Deload-Woche (Abschnitt 1) wird der passende Test **automatisch als Pflicht-Session eingeplant**, keine optionale Empfehlung. Die Zonen (Abschnitt 2) werden direkt aus dem Testergebnis neu berechnet und ab der Folgewoche angewendet – das schließt den Kreis zwischen Test und Trainingssteuerung, die bisher nur konzeptionell, nicht als expliziter Befehl in der Doku stand. Die proaktive Ankündigung dieser Pflicht-Session an den Athleten erfolgt über den in 5.10 hinterlegten Kommunikationstext ("Test fällig") – beides gehört zusammen: 3.2 ist die Planungsregel, 5.10 der Kommunikationstext dazu.

**Korrektur – Inkonsistenz zwischen 1/3.2 und der Testfrequenz-Tabelle (Abschnitt 3) behoben:** Die generische "alle 2–3 Zyklen"-Regel passte nicht zur level-differenzierten Testfrequenz aus Abschnitt 3 (Amateur: 4–6 Wochen ≈ 1 Zyklus, nicht 2–3). Grund: Test und volle Deload-Woche müssen nicht zwingend gekoppelt sein – nur der Laktat-Stufentest (Elite, mit Erholungsbedarf davor) profitiert von einer vollen Entlastungswoche, ein 20–30-Minuten-Feldtest (Amateur) nicht.

| Level | Testfrequenz | Kopplung an Deload-Woche |
|---|---|---|
| Elite | Alle 2 Zyklen (~8 Wochen), an die volle Deload-Woche (Abschnitt 1) gekoppelt | Ja – Laktat-Stufentest braucht die Erholung davor für valide Werte |
| Amateur | Alle 1–1,5 Zyklen (~4–6 Wochen) | **Nein** – 20–30-Min-Feldtest kann mitten im laufenden Zyklus eingeschoben werden, ersetzt an diesem Tag die reguläre Einheit, erfordert keine vorgezogene Deload-Woche |
| Einsteiger | Alle 4 Wochen, kalenderbasiert | Läuft ohnehin außerhalb des 3:1-Zyklus (R-03) – unabhängig von Deload-Logik |

---

## 4. Sport-Cocktails im 3:1-Modell

*Hinweis (Übernahme 14.11.2026): Für Laufen, Triathlon, Langlauf, Rad und MTB gibt es keine Level-Tabellen mehr – die Zahl der Qualitätsreize kommt aus dem Katalog in 1.1, die Inhalte aus 1.2 und 4.2 (Tabelle «Ausdauersportarten» unten). Die Tabellen für Hyrox, Fitness, Fussball und MX gelten weiter; dort enthalten die "LIT-Wochen" (2–4) weiterhin 1 HIT-/Schwelleneinheit, siehe Abschnitt 1. Für Einsteiger gilt kein Block-Zyklus, sondern lineare Progression – die HIT-Spalte ist entsprechend konservativer zu lesen.*

### 4.1 Mehrsport-Koordination (bisher fehlend – gilt für Triathlon, Hyrox, MX+Rad, Fußball+Kraft etc.)

**Bisherige Lücke bestätigt:** Die Tabellen unten definieren HIT/LIT **pro Sportart unabhängig** – für einen Athleten, der nur eine Sportart betreibt, reicht das. Für Mehrsport-Athleten fehlte bisher eine Koordinationsregel, die verhindert, dass mehrere Disziplinen in derselben Woche unkoordiniert gleichzeitig auf "HIT" stehen.

**Warum das ein eigenes Problem ist, nicht durch 16.4 gelöst:** 16.4 behandelt die **muskuloskelettale** Last (Rad schont die Beine gegenüber Laufen) – aber HIT-Reize belasten zusätzlich **systemisch** (zentrales Nervensystem, Hormonhaushalt, Glykogenspeicher, allgemeine Erholungskapazität), unabhängig davon, welche Muskelgruppen beteiligt sind. Radfahren in Schwelle/VO2max ist muskuloskelettal schonender als Laufen in derselben Zone – aber systemisch genauso fordernd. Deshalb kann "MX-Fahrtechnik intensiv + Rad-Schwelle in derselben Woche" trotz unterschiedlicher Muskelgruppen zu einer **systemischen** Überlastung führen, die unser bisheriges Framework nicht abfängt.

**Regel: Führende Disziplin pro Zyklus-Woche**

- In jeder 3:1-Zyklus-Woche (Abschnitt 1) trägt **standardmäßig nur eine Disziplin den HIT-/Schwelle-Reiz**, alle anderen bleiben in dieser Woche auf LIT/Erhaltungsdosis – nicht mehrere Disziplinen gleichzeitig auf voller Intensität.
- **Ausnahme Triathlon:** Hier ist "eine Disziplin führt" pro Woche zu starr, da alle drei Disziplinen im Wettkampf gleichzeitig gefordert sind – dort gilt stattdessen ein **wöchentliches Gesamt-Kontingent** an Schwellensessions über alle drei Disziplinen (siehe bestehende Tabelle: Amateur 3 Schwellensessions/Woche **verteilt**, nicht 3 pro Disziplin), das nicht durch zusätzliche Intensität in einer anderen Sportart überschritten wird.
- **Gesamt-Kontingent-Regel (für alle Mehrsport-Fälle):** Die Summe aller HIT-/Schwellensessions über sämtliche Disziplinen einer Woche darf die definierte Obergrenze (Ausdauersportarten: Katalog in 1.1; sonst Abschnitt 4, einzelne Tabellen) nicht überschreiten – Kraft-Sessions (Abschnitt 8) zählen dabei über ihre TSS-Näherung (R-20) mit in die Gesamtlast, nicht separat.

**Regel: MX hat Vorrang als Hauptsportart**

- Bei MX-Athleten mit ergänzendem Radtraining (16.4) hat **MX immer erste Priorität** auf die verfügbaren HIT-/Qualitäts-Slots und die Erholungskapazität der Woche – das Radtraining ist explizit **Ergänzung**, nicht gleichrangig. Konkret: Steht in einer Woche eine intensive Fahrtechnikeinheit an, wird das Rad in dieser Woche automatisch auf LIT/Erhaltungsdosis gesetzt, nie umgekehrt.
- Diese Priorität gilt **unabhängig vom Trainingszustand des Rad-Fitness-Niveaus** – auch wenn der Athlet radlich unterfordert wäre, bleibt MX die limitierende Größe für die Wochenplanung, weil es die Zielsportart ist.

**Regel: Limiter- vs. Stärken-Fokus bei Triathlon/Hyrox**

- **Etabliertes Prinzip aus der Multisport-Trainingspraxis ("Limiter"-Konzept):** Die **schwächste Disziplin/Bewegung begrenzt die Gesamtleistung** im Wettkampf (Triathlon: langsamste Teilzeit kostet unverhältnismäßig; Hyrox: die schwächste Station bremst den gesamten Lauf) – deshalb ist der Standard-Ansatz, **überproportional Volumen/Qualität in den Limiter zu stecken**, nicht in die ohnehin starke Disziplin.
- **Praktische Umsetzung:** Limiter wird über die KPI-Tests (Abschnitt 3) identifiziert – die Disziplin/Station mit der relativ (nicht absolut) schwächsten Leistung im Vergleich zu Normwerten/Zieltempo bekommt in der Wochenverteilung einen höheren Anteil der verfügbaren HIT-Slots aus der Gesamt-Kontingent-Regel oben.
- **Grenze dieses Prinzips:** Starke Disziplinen werden nicht vernachlässigt, sondern auf **Erhaltungsdosis** gehalten (mind. 1 Session/Woche, nie komplett gestrichen) – sonst baut die Stärke ab, während der Limiter aufgebaut wird, was den Nettoeffekt zunichtemacht.
- **Für die Engine:** Bei jedem KPI-Test (3.2) wird automatisch geprüft, welche Disziplin/Station relativ am weitesten hinter dem Zielniveau liegt, und die nächste Zyklus-Planung gewichtet die HIT-Slot-Verteilung entsprechend – nicht gleichmäßig über alle Disziplinen, sondern limiter-gewichtet.

### 4.2 Session-Varianten-Bibliothek Rad/Lauf (Variabilität innerhalb des Plan-Slots, neu)

**Zweck und Grenze:** MX (16.4.7) und Hyrox (16.5.3/16.5.4) haben benannte Session-Bibliotheken – Rad/Lauf hatte bisher nur die Schwellen-Rotation (1.2). Diese Bibliothek füllt die Lücke, mit einem harten Prinzip: **Das Framework bestimmt den Slot (Zone, Dauer, Zweck – aus 3:1/R-01, R-51, 1.3), die Bibliothek bestimmt nur die Ausgestaltung innerhalb des Slots.** Eine Variante darf nie das physiologische Ziel des Slots verändern – Variabilität ist hier Adhärenz-/Monotonie-Werkzeug (Foster 1998: hohe Trainingsmonotonie erhöht in Kombination mit Last das Krankheits-/Overreaching-Risiko), kein Leistungsversprechen. Ausnahme: Bei den VO2max-Varianten (b) und (c) unten gibt es echte Evidenz für **bessere** Wirkung als das klassische Format – dort ist Variation mehr als Kosmetik.

**LIT-Slot-Varianten (Z1/Z2 – der größte Stundenblock, dort trifft Monotonie am härtesten). Alle physiologisch gleichwertig, Evidenz C/D:**

| Variante | Rad | Lauf |
|---|---|---|
| V1 Klassisch gleichmäßig | Steady Z1/Z2 | Steady Z1/Z2 |
| V2 Kadenz-Blöcke (2.1) | 4–6×5min @ 95–105 U/min, Rest frei | Kadenzfokus-Abschnitte 170–180 Schritte/min |
| V3 Neuromuskulärer Abschluss | 4–6×15–20s lockere Antritte am Ende (keine Sprints ans Limit) | 4–6 Steigerungsläufe/Strides am Ende |
| V4 Fahrtspiel im Z2-Deckel | Terrain-geführtes Spiel, HF-Deckel Z2 bleibt (5.7.1-Toleranz) | Lockeres Fartlek, Z2-Deckel bleibt |
| V5 Negative Split | 2. Hälfte oberes Z2-Band, 1. Hälfte unteres | identisch |

**VO2max-Slot-Varianten (ergänzt die Schwellen-Rotation 1.2 um den Über-Schwellen-Slot):**

| Variante | Format | Evidenz |
|---|---|---|
| (a) Klassisch | 4–5×4–5min @ ~VO2max-Leistung, Pause 3–4min | A (Standardformat) |
| (b) Rønnestad-Kurzintervalle | 3 Serien à 13×30s/15s (30s hart @ ~Max-Aerob, 15s locker), 3min Serienpause | A/B – bei trainierten/Elite-Radfahrern **überlegen** gegenüber effort-gematchten 4×5min (Rønnestad et al. 2020/2021) |
| (c) Bossi-Variation | 5×5min: Grundlast ~VO2max-Ziel mit 3×30s-Surges pro Intervall, gleiche mittlere Leistung | B – akut mehr Zeit nahe VO2max bei gleichem RPE (Bossi et al. 2020); primär Rad/Power, beim Laufen über RPE-Surges |
| (d) Hügelwiederholungen | 6–10×2–3min bergauf @ VO2max-Effort, Trab-/Roll-Pause | C – Terrain-Variante von (a), gelenkschonender Kraftanteil beim Laufen |

**Engine-Regeln (R-84):**

1. Variante wird **pro Slot rotiert** – dieselbe Einheiten-Datei nicht mehr als 2× in Folge im selben Slot (Monotonie-Guardrail), Auswahl athletengerecht (Einsteiger: nur V1–V3 bzw. (a)/(d); Masters: (b)/(c) zählen als der Pflicht-VO2max-Reiz aus R-83).
2. **Variabilität betrifft den Inhalt, nie das Gerüst:** Wochenskelett (R-35), Slot-Zweck und Zonenbudget (R-51) bleiben unangetastet – kein "heute mal was anderes" auf Strukturebene.
3. Jede Variante trägt den Zweck-Einzeiler (bestehender Kommunikationsstandard, 16.5/Plan-Generierung Abschnitt 7) – der Athlet sieht, *warum* heute dieses Format dran ist.
4. **Mindestdosis pro Qualitätsreiz (ein Reiz "zählt" erst dann):** Schwellen-Reiz ≥ ~15–25min, VO2max-Reiz ≥ ~12–15min **kumulierte echte Arbeitszeit** im Zielband – Pausen zählen nicht mit. Eine einzelne 30/15-Serie (13×30s ≈ 6,5min harte Zeit) *färbt* eine Einheit als VO2max-Format, *füllt* sie aber nicht – das Rønnestad-Format (b) erfüllt die Dosis erst mit seinen 3 Serien (~19,5min). Formate unterhalb der Mindestdosis erfüllen weder die Mindestanzahl aus 1.1/R-51 noch den R-83-Pflichtreiz. (Bestätigter Praxisfall: 6 Monate formal "mit VO2max-Formaten" geplant, real nur ~6min echte Z4/Z5-Zeit pro Woche.)

### Ausdauersportarten (Laufen, Triathlon, Langlauf, Rad, MTB) – Übernahme 14.11.2026

Die Zahl der Qualitätsreize je Woche steht im Katalog (1.1), für alle mit Trainingserfahrung gleich. Hier steht nur noch, womit die Reize gefüllt werden:

| Sportart | Inhalte der Qualitätsreize | Grundlage | KPI |
|---|---|---|---|
| Laufen | Schwelle in Format-Rotation (1.2), VO2max (4.2, beim Laufen bevorzugt (a)/(d)), Steigerungen; Double-Threshold-Tage (Bakken) nur nach 1.1 | 80/20-Grundlage, lange Läufe | VDOT, LT2-Pace (Feldtest 3.2) |
| Triathlon | Gesamt-Kontingent über die drei Disziplinen (4.1), verteilt, nicht zwei Schwellen am selben Tag ausser Double-Threshold nach 1.1 (Bu-Modell) | Grundlage je Disziplin, 1 Koppeleinheit | CSS, Pace, Power je Disziplin |
| Langlauf | Schwelle, VO2max, saisonale Double-Threshold-Phasen nach 1.1 | 80/20-Basis, Technik | Laktatkurve, Pace @ RPE |
| Rad | Schwelle (z. B. 4×8–10 Min an der FTP, Sweet Spot), VO2max (4.2 (a)–(c)) | Lange Zone-2-Fahrten | FTP-Test (3.2) |
| MTB | Wie Rad, dazu Anstiegsintervalle und Kraftausdauer im Gelände | Gelände-Grundlage + Technik | Segment-Zeiten, Standardstrecke |
| Einsteiger (alle fünf) | Keine Reize nach Katalog: Steigerungen, eine moderate Tempo-Einheit alle 2–3 Wochen, kein LT2-Training | Zone-1/2-Gewöhnung, HF- oder RPE-gesteuert (Maffetone/MAF), Technik | Zeit über feste Strecke @ fixer HF |

> **Lokaler Teil (17.11.2026, nicht in Fynns Master-Fassung, dort nachtragen): ein langer Lauf je normaler Woche.** Für Laufsport und Triathlon (mit seinem Lauf) steht in jeder normalen Woche ein langer Lauf, locker und nie an einem harten Tag. «Lang» heisst ab dem 1,15-Fachen des Medians seiner Läufe der letzten acht Wochen, keine feste Minutenzahl. Von seinem längsten Lauf aus wächst der lange Lauf höchstens um 10 %, die Längengrenze (R-81) gilt. Ausgenommen sind Entlastungs-, Taper- und Wettkampfwoche, Lager, Rennserie, Krankheit, gemeldete Beschwerde, Wiedereinstieg und die Fundamentphase (11.4). Fehlt er, gibt es eine Warnung und einen zweiten Planungsversuch, aber keinen automatischen Eintrag. Anlass: Bei Fynn verlangte bis zum 16.11.2026 keine Regel einen langen Lauf, und vom 28.09. bis 15.11. lief er keinen über 60 Minuten. Im Code: `lib/langerLauf.ts`.

### Hyrox
| Level | LIT | HIT | KPI |
|---|---|---|---|
| Elite | Aerobe Basis + Grundkraft | Hybrid-Sessions (Kraft+Schwelle kombiniert) | Simulations-Zeit |
| Amateur | Kraft/Ausdauer getrennt | 1–2 kombinierte Sessions | Station-Splits |
| Einsteiger | GPP: Kraft & Ausdauer getrennt | Hyrox-Stationen nur technisch, nicht maximal | Bewegungsqualität + Zeit |

### Fitness/Allgemein
| Level | LIT | HIT | KPI |
|---|---|---|---|
| Elite | Volumenblock (Hypertrophie/Grundlage) | Intensitätsblock (Kraft/Leistung) | 1RM-Proxy, Wdh.-Reserve |
| Amateur | Ganzkörper, moderate Last | 1 intensivere Session/Woche | Wiederholungen @ fixer Last |
| Einsteiger | Technikaufbau, geringe Last | leichte Progression, kein echtes HIT | Bewegungsqualität-Score |

**Mindestens zwei Krafteinheiten pro Woche (R-157, Entscheid Fynn, 26.12.2026):** Bei Fitness verlangt der Plan auf jedem Level und in jeder Phase zwei Krafteinheiten pro Woche. Weniger gilt nur, wenn es mit dem Athleten vereinbart ist, und bei Krankheit, im Trainingslager oder bei einer Beschwerde, die Kraft ausschliesst. Fehlt eine, trägt der Code sie ein, möglichst mit einem Tag Abstand zur anderen. Die Zwei ist ein Startwert ohne eigene Quelle in Abschnitt 18. Anlass: Der Code verlangte bei Fitness keine Kraft, weil sie dort die Sportart selbst ist, und eine Probe plante eine Krafteinheit und zwei harte Läufe.

### Fußball
| Level | LIT | HIT | KPI |
|---|---|---|---|
| Elite | Technik + aerobe Spielformen | Small-sided Games hoher Intensität | Distanz/Sprints (GPS) |
| Amateur | 1 lockere Ausdauer-/Technikeinheit | 1 intensive Spielform | Wiederholbare Sprintzeit |
| Einsteiger | Grundlagenausdauer + Koordination | keine isolierten HIT-Blöcke | Ausdauer-Feldtest |

*(Für Fußball fehlt mir eine belastbare Quelle zu aktuellen Nati-spezifischen Methoden – vor Rollout separat verifizieren.)*

### MX (Motocross)
| Level | LIT | HIT | KPI |
|---|---|---|---|
| Elite | Rad/Lauf-Grundlage | Kraftausdauer/Griff-/Nackentraining intensiv | Haltezeiten, Feldtest |
| Amateur | 1 Grundlageneinheit | 1 Kraftausdauereinheit | Wiederholungen |
| Einsteiger | Allgemeine Fitness | keine spezifischen HIT-Blöcke | Grundfitness-Test |

*(Sportartspezifische Evidenz hier am dünnsten – eher Erfahrungswerte als Studienlage.)*

*(Langlauf steht seit dem 14.11.2026 oben bei den Ausdauersportarten.)*

---

## 5. Adaptive Steuerung (Overlay auf dem 3:1-Modell)

Das statische 3:1-Grundgerüst (Abschnitt 1) bleibt der Plan – dieser Layer entscheidet **täglich**, ob eine geplante Einheit wie vorgesehen stattfindet, abgeschwächt oder getauscht wird.

### 5.1 Belastungssteuerung: CTL / ATL / TSB

| Metrik | Definition | Zeitfenster | Nutzen |
|---|---|---|---|
| CTL (Chronic Training Load) | gleitender Belastungsdurchschnitt | ~42 Tage | Fitness-Trend |
| ATL (Acute Training Load) | gleitender Belastungsdurchschnitt | ~7 Tage | akute Ermüdung |
| TSB (Training Stress Balance) | CTL − ATL | tagesaktuell | Form/Frische |

**Korrigierte Grundregel (siehe Abschnitt 15 für die vollständige Herleitung):** Ein negatives TSB ist während des Aufbaus **normal und erwünscht** – CTL kann nur steigen, wenn ATL zeitweise über CTL liegt, also TSB negativ wird. TSB ist ein **Monitoring**-Wert für den Trend, **kein tägliches Gate für Z1/Z2-Training**. Ein automatischer Cut allein aufgrund von TSB < 0 verhindert strukturell jeden Aufbau (siehe 15.1–15.2) und ist ein Implementierungsfehler, kein Feature. TSB wird erst zum primären Steuerwert in der Taper-Phase (Abschnitt 7).

**Trend statt Absolutwert (wichtige Ergänzung):** Nicht der TSB-Wert an sich ist entscheidend, sondern seine **Richtung über mehrere Tage**. TSB von −14 auf −8 ist eine Erholung in Gang – ATL sinkt relativ zu CTL, der Athlet baut Ermüdung ab, nicht auf. Ein System, das bei jedem negativen TSB gleich reagiert, ignoriert diese Richtungsinformation und behandelt "wird gerade besser" identisch wie "wird gerade schlechter". **Engine-Regel:** TSB-**Delta der letzten 3–5 Tage** berechnen und in die Bewertung einbeziehen – steigendes TSB (auch wenn noch negativ) ist ein positives Signal und rechtfertigt für sich allein **keine** zusätzliche Reduktion, unabhängig vom Absolutwert.

**Per-Session-Lasteinheit (Ergänzung TSS):** Für die tägliche ATL/CTL-Berechnung braucht es eine konkrete Lasteinheit pro Einheit – Standard ist der **Training Stress Score (TSS)**, berechnet aus Intensity Factor (IF, siehe 5.7) und Dauer: `TSS = (Dauer_Sek × NP × IF) / (FTP × 3600) × 100`. Ohne Powermeter analog auf HF-Basis (hrTSS) oder Pace-Basis (rTSS) – wichtig ist, dass die App konsistent eine dieser Varianten je Nutzer verwendet, nicht zwischen den Formaten wechselt, da sonst CTL/ATL-Trends verzerrt werden.

**Krafttraining fließt mit ein (neu, von AthleteData übernommen):** Bisher behandelten Abschnitt 5 (Adaptive Steuerung) und Abschnitt 8 (Athletiktraining) getrennt – Kraftsessions wurden nicht in CTL/ATL/TSB eingerechnet. Das unterschätzt die Gesamtbelastung, v. a. an AM/PM-Tagen (8.4). **Korrektur:** Kraftsessions erhalten eine eigene TSS-Näherung (z. B. auf Basis von Session-RPE × Dauer, 5.3, da klassisches Power-/HF-TSS für Krafttraining wenig aussagekräftig ist) und fließen **in dieselbe ATL/CTL-Summe** wie Ausdauereinheiten ein. Das wirkt sich direkt auf das Injury-Risk-Flag (5.4) aus: Eine Woche mit hohem Ausdauer- **und** Kraftvolumen wird dadurch korrekt als kumulativ belastend erkannt, nicht fälschlich als "normal", weil beide Trainingsarten bisher getrennt bewertet wurden.

**Tage auf der Piste zählen nicht zum Umfang (R-156, Entscheid Fynn, 26.12.2026):** In der Dauer eines Skitags stecken Liftfahrten und Pausen. Fünf Stunden Snowboard bei Puls 92 hoben den Wochenschnitt und damit die erlaubten Minuten der nächsten Woche. Deshalb zählt ein Tag mit Abfahrtsski oder Snowboard nirgends zum Umfang, auch nicht als Einheit. Seine Belastung geht über den Puls in ATL, CTL und TSB ein wie jede andere. Skitour, Langlauf und Wandern zählen voll. Nennt die Quelle nur «Ski», bleibt es offen, und der Tag zählt.

**Golf gilt wie ein Spaziergang (R-161, Entscheid Fynn, 30.12.2026):** Eine Runde dauert mehrere Stunden, meist ohne Puls. Rechnet man ihre Dauer wie Ausdauer, springen Load Ratio und Wochenumfang, ohne dass jemand trainiert hat. Deshalb trägt sie keine Last und zählt nirgends zum Umfang, auch nicht als Einheit. In der Liste und im Kalorienbedarf steht sie weiter, dort wie Gehen. Krafttraining für Golf ist Krafttraining und zählt.

### 5.2 Recovery-Trigger: HRV, Ruhepuls, Schlaf, Stress

| Signal | Schwelle (Beispiel) | Reaktion |
|---|---|---|
| HRV < individueller Baseline (z. B. −1,5 SD) | 2 Tage in Folge | geplante HIT-Einheit → LIT-Ersatz oder Ruhetag |
| Ruhepuls (RHR) > Baseline (z. B. +5 bpm) | 2 Tage in Folge | zusätzliches Warnsignal, v. a. bei gleichzeitig niedriger HRV – RHR ist unsensibler als HRV, aber ohne Zusatzhardware messbar |
| Schlafqualität/-dauer deutlich unter Norm | 1 Nacht vor HIT-Tag | HIT verschieben, nicht streichen (Zyklus-Ziel bleibt erhalten) |
| Subjektiver Stress-Score (1–10, analog Session-RPE) | ≥7 an 2 aufeinanderfolgenden Tagen | HIT-Einheit abschwächen, auch wenn HRV/RHR unauffällig sind – mentaler Stress schlägt nicht immer sofort auf HRV durch |
| RPE-Trend steigt bei gleicher Zone/Pace | über 3 Einheiten | Woche als "LIT+" statt "HIT" umklassifizieren |

**Warum 4 statt nur 1 Signal:** Einzelne Marker sind unzuverlässig (Ruhepuls reagiert z. B. erst spät und schwach). Die Kombination aus HRV + RHR + Schlaf + subjektivem Stress bildet die reale Belastung robuster ab als jede Einzelmetrik – analog zum 6-Faktoren-Modell von Garmins Training Readiness (siehe 5.6).

**Prinzip:** Nie ersatzlos streichen, sondern **verschieben oder durch LIT ersetzen** – der 3:1-Rhythmus wird dadurch nicht gebrochen, nur zeitlich elastisch gemacht.

**Wichtige Präzisierung – echte Ruhetage statt verwässerter Kurzeinheiten:** Wenn die Reaktion "Ruhetag" ausgelöst wird (z. B. bei kombiniertem Signal aus HRV+RHR+Schlaf oder beim Injury-Risk-Flag, 5.4), soll das ein **vollständiger Ruhetag** sein – keine "Trost-Einheit" von 20–30min leichtem Training. Eine verwässerte Kurzeinheit bringt weder echte Erholung (Trainingsreiz bleibt bestehen, wenn auch klein) noch echte Anpassung – sie ist die schlechteste Option aus beiden Welten. Der dadurch ausgefallene Trainingsload wird stattdessen auf die verbleibenden Trainingstage der Woche verteilt (innerhalb der 10 %-Progressionsregel, Abschnitt 3), statt über mehr, aber wirkungslose Einheiten "verschmiert" zu werden.

### 5.3 Subjektiv + objektiv kombiniert (Session-RPE)

- **Session-RPE-Load = RPE (1–10) × Dauer (min)** – einfachste validierte Belastungsmetrik, für alle Level ohne Wearable nutzbar.
- Forschung (u. a. bei Profi-Fußballern) zeigt: Kombination aus objektiven Daten (HF/Pace/Power) und subjektivem RPE bildet die reale Belastung besser ab als jede Quelle allein.
- Für Einsteiger ist Session-RPE **die** primäre Steuergröße (kein Wearable nötig); für Elite/Amateur läuft sie parallel zu CTL/ATL/TSB als Plausibilitätscheck.

### 5.4 Injury-Risk-Flag (vereinfachtes Modell)

Kombination aus mehreren Signalen statt Einzelregel, z. B.:
- Wochenvolumen-Sprung > 10 % **oder eine Einheiten-Spitze in den letzten 7 Tagen (5.4.1)** **und**
- TSB **fällt** seit > 5 Tagen kontinuierlich (Trend, nicht Absolutwert – siehe 5.1) **und**
- Session-RPE-Trend steigend bei gleichbleibendem Pensum

→ bei Zutreffen von 2 der 3 Kriterien: automatische Volumenreduktion der laufenden Woche um 10–20 %, unabhängig davon, ob LIT- oder HIT-Woche.

### 5.4.1 Einheiten-Spitze statt Wochenregel (R-81, ergänzt 24.09.2026)

- **Befund:** In der grössten Kohorte (5'205 Läufer, 588'071 Einheiten) stieg die Rate an Überlastungsverletzungen, sobald ein einzelner Lauf den längsten der letzten 30 Tage um mehr als 10 % übertraf: um 10–30 % Faktor 1.64, um 30–100 % Faktor 1.52, um mehr als 100 % Faktor 2.28. Das Wochenverhältnis hing dort nicht damit zusammen, die ACWR umgekehrt (Frandsen et al. 2025). Ein Plan nach der +10-%-Wochenregel verhinderte bei Einsteigern keine Verletzungen (Buist et al. 2008, RCT).
- **Regel (R-81):** Kein Lauf über 1.10 × dem längsten der letzten 30 Tage — für jeden Läufer, zusätzlich zu R-03 und R-07. Bergauf und bergab gelten die Spitzen aus 19.2 (R-69) und 19.5 (R-72).
- **Im Flag:** Eine solche Spitze in den letzten 7 Tagen erfüllt Kriterium 1 wie der Wochensprung. Der Wochensprung bleibt als zweiter Weg (zeitbasiert, 15.4); belegt ist er schwächer als die Einzeleinheit.

### 5.5 Entscheidungslogik (Kurzfassung für die Engine – korrigiert, siehe Abschnitt 15)

1. Zyklus-Plan (3:1) ist der Default.
2. Täglicher Check: TSB (nur Monitoring, kein Gate), HRV/RHR/Schlaf/Stress-Signalkombination (5.2), Session-RPE-Trend.
3. **Gate-Stärke richtet sich nach dem geplanten Session-Typ, nicht pauschal** (Details Abschnitt 15.1): Z1/Z2-Einheiten werden praktisch nie wegen TSB/Stress/HRV allein gestrichen, Schwelleneinheiten moderat, HIT/VO2max am empfindlichsten.
4. Bei negativem Signal auf HIT/Schwelle-Ebene → Downgrade der heutigen Einheit um eine Intensitätsstufe (HIT→Schwelle, Schwelle→LIT), nicht Komplettausfall des Zyklus-Ziels. Z1/Z2 bleibt davon in der Regel unberührt.
5. Zyklus-Ziel (z. B. "3 Schwelleneinheiten in Woche 3") bleibt bestehen und wird nachgeholt, sofern die Woche das zulässt – sonst wird der Test/Deload-Zeitpunkt um bis zu 1 Woche verschoben statt das Ziel zu ignorieren.
6. **Rebalancing bei verpasster/veränderter Einheit (neu, von AthleteData übernommen):** Fällt eine einzelne Einheit aus (Krankheit eines Tages, Terminkonflikt) oder wird verändert, **plant die Engine den Rest der Woche automatisch neu** statt den Plan unverändert stehen zu lassen – z. B. Volumen der ausgefallenen Einheit anteilig auf die verbleibenden Tage verteilen (innerhalb der 10 %-Regel, Abschnitt 3) oder bei einer verpassten HIT-Einheit prüfen, ob sie noch in der laufenden Woche nachgeholt werden kann, bevor sie ersatzlos verfällt. Das ist eine leichtgewichtige Version von Abschnitt 11 (Return-to-Training) für Einzelausfälle statt mehrtägiger Pausen.

---

### 5.6 Was Garmin zusätzlich liefert (Referenzmodell für vollständigere Abdeckung)

Garmins "Training Readiness" ist der einzige mir bekannte **echte Composite-Algorithmus** unter den großen Plattformen (TrainingPeaks selbst hat keinen eigenen – siehe Diskussion oben). Relevante Bausteine, die wir teilweise noch nicht abbilden:

| Garmin-Metrik | Was sie zeigt | Relevanz für unser Framework |
|---|---|---|
| Training Readiness (0–100) | Composite aus Sleep, HRV, Recovery Time, Acute Load, Stress-Historie, Body Battery | Vorbild für einen eigenen Gesamt-Score statt Einzelsignale |
| Training Status (Peaking/Productive/Maintaining/Recovery/Overreaching/Strained/Detraining) | Kategorisierung aus VO2max-Trend + Load | Guter Wortlaut für Nutzer-Feedback statt reiner Zahlen |
| Training Load Ratio (Acute:Chronic) | > 1,5 = erhöhtes Verletzungsrisiko | Direkt kompatibel mit unserem Injury-Risk-Flag (5.4) – Schwelle übernehmen |
| Training Load Focus | Verteilung Base/Tempo/Anaerob der letzten 4 Wochen vs. Zielverteilung | Guter Soll-Ist-Check für unser 80/20- bzw. 3:1-Modell |
| Recovery Time | Stunden bis zur nächsten harten Einheit möglich sind | Ergänzt unsere Downgrade-Logik um eine zeitliche Komponente |
| VO2max-Trend, Endurance Score, Hill Score | Longitudinale Leistungsdiagnostik zwischen den Testterminen | Kontinuierliches Signal zwischen unseren 4–8-wöchigen KPI-Tests (Abschnitt 3) |
| Race Predictor | Zeitprognose auf Basis aktueller Fitness | Motivierendes Zwischen-Feedback für Amateure/Einsteiger |
| Body Battery | Tagesverlauf der "Energiereserve" | Ergänzt Stress-Score (5.2) um Tagesverlauf statt nur Morgenwert |

**Empfehlung:** Wir übernehmen die **Load-Ratio-Schwelle (>1,5)** direkt in unser Injury-Risk-Flag und orientieren die Nutzer-Kommunikation an den verständlichen Training-Status-Labels statt an reinen Kennzahlen.

**Wichtige Sprachregel für die Athleten-Kommunikation:** Die Tabelle oben ist interne Referenz/Inspiration für unsere Doku – in der tatsächlichen Coach-Kommunikation an den Athleten wird **nie eine Gerätemarke genannt** (weder Garmin noch Polar noch Strava), unabhängig davon, von welchem Gerät die Daten tatsächlich stammen. Die App spricht device-agnostisch ("deine Herzfrequenzdaten zeigen…", "dein Schlaf-Tracking zeigt…"), nicht "laut Garmin…". Das gilt auch für alle anderen Datenquellen-Abschnitte (9, Strava).

### 5.7 Execution-Qualitätsschicht: NP, IF, VI, EF – eine dritte, bisher fehlende Ebene

**Bisher hatten wir zwei Steuerungsebenen (5.1, 5.2), aber keine explizite Kontrolle, ob eine Einheit tatsächlich wie geplant ausgeführt wurde.** Das schließen wir hier – und es beantwortet direkt die Frage zu Watt-Spikes im hügeligen Gelände.

**Drei-Ebenen-Modell (Klarstellung, wie AthleteData es vermutlich ähnlich einsetzt):**

| Ebene | Metriken | Funktion | Zeitbezug |
|---|---|---|---|
| 1. Wochendosierung | CTL/ATL/TSB-**Trend** (5.1) | Wie viel Volumen diese Woche insgesamt? | Wochen/Zyklus |
| 2. Tages-Gate | HRV/RHR/Schlaf/Stress (5.2) | Heute pushen oder zurücknehmen? | Täglich |
| 3. Execution-Kontrolle | NP/IF/VI/EF | Wurde die geplante Zone in der konkreten Einheit tatsächlich getroffen? | Pro Session, nachgelagert |

**Das deckt sich mit unseren bisherigen Befehlen – Ebene 3 war aber noch nicht mit konkreten Metriken hinterlegt.** Definitionen:

- **NP (Normalized Power):** Gewichtete Leistung, die variable Belastung (Anstiege, Antritte) physiologisch korrekter abbildet als der reine Durchschnitt.
- **IF (Intensity Factor) = NP / FTP:** Relative Intensität der Einheit zur Schwellenleistung – Ist-Wert gegen den geplanten Zonen-IF prüfen.
- **VI (Variability Index) = NP / Durchschnittsleistung:** Zeigt, wie "unruhig" die Leistung war.
- **EF (Efficiency Factor) = NP (oder Pace) / Durchschnitts-HF:** Longitudinaler Trend – steigendes EF über Wochen bei gleicher Zone zeigt verbesserte aerobe Ökonomie, unabhängig vom nächsten Test (3.2). Guter Ergänzungswert zwischen den Testterminen, ähnlich Garmins VO2max-Trend (5.6) – hier aber komplett aus unseren eigenen Daten berechnet.
- **Decoupling (Intra-Session, neu, von AthleteData übernommen) – nicht zu verwechseln mit EF:** EF ist ein **Wochentrend über mehrere Einheiten**, Decoupling misst die **Drift innerhalb einer einzigen Einheit**. Berechnung: Einheit in zwei Hälften teilen, Verhältnis Pace(oder Power):HF in Hälfte 1 vs. Hälfte 2 vergleichen. Ein Anstieg von >5 % gilt als spürbare aerobe Drift – Ursache meist Hitze, Dehydrierung oder Ermüdung innerhalb der Einheit. Besonders relevant für lange Grundlageneinheiten (Z1/Z2, Abschnitt 1) als Qualitätskontrolle: Ziel ist Decoupling <5 % auf langen Läufen/Ausfahrten, v. a. in den letzten Wochen vor einem Marathon/Langdistanz-Wettkampf.

### 5.7.1 Beantwortung der Terrain-Frage: VI als Toleranz-Metrik, nicht als Abbruchgrund

**Ja, das lässt sich jetzt sauber lösen – und die Antwort ist klar in eurem Sinne:**

- Ein kurzer Wattspike am Hügel bei sauberer, im Zielband bleibender HF und unverändertem Tempo/RPE ist **kein Fehlverhalten**, sondern die physikalisch erwartbare Konsequenz von Steigung – erhöhter Widerstand erfordert kurzfristig mehr Leistung, um die Pace/Anstrengung konstant zu halten.
- **VI ist hier die richtige Kontrollgröße statt eines harten Watt-Bands:** Ein VI von 1,05–1,15 ist auf hügeligem Terrain normal und erwartet; ein VI deutlich darüber (>1,2–1,3) **in Kombination mit** steigender HF oder subjektivem RPE-Anstieg wäre das eigentliche Warnsignal – nicht der einzelne Spike selbst.
- **Konkrete Engine-Regel:** Watt-Spikes am Hügel lösen **keinen** automatischen Abbruch/keine Downgrade-Reaktion aus, solange (a) HF im Zielband bleibt, (b) Pace/Tempo-Ziel nicht überzogen wird, (c) VI im für das Terrain plausiblen Bereich liegt. Nur wenn alle drei gleichzeitig aus dem Rahmen laufen, greift die reguläre Downgrade-Logik (5.5).
- Das ist ein Beispiel dafür, warum die reine Watt-Zahl (5.1-Anknüpfung, "erhöhter Wattbereich") nie isoliert bewertet werden sollte – erst im Kontext von HF, Terrain (Höhenprofil aus GPS-Daten) und VI ergibt sich ein korrektes Bild.

### 5.7.2 Autonomic-Konsistenz-Check: Morgensignal vs. Puls-Verhalten im Training (bisher fehlend)

**Bisherige Lücke:** HRV/RHR am Morgen (5.2) und EF/Decoupling während des Trainings (5.7) liefen bisher unverbunden nebeneinander – kein expliziter Abgleich, ob sich ein auffälliges Morgensignal im tatsächlichen Puls-Verhalten der Einheit bestätigt.

**Zwei unterschiedliche Muster, die sich fundamental unterscheiden:**

| Muster | Beschreibung | Häufigkeit/Einordnung |
|---|---|---|
| Erhöhter Puls bei gleichem Tempo/Watt | Klassischer kardiovaskulärer Drift durch Ermüdung | Der **häufigere**, gut etablierte Overreaching-Marker |
| **Unterdrückter** Puls bei gleichem Tempo/Watt trotz niedriger HRV/hohem RHR | Autonome Dysregulation, in der Literatur mit fortgeschrittenerer/chronischerer Ermüdung assoziiert | Seltener, weniger eindeutig – **nicht aus einem Einzeltag sicher ableitbar** |

**Engine-Regel:** Wenn (a) HRV unter Baseline **und** RHR über Baseline am Morgen (5.2) **und** (b) das Pace/Power:HF-Verhältnis der nachfolgenden Einheit deutlich von der individuellen Baseline abweicht (egal in welche Richtung – erhöht **oder** unterdrückt), wird das als **konvergentes Signal** im Post-Training-Bericht (5.12) rückgemeldet: die morgendliche Downgrade-Entscheidung wird durch das tatsächliche Trainingsverhalten bestätigt.

**Wichtige Sprachregel (Abgrenzung zu unkritischer Übernahme des AthleteData-Beispiels):** **Nicht** als sichere Diagnose formulieren ("das ist kein Zufall", "Sparmodus") – sondern vorsichtiger: *"Deine Werte heute Morgen und dein Trainingsverlauf zeigen ein ähnliches Bild – das spricht für die heutige Reduktion, muss aber kein dauerhaftes Muster sein."* Erst wenn sich das **wiederholt über mehrere Einheiten** zeigt, wird die Formulierung bestimmter (Anknüpfung an NFOR-Eskalation, 12.2) – ein einzelner Tag rechtfertigt keine autonome Diagnose, das wäre dieselbe Art Überpräzision, die wir bei der Tonalitäts-Leitplanke (10.3.2) schon vermieden haben.

### 5.8 Proaktiver Morgenbericht

**Ja, das ist sinnvoll und war bisher nicht explizit spezifiziert – wichtiger Punkt gerade wegen früher Trainingszeiten bei Hitze.**

- **Auslöser:** Sobald die Nacht-Daten (HRV, RHR, Schlafdauer/-qualität) vom verbundenen Gerät synchronisiert sind, wird der Morgenbericht **automatisch generiert und proaktiv zugestellt** (Push-Nachricht) – nicht erst, wenn der Nutzer die App öffnet.
- **Warum das wichtig ist:** Athleten, die aufgrund von Hitze bewusst früh morgens trainieren, brauchen die Tagesempfehlung (Push heute vs. zurücknehmen, aus 5.2/5.5) **vor** dem geplanten Trainingsfenster, nicht Stunden später.
- **Inhalt (Rohdaten-Transparenz-Regel – bisher nur als Auslöser, nicht als garantierter Berichtsinhalt spezifiziert):** Der Morgenbericht zeigt **immer, wenn verfügbar**, die tatsächlichen Rohwerte, nicht nur die daraus abgeleitete Einschätzung: HRV-Wert (+ Abweichung von Baseline), Ruhepuls (+ Abweichung von Baseline), Schlafdauer in Stunden, Schlafqualitäts-Score (falls vom Gerät geliefert). Erst danach die Einschätzung: Kurzstatus (Ampel-Logik: grün/gelb/rot analog Training-Status-Wortlaut aus 5.6), ggf. Downgrade-Hinweis für die heutige Einheit, TSB-Trend (5.1) statt Absolutwert. **Prinzip: Der Athlet sieht immer, worauf sich die Einschätzung des Coaches stützt – nicht nur das Ergebnis.**
- **Subjektive Kurzabfragen (Morning-Readiness-Set, neu):** Zusätzlich zu den automatischen Werten fragt der Morgenbericht vier subjektive Kurz-Items ab (je 1–5, je ~5 Sekunden): **Müdigkeit, Muskelkater, Stress, Motivation**. Begründung: Subjektive Selbstauskünfte bilden Trainingsveränderungen teils konsistenter ab als gängige objektive Marker (Saw et al. 2016, BJSM – systematisches Review). Stress speist den bestehenden Stress-Score (15.3), die übrigen Items fließen als Zusatzsignale in die Mehrsignal-Logik (5.2) ein – kein neuer eigener Gate-Mechanismus, derselbe Hebel. Bei Athletinnen ergänzt um den Zyklus-Symptom-Score (RF-02, Athletinnen-Framework).
- **Optional CMJ (v. a. MX-/Kraft-/Sprungsportarten):** 3 standardisierte Countermovement Jumps, gleicher Messaufbau, möglichst gleiche Tageszeit – **Mittelwert** gegen persönliche Baseline (Mittelwert ist sensitiver als der Bestsprung: Claudino et al. 2017, Meta-Analyse, 151 Artikel). Keine universelle "X % = müde"-Grenze ohne eigene Validierung. Opt-in, kein Pflichtbaustein.
- **Geräteunabhängig:** Funktioniert identisch, unabhängig davon, ob die Daten von Garmin, Polar, Apple Watch, Whoop oder Oura stammen – Voraussetzung ist nur, dass HRV/RHR/Schlaf synchronisiert sind (Sprachregel siehe oben: nie gerätespezifisch formulieren).

### 5.9 Ernährungs-Baustein im Morgenbericht (bisher fehlend – wird hier ergänzt)

**Bisherige Lücke:** Die Fueling-Inhalte (Abschnitt 13/14) existierten bisher als eigenständige Abschnitte, waren aber nicht explizit mit dem proaktiven Morgenbericht (5.8) verknüpft. Das schließen wir hier.

**Prinzip:** Der Morgenbericht bekommt einen festen Ernährungs-Abschnitt, der sich **aus der heutigen und der morgigen geplanten Einheit ableitet** – nicht nur reaktiv (was nach der Einheit gegessen werden soll), sondern auch vorausschauend (Kohlenhydratspeicher schon heute für die morgige Belastung auffüllen).

| Baustein | Inhalt | Auslöser |
|---|---|---|
| Vor dem Training (heute) | Kohlenhydratreiche Mahlzeit 1–4h vor Start, konkrete Beispiele je nach Session-Typ (siehe unten) | Immer, wenn eine Einheit heute geplant ist |
| Während des Trainings | Nur bei Einheiten >90min: Hinweis auf Fueling-Start (~45–60min) und Rhythmus (alle 15–20min), siehe 13.4/13.5 | Session-Dauer aus dem Plan |
| Nach dem Training | ~1,0–1,2 g/kg Kohlenhydrate + 0,3–0,4 g/kg Protein binnen weniger Stunden (14.1), verstärkter Hinweis bei Double-Threshold-Tagen (kurzes Zeitfenster bis zur nächsten Einheit) | Immer nach einer harten Einheit (Schwelle/HIT/Blockwoche) |
| **Vorausschau auf morgen (neu)** | Falls morgen eine Blockwoche/HIT-Einheit oder ein langer Lauf/Ride ansteht: expliziter Hinweis, heute schon ausreichend Kohlenhydrate aufzunehmen, um die Glykogenspeicher zu füllen – nicht erst morgen früh reagieren | Session-Typ des Folgetags aus dem 3:1-Zyklus (Abschnitt 1) |

**Beispielhafte Mahlzeiten-Zusammensetzung (allgemeine Kategorien, keine individuelle Diätvorschrift – gleiche Grenze wie 6.3/14.3):**

| Zeitpunkt | Beispielkomponenten |
|---|---|
| Vor langer/intensiver Einheit | Haferflocken mit Banane und Honig; Reis/Nudeln mit magerem Protein; Toast mit Honig/Marmelade – kohlenhydratbetont, moderat Fett/Ballaststoffe (leichter verdaulich vor Belastung) |
| Nach der Einheit | Reis-/Kartoffelgericht mit Hühnchen/Fisch/Tofu plus Gemüse; alternativ Skyr/Quark mit Früchten und Haferflocken – Kohlenhydrat- und Proteinkomponente kombiniert |
| Vorausschau-Tag (vor Blockwoche/langer Einheit) | Über den Tag verteilt bewusst mehr Vollkorn/Reis/Kartoffeln/Obst einplanen statt einer einzelnen großen Mahlzeit – gleichmäßige Verteilung füllt Glykogenspeicher zuverlässiger als eine "Carb-Loading"-Mahlzeit am Abend allein |

**Wichtige Grenze (konsistent mit 6.3):** Die App nennt **Lebensmittelkategorien und Größenordnungen (g/kg)**, keine exakten Kalorien- oder Gramm-Vorgaben pro Mahlzeit für den einzelnen Nutzer – das bleibt bewusst allgemein, aus denselben Gründen wie beim RED-S-Screening (Abschnitt 6).

### 5.10 Weitere proaktive Kommunikations-Trigger (Lückenschluss)

**Muster erkannt:** RED-S (6.3) und der Morgenbericht (5.9) haben bereits konkrete Coach-Formulierungen, mehrere andere Zustandswechsel im Framework hatten bisher nur die Logik, nicht den tatsächlichen proaktiven Text. Zentrale Übersicht:

| Trigger | Wann | Beispieltext | Verweis |
|---|---|---|---|
| Taper-Start | A-Wettkampf rückt ins Taper-Fenster | "Ab heute startet deine Taper-Phase für [Wettkampf] – dein Volumen sinkt gezielt, die Intensität bleibt. Das ist beabsichtigt, kein Formverlust." | 7.2 |
| Return-to-Training-Start | Nach Krankheits-/Verletzungspause | "Willkommen zurück! Wir starten bewusst bei ~60 % deines Vor-Pause-Volumens, um sicher wieder aufzubauen, statt dort weiterzumachen, wo du aufgehört hast." | 11.3 |
| NFOR-Eskalation | Injury-Risk-Flag 3+ Wochen in Folge trotz Reduktion | "Deine Belastungssignale zeigen seit mehreren Wochen ein wiederkehrendes Muster, das über eine normale Blockwoche hinausgeht – wir bauen diese Woche bewusst stark ab und empfehlen, das mit einer Sportmedizin-/Fachperson zu besprechen." | 12.2 |
| Trainingslager/Höhenlager Start | Kalendermarker erreicht | "Dein Lager beginnt – Volumen wird temporär erhöht, wir überwachen deine Erholungssignale in dieser Zeit genauer, nicht weniger." | 16.2/16.3 |
| Trainingslager/Höhenlager Ende | Kalendermarker endet | "Lager beendet – diese Woche bauen wir bewusst ab, bevor der reguläre Rhythmus weitergeht." | 16.2/16.3 |
| Test fällig | Nach Test-/Deload-Woche | "Deine aktuellen Zonen basieren auf deinem letzten Test – Zeit für einen neuen Test, damit dein Training weiter genau passt." | 3.2 |

**Prinzip (gilt für alle Zeilen):** Jede automatische Trainingsplan-Änderung bekommt eine **kurze Begründung im Klartext**, nicht nur eine stille Anpassung im Kalender – das ist konsistent mit 6.3 ("Handlungsanweisungen statt reiner Flags") und verhindert, dass der Athlet eine Plananpassung als unerklärte Kürzung statt als bewusste Steuerung wahrnimmt.

### 5.11 Kurzformat-Essensvorschlag für den Tag (Zielgruppe: wenig Erfahrung in der Essensplanung)

**Warum das fehlt:** 6.5 liefert die Ziel-kcal/Makro-Spanne, 5.9 das Timing – aber nicht die **Übersetzung in tatsächliche Mahlzeiten**. Für erfahrene Athleten reicht "520g KH heute", für viele jüngere/unerfahrene Nutzer ist das eine Blackbox. Genau hier bricht sonst die Umsetzung ab, unabhängig davon, wie gut die Berechnung dahinter ist.

**Format – bewusst kurz, kein Ernährungsplan:**

| Slot | Inhalt |
|---|---|
| Frühstück | 1 konkretes Beispiel (z. B. "Haferflocken mit Banane + Honig"), passend zur heutigen ersten Einheit (5.9-Timing) |
| Mittagessen | 1 konkretes Beispiel, Kohlenhydrat-/Proteinbetonung je nach Tagesbelastung (6.5) |
| Abendessen | 1 konkretes Beispiel, ggf. Post-Workout-Fokus (14.1), falls Abendeinheit geplant |
| Snack (optional) | Nur wenn Trainingsvolumen/-timing eine Zwischenmahlzeit sinnvoll macht (z. B. AM/PM-Split, 8.4) |

**Portionsgrößen praktisch statt in Gramm:** Für diese Zielgruppe **Hand-Maß statt Gramm-Angaben** (etablierte praktische Methode) – 1 Faust Kohlenhydratquelle, 1 Handfläche Proteinquelle, 1 Handvoll Gemüse, 1 Daumen Fett – das ist intuitiv umsetzbar beim Einkaufen/Kochen, ohne Waage oder App-Tracking, und übersetzt die 6.5-Zielspanne automatisch in die richtige Größenordnung ohne Gramm-Rechnerei durch den Nutzer.

**Wichtige Präzisierung – gekochter, nicht roher Zustand:** Das Hand-Maß bezieht sich immer auf den **zubereiteten Teller** (wie tatsächlich gegessen), nicht auf rohes Ausgangsgewicht – alles andere wäre praktisch nicht umsetzbar. Relevant für die interne Konsistenz: Stärkehaltige Lebensmittel (Reis, Pasta, Getreide) nehmen beim Kochen deutlich Wasser auf (Faktor ~2–3 gegenüber Rohgewicht). **Falls die g/kg-Werte aus 13/14 intern auf Rohgewicht-Nährwerttabellen basieren, muss für die Hand-Maß-Übersetzung in 5.11 auf gekochte/zubereitete Nährwerte umgerechnet werden** – sonst entsteht dieselbe Art stiller Kalibrierungslücke wie beim TDEE-Bug (6.5), nur zwischen zwei Ernährungs-Bausteinen statt zwischen TDEE und Makros.

**Auswahlprinzip:** 2–3 austauschbare Beispiele pro Slot anbieten (nicht ein starres Menü) – Nutzer wählt, was er mag/vorrätig hat. Das bleibt konsistent mit unserer bestehenden Grenze (6.3/14.3): **Kategorien und Beispiele, keine individuelle Diätvorschrift.**

**Engine-Regel:** Wird als Teil des Morgenberichts (5.9) mitgeliefert, nicht als separates Feature – gleicher Auslöser (Nacht-Daten synchronisiert), gleiche Kürze (keine ausführliche Rezeptsammlung, 3–4 Zeilen Text reichen).

### 5.12 Proaktiver Post-Training-Bericht (bisher fehlend – schließt Lücke zu 5.7/14.1)

**Bisherige Lücke:** Die Execution-Kontrolle (5.7: NP/IF/VI/EF, Decoupling) wird nach jeder Session berechnet, aber nirgends stand, dass das Ergebnis dem Athleten auch **proaktiv mitgeteilt** wird – ebenso hing die Post-Workout-Ernährung (14.1) bisher nur als Vorausschau im nächsten Morgenbericht (5.9), statt direkt nach der Einheit zu kommen, wenn sie am relevantesten ist.

**Auslöser:** Session-Ende erkannt (Gerätedaten synchronisiert) – analog zum Morgenbericht (5.8), nur Trainings- statt Nacht-Daten als Trigger.

**Inhalt (kurz, 3–5 Zeilen, kein ausführlicher Report):**

| Baustein | Inhalt | Referenz |
|---|---|---|
| Kern-Trainingsdaten | Power Ø/NP, HF Ø/Max, Load (TSS), Höhenprofil – **das ist der primäre Berichtsinhalt, nicht optional** | 5.7, 5.1 |
| Execution-Kurzfeedback | Ziel-Band getroffen? Bei Terrain-bedingten Spikes (5.7.1) explizit **keine** Alarmierung, sondern neutrale Bestätigung ("Wattschwankungen am Hügel waren im normalen Rahmen") | 5.7, 5.7.1 |
| Decoupling-Hinweis | Nur bei langen Einheiten (>90min) und nur wenn auffällig (>5 %, siehe 5.7) – sonst weglassen, nicht jede Session kommentieren | 5.7 |
| Strava-Segmente & Bestzeiten | Falls auf der Session ein hinterlegtes Referenz-Segment (3.1) dabei war: Zeit + ggf. neue Bestzeit explizit als Motivationselement nennen | 3.1, 9.1 |
| HRV-Trend & Load Balance | Kurzer Trendhinweis (nicht nur Rohwert), Training Load Ratio (Acute:Chronic, Anknüpfung 5.6/5.4) falls auffällig | 5.2, 5.4, 5.6 |
| Post-Workout-Fueling | Sofortige Erinnerung an Kohlenhydrat-/Proteinzufuhr (14.1), verstärkt bei Double-Threshold-/AM-PM-Tagen (kurzes Zeitfenster bis zur nächsten Einheit, 8.4) | 14.1 |
| Rehydration | Trinkmenge-Empfehlung aus GPS+Zeitstempel-Wetterabgleich (14.2.1/R-45) für die abgeschlossene Session, nicht aus pauschalem Tageswert | 14.2.1 |
| Kraft-Session-Sonderfall | Bei Krafttraining: TSS-Näherung (5.1/R-20) läuft im Hintergrund in die Gesamtbelastung ein, keine gesonderte Athleten-Kommunikation nötig | 5.1 |

**Gewichtungsregel (Korrektur eines beobachteten Ungleichgewichts):** Trainingsdaten/Execution-Feedback sind der **primäre** Berichtsinhalt, Ernährung/Hydration eine **kurze Ergänzung** – nicht umgekehrt. Beobachteter Fehlzustand: Berichte mit ca. 2/3 Ernährungsinhalt und nur 1/3 Trainingsfeedback sind falsch gewichtet. Richtwert: Trainingsdaten + Execution-Feedback zusammen mindestens so umfangreich wie Ernährung/Hydration zusammen, tendenziell mehr – Ernährung bleibt eine kurze, fokussierte Ergänzung (konsistent mit der bewussten Kürze aus 5.9/5.11), kein gleichwertiger oder dominanter Berichtsteil.

**Abgrenzung zum Morgenbericht:** Der Post-Training-Bericht ist **ereignisgetrieben** (nach jeder Einheit), der Morgenbericht **zeitgetrieben** (einmal täglich). Keine inhaltliche Redundanz, da der Post-Training-Bericht auf die gerade abgeschlossene Einheit fokussiert, der Morgenbericht auf den kommenden Tag inkl. Vorausschau (5.9) – beide können am selben Tag mehrfach bzw. einmal auftreten, ohne sich zu wiederholen.

**Wichtig – nicht bei jeder Einheit gleich ausführlich:** Bei einer unauffälligen Z1/Z2-Einheit reicht ggf. **gar keine** proaktive Nachricht (Execution im Band, kein Decoupling, Standard-Fueling reicht) – Benachrichtigungsmüdigkeit vermeiden. Nur bei Abweichung, langer Dauer oder harter Einheit tatsächlich proaktiv melden.

### 5.13 VO2max sportartspezifisch im Dashboard (bisher fehlend)

**Bisherige Lücke:** VO2max-Trend wurde bisher nur als generisches Konzept erwähnt (5.6, als longitudinales Signal zwischen Testterminen), aber nie explizit als **sportartspezifischer** Dashboard-Wert spezifiziert – Garmin (und andere Geräte) berechnen VO2max pro Sportart unterschiedlich (z. B. Laufen 51, Radfahren 48 bei derselben Person), da die physiologische Anpassung teilweise sportartspezifisch ist.

**Engine-Regel:** Dashboard zeigt VO2max **getrennt pro Sportart**, nicht als einen einzelnen Gesamtwert – für jede Sportart, für die das Gerät/die Plattform einen Wert liefert. Dient als kontinuierliches Zusatzsignal zwischen den formalen Tests (3.2), analog zum EF-Trend (5.7), aber gerätebasiert statt aus eigenen Daten berechnet. Bei deutlicher Divergenz zwischen Geräte-VO2max-Trend und dem eigenen EF-Trend (5.7) für dieselbe Sportart: als Prüfhinweis werten (könnte auf Testfälligkeit hindeuten, 3.2), nicht automatisch eine der beiden Quellen als falsch verwerfen.

---

## 6. Ernährungs-Screening: Energieverfügbarkeit & RED-S

**Problem:** Ein Trainingsplan kann physiologisch korrekt sein und trotzdem scheitern, wenn die Energiezufuhr nicht zum Energieverbrauch passt. Low Energy Availability (LEA) bzw. das daraus resultierende **RED-S (Relative Energy Deficiency in Sport)**-Syndrom beeinträchtigt Leistung, Erholung, Knochengesundheit, Immunsystem und Hormonhaushalt – bei Frauen und Männern, auf allen Leistungsniveaus (IOC-Konsensus-Statement, Mountjoy et al.).

**Warum das ins adaptive System gehört:** RED-S entsteht schleichend und wird von Athleten und Coaches häufig übersehen, weil kurzfristig sogar leistungssteigernde Effekte auftreten können, bevor der Einbruch kommt.

### 6.1 Indirekte Erkennungssignale (ohne medizinische Diagnose)

Kein Einzelsignal reicht – die App soll **Muster über Zeit**, nicht Einzelwerte, flaggen:

| Signal-Kombination | Beobachtungszeitraum | Reaktion |
|---|---|---|
| TSB bleibt negativ **trotz** reduzierter/konstanter Trainingslast | > 2 Wochen | Hinweis auf mögliches Energiedefizit statt reines Trainingsproblem |
| Leistung (Pace/Power @ RPE) sinkt **trotz** konsistentem Training | > 3–4 Wochen | Ernährungs-Check vorschlagen, bevor Trainingsplan weiter angepasst wird |
| Ungewöhnlich häufige Infekte / verlängerte Erholungszeiten | wiederkehrend | Kombiniert mit obigen Signalen: Flag "möglicherweise Energieverfügbarkeit prüfen" |
| Freiwillig geloggte Kalorienzufuhr deutlich unter geschätztem Bedarf (bei Nutzern, die Ernährungstracking aktiviert haben) | mehrere Tage/Woche wiederholt | Direkter Hinweis + einfache Aufklärung zu Energieverfügbarkeit |

### 6.2 Screening-Ansatz statt Diagnose

- Etablierte Fragebögen wie **LEAF-Q** (Low Energy Availability in Females Questionnaire) bzw. **LEAM-Q** (Männer-Pendant) als optionales periodisches Screening (z. B. alle 8–12 Wochen) anbieten – nicht als Pflichtfeature, sondern als Selbsteinschätzungs-Tool.
- Die App **diagnostiziert nicht** – sie flaggt Muster und empfiehlt bei wiederholten/kombinierten Signalen die Rücksprache mit Ernährungsberatung/Sportmedizin.
- Eingriff ins Training: Bei bestätigtem Verdacht (mehrere Signale kombiniert) wird die automatische Volumensteigerung (Progressionsregeln, Abschnitt 3) **pausiert**, bis das Energiedefizit adressiert ist – Fortschritt auf Kosten der Gesundheit widerspricht dem Kern-Ziel "nachhaltiger, messbarer Fortschritt".

### 6.3 Klare Befehle statt reiner Flags – wie der Coach kommuniziert

**Unterscheidung wichtig:** "Muster erkennen" (6.1/6.2) ist die Erkennungsebene, aber der Coach soll dem Athleten nicht nur ein stilles Flag setzen, sondern **konkret sagen, was zu tun ist** – innerhalb der Grenze, dass keine individuelle Diagnose/Therapie gegeben wird.

| Auslöser | Was der Coach konkret sagt |
|---|---|
| Kalorienzufuhr mehrfach unter Bedarf | "Deine geloggte Energiezufuhr lag diese Woche an X Tagen unter deinem geschätzten Bedarf. Das kann Erholung und Leistung ausbremsen – iss besonders an Trainingstagen bewusst mehr, v. a. Kohlenhydrate (Abschnitt 13/14)." |
| Schlaf mehrfach unter individueller Norm | "Dein Schlaf lag X Nächte in Folge unter deinem Schnitt. Das ist aktuell dein größter Hebel für Fortschritt – wichtiger als die nächste harte Einheit. Priorisiere heute früher ins Bett statt eine zusätzliche Einheit." |
| Kombiniertes Muster (Kalorien + Schlaf + stagnierende Leistung) | "Ernährung und Schlaf scheinen aktuell dein limitierender Faktor zu sein, nicht das Training selbst – bevor wir das Volumen weiter steigern, sollten wir das adressieren." (Anknüpfung an 6.4 Flaschenhals-Logik) |
| Notwendige Ernährungsumstellung (z. B. konstant zu wenig Kohlenhydrate an Trainingstagen) | Konkrete, aber allgemeine Leitplanke statt Diät-Vorschrift: "An Tagen mit Schwellen-/HIT-Einheiten brauchst du mehr Kohlenhydrate als an reinen Z1/Z2-Tagen – orientiere dich an den Richtwerten in Abschnitt 13." Keine exakte Diätvorgabe, keine Kalorienzahl als Befehl – das bleibt Aufgabe von Ernährungsberatung. |

**Prinzip:** Der Coach gibt **Handlungsanweisungen**, keine Diagnosen – "iss mehr Kohlenhydrate an Trainingstagen" ist eine legitime, allgemeine Trainingsempfehlung; "du hast RED-S" oder eine individuelle Kalorienvorgabe wäre eine medizinische/diätetische Einzelfallentscheidung, die wir bewusst nicht automatisieren (siehe 6.2).

### 6.5 Tagesenergiebedarf: Mifflin-St Jeor + MET-basierte Referenzmethode (bisher fehlend – Bugfix)

**Bisherige Lücke bestätigt:** Der "geschätzte Bedarf" aus 6.1 wurde nirgends definiert, wie er berechnet wird – die g/kg-Richtwerte aus Abschnitt 13/14 wurden vermutlich pauschal auf Trainingstage angewendet, unabhängig vom tatsächlichen Energieverbrauch des jeweiligen Tages. Das führt zu Überschätzung an moderaten Tagen (bestätigtes Beispiel: 3650 statt korrekt ~2850 kcal bei 60min Z1-Lauf + 50min Kraft + Alltagsschritte).

**Referenzformel:**

1. **BMR (Mifflin-St Jeor):**
   - Männer: `BMR = 10 × Gewicht(kg) + 6,25 × Größe(cm) − 5 × Alter + 5`
   - Frauen: `BMR = 10 × Gewicht(kg) + 6,25 × Größe(cm) − 5 × Alter − 161`
   - **Wichtig:** Alter ist damit ein Pflichtfeld im Athletenprofil – bisher in unserem Framework nirgends explizit als benötigter Parameter gelistet, hier nachgetragen.

1b. **BMR aus der fettfreien Masse (Cunningham), sobald eine frische Körperfettmessung vorliegt** (nicht älter als 30 Tage; nachgetragen am 29.09.2026):
   - `BMR = 500 + 22 × fettfreie Masse (kg)`, fettfreie Masse = Gewicht × (1 − Körperfett).
   - Für Sportler besser belegt als Mifflin: Thompson & Manore (1996, 37 Ausdauersportler) – von den geprüften Formeln die genaueste, innerhalb 158 kcal/Tag bei Männern und 103 kcal/Tag bei Frauen. ten Haaf & Weijs (2014, 90 Freizeitsportler, 18–35 Jahre, fettfreie Masse per Luftverdrängung, Grundumsatz per indirekter Kalorimetrie) – Cunningham traf 84,9 % der Männer und 78,4 % der Frauen auf ±10 %; Harris-Benedict, WHO, Schofield, Mifflin und Owen lagen alle unter 50 %. Auch bei älteren Sportlern und mit einer Waage gemessen: Frings-Meuthen et al. (2021, 113 Master-Athleten, 35–84 Jahre, fettfreie Masse per Bioimpedanz) – Cunningham im Mittel 4 % (Männer) bzw. 6 % (Frauen) neben dem gemessenen Grundumsatz, nur De Lorenzo genauer.
   - Geschlecht und Alter braucht die Formel nicht: sie tragen neben der fettfreien Masse kaum etwas bei (Cunningham 1980).
   - Eine Waage misst das Körperfett über den elektrischen Widerstand, der mit dem Wasserhaushalt schwankt. Deshalb zählt der Median der Messungen im Fenster, nicht die letzte.
   - Ohne frische Messung bleibt es bei Mifflin-St Jeor (Punkt 1).

2. **Strukturierte Trainingseinheiten (MET-basiert, Compendium of Physical Activities):** `kcal = MET × Gewicht(kg) × Dauer(h)`. Richtwerte: Laufen je nach Tempo ~6,5–10,5+ MET (langsames Z1/Z2 eher am unteren Ende), Krafttraining ~3,5 MET (klassisches Mehrsatztraining) bis ~6 MET (intensiv/zirkelartig), Radfahren analog sportartspezifisch gestaffelt.

3. **Alltagsaktivität/NEAT:** Über Schrittzahl oder pauschalen PAL-Faktor (1,2 sedentär bis 1,9 sehr aktiv) auf die Nicht-Trainings-Aktivität des Tages – **nicht doppelt zu den MET-Werten der strukturierten Einheiten addieren**, das war vermutlich eine Fehlerquelle (Doppelzählung von Trainings- und Alltagsaktivität).

4. **TEF (Thermic Effect of Food):** ca. 8–10 % der Gesamtsumme oben als grobe Ergänzung, kein separates Pflichtfeld.

**Konsistenzregel für die Engine (wichtig, schließt den eigentlichen Bug):** Die g/kg-Richtwerte für Kohlenhydrate/Protein (13.1, 14.1, 14.3) dürfen **nicht unabhängig von dieser TDEE-Berechnung** ausgegeben werden. Vor Ausgabe eines Tagesziels prüfen: Ergibt die Summe aus vorgeschlagenen Kohlenhydrat-/Protein-/Fettmengen einen Kalorienwert, der mehr als ~10–15 % von der Mifflin+MET-Berechnung abweicht, wird die g/kg-Vorgabe **an die tatsächliche Tagesbelastung angepasst**, nicht pauschal übernommen. Konkret: Die "6–10 g/kg"-Spanne für Kohlenhydrate gilt für hochvolumige Trainingstage – bei einem moderaten Tag wie im Beispiel liegt der korrekte Wert eher im unteren Bereich dieser Spanne oder darunter.

**Darstellung gegenüber dem Athleten:** Als **Spanne** ausgeben (analog AthleteDatas 2700–2900 kcal), nicht als exakte Einzelzahl – konsistent mit unserer bestehenden Tonalitäts-Leitplanke (10.3.2) und der Grenze aus 6.3/14.3 (Kategorien/Größenordnungen, keine Scheingenauigkeit).

### 6.4 Flaschenhals-Erkennung: Wann ist Ernährung/Schlaf der limitierende Faktor?

**Logik:** Wenn Trainingsplan korrekt befolgt wird (Adhärenz hoch, Progressionsregeln eingehalten) **und trotzdem** keine KPI-Verbesserung eintritt (Abschnitt 3), ist der Trainingsreiz wahrscheinlich nicht das Problem – dann prüft die Engine Ernährung/Schlaf **vor** einer weiteren Trainingsplan-Anpassung:

1. Trainingsadhärenz hoch (>85 % der geplanten Einheiten absolviert) **und**
2. KPI stagniert oder verschlechtert sich über 2 Testzyklen (Abschnitt 3) **und**
3. Ernährungs- (6.1) oder Schlafsignale (5.2) im gleichen Zeitraum auffällig

→ Coach-Botschaft: "Dein Training läuft plangemäß, aber deine Fortschritte stagnieren. Die Daten deuten darauf hin, dass aktuell nicht das Training, sondern Ernährung/Schlaf dein limitierender Faktor sind." Erst danach – nicht vorher – wird der Trainingsplan selbst als mögliche Ursache infrage gestellt.

---

## 7. Wettkampf-Tapering

**Fehlender Baustein bisher:** Unser 3:1-Zyklus ist für den Trainingsaufbau gedacht, nicht für die letzten 1–3 Wochen vor einem A-Wettkampf. Das braucht ein eigenes, gegenläufiges Protokoll.

### 7.1 Wissenschaftliche Basis (Mujika & Padilla, 2003; Bosquet et al., 2007 Meta-Analyse; aktuelle Meta-Analyse 2023)

- **Trainingsvolumen reduzieren um 41–60 %** – das ist die Spanne, die in der aktuellen Meta-Analyse (14 Studien) signifikante Leistungsverbesserung zeigte.
- **Intensität beibehalten, nicht reduzieren** – das ist der am konsistentesten bestätigte Faktor. Reduzierte Intensität während des Tapers verschlechtert die Ergebnisse.
- **Trainingsfrequenz nur leicht reduzieren** (max. ~20 %).
- **Dauer:** 8–14 Tage als evidenzbasierter Sweet Spot (Spanne in der Literatur: 4–28 Tage, sportartabhängig).
- **Progressiv-nichtlinearer Taper > Stufen-Taper** – graduelle statt sprunghafte Reduktion.
- Erwarteter Leistungsgewinn: im Schnitt **~3 %** (Spanne 0,5–6 %) durch positive kardiorespiratorische, metabolische, hormonelle und neuromuskuläre Anpassungen.

### 7.2 Taper-Struktur im Framework

| Phase | Zeitpunkt vor A-Wettkampf | Volumen | Intensität | Sonstiges |
|---|---|---|---|---|
| Pre-Taper-Overload | 1–2 Wochen davor | ggf. leicht erhöht | normal | Meta-Analyse: Taper nach kurzer Überlastungsphase wirkt stärker als "kalter" Taper |
| Taper-Beginn | Tag 10–14 | −20–30 % | unverändert (Schwelle/HIT bleibt) | Frequenz nahezu normal |
| Taper-Mitte | Tag 7–9 | −40–50 % | unverändert | kurze, scharfe Intervalle statt langer Tempoeinheiten |
| Taper-Ende | Tag 1–3 | −50–60 % | kurze intensive "Opener"-Reize | Fokus auf Frische, nicht auf Reizsetzung |

**Wichtige Regel für die Engine:** Der Taper überschreibt den 3:1-Zyklus vollständig – sobald ein A-Wettkampf im Zielkalender hinterlegt ist, schaltet das System auf das Taper-Protokoll um, unabhängig davon, in welcher Zyklus-Woche sich der Athlet gerade befindet.

**Level-Differenzierung:**
- Elite/Amateur mit Renn-Erfahrung: volle 8–14-Tage-Taper-Struktur wie oben.
- Einsteiger: kürzerer, einfacherer Taper (z. B. 5–7 Tage, nur Volumenreduktion, keine "Opener"-Intervalle) – die Evidenz für komplexe Taper-Protokolle stammt fast ausschließlich aus Studien mit trainierten/Elite-Athleten.

### 7.3 Wettkampf-Pacing-Strategie (neu, von AthleteData übernommen – bisherige Lücke)

**Warum das fehlt:** Taper (7.1/7.2) bringt den Athleten in Bestform bis zum Start – aber wie das Rennen selbst gepacet wird, war bisher nicht Teil des Frameworks. Das ist eine eigenständige, wichtige Ergänzung.

**Grade-Adjusted Pace (GAP) als Kernprinzip:** Bei hügeligem Streckenprofil ist "gleichmäßiges Tempo" das falsche Ziel – **gleichmäßige Anstrengung** ist es. Am Anstieg sinkt die Pace bei gleicher Anstrengung zwangsläufig, bergab steigt sie. Ein Pacing-Plan, der eine konstante Pace über eine hügelige Strecke vorschreibt, führt entweder zu Überlastung am Berg oder verschenktem Potenzial auf der Ebene/bergab.

**Umsetzung in der Engine:**
1. Bei hinterlegtem Streckenprofil (GPX-Import oder Wettkampf-Datenbank) wird die Zielpace/-power **je Streckenabschnitt** angepasst, nicht als Einheitswert für die gesamte Distanz ausgegeben.
2. Grundlage: die in Abschnitt 2/3.2 ermittelten Zonen (z. B. "Wettkampf-Effort = oberes Ende Zone 3/unteres Zone 4") werden auf jeden Streckenabschnitt nach Steigung umgerechnet.
3. Bei Radsport/MTB mit Power: direkte Wattvorgabe je Segment möglich (Anknüpfung an 9.2, Power-Priorität). Bei Laufen ohne Leistungsmesser: HF- oder RPE-basierte Effort-Vorgabe statt Pace-Vorgabe für Anstiege.
4. **Wichtig – keine Übergenauigkeit vortäuschen:** GAP-Berechnungen sind Modellschätzungen (Steigung, keine individuelle Lauf-/Fahrökonomie am Berg), keine exakte Physik – als Richtwert kommunizieren, nicht als exaktes Sollwert-Diktat.

### 7.4 Renntag: Aufwärmen und Uhr (R-155, neu 26.12.2026, Punkt 6 vom 31.12.2026)

**Warum das fehlte:** 7.2 endet am Vortag, 7.3 beginnt am Start. Was dazwischen geschieht, stand nirgends, und der Renntag kam wie ein gewöhnliches Training auf die Uhr.

**Grundsatz:** Je kürzer das Rennen, desto länger das Aufwärmen. Kurze Rennen beginnen schnell, in langen sind die ersten Kilometer das Aufwärmen. Rund 10 Minuten vor dem Start ist es fertig, danach nur noch warm bleiben.

| Rennen | Einsteiger | Amateur | Elite |
|---|---|---|---|
| Laufen bis 7 km (auch Fitness) | 10 Min, 3 Steigerungen | 15 Min, 4 Steigerungen | 20 Min, 5 Steigerungen |
| Laufen bis 12 km, oder Distanz unbekannt | 10 Min, 2 Steigerungen | 12 Min, 3 Steigerungen | 15 Min, 4 Steigerungen |
| Laufen bis 30 km | 10 Min | 10 Min, 2 Steigerungen | 15 Min, 3 Steigerungen |
| Marathon und länger | keines, die ersten 1–2 km ruhig | keines, die ersten 1–2 km ruhig | 10 Min |
| Rad: Zeitfahren, Kriterium, Rennen bis 60 km | 18 Min, 2 Antritte | 20 Min, 3 Antritte | 25 Min, 3 Antritte |
| Mountainbike Cross-Country, bis 40 km | 15 Min, 3 Antritte | gleich | gleich |
| Rad- und Mountainbike-Marathon | keines, die erste Viertelstunde ruhig | gleich | gleich |
| Triathlon Sprint und Olympisch | 12 Min Laufen, 3 Steigerungen | gleich | gleich |
| Triathlon Halbdistanz | 10 Min Laufen | gleich | gleich |
| Triathlon Langdistanz | keines, Schultern und Hüften mobilisieren | gleich | gleich |
| Hyrox | 10 Min Laufen, Mobilisation, einige Wiederholungen an den Stationen, kurze Stösse am SkiErg | gleich | gleich |
| Langlauf bis 40 km | 15 Min | 15 Min, 3 Steigerungen | 20 Min, 3 Steigerungen |
| Langlauf ab 40 km | 10 Min | gleich | gleich |
| Motocross, vor jedem Lauf | 10 Min Velo oder Rudergerät, darin 3-mal 30 Sek zügig | gleich | gleich |
| Fussball | macht das Team | gleich | gleich |

Steigerungen und Antritte dauern 20 Sekunden, dazwischen 1 Minute locker. Hat ein Athlet eine erprobte Routine, gilt sie: «Nichts Neues in Wettkampfwoche» (16.5.5).

**Im Plan und auf dem Gerät:**
1. Der Renntag ist EIN Eintrag, das Rennen, mit dem Aufwärmen darin. Nie ein zweites Training am selben Tag, auch keine «Aktivierung».
2. Auf das Gerät kommt nur das Einlaufen. Das Rennen startet der Athlet als eigene Aktivität: So stimmt die Rennzeit, und die Renn- oder Streckenfunktion des Geräts bleibt nutzbar. Wo es kein eigenes Aufwärmen gibt oder ein anderes Programm läuft (Langlauf, Motocross), steht es nur im Text.
3. Auf Wunsch, je Rennen: nur die Zielpace, Einlaufen und Rennen in einem (im Hyrox alle Läufe und Stationen als Liste), oder nichts. Das Rennen ist immer der letzte Schritt und endet mit dem Stopp, nie nach einer Distanz: Das GPS misst meist etwas mehr als die Strecke, der Schritt wäre vor dem Ziel zu Ende.
4. Eine Zielpace gibt es nur auf flacher Strecke (7.3). Auf hügeliger bräuchte es ein Band je Abschnitt (R-33). Das ist nicht gebaut, bis dahin liegt die Strecke auf dem Gerät und die Einteilung steht im Text.
5. Die Rückmeldung gilt dem Rennen, nicht dem Einlaufen. Fehlt die Aufzeichnung des Rennens, fragt der Coach einmal, wie es lief.
6. Nach dem Rennen zählt die Zeit, nicht das Tempo (Entscheid Fynn, 31.12.2026). Der Coach nennt die Zeit laut Uhr auf die Sekunde und den Abstand zum Ziel, mit dem Hinweis, dass die offizielle Zeit zählt. Das Tempo der Uhr taugt dafür nicht: Sie misst meist mehr als die Strecke, der Schnitt sieht darum schneller aus. Liegt die Uhr höchstens 5 Sekunden neben dem Ziel oder stand sie unterwegs still, gibt es bis zur offiziellen Zeit kein Urteil. Ein Ziel, das nur im Profil steht, gilt nie als verpasst. Fehlt ein Teil der Strecke, ist das Einlaufen mit aufgezeichnet oder liegt ein Triathlon nur in einzelnen Disziplinen vor, nennt der Coach keine Rennzeit.

**Evidenz:** Für das Zeitfahren auf dem Rad gibt es eine Studie: 20 Minuten Zeitfahren gelangen nach 10 oder 25 Minuten Aufwärmen mit 270 W, nach 45 Minuten mit einem harten Teil nur mit 256 und 257 W (21 trainierte Radfahrer, Tramontin et al. 2022). Alles andere in der Tabelle ist Trainerpraxis, nicht gemessen.

---

## 8. Athletik-/Krafttraining als fester Wochenbestandteil (Ausdauersportarten)

**Kurze Antwort: ja, klar befürwortet** – das ist keine Ergänzung "falls Zeit übrig ist", sondern sollte ein Standard-Baustein im Wochenplan sein, auch bei reinen Ausdauersportarten.

### 8.1 Wissenschaftliche Basis

- **Rønnestad & Mujika (2014, Review)** – konkurrierendes Krafttraining verbessert bei Ausdauerathleten nachweislich Laufökonomie, Radökonomie und Zeitfahrleistung, ohne die aerobe Kapazität zu beeinträchtigen.
- **Beattie et al. (2014, systematisches Review, Sports Medicine)** – Krafttraining verbessert die Laufökonomie signifikant bei trainierten Läufern.
- **Interferenzeffekt (Hickson, 1980) ist real, aber steuerbar** – entscheidend ist **Trainingsart und Timing**, nicht ob überhaupt Kraft trainiert wird:
  - **Maximalkraft-orientiertes Training** (wenige Wiederholungen, hohe Last bzw. explosiv/plyometrisch) zeigt **weniger Interferenz** und den größten Ökonomie-Nutzen als klassisches Hypertrophietraining (hohe Wiederholungszahlen, muskuläre Ermüdung).
  - Zeitlicher Abstand zur nächsten harten Ausdauereinheit (idealerweise 6–8h+) minimiert Interferenz.

### 8.2 Integration ins 3:1-Modell

| Level | Frequenz | Fokus | Platzierung im Zyklus |
|---|---|---|---|
| Elite/Amateur (Rad, Lauf, Triathlon, Ski, MTB) | 2×/Woche | Maximalkraft, niedrige Wiederholungszahl (3–6), Grundübungen (Kniebeuge, Kreuzheben, Ausfallschritt, Rumpf) | Nicht am Tag der HIT-Blockwoche unmittelbar vor der Schwelleneinheit; in LIT-Wochen flexibler |
| Einsteiger | 1–2×/Woche | Eigengewicht/GPP vor externer Last – Bewegungsqualität vor Last | Ganzjährig, unabhängig vom Zyklus |
| Hyrox/Fitness | ohnehin Kernbestandteil | siehe Abschnitt 4 | – |

**Für die Sport-Cocktails in Abschnitt 4 heißt das konkret:** Bei Radsport, Laufsport, Triathlon, MTB und Langlauf sollte in der App-Wochenvorlage standardmäßig ein Kraft-Slot vorgesehen sein – kein optionales Extra-Modul. **Wichtig für die Engine (Anknüpfung an 5.1):** Kraftsessions fließen mit einer eigenen TSS-Näherung in dieselbe Gesamtbelastungsrechnung wie Ausdauereinheiten ein – nicht als isoliertes Modul betrachten.

### 8.3 Konkrete Übungsauswahl (Maximalkraft-Fokus)

**Grundprinzip:** Wenige Grundübungen, hohe Qualität, 3–6 Wiederholungen bei 80–90 % 1RM (Elite/Amateur) bzw. technikgeführt mit moderater Last (Einsteiger) – **keine Hypertrophie-Programmierung** (hohe Wiederholungszahl bis zum Muskelversagen), da diese die stärkere Interferenz mit der Ausdauerleistung zeigt (8.1).

| Kategorie | Übungen (Beispiele) | Zweck |
|---|---|---|
| Bilateral, Grundlage | Kniebeuge (Front-/Rückenkniebeuge), Kreuzheben | Maximalkraft-Basis, größter Ökonomie-Transfer laut Rønnestad & Mujika |
| Unilateral | Ausfallschritt, Bulgarian Split Squat, Step-up | Sportartnähere Kraftübertragung (einbeiniger Bodenkontakt bei Laufen/Radtritt), zusätzlich Verletzungsprävention (muskuläre Dysbalancen) |
| Explosiv/Plyometrisch (Elite/Amateur, nicht Einsteiger) | Sprünge (Box Jump, Countermovement Jump), explosive Kniebeuge-Varianten | Verbesserte Kraftentwicklungsrate (RFD), relevant für Laufökonomie und Sprint-/Antrittskraft (Rad, Fußball) |
| Rumpf/Core | Plank-Varianten, Pallof Press, Suitcase Carry | Kraftübertragung Rumpf-Becken-Bein, Haltungsstabilität bei Ermüdung |
| Einsteiger-Progression | Kniebeuge/Kreuzheben zunächst mit Eigengewicht oder Kettlebell, Fokus auf Bewegungsqualität vor Zusatzlast | Technikaufbau vor Lastprogression (siehe Abschnitt 3, Progressionsregeln) |

**Dosierung:** 3–4 Übungen/Einheit, 3–4 Sätze à 3–6 Wiederholungen bei Grundübungen, 2–3 Sätze bei Zusatzübungen. Progression nach Abschnitt 3 (Doppelte Progression: erst Wiederholungen/Technik stabil, dann Last steigern).

### 8.4 Gleicher Tag, zwei Einheiten (Grundlage morgens + Athletik abends)

**Ja, wissenschaftlich sauber abbildbar – wenn Reihenfolge und Abstand stimmen.**

- **Zeitlicher Abstand:** Mind. 6–8h zwischen den Einheiten (siehe 8.1) – ein AM/PM-Split erfüllt das von Natur aus, im Gegensatz zu Rücken-an-Rücken-Einheiten.
- **Reihenfolge-Regel:** Wenn eine der beiden Einheiten die "Prioritäts-Einheit" der Woche ist (z. B. eine Schwelleneinheit oder die Blockwoche, Abschnitt 1), sollte diese **zuerst am Tag** stattfinden – vorermüdete Beine durch vorheriges Krafttraining verschlechtern nachweislich die Qualität einer nachfolgenden intensiven Ausdauereinheit. Bei reinen Z1/Z2-Grundlageneinheiten ist die Reihenfolge weniger kritisch.
- **Praktisches Standardmuster für die Engine:** Ausdauer-Grundlage morgens, Athletik abends – das deckt sich mit der Prioritäts-Regel (Ausdauer ist in den meisten unserer Zielsportarten die Leitqualität) und lässt genug Zeit für Verdauung/Energiebereitstellung dazwischen (Anknüpfung an Abschnitt 14, Peri-Workout-Nutrition).
- **Ernährungs-Kopplung:** Zwischen den beiden Einheiten sollte eine vollständige Mahlzeit mit Kohlenhydraten und Protein liegen (siehe 14.1) – das ist bei AM/PM-Splits einfacher umzusetzen als bei echten Double-Threshold-Tagen mit kurzem Abstand.
- **Für Einsteiger:** AM/PM-Doppelbelastung am selben Tag nicht empfehlen – Gesamtbelastungssteuerung ist in dieser Gruppe ohnehin schon die größere Herausforderung (Abschnitt 3, lineare Progression).
- **Persistenz der Vereinbarung (R-35, praxisrelevanter Bugfix – gilt für JEDE Art wiederkehrender Vereinbarung, nicht nur AM/PM-Kraft):** Wird eine wiederkehrende Struktur- oder Terminpräferenz explizit mit dem Athleten abgesprochen – z. B. ein AM/PM-Muster ("Di/Do: Lauf morgens, Athletik abends"), aber genauso ein einzelner wiederkehrender Termin wie **"jeden Mittwoch Social Ride"** oder eine Ausschlussregel wie "freitags nie Schwelle" –, ist das keine Einmal-Entscheidung für die aktuelle Woche, sondern ein **dauerhaftes Athleten-Trainingsskelett**. Jede künftige Wochengenerierung – auch weit in der Zukunft liegende, noch "grobe" Wochen – muss dieses Skelett zuerst abfragen und die Session-Typen (Abschnitt 1/4) hineinsetzen, statt die Wochenstruktur bei jeder Generierung neu und ggf. abweichend abzuleiten. Ohne diese Regel geht die abgesprochene Struktur genau dann verloren, wenn der Planungshorizont über die unmittelbar anstehende Woche hinausreicht – ein Vertrauensbruch aus Athletensicht, auch wenn die zugrunde liegende Wissenschaft (Session-Typen) korrekt bleibt. **Bestätigter Praxisfall:** Ein einmalig vereinbarter wöchentlicher Fixtermin (z. B. Social Ride) fiel nach einer Woche kommentarlos wieder weg – das ist exakt der Fehler, den diese Regel verhindern soll, und ein klares Zeichen, dass das Trainingsskelett aktuell nicht als eigenständige, persistente Datenstruktur existiert, sondern nur implizit im Konversationskontext der jeweiligen Woche.

---

### 8.5 Kraft-Saisonperiodisierung und Erhaltungsdosis (neu – schließt die Periodisierungs-Lücke im Athletikbereich)

**Bisherige Lücke:** Abschnitt 8 definierte das Maximalkraft-Format, aber nicht, wie sich Krafttraining **über die Saison entwickelt** – die Hyrox-Blockstruktur (16.5.4) war der erste Ansatz, hier die generische Fassung für alle Ausdauersportarten:

| Phase | Inhalt | Parameter | Wann im Makrozyklus (10) |
|---|---|---|---|
| Anatomische Anpassung | Technik lernen, Gewebe vorbereiten | 2–3×/Woche, 8–12 Wdh., moderate Last | Vorbereitungsbeginn / nach Off-Season |
| Maximalkraft | Kraftaufbau | 2×/Woche, 3–6 Wdh. @ 80–85 % 1RM, volle Pausen (bestehend, 8.1) | Frühe/mittlere Vorbereitung |
| Umwandlung (Power/Kraftausdauer) | Sportartspezifisch: explosive Varianten (Sprung-Kniebeuge, Trap-Bar-Jumps) oder Kraftausdauer (kürzere Pausen, Last halten – 16.5.4-Muster) | 1–2×/Woche | Späte Vorbereitung, wettkampfnah |
| **In-Season-Erhalt** | Maximalkraft **halten** | **1×/Woche reicht nachweislich**, gleiche Intensität, reduzierter Umfang | Wettkampfphase |

**Evidenz:** Rønnestad & Mujika (2014, Scand J Med Sci Sports, Review): Maximalkrafttraining verbessert Ökonomie und Leistung bei Rad/Lauf; Rønnestad et al. (2010): **eine** Erhaltungseinheit pro Woche hält die Kraftgewinne über die Wettkampfsaison – null Einheiten führen zum Verlust. Blagrove et al. (2018, Sports Medicine, systematisches Review): Kraft-/Plyometrie-Zusätze verbessern die Laufökonomie bei Mittel-/Langstreckenläufern. **[Evidenzgrad A]**

**Engine-Regel (R-66):** Die Kraftphase wird automatisch aus der Makrozyklus-Position (10) abgeleitet; in der Wettkampfphase wird der Kraft-Slot **nie auf null gesetzt**, sondern auf die 1×/Woche-Erhaltungsdosis – das ergänzt die bestehende "Kraft-Slot ist Standard"-Regel (8.2) um die Saisondynamik.

### 8.6 Plyometrie und Reaktivkraft (neu)

**Warum:** Plyometrisches Training verbessert die Laufökonomie zusätzlich zur schweren Kraft (Blagrove 2018) und ist für Sprung-/Sprintanteile (Fußball, Ski, Hyrox-Stationen, MX-Absprünge) direkt leistungsrelevant. Bisher nur implizit vorhanden (Steigerungsläufe, RF-15-Impact).

**Progression (verbindlich, verletzungspräventiv):**
1. **Stufe 1 – Landing/Absorption:** beidbeinige Landungen, Sprungseil, geringe Höhe (Einstieg, 2–4 Wochen)
2. **Stufe 2 – Reaktiv beidbeinig:** Counter-Movement-Sprünge, niedrige Hürden, ~40–60 Bodenkontakte/Einheit
3. **Stufe 3 – Reaktiv einbeinig/sportartnah:** Sprünge einbeinig, Richtungswechsel, bis ~80–100 Kontakte/Einheit
- Immer **frisch** (Einheitenbeginn oder eigener Tag, nie ans Ende einer harten Einheit), harte Untergründe meiden zu Beginn, Bodenkontakte zählen als Dosierungsgröße.
- **Einsteiger:** nur Stufe 1–2. **Masters (≥50):** Progression langsamer, Stufe 3 nur bei etablierter Kraftbasis – Sehnengewebe adaptiert langsamer als Muskulatur.

**Engine-Regel (R-67):** Plyometrie wird als eigener Baustein im Kraft-Slot geführt (10–15 Min), Bodenkontakte werden gezählt und in die Belastungssumme (R-20-Logik) einbezogen; Stufenwechsel nur nach beschwerdefreien 2–4 Wochen der Vorstufe.

### 8.7 Verletzungsprävention durch Krafttraining (neu – die stärkste Einzelevidenz im Kraftbereich)

**Kern-Evidenz:** Lauersen et al. (2014, BJSM, Meta-Analyse, >26.000 Teilnehmer): Krafttraining reduziert akute Sportverletzungen auf **weniger als ein Drittel** und Überlastungsverletzungen um **fast die Hälfte** – der stärkste bekannte präventive Trainingseffekt überhaupt. Petersen et al. (2011, Am J Sports Med, RCT): Nordic Hamstring Curls reduzieren Hamstring-Verletzungen im Fußball um ~60–70 %. **[Evidenzgrad A]**

**Engine-Umsetzung (R-68):**
- Der Kraft-Slot (8.2) wird gegenüber dem Athleten explizit **auch als Verletzungsschutz** begründet, nicht nur als Leistungsbaustein – das erhöht die Adhärenz gerade bei Ausdauerathleten, die Krafttraining als "Zeitverlust" empfinden.
- **Sprint-/Pivot-Sportarten (Fußball, Ski, Hyrox, MX):** Nordic Hamstring Curls (progressiv, 1–2×/Woche) als fester Bestandteil des Kraft-Slots für **alle** Athleten – das erweitert das bisherige ACL-Programm (RF-14, Athletinnen) geschlechtsneutral um die Hamstring-Komponente.
- Bei Injury-Risk-Flag (5.4) mit muskuloskelettalem Muster (15.4): Präventionsanteil des Kraft-Slots wird **erhöht statt gestrichen** – Kraft ist in dieser Situation Teil der Lösung, nicht der Last.


---

## 9. Datenquellen-Policy: Strava & Körperkomposition

### 9.1 Strava

- **Aktivitätsdaten (GPS, HF, Power, Segmente) als Quelle nutzen** – ergänzt unsere Zwischen-Signale (siehe 3.1).
- **Segment-Ergebnisse und persönliche Bestzeiten (PBs) aktiv übernehmen** – nicht nur zur Anzeige, sondern als zusätzlicher Datenpunkt für den Fortschritts-Trend aus 3.1. Ein neuer PB auf einem gewählten Referenz-Segment ist ein valides, nutzerverständliches Fortschrittssignal.
- **Strava Athlete Intelligence als Motivations-/Feedback-Kanal, nicht als Rechengrundlage:** Die Funktion liefert generative KI-Zusammenfassungen zu Pace/HF/Power/"Relative Effort" – nützlich als zusätzliches, nutzerfreundlich formuliertes Feedback, aber wie der Relative-Effort-Score selbst nicht transparent nachvollziehbar. Empfehlung: Athlete-Intelligence-Texte optional als ergänzende Motivation anzeigen, unsere eigene transparente Berechnung (CTL/ATL/TSB, 5.1) bleibt aber die einzige Basis für Trainingsentscheidungen.
- **Stravas eigenen Fitness & Freshness-/Relative-Effort-Score nicht übernehmen** – die Berechnung ist nicht offengelegt (Black Box), unser transparentes CTL/ATL/TSB-Modell (5.1) bleibt die einzige Wahrheitsquelle für Belastungssteuerung, um widersprüchliche Zahlen zu vermeiden.

### 9.2 Wattbasierte Steuerung – Priorität, wo verfügbar

**Grundregel für die Engine:** Wo ein Powermeter vorhanden ist (Rad/MTB durchgängig, Laufen zunehmend über Stryd & Co.), soll **Power die primäre Steuergröße sein, vor Pace und vor Herzfrequenz** – in dieser Prioritätsreihenfolge:

1. **Power** (wo verfügbar) – reagiert ohne Verzögerung, unbeeinflusst von Hitze/Ermüdungsdrift/Koffein, direkt objektiv.
2. **Pace/Tempo** (falls kein Powermeter) – zweitbeste Objektivität, aber wind-/geländeabhängig.
3. **Herzfrequenz** – am störanfälligsten (Decoupling durch Hitze, Ermüdung, Kaffee, Schlafmangel), aber immer verfügbar und daher die Rückfalloption.

**Praktische Konsequenz:** Zonenmodell (Abschnitt 2) und Testprotokolle (3.2) sollten, wo Power verfügbar ist, primär Watt-Zonen ausgeben und HF/Pace nur sekundär als Kontrollwert anzeigen – nicht umgekehrt.

### 9.3 Ausnahme von der HF-Priorität: MX und Fußball (RPE als gleichwertige, nicht nachrangige Steuergröße)

**Bisherige Lücke:** Die generische Prioritätsreihenfolge oben (Power > Pace > HF, mit RPE nur als Rückfall) passt nicht auf alle Sportarten – bei MX und Fußball gibt es sportartspezifische Gründe, RPE **nicht** als Notlösung, sondern als methodisch eigenständig berechtigte Steuergröße zu behandeln.

- **MX:** Herzfrequenz ist beim Fahren durch isometrische Lenker-Haltearbeit ("Arm Pump"), Adrenalin/Erregung (Sprünge, Sturzrisiko) und Hitzestau in der Schutzausrüstung verzerrt – ein hoher Puls spiegelt hier nicht zuverlässig aerobe Belastung wider. Ein Pulsgurt liefert trotzdem sinnvolle Zusatzdaten (Trend, 5.7), ist aber **keine Voraussetzung** für sauberes Training – RPE ist die primär geeignete Steuergröße für MX-spezifische Fahreinheiten. Für die Rad-Grundlage-Anteile (16.4) gilt dagegen die normale Powermeter-Priorität wie oben.
- **Fußball:** Session-RPE (RPE × Dauer, 5.3) wurde ursprünglich für Mannschaftssportarten entwickelt und validiert (Foster et al.) – keine Ersatzlösung, sondern eine eigenständig gut belegte Methode für intermittierende, technisch geprägte Belastung. GPS-/Brustgurt-Vests liefern zusätzliche Objektivität, sind aber nicht Voraussetzung.

**Engine-Regel:** Für MX-Fahreinheiten und Fußball-Spielformen wird RPE **standardmäßig gleichrangig mit HF** behandelt, nicht als Rückfalloption bei fehlendem Sensor – im Gegensatz zur generischen Priorität in 9.2 oben.

### 9.3 Körperkomposition (z. B. Hume Health via Apple Health)

- **Opt-in, nicht Standard.**
- **Monatlich statt wöchentlich** – BIA-Messwerte schwanken tagesaktuell stark (Hydration, Tageszeit); ein Monats-Trend ist aussagekräftiger als Wochenwerte, die größtenteils Rauschen sind.
- **Gewicht/BMI nicht prominent darstellen** – BMI unterscheidet nicht zwischen Muskel- und Fettmasse und ist für Athleten wenig aussagekräftig; falls überhaupt angezeigt, Fokus auf Muskelmasse-Trend statt Gewicht/Fett.
- **Nie automatisch mit Leistungsempfehlungen verknüpfen** (z. B. "weniger Gewicht = bessere Watt/kg") – Konfliktpotenzial mit dem RED-S-Screening in Abschnitt 6; Gewichtsfokus ist ein bekannter Risikofaktor für gestörtes Essverhalten, gerade in Kombination mit Leistungs-Tracking.

---

## 10. Makrozyklus / Jahresplanung (übergeordnete Ebene über Abschnitt 1)

**Warum das fehlt:** Der 3:1-Mesozyklus (Abschnitt 1) definiert *wie* trainiert wird, aber nicht *wann welche Phase im Jahr* überhaupt greift. Ohne Makrozyklus weiß die Engine nicht, ob gerade Grundlagen- oder Wettkampfperiode ist.

### 10.1 Klassisches Phasenmodell (Bompa)

| Phase | Dauer (Richtwert) | Inhalt | Bezug zu unseren Abschnitten |
|---|---|---|---|
| Übergangsperiode (Off-Season) | 2–4 Wochen | Aktive Erholung, kein strukturierter Zyklus, Grundlagenbewegung frei wählbar | – |
| Vorbereitungsperiode (allgemein) | 6–12 Wochen | Aerobe Basis, Techniktraining, Kraftaufbau (Abschnitt 8) | 3:1-Zyklus mit HIT-Wochen konservativer dosiert |
| Vorbereitungsperiode (spezifisch) | 6–10 Wochen | Sportartspezifische Intensität steigt, Double-Threshold-Format etabliert sich | volle 3:1-Anwendung (Abschnitt 1) |
| Wettkampfperiode | variiert (Saisonlänge) | 3:1-Zyklen laufen weiter, unterbrochen von B/C-Wettkämpfen und dem A-Wettkampf-Taper | Abschnitt 1 + Abschnitt 7 (Taper) |
| Transition zurück in Übergangsperiode | 1–2 Wochen | Volumen-/Intensitätsabbau nach Saisonende | – |

### 10.2 Mehrere Wettkämpfe pro Saison (B-/C-Rennen)

Unser Taper-Protokoll (Abschnitt 7) gilt nur für den A-Wettkampf. Für dazwischenliegende Rennen:

| Rennkategorie | Strategie |
|---|---|
| A-Wettkampf (Saisonhöhepunkt) | Voller 8–14-Tage-Taper (Abschnitt 7) |
| B-Wettkampf (wichtig, aber nicht Saisonziel) | Mini-Taper: 3–5 Tage Volumenreduktion (~30 %), Intensität unverändert |
| C-Wettkampf (Testwettkampf/Trainingsrennen) | Kein Taper – als harte Trainingseinheit in den laufenden 3:1-Zyklus integrieren |

**Für die Engine:** Mehrfach-Periodisierung (2–3 Peaks/Saison) erfordert, dass Nutzer mehrere A-Wettkämpfe im Kalender markieren können – der Makrozyklus wiederholt dann Vorbereitung→Wettkampf→kurze Transition statt nur einmal pro Jahr.

### 10.3 Rückwärts geplanter CTL-Zielpfad vom Renndatum (neu, von AthleteData übernommen)

**Bisherige Lücke:** Abschnitt 10.1/10.2 legen die Phasenstruktur fest, aber nicht, **wie viel CTL-Aufbau bis wann nötig ist**, um am A-Wettkampf-Tag in Zielform zu sein. Ohne das kann die Engine nicht beurteilen, ob das aktuelle Trainingstempo überhaupt reicht.

**Prinzip:**
1. Bei Anlage eines A-Wettkampfs (Abschnitt 7/10.2) wird aus Sportart, Distanz und Zielzeit ein **Ziel-CTL für den Renntag** abgeleitet (grobe Richtwerte aus Erfahrungswerten vergleichbarer Athleten/Distanzen, keine exakte Wissenschaft – transparent als Schätzung kommunizieren, nicht als Fakt).
2. Aus aktuellem CTL, verbleibenden Wochen bis zum Renntag und der Progressionsregel (max. +10 %/Woche, Abschnitt 3) wird eine **Ziel-Trajektorie** berechnet.
3. **Realitäts-Check statt Zwang:** Liegt das rechnerisch nötige CTL-Wachstum über der max. 10 %-Regel, wird das dem Nutzer **transparent gemeldet** ("Um dein Ziel-CTL bis zum Renntag zu erreichen, müsstest du schneller aufbauen, als unsere Sicherheitsregel erlaubt – realistischer ist [angepasstes Ziel] oder eine spätere Zieldistanz") statt die Progressionsregel stillschweigend zu überschreiben. Sicherheit (Abschnitt 3, Verletzungsprävention) hat Vorrang vor dem Erreichen eines rechnerischen Ziel-CTL.
4. Trajektorie wird nach jedem Test/Deload-Zyklus (Abschnitt 1) neu berechnet, nicht einmalig am Anfang festgelegt.

### 10.3.1 CTL-Delta als wöchentlicher Auslöser (Nachschärfung, Praxisbeispiel bestätigt Bedarf)

**Präzisierung zu Punkt 3/4 oben:** Der CTL-Zielpfad ist zwar der übergeordnete Kompass (siehe unten), soll aber auf **Wochenebene aktiv** in die Zyklus-Steuerung eingreifen – das war bisher zu vage formuliert. Konkret:

- **Wöchentlicher Soll-Ist-Vergleich:** Tatsächliches CTL-Wachstum der letzten 7 Tage gegen die nötige Rampe aus der Zieltrajektorie (Punkt 2 oben) prüfen.
- **Läuft der Athlet der Trajektorie klar voraus** (z. B. deutlich über der nötigen Wochenrampe, kombiniert mit Completion-Rate <90 % oder auffälligen Recovery-Signalen aus 5.2): Die ohnehin im 3:1-Zyklus vorgesehene Deload-Woche (Abschnitt 1) wird **bestätigt oder vorgezogen**, nicht als zusätzliche Kürzung obendrauf, sondern als bewusstes Abbauen des aufgebauten Puffers.
- **Läuft der Athlet der Trajektorie hinterher:** Kein Nachholen durch Regelbruch (Progressionsregel aus Abschnitt 3 bleibt Obergrenze), sondern wie in Punkt 3 oben transparent melden und Ziel/Zeitplan realistisch anpassen.
- **Abgrenzung zu 15.1 bleibt bestehen:** Das ist weiterhin **kein tägliches Gate** – Z1/Z2-Einheiten werden dadurch nicht tagesaktuell reduziert, sondern es beeinflusst nur, ob die nächste planmäßige Zyklus-Woche (Abschnitt 1) als Aufbau- oder Deload-Woche läuft.

### 10.3.2 Tonalitäts-Leitplanke bei der Kommunikation

Die zugrunde liegende Ziel-CTL-Schätzung (Punkt 1 oben) bleibt ein Erfahrungswert, keine exakte Berechnung. Entsprechend vorsichtig soll auch die Nutzer-Kommunikation bleiben: **"Du liegst aktuell im Plan"** statt einer scheinbar exakten Aussage wie "komfortabel auf Kurs bis CTL 42 am [Datum]" – letzteres suggeriert eine Genauigkeit, die die Schätzung nicht hergibt.

**Warum als Ergänzung, nicht als Ersatz:** Der 3:1-Zyklus (Abschnitt 1) bleibt die eigentliche Wochensteuerung – der CTL-Zielpfad beeinflusst, **welche Art Zyklus-Woche** ansteht (10.3.1), greift aber nicht in einzelne Tagesentscheidungen ein (das bleibt Abschnitt 5/16).

---

## 11. Return-to-Training nach Pause

**Problem:** Nach Unterbruch (Krankheit, Verletzung, Urlaub) am alten Belastungspunkt weiterzumachen ist einer der häufigsten Verletzungs-/Rückfallauslöser – unser 10 %-Progressionsregel (Abschnitt 3) gilt für den Aufbau, nicht für den Wiedereinstieg.

### 11.1 Physiologische Basis

VO2max und Trainingsanpassungen beginnen bereits ab ca. 2 Wochen Pause messbar abzunehmen, deutlicher ab 3–4 Wochen. Der Wiedereinstieg darf daher **nicht** am zuletzt trainierten Niveau ansetzen.

### 11.2 Differenzierung nach Ursache

| Ursache | Kriterium für Wiedereinstieg | Vorgehen |
|---|---|---|
| Erkältung/leichter Infekt | Symptome nur "oberhalb des Halses" (Schnupfen, leichter Halskratzen), kein Fieber | Leichtes Training möglich, Intensität meiden bis symptomfrei |
| Fieber/Infekt "unterhalb des Halses" (Husten, Gliederschmerzen, Fieber) | Symptomfrei seit mind. 48h | Kompletter Trainingsstopp bis dahin, danach graduierter Wiedereinstieg |
| Verletzung | Ärztliche/physiotherapeutische Freigabe | Belastungssteuerung nach Fachperson, App pausiert automatische Progression |
| Geplante Pause (Urlaub, Lebensumstände) | – | Volumenbasierter Wiedereinstieg wie unten |

**Krankheit als Zustand (R-122, 22.12.2026):** krank → Freigabe offen → Wiedereinstieg → frei. Die Freigabe gibt nur der Athlet («48 Stunden beschwerdefrei»), nie gute Nachtwerte oder verstrichene Zeit. Solange der Zustand «krank» oder «Freigabe offen» ist, steht nichts über locker im Plan. Dauern die Symptome länger als 10 Tage oder kommen sie nach dem Einstieg zurück, kommt Intensität erst nach einer bestätigten Abklärung durch eine Fachperson zurück.

**Rückfall (R-123, 22.12.2026):** Kehrt eine Beschwerde in derselben Region innert 8 Wochen zum zweiten Mal zurück, reicht ein bestandener Belastungstest nicht mehr: Intensität in dieser Sportart erst nach einer bestätigten Abklärung. Sechs Wochen nach «frei» bleiben die Bausteine gesperrt, die diese Region am meisten belasten (Wade, Achillessehne, Fuss: Sprünge, Sprints, schnelles Bergablaufen).

### 11.3 Graduierter Wiedereinstieg (Engine-Regel)

- Start bei **~50–70 % des Vor-Pause-Volumens**, nicht bei 100 %.
- Steigerung um max. 10 %/Woche zurück zum Ausgangsniveau (gleiche Regel wie Abschnitt 3, aber vom reduzierten Startpunkt aus).
- **Intensität (HIT/Schwelle) erst nach 1–2 Wochen** wieder einführen, Volumen zuerst stabilisieren. Nach einer Krankheit dauert der Einstieg so lange wie die Krankheit, mindestens 3 und höchstens 14 Tage; das erste Drittel ist kurz und locker (R-122).
- **Umfang nach einer Krankheit unter 14 Tagen (R-160, Ergänzung von Fynn, 28.12.2026):** Er kommt in zwei Stufen zurück, gemessen am Schnitt der letzten normalen Wochen (Abschnitt 3). Während des Einstiegs sind es rund 60 % und nur Grundlage, bei Symptomen nur oberhalb des Halses rund 70 %. Danach gleich lang rund 90 % (100 %) und wieder Intensität, dann die normale Steigerung bis zum Wochenziel. Nach einer Woche Krankheit ist das je eine Woche. Diese Stufen gehen einer Vorgabe und einem Trainingslager vor. Ab 14 Tagen Pause gilt der Start bei 50–70 % wie oben, und immer gilt das Strengere.
- **Nach einer Beschwerde in einer Sportart mit Stossbelastung (R-124):** durchgehend locker, die längste Einheit wächst je Woche von 30 über 40 und 50 auf 60 Minuten. Obergrenze ist der Stand vor der Verletzung. Eine Einheit wird nie mit Gehen auf eine Zieldauer aufgefüllt.
- **Umfang nach einer Verletzung (R-162, Entscheid Fynn, 31.12.2026):** Der Weg zurück beginnt bei rund 60 % des Umfangs vor der Verletzung und wächst um 10 % je Woche (unter 4 h um 30 Min), bis der alte Umfang wieder erreicht ist. Wer stattdessen ab den schwachen Wochen danach steigert, braucht ein Vielfaches der Zeit.
  - Die nächste Stufe kommt erst nach einer Woche, in der mindestens 85 % der letzten geschafft wurden. Nach zwölf Wochen gilt wieder die normale Steigerung. Beide Zahlen sind Startwerte, keine Studie nennt sie.
  - Der ganze Umfang beginnt mit der ersten vollen Woche, in der nichts mehr einschränkt.
  - **Eine Sportart mit Stossbelastung, die eingeschränkt war, hat ihre eigene Wochengrenze.** Sie beginnt mit der Freigabe bei rund 60 % ihrer eigenen Minuten davor und wächst um 10 %, mindestens um 15 Minuten je Woche. So landet der zurückkehrende Umfang nicht allein auf der Stelle, die verletzt war.
  - Verletzungen mit höchstens acht Wochen Abstand gehören zusammen: Es zählt der höchste Umfang vor einer davon, nicht der kleine zwischen zwei Rückfällen.
  - Es ist eine Obergrenze, kein Auftrag. Das Wochenziel, die Länge der einzelnen Einheit (R-124) und die Sperre der Intensität (R-123) gelten daneben weiter.
- 3:1-Zyklus pausiert während des Wiedereinstiegs, genau wie beim Taper (Abschnitt 7) überschreibt eine aktive "Return"-Phase den regulären Zyklus-Plan. **Nach einer Verletzung bleiben die Entlastungswochen (R-162, 31.12.2026):** Der Weg zurück kann viele Wochen dauern, und die Entlastung misst sich an der zuletzt geschafften Stufe.

### 11.4 Langer Wiedereinstieg & Einsteiger: Fundamentphase mit definiertem Ende (Graduierungs-Logik – schließt bestätigte Lücke)

**Bestätigtes Problem aus der Testphase:** Ein Wiedereinsteiger blieb ~6 Monate in der Fundament-/Vorsichtslogik (0 % Z4/Z5 über den gesamten Zeitraum), weil der Status "Wiedereinstieg" die Qualitätsreize zwar korrekt herunterregelte, aber **kein Exit-Kriterium** definiert war – die Schutzregel lief unbegrenzt weiter, die Z4/Z5-Schwäche des Athleten blieb unbearbeitet. Gleiche Fehlerklasse wie der Trainingsskelett-Bug (R-35): ein Zustand ohne definierten Übergang.

**Abgrenzung:** 11.3 regelt kurze Pausen (Tage bis wenige Wochen). Für lange Pausen (Monate/Jahre) und echte Einsteiger gilt eine **Fundamentphase** – sie ist Mittel zum Zweck (Gewebetoleranz, aerobe Basis), nie Dauerzustand.

**Graduierungs-Kriterien (primär – Kriterien vor Kalender):** Der Vorsichts-Status endet, sobald über die letzten 4–6 Wochen gleichzeitig gilt:
1. Completion ≥85–90 % ohne muskuloskelettales Flag (5.4/15.4),
2. Z1/Z2-Qualität stabil (Decoupling <5 % auf langen Einheiten, EF stabil oder steigend),
3. die wöchentliche Schwelleneinheit wird problemlos toleriert.

Dann Übergang in die reguläre Steuerung: R-51-Verteilung, R-52-Rotation **inklusive Über-Schwellen-Formaten**, bei Masters zusätzlich R-83.

**Zeit-Leitplanken (sekundär):** Wiedereinsteiger mit Trainingshistorie: typisch **8–16 Wochen** – die Re-Adaptation ist nachweislich schneller als der Erstaufbau (Detraining-/Retraining-Literatur: Mujika & Padilla 2000). *(Repo-Hinweis 11.11.2026: die Abstracts beider Teile belegen den Verlust der Anpassungen und dass VO2max bei Trainierten über den Werten Untrainierter bleibt; dass der Wiederaufbau schneller geht als der Erstaufbau, steht dort nicht ausdrücklich. Die 8–16 Wochen bleiben eine Leitplanke, siehe Quellenhinweis in 18.)* **Spätestens nach ~6 Monaten** erzwingt die Engine eine aktive, begründete Entscheidung (graduieren oder dokumentierter Grund wie Verletzung/Instabilität) statt stiller Verlängerung. Echte Neulinge: lineare Progression nach R-03 darf länger dauern (6–12 Monate), enthält aber von Beginn an neuromuskuläre Kontakte (Strides/V3, moderate Tempo-Einheit alle 2–3 Wochen gemäß Einsteiger-Cocktails, Abschnitt 4) – "Fundament" heißt nie monatelang 0 % oberhalb Z3. Die verbreitete Faustregel "3–6 Monate Wiedereinstiegs-Vorsicht" ist damit als **obere Leitplanke** abgebildet, nicht als Standarddauer – sie stammt aus der Trainer-Praxis, nicht aus der norwegischen Methodik (diese setzt das Fundament voraus, definiert den Wiedereinstieg aber nicht).

**Fundament-Fallen-Guard (R-86):** Unabhängig vom Status gilt: **>12 Wochen ohne einen einzigen Z4/Z5-Reiz bei unauffälligen Signalen** löst ein Audit-Flag an Coach und Athlet aus ("Die Vorsichtsphase läuft ungewöhnlich lange – Kriterienprüfung fällig"), analog zur Flaschenhals-Logik (6.4), Kommunikation im 5.10-Muster mit Klartext-Begründung. Damit kann der beobachtete Fehler (6 Monate unbemerkt) strukturell nicht mehr auftreten – der Zustand wird nach spätestens 12 Wochen sichtbar.

---

## 12. Overreaching vs. Übertrainingssyndrom (Begriffsklärung, ergänzt 5.4)

**Wichtig für die Nutzer-Kommunikation:** Unser Injury-Risk-Flag (5.4) reagiert aktuell einheitlich mit Volumenreduktion – das ist richtig für die erste Stufe, aber es fehlt die Unterscheidung, ab wann ein reines Trainingssignal zu einem ernsthafteren Zustand wird.

### 12.1 Drei Stufen (ECSS/ACSM-Konsensus, Meeusen et al. 2013)

| Stufe | Erholungsdauer | Charakteristik | Auslöser in unserem Framework |
|---|---|---|---|
| **Functional Overreaching (FOR)** | Tage | Geplant, gewollt – Teil der HIT-Blockwoche (Abschnitt 1); führt nach Erholung zu Leistungssteigerung (Superkompensation) | Normale Blockwoche |
| **Non-Functional Overreaching (NFOR)** | Wochen bis Monate | Ungeplant, Leistung stagniert/sinkt trotz fortgesetztem Training | Injury-Risk-Flag (5.4) tritt **wiederholt** über mehrere Wochen auf |
| **Übertrainingssyndrom (OTS)** | Monate bis Jahre | Diagnose durch Ausschluss, kein zuverlässiger Einzel-Biomarker vorhanden | Nur durch Fachperson feststellbar, nicht durch die App |

### 12.2 Konkrete Ergänzung zur Engine-Logik (5.4/5.5)

- **1× Injury-Risk-Flag** → Standardreaktion wie bisher (Volumenreduktion 10–20 %, Abschnitt 5.4). Das ist im Rahmen von FOR völlig normal, besonders in/nach der Blockwoche.
- **Flag tritt 3+ Wochen in Folge auf, trotz Reduktion keine Erholung der KPIs** → Eskalation zu einem "NFOR-Hinweis": deutlich stärkere Reduktion (nicht nur 10–20 %, sondern vollständige Entlastungswoche) + expliziter Hinweis, ärztlichen/sportmedizinischen Rat einzuholen.
- Die App **diagnostiziert nie OTS selbst** – das deckt sich mit dem gleichen Vorsichtsprinzip wie beim RED-S-Screening (Abschnitt 6): Muster erkennen und an Fachperson verweisen, nicht labeln.

---

## 13. Wettkampf-Fueling: Kohlenhydratstrategie während langer Belastungen

Relevant für Triathlon, Rad, Lauf (v. a. Distanzen >90 Minuten).

### 13.1 Evidenzbasierte Richtwerte (Jeukendrup et al.)

| Belastungsdauer | Kohlenhydrat-Ziel | Format |
|---|---|---|
| < 60 min | Meist nicht nötig | – |
| 60–120 min | 30–60 g/h | Einzelquelle (Glukose) ausreichend |
| > 120 min | 60–90 g/h | **Multiple Transportable Carbohydrates** (Glukose:Fruktose, meist 2:1) nötig, da ein einzelner Transporter (SGLT1) bei ~60 g/h saturiert |
| Ultra-Ausdauer, gut "darmtrainiert" | bis 90–120 g/h | Nur nach gezieltem Gewöhnungsprozess |

### 13.2 Gut-Training als eigener Trainingsbaustein

- Hohe Kohlenhydrat-Aufnahmeraten müssen **trainiert** werden (Darmtoleranz), genau wie Muskulatur/Herz-Kreislauf-System.
- Empfehlung: 1× pro Woche eine lange Einheit als "Fueling-Praxis" nutzen, Zielmenge in ca. 10 g/h-Schritten alle 1–2 Wochen steigern.
- Sollte **in den 3:1-Zyklus integriert** werden – idealerweise in einer der langen LIT-Einheiten, nicht während der HIT-Blockwoche.

### 13.3 Carb-Loading vor dem A-Wettkampf (Anknüpfung an Abschnitt 7, Taper)

- 36–48h vor dem Wettkampf: 8–12 g/kg Körpergewicht/24h.
- Zusätzlich 1–4 g/kg in der letzten Mahlzeit 1–4h vor Start.

### 13.4 Konkreter Fueling-Befehl während langer Einheiten (nicht nur Wettkampf)

**Ziel:** Zwei Effekte gleichzeitig – Glykogenspeicher während des Trainings nicht vollständig leeren (verzögert sonst Erholung/nächste Einheit) **und** den Darm für die Wettkampfaufnahme trainieren (13.2).

| Zeitpunkt in der Einheit | Befehl |
|---|---|
| Start (Belastung < 60min geplant) | Kein Fueling nötig, ausreichend gefüllte Speicher vorausgesetzt |
| Ab ca. 45–60min bei Einheiten >90min | Beginn der Kohlenhydratzufuhr **bevor** ein Hungergefühl/Leistungsabfall spürbar wird – zu spät starten ist der häufigste Fehler |
| Danach | Alle 15–20min eine kleine, gleichmäßige Portion statt einer großen Menge auf einmal – bessere Verträglichkeit, konstantere Blutzuckerkurve |
| Bei geplanten Schwellen-/HIT-Anteilen innerhalb der langen Einheit | Fueling-Timing so legen, dass die Kohlenhydratzufuhr **vor** dem intensiven Abschnitt erfolgt, nicht währenddessen (Aufnahme bei hoher Intensität schwieriger) |

**Für die Engine:** Bei jeder geplanten Einheit >90min automatisch eine Fueling-Erinnerung mit konkretem Zeitpunkt in den Trainingsplan einbauen (nicht nur als generelle Empfehlung in der App-Doku, sondern als Push-Reminder während der Einheit, wo technisch möglich).

### 13.5 Streckenprofil-gekoppeltes Fueling für den Wettkampf (neu, von AthleteData übernommen)

**Ergänzung zu 13.4 speziell für den A-Wettkampf:** Wenn ein GPX-Streckenprofil hinterlegt ist (Anknüpfung an 7.3, Pacing-Strategie), wird das generische Zeitfenster-Schema aus 13.4 um die Topografie ergänzt:

- **Fueling bevorzugt vor/an Anstiegen einplanen**, nicht während – Kohlenhydrataufnahme bei hoher Anstrengung (steiler Anstieg) ist schwerer verträglich, siehe 13.4.
- **Flache/bergab-Abschnitte als "Ess-Fenster"** markieren – dort ist die Atmung ruhiger, Aufnahme fällt leichter.
- Gilt als **Verfeinerung**, nicht als Ersatz der zeitbasierten Grundregel (13.4) – bei fehlendem Streckenprofil bleibt das reine Zeitfenster-Schema die Basis.

---

## 14. Peri-Workout-Nutrition & Hydration/Elektrolyte (getrennte Themen)

### 14.1 Peri-Workout-Nutrition (rund um harte Einheiten, v. a. HIT-Blockwoche)

- Kein starres "30-Minuten-anaboles-Fenster" – das ist überholt; das relevante Zeitfenster für Glykogen-/Proteinresynthese ist mehrere Stunden breit.
- Richtwert nach harter Einheit: **~1,0–1,2 g/kg Kohlenhydrate + 0,3–0,4 g/kg Protein** zur Unterstützung von Glykogen-Wiederauffüllung und Muskelreparatur.
- **Besonders relevant bei Double-Threshold-Tagen** (zwei Einheiten am selben Tag, Abschnitt 1): Das Zeitfenster zwischen den Einheiten ist kurz – hier sollte die App gezielt an schnelle Wiederauffüllung erinnern, nicht erst am Abend.

### 14.2 Hydration & Elektrolyte (getrennt von Kalorienbilanz, Abschnitt 6)

- **Individualisiert statt fixe Trinkmenge**: Schweißverlust per Vorher-/Nachher-Körpergewicht bei langen Einheiten schätzen (1 kg Gewichtsverlust ≈ 1 l Flüssigkeitsdefizit).
- **> 2 % Körpergewichtsverlust** während der Belastung gilt als leistungsrelevante Schwelle.
- **Natrium individuell**, nicht pauschal – Schweißnatriumverlust variiert stark (~300–700 mg/l), "Salty Sweater" brauchen deutlich mehr als der Durchschnitt.
- **Warnung vor Überkonsum**: Zu viel Trinken relativ zum tatsächlichen Verlust ist bei langen Wettkämpfen ein reales Risiko (Hyponatriämie) – die App sollte nicht pauschal "mehr trinken" empfehlen, sondern auf individuelle Schweißrate hinweisen.

### 14.2.1 Tagesflüssigkeitsbedarf-Formel (bisher fehlend – analog 6.5 TDEE)

**Kein einzelnes "Goldstandard"-Formel wie bei Kalorien** – Schweißrate variiert individuell so stark (teils Faktor 2–3 zwischen Personen bei gleichen Bedingungen), dass jede Formel nur eine grobe Annäherung liefert. Trotzdem transparent statt Blackbox:

1. **Basis (sedentär, EFSA-Richtwert):** `30–35 ml/kg Körpergewicht/Tag`
2. **Hitze-/Klima-Zuschlag – nach tatsächlicher Expositionsdauer, nicht nach Tageshöchsttemperatur:** Bei Temperaturen >30°C, **skaliert auf die Stunden tatsächlicher Hitzeexposition** (Arbeitsweg, Outdoor-Zeit), nicht pauschal auf den ganzen Tag angewendet, wenn z. B. ein klimatisierter Bürojob den Großteil des Tages abdeckt:
   - Volle Expositionszeit (>4h/Tag in der Hitze): +500–1.000 ml
   - Teilweise Exposition (~1–2h/Tag, z. B. Arbeitsweg bei Bürojob): +150–350 ml (anteilig runterskaliert)
   - **Luftfeuchtigkeit mitberücksichtigen, wo Daten verfügbar** (z. B. aus Wetter-API): Hohe Luftfeuchtigkeit bei gleicher Temperatur erhöht die tatsächliche Hitzebelastung deutlich (Schweiß verdunstet schlechter) – trockene 38°C sind physiologisch etwas anderes als schwüle 38°C.
3. **Trainingszuschlag (separat, sportartunabhängig von 1/2) – nach tatsächlicher Temperatur zum Trainingszeitpunkt, nicht Tageshöchsttemperatur:** Ein Morgentraining bei 23°C im schattigen Wald hat eine völlig andere Schweißrate als eine Mittagseinheit bei 38°C in der Sonne – auch wenn beides "derselbe Tag" ist. Richtwerte gestaffelt nach **tatsächlicher Trainingsbedingung**:
   - Kühl/moderat (<25°C, Schatten/Wald): 500–750 ml/h bei moderater Intensität
   - Warm/direkte Sonne (25–32°C): 750–1.250 ml/h
   - Heiß (>32°C): 1,5–2,5 l/h bei intensiver Belastung
   - **Wo möglich durch individuelle Schweißratenmessung ersetzen** (Vorher-/Nachher-Gewicht, siehe oben), da die pauschalen Werte nur einen Bereich von ±20–30 % Genauigkeit haben.

**Engine-Regel:** Die drei Bausteine **stapeln sich** (nicht nur der höchste Einzelwert zählt), aber Baustein 2 **und** 3 werden nach den **tatsächlichen Bedingungen am jeweiligen Ort/Zeitpunkt** skaliert, nicht nach der Tageshöchsttemperatur – weder ein klimatisierter Bürojob noch ein schattiges Waldtraining bekommen den vollen Hitzezuschlag, nur weil irgendwo am Tag 38°C gemessen wurden. Ausgabe als Spanne, nicht als Einzelwert (konsistent mit 6.5/10.3.2).

**Datenquelle für Baustein 3 (neu, präzisiert):** Statt eines pauschalen Temperaturbands aus einer Wetter-App **die tatsächliche Session** auswerten: GPS-Koordinaten + Start-/Endzeitstempel der Trainingseinheit (aus Garmin-/Strava-Aktivitätsdaten, ohnehin für den Post-Training-Bericht 5.12 verfügbar) gegen eine **historische Wetter-API** (Temperatur + Luftfeuchtigkeit am exakten Ort/Zeitfenster) abgleichen – das ist zuverlässiger als der geräteseitige Temperatursensor (am Handgelenk durch Körperwärme verfälscht) und löst genau das Problem, dass Wald-/Schattentraining nicht mit der Tageshöchsttemperatur verwechselt wird.
- **Fallback:** Bei Indoor-Training (Rolle, Laufband, Halle) ohne GPS-Daten auf die gestaffelten Richtwerte oben zurückfallen, keine Wetter-API-Abfrage nötig.
- **Bekannte Grenze:** Wetterstationsdaten bilden die generelle Gegend ab, nicht das exakte Mikroklima (Waldschatten vs. offenes Feld am selben Ort) – eine Verbesserung gegenüber der Tageshöchsttemperatur, aber keine perfekte Vor-Ort-Messung.
- **Architektur-Hinweis (Anknüpfung an die frühere Grundsatzklärung):** Das ist ein reiner Datenabruf/-abgleich, gehört in die deterministische Backend-Pipeline (wie CTL/ATL/TSS), nicht in eine Claude-Berechnung.

### 14.3 Ergänzungsnahrung (Supplements) – wann sinnvoll, klare Leitplanken

**Prinzip:** Supplements sind Ergänzung, nicht Ersatz einer soliden Grundernährung (13/14.1) – Empfehlungen bleiben allgemein-wissenschaftlich, keine individuelle Dosierungsvorschrift durch die App.

| Supplement | Wann sinnvoll | Hinweis für den Coach-Befehl |
|---|---|---|
| Protein (z. B. Shake) | Wenn die Proteinzufuhr über normale Mahlzeiten das Tagesziel (~1,6–2,0 g/kg bei intensiven Trainingsphasen) nicht erreicht, v. a. direkt nach Krafttraining (Abschnitt 8) oder wenn wenig Zeit für eine volle Mahlzeit bleibt | "Falls du nach dem Krafttraining keine vollständige Mahlzeit schaffst, ist ein Protein-Shake eine sinnvolle Ergänzung – ersetzt aber keine ausgewogene Ernährung über den Tag." |
| Kreatin | Für Athleten mit regelmäßigem Maximalkraft-/Sprintanteil (Abschnitt 8) – eines der am besten belegten Supplements überhaupt, klassische Dosierung ~3–5 g/Tag dauerhaft | "Bei deinem Kraftfokus kann Kreatin (3–5 g/Tag) sinnvoll sein – das ist gut untersucht und sicher bei gesunden Erwachsenen in dieser Dosierung." |
| Natrium/Elektrolyte | Immer relevant bei langen/heißen Einheiten (14.2), nicht nur "optional" – oft unterschätzt gegenüber Kohlenhydraten | "Denk bei langen/heißen Einheiten aktiv an Natrium, nicht nur an Kohlenhydrate – das wird häufiger vernachlässigt als Fueling." |
| Koffein | Leistungssteigernd bei Wettkämpfen/Schlüsseleinheiten, individuelle Verträglichkeit stark unterschiedlich | Als Option nennen, nicht als Pflicht – Timing/Menge individuell testen lassen, nie im Wettkampf erstmals ausprobieren |
| Nitrat (Rote-Bete-Saft/-Shot) | Für Ausdauerleistung bei moderater-hoher Intensität – wirkt über Stickstoffmonoxid-Weg (Gefäßerweiterung, verbesserte Bewegungsökonomie), Effekt bei sehr hoher Intensität (VO2max-nah) weniger klar belegt | "Akutgabe: ~2–3h vor der Belastung, klassische Dosis ein Shot konzentrierter Rote-Bete-Saft (~5-9 mmol Nitrat). Für stabileren Effekt: 3–6 Tage vorheriges 'Laden'. Wie bei Koffein: vor dem Wettkampf testen, nicht erstmals am Wettkampftag." |

**Wichtige Grenze:** Die App gibt **allgemeine, gut belegte Leitplanken**, keine personalisierte Supplement-Dosierung auf Basis individueller Gesundheitsdaten – das wäre wieder ein Schritt in Richtung medizinischer/ernährungstherapeutischer Einzelempfehlung (gleiche Grenze wie in 6.2/6.3).



---

## 15. Engine-Korrekturen: Gating nach Session-Typ, Stress-Modulation, Rad/Lauf-Belastungsfaktor

Diese drei Programmierprobleme haben eine gemeinsame Ursache: **die Engine behandelt alle Signale und alle Session-Typen gleich.** Die Lösung ist in allen drei Fällen dieselbe Denkrichtung – differenzieren statt pauschal gaten.

### 15.1 Problem 1: TSB < 0 killt jedes Z1/Z2-Training

**Root Cause:** TSB negativ ist die *erwartete Grundbedingung* jedes Aufbaus, kein Warnsignal. CTL steigt nur, wenn ATL vorübergehend über CTL liegt. Ein System, das bei TSB < 0 automatisch kürzt, sabotiert strukturell die eigene Progressionsregel aus Abschnitt 3 – die App bremst genau die Anpassung, die sie erzeugen soll.

**Fix – Gating-Matrix nach Session-Typ statt einem globalen Schwellenwert:**

| Session-Typ | TSB als Gate? | Was tatsächlich gatet |
|---|---|---|
| Z1/Z2 (LIT) | **Nein** – TSB nur Monitoring | Nur Krankheit/Verletzung (Abschnitt 11) oder NFOR-Flag (Abschnitt 12) |
| Schwelle (Double-Threshold-Format) | Leicht – nur bei stark negativem TSB **und** abweichenden HRV/RHR-Werten | 5.2-Signalkombination |
| HIT/VO2max (Blockwoche) | Ja, aber als ein Faktor unter mehreren | TSB + HRV + RHR + Schlaf + Stress zusammen (5.4/5.5) |
| Taper (Abschnitt 7) | **Ja, primär** | TSB wird hier zum Hauptsteuerwert – Ziel ist ein Zielkorridor von TSB ca. 0 bis +15 am Wettkampftag |

**Konkrete Regel für die Programmierung:** Z1/Z2-Einheiten dürfen **nur** durch die in Abschnitt 11 (Return-to-Training) und Abschnitt 12 (NFOR-Eskalation) definierten Trigger reduziert werden – niemals durch TSB allein und niemals durch ein einzelnes HRV-Tief. Das behebt exakt das geschilderte Problem: geordnetes Z1/Z2-Training bleibt bestehen, auch wenn TSB durch den normalen Volumenaufbau chronisch leicht negativ ist.

### 15.2 Problem 3 (vorgezogen, da inhaltlich mit 15.1 verknüpft): Form-Berechnung mit mehreren Parametern statt TSB-Automatismus

**Deine Beobachtung ist korrekt:** Readiness/TSB wird vor allem in der Taper-Phase zum entscheidenden Steuerwert (Abschnitt 7), nicht im Aufbau. Das lässt sich direkt in eine zweistufige Formel-Logik übersetzen:

**Trainability-Index (Vorschlag) statt TSB-Automatismus:**

```
Trainability = f(TSB, HRV, RHR, Schlaf, Stress-Score)
Gewichtung ist phasenabhängig (nicht konstant!):

Grundlagen-/Aufbauphase (Abschnitt 10):
  TSB-Gewicht: niedrig (~10%) – nur Trendbeobachtung
  HRV+RHR+Schlaf+Stress-Gewicht: hoch (~90%) – das sind die
  eigentlichen Frühwarnsignale für echte Überlastung

Taper-Phase (Abschnitt 7):
  TSB-Gewicht: hoch (~60-70%) – Ziel ist gezielt steigendes TSB
  HRV+RHR+Schlaf+Stress-Gewicht: niedrig (~30-40%) – dienen nur
  noch als Sicherheitsnetz gegen Übertaper/Krankheit
```

**Praktisch heißt das für die Programmierung:** Zwei unterschiedliche Berechnungsmodi je nach Makrozyklus-Phase (Abschnitt 10), nicht eine einzige globale Formel. Der Fehler in der aktuellen Implementierung ist vermutlich, dass TSB in beiden Phasen gleich stark gewichtet wird.

### 15.3 Problem 2: Stress-Score als graduierter Modifikator statt binärer Schalter

**Root Cause vermeiden:** Ein binäres "Stress ≥7 → Downgrade" (wie bisher in 5.2 beschrieben) ist zu grob für "gefordert, aber nicht überfordert". Besser: eine abgestufte Skalierung, die zusätzlich nach Session-Typ unterscheidet (analog zu 15.1).

| Stress-Score (1–10) | Wirkung auf Z1/Z2 | Wirkung auf Schwelle | Wirkung auf HIT |
|---|---|---|---|
| 1–3 | keine | keine | keine |
| 4–6 | keine (leichte Bewegung senkt Stress oft sogar) | Volumen −10 % | Volumen −15 %, Sätze/Intervalle kürzen |
| 7–8 | keine | eine Stufe runter zu LIT | zwei Stufen runter zu Schwelle/LIT |
| 9–10 | auf Wunsch Ruhetag anbieten, nicht erzwingen | Ruhetag empfehlen | Ruhetag empfehlen |

**Warum diese Asymmetrie sinnvoll ist:** Es gibt Evidenz, dass leichte aerobe Bewegung Stress eher reduziert als verstärkt – Z1/Z2 bei hohem Stress zu streichen ist kontraproduktiv. Hochintensive Reize kombiniert mit hohem psychischem Stress erhöhen dagegen nachweislich das Risiko für Unterleistung und verzögerte Erholung (gleiche sympathikoadrenerge Belastungsachse) – dort ist die Abstufung berechtigt.

### 15.4 Kombinierte Rad/Lauf-Einheiten (Brick) mit Lauffokus: Ist Rad in gleicher Zone wirklich gleich belastend?

**Kurze Antwort: Nein – und das ist wissenschaftlich gut begründet, nicht nur gefühlt.**

- Laufen ist eine **Stoßbelastung mit hohem exzentrischem Anteil** (Abbremsen bei jedem Bodenkontakt, Aufprallkräfte das 2–3-Fache des Körpergewichts). Radfahren ist **überwiegend konzentrisch und nicht-gewichttragend** – kein Bodenkontakt-Stoß.
- Muskelschädigungs-Marker (Kreatinkinase/CK) zeigen nach vergleichbarer Belastungsintensität bei nicht-exzentrischen, nicht-gewichttragenden Sportarten wie Radfahren nur **geringe Anstiege**, während exzentrische/Stoßbelastung (Laufen, v. a. bergab) deutlich höhere CK-Werte erzeugt.
- Eine Vergleichsstudie an Profisportlern verschiedener Disziplinen bestätigt: Radfahrer zeigen nach vergleichbarer Trainingsbelastung **die niedrigsten Muskelschädigungs-Marker** im Vergleich zu Sportarten mit hohem exzentrischem Anteil.

**Konsequenz für unsere CTL/ATL-Berechnung (5.1) bei Mixed-Sport-Athleten:**

Eine reine HF-/Power-/Zonen-basierte Load-Berechnung (Standard-TSS-Logik) behandelt 1h Zone 2 Rad und 1h Zone 2 Lauf **gleich** – das ist metabolisch näherungsweise korrekt, muskuloskelettal aber falsch. Für einen laufsfokussierten Athleten mit Rad-Ergänzungseinheiten empfehlen wir:

- **Separate Belastungs-Dimensionen statt einer Gesamtzahl:** "Metabolische Last" (bleibt zonenbasiert, sportartunabhängig ~gleich) getrennt von "muskuloskelettaler Last" (deutlich niedriger gewichtet fürs Rad).
- **Praktischer Faktor:** Radeinheiten in gleicher HF-/RPE-Zone mit ca. **50–70 % des muskuloskelettalen Belastungsgewichts** einer äquivalenten Laufeinheit ansetzen (Richtwert, keine exakt validierte Konstante – für die App als konfigurierbarer Parameter anlegen, nicht hart codieren).
- **Praktische Nutzung:** Rad-Einheiten in der gleichen Zone können bei laufsfokussierten Athleten gezielt als "kardiovaskulärer Reiz ohne zusätzliche Beinmuskel-/Sehnenbelastung" eingesetzt werden – z. B. an Tagen nach harten Laufeinheiten, wenn die Beinmuskulatur Erholung braucht, aber die metabolische Belastung trotzdem gesteuert werden soll.
- Das beeinflusst auch das Injury-Risk-Flag (5.4): Der "Wochenvolumen-Sprung > 10 %"-Trigger sollte **nach muskuloskelettaler Last, nicht nach Gesamtstunden** berechnet werden, sonst wird eine Woche mit viel Rad-Ergänzung fälschlich als Risiko geflaggt, obwohl die eigentliche Belastungsstruktur (für die Beine) unauffällig ist.

---

## 16. Trainingslager – höhere Gewichtung im Makrozyklus

**Prinzip:** Ein Trainingslager ist eine Sondersituation, in der Beruf/Alltag als limitierender Faktor (vgl. 10.1) wegfällt – der Athlet ist voll auf den Zielsport fokussiert. Das rechtfertigt eine temporäre Abweichung vom Standard-3:1-Zyklus (Abschnitt 1), **nicht** eine unkontrollierte Belastungssteigerung.

### 16.1 Anpassung der Steuerlogik während des Lagers

| Parameter | Normalbetrieb | Trainingslager |
|---|---|---|
| Wochenvolumen | 3:1-Zyklus-Struktur (Abschnitt 1) | Temporär deutlich erhöht (Richtwert +30–50 % ggü. Vor-Lager-Niveau), da Erholungsfenster (Schlaf, keine Berufsbelastung) ebenfalls größer ist |
| Trainingsfrequenz | 1×/Tag Standard, AM/PM punktuell (8.4) | AM/PM-Doppelbelastung häufiger vertretbar, da Erholungszeit zwischen Einheiten tagsüber größer |
| Gating-Sensitivität (Abschnitt 15) | Standard-Matrix | **Enger, nicht weiter** – bei hoher Kumulativbelastung über mehrere Tage sind HRV/RHR/Schlaf/Stress-Signale (5.2) wichtiger zu beachten, nicht unwichtiger; ein Lager ist der Kontext, in dem NFOR-Risiko (Abschnitt 12) am größten ist |
| Ernährung/Schlaf (6, 13, 14) | Standard-Empfehlungen | Aktivere Kommunikation – bei deutlich höherem Trainingsvolumen steigt der Energiebedarf spürbar, die App sollte das explizit benennen statt die Standardwerte unverändert weiterzuführen |

### 16.2 Konkrete Engine-Regel

1. Nutzer markiert Trainingslager-Zeitraum im Kalender (analog A-Wettkampf-Marker, Abschnitt 7/10).
2. Für diesen Zeitraum wird der reguläre 3:1-Zyklus durch ein **Lager-spezifisches Belastungsprofil** ersetzt (höheres Volumen, ggf. mehr Doppelsessions), das aber weiterhin durch die Gating-Logik aus Abschnitt 15 überwacht wird – **höhere Belastung heißt nicht reduzierte Überwachung**, im Gegenteil.
3. Nach Lagerende: keine sofortige Rückkehr zum alten Volumen, sondern **Abklingphase** analog einer Taper-Light-Woche (Anlehnung an Abschnitt 7) – auf ein Trainingslager folgt typischerweise eine Woche mit reduziertem Volumen, um die kumulierte Ermüdung zu verarbeiten, bevor der reguläre 3:1-Zyklus fortgesetzt wird.
4. RED-S-Screening (Abschnitt 6) und Injury-Risk-Flag (5.4) bleiben während des gesamten Lagers aktiv – das ist der Zeitraum mit dem höchsten Risiko für unbemerktes Energiedefizit bei gleichzeitig hoher Belastung.

### 16.3 Spezialfall: Höhen-/Hitzetraining für Elite-Athleten, gekoppelt an den Wettkampfkalender

**Technisch dieselbe Infrastruktur wie 16.1/16.2** – Kalendermarker, temporäres Profil, definierte Rückkehr-Phase. Nur die konkrete Zeitfenster-Logik unterscheidet sich, weil hier die **Timing-Genauigkeit relativ zum A-Wettkampf** (nicht nur zum Lagerende) entscheidend ist.

**Höhentraining – Zeitschiene rückwärts vom A-Wettkampf (Tag 0):**

| Phase | Zeitfenster vor A-Wettkampf | Inhalt |
|---|---|---|
| Höhenlager | Woche −7 bis −4 (ca. 3 Wochen) | 1600–2500m, Live-High-Train-Low bevorzugt (falls Infrastruktur vorhanden), sonst Live-High-Train-High; Einsteiger in Höhentraining eher 1600–2000m ansetzen |
| Re-Akklimatisation Meereshöhe | Woche −4 bis −2 (ca. 12–14 Tage) | Normales spezifisches Training auf Meereshöhe – **kein direkter Wettkampf in diesem Fenster**, da hämatologische/neuromuskuläre Anpassung noch nicht abgeschlossen ist |
| Taper (Abschnitt 7) | Letzte 1–2 Wochen | Regulärer Taper, beginnt nach Abschluss der Re-Akklimatisation |

**Hitzetraining – zwei Varianten je nach Vorlaufzeit:**

| Variante | Timing | Ablauf |
|---|---|---|
| Kurzfristig | 2–3 Wochen vor Abreise/Wettkampf | 7–14 Tage aktive Hitzeakklimatisierung, plus 1 Erhaltungs-Hitzeeinheit in der Taper-Woche |
| Langfristig | 4–6 Wochen vor Abreise | Frühe Akklimatisierungsblock, danach kurze Re-Akklimatisation (3–4 Tage) unmittelbar vor Abreise |

**Kombination Höhe + Hitze:** Kann sinnvoll sein – es gibt Hinweise, dass fortgesetztes Hitzetraining nach einem Höhenlager die dort gewonnenen hämatologischen Anpassungen länger konserviert als die sonst übliche ~3,5-Wochen-Zerfallszeit nach Rückkehr auf Meereshöhe. Für die Engine als optionale Verlängerung des Re-Akklimatisationsfensters (siehe Tabelle oben) vorsehen, nicht als Standardfall.

**Engine-Regel:** Nutzer/Coach wählt beim Anlegen des A-Wettkampfs (10.2) optional "Höhenlager" oder "Hitzeakklimatisierung" als Vorbereitungstyp – die Engine legt automatisch die Zeitschiene rückwärts vom Wettkampfdatum an und blockiert das Re-Akklimatisationsfenster für Testtermine (3.2) oder B-Wettkämpfe (10.2), da die Werte in dieser Phase nicht aussagekräftig sind.

**Level-Beschränkung:** Nur für Elite/ambitionierte Amateure mit entsprechender Wettkampfrelevanz vorschlagen – Höhen-/Hitzelager sind aufwendig und logistisch anspruchsvoll, für Einsteiger ohne Mehrwert und nicht empfehlenswert.

### 16.4 Spezialfall MX: Fahrtechnikwochen mit ergänzender Rad-Grundlage

**Hinweis zur Evidenz:** Wie in Abschnitt 4 vermerkt, existiert keine MX-spezifische Studienlage – das Folgende ist eine **pragmatische Übertragung** unseres Block-Periodisierungsprinzips (Abschnitt 1), keine belegte MX-Trainingswissenschaft. Sollte in der App entsprechend als "Best Practice" gekennzeichnet werden, nicht als "wissenschaftlich belegt".

**Struktur, rückwärts vom ersten A-Wettkampf geplant:**

| Phase | Zusammensetzung | Ziel |
|---|---|---|
| Frühe Vorbereitung | Rad-Grundlage dominant (~70 %), wenig MX-spezifische Technik, kombiniert mit Athletik (Abschnitt 8) | Aerobe Basis und Grundkraft aufbauen, ohne die neuromuskuläre/technische Belastung des MX-Fahrens selbst |
| Mittlere Vorbereitung | Alternierend: 1 Fahrtechnikwoche (MX-spezifisch, geringes Rad-Zusatzvolumen) : 2 Rad-Grundlagenwochen (analog Block-Logik aus Abschnitt 1, aber sportartadaptiert) | Technikaufbau ohne die aerobe Basis zu vernachlässigen |
| Späte Vorbereitung (näher am A-Wettkampf) | Fahrtechnikwochen häufiger, Rad-Grundlage nur noch Erhaltungsdosis | Renn-/Streckennähe erhöhen |
| Unmittelbar vor A-Wettkampf | Kurzer technikfokussierter "Sharpening"-Block statt klassischem Ausdauer-Taper (Abschnitt 7) | Technische/neuromuskuläre Schärfe verfällt schneller als aerobe Basis – deshalb hier bewusst andere Taper-Logik als bei reinen Ausdauersportarten |

**Engine-Regel:** Gleiche Kalendermarker-Logik wie 16.2, aber mit MX-spezifischem Profil statt des generischen Trainingslager-Profils – Auswahl "Fahrtechnik-Fokus" vs. "Rad-Grundlage-Fokus" pro Woche, automatisch alternierend gemäß obiger Tabelle, anpassbar an den Abstand zum ersten A-Wettkampf.

### 16.4.1 MX kennt kein echtes Z1/Z2 – Korrektur eines konkreten Fehlers

**Bestätigtes Problem:** Die generische Downgrade-Logik (5.5/15.1) versuchte, eine MX-Einheit auf "Z1/Z2" herunterzustufen ("MX-Technik ganz submaximal, lockeres Warmfahren") – das ist physiologisch keine sinnvolle Kategorie. MX-Fahren erzwingt durch die mechanische/isometrische Belastung (Lenker-Haltearbeit, Körperspannung über unebenes Gelände) und die inhärente Streckencharakteristik entweder:
- **Sustained Z3–Z4+** auf technischem Gelände/bei Renntempo, oder
- **Kurze Vollgas-Abschnitte (~20 Sek.) mit lockeren Erholungsphasen** dazwischen – ein natürliches Intervallmuster, keine steuerbare Dauerbelastung.

Eine "submaximale MX-Einheit nur mit Linienführung, kein forcierter Antritt" ist keine reale Trainingskategorie – der Downgrade-Versuch hat eine Einheit erzeugt, die in der Praxis nicht sinnvoll umsetzbar ist.

**Konsequenz für die Zonenlogik (Abschnitt 2):** MX-Streckenzeit wird **nicht** in Z1/Z2 heruntergestuft. Die Downgrade-Optionen für MX sind ausschließlich:
1. **Support-Sportart (Rad) zuerst reduzieren/streichen** – siehe R-42 (MX hat Priorität), das wurde im beschriebenen Fehlerfall genau umgekehrt gemacht.
2. **Anzahl/Dauer der Motos reduzieren** (weniger Runden, kürzere Motos, mehr Pause dazwischen) – nicht die Intensität einer einzelnen Moto künstlich drücken.
3. **MX-Tag komplett aussetzen** (echter Ruhetag, Framework-Prinzip aus 5.2) – wenn eine Reduktion nötig ist, aber Option 2 nicht ausreicht.

### 16.4.2 Realistische MX-Tagesstruktur: Mehrere Motos, nicht eine Einzeleinheit

**Bestätigtes Problem:** Eine einzelne 30–35-minütige MX-Einheit ist unrealistisch – MX-Trainingstage bestehen aus **3–4 Motos à 15–30 Minuten mit Pausen dazwischen**, bedingt durch den hohen Vorbereitungsaufwand (lange Anfahrt zur Strecke, Motorrad-Vorbereitung, Betreuer-Logistik), der es rechtfertigt, die Zeit vor Ort mit mehreren Motos statt einer kurzen Einheit zu nutzen.

**Engine-Regel:** MX-Trainingstage werden standardmäßig als **Moto-Serie** geplant (3–4 × 15–30min mit Erholungspausen), nicht als einzelner Zeitblock – Vorlage analog zu Intervall-Sessions in anderen Sportarten (Abschnitt 1), aber mit MX-spezifischer Struktur (keine Zonen-Vorgabe pro Moto, siehe 16.4.1).

### 16.4.3 MX-Belastungsberechnung: TSS-Näherung statt Zonen-basiertem TSS

**Problem:** Klassisches, powerbasiertes TSS (5.1) setzt kontinuierliche Power-/Zonendaten voraus – bei MX weder verfügbar noch physiologisch sinnvoll anwendbar (16.4.1). Gleiches methodisches Problem wie beim Krafttraining (R-20), daher dieselbe Lösung: **Session-RPE-basierte Näherung statt Zonen-TSS.**

**Vorschlag (Heuristik, keine validierte Konstante – analog zur bereits dokumentierten dünnen Evidenzlage für MX in Abschnitt 4):**

| Kontext | Belastungsansatz | Begründung |
|---|---|---|
| MX-Training (Moto) | RPE × Dauer (Session-RPE-Methode, 5.3/R-20), RPE-Priorität wegen HF-Unzuverlässigkeit (9.3) | Kein Powermeter, HF durch Arm Pump/Adrenalin verzerrt (9.3) – RPE ist die zuverlässigste verfügbare Größe |
| MX-Rennen | RPE × Dauer, mit **höherem Multiplikator** als Training (Richtwert +20–30 %) | Renntempo, Wettkampfdruck, mehr Vollgas-Anteile, Überholmanöver – höhere reale Belastung bei ähnlicher Dauer |
| Alternative, falls HF trotzdem erfasst wird | hrTSS als Zusatzsignal, nie als alleinige Quelle | Ergänzend nutzbar, aber wegen 9.3-Einschränkung nicht federführend |

**Wichtige Einordnung:** Diese Werte sind eine **praktikable Startannahme**, keine belegte Formel – sollten mit echten RPE-/Belastungsdaten der Athleten kalibriert werden, sobald genug Praxisdaten vorliegen (konsistent mit der bereits dokumentierten dünnen MX-Evidenzlage in Abschnitt 4).

**Konsequenz fürs Injury-Risk-Flag (5.4):** Der "Wochenvolumen-Sprung >10 %"-Trigger wird für MX-Athleten auf Basis dieser RPE×Dauer-Näherung berechnet, nicht auf Basis reiner Streckenzeit – eine Woche mit mehr, aber kürzeren/lockereren Motos ist nicht automatisch dieselbe Belastung wie eine Woche mit weniger, aber intensiveren Motos.

### 16.4.4 Wochenstruktur des MX-Athleten: Zwischentage sind KEINE automatischen Ruhetage (Korrektur eines beobachteten Fehlverhaltens)

**Beobachtetes Problem:** Da jede MX-Einheit per Definition über der Schwelle liegt (16.4.1), erzeugen 2–3 MX-Einheiten/Woche hohe Session-RPE-Loads – und die Engine reagierte darauf, indem sie die übrigen Wochentage (Rad, Laufen, Athletik) **proaktiv herunterstufte oder löschte**, als wäre die Woche bereits "voll". Ergebnis: Der MX-Amateur bekommt zwischen den MX-Tagen faktisch nur noch Ruhetage – das ist falsch und kontraproduktiv, denn genau die lockere Grundlagenarbeit (Rad Z1/Z2) ist der Baustein mit dem geringsten systemischen Stress und dem größten aeroben Nutzen für die MX-Leistung.

**Warum das ein Regelanwendungs-Fehler ist, keine Regellücke im Kern:** R-10/R-11 (15.1) schützen Z1/Z2-Einheiten bereits vor Kürzung durch Load-/TSB-/HRV-Einzelwerte. Zwei MX-spezifische Regeln haben diesen Schutz aber unbeabsichtigt ausgehebelt:

1. **R-47 ("Support-Sportart zuerst streichen") galt zu pauschal.** Präzisierung: Diese Downgrade-Hierarchie betrifft die **Intensitäts-/Qualitätsanteile** der Support-Sportart (falls z. B. eine Rad-Schwelleneinheit geplant war) bzw. bei akutem, bestätigtem Downgrade-Bedarf die unmittelbar nächste Support-Einheit – **nicht** die pauschale Löschung aller Z1/Z2-Grundlagen- und Krafttage der Woche. Z1/Z2-Arbeit bleibt R-10/R-11-geschützt, auch beim MX-Athleten.
2. **Kontingent-Logik (R-41/R-51) falsch angewendet:** Die MX-Einheiten **sind** die Qualitätsreize des MX-Athleten und belegen die HIT-Slots planmäßig – das ist der Normalzustand, kein Überlastungssignal. Die Zwischentage waren nie als Qualität vorgesehen, sondern als LIT/Kraft, und LIT/Kraft-Einheiten werden vom HIT-Kontingent **nicht** erfasst. "Kontingent durch MX belegt" bedeutet also "keine *zusätzliche* Schwelleneinheit auf dem Rad", nicht "übrige Tage streichen".

**Standard-Wochenstruktur MX-Amateur (2–3 MX-Einheiten/Woche):**

| Tag-Typ | Inhalt | Kürzungsregel |
|---|---|---|
| MX-Tage (2–3×) | Moto-Serie nach 16.4.2 | Nach R-47-Hierarchie (Motos reduzieren etc.), nur bei bestätigtem Downgrade-Bedarf |
| Zwischentage | Rad Z1/Z2 (Grundlage, 16.4) und/oder Laufen Z1/Z2, Athletik nach Trainingsskelett (R-35, 8.2) | **Bleiben standardmäßig bestehen.** Reduktion nur bei: (a) Mehrsignal-Verschlechterung nach 5.2 (HRV + RHR + Schlaf + Stress **mehrheitlich** auffällig, nicht Einzelsignal), (b) formalem Deload-Trigger (R-02/R-05), (c) NFOR-Eskalation (R-16), (d) Krankheit/Verletzung (R-07) |
| 1 echter Ruhetag/Woche | Gemäß Grundstruktur (Abschnitt 1) | Fix, unabhängig von MX-Load |

**Klarstellung zur chronischen Last:** Ein Athlet, der **stabil** 2–3 MX-Einheiten/Woche fährt, baut ein entsprechendes chronisches Load-Niveau (CTL) auf – die hohe absolute Wochenlast ist dann sein Normalzustand, kein Spike. Load-Ratio-Flags (5.4) reagieren auf **Veränderungen** gegenüber der eigenen Historie (z. B. Rennwochenende mit +20–30 %-Multiplikator, R-49), nicht auf das stabile Grundniveau. Nach einem Rennwochenende ist die korrekte Reaktion ein geplanter lockerer Folgetag (Z1/Z2 oder Ruhe) und ggf. gebremste Progression der Folgewoche – nicht die Löschung der gesamten übrigen Wochenstruktur.

### 16.4.5 Evidenz-Aufwertung: MX-Belastungsprofil ist peer-reviewed belegt

Die bisher als "Best Practice mit dünner Evidenzlage" markierten Kernaussagen (16.4.1: MX kennt kein Z1/Z2; 9.3: HF-Verzerrung) sind MX-spezifisch peer-reviewed belegt:

| Studie | Kernbefund | Stützt bei uns |
|---|---|---|
| Konttinen et al. 2007 (J Sports Sci) | 15min MX: Ø HF 95 % HFmax, Ø VO₂ 71 % VO₂max, Laktat 5,0 mmol/l, Griffkraft −16 % | 16.4.1 (durchgehend hohe interne Last), 9.3 (HF ≠ aerobe Last allein) |
| Ascensão et al. 2008 (JSMPF) | Simulierte 30min-Heat: 87 % der Zeit >90 % HFmax; Handgrip/Upper-Limb-Wingate danach verschlechtert | 16.4.1, 16.4.6 (Grip als Marker) |
| Konttinen et al. 2008 (JSCR) | HF 97–98 % HFmax; Autoren empfehlen Ausdauer **plus** Kraft/Power | 16.4 (Rad-Grundlage + Athletik als Support), 8 |
| Simões et al. 2016 (Asian J Sports Med) | Amateure, 20min MX: Griffkraft beidseits 10min danach signifikant tiefer, Laktat 6,5 ± 2,7 mmol/l | 16.4.6 (Grip-Protokoll auch für Amateure relevant) |
| Gobbi et al. 2005 (BJSM) | Top-MX-Fahrer mit höherer aerober Leistung + Griffkraft als Enduro/Rally | 16.4 (aerobe Grundlage ist leistungsrelevant) |

**Wichtige Interpretations-Leitplanke (aus derselben Literatur):** Hohe HF im MX zeigt *Belastung*, nicht automatisch deren *Ursache* (körperliche Arbeit vs. psychophysiologische Aktivierung) – die Engine beschreibt Muster und kennzeichnet Ursachen als Hypothese (konsistent 5.7.2/10.3.2).

### 16.4.6 Grip-Monitoring: lokale Unterarm-Ermüdung messbar machen (neu)

**Warum:** Griffkraftverlust ist der am besten MX-spezifisch belegte lokale Ermüdungsmarker (16.4.5) – "Arm Pump" wird damit von einem Gefühl zu einer Zahl. Benötigt nur ein Hand-Dynamometer (immer dasselbe Gerät, gleiche Arm-/Körperposition – Protokollstandardisierung ist messentscheidend).

| Zeitpunkt | Messung | Kennzahl |
|---|---|---|
| PRE (vor erster Moto) | 2 Maximalversuche pro Hand | Baseline des Tages |
| POST (30–60s nach Moto) | 1 Versuch pro Hand | **Grip Decay** = (PRE − POST) / PRE × 100, rechts/links getrennt |
| POST +10min | 1–2 Versuche pro Hand | **Grip Recovery** = (+10min / PRE) × 100 |

**Regeln:** Keine universelle Schwelle ("−15 % = schlecht" ist nicht abgesichert) – die Engine lernt die **individuelle Normalreaktion** des Fahrers bei vergleichbaren Motos und flaggt Abweichungen davon. Optionale Ergänzungen: Arm-Pump-RPE (0–10) nach jeder Moto; CMJ (3 Sprünge, Mittelwert) als neuromuskulärer Zusatzmarker (Claudino et al. 2017: Mittelwert sensitiver als Bestwert). Status: Relevanz Evidenzgrad A, konkretes Protokoll D (Produktprotokoll, mit eigenen Daten validieren).

### 16.4.7 On-Bike-Trainingsbibliothek MX01–MX12 (neu – schließt die Technik-Lücke)

**Einordnung:** 16.4.2 definierte bisher nur die Moto-Serien-Struktur, aber keine Technik-Session-Typen. Die folgende Bibliothek kombiniert dokumentierte Elite-Coaching-Praxis (Evidenz C: u. a. Circle Drill/Dungey, Figure-8/Osborne, Constraint Laps/Canard, Bremsdrills/McGrath, Baker's Factory-Struktur) mit standardisierten Produktprotokollen (D). Sie ersetzt **nicht** die Moto-Serie – Race Motos (MX09) bleiben der Kern, Drills sind Bausteine davor/dazwischen.

| ID | Workout | Kurzprotokoll | Primärziel | Messgrößen | Evidenz |
|---|---|---|---|---|---|
| MX01 | Circle Control | 3×3min je Richtung, sitzend/stehend | Körperposition, Balance, Gasgefühl | Technik-RPE, Fehler | C/D |
| MX02 | Figure-8 Flow | 4×4min, Radius variieren | Richtungswechsel, Links/Rechts-Symmetrie | Zeit/Fehler links vs. rechts | C/D |
| MX03 | Constraint Laps | je 2–3 Runden stehend / feet-up / no-clutch / no-brake* | Balance, Flow, Momentum | Lap Time, Fehler, RPE | C/D |
| MX04 | Brake Control | 8–12 Brems-/Kurvenwiederholungen | Spätes, stabiles Bremsen | Sektorzeit, Entry/Exit | C/D |
| MX05 | Corner Repeats | 8–12× gleiche Kurve/Sektion | Linie, Reproduzierbarkeit | Best, Ø, CV, Lernkurve | C/D |
| MX06 | Starts | 8–12 Starts, 20–50m oder bis Kurve 1 | Reaktion, Launch, Traktion | Handzeit, Streuung | C/D |
| MX07 | Qualifying Attack | 3× 1 Maximalrunde mit voller Erholung | Speed auf Kommando | Best Lap, Gap zur Trainingspace, HF, Mental-RPE | D |
| MX08 | Chase / Pressure | 3–4× 3 Runden Leader/Chaser, Rollenwechsel | Race Craft unter Druck | Pace, Fehler, Mental-RPE | C/D |
| MX09 | Race Moto | Start + Renndauer, 1–2 Motos (= 16.4.2) | Race Endurance | Lap Decay, HF, Grip, sRPE | A/C/D |
| MX10 | Fatigue Technique | 3 Technik-Runden → Race Moto → gleiche 3 Runden | Technik unter Ermüdung | Fresh-vs-fatigued-Sektor, Fehler, Grip | D |
| MX11 | Standing Endurance | 3×3–5 Runden stehend (sichere Abschnitte) | Beine/Core/Balance | Lap Decay, Legs/Arms-RPE | C/D |
| MX12 | Weakness Repeats | 8–15× definierte Problemsektion | Gezielte Schwäche | Sektorzeit, Konsistenz | C/D |

**\* Sicherheitsregel (verbindlich):** Constraint-Drills nur so, dass jederzeit sicher gebremst und kontrolliert werden kann. Die Engine weist **niemals** an, Brems- oder Kupplungshebel zu entfernen oder Drills zu fahren, die die Kontrolle über das Motorrad einschränken.

**Session-Auswahl-Logik (einfach erfassbar):** Ziel der Einheit bestimmt den Baustein – Technik (MX01–MX05), Speed (MX07), Starts (MX06), Race Endurance (MX09), Schwäche (MX12), Technik-unter-Ermüdung (MX10). Bei normaler Readiness und hoher Cardio-Vorlast der letzten 48–72h: Technik/Starts statt zusätzlichem Race Moto. Beispiel-Sessionaufbau: Grip PRE → Warm-up 10–15min (keine Bestzeitjagd) → MX05 Corner Repeats → MX06 Starts → MX09 Race Moto → Grip POST + Arm-Pump + sRPE → Grip +10min.

### 16.4.8 Runden-/Drill-Kennzahlen und Muster-Interpretation (neu)

**Kennzahlen pro Moto/Drill (deterministischer Code):** Best / Ø / Median / Streuung (CV %) / **Lap Decay** = (Ø letzte 5 − Ø erste 5) / Ø erste 5 × 100. Lap Decay ist das MX-Pendant zum Decoupling (R-19). Sturz-, Verkehrs- und Streckenveränderungs-Runden werden **markiert, nicht stillschweigend gelöscht**. Datenquellen: Garmin Auto-Lap/manuelle Runden; für einzelne Kurven reicht Coach-Handstoppung mit Zeitstempel (Reaktionsfehler einkalkulieren – für Lerntrends ausreichend, für Zehntel-Vergleiche nicht). Optionale RPE-Subscores (Cardio-/Arm-/Mental-RPE) als eigene Erweiterung, klar getrennt von der validierten sRPE-Methode (R-49).

**Muster-Interpretation (Claude zur Laufzeit, immer als Hypothese formuliert):**

| Muster | Beobachtung | Zulässige Aussage |
|---|---|---|
| A – lokal/technisch | Lap Decay hoch + Grip Decay hoch + HF relativ stabil | "Lokale/technische Ermüdung ist als Begleitmuster auffällig – Ursache noch nicht bewiesen." Nächster Fokus: MX10 + lokale Haltearbeit |
| B – kardiovaskulär | Lap Decay hoch + Grip wenig verändert + HF deutlich steigend | "Der Leistungsabfall tritt parallel zu steigender kardiovaskulärer Belastung auf." Fokus: aerobe Grundlage (16.4 Rad) |
| C – Training-vs-Race-Gap | Race Pace deutlich unter Training + HF/Mental-RPE im Race höher | "Training-vs-Race-Muster mit höherer interner/mentaler Belastung – Ursache separat untersuchen." Fokus: MX08/MX07, keine psychologische Diagnose aus diesen Daten |

**Guardrails (konsistent mit 5.7.2/9.3/10.3.2):** Nie Kausalität aus Korrelation ("Grip sank, deshalb Kurventechnik schlecht" ist ohne Zusatzdaten unzulässig), nie Overtraining-Urteil aus einem Einzelwert, nie Verletzungs-/Krankheitsdiagnose aus Readiness-Daten, individuelle Baselines vor Gruppengrenzwerten (Rebelo et al. 2026, Sports Medicine – multidimensionales Monitoring-Framework; Saw et al. 2016, BJSM – subjektive Marker bilden Trainingsveränderungen teils konsistenter ab als objektive).

### 16.4.9 MX-Limiter-Profil: systematische Schwächen-Erkennung über sechs Dimensionen (neu)

**Zweck:** Die Muster-Tabelle (16.4.8) erkennt akute Session-Muster – dieses Profil erkennt **chronische Schwächen** und fokussiert das Training darauf. Das ist die MX-Version der Limiter-Logik (R-43, bisher nur Triathlon/Hyrox). Gilt für **alle Athleten mit MX als Hauptsportart, auf jedem Level.**

| Säule | Was sie beschreibt | Datenquellen (alle bereits im Framework definiert) |
|---|---|---|
| 1. Readiness | Tagesform/Erholung | HRV-/RHR-Trend, Schlaf, subjektive Kurzabfragen (5.2, 5.8) |
| 2. Cardio | Aerobe/anaerobe Kapazität | EF/Decoupling der Rad-/Lauf-Support-Einheiten (5.7), Testresultate (3.2), HF-Verlauf in Motos |
| 3. Strength/Power | Allgemeine Kraft, neuromuskuläre Leistung | Krafttraining-Logs (8), optional CMJ-Trend |
| 4. MX Muscular | Lokale Halte-/Unterarmermüdung | Grip Decay/Recovery, Arm-Pump-RPE (16.4.6) |
| 5. MX Performance | Objektive Fahrleistung | Lap Decay, Best/Ø/CV, Qualifying-Gap MX07 (16.4.8) |
| 6. MX Control | Technische Qualität/Reproduzierbarkeit | Drill-CV, Fehlerzählung, Links/Rechts-Symmetrie (MX02/MX05) |

**Engine-Logik (R-58):**
1. Pro Säule wird ein **Trend gegen die individuelle Baseline** geführt (keine Gruppengrenzwerte, Rebelo 2026) – deterministischer Code.
2. **Einmal pro Zyklus** (an Test-/Deload-Wochen gekoppelt, 3.2) identifiziert die Engine die relativ schwächste bzw. am stärksten negativ abweichende Säule.
3. **Trainingsfokus des nächsten Blocks** richtet sich danach, über die bestehende Bibliothek: Säule 2 schwach → Rad-Grundlage-Anteil betonen (16.4) · Säule 3 → Athletikblock (8) priorisieren · Säule 4 → MX10 + lokale Haltearbeit · Säule 5 (Race-Gap) → MX07/MX09 · Säule 6 → MX01–MX05/MX12. Säule 1 chronisch schwach → keine Trainingslösung, sondern Erholungs-/Flaschenhals-Weg (6.4, 12).
4. **Berichte:** Die identifizierte Schwäche wird im Wochen-/Post-Training-Bericht (5.12) **benannt und begründet** (welche Daten, welcher Trend) – immer in Hypothesen-Sprache (R-57), nie als Diagnose. Starke Säulen werden nicht vernachlässigt, sondern auf Erhaltungsdosis gehalten (gleiches Prinzip wie R-43).

### 16.4.10 Arm-Pump-Prävention: das konkrete Unterarm-/Schultergürtel-Protokoll (neu – füllt die "lokale Haltearbeit" aus R-55 mit Inhalt)

**Bisherige Lücke:** R-55 und Muster A (16.4.8) verweisen auf "Fokus lokale Haltearbeit" als Reaktion auf hohen Grip-Decay – ohne zu definieren, was das ist. Hier das Protokoll, 2×/Woche als 10–15-Min-Baustein im bestehenden Kraft-Slot (8.2), kein separates Modul:

| Baustein | Übungen | Dosierung | Zweck |
|---|---|---|---|
| Isometrische Haltekraft | Farmers Hold (schwer), Dead Hang, Handtuch-Griff-Hänge | 2–3 Sätze × max. Haltezeit, Pause 90 s | Direktes Abbild der Lenker-Haltearbeit (isometrisch, 16.4.1) |
| Exzentrische Unterarm-Arbeit | Langsame exzentrische Handgelenk-Curls (3–4 s ablassen), Reverse Curls | 3 × 8–10 | Sehnen-/Gewebetoleranz gegen Vibrationslast |
| Griff-Kraftausdauer | Hohe Wiederholungen leichter Grip-Arbeit (Gripper, Reisgriff), bewusst unter Ermüdung | 2 × 20–30 bzw. Zeitintervalle 30–45 s | Ermüdungsresistenz statt nur Maximalgriff |
| Schultergürtel-Stabilität | Face Pulls, Y-T-W am Kabel/Band, Überkopf-Halten | 2–3 × 10–15 | Kraftübertragung Lenker→Rumpf, entlastet die Unterarme |

**Steuerung über das vorhandene Messsystem:** Wirksamkeit wird nicht geglaubt, sondern am Grip-Decay-Trend (16.4.6) über 4–8 Wochen geprüft – sinkt der Decay bei vergleichbaren Motos nicht, wird das Protokoll angepasst statt stur fortgesetzt. **Wichtigste Einordnung:** Das Fahren selbst bleibt der spezifischste Reiz – dieses Protokoll ergänzt die Streckenzeit, es ersetzt sie nicht. Evidenz: Grip-Relevanz A (16.4.5), konkretes Protokoll B/C (allgemeine Kraftwissenschaft, auf MX übertragen).

### 16.4.11 Elite-Praxisprofil MX/SX: Rennserien-Mikrozyklus, Frische-Hierarchie, dokumentierte Trainerpraxis (neu – Evidenz C)

**Einordnung:** Für nationale/internationale Spitzenfahrer existiert kaum Peer-Review-Forschung – die beste verfügbare Quelle ist die **dokumentierte Praxis der Top-Trainer** (Peter Park: u. a. Roczen, Sexton, Vialle; Gareth Swanepoel: u. a. Webb, Plessinger; Troll Training/Alex Martin; Baker's Factory bereits in 16.4.7). Alles hier ist Evidenzgrad C – konsistent gemacht mit unseren belegten Grundprinzipien, nicht als Wissenschaft ausgegeben.

**1. Rennserien-Mikrozyklus (neue Strukturlücke geschlossen):** Eine SX-/MX-Rennserie bedeutet **wöchentlich ein Rennen über 3–4+ Monate** (SX: ~17 Rennen; volle Saison 30–35 Rennen) – dafür passt der 3:1-Aufbauzyklus nicht. Während einer aktiven Rennserie (Kalendermarker analog 16.2) gilt stattdessen die dokumentierte Wochenschablone:

| Tag | Inhalt | Prinzip |
|---|---|---|
| So | Reise / komplette Erholung | Rennen (+20–30 % Multiplikator, R-49) ist der Spitzenreiz der Woche |
| Mo | Haupt-Fahrtag: längere Motos/Streckenarbeit | Einstellung/Setup, solange Erholung frisch |
| Di | 2. Fahrtag: Motos/Technik + Kraft-Erhalt (1×, R-66-Logik) | Qualität vor Umfang |
| Mi | Rad Z1/Z2 | Absorption, kein Qualitätsreiz |
| Do | Kurz & scharf: Sprints + Starts, wenige Runden | "Eingestellt, aber nicht ermüdet" ins Wochenende |
| Fr | Reise / Ruhe / Aktivierung | – |
| Sa | **Rennen** | Ersetzt die HIT-Blocklogik vollständig |

Kein CTL-Aufbau-Anspruch während der Serie – Ziel ist Erhalt + Frische; Aufbau gehört in die Preseason (unten). Der Renntag selbst ist laut übereinstimmender Fahreraussage weniger belastend als ein harter Trainingstag ("Race day is a walk in the park compared to a Wednesday in the off-season").

**Auslegung im Repo (Entscheid vom 22.12.2026):** An einem Tag mit Motocross steht **nie** eine Krafteinheit, auch keine leichte und auch nicht nach dem Fahren; schwere Beinkraft steht nicht in den 24 h davor. Das gilt für alle MX-Athleten und in jeder Phase. Der Kraft-Erhalt der Rennserie (1×, R-66-Logik) steht deshalb nicht am 2. Fahrtag, sondern an einem Tag ohne Motorrad (Schablone: Mi, nach dem lockeren Rad).

**Geltungsbereich (wichtig, gegen Missverständnis):** Der Rennserien-Mikrozyklus ersetzt den 3:1-Zyklus **ausschließlich zwischen dem ersten und letzten Rennen der Serie**. In Übergangs-, Off- und Vorbereitungsphase bleibt der 3:1-Mesozyklus (Abschnitt 1) mit den MX-Adaptionen die Wochenstruktur – Fahrtechnik-/Rad-Grundlage-Alternierung (16.4), reduzierte Masters-Blockwoche (R-83(3)), Deload/Tests (R-02). Die Preseason-Progression (Punkt 3 unten) ist dabei der übergeordnete Phasenverlauf (Makroebene, 10.1), **kein Ersatz** für den 3:1-Rhythmus darunter: Sie bestimmt, was die Wellen betonen (erst Volumen, dann Intensität), der Mesozyklus strukturiert weiterhin Belastungs- und Entlastungswochen.

**2. Frische-Hierarchie (Sicherheits- und Qualitätsregel, präzisiert R-42/R-54):** Streckenzeit hat **Frische-Priorität** – intensives Fahren in ermüdetem Zustand ist primär ein **Sturzrisiko**, nicht nur ein Qualitätsproblem (Swanepoel: 50 Runden voll bei starker Müdigkeit = "gefährlich"; Sipes: bei jeder Streckenfahrt möglichst frisch wegen Sturzrisiko). Konsequenz: Support-Training absorbiert Resterschöpfung, nie umgekehrt – nach hartem Krafttraining ist lockeres Radfahren vertretbar, aber kein intensiver Fahrtag nach erschöpfendem Off-Bike-Training. Die kontrollierte Ausnahme bleibt MX10 (Fatigue Technique) in dosierter, geplanter Form.

**3. Preseason-Progression SX (Okt–Saisonstart, konkretisiert R-31):** Okt: Volumen (lange Z1/Z2-Radausfahrten ~2–3h + lange Motos) → Nov–Mitte Dez: kürzer und intensiver bis zum Intensitäts-Peak → letzte ~2 Wochen: Taper mit Sprints von 2–8 Runden statt 30-Runden-Motos, Rad auf 1–1,5h gekürzt, Kraft nur Erhalt. Intensive Swanepoel-Wochenschablone als Referenz: 4 Fahrtage (Mo/Di/Do/Fr, wechselnde Schwerpunkte Speed/Technik), Mi+Sa Rad, 3 Gym-Einheiten (2 Ganzkörper + 1 Rumpf), morgens kurze Mobility-/Core-/Ruder-Routine. Elite-Referenzformat Cardio-Moto (Park/Roczen): ~1h mit 50–60 Runden bei kontrollierter Intensität.

**4. Dokumentierte Park-Prinzipien (bestätigen bestehende Regeln auf Elite-Niveau):**
- **"Movement before load":** monatelang Technikqualität vor Gewichtssteigerung, jede Krafteinheit beginnt mit Band-Aktivierung – deckt sich mit 8.5-Phase "Anatomische Anpassung" und 16.5.4 ("Bewegung zählt, nicht Gewicht").
- **"Lieber unterfordert als überlastet":** tägliche Zustandsabsprache statt sturem Plan (= unsere 5.2/5.5-Logik); eine verpasste Einheit verfällt ersatzlos statt nachgeholt zu werden (= R-61-Skip-Logik, dokumentiert bestätigt).
- **Ablehnung MX-imitierender Gymnastik-Übungen** (geringe Übertragbarkeit) – konsistent mit unserer Ablehnung von Transfer-Gadgets (R-82).

**5. Übergangsperiode MX präzisiert (10.1-Delta):** Nach Saisonende **2–6 Wochen echte Dirt-Bike-Pause** (Swanepoel: 2 Wochen komplett frei + 2 Wochen leicht; Troll Training: 4–6 Wochen Bike-Pause), danach Fitness-Aufbau off-bike vor Wiederaufnahme des Fahrens. Ski-Erg/Rudergerät sind dokumentierte Support-Alternativen mit Oberkörperanteil (Troll Training, Swanepoel-Morgenroutine); Schwimmen primär als Reha-Werkzeug bei Verletzung (gelenkschonend, Anknüpfung R-07/11).

**Bewusst nicht aufgenommen:** Sportpsychologie/Mentaltraining (Christian Glasgow) – bleibt als eigenes, noch nicht abgebildetes Kapitel im Backlog; Low-Carb-/fettadaptierte Ernährungsansätze aus Forenberichten über einzelne Trainer (Quelle zweiter Hand, kollidiert mit der Fueling-Evidenz in Abschnitt 13); Social-Media-Coaching-Accounts ohne dokumentierte Methodik.

---

### 16.5 Sonderprofil Hyrox: Renn-Diagnostik als Planungsbasis (neu – abgeleitet aus dokumentierter Trainer-Praxis, Evidenzgrad C/D)

**Einordnung:** Hyrox war bisher nur im Sport-Cocktail (Abschnitt 4) und in der Limiter-Logik (R-43) abgedeckt. Die folgenden fünf Bausteine stammen aus dokumentierter, hochwertiger Trainer-Praxis (zwei vollständige 12-Wochen-Referenzpläne) und füllen die Hyrox-spezifischen Lücken. Kennzeichnung analog MX (16.4.7): C = bewährte Coaching-Praxis, D = Produktprotokoll – keine Hyrox-spezifische Peer-Review-Evidenz, aber konsistent mit den belegten Grundprinzipien des Frameworks (Limiter R-43, Blockstruktur 1, Taper 7, Autoregulation 3.2).

#### 16.5.1 Renn-Split-Diagnostik und Zeitbudget (Kernbaustein)

Hyrox-Resultate sind perfekt segmentiert (8 Läufe, 8 Stationen, Roxzone) und öffentlich – das macht eine **automatisierte Schwächen-Diagnose** möglich, präziser als jeder Feldtest:

1. **Splits erfassen:** Letzte Rennzeit zerlegt in Laufen total, jede Station einzeln, Roxzone – plus Perzentil je Komponente gegenüber dem Feld (aus Ergebnisliste; V1: manuelle Eingabe, später Import).
2. **"Wo liegt die Zeit"-Analyse:** Komponenten nach Perzentil sortieren. Referenzbeispiel: Laufen Top 22,5 % vs. Stationen Top 66,7 % → der Plan wird ein "Kraftplan mit Laufanteil, nicht ein Laufplan mit Kraftanteil". Stärken (bereits gute Perzentile) bekommen **reduzierten Umfang auf Erhaltungsdosis** – "jede zusätzliche Laufstunde ist verlorene Zeit", wenn Laufen schon die Stärke ist (konsequente Anwendung von R-43).
3. **Zeitbudget statt Wunschziel:** Zielzeit = Summe der Komponenten-Ziele, jede mit Maßnahme ("Woher"): z. B. −5:45 Stationen (Kniebeuge/Wall Balls/Burpees/Lunges), −0:52 Roxzone (Ablauf), −0:25 Laufen (halten). Das macht das Ziel transparent herleitbar statt behauptet – konsistent mit 10.3.2, und als Spanne kommunizieren (Ziel + Stretch).
4. **Penalty-Analyse:** Kassierte Penalties (z. B. 30 s Lunges, Knie nicht am Boden) sind "geschenkte Zeit" – daraus wird eine **Technik-Regel für jede Trainingswiederholung** ("Knie berührt den Boden, jedes Mal, ohne Ausnahme"), keine Tempoanweisung. Folgekosten mitrechnen (langsamste Laufrunde direkt nach der Penalty-Station).

#### 16.5.2 Wochenstruktur: harte Tage als Kontingent + vorab definierte Streichreihenfolge

- **Zwei harte Tage pro Woche, mehr nicht** (z. B. Mo Kraft schwer + Sa Compromised/Block) – alles dazwischen Technik oder locker. Bei Masters-Athleten ist die Erholung der begrenzende Faktor, nicht der Wille: Einheitenzahl an die Regenerationskapazität anpassen (Referenz: 9 Einheiten mit 62 statt 11), harte-Tage-Kontingent altersabhängig konservativ.
- **Streichreihenfolge vorab festlegen (neu, verallgemeinerbar über Hyrox hinaus):** Jeder Plan definiert im Voraus, welche Einheiten bei knapper Woche zuerst fallen (Referenz: "zuerst Fr PM, dann Mo PM, dann Fr AM – der Montag wird nie gestrichen"). Das ergänzt R-06/R-35: Die Ankereinheit(en) der Woche sind benannt und geschützt, die Opfer-Reihenfolge ist eine Vereinbarung, keine Tagesentscheidung.
- **Verfeinerung zu R-06 (dichteabhängig):** Bei hoher Einheitendichte (≥8–9/Woche) wird ein einzelner verpasster Tag **übersprungen, nicht umverteilt** – "die Woche läuft normal weiter". Umverteilung (R-06) würde bei dieser Dichte andere Tage überladen. R-06-Rebalancing gilt weiterhin für Pläne mit niedrigerer Dichte.
- **Einfache Readiness-Kurzregel im Athleten-Wortlaut:** "Zwei Morgen hintereinander erhöhter Ruhepuls, schlechter Schlaf oder Infekt → [definierte Streich-Einheiten] fallen, die Ankereinheiten bleiben" – das ist die athletenverständliche Fassung der 5.2-Mehrsignal-Logik. Rote Linie separat: Schmerz in Knie/Achillessehne/unterem Rücken ≠ Muskelkater → nicht weitertrainieren, abklären (R-07/12.2).

#### 16.5.3 Compromised-Running-Progression und Roxzone-Training

**Compromised Running** (Laufen + Station im Wechsel) ist DIE hyrox-spezifische Einheit und folgt einer klaren 12-Wochen-Progression: Technikblock alle 8 Stationen (halbe Distanz, volle Pause) → 4 Runden → 6 Runden → Halbsimulation (volle Stationsdistanz) → **Großer Block 8 Runden** (härteste Einheit, Spitzenwoche) → **Vollsimulation** (Generalprobe inkl. Verpflegung/Schuhe/Transitionen, Run 1 bewusst im Zielkorridor – "kein Wettkampf, Ergebnis definiert die Renntaktik") → "scharf und kurz" in der letzten schweren Woche. Pace-Vorgabe im Compromised = Renntempo-Korridor, nicht schneller.

**Roxzone/Transition-Training:** Wechselzeiten sind Ablauf, keine Fitness ("durchlaufen statt gehen, Ausrüstung am Platz, keine Trinkpause an der Station") – ab Planmitte **mit der Uhr** trainieren, Zielwerte progressiv (z. B. 75 s → 70 s → 60 s). Die Roxzone ist eine eigene, messbare Zeitbudget-Komponente (16.5.1).

#### 16.5.4 Kraft-Blockstruktur Hyrox + Über-Renngewicht-Prinzip

- **Blockfolge:** Basis (Technik, 6–8 Wdh., neue Übungen lernen – "Bewegung zählt, nicht Gewicht") → Maximalkraft (4–5 Wdh., volle Pausen 2–3 min, "die Einheiten dürfen sich langsam anfühlen – wer nach der Krafteinheit außer Atem ist, hat die falsche Einheit gemacht") → Spezifik/Kraftausdauer (Pausen verkürzen, Last halten) → Taper (Sätze halbieren, Gewichte halten; letzte Lasteinheit ~Tag −5). Deload-Definition: **Sätze halbieren, Gewichte halten** – nicht Gewichte senken.
- **Über-Renngewicht-Prinzip:** Stationsgewichte im Training regelmäßig **über** Renngewicht (Referenz: Sled Push 170–180 kg bei 152 kg Renngewicht), damit das Renngewicht am Wettkampftag submaximal ist. Renngewichte sind fixe Referenzdaten je Division (Open/Pro, Männer/Frauen) und im Profil hinterlegt.
- **Autoregulation (Athleten-Wortlaut):** "Alle Zahlen sind Planwerte. Geht der letzte Satz nicht mit sauberer Technik durch, bleibt das Gewicht eine Woche stehen; der Plan bricht dadurch nicht." – konsistent mit 3.2/R-46, aber als einfache, vorab kommunizierte Regel.
- **Test-Batterie** in der Deload-Woche (R-02-Kopplung): 5RM-Grundübungen + Stations-Zeittests (100 Wall Balls, Sled Push auf Zeit etc.) unter **identischen Bedingungen** wie beim Ausgangstest (gleiche Tageszeit, Reihenfolge, Aufwärmroutine – "sonst sind die Zahlen nicht vergleichbar").

#### 16.5.5 Renntaktik vorab festlegen (Erweiterung von 7.3 auf Stationsebene)

Vier Entscheidungstypen, die **vor** dem Rennen feststehen und ab Planmitte in jedem Compromised-Training geübt werden:
1. **Pacing-Korridor Laufen:** enger Korridor für alle 8 Runden (Referenz: 4:28–4:35), Run 1 explizit gedeckelt ("fühlt sich zu langsam an – das ist genau richtig"; Referenzfehler: Run 1 4:16, Run 8 5:05 = 49 s Spreizung, Ziel ≤7 s).
2. **Satzpläne für Schwächen-Stationen ab Rep 1:** z. B. Wall Balls 10×10 mit 10 s Pause, "eingeteilt ab Rep 1, nicht erst wenn es brennt".
3. **Penalty-Regeln:** Technikregel schlägt Tempo (Knie am Boden, jede Wiederholung).
4. **Transition-Prozess:** Roxzone-Ablauf als Checkliste (durchlaufen, Material am Platz).

**Für die Engine:** Die Vollsimulation (16.5.3) liefert die Daten, aus denen diese vier Entscheidungen final fixiert werden – danach gilt: "Nichts Neues in Wettkampfwoche" (keine neue Übung, kein neues Gel, keine neuen Schuhe).

### 16.6 Wettkampf-Segment-Diagnostik sportartübergreifend (Verallgemeinerung von 16.5.1)

**Prinzip:** Das Hyrox-Modell (Renn-Splits → Perzentile → Zeitbudget → fokussierter Plan) wird überall angewendet, wo Wettkämpfe segmentierte, vergleichbare Daten liefern – als externe Ergänzung zu internen Tests (3.2) und Limiter-Profilen (R-43, 16.4.9):

| Sportart | Verfügbare Segmente | Feld-Benchmark | Taktik-Ableitungen |
|---|---|---|---|
| Hyrox | 8 Läufe, 8 Stationen, Roxzone | Perzentile aus Ergebnisliste | Vollständig (16.5.1–16.5.5) |
| Triathlon | Swim / T1 / Bike / T2 / Run | Perzentile aus Ergebnisliste – **noch sauberer als Hyrox** | Limiter-Disziplin (R-43) direkt aus Rennen statt nur aus Tests; Wechselzonen-Training analog Roxzone; Zeitbudget je Disziplin |
| MX | Startphase (Position Runde 1 vs. Ziel), Rundenzeiten (Transponder), Lap Decay | Gap zur Klassenspitze / Top-10-Rundenzeiten – keine Perzentile, aber echter Feldvergleich | Start-Schwäche → MX06-Fokus; Decay-Gap → MX09/aerobe Basis; ergänzt das interne Limiter-Profil (16.4.9) mit Außenreferenz |
| Laufen (Straße) | km-Splits, Halbzeiten, Pacing-Spreizung | Negativ-/Positiv-Split-Vergleich, Alters-/Geschlechtsklassen-Perzentile wo verfügbar | Pacing-Korridor (7.3) aus realem Rennverhalten kalibrieren statt nur aus GAP-Modell |
| Fußball / Ski | Keine sauberen öffentlichen Segmente | – | Bleibt beim internen Monitoring (Abschnitt 5, 16.4.9-Analogie) |

**Universelle Übernahmen aus dem Hyrox-Modell (gelten ab jetzt für ALLE generierten Pläne, nicht nur Hyrox):**
1. **Ankereinheit + Streichreihenfolge:** Jeder Wochenplan benennt seine 1–2 Ankereinheiten (werden nie gestrichen) und die vorab vereinbarte Reihenfolge, in der Einheiten bei knapper Woche fallen – als Teil des Trainingsskeletts (R-35), Erweiterung von R-61 über Hyrox hinaus.
2. **Zeitbudget-Transparenz bei Wettkampfzielen:** Wo segmentierte Daten existieren, wird die Zielzeit als Summe der Komponenten-Ziele mit Maßnahme hergeleitet (konsistent 10.3.2 – als Spanne, nie als Versprechen).
3. **Vorab fixierte Renntaktik** (R-64-Prinzip) für jede Sportart mit Wettkampfziel, Umfang sportartabhängig.


---

## 17. Workout-Compiler: Von der Trainingswissenschaft zur Geräte-Datei

**Bisherige Lücke:** Das Framework definiert bisher, **was** trainiert werden soll (Zonen, Formate, Progression) – aber nicht, wie das in eine tatsächlich auf Garmin/Wahoo/Zwift ladbare, strukturierte Workout-Datei übersetzt wird. Ohne diesen Layer bleibt die gesamte bisherige Wissenschaft eine Beschreibung ohne direkten Weg aufs Gerät.

### 17.1 Generisches Step-Schema

Jede Einheit wird intern als Abfolge von Steps repräsentiert, bevor sie exportiert wird – unabhängig vom Zielformat:

| Feld | Beschreibung |
|---|---|
| Step-Typ | Warm-up / Intervall (Arbeit) / Erholung / Cool-down / Wiederholungsblock |
| Dauer | Zeit- oder distanzbasiert |
| Zielgröße | Power / Pace / HF / RPE – Priorität nach 9.2 (Power > Pace > HF, wo verfügbar) |
| Ziel-**Band** | Min/Max, **kein Einzelwert** – konsistent mit dem Zonenmodell (Abschnitt 2), das ebenfalls Bänder statt Fixwerte nutzt, und mit der Terrain-Toleranz aus 5.7.1 |
| Kadenz-Ziel | Optional, aus 2.1 |
| Wiederholungszahl | Für Intervallblöcke (z. B. "5×") |

### 17.2 Mapping-Regeln: von der Prescription zur konkreten Zahl

Die abstrakte Vorgabe (z. B. "Schwelle, Double-Threshold-Format, 2×8min") wird beim Kompilieren in konkrete Bänder übersetzt:
1. **Zonen-Grenzen** aus dem letzten Test (3.2) des Athleten.
2. **Struktur** aus dem Sport-Cocktail (Abschnitt 4) bzw. dem Double-Threshold-Format (Abschnitt 1).
3. **Bei Race-Day-Sessions:** GAP-Anpassung nach Streckenprofil (7.3) statt eines einheitlichen Zielwerts über die gesamte Distanz – Steps werden dann streckenbasiert statt zeitbasiert generiert.

### 17.3 Export & Geräte-Push

- Export in Standardformate: **FIT** (Garmin), **ZWO** (Zwift), kompatible Formate für Wahoo/Hammerhead.
- Push über die jeweilige Plattform-API direkt auf Uhr/Radcomputer, sodass der Athlet die Einheit während der Ausführung mit Ist- vs. Ziel-Band angezeigt bekommt.
- **Bänder, keine Einzelwerte, werden angezeigt** – der Athlet sieht direkt am Gerät, dass ein Wattspike am Hügel innerhalb des Bands liegt, ohne dass ein Alarm ausgelöst wird (Anknüpfung an 5.7.1).

### 17.4 Beispiel (aus der Ausgangsfrage, ins Schema übersetzt)

Der Beispiel-Workout "Rad Threshold" würde intern so kompiliert:

| Step | Typ | Dauer | Ziel-Band | Wiederholung |
|---|---|---|---|---|
| 1 | Warm-up | 10min | locker steigend | – |
| 2 | Intervallblock A | 4min Arbeit / 4min Erholung | 170–205W / 80–110W | 5× |
| 3 | Übergangspause | 5min | ~80W | – |
| 4 | Intervallblock B | 4min Arbeit / 4min Erholung | 200–240W / 80–110W | 2× |
| 5 | Cool-down | 9min | locker fallend | – |

### 17.5 Sonderfälle

- **Double-Threshold-Format (Abschnitt 1):** Kurze Intervalle statt langer Steady-Blöcke – der Compiler muss Wiederholungsblöcke (Step-Gruppen mit Zähler) unterstützen, nicht nur lineare Einzel-Steps.
- **Race-Day-GAP-Segmente (7.3):** Steps werden streckenbasiert statt zeitbasiert generiert, mit individuellem Zielband pro Abschnitt nach Höhenprofil.
- **Kombinierte Ziele:** Power-Band als Primärziel, HF als sekundäre Kontrollanzeige (9.2) – beide gleichzeitig anzeigen, aber nur die Power-Zielabweichung löst ein Feedback/Downgrade-Signal aus (5.5), nicht die HF allein.

---

## 18. Quellenbasis

**Motocross-spezifisch (peer-reviewed, stützt 16.4.1/16.4.5–16.4.8 und 9.3):**
- Konttinen, T., Häkkinen, K., Kyröläinen, H. (2007). Cardiopulmonary loading in motocross riding. *J Sports Sci*, 25(9), 995–999. PMID 17497401 (Erstautor bis zum 24.10.2026 hier als "N." geführt; Crossref und PubMed: Tomi Konttinen)
- Konttinen, T. et al. (2008). Cardiorespiratory and neuromuscular responses to motocross riding. *J Strength Cond Res*, 22(1), 202–209. PMID 18296976
- Ascensão, A. et al. (2008). Physiological, biochemical and functional changes induced by a simulated 30 min off-road competitive motocross heat. *J Sports Med Phys Fitness*, 48(3), 311–319. PMID 18974716
- Gobbi, A. et al. (2005). Physiological characteristics of top level off-road motorcyclists. *Br J Sports Med*, 39(12), 927–931
- Simões, V.R. et al. (2016). Neuromuscular and Blood Lactate Response After a Motocross Training Session in Amateur Riders. *Asian J Sports Med*, 7(2), e23805

**Athletik/Krafttraining (stützt 8.5–8.7):**
- Rønnestad, B.R., Mujika, I. (2014). Optimizing strength training for running and cycling endurance performance: A review. *Scand J Med Sci Sports*, 24(4), 603–612
- Rønnestad, B.R. et al. (2010). In-season strength maintenance training increases well-trained cyclists' performance. *Eur J Appl Physiol* – eine Erhaltungseinheit/Woche hält die Kraftgewinne, null führt zum Verlust
- Blagrove, R.C., Howatson, G., Hayes, P.R. (2018). Effects of Strength Training on the Physiological Determinants of Middle- and Long-Distance Running Performance: A Systematic Review. *Sports Medicine*, 48, 1117–1149
- Lauersen, J.B., Bertelsen, D.M., Andersen, L.B. (2014). The effectiveness of exercise interventions to prevent sports injuries: a systematic review and meta-analysis of randomised controlled trials. *Br J Sports Med*, 48, 871–877 – Krafttraining reduziert akute Verletzungen auf <1/3, Überlastungsverletzungen um fast die Hälfte
- Petersen, J. et al. (2011). Preventive effect of eccentric training on acute hamstring injuries in men's soccer. *Am J Sports Med*, 39(11), 2296–2303 – Nordic Hamstring Curls, ~60–70 % weniger Hamstring-Verletzungen

**Monitoring/Methodik (stützt 16.4.6/16.4.8, 5.2/5.3):**
- Saw, A.E., Main, L.C., Gastin, P.B. (2016). Monitoring the athlete training response: subjective self-reported measures trump commonly used objective measures. *Br J Sports Med*, 50(5), 281–291
- Claudino, J.G. et al. (2017). The countermovement jump to monitor neuromuscular status: A meta-analysis. *J Sci Med Sport*, 20(4), 397–402
- Haddad, M. et al. (2017). Session-RPE Method for Training Load Monitoring: Validity, Ecological Usefulness, and Influencing Factors. *Front Neurosci*, 11, 612 (stützt R-49)
- Rebelo, A. et al. (2026). Monitoring Training Effects in Athletes: A Multidimensional Framework for Decision-Making. *Sports Medicine*, 56(7), 1603–1624
- Núñez-Cortés, R. et al. (2022). Handgrip strength measurement protocols — systematic review and meta-regression, >3 Mio. Teilnehmer. *Clinical Nutrition*. PMID 36215867 (Protokollstandardisierung Grip-Messung)
- Granero-Gallegos, A. et al. (2020) & Manresa-Rocamora, A. et al. (2021). Meta-Analysen zu HRV-geführtem Ausdauertraining – kleine bis moderate Vorteile, keine konsistent großen Performance-Vorteile: stützt Mehrsignal-Prinzip (5.2) statt HRV-Einzelentscheid

**MX-Coaching-Praxis (Evidenzgrad C – dokumentierte Praxis, kein Wirksamkeitsnachweis; stützt 16.4.7/16.4.11):**
- Motocross Action Magazine (2021). Ten Things About the Pro's Favorite Technique Drills (Circle Drill, Figure-8, Constraint Laps, Braking Drills)
- Racer X (2013). Ryan Hughes Riding School (Technik, Starts, Turns, Whoops, Line Selection)
- Cycle News (2022). A Weekend at the Baker's Factory (Warm-up, Starts, 2×20-min Mains, Gym)
- Sports Illustrated (2016). Training with Ken Roczen – dokumentierte Methodik von Trainer Peter Park (3h-Z1/Z2-Rad, Cardio-Moto 1h/50–60 Runden, Movement-before-load, "lieber unterfordert als überlastet", verpasste Einheit verfällt)
- Racer X (2018). 3 on 3: Training Timing (Thomas/Sipes/Weimer) – In-Season-Fahrwoche Mo/Di Motos + Do Sprints/Starts, Preseason-Progression Okt–Dez, 2-Wochen-Taper, Frische-Regel wegen Sturzrisiko
- Racer X (2018). Open Mic: Gareth Swanepoel (Trainer u. a. Webb/Plessinger) – Preseason-Wochenschablone (4 Fahrtage, 2 Radtage, 3 Gym), Frische-Hierarchie (Support-Training absorbiert Ermüdung, nie das Fahren), Übergangsperiode 2+2 Wochen, Schwimmen als Reha-Pfad
- Direct Motocross (2023). Interview Alex Martin & John Wessling (Troll Training) – aerobe Basis moderat, Kraft ab Jugendalter, Off-Season 4–6 Wochen Bike-Pause, Ski-Erg/Rudern als Support, häufigster Fehler: zu hohe Intensität

**Allgemeine Trainingswissenschaft:**

- ACSM (American College of Sports Medicine) – Position Stand "Exercise and Fluid Replacement", Sawka et al. – Schweißraten-Richtwerte, Rehydrations-Empfehlung (450–675ml pro 0,5kg Gewichtsverlust)
- EFSA (European Food Safety Authority) – 30–35 ml/kg als Tagesbasiswert für Flüssigkeitszufuhr
- Jones, A.M. et al. – Diätetisches Nitrat (Rote-Bete) und Sauerstoffkosten der Belastung/Bewegungsökonomie via Stickstoffmonoxid-Weg
- Foster, C. et al. (2001, J Strength Cond Res) – Session-RPE als Belastungsmonitoring-Methode, ursprünglich für Mannschaftssportarten entwickelt und validiert
- Mifflin, M.D. & St Jeor, S.T. et al. (1990, Am J Clin Nutr) – BMR-Referenzformel, ±10 % Genauigkeit ggü. indirekter Kalorimetrie, Goldstandard gegenüber älteren Formeln (z. B. Harris-Benedict)
- Cunningham, J.J. (1980, Am J Clin Nutr 33:2372–2374) – BMR = 500 + 22 × fettfreie Masse; Geschlecht und Alter tragen daneben kaum bei (6.5, Punkt 1b)
- Thompson, J. & Manore, M.M. (1996, J Am Diet Assoc 96(1):30–34) – Cunningham bei Ausdauersportlern die genaueste der geprüften Formeln (Männer innerhalb 158, Frauen 103 kcal/Tag)
- ten Haaf, T. & Weijs, P.J.M. (2014, PLoS ONE 9(10):e108460) – 90 Freizeitsportler: Cunningham 84,9 % (M) bzw. 78,4 % (F) auf ±10 %, Mifflin und die übrigen gängigen Formeln unter 50 %
- Frings-Meuthen, P. et al. (2021, Front Physiol 12:641455) – 113 Master-Athleten (35–84 J.), fettfreie Masse per Bioimpedanz: Cunningham im Mittel 4 % (M) bzw. 6 % (F) neben dem gemessenen Grundumsatz, nach De Lorenzo die zweitgenaueste Formel
- Herrmann, S. et al. / Ainsworth, B. et al. – 2024 Compendium of Physical Activities, MET-Werte für Lauf-, Kraft- und weitere Trainingsformen

- Seiler, S. – 80/20-Intensitätsverteilung (Polarized Training)
- Daniels, J. – VDOT-System
- Bakken, M. (2022, 2025 Blogpost; 2026 Buch "The Norwegian Method Applied") – Double-Threshold-Praxis
- Kelemen et al. (2023) – Systematisches Review Norwegische Doppelschwellen-Methode
- Issurin, V. (2010) – Block-Periodisierung
- Stöggl & Sperlich (2014, Frontiers in Physiology) – Polarized vs. Threshold vs. HIT vs. High-Volume
- Lydiard, A. – Aerober Basisaufbau
- Maffetone, P. – MAF-Methode (180-Formel)
- Hickson, R. (1980) – Interferenzeffekt Kraft/Ausdauer
- Coutts & Reaburn u. a. – Session-RPE als validierte Belastungsmetrik bei Mannschaftssportlern (Kombination subjektiv/objektiv)
- Banister/Coggan-Modell – CTL/ATL/TSB als Belastungs-/Formsteuerung (Grundlage vieler Trainingsplattformen inkl. TrainingPeaks)
- Rønnestad, Hansen & Ellefsen (2012, 2014, Scand J Med Sci Sports) – Block-Periodisierung (3:1-Verhältnis) vs. traditionelle Periodisierung bei trainierten Radfahrern
- Mountjoy et al. (IOC-Konsensus-Statement, 2014/2018) – RED-S (Relative Energy Deficiency in Sport)
- Melin et al. (2014, LEAF-Q) / Lundy et al. (2022, LEAM-Q) – Screening-Fragebögen für Energieverfügbarkeit
- Mujika & Padilla (2003, Med Sci Sports Exerc) – Wissenschaftliche Basis für Tapering-Strategien
- Bosquet et al. (2007, Meta-Analyse) & Wang, Z. et al. (2023, PLOS ONE, Meta-Analyse, 14 Studien) – Effekt von Tapering auf Ausdauerleistung
- Rønnestad & Mujika (2014, Scand J Med Sci Sports, Review) – Krafttraining zur Optimierung von Lauf-/Radökonomie bei Ausdauerathleten
- Beattie et al. (2014, Sports Medicine, systematisches Review) – Effekt von Krafttraining auf Laufökonomie (bis zum 20.10.2026 hier als Meta-Analyse von 2017 geführt; bei Crossref gibt es sie so nicht)
- Coggan, A. (Performance Management Chart / TSB-Konzept) – ursprünglich als Renn-/Peaking-Werkzeug konzipiert, nicht als tägliches Trainings-Gate
- Coggan, A. & Allen, H. ("Training and Racing with a Power Meter") – NP, IF, VI, TSS als Standard-Leistungsmetriken
- Vergleichsstudien Muskelschädigungs-Marker (CK/LDH) Radfahren vs. Laufen bei vergleichbarer Intensität – geringere exzentrische Belastung beim Radfahren als Erklärung
- Grade-Adjusted Pace (GAP) – etabliertes Konzept zur effort-basierten statt pace-basierten Pacing-Steuerung auf hügeligem Terrain
- Aerobic Decoupling (Pace/Power:HF-Drift) – etablierter Marker für nachlassende aerobe Kontrolle innerhalb einer Einheit, häufig im Kontext von Marathonvorbereitung verwendet
- IAAF/World Athletics – Richtlinie zu Höhentrainingslager-Dauer (3 Wochen) und Re-Akklimatisationsfenster (12–14 Tage) vor Wettkämpfen auf Meereshöhe
- Chapman et al. (2014, J Appl Physiol) – Timing der Rückkehr von Höhentraining für optimale Meereshöhen-Leistung
- Saunders et al. (World Athletics, "Special Environments: Altitude and Heat") – Hitzeakklimatisierungsprotokolle (7–14 Tage bzw. 4–6-Wochen-Variante)
- Tanaka, H. & Seals, D.R. (2008, J Physiol) – Endurance exercise performance in Masters athletes: VO2max-Verfall als Hauptmechanismus des Leistungsrückgangs im Alter, abgeschwächt durch beibehaltene Trainingsintensität (stützt 1.3/R-83)
- Borges, N.R. et al. (2016) – Age-related changes in performance and recovery kinetics in masters athletes (narrative Review): verlangsamte Erholungskinetik bei Masters, v. a. nach intensiver/muskulär schädigender Belastung (stützt 1.3/R-83)
- Rosenblat, M.A. et al. (2019, J Strength Cond Res, Meta-Analyse) – Polarized vs. Threshold Training Intensity Distribution: polarisiert überlegen bei gut trainierten Athleten mit hohem Volumen – die Volumen-Bedingung stützt die volumenabhängige Skalierung in 1.1
- Rønnestad, B.R. et al. (2020, Scand J Med Sci Sports; 2021 Folgestudie, Int J Sports Physiol Perform) – Kurzintervalle (3×13×30s/15s) induzieren bei trainierten/Elite-Radfahrern überlegene Anpassungen gegenüber effort-gematchten Langintervallen (4×5min) – stützt 4.2-Variante (b)
- Bossi, A.H. et al. (2020, Int J Sports Physiol Perform) – Optimizing Interval Training Through Power-Output Variation Within the Work Intervals: Intensitätsvariation innerhalb des Arbeitsintervalls erhöht akut die Zeit nahe VO2max bei gleicher mittlerer Leistung – stützt 4.2-Variante (c)
- Foster, C. (1998, Med Sci Sports Exerc) – Trainingsmonotonie und "Strain" als Risikofaktoren für Krankheit/Overreaching – stützt den Monotonie-Guardrail in 4.2/R-84
- Moore, D.R. et al. (2015, J Gerontol A Biol Sci Med Sci) – Protein ingestion to stimulate myofibrillar protein synthesis requires greater relative protein intakes in healthy older versus younger men: ~0,40 g/kg/Mahlzeit bei Älteren vs. ~0,24 g/kg bei Jüngeren – stützt 1.3/R-83 Punkt 4
- Breen, L. & Phillips, S.M. (2011, Nutrition & Metabolism) – Skeletal muscle protein metabolism in the elderly: Interventions to counteract the "anabolic resistance" of ageing – Konzeptgrundlage anabole Resistenz (1.3/R-83 Punkt 4)
- Hickson, R.C. et al. (1981/1982/1985, J Appl Physiol / Med Sci Sports Exerc, Studienreihe) – Reduced training frequencies/duration and maintenance of aerobic power bzw. reduced intensities and loss: VO2max bleibt bei stark reduzierter Frequenz/Dauer erhalten, solange die Intensität erhalten bleibt – stützt den Erhaltungsmodus in 1.3/R-83(1)
- Mujika, I. & Padilla, S. (2000, Sports Medicine, Part I + II) – Detraining: loss of training-induced physiological and performance adaptations: Verlust und Wiederaufbau von Anpassungen nach Trainingspause; Re-Adaptation bei Trainingserfahrenen schneller als der Erstaufbau – stützt die Graduierungs-Leitplanken in 11.4/R-86 (Quellenhinweis 11.11.2026, gegen beide Abstracts geprüft: belegt sind der Verlust der Anpassungen nach Trainingspause und dass VO2max bei Trainierten über den Werten Untrainierter bleibt; dass die Re-Adaptation schneller ist als der Erstaufbau, steht dort nicht ausdrücklich — die 8–16 Wochen in 11.4 bleiben eine Leitplanke, keine belegte Zahl.)
- Meta-Analysen zu HIIT bei älteren Erwachsenen (u. a. Systematic Review & Meta-Analyse zu kardiopulmonaler Funktion) – VO2max/VO2peak verbessert sich auch im Alter, Interventionsprotokolle typischerweise 2–3 Einheiten/Woche über Wochenblöcke – stützt den Entwicklungsblock in 1.3/R-83(1)

**Gelände: Höhenmeter, Bergab, Bergauf (stützt Abschnitt 19 und 5.4.1; recherchiert und gegen die Originale geprüft am 24.09.2026; Kürzel wie im Text, a/b trennen gleichnamige Arbeiten eines Jahres; volle Angaben in ENTWURF-ABSCHNITT-19-GELAENDE.md, Teil E):**
- Adejuwon et al. 2026, International Journal of Sports Physiology and Performance — DOI 10.1123/ijspp.2025-0579
- Björklund et al. 2019, Frontiers in Physiology — DOI 10.3389/fphys.2019.00506
- Bohm et al. 2015, Sports Medicine - Open — DOI 10.1186/s40798-015-0009-9
- Buist et al. 2008, The American Journal of Sports Medicine — DOI 10.1177/0363546507307505
- Coates et al. 2021, International Journal of Sports Physiology and Performance — DOI 10.1123/ijspp.2020-0766
- Damsted et al. 2018, International Journal of Sports Physical Therapy — DOI 10.26603/ijspt20180931
- de Waal et al. 2021, International Journal of Sports Physiology and Performance — DOI 10.1123/ijspp.2020-0812
- Espeit et al. 2026, Sports Medicine — DOI 10.1007/s40279-025-02381-5
- Finiel et al. 2026b, Medicine & Science in Sports & Exercise — DOI 10.1249/mss.0000000000004123
- Firminger et al. 2018, Gait & Posture — DOI 10.1016/j.gaitpost.2018.04.042
- Frandsen et al. 2025, British Journal of Sports Medicine — DOI 10.1136/bjsports-2024-109380
- Fredette et al. 2022, Journal of Athletic Training — DOI 10.4085/1062-6050-0195.21
- Genitrini et al. 2022, Journal of Functional Morphology and Kinesiology — DOI 10.3390/jfmk7040103
- Giovanelli et al. 2022a, International Journal of Sports Physiology and Performance — DOI 10.1123/ijspp.2021-0252
- Gottschall & Kram 2005, Journal of Biomechanics — DOI 10.1016/j.jbiomech.2004.04.023
- Hespanhol Junior et al. 2017, Sports Medicine — DOI 10.1007/s40279-016-0551-8
- Ho et al. 2018, Physical Therapy in Sport — DOI 10.1016/j.ptsp.2018.09.010
- Impellizzeri et al. 2020, International Journal of Sports Physiology and Performance — DOI 10.1123/ijspp.2019-0864
- Impellizzeri et al. 2021, Sports Medicine — DOI 10.1007/s40279-020-01378-6
- Lemire et al. 2021a, Frontiers in Physiology — DOI 10.3389/fphys.2021.697315
- Lloria-Varella et al. 2025, International Journal of Sports Physiology and Performance — DOI 10.1123/ijspp.2025-0307
- Loy et al. 1993, Medicine & Science in Sports & Exercise — DOI 10.1249/00005768-199311000-00012
- Marterer et al. 2018, Sportverletzung · Sportschaden — DOI 10.1055/a-0575-2965
- Matijevich et al. 2019, PLOS ONE — DOI 10.1371/journal.pone.0210000
- Matos et al. 2020a, International Journal of Environmental Research and Public Health — DOI 10.3390/ijerph17114037
- Minetti et al. 2002, Journal of Applied Physiology — DOI 10.1152/japplphysiol.01177.2001
- Sabater Pastor et al. 2022, International Journal of Sports Physiology and Performance — DOI 10.1123/ijspp.2021-0362
- van Rassel et al. 2026, International Journal of Sports Physiology and Performance — DOI 10.1123/ijspp.2025-0382
- Viljoen et al. 2021, International Journal of Environmental Research and Public Health — DOI 10.3390/ijerph182312620
- Viljoen et al. 2022, British Journal of Sports Medicine — DOI 10.1136/bjsports-2021-104858
- Vincent et al. 2022, Arthroscopy, Sports Medicine, and Rehabilitation — DOI 10.1016/j.asmr.2021.09.032
- Voloshina & Ferris 2015, Journal of Experimental Biology — DOI 10.1242/jeb.106518
- Zanini et al. 2026, Medicine & Science in Sports & Exercise — DOI 10.1249/mss.0000000000003840
- Assumpção et al. 2020, Scientific Reports — DOI 10.1038/s41598-020-76008-2
- Baggaley et al. 2022, Journal of Biomechanical Engineering — DOI 10.1115/1.4051924
- Baggaley et al. 2024, Journal of Experimental Biology — DOI 10.1242/jeb.246770
- Barrett & Maunder 2025, European Journal of Applied Physiology — DOI 10.1007/s00421-025-05792-4
- Bontemps et al. 2020, Sports Medicine — DOI 10.1007/s40279-020-01355-z
- Bontemps et al. 2022, European Journal of Applied Physiology — DOI 10.1007/s00421-022-04898-3
- Bontemps et al. 2024, Journal of Strength & Conditioning Research — DOI 10.1519/jsc.0000000000004617
- Bontemps et al. 2025, European Journal of Sport Science — DOI 10.1002/ejsc.12240
- Bosquet et al. 2007, Medicine & Science in Sports & Exercise — DOI 10.1249/mss.0b013e31806010e0
- Boyd et al. 2023, Sports Medicine — DOI 10.1007/s40279-023-01839-8
- Braun & Dutto 2003, European Journal of Applied Physiology — DOI 10.1007/s00421-003-0857-8
- Braun & Paulson 2012, Research in Sports Medicine — DOI 10.1080/15438627.2012.697084
- Byrnes et al. 1985, Journal of Applied Physiology — DOI 10.1152/jappl.1985.59.3.710
- Chen et al. 2007, Journal of Sports Sciences — DOI 10.1080/02640410600718228
- Chen et al. 2008, Journal of Science and Medicine in Sport — DOI 10.1016/j.jsams.2007.02.015
- Chen et al. 2009, Journal of Sports Sciences — DOI 10.1080/02640410903062027
- Coratella et al. 2024, European Journal of Applied Physiology — DOI 10.1007/s00421-023-05412-z
- Easthope et al. 2010, European Journal of Applied Physiology — DOI 10.1007/s00421-010-1597-1
- Eston et al. 2000, Scandinavian Journal of Medicine & Science in Sports — DOI 10.1034/j.1600-0838.2000.010004199.x
- Giandolini et al. 2016a, Scandinavian Journal of Medicine & Science in Sports — DOI 10.1111/sms.12583
- Giandolini et al. 2016b, European Journal of Applied Physiology — DOI 10.1007/s00421-016-3437-4
- Gravina-Cognetti et al. 2025, Sports — DOI 10.3390/sports13090294
- Hortobágyi et al. 1993, Medicine & Science in Sports & Exercise — DOI 10.1249/00005768-199308000-00008
- Impellizzeri et al. 2019, International Journal of Sports Physiology and Performance — DOI 10.1123/ijspp.2018-0935
- Khassetarash et al. 2022, Journal of Sport and Health Science — DOI 10.1016/j.jshs.2021.06.001
- Lemire et al. 2018, Research Quarterly for Exercise and Sport — DOI 10.1080/02701367.2018.1510172
- Lemire et al. 2020, Medicine & Science in Sports & Exercise — DOI 10.1249/mss.0000000000002240
- Lemire et al. 2021b, Journal of Sports Sciences — DOI 10.1080/02640414.2020.1847502
- Lima et al. 2018, Human Movement Science — DOI 10.1016/j.humov.2018.05.002
- Lin et al. 2015, Applied Physiology, Nutrition, and Metabolism — DOI 10.1139/apnm-2015-0107
- Lindsay et al. 2021, Journal of Strength & Conditioning Research — DOI 10.1519/jsc.0000000000003924
- Maeo et al. 2015, Applied Physiology, Nutrition, and Metabolism — DOI 10.1139/apnm-2014-0390
- Maeo et al. 2017, PLOS ONE — DOI 10.1371/journal.pone.0173909
- Martinez-Navarro et al. 2026a, Sports — DOI 10.3390/sports14010012
- Matos et al. 2020b, International Journal of Environmental Research and Public Health — DOI 10.3390/ijerph17238902
- Millet et al. 2011, PLoS ONE — DOI 10.1371/journal.pone.0017059
- Paquette et al. 2020, Journal of Orthopaedic & Sports Physical Therapy — DOI 10.2519/jospt.2020.9533
- Paulsen et al. 2012, Exerc Immunol Rev — PMID 22876722
- Rowlands et al. 2001, Journal of Sports Sciences — DOI 10.1080/02640410152006108
- Schwane et al. 1983, Medicine & Science in Sports & Exercise — DOI 10.1249/00005768-198315010-00010
- Schwane et al. 1987, Medicine & Science in Sports & Exercise — DOI 10.1249/00005768-198712000-00008
- Shaw et al. 2018, European Journal of Sport Science — DOI 10.1080/17461391.2018.1449892
- Tallis et al. 2024, Sports — DOI 10.3390/sports12060169
- Toyomura et al. 2018, Applied Physiology, Nutrition, and Metabolism — DOI 10.1139/apnm-2017-0538
- Vanrenterghem et al. 2017, Sports Medicine — DOI 10.1007/s40279-017-0714-2
- Wang et al. 2023, PLOS ONE — DOI 10.1371/journal.pone.0282838
- Westerlind et al. 1992, Journal of Applied Physiology — DOI 10.1152/jappl.1992.72.2.796
- Blagrove et al. 2018, Sports Medicine — DOI 10.1007/s40279-017-0835-7
- Doma & Deakin 2013, Applied Physiology, Nutrition, and Metabolism — DOI 10.1139/apnm-2012-0362
- Doma et al. 2017, Applied Physiology, Nutrition, and Metabolism — DOI 10.1139/apnm-2017-0214
- Eihara et al. 2022, Sports Medicine - Open — DOI 10.1186/s40798-022-00511-1
- Eston et al. 1996, Journal of Sports Sciences — DOI 10.1080/02640419608727714
- Kay et al. 2018, Scandinavian Journal of Medicine & Science in Sports — DOI 10.1111/sms.13251
- Llanos-Lagos et al. 2024, Sports Medicine — DOI 10.1007/s40279-024-02018-z
- Marcora & Bosio 2007, Scandinavian Journal of Medicine & Science in Sports — DOI 10.1111/j.1600-0838.2006.00627.x
- Rønnestad et al. 2010, European Journal of Applied Physiology — DOI 10.1007/s00421-010-1622-4
- Rønnestad et al. 2011, Journal of Strength and Conditioning Research — DOI 10.1519/jsc.0b013e31822dcd96
- Balducci et al. 2016, J Sports Sci Med — PMID 27274660
- Barnes et al. 2013, International Journal of Sports Physiology and Performance — DOI 10.1123/ijspp.8.6.639
- Brill & Kram 2021, Journal of Experimental Biology — DOI 10.1242/jeb.233056
- Daviaux et al. 2013, European Journal of Sport Science — DOI 10.1080/17461391.2012.740505
- Ferley et al. 2013, Journal of Strength and Conditioning Research — DOI 10.1519/jsc.0b013e3182736923
- Ferley et al. 2014, Journal of Strength and Conditioning Research — DOI 10.1519/jsc.0000000000000274
- Ferley & Vukovich 2015, Journal of Strength and Conditioning Research — DOI 10.1519/jsc.0000000000000834
- Finiel et al. 2026a, European Journal of Applied Physiology — DOI 10.1007/s00421-026-06363-x
- Foissac et al. 2008, Medicine & Science in Sports & Exercise — DOI 10.1249/mss.0b013e318167228a
- Giovanelli et al. 2016, Journal of Applied Physiology — DOI 10.1152/japplphysiol.00546.2015
- Giovanelli et al. 2019, European Journal of Applied Physiology — DOI 10.1007/s00421-019-04145-2
- Giovanelli et al. 2022b, International Journal of Sports Physiology and Performance — DOI 10.1123/ijspp.2021-0274
- Giovanelli et al. 2023, European Journal of Applied Physiology — DOI 10.1007/s00421-023-05254-9
- Giovanelli et al. 2026, European Journal of Applied Physiology — DOI 10.1007/s00421-025-05881-4
- Howatson et al. 2011, Medicine & Science in Sports & Exercise — DOI 10.1249/mss.0b013e3181e4b649
- Lemire et al. 2022, Sports Medicine - Open — DOI 10.1186/s40798-022-00491-2
- Lemire et al. 2024, Sports Medicine - Open — DOI 10.1186/s40798-024-00746-0
- Martinez-Navarro et al. 2026b, International Journal of Sports Medicine — DOI 10.1055/a-2813-3109
- Ortiz et al. 2017, European Journal of Applied Physiology — DOI 10.1007/s00421-017-3677-y
- Pellegrini et al. 2015, PLOS ONE — DOI 10.1371/journal.pone.0138906
- Pellegrini et al. 2018, PLOS ONE — DOI 10.1371/journal.pone.0195438
- Saunders et al. 2008, Journal of Strength and Conditioning Research — DOI 10.1519/jsc.0b013e31817bd4e8
- Schwameder et al. 1999, Journal of Sports Sciences — DOI 10.1080/026404199365362
- Seiler & Hetlelid 2005, Medicine & Science in Sports & Exercise — DOI 10.1249/01.mss.0000177560.18014.d8
- Seiler & Sjursen 2004, Scandinavian Journal of Medicine & Science in Sports — DOI 10.1046/j.1600-0838.2003.00353.x
- Tham et al. 2026, Medicine — DOI 10.1097/md.0000000000049977
- Whiting et al. 2020, European Journal of Applied Physiology — DOI 10.1007/s00421-020-04437-y

**Aufwärmen am Renntag (stützt 7.4; nur die erste Zeile ist ein Beleg, der Rest ist Trainerpraxis):**
- Tramontin, A.F., Borszcz, F.K., Costa, V. (2022). Functional Threshold Power Estimated from a 20-minute Time-trial Test is Warm-up-dependent. *Int J Sports Med*, 43(5), 411–417. PMID 34749416
- Laufen: Runner's World Deutschland, Aufwärmen nach Distanz. Rad: TrainingPeaks, Aufwärmen vor dem Radrennen. Mountainbike: TrainerRoad, Aufwärmen und Start im Cross-Country. Triathlon: TrainingPeaks Coach Blog, Fragen zum Rennmorgen. Hyrox: Red Bull, Rat des Trainers Bentler. Langlauf: Craftsbury Outdoor Center, Routine vor dem Marathon. Motocross: Troll Training, Aufwärmen gegen Arm-Pump. Fussball: IFAB-Regel 4 (elektronische Geräte sind im Spiel nicht erlaubt).

**Hinweis für App-Content:** Bei Fußball, MX und Hyrox ist die sportartspezifische Studienlage deutlich schwächer als bei den Ausdauersportarten – dort sollten Inhalte klar als "Best Practice" statt "wissenschaftlich belegt" gekennzeichnet werden.

---

## 19. Gelände: Höhenmeter, Bergab, Bergauf (neu, 24.09.2026)

Dieser Abschnitt regelt, was aus den Höhenmetern für das Training folgt. Die Daten dafür kommen aus drei Stellen:
- Höhenmeter je Einheit und die Schnitte über 4 und 8 Wochen („## Trainingslast");
- das Streckenprofil des Rennens mit Steigungsklassen, grösstem Anstieg und grösster Abfahrt am Stück;
- der Block „## Streckenanforderung" ab 16 Wochen vor dem Rennen.

Das Wichtigste vorweg:
- **Zur Steigerung von Höhenmetern, zum Taper vor Bergrennen und zum Abstieg als Last gibt es keine direkte Studie.** Belegt sind die Bausteine: Muskelschaden bergab, Wiederholungseffekt, Energiekosten am Steilen und Einheiten-Spitzen bei der Distanz.
- Die Regeln setzen diese Bausteine zusammen. Ihre Zahlen sind Setzungen (Best Practice, Evidenzgrad C), wo nicht anders vermerkt.

### 19.1 Wann der Abschnitt gilt, Begriffe

**Gilt,** wenn die Hauptsportart Trail- oder Berglauf ist oder wenn ein A- oder B-Rennen in den nächsten 16 Wochen mindestens eines der folgenden hat (Setzung):
- mindestens 20 Hm/km im Schnitt,
- einen Anstieg am Stück von mindestens 300 Hm,
- eine Abfahrt am Stück von mindestens 300 m.

Die einzelnen Regeln nennen ihre eigenen Auslöser.

**Ohne Streckenprofil** sind Abfahrt, Anstieg und Steilheit am Stück unbekannt, nicht klein. Das betrifft Rennen mit nur den Eckdaten des Veranstalters, eine Datei ohne Höhen und eine Datei von vor dem 24.09.2026. Dann gilt (Setzung, 24.09.2026):
- Ab 20 Hm/km gilt R-78 vorsorglich.
- Ab 20 Hm/km und 300 m Abstieg insgesamt gilt R-72 vorsorglich, mit R-73 und R-75.
- Eine halbe Rennabfahrt als Zahl gibt es erst mit dem Profil. Bis dahin baut der Coach nur über R-72c auf und fragt nach der Streckendatei oder der längsten Abfahrt.
- Grund: Unvorbereitet eine grosse Abfahrt zu laufen, kostet mehr als eine vorsorgliche Gewöhnung, die sich als unnötig erweist.

**Begriffe:**

| Begriff | Bedeutung |
|---|---|
| Rennabfahrt (A_R) | grösste Abfahrt am Stück im Rennen (Streckenprofil) |
| Rennaufstieg | Gesamtaufstieg des Rennens |
| Abstieg einer Einheit (D_E) | gemessen, oder hergeleitet nach R-74d. Er ist eine **Obergrenze** für die grösste Abfahrt am Stück in dieser Einheit. |
| 6-Wochen-Maximum | grösster Abstieg einer Einheit in den letzten 6 Wochen |
| T | Tage bis zum Rennen |
| Taperbeginn | erster Tag des Tapers nach Abschnitt 7 (8–14 Tage vorher) |
| Schlüsseleinheit | Intervalle, Schwelle, langer Lauf mit Abstieg, Bergab-Einheit, Rennen |

**Steigungsklassen:** laufbar 3–10 %, steil 10–20 %, sehr steil ab 20 %, bergauf wie bergab. Was die Grenzen stützt:
- **10 %:**
  - Ab etwa ±10 % hängt die Ökonomie nur noch schwach mit der flachen zusammen (Espeit et al. 2026).
  - Bei 12.5 % hängt sie gar nicht mehr damit zusammen (Balducci et al. 2016, 10 Bergläufer).
  - Bei ±20 % auch in der grösseren Stichprobe nicht (Lemire et al. 2021a, 29 Personen).
  - Laufleistungsmesser sind bis 8 % (van Rassel et al. 2026) bzw. 10 % (Adejuwon et al. 2026) geprüft.
- **20 %:**
  - Darüber gehen die meisten günstiger als sie laufen (19.9).
  - Bergab sind die Laufkosten bei −20 % am tiefsten, danach steigen sie wieder (Minetti et al. 2002).
  - Unterhalb von −15 % arbeitet die Muskulatur praktisch nur noch exzentrisch (Minetti 2002).
- **3 %:** Konvention, keine Studie.

### 19.2 Wie schnell die Höhenmeter steigen dürfen

**Was belegt ist:**
- **Zur Steigerung von Höhenmetern gibt es keine Studie.** Die beste Evidenz zur Steigerung beim Laufen betrifft die Distanz. Sie spricht **gegen Wochenregeln und für Einheiten-Spitzen**. In einer Kohorte mit 5'205 Läufern und 588'071 Einheiten stieg die Rate an Überlastungsverletzungen, sobald eine **einzelne Einheit** die längste der letzten 30 Tage um mehr als 10 % übertraf (Frandsen et al. 2025):
  - um 10–30 %: Faktor 1.64,
  - um 30–100 %: Faktor 1.52,
  - um mehr als 100 %: Faktor 2.28.

  Das Wochenverhältnis hing dort nicht mit Verletzungen zusammen, die ACWR sogar umgekehrt. Beleglage **gut** für die Distanz.
- **Die +10-%-Wochenregel ist schwach belegt:**
  - Ein Plan danach verhinderte bei Einsteigern nicht mehr Verletzungen (Buist et al. 2008, RCT, 20.8 % gegen 20.3 %).
  - Übersichtsarbeiten finden die Evidenz sehr begrenzt (Damsted et al. 2018) bzw. widersprüchlich (Fredette et al. 2022).
  - Die ACWR als Steuergrösse ist methodisch kritisiert (Impellizzeri et al. 2020, 2021).
- **Aufstieg und Abstieg belasten verschiedene Strukturen.**
  - Bergab steigen bei −9° die Aufprallspitze um 54 % und die Bremskraft um 73 %.
  - Bergauf sind die Aufprallspitzen kleiner, bei +9° fehlen sie ganz; dafür steigt dort die Vortriebskraft um 75 % (Gottschall & Kram 2005).
  - Das Kniescheibengelenk ist bergab stärker belastet (Ho et al. 2018).

  Eine einzige „Höhenmeter"-Zahl unterschätzt deshalb den Abstieg (19.5, 19.7).
- **Wo es im Trail verletzt:** Knie, Unterschenkel, Achillessehne, Fuss und Sprunggelenk (Viljoen et al. 2021, 2022; Hespanhol Junior et al. 2017).
- **Vorverletzung:** Eine Verletzung in den letzten 12 Monaten war in einer Kohorte mit 152 Trailläufern ein unabhängiger Risikofaktor (OR 2.1). Eine chronische Krankheit war gleich stark (Viljoen et al. 2021). Beleglage **dünn**.
- **Zeit statt Kilometer:** In der Verletzungswoche von Trailläufern lagen die Kilometer gleich hoch wie sonst, die Zeit aber 12 % und die sRPE 25 % höher (Matos et al. 2020a). Der Volumensprung im Verletzungsflag ist bei uns schon zeitbasiert (Minuten × MSK-Faktor, 15.4), er erfasst Gelände also über die längere Dauer.

**R-69 — Höhenmeter dosieren** (Best Practice, Evidenzgrad C, wo nicht anders vermerkt)
- **(a) Spitze einer Einheit bergauf:**
  - Die geplante Einheit überschreitet `max(1.10 × grösster Aufstieg einer Einheit der letzten 30 Tage, dieser + 150 Hm)`. Dann wird sie gekürzt oder auf zwei Tage verteilt, und der Athlet erfährt warum.
  - Mehr als das Doppelte wird nie geplant.
  - Die Übertragung stammt aus Frandsen 2025. Der Sockel von +150 Hm ist gesetzt, sonst käme eine flache Basis nie vom Fleck.
- **(b) Spitze einer Einheit bergab:** gleich gerechnet mit dem Abstieg und einem Sockel von +100 m, dazu 72 h zwischen zwei neuen Spitzen (R-72c).
- **(c) Keine Umrechnung in Kilometer:** Der Volumensprung (5.4/15.4) bleibt zeitbasiert. Höhenmeter werden nicht in Kilometer umgerechnet („km + Hm/100"), sonst zählte der Anstieg doppelt: einmal über die Minuten, einmal über die Umrechnung.
- **(d) Wochenhinweis, kein Gate:**
  - Steigt der Aufstieg einer Woche über `max(1.3 × Ø der letzten 4 Wochen, Ø + 300 Hm)`, nennt der Coach die Steigerung und fragt nach Achillessehne, Wade und Knie.
  - Es ist nur ein Hinweis, weil das Wochenverhältnis in der grössten Kohorte nicht mit Verletzungen zusammenhing.
- **(e) Verletzung in den letzten 12 Monaten oder Einsteiger:**
  - Die Sockel sinken auf +75 Hm bergauf und +50 m bergab.
  - Nie eine Spitze bei Kilometern und Höhenmetern in derselben Woche.
- **(f) Rückkehr nach Pause (zu R-07):**
  - Höhenmeter erst wieder aufbauen, wenn das flache Volumen das alte Niveau erreicht hat.
  - Nach einer Weichteilverletzung frühestens 4 Wochen nach dem Wiedereinstieg (Vincent et al. 2022, Expertenmeinung).
  - Die Spitzen rechnen dann vom aktuellen 30-Tage-Maximum.
- **(g) Verletzungsflag (5.4.1):** Kriterium 1 („Wochenvolumen-Sprung > 10 %") greift auch, wenn in den letzten 7 Tagen eine Spitze nach (a) oder R-72c überschritten wurde.
- **(h) Aufprallwerte der Uhr** taugen im Gelände nicht als Ersatz für die Knochenlast.
  - Die Bodenreaktionskräfte, aus denen solche Werte stammen, hingen im Labor über Tempi und Steigungen kaum mit der Last im Schienbein zusammen (Matijevich et al. 2019, n = 10).
  - Die Übertragung auf Uhren ist die Folgerung der Autoren.
  - Beleglage **dünn**.

### 19.3 Flachländer: Laufband, Treppe, Hügel

**Was belegt ist:**
- Das **Laufband mit Steigung** bildet Bergauflaufen biomechanisch hinreichend ab (Firminger et al. 2018).
- Es ist aber vermutlich „billiger" als ein Bergpfad:
  - Steiles Gehen mit Stöcken kostete auf dem Band rund 8 % weniger als auf einem Bergpfad, bei gleichem Puls (Giovanelli et al. 2022a, Pilotstudie mit 6 Läufern);
  - dazu fehlen die rund 5 % Mehrkosten unebenen Untergrunds (Voloshina & Ferris 2015, flach gemessen).

  Beleglage **dünn**.
- **Treppen** sind erst ab etwa 26° (rund 49 %) günstiger als eine Rampe. Bei 18° kosten sie etwa 6 % mehr (Finiel et al. 2026b).
- Stepper-Training verbesserte VO2max und einen 2'414-m-Lauf etwas weniger als Lauftraining (Loy et al. 1993, Studentinnen):
  - VO2max +12 gegen +16 %;
  - Laufzeit −8 gegen −11 %.
- Intervalle bergauf wirkten ähnlich wie flache (Marterer et al. 2018).
- Für Bergrennen ist die Übertragung **dünn** belegt.
- **Für den Abstieg gibt es im Flachland keinen gleichwertigen Ersatz.**

**R-70 — Flachland-Modus** (Best Practice C)
- **Wann:** Das A-Rennen hat mindestens 20 Hm/km, und das Training der letzten 8 Wochen hat weniger als die Hälfte davon (Setzung).
- **Ersatz nach Steilheit der Rennabschnitte:**

  | Steilheit im Rennen | Ersatz |
  |---|---|
  | bis ~15 % | Laufband mit Steigung, Hügelwiederholungen |
  | 15–45 % | Band mit maximaler Steigung, Gehen üben (R-76) |
  | ab ~26° (rund 49 %) | Treppe oder Stepper, dazu Wadenkraft |
  | Abstieg | Treppe oder Hügel abwärts, Dosis nach R-72 |

- **Steuerung und Zählung:**
  - Band-Einheiten werden über Puls und RPE gesteuert, nicht über Tempo. Tempo und Hm/h vom Band werden nicht ins Gelände übertragen.
  - Band- und Treppen-Höhenmeter zählen 1:1.
  - Ohne Höhendaten fragt der Coach nach (Band: km × Steigung; Treppe: Stockwerke × 3 m). Sonst liegt die Statistik zu tief, und R-69 bremst zu streng.
- **Ab 40 Hm/km:** In der spezifischen Phase kommt mindestens ein Geländeblock von 2–4 Tagen im Bergland mit renntypischem Abstieg dazu. Er ist spätestens 3 Wochen vor dem Rennen abgeschlossen.

### 19.4 Spezifische Vorbereitung im renntypischen Gelände

**Was belegt ist:**
- Am beständigsten sagen **VO2max und vVO2max** die Trailleistung voraus, stärker bei kürzeren Rennen (de Waal et al. 2021; Sabater Pastor et al. 2022; Coates et al. 2021). Beleglage **mittel**.
  - Um 100 km erklärte die VO2max zusammen mit Kraft und Körperfett noch 92 % der Unterschiede in der Zeit (Sabater Pastor 2022, 101 km). Bei 106 km erklärte die VO2peak allein 79 % (Martinez-Navarro et al. 2026b).
  - Erst bei sehr langen Ultras sagten Laborwerte die Zeit nicht mehr voraus: über 145 km (Sabater Pastor 2022) bzw. bei 160 km (Coates 2021).
- **Die Bergab-Fähigkeit unterscheidet die Besseren:**
  - Bessere Finisher laufen bergab relativ schneller (Genitrini et al. 2022).
  - Die Leistung streut bergab am stärksten (Björklund et al. 2019).
- **Lange Läufe** hängen mit Durchhaltefähigkeit zusammen: Nach 90 Minuten verschlechterte sich die Ökonomie um 3.1 statt 6.0 % (Zanini et al. 2026).
- Bei Trailläufern ging der Leistungsverlust nach 90 Minuten auf die **Bergauf**-Abschnitte zurück (Lloria-Varella et al. 2025).
- **Keine Studie** vergleicht lange Läufe im renntypischen Gelände mit flachen. Die „6–10 Wochen" spezifische Vorbereitung (10.1) sind Konvention.

**R-71 — Spezifische Vorbereitung** (Best Practice C, Zahlen gesetzt)
- **(a) Aufbau:** Der Höhenmeter-Aufbau nach R-69 beginnt spätestens 16 Wochen vor einem A-Rennen mit mindestens 20 Hm/km, im Flachland-Modus früher. Grund: Sehnen passen sich schon ab 8 Wochen an. Programme ab 12 Wochen wirkten tendenziell stärker, der Unterschied ist nicht signifikant, und die Autoren empfehlen über 12 Wochen (Bohm et al. 2015, überwiegend Krafttraining).
- **(b) Spezifische Phase, 10 bis 3 Wochen vorher:**
  - Der lange Lauf der Woche liegt im renntypischen Gelände, mit mindestens 0.75 × den Hm/km des Rennens.
  - Jede Steigungsklasse, die mindestens 15 % der Renn-km ausmacht, kommt in mindestens 2 Einheiten mit je mindestens 20 Minuten vor.
- **(c) Grösste spezifische Einheit bis 3 Wochen vorher:**
  - Rennen bis etwa 6 Stunden: eine Einheit mit 60–75 % des Rennaufstiegs, samt entsprechendem Abstieg.
  - Längere Rennen: höchstens 5–6 Stunden am Stück, dafür zwei Tage hintereinander mit zusammen 50–75 %.
  - Aufgebaut wird nur über R-69 und R-72. Ist das Ziel so nicht erreichbar, meldet der Coach den Konflikt, statt die Regel zu brechen (wie R-04). Optionen: Ziel „ankommen", kürzere Distanz, späteres Rennen.
- **(d) Intensität halten:** In jeder Phase eine Einheit pro Woche nahe der VO2max, gern bergauf (R-78).
- **(e) Sehr lange Rennen** (über 150 km, gesetzt nach Sabater Pastor 2022 und Coates 2021):
  - Der Schwerpunkt liegt auf Umfang, Durchhaltefähigkeit und Häufigkeit.
  - Der Coach sagt dazu, dass Laborwerte hier wenig vorhersagen.
  - Bis rund 100 km bleibt die aerobe Kapazität der wichtigste Einzelfaktor.

### 19.5 Bergab vorbereiten

**Was belegt ist:**
- **Ungewohnter Bergablauf schädigt die Muskulatur, obwohl der Stoffwechsel wenig arbeitet.** Nach einem typischen Laborprotokoll (Median 40 Minuten bei −12 % und 11.3 km/h, rund 900 m Abstieg; die zitierten Studien liegen bei rund 750–1'000 m):
  - Die Kraft der Kniestrecker fällt sofort um rund 10–35 %.
  - CK und Muskelkater erreichen nach 24–48 h ihren Gipfel.
  - Die Kraft ist bei Trainierten nach rund 3 Tagen zurück, bei Ungewohnten oft erst nach 4 oder mehr, in einzelnen Studien auch schon nach 2 (Assumpção et al. 2020).

  Quellen: Bontemps et al. 2020; Schwane et al. 1983; Khassetarash et al. 2022; Coratella et al. 2024; Assumpção et al. 2020. Beleglage **gut**.
- **Auch im Gelände:** Nach einer schnellen Trail-Abfahrt über 1'264 m fehlten 23 Läufern 2 Tage später noch 9–10 % Kraft (Giandolini et al. 2016a).
- **Der Wiederholungseffekt:**
  - Ein früherer Bergablauf halbiert ungefähr den Kraftverlust beim nächsten (Khassetarash 2022: −8.4 statt −16.5 %).
  - Den CK-Anstieg dämpft er meist stärker (Byrnes et al. 1985: +63 statt rund +300 %).
  - Der Kraftverlust verschwindet nicht. Beleglage **gut** dafür, dass es ihn gibt, **mittel** für seine Stärke.
- **Wie lange er hält:**
  - beim Laufen belegt nach 2–3 Wochen (Rowlands et al. 2001; Khassetarash 2022; Tallis et al. 2024);
  - beim Bergabgehen nach 4 Wochen, Kraft eingeschlossen (Maeo et al. 2015);
  - nach 5 Wochen dämpfte ein früherer Lauf Druckschmerz und CK, den Kraftverlust nicht mehr (Eston et al. 2000);
  - Muskelkater und CK waren nach 6 Wochen noch gedämpft, nach 9 nicht mehr; Kraft wurde dort nicht gemessen (Byrnes 1985).

  Beleglage **mittel** für 2–4 Wochen, **dünn** darüber. Für trainierte Trailläufer gibt es keine Daten.
- **Kleine Dosen genügen als Einstieg:**
  - 5 Minuten Bergabgehen (rund 110 m) veränderten selbst nichts Messbares. Eine Woche später dämpften sie die Folgen von 40 Minuten um 47–64 % (Maeo et al. 2017, untrainierte Männer).
  - Die halbe Dosis, 20 Minuten Bergabgehen mit Rucksack, schützte die ganze um 54–61 %, nach einer und nach vier Wochen gleich stark. Selbst kostete sie nur rund ein Drittel des Schadens (Maeo 2015, gesunde junge Erwachsene).
  - Die Mindestdosis beim **Laufen** ist nicht bestimmt.
- **Programme über Wochen:**
  - Bei Untrainierten brachten sie Kraft (+10 bis +15 %) und Sehnensteifigkeit (+6 %) (Bontemps et al. 2022, 2024, 2025, je 12 junge Erwachsene).
  - Der Muskelkater sank. Der Kraftverlust direkt nach einem 15-minütigen Standard-Bergablauf blieb gleich.
  - Aerobe Gewinne und eine bessere Ökonomie bringen sie nicht (Toyomura et al. 2018; Shaw et al. 2018).
  - Ein dritter Reiz senkt den Kraftverlust nicht weiter als der zweite (Lindsay et al. 2021).
- **Bei trainierten Trailläufern** hing regelmässiges Bergab-Training mit weniger Schaden zusammen: CK 182 gegen 290 U/L (Martinez-Navarro et al. 2026a, Querschnitt).

**Was nicht belegt ist:**
- Keine Studie misst Muskelschaden oder Zielzeit **im Rennen** als Endpunkt.
- Ob die grösste Abfahrt am Stück oder die Summe den Schaden besser vorhersagt, ist nicht untersucht.
- Gefälle über 15 % und Tempo über 15 km/h sind kaum untersucht (Bontemps 2020).

→ Die Richtung ist belegt, die Zahlen unten sind Setzungen (Best Practice, Evidenzgrad C).

**R-72 — Bergab vorbereiten**

Gilt, wenn ein A- oder B-Rennen eine Abfahrt am Stück von mindestens 300 m hat (Setzung). Ohne Streckenprofil gilt sie vorsorglich ab 20 Hm/km und 300 m Abstieg insgesamt (19.1).

- **(a) Zählweise:**
  - Jeder Abstieg zu Fuss zählt voll, gelaufen oder gegangen. Auch Bergabgehen schädigt und schützt (Maeo 2015, 2017).
  - Abfahrten mit Rad oder MTB zählen nicht (Setzung).
- **(b) Ziel:**
  - Spätestens 10 Tage vor dem Rennen und vor dem Taperbeginn steht mindestens eine Einheit mit einer zusammenhängenden Abfahrt von **mindestens der Hälfte der Rennabfahrt**.
  - Grund: Beim Bergabgehen schützte die halbe Dosis die ganze um 54–61 % (Maeo 2015, gesunde junge Erwachsene mit Rucksack).
  - Für Läufer ist die Dosis nicht bestimmt, die Hälfte ist gesetzt.
  - Am besten liegt sie 14–21 Tage vorher (R-73a).
- **(c) Aufbau:**
  - Beginn mit 100–150 m am Stück, locker.
  - 1, höchstens 2 Einheiten pro Woche mit Abfahrtsteil.
  - Eine neue Spitze liegt höchstens bei `max(1.10 × grösste Abfahrt der letzten 30 Tage, diese + 100 m)`, nie über dem Doppelten, und mindestens 72 h nach der letzten neuen Spitze.
  - Gründe:
    - Klein beginnen und über mehr als 2 Wochen steigern (Schwane et al. 1987).
    - Die Spitzenregel ist dieselbe wie bergauf (R-69a), übertragen aus der Distanz-Kohorte (Frandsen 2025).
    - Die Verdoppelung, die die Autoren von Maeo 2017 vorschlagen (5 → 10 → 20 → 40 Minuten, selbst ungeprüft), bleibt die obere Grenze.
    - Bei Trainierten ist die Kraft nach 72 h zurück (Bontemps 2020).
- **(d) Zu wenig Zeit:**
  - Lässt sich das Ziel mit (c) bis 10 Tage vorher nicht erreichen, wird **nicht aufgeholt**.
  - Der Coach sagt offen, dass die grossen Rennabfahrten Muskelschaden verursachen werden, und rät zu defensivem Pacing bergab (Konfliktmeldung wie R-04).
  - Wer ganz ungewohnt ist, bekommt etwa 7 Tage vorher eine kleine, schadenfreie Abfahrt (100–150 m, locker). Solche Dosen schützten nach einer Woche (Maeo 2017; Lin et al. 2015), nach zwei nicht mehr (Lin 2015). Das ist die einzige Ausnahme von R-73c.
- **(e) Auffrischen:** Ab 8 Wochen vor dem Rennen gilt: Gab es in den letzten 14 Tagen keine Einheit mit mindestens `max(200 m, 0.25 × Rennabfahrt)` Abstieg, kommt eine dazu, in gewohnter Grösse und locker. Der Schutz ist für 2–3 Wochen belegt, 14 Tage liegen darin.
- **(f) Wiedereinstieg:**
  - Nach 4 Wochen ohne Einheit mit mindestens 200 m Abstieg gilt der Athlet als ungewohnt. Der Aufbau nach (c) beginnt von vorn, nicht beim alten Maximum.
  - Grund: Den Kraftverlust dämpfte ein früherer Lauf nach 4 Wochen noch (Maeo 2015), nach 5 nicht mehr (Eston 2000). Muskelkater und CK blieben bis 6 Wochen gedämpft (Byrnes 1985).
  - Die 4 Wochen sind gesetzt.
- **(g) Steilheit:**
  - Die Dosis misst sich in Metern, ohne Gewicht je Gefälleklasse.
  - Liegt mindestens ein Fünftel des Rennabstiegs in Abschnitten über 20 %, kommen Abfahrten ähnlicher Steilheit in die Vorbereitung (Setzung).
  - Flaches Gehen schützte nicht (Maeo 2017).
  - Gefälle unter 10 % sind als Schadensreiz kaum untersucht. Als Training verbesserten 8 Wochen bei −5 % die Laufökonomie nicht, Schadensmarker wurden dabei nicht gemessen (Shaw 2018).
- **(h) Erwartung:**
  - Der Coach verspricht kein Rennen ohne Muskelkater. Vorbereitung dämpft den Schaden etwa auf die Hälfte, verhindert ihn aber nicht (Maeo 2015, 2017; Khassetarash 2022).
  - Der Kraftverlust direkt nach einer Abfahrt ändert sich durch Wiederholung kaum (Bontemps 2025, Untrainierte).
- **(i) Kein Ersatz für aerobe Arbeit:** Bergab-Minuten zählen normal im Volumen. Sie gelten als Reiz für Kraft und Belastbarkeit, nicht für VO2max oder Ökonomie (Toyomura 2018; Shaw 2018).

### 19.6 Taper vor Bergrennen

**Was belegt ist:**
- Der allgemeine Taper ist **gut** belegt: rund 2 Wochen, Volumen −41 bis −60 %, Intensität und Häufigkeit bleiben (Bosquet et al. 2007; Wang et al. 2023). **R-08 bleibt unverändert.**
- **Die Erholung nach einem Bergablauf braucht Tage** (Beleglage mittel):
  - Kraft 3–4 Tage, bei Ungewohnten länger (Coratella et al. 2024; Khassetarash 2022; Bontemps 2020).
  - Nach einer harten Trail-Abfahrt fehlen nach 2 Tagen noch 9–10 % (Giandolini 2016a).
  - Die Laufökonomie ist 3 Tage lang schlechter, bei hoher Intensität 5–7 Tage (Chen et al. 2007, 2009, 2008).
  - Nach schwerer, ungewohnter Exzentrik dauert es mehr als eine Woche (Paulsen et al. 2012).
- **Der Schutz hält dagegen Wochen:** siehe 19.5.
- Amateure senken ihre Last vor langen Trails und Ultras deutlich, vor allem in den letzten 1–2 Wochen (Matos et al. 2020b, beschreibend).
- **Nach dem Rennen:**
  - 166 km mit 9'500 m auf und ab: Kniestrecker −35 %, Waden −39 %, CK von 144 auf 13'633 U/L. Der grösste Teil der Erholung war bis Tag 9 erreicht, der Ausgangswert an Tag 16 (Millet et al. 2011).
  - Nach 55 km Trail fehlten 32 % (Junge) und 40 % (Masters) Kraft, Masters erholten sich langsamer (Easthope et al. 2010).

**Was nicht belegt ist:**
- Einen Taper speziell für Trail-, Berg- oder Ultrarennen hat niemand untersucht.
- Ob Abstiege im Taper früher sinken sollen als das übrige Volumen, ist ungeprüft. Es folgt aber aus den beiden Befunden oben: Die Erholung braucht Tage, der Schutz hält Wochen.

→ **Best Practice (Evidenzgrad C).**

**R-73 — Abstiege und Kraft vor und nach dem Rennen**
- **(a) Letzte grosse Abfahrt:**
  - Die letzte Einheit, die eine neue Abstiegsspitze setzt oder das Ziel aus R-72b erfüllt, liegt **10–28 Tage vor dem Rennen, am besten 14–21**, und vor dem Taperbeginn.
  - Grund: Die Erholung braucht bis 7 Tage, der Schutz ist nach 2–3 Wochen belegt.
- **(b) Ab Taperbeginn, spätestens 10 Tage vorher:**
  - keine neue Abstiegsspitze, keine Einheit mit mindestens der halben Rennabfahrt, keine schnellen Bergab-Intervalle;
  - der Wochenabstieg sinkt um 50–60 % wie das Volumen, die steilsten Abschnitte fallen zuerst weg;
  - **nicht auf null:** 1–2 kurze, lockere Bergab-Abschnitte pro Woche.
- **(c) 5–9 Tage vorher:** nur gewohnte Abfahrten, höchstens die Hälfte des 6-Wochen-Maximums, locker. Ausnahme: R-72d.
- **(d) Letzte 4 Tage:**
  - Keine geplante Bergab-Einheit. Unvermeidliche Abfahrten sind höchstens 150 m am Stück, locker.
  - Grund: 110 m bergab gehend zeigten keine Schadenszeichen (Maeo 2017). Rund 210 m bei −10 % kosteten keine Ökonomie, brachten aber 2 Tage Muskelkater (Braun & Paulson 2012).
- **(e) Kraft im Taper:**
  - Die letzte schwere oder exzentrisch betonte Einheit liegt mindestens 10 Tage vor dem Rennen.
  - 5–7 Tage vorher folgt eine Erhaltungseinheit: gleiche Last, halbe Sätze, keine neue Übung, keine Niedersprünge.
  - In den letzten 3–4 Tagen nichts Exzentrisches mehr.
  - Nicht auf null, weil die exzentrische Kraft bei Pausen als Erstes verloren geht (Hortobágyi et al. 1993).
- **(f) Keine automatische Vorbelastung:** Eine isometrische Vorbelastung 2 Tage vor dem Rennen plant die Engine nicht ein. Sie dämpfte bei Untrainierten den Muskelkater, nicht aber CK und Ökonomie, und vor einem Rennen ist sie nie geprüft worden (Lima et al. 2018; Boyd et al. 2023). Höchstens ein Hinweis.
- **(g) Fehlende Gewöhnung:** siehe R-72d.
- **(h) Nach dem Rennen:**
  - Nach einem Rennen mit mindestens 1'000 m Abstieg: mindestens 7 Tage keine neue Abstiegsspitze und keine Schlüsseleinheit.
  - Ab 5'000 m Abstieg oder über 100 km: 10–14 Tage.
  - Die Schwellen sind gesetzt.

### 19.7 Abstieg als Last, und wo er fehlt

**Was belegt ist:**
- **Bergab arbeitet der Stoffwechsel wenig.** Der Energiebedarf sinkt bis etwa −20 % auf rund die Hälfte: 1.73 statt 3.40 J/kg/m (Minetti 2002). Puls, VO2 und Laktat liegen beim gleichen relativen Tempo tiefer als flach (Tallis 2024). Bei gleicher Geschwindigkeit liegen sie weit tiefer als bergauf (Lemire et al. 2018).
- **Der Schaden entsteht trotzdem:** 45 Minuten bergab bei 57 % VO2max brachten Muskelkater und CK +351 %, 45 Minuten flach bei 78 % nichts (Schwane 1983). Beleglage **gut**.
- **Der Puls ist kein Schadensmass:**
  - Bergab driftet er gleich stark, ob der Schaden gross ist oder klein (Westerlind et al. 1992).
  - Bei gleicher VO2 liegt er bergab sogar höher (Lemire et al. 2020).
  - Bei schneller Abfahrt erreicht er das Maximum (Lemire et al. 2021b).

  Die Autoren mahnen, Puls, VO2 und Ventilation bergab nur mit Vorsicht als Intensitätsmass zu lesen (Lemire 2018). Watt folgen dem Stoffwechsel (Gravina-Cognetti et al. 2025, geprüft zwischen −7 und +7 %) und sehen die exzentrische Last deshalb vermutlich ebenso wenig.
- **Ein validiertes Lastmodell für Abstiegsmeter fand die Recherche nicht.**
  - Vorgeschlagen ist, mechanische und physiologische Last getrennt zu führen (Vanrenterghem et al. 2017; Paquette et al. 2020). Die Begriffe innere und äussere Last klärt Impellizzeri et al. 2019.
  - Das ist ein Konzept, keine Validierung.
- **Nach einer schädigenden Abfahrt** ist das Laufen beim gleichen Tempo teurer:
  - Sauerstoffverbrauch, Puls und RPE sind bis 3 Tage erhöht, der Sauerstoffverbrauch um 4–7 % (Chen 2007);
  - bei Trainierten liegen die Energiekosten nach 48 h um 3.2 % höher (Braun & Dutto 2003).
- **Der Knochen wird bergab bei gleichem Tempo nicht stärker belastet:**
  - Die Kräfte im Schienbein sind bergab tiefer. Die Dehnung hängt am Tempo, nicht am Gefälle (Baggaley et al. 2022, 2024).
  - Weil man bergab meist schneller läuft, kann die Knochenlast im echten Lauf trotzdem höher sein.
  - Beleglage **mittel**, eine Arbeitsgruppe.
- **Auf gemischtem, hügeligem Gelände bestimmt vor allem die Dauer die Ermüdung** (Giandolini et al. 2016b, Übersicht). 6 × 5 Minuten bei −10 % in einem 120-Minuten-Lauf verstärkten den Kraftverlust nur mässig: −11 statt −6 % (Barrett & Maunder 2025).
- **Was die Daten hergeben** (Produktion, 90 Tage, gemessen am 24.09.2026):
  - Den Anstieg haben wir fast immer, den Abstieg fast nie. Strava liefert keinen, Garmin erst mit dem Detailabruf.
  - Die Spur ist fast immer da; sie traegt den Abstand von Start zu Ziel (`Route.startZielM`), keine Hoehe.

**R-74 — Abstieg als eigene Grösse**
- **(a) Eigener Kanal statt Faktor:**
  - Neben Minuten × MSK-Faktor führt die Engine den Abstieg getrennt:
    - je Einheit,
    - je Woche,
    - das 6-Wochen-Maximum,
    - die **Abdeckung**, also den Anteil der Fuss-Minuten mit bekanntem Abstieg.
  - Abstieg wird nicht in Minuten, TSS oder Puls umgerechnet.
  - Der Volumensprung bleibt zeitbasiert (R-69c).
- **(b) Muskulär belastende Einheit:**
  - Eine Einheit ab `max(300 m, 1.5 × Median der letzten 6 Wochen)` Abstieg oder mit neuer 6-Wochen-Spitze ab 200 m gilt als muskulär belastend, auch wenn Puls und TSS locker waren.
  - Danach 48 h keine Schlüsseleinheit, nach einer neuen Spitze 72 h.
  - Grund: CK und Muskelkater erreichen nach 24–48 h ihren Gipfel, die Kraft ist nach rund 72 h zurück (Bontemps 2020). Die Schwellen sind gesetzt.
- **(c) Folgetage richtig lesen:**
  - 1–3 Tage nach einer solchen Einheit ist ein höherer Puls oder ein höheres RPE beim gleichen Tempo **kein Formverlust**. Diese Tage fallen aus dem Ökonomie-Trend (R-80).
  - Den Muskelkater erfragt der Coach nach 24–48 h beim Athleten, statt ihn aus dem Puls zu schliessen.
- **(d) Fehlender Abstieg, ehrlich behandelt:**
  - **Rundlauf:** Start und Ziel der Spur liegen höchstens 200 m auseinander (Setzung). Dann gilt Abstieg = Aufstieg. Das ist Geometrie, keine Schätzung: Summe Aufstieg − Summe Abstieg = Zielhöhe − Starthöhe.
  - **Laufband ohne Gefälle:** Abstieg = 0.
  - **Sonst unbekannt**, weder 0 noch gleich dem Aufstieg. Die Spur speichert keine Höhe, eine Punkt-zu-Punkt-Strecke bleibt also offen.
    - Unbekannte Einheiten zählen nicht in die Summe, und die Abdeckung wird genannt („Abstieg für 9 von 12 Läufen bekannt").
    - Regeln, die **zu wenig** Abstieg melden (R-72b, e, f), feuern bei einer Abdeckung unter 80 % nicht selbst. Dann fragt der Coach nach.
    - Regeln, die **zu viel** melden (R-72c, R-73), rechnen mit der bekannten Summe als Untergrenze und nennen die Lücke.
  - **Bergauf gelaufen, mit Bahn oder Lift hinunter**, und die Fahrt steht in der Spur: Der Rundlauf überschätzt dann den Abstieg. Der Coach fragt nach.
- **(e) Entlastungswoche:**
  - Der Wochenabstieg beträgt höchstens die Hälfte des Mittels der Belastungswochen.
  - Keine Einheit über der Hälfte des 6-Wochen-Maximums.
  - Eine kurze, lockere Abfahrt bleibt.
  - Keine Studie dazu. Der Schutz nach einer schädigenden Dosis hält Wochen (19.5).
  - Kleine, schadenfreie Reize erzeugen selbst einen Schutz, der etwa eine Woche hält (Lin et al. 2015; Maeo 2017). Deshalb bleibt die lockere Abfahrt in jeder Woche.
  - → Best Practice C.
- **(f) Knochen getrennt:** Abstieg geht nicht in eine Knochen- oder Stressfraktur-Logik ein. Dort zählen Tempo und Umfang.
- **(g) Kein Multiplikator auf die Minuten:** Hügelige Dauerläufe zählen wie bisher über ihre Minuten. Der Abstieg ist zusätzliche Information.

### 19.8 Exzentrische Kraft in der Kraftperiodisierung

**Was belegt ist:**
- Kraft verbessert Laufökonomie und Leistung im Flachen. Die drei Übersichten stimmen in der Richtung überein, die Effekte sind klein. Beleglage **mittel** (Llanos-Lagos et al. 2024; Eihara et al. 2022; Blagrove et al. 2018).
- Eine Einheit pro Woche hielt die Gewinne, untersucht an Radfahrern und Fussballern, nicht an Läufern. Beleglage **dünn** (Rønnestad et al. 2010, 2011). Das deckt sich mit R-66.
- Eine **exzentrische oder isometrische Vorbelastung** der Kniestrecker schützt Untrainierte vor den Folgen eines späteren Bergablaufs. Beleglage **mittel** (Eston et al. 1996; Lima et al. 2018; Metaanalyse Boyd et al. 2023; als 6-Wochen-Programm auch Kay et al. 2018).
  - Danach gibt es weniger Muskelkater, meist weniger CK, und die Kraft kommt schneller zurück.
  - Die isometrische Vorbelastung senkte die CK nicht, und die **Laufökonomie** nach dem Bergablauf blieb ungeschützt (Lima 2018).
- **Schwere oder ungewohnte Exzentrik**, Niedersprünge eingeschlossen, verschlechtert Läufe für 24–48 Stunden oder länger. Beleglage **mittel** (Doma & Deakin 2013; Doma et al. 2017; Marcora & Bosio 2007: nach 100 Niedersprüngen war ein 30-Minuten-Lauf 48 Stunden später 4 % langsamer).

**Was nicht belegt ist:**
- Zu **trainierten Trailläufern** gibt es nur einen Querschnitt mit 36 Personen:
  - Wer wöchentlich Bergab-Intervalle lief, hatte weniger Schaden.
  - Krafttraining zweimal pro Woche hing nicht signifikant damit zusammen (Martinez-Navarro et al. 2026a).

  Kraft **ergänzt** den spezifischen Reiz also, sie ersetzt ihn nicht. Beleglage **dünn**.
- Ob exzentrisches Krafttraining die Leistung bergab oder im Trailrennen verbessert, prüft keine Interventionsstudie.

**R-75 — Exzentrische Kraft**

Gilt, wenn ein A- oder B-Rennen unter R-72 fällt oder Trail die Hauptsportart ist. Ergänzt R-66 und R-67, ersetzt sie nicht.
- **Anatomische Anpassung:**
  - 2 Einheiten pro Woche mit exzentrisch betonten, submaximalen Übungen in langer Muskellänge für Quadrizeps und Waden. Beispiele: langsame Step-downs, Split Squats, tiefe isometrische Halte, exzentrische Wadenheber.
  - Jede neue Übung startet mit einer kleinen Erstdosis: höchstens 2 Sätze, nicht bis zum Versagen, mindestens 72 Stunden vor der nächsten Schlüsseleinheit (Setzung).
- **Maximalkraft:**
  - 2 Einheiten pro Woche schwer, bei 80–90 % 1RM.
  - Jede Einheit enthält mindestens eine Übung mit langsam betonter Exzentrik der Kniestrecker, **für beide Beine**, weil der Schutz lokal ist. Dazu die Waden.
- **Umwandlung:**
  - Die schwere Last sinkt auf 1 Einheit pro Woche.
  - Plyometrie läuft nach R-67. Niedersprünge zählen als schwere Exzentrik.
  - Den spezifischen Reiz setzt das Bergablaufen selbst (R-72).
- **Erhaltung:** 1 Einheit pro Woche, nie länger als 10 Tage ohne (Setzung). Eine kleine exzentrische Kniestrecker-Übung bleibt drin.
- **Abstand:**
  - Ein Kraft-Slot mit betonter Exzentrik oder Niedersprüngen liegt mindestens 48 Stunden vor einer Schlüsseleinheit.
  - Geht das nicht, liegt er am selben Tag, mindestens 6 Stunden nach der harten Einheit, oder die Exzentrik fällt weg.
  - Nach einer neuen Übung oder einem Volumensprung gelten 72 Stunden (Setzung).
- **Kraft zählt nicht als Bergab-Gewöhnung.** Massgeblich bleiben die Abstiege zu Fuss (R-72).

### 19.9 Bergauf: Gehen, wo es billiger ist

**Was belegt ist:** Am Steilen ist Gehen günstiger als Laufen, um rund 8–9 % je Höhenmeter. Beleglage **gut**, vier Laborarbeiten stimmen überein:
- Minetti et al. 2002 (bis ±45 %);
- Giovanelli et al. 2016: bei 1'260 Hm/h spätestens ab rund 28 % Steigung (bei 16.6 % noch nicht);
- Ortiz et al. 2017: bei 58 % Steigung bis etwa 1'260 Hm/h;
- Finiel et al. 2026a: bei 800 Hm/h ab rund 13 %.

Am günstigsten steigt man zwischen etwa 20 und 35° (Giovanelli 2016).

**Was das heisst:**
- Der Wechsel ist im Kern eine **Geschwindigkeitsgrenze** entlang des Wegs, die mit der Steigung sinkt. Bei 800 Hm/h auf 12.6 % liegt sie bei etwa 1.8 m/s (Finiel 2026a).
- Wer langsam steigt (Ultra, Einsteiger), geht deshalb früher. Wer schnell steigt, läuft auf mittleren Steigungen länger wirtschaftlich. Beleglage **mittel**.
- **Der Puls ist kein brauchbares Wechselsignal:** Sein Optimum weicht vom energetischen ab (Brill & Kram 2021; Finiel 2026a).
- Die Pulszonen aus dem flachen Test gelten bergauf unverändert: HFmax und Schwelle sind bei 0, 12.5 und 25 % gleich (Balducci et al. 2016).

**Was nicht belegt ist:**
- Ob man das Gehen gezielt trainieren muss, hat niemand untersucht.
- **Dafür spricht:**
  - Die Ökonomie am Steilen ist eine eigene Grösse. Ab etwa ±10 % hängt sie nur noch schwach mit der flachen zusammen (Espeit 2026; Balducci 2016), bei ±20 % nicht mehr (Lemire 2021a).
  - Steiles Gehen ist eine andere Gangart als steiles Laufen, und steiles Laufen ähnelt dem flachen (Whiting et al. 2020). Lauftraining übt das steile Gehen also kaum mit.
- **Dagegen spricht:** Die Gehökonomie ist im Ultra kein unabhängiger Leistungsfaktor neben der VO2peak (Martinez-Navarro et al. 2026b).

→ **Best Practice (Evidenzgrad C).**

**R-76 — Gehen am Steilen**
- **(a) Strategie im Rennen:**
  - Abschnitte über 20 % plant der Coach als zügiges Gehen ein und nennt es Strategie, nicht Schwäche.
  - Ausnahme: Wer dort schneller als etwa 1'400 Hm/h steigt, darf laufen. Das ist gesetzt:
    - Bei 1'260 Hm/h war Gehen noch billiger (Giovanelli 2016).
    - Bei 30° und 1'440 Hm/h gab es keinen Unterschied mehr (Ortiz 2017).
  - Zwischen 10 und 20 % gibt es keine feste Vorgabe. Faustregel: gehen, sobald das Lauftempo auf dem Abschnitt unter etwa 6 km/h fiele, an steileren Abschnitten früher. Das ist gesetzt (Finiel 2026a: 6.3 km/h bei 12.6 % und 800 Hm/h).
  - Keine Uhr-Regel über den Puls.
- **(b) Gehtraining:**
  - **Wann:** Das A-Rennen hat mindestens 1 km über 20 %, oder sein grösster Anstieg am Stück hat im Schnitt mindestens 15 % bei mindestens 300 Hm.
  - **Umfang:**
    - In den letzten rund 8 Wochen eine Einheit pro Belastungswoche mit Gehblöcken am Steilen: im Gelände ab 15 %, sonst auf dem Laufband ab 15 % oder auf der Treppe.
    - Die Blöcke wachsen bis zur Dauer des grössten Rennanstiegs. Mehrere Blöcke dürfen sich summieren.
    - In der Entlastungswoche wird der Block halbiert.
- **(c) Uhr:**
  - Ziel ist der Puls in der Rennzone, die RPE steht im Schrittnamen, **nie eine Pace**.
  - Höhenmeter pro Stunde vom Laufband oder von der Treppe nicht ins Gelände übertragen. Das Band kostete im Pilotversuch rund 8 % weniger (Giovanelli 2022a), die Treppe ab 26° 6–10 % weniger (Finiel 2026b).

### 19.10 Stöcke

**Was belegt ist:**
- **Bergauf am Steilen** sparen Stöcke wenig bis keine Energie: 0 bis −3 % je Höhenmeter, und das nur ab etwa 25°. Die Streuung ist grösser als der Mittelwert (Giovanelli et al. 2019).
- Sie senken aber deutlich das **Anstrengungsempfinden**, um 14–18 % ab etwa 15° (Giovanelli 2019; Beleglage gut). Die **Fusskräfte** sinken um 2–5 % (Giovanelli 2023).
- Ein kurzer maximaler Anstieg geht etwa 2.5 % schneller (Giovanelli et al. 2022b, 2023).
- Frisch und submaximal sparen sie keine Energie (Giovanelli 2022b), entlasten die Beine aber leicht (Giovanelli 2023, 2026). Nach einer Rennsimulation über 31 km sparen sie wieder rund 2.5 % Energie (Giovanelli et al. 2026).
- **Flach bis mässig steil** erhöhen Stöcke meist Sauerstoffaufnahme und Puls, ohne dass die RPE steigt (Saunders et al. 2008; Pellegrini et al. 2015).
- **Bergab gehend** senken sie die Kniebelastung um 12–25 % (Schwameder et al. 1999) und den Muskelschaden nach einer Bergwanderung (Howatson et al. 2011).
- Zum Bergablaufen mit Stöcken fand die Recherche nur eine kleine Studie (Daviaux et al. 2013). Sie mass bei 10 Läufern auf −6° und 11.5 km/h nur den Plantardruck. Beleglage dünn.

**Was nicht belegt ist:** Ob man mit Stöcken trainieren sollte, hat niemand untersucht. Einiges spricht dafür, dass es Übung braucht:
- Stöcke verändern das Schrittbild: Frequenz −6.7 %, Schrittlänge +8.6 % (Giovanelli 2019).
- Sie verlagern Arbeit auf die Arme, das Arm-EMG steigt um rund 95 % (Foissac et al. 2008).
- Wie viel die Arme übernehmen, hängt an der Technik. Beim flachen Nordic Walking senkte jede Abweichung Armarbeit und Energieumsatz (Pellegrini et al. 2018). Für steiles Gehen ist das nicht untersucht.

→ **Best Practice (Evidenzgrad C).**

**R-77 — Stöcke**
- **Wenn der Athlet im Rennen Stöcke nutzen will und die Strecke Abschnitte über 20 % hat:**
  - Stöcke ab etwa 25 % einsetzen, unter etwa 15 % verstauen.
  - Der Coach verspricht kein Energiesparen, sondern ein leichteres Gefühl und entlastete Beine.
  - Ab spätestens 6–8 Wochen vor dem Rennen geht der Athlet etwa die Hälfte der steilen Gehblöcke aus R-76 mit Stöcken. Die andere Hälfte bleibt ohne, sie erhält den Reiz für die Beine.
  - Dazu Kraftausdauer im Oberkörper (Trizeps, Latissimus) im Kraft-Slot.
- **Uhr mit Stöcken:** Ziel ist der **Puls, nicht die RPE**. Stöcke senken die RPE, nicht den Puls, ein RPE-Ziel führte also zu mehr Last.
- **Ohne Abschnitte über 20 %:** Der Coach rät von Stöcken ab, weil sie auf laufbarem Gelände mehr kosten.
- **Steile Abstiege, gehend oder langsam:** Stöcke empfehlen, besonders bei Kniebeschwerden.

### 19.11 Bergintervalle als Form des hochintensiven Trainings

**Was belegt ist:**
- Bei trainierten Läufern verbessern Bergintervalle die Laufökonomie und die Leistung (Barnes et al. 2013: 5 km im Mittel +2.0 %, vorher gegen nachher, ohne Kontrollgruppe). Sie wirken ungefähr so wie flache Intervalle (Ferley et al. 2013, 2014; Marterer et al. 2018). Beleglage **mittel**.
- **Besser als flache Intervalle sind sie nicht nachgewiesen.**
  - Eine Metaanalyse findet gepoolt keine signifikanten Effekte, bei geringer Sicherheit der Evidenz (Tham et al. 2026).
  - Flache Intervalle übertragen sich besser auf flache Leistung (Ferley 2013).
- **Der klare Vorteil ist mechanisch:**
  - Bei gleicher Sauerstoffaufnahme ist die vertikale Belastungsrate bei 5 % um 27 % und bei 10 % um 54 % kleiner (Lemire et al. 2022, Sports Med Open).
  - Bei +9° fehlt die Aufprallspitze ganz, dafür steigen die Antriebskräfte um 75 % (Gottschall & Kram 2005).
  - Beleglage **gut**. Weniger Verletzungen sind damit **nicht** gezeigt.
- **Steuerung:**
  - Die Pace taugt draussen nicht: Die Laufkosten steigen bis +45 % Steigung auf das 5.6-Fache (Minetti 2002).
  - Die Pulszonen aus dem flachen Test gelten bergauf (Balducci 2016; Lemire et al. 2024). Wie schnell der Puls sein Plateau erreicht, hängt bergauf von der Intensität ab (Ferley & Vukovich 2015).
  - Laufleistung (Stryd) ist auf dem Laufband bis 8–10 % gültig:
    - bis 8 %, mit 2–4 % Unterschätzung bei 6 und 8 % (van Rassel et al. 2026);
    - bis 10 % (Adejuwon et al. 2026).
  - Selbst gesteuerte Intervalle landen bei einer RPE von etwa 17 und bei rund 92 % der VO2max (Seiler & Sjursen 2004; Seiler & Hetlelid 2005).

**R-78 — Bergintervalle**
- **Wann:** Das A-Rennen hat mindestens 15 % seiner Distanz über 3 % Steigung, oder sein grösster Anstieg am Stück hat mindestens 300 Hm. Ohne Streckenprofil gilt die Regel vorsorglich ab 20 Hm/km (19.1). Dann ist in den letzten 6–10 Wochen pro Belastungswoche **genau ein** HIT-Slot ein Bergintervall (Setzung).
- **Bei zwei HIT-Slots bleibt der zweite flach.** Ausnahme sind reine Bergaufrennen wie Vertical Kilometer oder Berglauf.
- **Formate, abwechselnd:**
  - lang: 4–6 × 3–5 Minuten bei 5–10 %, 2–3 Minuten Pause, gehend zurück;
  - kurz: 10–14 × 30 Sekunden bei etwa 10 %, sehr hart, Pause 1:3, gehend;
  - für Ultras optional an der Schwelle: 2–3 × 8–12 Minuten.

  Die Formate folgen den Protokollen der Studien, die Auswahl ist gesetzt.
- **Belastung:** Ein Bergintervall zählt als volle HIT-Einheit, seine Höhenmeter zählen in die Woche.
- **Vorgeschichte:**
  - Bei Aufprall- oder Knochenstress-Vorgeschichte ist bergauf die bevorzugte HIT-Form.
  - Bei Beschwerden an Wade oder Achillessehne ist Vorsicht geboten, wegen der Antriebskräfte.
  - Die Pausen bergab werden gegangen, nicht gerannt.

**R-79 — Zielgrösse der Uhr-Schritte bergauf**
- Bergauf im Gelände **nie ein Pace-Ziel**.
- **Leistung**, wenn ein Laufleistungsmesser vorhanden ist und die Steigung höchstens 10 % beträgt. Die Werte des flachen Formats werden unverändert übernommen.
- **Puls** bei Intervallen ab 2–3 Minuten, mit den flachen Zonen. Gewertet wird er erst ab der zweiten Hälfte des Intervalls, davor läuft man nach Gefühl. Das ist gesetzt: Der Puls braucht zu Beginn Zeit bis zum Plateau.
- **RPE im Schrittnamen** bei kürzeren Intervallen: etwa 17 am Ende langer, 18–19 bei Sprints.
- **Laufband:** Eine Pace ist nur umgerechnet zulässig, z.B. rund 68 % der flachen vVO2max bei 10 % für 3–5 Minuten (Ferley & Vukovich 2015).
- **Nachprüfung im Code:** Ein als Anstieg beschrifteter Schritt verliert ein Pace-Ziel, bevor er auf die Uhr geht. Das ist eine feste Regel, keine Bitte ans Modell.

### 19.12 Auswertung im Gelände: Ökonomie und Drift

**Befund (gemessen am 24.09.2026 in Produktion, nur lesend):** Der tempobasierte Effizienzfaktor (Tempo je Herzschlag) und die aerobe Drift sehen das Gelände nicht.
- Beim Trail-Athleten 485e337f haben hügelige Läufe (ab 25 Hm/km) einen 21 % tieferen Effizienzfaktor als flache. Sein Trend steht auf „fallend −18.7 %", mit der Deutung „Ermüdung, Hitze oder Infekt".
- Physikalisch ist das zu erwarten: Die Kosten je Meter steigen mit der Steigung (Minetti 2002).
- Nach einer schädigenden Abfahrt ist das Laufen 2–3 Tage teurer (Chen 2007; Braun & Dutto 2003).

**R-80 — Ökonomie und Drift nur aus flachen Läufen**
- Der tempobasierte Effizienzfaktor, sein Trend und die aerobe Drift rechnen nur mit Läufen **unter 10 Hm/km** (Setzung, wie die 3-%-Rauschgrenze daneben). Hügelige Läufe fallen aus dem Tempo-Trend, statt ihn zu verfälschen.
- Der Watt-Trend bleibt: Leistung rechnet die Steigung mit ein, wenn auch nicht die exzentrische Last.
- Die 3 Tage nach einer muskulär belastenden Einheit (R-74b) fallen ebenfalls aus dem Trend.
- Ohne genug flache Läufe steht beim Trend „zu wenig flache Läufe", keine Zahl. Das betrifft auch Flaschenhals (6.4), RF-11 und die RED-S-Lage, die diesen Trend lesen.
