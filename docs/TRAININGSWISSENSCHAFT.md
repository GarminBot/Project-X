# Trainings-Wissenschafts-Framework
## Periodisierung (3:1-Modell & Makrozyklus), Messbarkeit, Sport-Cocktails, Ernährung & Wettkampfplanung

Dies ist die wissenschaftliche Basis, aus der die Antworten der AI-Coaches hergeleitet werden. Referenziert in `web/lib/framework.ts` und `web/lib/coach.ts`.

---

## 1. Kern-Periodisierungsmodell: 3:1 Mesozyklus (1 HIT-Blockwoche / 3 LIT-Fokus-Wochen)

**Revidiert gegenüber der ursprünglichen 2:1-Annahme** – die tatsächlich validierte Struktur (Rønnestad, Hansen & Ellefsen 2012/2014) ist ein **3:1-Verhältnis**, nicht 2:1, und arbeitet nicht mit einer Nulldosis an Intensität in den Basis-Wochen.

**Prinzip:** Eine konzentrierte Woche mit 5 HIT-Einheiten, gefolgt von drei Wochen mit LIT-Fokus und **hohem Volumen, aber weiterhin 1 HIT-/Schwelleneinheit pro Woche** – kein vollständiger Intensitätsentzug.

**Wissenschaftliche Verankerung:**
- **Block-Periodisierung nach Rønnestad et al. (2012, 2014):** Original-Protokoll bei trainierten Radfahrern: 1 Woche mit 5 HIT-Sessions, danach 3 Wochen LIT-Fokus mit je 1 HIT-Session/Woche. Ergebnis: grössere Zuwächse bei VO2max, Wmax und Leistung an der Laktatschwelle als bei traditioneller, gleichmässiger Verteilung.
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

Nach 2–3 Zyklen (8–12 Wochen): **Test- und Deload-Woche** (Issurin: geplante Entlastung zur Superkompensation vor Retest).

**Level-abhängige Anwendung:**
- **Elite/Amateur mit Trainingserfahrung:** 3:1-Blockmodell wie oben, HIT-Format nach Double-Threshold-Logik (submaximal, mehrfach pro Woche in der Blockwoche).
- **Einsteiger:** Kein Block-Zyklus – daher lineare Progression (Abschnitt 3, Progressionsregeln) statt 3:1-Rhythmus, da für diese Gruppe keine Evidenz zur Block-Periodisierung vorliegt.

---

## 2. Gemeinsames Zonenmodell (sportartübergreifend)

| Zone | Physiolog. Marker | Level-abhängige Steuerung |
|---|---|---|
| LIT (Zone 1–2) | < LT1, Laktat < 2 mmol | Elite: Laktat/Pace/Watt · Amateur: HF/Pace · Einsteiger: RPE/Talk-Test |
| Grauzone (Zone 3) | zwischen LT1–LT2 | bewusst minimieren (alle Level) |
| HIT (Zone 4–5) | ≥ LT2 bis VO2max | Elite: Laktat 2,5–4 mmol · Amateur: Pace/Power aus Test · Einsteiger: RPE 7–8/10 |

---

## 3. Messbarkeit – KPI-Framework je Level

| Level | Testfrequenz | Primäre KPIs | Methode |
|---|---|---|---|
| Leistungssportler | alle 6–8 Wochen | Laktatkurve, VDOT/FTP, VO2max-Proxy | Stufentest, Feldtest |
| Amateur (berufstätig) | alle 4–6 Wochen | Pace/Power @ festem RPE, CTL/TSS-Trend (falls Wearable) | Feldtest, Trainingstagebuch |
| Einsteiger | alle 4 Wochen | Zeit über feste Distanz @ fixer HF, RPE-Konsistenz, Trainingsadhärenz | Standard-Testeinheit |

Jeder Fortschritt muss an mind. einer KPI sichtbar sein, bevor die nächste Progressionsstufe freigeschaltet wird (**doppelte Progression**: erst Volumen stabil, dann Intensität steigern).

**Progressionsregeln:**
- Max. +10 % Wochenvolumen zyklusübergreifend
- Intensität erst erhöhen, wenn Zielumfang 2 Zyklen stabil toleriert wurde
- Deload alle 3–4 Zyklen ist nicht optional, sondern Teil der Progression

### 3.1 Strava-Segmente als Zwischen-Signal (nicht als Ersatz für den Test)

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
- Wo verfügbar, Wetter-/Winddaten mit erfassen, um Ausreisser zu erklären statt fälschlich als Formverlust zu werten.

---

## 4. Sport-Cocktails im 3:1-Modell

*Hinweis: "LIT-Wochen" (2–4) enthalten weiterhin 1 HIT-/Schwelleneinheit, siehe Abschnitt 1. Für Einsteiger gilt kein Block-Zyklus, sondern lineare Progression – die HIT-Spalte ist entsprechend konservativer zu lesen.*

### Radsport
| Level | Blockwoche (HIT) | LIT-Wochen (mit 1× Schwelle) | KPI |
|---|---|---|---|
| Elite | 4–5× Schwelle/VO2max (4×8min FTP) | Lange Zone-2-Rides + 1× Schwelleneinheit/Woche | FTP-Test |
| Amateur | 2× Intervall-Session (verlängertes Wochenende) | 1 langer Ride + Pendel-Zone2 + 1× Tempo/Woche | Pace/Power @ RPE |
| Einsteiger | kein Block – stattdessen langsame lineare Steigerung | Reine Zone-1/2-Gewöhnung, 1 moderate Tempo-Einheit alle 2–3 Wochen | Feldtest 20min @ RPE6 |

### MTB
| Level | LIT | HIT | KPI |
|---|---|---|---|
| Elite | Gelände-Grundlage + Technik | Anstiegsintervalle, Kraftausdauer | Segment-Zeiten |
| Amateur | 1 lange Fahrt, Technikfokus | 1 Intervall-/Anstiegseinheit | Standardstrecke-Zeit |
| Einsteiger | Balance/Technik in Zone 1–2 | keine echten HIT-Blöcke, stattdessen Techniksteigerung | Technik-Checkliste |

### Laufsport
| Level | LIT | HIT | KPI |
|---|---|---|---|
| Elite | Hohes Volumen, Double-Threshold-Vorbereitung | Double-Threshold-Tage (Bakken) | VDOT, LT2-Pace |
| Amateur | 80/20-Grundlage | 1× Schwelleneinheit statt Double | VDOT-Feldtest |
| Einsteiger | Maffetone/MAF (HF-gesteuert) | 1 sanfte Tempo-Steigerung, kein LT2-Training | 5-km-Zeit @ fixer HF |

### Triathlon
| Level | LIT | HIT | KPI |
|---|---|---|---|
| Elite | Hohe Stundenzahl über 3 Disziplinen | Double-Threshold verteilt (Bu-Modell) | Laktat/HRV pro Disziplin |
| Amateur | Grundlage je Disziplin, 1 Brick | 3 Schwellensessions verteilt (nicht doppelt/Tag) | CSS, Pace, Power |
| Einsteiger | Getrennte Basis je Disziplin | 1 leichte Kopplungseinheit | Disziplin-Einzelzeiten |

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

### Fussball
| Level | LIT | HIT | KPI |
|---|---|---|---|
| Elite | Technik + aerobe Spielformen | Small-sided Games hoher Intensität | Distanz/Sprints (GPS) |
| Amateur | 1 lockere Ausdauer-/Technikeinheit | 1 intensive Spielform | Wiederholbare Sprintzeit |
| Einsteiger | Grundlagenausdauer + Koordination | keine isolierten HIT-Blöcke | Ausdauer-Feldtest |

*(Für Fussball fehlt mir eine belastbare Quelle zu aktuellen Nati-spezifischen Methoden – vor Rollout separat verifizieren.)*

### MX (Motocross)
| Level | LIT | HIT | KPI |
|---|---|---|---|
| Elite | Rad/Lauf-Grundlage | Kraftausdauer/Griff-/Nackentraining intensiv | Haltezeiten, Feldtest |
| Amateur | 1 Grundlageneinheit | 1 Kraftausdauereinheit | Wiederholungen |
| Einsteiger | Allgemeine Fitness | keine spezifischen HIT-Blöcke | Grundfitness-Test |

*(Sportartspezifische Evidenz hier am dünnsten – eher Erfahrungswerte als Studienlage.)*

### Skifahren (Langlauf)
| Level | LIT | HIT | KPI |
|---|---|---|---|
| Elite | 80/20-Basis | Double-Threshold-Blöcke saisonal | Laktatkurve |
| Amateur | 1 lange Zone-1/2-Einheit | 1 Schwelleneinheit | Pace @ RPE |
| Einsteiger | MAF/RPE-Basis, Technikfokus | leichte Tempo-Steigerung | Technik + Zeit über Strecke |

---

## 5. Adaptive Steuerung (Overlay auf dem 3:1-Modell)

Das statische 3:1-Grundgerüst (Abschnitt 1) bleibt der Plan – dieser Layer entscheidet **täglich**, ob eine geplante Einheit wie vorgesehen stattfindet, abgeschwächt oder getauscht wird.

### 5.1 Belastungssteuerung: CTL / ATL / TSB

| Metrik | Definition | Zeitfenster | Nutzen |
|---|---|---|---|
| CTL (Chronic Training Load) | gleitender Belastungsdurchschnitt | ~42 Tage | Fitness-Trend |
| ATL (Acute Training Load) | gleitender Belastungsdurchschnitt | ~7 Tage | akute Ermüdung |
| TSB (Training Stress Balance) | CTL − ATL | tagesaktuell | Form/Frische |

**Grundregel:** TSB stark negativ (hohe akute Last relativ zur chronischen) → HIT-Einheit im laufenden Zyklus wird nicht verschärft, sondern mind. auf Wochenplan-Niveau gehalten oder abgeschwächt. Nur bei Elite/Amateur mit Wearable-Anbindung sinnvoll messbar; bei Einsteigern ersatzweise über Trainingstagebuch + RPE-Trend approximieren.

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

### 5.3 Subjektiv + objektiv kombiniert (Session-RPE)

- **Session-RPE-Load = RPE (1–10) × Dauer (min)** – einfachste validierte Belastungsmetrik, für alle Level ohne Wearable nutzbar.
- Forschung (u. a. bei Profi-Fussballern) zeigt: Kombination aus objektiven Daten (HF/Pace/Power) und subjektivem RPE bildet die reale Belastung besser ab als jede Quelle allein.
- Für Einsteiger ist Session-RPE **die** primäre Steuergrösse (kein Wearable nötig); für Elite/Amateur läuft sie parallel zu CTL/ATL/TSB als Plausibilitätscheck.

### 5.4 Injury-Risk-Flag (vereinfachtes Modell)

Kombination aus mehreren Signalen statt Einzelregel, z. B.:
- Wochenvolumen-Sprung > 10 % **und**
- TSB seit > 5 Tagen negativ **und**
- Session-RPE-Trend steigend bei gleichbleibendem Pensum

→ bei Zutreffen von 2 der 3 Kriterien: automatische Volumenreduktion der laufenden Woche um 10–20 %, unabhängig davon, ob LIT- oder HIT-Woche.

### 5.5 Entscheidungslogik (Kurzfassung für die Engine)

1. Zyklus-Plan (3:1) ist der Default.
2. Täglicher Check: TSB, HRV/Schlaf, Session-RPE-Trend.
3. Bei negativem Signal → Downgrade der heutigen Einheit um eine Intensitätsstufe (HIT→Schwelle, Schwelle→LIT, LIT→Ruhetag), nicht Komplettausfall des Zyklus-Ziels.
4. Zyklus-Ziel (z. B. "3 Schwelleneinheiten in Woche 3") bleibt bestehen und wird nachgeholt, sofern die Woche das zulässt – sonst wird der Test/Deload-Zeitpunkt um bis zu 1 Woche verschoben statt das Ziel zu ignorieren.

---

### 5.6 Was Garmin zusätzlich liefert (Referenzmodell für vollständigere Abdeckung)

Garmins "Training Readiness" ist der einzige mir bekannte **echte Composite-Algorithmus** unter den grossen Plattformen (TrainingPeaks selbst hat keinen eigenen – siehe Diskussion oben). Relevante Bausteine, die wir teilweise noch nicht abbilden:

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
- Einsteiger: kürzerer, einfacherer Taper (z. B. 5–7 Tage, nur Volumenreduktion, keine "Opener"-Intervalle) – die Evidenz für komplexe Taper-Protokolle stammt fast ausschliesslich aus Studien mit trainierten/Elite-Athleten.

---

## 8. Athletik-/Krafttraining als fester Wochenbestandteil (Ausdauersportarten)

**Kurze Antwort: ja, klar befürwortet** – das ist keine Ergänzung "falls Zeit übrig ist", sondern sollte ein Standard-Baustein im Wochenplan sein, auch bei reinen Ausdauersportarten.

### 8.1 Wissenschaftliche Basis

- **Rønnestad & Mujika (2014, Review)** – konkurrierendes Krafttraining verbessert bei Ausdauerathleten nachweislich Laufökonomie, Radökonomie und Zeitfahrleistung, ohne die aerobe Kapazität zu beeinträchtigen.
- **Beattie et al. (2017, Meta-Analyse)** – Krafttraining verbessert die Laufökonomie signifikant bei trainierten Läufern.
- **Interferenzeffekt (Hickson, 1980) ist real, aber steuerbar** – entscheidend ist **Trainingsart und Timing**, nicht ob überhaupt Kraft trainiert wird:
  - **Maximalkraft-orientiertes Training** (wenige Wiederholungen, hohe Last bzw. explosiv/plyometrisch) zeigt **weniger Interferenz** und den grössten Ökonomie-Nutzen als klassisches Hypertrophietraining (hohe Wiederholungszahlen, muskuläre Ermüdung).
  - Zeitlicher Abstand zur nächsten harten Ausdauereinheit (idealerweise 6–8h+) minimiert Interferenz.

### 8.2 Integration ins 3:1-Modell

| Level | Frequenz | Fokus | Platzierung im Zyklus |
|---|---|---|---|
| Elite/Amateur (Rad, Lauf, Triathlon, Ski, MTB) | 2×/Woche | Maximalkraft, niedrige Wiederholungszahl (3–6), Grundübungen (Kniebeuge, Kreuzheben, Ausfallschritt, Rumpf) | Nicht am Tag der HIT-Blockwoche unmittelbar vor der Schwelleneinheit; in LIT-Wochen flexibler |
| Einsteiger | 1–2×/Woche | Eigengewicht/GPP vor externer Last – Bewegungsqualität vor Last | Ganzjährig, unabhängig vom Zyklus |
| Hyrox/Fitness | ohnehin Kernbestandteil | siehe Abschnitt 4 | – |

**Für die Sport-Cocktails in Abschnitt 4 heisst das konkret:** Bei Radsport, Laufsport, Triathlon, MTB und Langlauf sollte in der App-Wochenvorlage standardmässig ein Kraft-Slot vorgesehen sein – kein optionales Extra-Modul.

---

## 9. Datenquellen-Policy: Strava & Körperkomposition

### 9.1 Strava

- **Aktivitätsdaten (GPS, HF, Power, Segmente) als Quelle nutzen** – ergänzt unsere Zwischen-Signale (siehe 3.1).
- **Stravas eigenen Fitness & Freshness-/Relative-Effort-Score nicht übernehmen** – die Berechnung ist nicht offengelegt (Black Box), unser transparentes CTL/ATL/TSB-Modell (5.1) bleibt die einzige Wahrheitsquelle für Belastungssteuerung, um widersprüchliche Zahlen zu vermeiden.

### 9.2 Körperkomposition (z. B. Hume Health via Apple Health)

- **Opt-in, nicht Standard.**
- **Monatlich statt wöchentlich** – BIA-Messwerte schwanken tagesaktuell stark (Hydration, Tageszeit); ein Monats-Trend ist aussagekräftiger als Wochenwerte, die grösstenteils Rauschen sind.
- **Gewicht/BMI nicht prominent darstellen** – BMI unterscheidet nicht zwischen Muskel- und Fettmasse und ist für Athleten wenig aussagekräftig; falls überhaupt angezeigt, Fokus auf Muskelmasse-Trend statt Gewicht/Fett.
- **Nie automatisch mit Leistungsempfehlungen verknüpfen** (z. B. "weniger Gewicht = bessere Watt/kg") – Konfliktpotenzial mit dem RED-S-Screening in Abschnitt 6; Gewichtsfokus ist ein bekannter Risikofaktor für gestörtes Essverhalten, gerade in Kombination mit Leistungs-Tracking.

---

## 10. Makrozyklus / Jahresplanung

Das 3:1-Mesozyklus-Modell (Abschnitt 1) beschreibt den 4-Wochen-Baustein. Der **Makrozyklus** ordnet mehrere solcher Bausteine über eine ganze Saison an und entscheidet, wann welcher Trainingsschwerpunkt liegt.

### 10.1 Klassische Phaseneinteilung (Bompa; historisch Matveyev)

| Phase | Ziel | Charakteristik | Enthält |
|---|---|---|---|
| Vorbereitungsperiode – allgemein (GPP) | Aerobe Basis, allgemeine Athletik | Hohes Volumen, tiefe Intensität, Krafttraining Grundlagenphase | mehrere 3:1-Mesozyklen, LIT-lastig |
| Vorbereitungsperiode – spezifisch (SPP) | Sportartspezifische Ökonomie, erste Wettkampfhärte | Volumen leicht sinkend, Intensität steigend, Kraft → Maximalkraft/Transfer | 3:1-Mesozyklen mit mehr HIT-Anteil, erste C-/B-Rennen (Abschnitt 15) |
| Wettkampfperiode | Leistung abrufen | Volumen niedrig, Intensität hoch, Taper vor A-Rennen (Abschnitt 7) | B-/C-Rennen als Meilensteine, A-Rennen als Höhepunkt |
| Übergangsperiode | Physische & mentale Erholung | Aktive Erholung, geringes strukturiertes Training, andere Sportarten erlaubt | Kein Zyklus-Zwang – bewusste Pause vor dem nächsten Aufbau |

**Wichtige Einordnung:** Matveyevs lineares Ur-Modell (eine lange Vorbereitung → ein Saisonhöhepunkt) gilt heute für Athleten mit mehreren wichtigen Wettkämpfen pro Jahr als zu starr – genau deshalb existiert die Block-Periodisierung (Issurin, Abschnitt 1) als Alternative innerhalb der Wettkampfperiode. Beide Modelle schliessen sich nicht aus: der Makrozyklus liefert die grobe Jahresstruktur, das 3:1-Modell füllt die einzelnen Phasen mit Trainingsinhalt.

### 10.2 Ein vs. mehrere Makrozyklen pro Jahr

Die Anzahl der Makrozyklen richtet sich nach der Anzahl der A-Wettkämpfe (Abschnitt 15):

- **Mono-zyklisch:** 1 A-Wettkampf/Jahr → eine lange Vorbereitungsperiode, ein Taper, eine Übergangsperiode danach.
- **Bi-/Tri-zyklisch:** 2–3 A-Wettkämpfe/Jahr mit ≥ 6–8 Wochen Abstand → nach dem ersten A-Rennen folgt eine verkürzte (1–2-wöchige) Mini-Übergangsphase, danach ein neuer, kürzerer Aufbau-Mesozyklus vor dem nächsten A-Rennen. Bei < 4 Wochen Abstand zwischen zwei "wichtigen" Rennen ist real kein zweiter voller Taper möglich – das zweite Rennen wird trainingsplanerisch zum B-Rennen (siehe 15.2).

### 10.3 Level-Differenzierung

- **Einsteiger:** Kein echter Makrozyklus nötig – durchgehende Vorbereitungsperiode mit linearer Progression (Abschnitt 3), maximal 1 A-Ziel pro Saison als Motivations-Fixpunkt.
- **Amateur:** Vereinfachte 2–3-Phasen-Struktur (Aufbau → Wettkampf → kurze Übergangsphase), meist mono- oder bi-zyklisch.
- **Elite/Trainingserfahren:** Volle Phaseneinteilung inkl. expliziter GPP/SPP-Trennung, bi-/tri-zyklisch möglich, Übergangsperiode wird bewusst geplant statt "wenn Zeit bleibt".

---

## 11. Return to Training nach einer Pause

**Warum ein eigenes Protokoll nötig ist:** Die Progressionsregeln aus Abschnitt 3 (max. +10 % Volumen/Woche) gelten für den Aufbau *aus dem laufenden Training heraus*. Nach einer Unterbrechung (Krankheit, Verletzung, Reise, bewusste Pause) ist die Ausgangslage anders – Detraining-Effekte setzen bereits nach wenigen Trainingsfreien Tagen ein (Mujika & Padilla, 2000/2001): messbare Rückgänge von VO2max und Kapillarisierung beginnen ab ca. 2 Wochen kompletter Inaktivität und beschleunigen sich danach.

### 11.1 Wiedereinstieg nach Pausendauer

| Pausendauer | Ursache (typisch) | Wiedereinstieg | Intensität | Re-Test |
|---|---|---|---|---|
| < 1 Woche (z. B. leichte Erkältung, Reise) | Alltag | ~80–90 % des letzten stabilen Wochenvolumens | Normal, HIT erst ab Tag 2–3 wieder | Kein separater Test nötig |
| 1–3 Wochen | Grippaler Infekt, Übermüdung, Auszeit | ~50 % Volumen in Woche 1, dann +10 %/Woche wie gewohnt | Erste Woche nur LIT, danach schrittweise HIT/Schwelle zurück | Nach 2 Wochen stabilem Training |
| 3–4+ Wochen oder nach Verletzung/schwerer Erkrankung | Verletzung, Operation, längere Krankheit | Wie neuer GPP-Mesozyklus (Abschnitt 10.1): Start nahe Grundniveau, kein Block-Zyklus bis 2–3 Wochen stabil toleriert | Ausschliesslich LIT/RPE-gesteuert, kein HIT bis Belastbarkeit bestätigt | Standard-Testeinheit (Abschnitt 3) vor Rückkehr zu strukturierten Intensitätseinheiten |

**Grundregel:** Nie am Punkt weitermachen, an dem man aufgehört hat – Ausgangspunkt ist immer das tatsächlich aktuell tolerierte Niveau, nicht das Niveau vor der Pause.

### 11.2 Rückkehr nach Krankheit – einfache Praxisregel

Es gibt keine einzelne validierte Kennzahl für "wieder bereit nach Infekt". In der Sportmedizin verbreitet ist die pragmatische **"Neck-Check"-Faustregel**: Symptome ausschliesslich oberhalb des Halses (Schnupfen, leichter Halskratzen) → leichtes Training meist unbedenklich. Symptome unterhalb des Halses oder systemisch (Fieber, Husten aus der Brust, Muskelschmerzen, Magen-Darm, allgemeine Abgeschlagenheit) → vollständige Pause bis mind. 24 h symptomfrei, danach Wiedereinstieg wie in 11.1. Bei Fieber ist wegen des (seltenen, aber ernsten) Myokarditis-Risikos besondere Zurückhaltung geboten – die App gibt hier **keine medizinische Freigabe**, sondern verweist bei Unsicherheit konsequent an ärztliche Abklärung (gleiche Grundhaltung wie beim RED-S-Screening, Abschnitt 6).

### 11.3 Rückkehr nach Verletzung

Medizinische Freigabe ist Voraussetzung, bevor die App wieder strukturierte Intensitätsvorgaben macht. Danach gilt dieselbe 3–4-Wochen-Spalte aus 11.1 als Ausgangspunkt, ggf. zusätzlich verlangsamt und ergänzt um Bewegungsqualität/Technik-Fokus (analog Abschnitt 4, Einsteiger-Spalten), bevor wieder auf Tempo/Pace-Ziele trainiert wird.

---

## 12. Wettkampf-Fueling: Kohlenhydratstrategie während langer Belastungen

Gilt primär für Rad, Lauf und Triathlon bei Belastungsdauern ab ca. 60–75 Minuten – der Bereich, in dem exogene Kohlenhydratzufuhr die Leistung nachweislich stützt (ACSM/AND/DC-Konsensus, Thomas, Erdman & Boyd 2016; Jeukendrup 2010, 2017).

### 12.1 Zufuhr nach Belastungsdauer

| Dauer | Empfehlung | Begründung |
|---|---|---|
| < 45 min | Keine Kohlenhydratzufuhr nötig | Kein messbarer Leistungsvorteil |
| 45–75 min | Kleine Mengen oder nur Mundspülung mit kohlenhydrathaltiger Lösung | "Mouth-rinse"-Effekt über orale Rezeptoren kann ZNS-vermittelt leistungsfördernd wirken, auch ohne Aufnahme |
| 1–2,5 h | 30–60 g/h | Deckt Standard-Glukoseoxidationsrate, ein Transportertyp (Glukose/Maltodextrin) ausreichend |
| > 2,5–3 h | Bis 90 g/h | Nur mit **"multiple transportable carbohydrates"** erreichbar (Glukose:Fruktose ca. 2:1 bzw. 1:0,8) – nutzt zwei unterschiedliche Darm-Transporter (SGLT1 + GLUT5) gleichzeitig und erhöht so die maximale Oxidationsrate gegenüber Glukose allein (Jeukendrup) |

### 12.2 Sportart-Unterschiede

- **Rad/Triathlon-Radabschnitt:** Höhere Zufuhrraten gastrointestinal meist gut toleriert (geringere mechanische Erschütterung) – guter Abschnitt, um die Tagesration an Kohlenhydraten "vorzutanken".
- **Lauf/Triathlon-Laufabschnitt:** Höheres Risiko für Magen-Darm-Beschwerden durch Erschütterung, v. a. bei hoher Intensität – tendenziell kleinere, häufigere Portionen (Gels statt grosser Flüssigkeitsmengen), oft in Kombination mit dem, was auf dem Rad bereits vertragen wurde.

### 12.3 "Train the Gut"

Die Verträglichkeit hoher Kohlenhydratraten ist trainierbar: wiederholte Exposition während des Trainings erhöht nachweislich die intestinale Transporterkapazität und reduziert GI-Beschwerden (Jeukendrup, 2017). **Praxisregel:** Die Renntag-Strategie (Produkt, Menge, Timing) muss in mind. 3–4 langen Trainingseinheiten vorher identisch getestet worden sein – nichts Neues am Wettkampftag.

---

## 13. Peri-Workout Nutrition rund um die HIT-Blockwoche

Ergänzt Abschnitt 1 (3:1-Modell): Die HIT-Blockwoche mit bis zu 5 intensiven Einheiten stellt besondere Anforderungen an die Ernährung rund um die einzelnen Einheiten, damit die Qualität über die ganze Woche erhalten bleibt.

### 13.1 Vor einer HIT-Einheit

Ausreichend gefüllte Glykogenspeicher sind Voraussetzung für hohe Trainingsqualität bei Schwelle/VO2max-Arbeit (ISSN-Position, Kerksick et al. 2017). **"Fuel for the work required"** (Impey et al., 2018): Bewusst kohlenhydratreduzierte ("train-low") Einheiten haben ihren Platz bei lockeren LIT-Einheiten in den Wochen 2–4, sind aber **unmittelbar vor oder an HIT-Blockwoche-Tagen kontraproduktiv** – hier soll die Kohlenhydratverfügbarkeit hoch sein, nicht bewusst limitiert werden.

### 13.2 Während der Blockwoche (tägliche Zufuhr)

Bei täglich hoher Belastung über mehrere Tage in Folge steigt der Tagesbedarf an Kohlenhydraten deutlich, um Glykogen zwischen eng getakteten Einheiten wieder aufzufüllen: **ca. 6–10 g/kg Körpergewicht/Tag**, je nach Trainingsumfang und -intensität der Blockwoche (ACSM/ISSN-Richtwerte für hochvolumige/-intensive Trainingsphasen). Das ist deutlich mehr als in den LIT-Wochen und sollte in der Blockwoche bewusst kommuniziert werden, statt konstant über den Zyklus zu bleiben.

### 13.3 Nach einer HIT-Einheit

| Zeitfenster | Fokus | Richtwert | Begründung |
|---|---|---|---|
| 0–60 min nach der Einheit | Kohlenhydrate + Protein | 1,0–1,2 g/kg/h Kohlenhydrate (v. a. bei < 8 h bis zur nächsten Einheit), 20–40 g hochwertiges, leucinreiches Protein | Beschleunigte Glykogenresynthese-Fenster nutzen (relevant bei engem Abstand zur nächsten Einheit); Muskelproteinsynthese-Trigger (Areta et al., 2013: ~20 g alle 3–4 h optimiert MPS über den Tag) |
| Restlicher Tag | Gleichmässige Proteinverteilung | 3–4 proteinreiche Mahlzeiten à 20–40 g über den Tag verteilt | Bessere kumulative MPS als 1–2 grosse Portionen |

**Praxis-Faustregel für die App:** An HIT-Blockwoche-Tagen aktiv eine Post-Workout-Erinnerung mit Kohlenhydrat+Protein-Vorschlag ausspielen; an reinen LIT-Tagen ist das Timing-Fenster weniger kritisch (Gesamttageszufuhr entscheidet stärker als exakter Zeitpunkt).

---

## 14. Hydration & Elektrolyte – und Overreaching vs. Übertrainingssyndrom

### 14.1 Hydration & Elektrolyte (bewusst getrennt von der Kalorienbilanz)

Flüssigkeits- und Elektrolythaushalt ist physiologisch ein **eigenständiges System**, unabhängig von der Energieverfügbarkeit aus Abschnitt 6 (RED-S) – ein Athlet kann energetisch ausreichend versorgt und trotzdem akut unter- oder überhydriert sein, und umgekehrt. Beide Themen sollten in der App-Kommunikation getrennt bleiben, um Verwechslungen zu vermeiden.

**Grundprinzipien (ACSM-Positionspapier Sawka et al., 2007):**
- Flüssigkeitsverlust während der Belastung sollte **2 % des Körpergewichts nicht deutlich überschreiten**, um Leistungseinbussen zu vermeiden.
- **Überhydrierung ist ebenso ein Risiko wie Unterhydrierung** – bei sehr langen Belastungen (Marathon, Ultra, Ironman) kann exzessive Wasserzufuhr ohne ausreichend Natrium zu **Belastungs-assoziierter Hyponatriämie (EAH)** führen (Noakes u. a.), einer potenziell lebensgefährlichen Verdünnung des Blutnatriums. Die Devise "so viel trinken wie möglich" ist falsch und sollte in der App nirgends vorkommen.
- Schweissrate ist stark individuell (Sport, Klima, Akklimatisation, Genetik) – der zuverlässigste Praxis-Test ist die **Vor-/Nach-Wiegung** bei einer typischen Trainingseinheit (Gewichtsverlust in kg ≈ Liter Flüssigkeitsdefizit, ggf. korrigiert um getrunkene Menge).
- Natrium ist das mengenmässig wichtigste verlorene Elektrolyt (grosse individuelle Spannbreite: ca. 200–2000+ mg/l Schweiss – "Salzschwitzer" existieren wirklich); Kalium- und Magnesiumverluste sind über Schweiss vergleichsweise gering und akut weniger kritisch.

**Praxis-Tabelle:**

| Dauer/Bedingungen | Empfehlung |
|---|---|
| < 60 Min, normale Bedingungen | Wasser reicht, keine gezielte Elektrolythzufuhr nötig |
| 60–90 Min oder warm/feucht | Wasser + leichte Elektrolythzufuhr sinnvoll |
| > 90 Min, oder Hitze/hohe Schweissrate/bekannter "Salzschwitzer" | Gezielte Natriumzufuhr, Richtwert ca. 300–700 mg/h, individuell via Schweisstest anpassen |

### 14.2 Overreaching vs. Übertrainingssyndrom (OTS)

**Warum das hierher gehört:** Overreaching und OTS entstehen aus chronischer Unterversorgung/-erholung – oft mit Überschneidungen zu Hydration, Energieverfügbarkeit (Abschnitt 6) und der Belastungssteuerung (Abschnitt 5), gehören aber als eigenständiges Sicherheitsthema klar benannt.

**Kontinuum-Modell (Meeusen et al., 2013, gemeinsames ECSS/ACSM-Konsensuspapier):**

| Stufe | Leistungseinbruch | Erholungsdauer | Charakter |
|---|---|---|---|
| Functional Overreaching (FOR) | Kurzfristig, geplant | Tage bis ca. 2 Wochen | **Erwünscht und beabsichtigt** – genau das, was die HIT-Blockwoche (Abschnitt 1) bewusst auslöst, gefolgt von den LIT-Erholungswochen zur Superkompensation |
| Non-Functional Overreaching (NFOR) | Wochenlang messbar | Wochen bis wenige Monate | Unbeabsichtigt – Erholung nach der Blockwoche war wiederholt unzureichend |
| Übertrainingssyndrom (OTS) | Monatelang, oft mit Hormon-/Immun-/Stimmungsstörungen | Monate bis Jahre | Ernstzunehmender medizinischer Zustand, keine reine Trainingsfrage mehr |

**Diagnostische Realität:** Es gibt **keinen einzelnen zuverlässigen Biomarker** für OTS (Meeusen et al.). Erkennung erfolgt über die Kombination aus anhaltendem Leistungseinbruch trotz reduzierter Belastung, verlängerter Ermüdung, Stimmungsveränderung (erhöhte Anspannung/Gereiztheit, reduzierter Antrieb) sowie erhöhter Infekt-/Verletzungsanfälligkeit – dieselben Signalquellen wie in Abschnitt 5.2 und 6.1, nur über einen längeren Zeitraum kombiniert betrachtet.

**Verknüpfung mit der App-Logik:**
- FOR ist Teil des Plans – die Blockwoche selbst löst absichtlich einen kurzfristigen Leistungsabfall aus, das ist **kein Warnsignal**.
- Löst das Injury-Risk-Flag (5.4) **wiederholt (2+ Zyklen in Folge)** trotz bereits erfolgter Volumenreduktion aus, **oder** bleibt TSB > 3–4 Wochen deutlich negativ **kombiniert** mit sinkender Leistung bei fixem RPE (Muster aus 6.1) → das ist der Übergang von normaler Ermüdung zu möglichem NFOR/OTS. Die App-Sprache eskaliert dann von "Woche reduzieren" zu **"längere Erholungsphase + Rücksprache mit Sportmedizin/Trainer empfehlen"** – die App diagnostiziert weiterhin nicht, sondern flaggt das Muster (gleiche Haltung wie beim RED-S-Screening).

---

## 15. Mehrere Wettkämpfe pro Saison: A-B-C-Wettkämpfe

**Warum nötig:** Das volle Tapering-Protokoll aus Abschnitt 7 (−41–60 % Volumen über 8–14 Tage) lässt sich realistisch nur 2–4× pro Jahr wiederholen, ohne den Trainingsfortschritt laufend zu unterbrechen. Bei mehreren Wettkämpfen pro Saison braucht es eine abgestufte Priorisierung – ein in der Praxis der Ausdauersport-Trainerausbildung etabliertes Konzept (u. a. Friel, *The Triathlete's/Cyclist's Training Bible*), das wir hier explizit als **Praxisheuristik statt strikt RCT-belegtes Verfahren** kennzeichnen.

### 15.1 Priorisierungsschema

| Priorität | Typische Häufigkeit/Saison | Taper | Volumenreduktion | Intensität | Zweck |
|---|---|---|---|---|---|
| **A** | 1–3 | Volles Protokoll, 8–14 Tage (Abschnitt 7); Einsteiger 5–7 Tage | −41–60 % | Beibehalten | Saisonhöhepunkt(e) |
| **B** | 3–6 | Mini-Taper, 3–5 Tage | −20–30 % Volumen, Frequenz fast normal | Beibehalten | Wichtig, aber nicht Saisonziel – kann als hartes, renntaktisches Training genutzt werden |
| **C** | beliebig oft | Kein/minimales Taper (höchstens der Vortag leicht) | Keine gezielte Reduktion | Wird ins Training integriert | Testlauf, Renntaktik-Übung, ersetzt ggf. eine geplante Schwelleneinheit im Zyklus |

### 15.2 Verknüpfung mit Makrozyklus (Abschnitt 10) und Zyklus-Logik (Abschnitt 1)

- A-Rennen definieren die Wettkampfperiode(n) und damit, ob mono-, bi- oder tri-zyklisch geplant wird (10.2).
- B- und C-Rennen sind Meilensteine **innerhalb** einer Vorbereitungs- oder Wettkampfperiode und ersetzen fallweise eine geplante Einheit im laufenden 3:1-Zyklus, ohne den Zyklus-Rhythmus selbst zu brechen (analog zur elastischen Verschiebung in 5.2).
- **Faustregel bei zu dichter Rennfolge:** Liegen zwei "wichtige" Rennen < 4 Wochen auseinander, ist real kein zweiter voller Taper möglich – das zweite Rennen wird trainingsplanerisch automatisch zum B-Rennen, unabhängig davon, wie der Athlet es subjektiv einordnet.

### 15.3 Level-Differenzierung

- **Einsteiger:** Maximal 1 A-Rennen/Saison empfohlen – Fokus liegt auf kontinuierlichem Grundlagenaufbau (Abschnitt 3), nicht auf Wettkampfdichte. C-Rennen sind hier vor allem Motivations- und Erfahrungswerkzeug, nicht Leistungsdiagnostik.
- **Amateur:** 1–2 A-Rennen plus mehrere B/C-Rennen als Trainingsstruktur und Formkontrolle.
- **Elite/Trainingserfahren:** Bis zu 2–3 A-Zyklen/Jahr möglich (z. B. Hallen-/Freiluftsaison, Frühjahrs-/Herbstmarathon), volle Nutzung der B/C-Stufung zur Wettkampfhärte-Entwicklung ohne die A-Vorbereitung zu gefährden.

---

## 16. Quellenbasis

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
- Melin et al. – LEAF-Q / LEAM-Q Screening-Fragebögen für Energieverfügbarkeit
- Mujika & Padilla (2003, Med Sci Sports Exerc) – Wissenschaftliche Basis für Tapering-Strategien
- Bosquet et al. (2007, Meta-Analyse) & aktuelle Meta-Analyse (2023, 14 Studien) – Effekt von Tapering auf Ausdauerleistung
- Rønnestad & Mujika (2014, Scand J Med Sci Sports, Review) – Krafttraining zur Optimierung von Lauf-/Radökonomie bei Ausdauerathleten
- Beattie et al. (2017, Sports Medicine, Meta-Analyse) – Effekt von Krafttraining auf Laufökonomie
- Bompa, T.O. & Buzzichelli, C. – *Periodization: Theory and Methodology of Training* – Makrozyklus-/Jahresplanungsmodell
- Matveyev, L.P. (1965/1977) – Klassisches (lineares) Periodisierungsmodell, historische Grundlage
- Mujika, I. & Padilla, S. (2000, 2001, Sports Medicine) – Detraining-Forschung, Grundlage für Return-to-Training
- Jeukendrup, A. (2010, 2017) – Kohlenhydratoxidation, "Multiple Transportable Carbohydrates", Gut-Training
- Thomas, D.T., Erdman, K.A. & Boyd, L.M. (ACSM/AND/DC Joint Position Statement, 2016) – Nutrition and Athletic Performance
- Kerksick, C.M. et al. (ISSN Position Stand, 2017) – Nutrient Timing
- Areta, J.L. et al. (2013) – Proteinverteilung & Muskelproteinsynthese
- Impey, S.G. et al. (2018, Sports Medicine, Review) – "Train-low, compete-high"-Kohlenhydratperiodisierung
- Sawka, M.N. et al. (ACSM Position Stand, 2007) – Exercise and Fluid Replacement
- Noakes, T.D. – Exercise-Associated Hyponatremia (EAH)
- Meeusen, R. et al. (2013, ECSS/ACSM Joint Consensus Statement, Med Sci Sports Exerc) – Overtraining Syndrome
- Kreher, J.B. & Schwartz, J.B. (2012, Sports Health, Review) – Overtraining Syndrome
- Friel, J. – *The Triathlete's/Cyclist's Training Bible* – A-B-C-Rennpriorisierung (Praxisheuristik)

**Hinweis für App-Content:** Bei Fussball, MX und Hyrox ist die sportartspezifische Studienlage deutlich schwächer als bei den Ausdauersportarten – dort sollten Inhalte klar als "Best Practice" statt "wissenschaftlich belegt" gekennzeichnet werden. Gleiches gilt für die A-B-C-Rennpriorisierung (Abschnitt 15) und die Return-to-Training-Faustregeln (Abschnitt 11) – beides sind etablierte Praxisheuristiken, keine RCT-geprüften Protokolle wie das Tapering (Abschnitt 7) oder die Kohlenhydratzufuhr (Abschnitt 12).
