# Entwurf: Abschnitt 19 — Gelände (Höhenmeter, Bergab, Bergauf)

**Status:** Entschieden am 24.09.2026, alle neun Punkte aus Teil D wie vorgeschlagen, Punkt 8 (Einheiten-Spitze fuer alle Laeufer) sofort statt spaeter. Der Wortlaut aus Teil B steht seither als Abschnitt 19 in `web/docs/TRAININGSWISSENSCHAFT.md`, das Register als 0.7 (R-69 bis R-81), R-81 als 5.4.1. Phase 4 von [AUFTRAG-STRECKE-UND-HOEHENMETER.md](AUFTRAG-STRECKE-UND-HOEHENMETER.md). **Seither nur im Referenzdokument geaendert, dieser Entwurf bleibt Stand des Entscheids:** R-74b zaehlt eine neue Spitze erst ab 200 m als belastend, und fuer Rennen ohne Streckenprofil gelten R-72 und R-78 vorsorglich (19.1), beides nach Tests bzw. der Messung gegen Produktion am 24.09.2026. Der Stand der Umsetzung steht im Auftrag, Abschnitt 5.

Dieses Dokument bleibt als Entscheidungsgrundlage stehen: Teil D (was entschieden wurde), Teil E (die vollen Quellenangaben, auf die Abschnitt 18 verweist) und Teil F (die Pruefung).

## Kurz

- **Recherche:** vier Recherchen zu den acht Fragen des Auftrags. Die Berichte nennen zusammen 262 Arbeiten (Dosierung 80, Bergab 69, Bergauf 59, Kraft und Taper 54). Im Entwurf zitiert sind 117, jede mit DOI oder PMID (Teil E).
- **Prüfung:** Ein unabhängiger Prüfer hat alle 146 Quellenangaben gegen Abstract oder Volltext gehalten.
  - 116 hielten, 30 nicht: 7 abweichende Zahlen, 8 falsche Zuordnungen, 12 Übertreibungen, 3 nicht prüfbar.
  - Alle 30 sind in diesem Stand eingearbeitet, sechs Regelteile haben sich dadurch geändert (Teil F).
- **Ergebnis:** zwölf Regeln, R-69 bis R-80.
  - Belegt sind vor allem die Richtungen: Einheiten-Spitzen statt Wochenregeln, Wiederholungseffekt bergab, Gehen am Steilen, Puls statt Pace bergauf.
  - Fast alle Zahlen darin sind Setzungen (Best Practice, Evidenzgrad C). Zu Höhenmeter-Steigerung, Taper vor Bergrennen und Abstieg als Last fand die Recherche **keine direkte Studie**.
- **Dringend, unabhängig vom Rest (R-80):** Die Ausführungskontrolle wertet hügelige Läufe heute als schlechtere Form.
  - Beim Trail-Athleten 485e337f steht der Ökonomie-Trend auf „fallend −18.7 %".
  - Dieser Trend geht in den Flaschenhals (6.4), in RF-11 (Eisen) und in die RED-S-Lage.
  - Der Aufbau, den die neuen Regeln verlangen, würde diesen Fehlalarm verstärken.
- **Die Lücke im Lastmodell (Auftrag Punkt 3)** wird nicht mit einem Faktor geschlossen, sondern mit einem eigenen Abstiegskanal (R-74). Für ein Gewicht „1 m Abstieg = x Minuten" gibt es keinen Beleg. Wo kein Abstieg gemessen ist, gilt beim Rundlauf Abstieg = Aufstieg (Geometrie), sonst „unbekannt".

---

## Teil D — Was du entscheiden musst

Vorschlag = so würde ich es bauen. Punkte 1–6 sind Richtungsentscheide, Punkt 7 betrifft die Zahlen, Punkte 8–9 liegen ausserhalb von Abschnitt 19.

| # | Frage | Vorschlag | Alternative | Warum der Vorschlag |
|---|---|---|---|---|
| 1 | Wo steht der Abschnitt? | eigener Hauptabschnitt **19** | 16.7 (Arbeitstitel im Auftrag) | Der Chat holt Abschnitte über `consult_framework` nach **Hauptnummer**; als 16.7 käme er nur zusammen mit Trainingslager, MX und Hyrox (Teil A). |
| 2 | Wie schnell darf die grösste Abfahrt wachsen? | **wie bergauf:** höchstens `max(1.10 ×, +100 m)` über der grössten Abfahrt der letzten 30 Tage, nie über das Doppelte, 72 h zwischen zwei neuen Spitzen (R-72c) | verdoppeln je neuer Spitze | **Nach der Quellenprüfung umgestellt.** Für die Verdoppelung sprach der Wiederholungseffekt: 20 Minuten Bergabgehen schützten die folgenden 40 um 54–61 % (Maeo 2015). Das waren aber gesunde junge Erwachsene mit Rucksack, keine Läufer, und gemessen wurde Muskelschaden, nicht Verletzungen. In der Distanz-Kohorte war die Verletzungsrate schon bei Spitzen von 30–100 % erhöht (Faktor 1.52). Der vorsichtigere Weg kostet im 16-Wochen-Fenster nur einige Wochen. |
| 3 | Abstieg als Last | **eigener Kanal**, kein Faktor auf Minuten oder TSS (R-74a) | Abstieg als Zusatzminuten in die muskuloskelettale Last (`mskFaktor`) | Kein validiertes Gewicht, jede Zahl wäre erfunden. Der Volumensprung ist zeitbasiert und erfasst Gelände schon über die längere Dauer. |
| 4 | Verletzungsflag 5.4 um Einheiten-Spitzen erweitern? | **ja**: Kriterium 1 greift auch, wenn in den letzten 7 Tagen eine Spitze nach R-69a oder R-72c überschritten wurde | 5.4 unverändert lassen | In der grössten Kohorte (5'205 Läufer) hing die **Einzeleinheit** mit Verletzungen zusammen, schon ab 10 % über der längsten der letzten 30 Tage. Das Wochenverhältnis hing nicht damit zusammen. |
| 5 | Neu: Erholung **nach** einem Bergrennen (R-73h) | **aufnehmen** | weglassen, bleibt Modellwissen | Das Referenzdokument hat heute gar keine Regel für die Zeit nach einem Rennen. |
| 6 | Bergintervalle | **genau ein** HIT-Slot pro Belastungswoche bergauf, der zweite flach (R-78) | alle HIT-Slots bergauf | Bergintervalle sind nicht nachweislich besser als flache. Flache übertragen sich besser auf flache Leistung, und kaum ein Bergrennen ist nur bergauf. |
| 7 | Die Zahlen (alle mit „Setzung" markiert) | **als Paket übernehmen**, Justierung nach den ersten Rückmeldungen | einzeln ändern | Keine davon ist belegt, jede ist begründet. Wer eine ändern will, nennt sie; ich passe Regel, Register und Test an. Nach der Quellenprüfung schon angepasst: R-71e, R-72c, R-72d, R-72f, R-76a, R-78 (Teil F). |
| 8 | Nebenbefund zu 5.4 und R-03/R-07, ausserhalb von 19 | **später, eigener Auftrag**: Einheiten-Spitze auch fürs flache Laufen | jetzt mitnehmen | Das betrifft alle Läufer, nicht nur Bergrennen. Es gehört nicht in diesen Abschnitt. |
| 9 | R-80 zuerst, vor dem Rest? | **ja**, als eigener Schritt direkt nach deinem Entscheid | mit dem Rest bauen | Das ist ein Fehler, der heute wirkt, keine neue Regel. |

Die Klassengrenzen aus Phase 3 (laufbar 3–10 %, steil 10–20 %, sehr steil ab 20 %) **bleiben** (19.1). Die Literatur stützt 10 % und 20 %, 3 % ist Konvention.

---

## Teil A — Wo der Abschnitt hinkommt

**Vorschlag: eigener Hauptabschnitt 19 „Gelände: Höhenmeter, Bergab, Bergauf".** Die Gründe:

1. **Der Chat holt nach Hauptnummer.** Die Planung bekommt das ganze Dokument (`fullFrameworkDoc`), dort ist die Nummer egal. Der Chat bekommt Abschnitt 5 fest und alles andere über `consult_framework` abschnittsweise. Als 16.7 kämen bei jeder Frage zum Berg auch Trainingslager, MX und Hyrox mit (rund 250 Zeilen); als 19 kommt genau der Abschnitt.
2. **Inhaltlich ist es kein Sonderfall wie Hyrox oder MX.** Die Regeln greifen bei jedem Läufer mit hügeliger Strecke, auch im Strassenlauf (z.B. Jungfrau-Marathon), und sie ändern Kraft (8), Taper (7) und Lastmodell (5, 15).
3. **Register und Belege bleiben an einer Stelle:** R-69 bis R-80 im Register (Abschnitt 0), Belege in `lib/regelEvidenz.ts`, Quellen in 18.
4. **Kosten:** Der Struktur-Wächter `tests/frameworkRegister.test.mjs` verlangt heute die Abschnitte 0–18 und wird bewusst auf 0–19 nachgeführt.

---

## Teil B — Der Abschnitt (Wortlaut-Entwurf)

### 19. Gelände: Höhenmeter, Bergab, Bergauf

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
- **(g) Verletzungsflag (5.4), Entscheidungspunkt 4:** Kriterium 1 („Wochenvolumen-Sprung > 10 %") greift auch, wenn in den letzten 7 Tagen eine Spitze nach (a) oder R-72c überschritten wurde.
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

Gilt, wenn ein A- oder B-Rennen eine Abfahrt am Stück von mindestens 300 m hat (Setzung).

- **(a) Zählweise:**
  - Jeder Abstieg zu Fuss zählt voll, gelaufen oder gegangen. Auch Bergabgehen schädigt und schützt (Maeo 2015, 2017).
  - Abfahrten mit Rad oder MTB zählen nicht (Setzung).
- **(b) Ziel:**
  - Spätestens 10 Tage vor dem Rennen und vor dem Taperbeginn steht mindestens eine Einheit mit einer zusammenhängenden Abfahrt von **mindestens der Hälfte der Rennabfahrt**.
  - Grund: Beim Bergabgehen schützte die halbe Dosis die ganze um 54–61 % (Maeo 2015, gesunde junge Erwachsene mit Rucksack).
  - Für Läufer ist die Dosis nicht bestimmt, die Hälfte ist gesetzt.
  - Am besten liegt sie 14–21 Tage vorher (R-73a).
- **(c) Aufbau, Entscheidungspunkt 2:**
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
- **(h) Nach dem Rennen, Entscheidungspunkt 5:**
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
- **Was die Daten hergeben** (Produktion, 90 Tage, Teil C.4):
  - Den Anstieg haben wir fast immer, den Abstieg fast nie. Strava liefert keinen, Garmin erst mit dem Detailabruf.
  - Die Spur ist fast immer da.

**R-74 — Abstieg als eigene Grösse**
- **(a) Eigener Kanal statt Faktor, Entscheidungspunkt 3:**
  - Neben Minuten × MSK-Faktor führt die Engine den Abstieg getrennt:
    - je Einheit,
    - je Woche,
    - das 6-Wochen-Maximum,
    - die **Abdeckung**, also den Anteil der Fuss-Minuten mit bekanntem Abstieg.
  - Abstieg wird nicht in Minuten, TSS oder Puls umgerechnet.
  - Der Volumensprung bleibt zeitbasiert (R-69c).
- **(b) Muskulär belastende Einheit:**
  - Eine Einheit ab `max(300 m, 1.5 × Median der letzten 6 Wochen)` Abstieg oder mit neuer 6-Wochen-Spitze gilt als muskulär belastend, auch wenn Puls und TSS locker waren.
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

**R-78 — Bergintervalle, Entscheidungspunkt 6**
- **Wann:** Das A-Rennen hat mindestens 15 % seiner Distanz über 3 % Steigung, oder sein grösster Anstieg am Stück hat mindestens 300 Hm. Dann ist in den letzten 6–10 Wochen pro Belastungswoche **genau ein** HIT-Slot ein Bergintervall (Setzung).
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

**Befund (Teil C.1):** Der tempobasierte Effizienzfaktor (Tempo je Herzschlag) und die aerobe Drift sehen das Gelände nicht.
- Beim Trail-Athleten 485e337f haben hügelige Läufe (ab 25 Hm/km) einen 21 % tieferen Effizienzfaktor als flache. Sein Trend steht auf „fallend −18.7 %", mit der Deutung „Ermüdung, Hitze oder Infekt".
- Physikalisch ist das zu erwarten: Die Kosten je Meter steigen mit der Steigung (Minetti 2002).
- Nach einer schädigenden Abfahrt ist das Laufen 2–3 Tage teurer (Chen 2007; Braun & Dutto 2003).

**R-80 — Ökonomie und Drift nur aus flachen Läufen**
- Der tempobasierte Effizienzfaktor, sein Trend und die aerobe Drift rechnen nur mit Läufen **unter 10 Hm/km** (Setzung, wie die 3-%-Rauschgrenze daneben). Hügelige Läufe fallen aus dem Tempo-Trend, statt ihn zu verfälschen.
- Der Watt-Trend bleibt: Leistung rechnet die Steigung mit ein, wenn auch nicht die exzentrische Last.
- Die 3 Tage nach einer muskulär belastenden Einheit (R-74b) fallen ebenfalls aus dem Trend.
- Ohne genug flache Läufe steht beim Trend „zu wenig flache Läufe", keine Zahl. Das betrifft auch Flaschenhals (6.4), RF-11 und die RED-S-Lage, die diesen Trend lesen.

### Register-Vorschau (Abschnitt 0)

| Regel | Trigger | Aktion (kurz) | Abschnitt | Grad |
|---|---|---|---|---|
| R-69 | Planung mit Höhenmetern | Einheiten-Spitze bergauf `max(1.10 ×, +150 Hm)` gegen das 30-Tage-Maximum, nie über das Doppelte; kein km-Umrechnen; Wochenhinweis statt Gate; Vorverletzung halbiert | 19.2 | C (Richtung B) |
| R-70 | A-Rennen ≥ 20 Hm/km, Training < Hälfte | Flachland-Modus: Band/Treppe nach Steilheit, Puls statt Tempo, Geländeblock ab 40 Hm/km | 19.3 | C |
| R-71 | A-Rennen ≥ 20 Hm/km | Aufbau ab 16 Wochen, spezifische Phase 10–3 Wochen, grösste Einheit 60–75 % des Rennaufstiegs, Konfliktmeldung | 19.4 | C |
| R-72 | A/B-Rennen mit Abfahrt ≥ 300 m | Abfahrt aufbauen (`max(1.10 ×, +100 m)` gegen das 30-Tage-Maximum, 72 h), Ziel halbe Rennabfahrt bis 10 Tage vorher, auffrischen alle 14 Tage, nach 4 Wochen ohne neu aufbauen, nicht aufholen | 19.5 | C (Richtung B) |
| R-73 | Taper eines Rennens aus R-72 | letzte grosse Abfahrt 10–28 Tage vorher, Taper-Abstieg −50–60 %, letzte 4 Tage ≤ 150 m, Kraft ≥ 10 Tage, danach 7 bzw. 10–14 Tage | 19.6 | C |
| R-74 | jede Fuss-Einheit | Abstiegskanal mit Abdeckung; Rundlauf ⇒ Abstieg = Aufstieg, sonst unbekannt; belastende Einheit ⇒ 48/72 h ohne Schlüsseleinheit | 19.7 | C (Konzept B) |
| R-75 | Rennen aus R-72 oder Trail-Hauptsport | exzentrische Kraft je Kraftphase, beidseitig, ≥ 48 h vor Schlüsseleinheiten | 19.8 | B/C |
| R-76 | Rennen mit Abschnitten > 20 % | Gehen als Strategie, Gehtraining 8 Wochen, Uhr: Puls, nie Pace | 19.9 | B (Energetik), C |
| R-77 | Stöcke im Rennen | ab 25 % einsetzen, halbe Gehblöcke mit Stöcken, Uhr: Puls statt RPE | 19.10 | B/C |
| R-78 | Rennen mit relevanten Anstiegen | genau ein HIT-Slot bergauf, zweiter flach, drei Formate | 19.11 | B/C |
| R-79 | Uhr-Schritt bergauf | nie Pace; Watt ≤ 10 %; Puls ab 2–3 min; RPE im Namen; Nachprüfung im Code | 19.11 | B |
| R-80 | Ökonomie-Trend, Drift | nur Läufe < 10 Hm/km, 3 Tage nach belastender Abfahrt ausgenommen | 19.12 | Messung + C |

---

## Teil C — Was im Code dazu gehört

Der Auftrag verlangt drei Prüfungen. Alle drei sind gemacht, nur lesend (Code und Produktion). Zwei davon haben einen echten Befund.

### C.1 Die Ausführungskontrolle wertet Bergtempo als schlechtere Form, heute schon

- Eine langsame Bergpace ist nirgends direkt ein „Fehler": `berechneExecution` vergleicht die Pace mit keinem Ziel.
- **Zwei Kennzahlen hängen aber an der Pace, und beide sehen das Gelände nicht:**
  - **Aerobe Drift** (`berechneDecoupling`): Pace:Puls in der ersten gegen die zweite Hälfte, aus den Runden. Die Runden tragen keine Höhe. Liegt der Anstieg in der zweiten Hälfte, steht im Bericht „Aerobe Drift … meist Hitze, Flüssigkeit oder Ermüdung".
  - **Ökonomie-Trend** (`efTrend`, Tempo je Herzschlag über lockere Läufe): Er mischt flache und hügelige Läufe.
- **Gemessen in Produktion** (nur lesend, lockere Läufe der letzten 120 Tage):
  - 485e337f (Trail): Hügelige Läufe (ab 25 Hm/km) haben einen **21 % tieferen** Effizienzfaktor als flache.
  - Sein Trend steht auf **„fallend −18.7 %"**, und der Coach liest dazu: „Aerobe Ökonomie beim Laufen geht zurück … Meist Ermüdung, Hitze oder ein Infekt."
  - Derselbe Trend gilt als „KPI stagniert" für den Flaschenhals (6.4, Schlaf/Ernährung) und für RF-11 (Eisen), und er speist die RED-S-Lage.
  - Zum Vergleich 134c54ba (flach): mit und ohne Hügelläufe gleich (−3.8 und −4 %), dort also keine Verzerrung.
- **Warum das für 19 zählt:** Die Regeln erhöhen die Höhenmeter gezielt. Ohne Korrektur meldet genau dieser Aufbau „Ökonomie fällt — Ermüdung, Infekt, Eisen". → **R-80**.

### C.2 Bergintervalle auf der Uhr: keine Regel gegen ein Pace-Ziel

- Der Schritt-Generator (`lib/watchStepGen.ts`) erlaubt als Ziel Puls, Watt oder Pace. Nichts verbietet ein Pace-Ziel für ein Intervall bergauf. Dann piept die Uhr die ganze Wiederholung lang.
- 7.3 Punkt 3 verlangt für Anstiege Puls oder RPE statt Pace, aber nur fürs Renn-Pacing.
- In Produktion gibt es heute keine einzige Bergintervall-Einheit: 14 Berg- und Trail-Einheiten mit Uhr-Struktur, keine mit Pace-Ziel. Die Lücke wird akut, sobald 19 Bergintervalle empfiehlt. → **R-79** mit fester Nachprüfung.

### C.3 Die Planung liest den neuen Abschnitt, der Chat nur auf Nachfrage

- Die Planerstellung bekommt das volle Referenzdokument (`lib/frameworkDoc.ts`, `fullFrameworkDoc`). Ein neuer Abschnitt kommt dort ohne Zutun an.
- Der Chat bekommt Abschnitt 5 fest und holt alles andere über `consult_framework`, abschnittsweise nach Hauptnummer. → Teil A.
- Die Belege gehören nach `lib/regelEvidenz.ts`, damit „warum gilt das" über `consult_framework` mit `regel` beantwortbar ist.

### C.4 Abstieg als Last: was die Daten hergeben

- Die muskuloskelettale Last gibt es im Code: `mskFaktor` in `lib/trainingLoad.ts` (Rad 0.6, Schwimmen 0.42). Der Volumensprung rechnet Minuten × Faktor (`wochenVolumenSprung`), nicht Kilometer und nicht TSS.
- **Gemessen in Produktion** (Läufe und Wanderungen der letzten 90 Tage):

  | Quelle | Einheiten | mit Anstieg | mit Abstieg | mit Spur |
  |---|---|---|---|---|
  | Strava | 169 | 169 | **0** | 168 |
  | Garmin | 122 | 122 | **2** | 120 |

  - Garmins Abstieg kommt erst mit dem Detailabruf seit dem 23.09. und wächst nach. Strava liefert nie einen.
  - Die Spur (`activities.route`) speichert nur Breite und Länge, keine Höhe. Ein Rundlauf ist damit erkennbar (erster gegen letzten Punkt), eine Höhendifferenz nicht.

### C.5 Was nach deinem Entscheid gebaut wird (Reihenfolge)

1. **R-80 zuerst.** Effizienzfaktor, Trend und Drift nur aus flachen Läufen; die Tage nach einer belastenden Abfahrt fallen raus. Test mit dem Muster von 485e337f.
2. **Abschnitt 19** ins Referenzdokument, Register R-69 bis R-80, Quellen in 18, Belege in `lib/regelEvidenz.ts`, Wächter auf 0–19.
3. **Abstiegskanal (R-74):**
   - Rundlauf-Erkennung aus der Spur.
   - Summen, 6-Wochen-Maximum und Abdeckung in `lib/hoehenmeter.ts` neben die bestehenden Schnitte.
   - Die Zeile im Kontext unter „## Trainingslast".
4. **Rechnende Regeln, deterministisch, damit Planung und Chat dieselbe Zahl sehen:**
   - die Spitzen (R-69a, R-72c) und das Abfahrtsziel mit Fenster (R-72b, R-73a);
   - die Folgetage (R-74b), der Taper-Deckel (R-73b bis d) und der Wochenhinweis (R-69d);
   - dazu, falls entschieden, Kriterium 1 im Verletzungsflag (R-69g).
5. **R-79:** feste Nachprüfung im Schritt-Generator.
6. Was Planungsanweisung bleibt, steht im Dokument und im Streckenanforderungs-Block: Gehen, Stöcke, Formate der Bergintervalle, Kraft, Flachland-Modus.
7. **Tests:** je Regel einer, der die Zusage prüft, nicht die Formulierung. Dazu je Regel eine Gegenprobe.

---

## Teil E — Quellen

117 Arbeiten. Autoren, Jahr, Titel und Zeitschrift stammen direkt aus Crossref (DOI) bzw. PubMed (PMID), nicht aus einer Abschrift; sechs Tippfehler aus den Crossref-Daten sind von Hand korrigiert. Geordnet nach Themenblock, innerhalb alphabetisch; a/b trennen gleichnamige Arbeiten desselben Jahres.

### 19.1–19.4 Dosierung, Flachland, spezifische Vorbereitung

- **Adejuwon et al. 2026** — Adejuwon DC, Faricier R, Keir DA (2026). Running Power at Lactate Threshold and Lactate Turnpoint Are Unaltered by Treadmill Incline. *International Journal of Sports Physiology and Performance* 21(7):815-823. DOI 10.1123/ijspp.2025-0579
- **Björklund et al. 2019** — Björklund G, Swarén M, Born DP et al. (2019). Biomechanical Adaptations and Performance Indicators in Short Trail Running. *Frontiers in Physiology* 10:506. DOI 10.3389/fphys.2019.00506
- **Bohm et al. 2015** — Bohm S, Mersmann F, Arampatzis A (2015). Human tendon adaptation in response to mechanical loading: a systematic review and meta-analysis of exercise intervention studies on healthy adults. *Sports Medicine - Open* 1(1):7. DOI 10.1186/s40798-015-0009-9
- **Buist et al. 2008** — Buist I, Bredeweg SW, van Mechelen W et al. (2008). No Effect of a Graded Training Program on the Number of Running-Related Injuries in Novice Runners: A Randomized Controlled Trial. *The American Journal of Sports Medicine* 36(1):33-39. DOI 10.1177/0363546507307505
- **Coates et al. 2021** — Coates AM, Berard JA, King TJ et al. (2021). Physiological Determinants of Ultramarathon Trail-Running Performance. *International Journal of Sports Physiology and Performance* 16(10):1454-1461. DOI 10.1123/ijspp.2020-0766
- **Damsted et al. 2018** — Damsted C, Glad S, Nielsen RO et al. (2018). IS THERE EVIDENCE FOR AN ASSOCIATION BETWEEN CHANGES IN TRAINING LOAD AND RUNNING-RELATED INJURIES? A SYSTEMATIC REVIEW. *International Journal of Sports Physical Therapy* 13(6):931-942. DOI 10.26603/ijspt20180931
- **de Waal et al. 2021** — de Waal SJ, Gomez-Ezeiza J, Venter RE et al. (2021). Physiological Indicators of Trail Running Performance: A Systematic Review. *International Journal of Sports Physiology and Performance* 16(3):325-332. DOI 10.1123/ijspp.2020-0812
- **Espeit et al. 2026** — Espeit L, Besson T, Sabater-Pastor F et al. (2026). Correlations Between the Metabolic Costs of Level and Graded Running: A Secondary Analysis of the Literature. *Sports Medicine* 56(5):1273-1282. DOI 10.1007/s40279-025-02381-5
- **Finiel et al. 2026b** — Finiel L, Luc V, Cardillo T et al. (2026). Why Is the Vertical-Kilometer of Fully (Switzerland) So Fast? Physiological and Mechanical Benefits of Stair Ascent on Extreme Uphill Slopes. *Medicine & Science in Sports & Exercise*. DOI 10.1249/mss.0000000000004123
- **Firminger et al. 2018** — Firminger CR, Vernillo G, Savoldelli A et al. (2018). Joint kinematics and ground reaction forces in overground versus treadmill graded running. *Gait & Posture* 63:109-113. DOI 10.1016/j.gaitpost.2018.04.042
- **Frandsen et al. 2025** — Schuster Brandt Frandsen J, Hulme A, Parner ET et al. (2025). How much running is too much? Identifying high-risk running sessions in a 5200-person cohort study. *British Journal of Sports Medicine* 59(17):1203-1210. DOI 10.1136/bjsports-2024-109380
- **Fredette et al. 2022** — Fredette A, Roy JS, Perreault K et al. (2022). The Association Between Running Injuries and Training Parameters: A Systematic Review. *Journal of Athletic Training* 57(7):650-671. DOI 10.4085/1062-6050-0195.21
- **Genitrini et al. 2022** — Genitrini M, Fritz J, Zimmermann G et al. (2022). Downhill Sections Are Crucial for Performance in Trail Running Ultramarathons—A Pacing Strategy Analysis. *Journal of Functional Morphology and Kinesiology* 7(4):103. DOI 10.3390/jfmk7040103
- **Giovanelli et al. 2022a** — Giovanelli N, Mari L, Patini A et al. (2022). Energetics and Mechanics of Steep Treadmill Versus Overground Pole Walking: A Pilot Study. *International Journal of Sports Physiology and Performance* 17(4):663-666. DOI 10.1123/ijspp.2021-0252
- **Gottschall & Kram 2005** — Gottschall JS, Kram R (2005). Ground reaction forces during downhill and uphill running. *Journal of Biomechanics* 38(3):445-452. DOI 10.1016/j.jbiomech.2004.04.023
- **Hespanhol Junior et al. 2017** — Hespanhol Junior LC, van Mechelen W, Verhagen E (2017). Health and Economic Burden of Running-Related Injuries in Dutch Trailrunners: A Prospective Cohort Study. *Sports Medicine* 47(2):367-377. DOI 10.1007/s40279-016-0551-8
- **Ho et al. 2018** — Ho KY, French T, Klein B et al. (2018). Patellofemoral joint stress during incline and decline running. *Physical Therapy in Sport* 34:136-140. DOI 10.1016/j.ptsp.2018.09.010
- **Impellizzeri et al. 2020** — Impellizzeri FM, Tenan MS, Kempton T et al. (2020). Acute:Chronic Workload Ratio: Conceptual Issues and Fundamental Pitfalls. *International Journal of Sports Physiology and Performance* 15(6):907-913. DOI 10.1123/ijspp.2019-0864
- **Impellizzeri et al. 2021** — Impellizzeri FM, Woodcock S, Coutts AJ et al. (2021). What Role Do Chronic Workloads Play in the Acute to Chronic Workload Ratio? Time to Dismiss ACWR and Its Underlying Theory. *Sports Medicine* 51(3):581-592. DOI 10.1007/s40279-020-01378-6
- **Lemire et al. 2021a** — Lemire M, Falbriard M, Aminian K et al. (2021). Level, Uphill, and Downhill Running Economy Values Are Correlated Except on Steep Slopes. *Frontiers in Physiology* 12:697315. DOI 10.3389/fphys.2021.697315
- **Lloria-Varella et al. 2025** — Lloria-Varella J, Santanac A, Fruchart É et al. (2025). Assessing Physiological Durability in Trail Runners: Terrain-Specific Responses to a 90-Minute Submaximal Run. *International Journal of Sports Physiology and Performance* 20(12):1683-1688. DOI 10.1123/ijspp.2025-0307
- **Loy et al. 1993** — Loy SF, Holland GJ, Mutton DL et al. (1993). Effects of stair-climbing vs run training on treadmill and track running performance. *Medicine & Science in Sports & Exercise* 25(11):1275-1278. DOI 10.1249/00005768-199311000-00012
- **Marterer et al. 2018** — Marterer N, Menz V, Burtscher M (2018). Effekte eines hochintensiven Intervalltrainings in der Ebene und in ansteigendem Gelände hinsichtlich der physischen Leistungsfähigkeit. *Sportverletzung · Sportschaden* 32(02):120-124. DOI 10.1055/a-0575-2965
- **Matijevich et al. 2019** — Matijevich ES, Branscombe LM, Scott LR et al. (2019). Ground reaction force metrics are not strongly correlated with tibial bone load when running across speeds and slopes: Implications for science, sport and wearable tech. *PLOS ONE* 14(1):e0210000. DOI 10.1371/journal.pone.0210000
- **Matos et al. 2020a** — Matos S, Clemente FM, Silva R et al. (2020). Variations of Workload Indices Prior to Injuries: A Study in Trail Runners. *International Journal of Environmental Research and Public Health* 17(11):4037. DOI 10.3390/ijerph17114037
- **Minetti et al. 2002** — Minetti AE, Moia C, Roi GS et al. (2002). Energy cost of walking and running at extreme uphill and downhill slopes. *Journal of Applied Physiology* 93(3):1039-1046. DOI 10.1152/japplphysiol.01177.2001
- **Sabater Pastor et al. 2022** — Pastor FS, Besson T, Varesco G et al. (2022). Performance Determinants in Trail-Running Races of Different Distances. *International Journal of Sports Physiology and Performance* 17(6):844-851. DOI 10.1123/ijspp.2021-0362
- **van Rassel et al. 2026** — van Rassel CR, Gow S, Watanabe T et al. (2026). Validity of Stryd Running Power for Estimating Metabolic Demand During Incline Treadmill Running. *International Journal of Sports Physiology and Performance* 21(4):597-603. DOI 10.1123/ijspp.2025-0382
- **Viljoen et al. 2021** — Viljoen CT, Janse van Rensburg DC, Verhagen E et al. (2021). Epidemiology, Clinical Characteristics, and Risk Factors for Running-Related Injuries among South African Trail Runners. *International Journal of Environmental Research and Public Health* 18(23):12620. DOI 10.3390/ijerph182312620
- **Viljoen et al. 2022** — Viljoen C, Janse van Rensburg DCC, van Mechelen W et al. (2022). Trail running injury risk factors: a living systematic review. *British Journal of Sports Medicine* 56(10):577-587. DOI 10.1136/bjsports-2021-104858
- **Vincent et al. 2022** — Vincent HK, Brownstein M, Vincent KR (2022). Injury Prevention, Safe Training Techniques, Rehabilitation, and Return to Sport in Trail Runners. *Arthroscopy, Sports Medicine, and Rehabilitation* 4(1):e151-e162. DOI 10.1016/j.asmr.2021.09.032
- **Voloshina & Ferris 2015** — Voloshina AS, Ferris DP (2015). Biomechanics and energetics of running on uneven terrain. *Journal of Experimental Biology* 218(5):711-719. DOI 10.1242/jeb.106518
- **Zanini et al. 2026** — Zanini M, Folland JP, Blagrove RC (2026). Regular Long Runs and Higher Training Volumes Are Associated with Better Running Economy Durability in Performance Matched Well-Trained Male Runners. *Medicine & Science in Sports & Exercise* 58(1):162-173. DOI 10.1249/mss.0000000000003840

### 19.5–19.7 Bergab, Taper, Abstieg als Last

- **Assumpção et al. 2020** — de Oliveira Assumpção C, Barreto RV, de Lima LCR et al. (2020). A single bout of downhill running attenuates subsequent level running-induced fatigue. *Scientific Reports* 10(1):18809. DOI 10.1038/s41598-020-76008-2
- **Baggaley et al. 2022** — Baggaley M, Derrick TR, Vernillo G et al. (2022). Internal Tibial Forces and Moments During Graded Running. *Journal of Biomechanical Engineering* 144(1):011009. DOI 10.1115/1.4051924
- **Baggaley et al. 2024** — Baggaley M, Haider I, Bruce O et al. (2024). Tibial strains are sensitive to speed perturbations, but not grade perturbations, during running. *Journal of Experimental Biology* 227(10):jeb246770. DOI 10.1242/jeb.246770
- **Barrett & Maunder 2025** — Barrett AMS, Maunder E (2025). Prolonged running reduces speed at the moderate-to-heavy intensity transition without additional reductions due to increased eccentric load. *European Journal of Applied Physiology* 125(10):2897-2910. DOI 10.1007/s00421-025-05792-4
- **Bontemps et al. 2020** — Bontemps B, Vercruyssen F, Gruet M et al. (2020). Downhill Running: What Are The Effects and How Can We Adapt? A Narrative Review. *Sports Medicine* 50(12):2083-2110. DOI 10.1007/s40279-020-01355-z
- **Bontemps et al. 2022** — Bontemps B, Gruet M, Louis J et al. (2022). The time course of different neuromuscular adaptations to short-term downhill running training and their specific relationships with strength gains. *European Journal of Applied Physiology* 122(4):1071-1084. DOI 10.1007/s00421-022-04898-3
- **Bontemps et al. 2024** — Bontemps B, Gruet M, Louis J et al. (2024). Patellar Tendon Adaptations to Downhill Running Training and Their Relationships With Changes in Mechanical Stress and Loading History. *Journal of Strength & Conditioning Research* 38(1):21-29. DOI 10.1519/jsc.0000000000004617
- **Bontemps et al. 2025** — Bontemps B, Louis J, Owens DJ et al. (2025). Muscle soreness but not neuromuscular fatigue responses following downhill running differ according to the number of exercise bouts. *European Journal of Sport Science* 25(3):e12240. DOI 10.1002/ejsc.12240
- **Bosquet et al. 2007** — Bosquet L, Montpetit J, Arvisais D et al. (2007). Effects of Tapering on Performance: A Meta-Analysis. *Medicine & Science in Sports & Exercise* 39(8):1358-1365. DOI 10.1249/mss.0b013e31806010e0
- **Boyd et al. 2023** — Boyd L, Deakin GB, Devantier-Thomas B et al. (2023). The Effects of Pre-conditioning on Exercise-Induced Muscle Damage: A Systematic Review and Meta-analysis. *Sports Medicine* 53(8):1537-1557. DOI 10.1007/s40279-023-01839-8
- **Braun & Dutto 2003** — Braun WA, Dutto DJ (2003). The effects of a single bout of downhill running and ensuing delayed onset of muscle soreness on running economy performed 48 h later. *European Journal of Applied Physiology* 90(1-2):29-34. DOI 10.1007/s00421-003-0857-8
- **Braun & Paulson 2012** — Braun WA, Paulson S (2012). The Effects of a Downhill Running Bout on Running Economy. *Research in Sports Medicine* 20(3-4):274-285. DOI 10.1080/15438627.2012.697084
- **Byrnes et al. 1985** — Byrnes WC, Clarkson PM, White JS et al. (1985). Delayed onset muscle soreness following repeated bouts of downhill running. *Journal of Applied Physiology* 59(3):710-715. DOI 10.1152/jappl.1985.59.3.710
- **Chen et al. 2007** — Chen TC, Nosaka K, Tu JH (2007). Changes in running economy following downhill running. *Journal of Sports Sciences* 25(1):55-63. DOI 10.1080/02640410600718228
- **Chen et al. 2008** — Chen TC, Nosaka K, Wu CC (2008). Effects of a 30-min running performed daily after downhill running on recovery of muscle function and running economy. *Journal of Science and Medicine in Sport* 11(3):271-279. DOI 10.1016/j.jsams.2007.02.015
- **Chen et al. 2009** — Chen TC, Nosaka K, Lin MJ et al. (2009). Changes in running economy at different intensities following downhill running. *Journal of Sports Sciences* 27(11):1137-1144. DOI 10.1080/02640410903062027
- **Coratella et al. 2024** — Coratella G, Varesco G, Rozand V et al. (2024). Downhill running increases markers of muscle damage and impairs the maximal voluntary force production as well as the late phase of the rate of voluntary force development. *European Journal of Applied Physiology* 124(6):1875-1883. DOI 10.1007/s00421-023-05412-z
- **Easthope et al. 2010** — Easthope CS, Hausswirth C, Louis J et al. (2010). Effects of a trail running competition on muscular performance and efficiency in well-trained young and master athletes. *European Journal of Applied Physiology* 110(6):1107-1116. DOI 10.1007/s00421-010-1597-1
- **Eston et al. 2000** — Eston RG, Lemmey AB, McHugh P et al. (2000). Effect of stride length on symptoms of exercise-induced muscle damage during a repeated bout of downhill running. *Scandinavian Journal of Medicine & Science in Sports* 10(4):199-204. DOI 10.1034/j.1600-0838.2000.010004199.x
- **Giandolini et al. 2016a** — Giandolini M, Horvais N, Rossi J et al. (2016). Acute and delayed peripheral and central neuromuscular alterations induced by a short and intense downhill trail run. *Scandinavian Journal of Medicine & Science in Sports* 26(11):1321-1333. DOI 10.1111/sms.12583
- **Giandolini et al. 2016b** — Giandolini M, Vernillo G, Samozino P et al. (2016). Fatigue associated with prolonged graded running. *European Journal of Applied Physiology* 116(10):1859-1873. DOI 10.1007/s00421-016-3437-4
- **Gravina-Cognetti et al. 2025** — Gravina-Cognetti F, Chaverri D, Planas A et al. (2025). Mechanical Running Power and Energy Expenditure in Uphill and Downhill Running. *Sports* 13(9):294. DOI 10.3390/sports13090294
- **Hortobágyi et al. 1993** — Hortobágyi T, Houmard JA, Stevenson JR et al. (1993). The effects of detraining on power athletes. *Medicine & Science in Sports & Exercise* 25(8):929-935. DOI 10.1249/00005768-199308000-00008
- **Impellizzeri et al. 2019** — Impellizzeri FM, Marcora SM, Coutts AJ (2019). Internal and External Training Load: 15 Years On. *International Journal of Sports Physiology and Performance* 14(2):270-273. DOI 10.1123/ijspp.2018-0935
- **Khassetarash et al. 2022** — Khassetarash A, Vernillo G, Krüger RL et al. (2022). Neuromuscular, biomechanical, and energetic adjustments following repeated bouts of downhill running. *Journal of Sport and Health Science* 11(3):319-329. DOI 10.1016/j.jshs.2021.06.001
- **Lemire et al. 2018** — Lemire M, Lonsdorfer-Wolf E, Isner-Horobeti ME et al. (2018). Cardiorespiratory Responses to Downhill Versus Uphill Running in Endurance Athletes. *Research Quarterly for Exercise and Sport* 89(4):511-517. DOI 10.1080/02701367.2018.1510172
- **Lemire et al. 2020** — Lemire M, Hureau TJ, Remetter R et al. (2020). Trail Runners Cannot Reach V˙O2max during a Maximal Incremental Downhill Test. *Medicine & Science in Sports & Exercise* 52(5):1135-1143. DOI 10.1249/mss.0000000000002240
- **Lemire et al. 2021b** — Lemire M, Remetter R, Hureau TJ et al. (2021). High-intensity downhill running exacerbates heart rate and muscular fatigue in trail runners. *Journal of Sports Sciences* 39(7):815-825. DOI 10.1080/02640414.2020.1847502
- **Lima et al. 2018** — Lima LCR, Bassan NM, Cardozo AC et al. (2018). Isometric pre-conditioning blunts exercise-induced muscle damage but does not attenuate changes in running economy following downhill running. *Human Movement Science* 60:1-9. DOI 10.1016/j.humov.2018.05.002
- **Lin et al. 2015** — Lin MJ, Chen TCC, Chen HL et al. (2015). Low-intensity eccentric contractions of the knee extensors and flexors protect against muscle damage. *Applied Physiology, Nutrition, and Metabolism* 40(10):1004-1011. DOI 10.1139/apnm-2015-0107
- **Lindsay et al. 2021** — Lindsay A, Abbott G, Ingalls CP et al. (2021). Muscle Strength Does Not Adapt From a Second to Third Bout of Eccentric Contractions: A Systematic Review and Meta-Analysis of the Repeated Bout Effect. *Journal of Strength & Conditioning Research* 35(2):576-584. DOI 10.1519/jsc.0000000000003924
- **Maeo et al. 2015** — Maeo S, Ochi Y, Yamamoto M et al. (2015). Effect of a prior bout of preconditioning exercise on muscle damage from downhill walking. *Applied Physiology, Nutrition, and Metabolism* 40(3):274-279. DOI 10.1139/apnm-2014-0390
- **Maeo et al. 2017** — Maeo S, Yamamoto M, Kanehisa H et al. (2017). Prevention of downhill walking-induced muscle damage by non-damaging downhill walking. *PLOS ONE* 12(3):e0173909. DOI 10.1371/journal.pone.0173909
- **Martinez-Navarro et al. 2026a** — Martinez-Navarro I, Vicente-Mampel J, López-Grueso R et al. (2026). Downhill Running-Induced Muscle Damage in Trail Runners: An Exploratory Study Regarding Training Background and Running Gait. *Sports* 14(1):12. DOI 10.3390/sports14010012
- **Matos et al. 2020b** — Matos S, Clemente FM, Silva R et al. (2020). Performance and Training Load Profiles in Recreational Male Trail Runners: Analyzing Their Interactions during Competitions. *International Journal of Environmental Research and Public Health* 17(23):8902. DOI 10.3390/ijerph17238902
- **Millet et al. 2011** — Millet GY, Tomazin K, Verges S et al. (2011). Neuromuscular Consequences of an Extreme Mountain Ultra-Marathon. *PLoS ONE* 6(2):e17059. DOI 10.1371/journal.pone.0017059
- **Paquette et al. 2020** — Paquette MR, Napier C, Willy RW et al. (2020). Moving Beyond Weekly “Distance”: Optimizing Quantification of Training Load in Runners. *Journal of Orthopaedic & Sports Physical Therapy* 50(10):564-569. DOI 10.2519/jospt.2020.9533
- **Paulsen et al. 2012** — Paulsen G, Mikkelsen UR, Raastad T et al. (2012). Leucocytes, cytokines and satellite cells: what role do they play in muscle damage and regeneration following eccentric exercise? *Exerc Immunol Rev* 18:42-97. PMID 22876722
- **Rowlands et al. 2001** — Rowlands AV, Eston RG, Tilzey C (2001). Effect of stride length manipulation on symptoms of exercise-induced muscle damage and the repeated bout effect. *Journal of Sports Sciences* 19(5):333-340. DOI 10.1080/02640410152006108
- **Schwane et al. 1983** — Schwane JA, Johnson SR, Vandenakker CB et al. (1983). Delayed-onset muscular soreness and plasma CPK and LDH activities after downhill running. *Medicine & Science in Sports & Exercise* 15(1):51-56. DOI 10.1249/00005768-198315010-00010
- **Schwane et al. 1987** — Schwane JA, Williams JS, Sloan JH (1987). Effects of training on delayed muscle soreness and serum creatine kinase activity after running. *Medicine & Science in Sports & Exercise* 19(6):584-590. DOI 10.1249/00005768-198712000-00008
- **Shaw et al. 2018** — Shaw AJ, Ingham SA, Folland JP (2018). The efficacy of downhill running as a method to enhance running economy in trained distance runners. *European Journal of Sport Science* 18(5):630-638. DOI 10.1080/17461391.2018.1449892
- **Tallis et al. 2024** — Tallis J, McMorrow C, Shelley SP et al. (2024). Repeated Bout Effect of Downhill Running on Physiological Markers of Effort and Post Exercise Perception of Soreness in Trained Female Distance Runners. *Sports* 12(6):169. DOI 10.3390/sports12060169
- **Toyomura et al. 2018** — Toyomura J, Mori H, Tayashiki K et al. (2018). Efficacy of downhill running training for improving muscular and aerobic performances. *Applied Physiology, Nutrition, and Metabolism* 43(4):403-410. DOI 10.1139/apnm-2017-0538
- **Vanrenterghem et al. 2017** — Vanrenterghem J, Nedergaard NJ, Robinson MA et al. (2017). Training Load Monitoring in Team Sports: A Novel Framework Separating Physiological and Biomechanical Load-Adaptation Pathways. *Sports Medicine* 47(11):2135-2142. DOI 10.1007/s40279-017-0714-2
- **Wang et al. 2023** — Wang Z, Wang YT, Gao W et al. (2023). Effects of tapering on performance in endurance athletes: A systematic review and meta-analysis. *PLOS ONE* 18(5):e0282838. DOI 10.1371/journal.pone.0282838
- **Westerlind et al. 1992** — Westerlind KC, Byrnes WC, Mazzeo RS (1992). A comparison of the oxygen drift in downhill vs. level running. *Journal of Applied Physiology* 72(2):796-800. DOI 10.1152/jappl.1992.72.2.796

### 19.8 Exzentrische Kraft

- **Blagrove et al. 2018** — Blagrove RC, Howatson G, Hayes PR (2018). Effects of Strength Training on the Physiological Determinants of Middle- and Long-Distance Running Performance: A Systematic Review. *Sports Medicine* 48(5):1117-1149. DOI 10.1007/s40279-017-0835-7
- **Doma & Deakin 2013** — Doma K, Deakin GB (2013). The effects of strength training and endurance training order on running economy and performance. *Applied Physiology, Nutrition, and Metabolism* 38(6):651-656. DOI 10.1139/apnm-2012-0362
- **Doma et al. 2017** — Doma K, Schumann M, Leicht AS et al. (2017). The repeated bout effect of traditional resistance exercises on running performance across 3 bouts. *Applied Physiology, Nutrition, and Metabolism* 42(9):978-985. DOI 10.1139/apnm-2017-0214
- **Eihara et al. 2022** — Eihara Y, Takao K, Sugiyama T et al. (2022). Heavy Resistance Training Versus Plyometric Training for Improving Running Economy and Running Time Trial Performance: A Systematic Review and Meta-analysis. *Sports Medicine - Open* 8(1):138. DOI 10.1186/s40798-022-00511-1
- **Eston et al. 1996** — Eston RG, Finney S, Baker S et al. (1996). Muscle tenderness and peak torque changes after downhill running following a prior bout of isokinetic eccentric exercise. *Journal of Sports Sciences* 14(4):291-299. DOI 10.1080/02640419608727714
- **Kay et al. 2018** — Kay AD, Rubley B, Talbot C et al. (2018). Stretch imposed on active muscle elicits positive adaptations in strain risk factors and exercise-induced muscle damage. *Scandinavian Journal of Medicine & Science in Sports* 28(11):2299-2309. DOI 10.1111/sms.13251
- **Llanos-Lagos et al. 2024** — Llanos-Lagos C, Ramirez-Campillo R, Moran J et al. (2024). The Effect of Strength Training Methods on Middle-Distance and Long-Distance Runners’ Athletic Performance: A Systematic Review with Meta-analysis. *Sports Medicine* 54(7):1801-1833. DOI 10.1007/s40279-024-02018-z
- **Marcora & Bosio 2007** — Marcora SM, Bosio A (2007). Effect of exercise-induced muscle damage on endurance running performance in humans. *Scandinavian Journal of Medicine & Science in Sports* 17(6):662-671. DOI 10.1111/j.1600-0838.2006.00627.x
- **Rønnestad et al. 2010** — Rønnestad BR, Hansen EA, Raastad T (2010). In-season strength maintenance training increases well-trained cyclists’ performance. *European Journal of Applied Physiology* 110(6):1269-1282. DOI 10.1007/s00421-010-1622-4
- **Rønnestad et al. 2011** — Rønnestad BR, Nymark BS, Raastad T (2011). Effects of In-Season Strength Maintenance Training Frequency in Professional Soccer Players. *Journal of Strength and Conditioning Research* 25(10):2653-2660. DOI 10.1519/jsc.0b013e31822dcd96

### 19.9–19.11 Gehen, Stöcke, Bergintervalle

- **Balducci et al. 2016** — Balducci P, Clémençon M, Morel B et al. (2016). Comparison of Level and Graded Treadmill Tests to Evaluate Endurance Mountain Runners. *J Sports Sci Med* 15(2):239-46. PMID 27274660
- **Barnes et al. 2013** — Barnes KR, Hopkins WG, McGuigan MR et al. (2013). Effects of Different Uphill Interval-Training Programs on Running Economy and Performance. *International Journal of Sports Physiology and Performance* 8(6):639-647. DOI 10.1123/ijspp.8.6.639
- **Brill & Kram 2021** — Brill JW, Kram R (2021). Does the preferred walk–run transition speed on steep inclines minimize energetic cost, heart rate or neither? *Journal of Experimental Biology* 224(3):jeb233056. DOI 10.1242/jeb.233056
- **Daviaux et al. 2013** — Daviaux Y, Hintzy F, Samozino P et al. (2013). Effect of using poles on foot–ground kinetics during stance phase in trail running. *European Journal of Sport Science* 13(5):468-474. DOI 10.1080/17461391.2012.740505
- **Ferley et al. 2013** — Ferley DD, Osborn RW, Vukovich MD (2013). The Effects of Uphill Vs. Level-Grade High-Intensity Interval Training on V̇O2max, Vmax, VLT, and Tmax in Well-Trained Distance Runners. *Journal of Strength and Conditioning Research* 27(6):1549-1559. DOI 10.1519/jsc.0b013e3182736923
- **Ferley et al. 2014** — Ferley DD, Osborn RW, Vukovich MD (2014). The Effects of Incline and Level-Grade High-Intensity Interval Treadmill Training on Running Economy and Muscle Power in Well-Trained Distance Runners. *Journal of Strength and Conditioning Research* 28(5):1298-1309. DOI 10.1519/jsc.0000000000000274
- **Ferley & Vukovich 2015** — Ferley DD, Vukovich MD (2015). Time-to-Fatigue During Incline Treadmill Running: Implications for Individualized Training Prescription. *Journal of Strength and Conditioning Research* 29(7):1855-1862. DOI 10.1519/jsc.0000000000000834
- **Finiel et al. 2026a** — Finiel L, Carron S, Margot C et al. (2026). Energetic cost of locomotion closely aligns with the preferred uphill walk–run transition at constant vertical speed in runners. *European Journal of Applied Physiology*. DOI 10.1007/s00421-026-06363-x
- **Foissac et al. 2008** — Foissac MJ, Berthollet R, Seux J et al. (2008). Effects of Hiking Pole Inertia on Energy and Muscular Costs During Uphill Walking. *Medicine & Science in Sports & Exercise* 40(6):1117-1125. DOI 10.1249/mss.0b013e318167228a
- **Giovanelli et al. 2016** — Giovanelli N, Ortiz ALR, Henninger K et al. (2016). Energetics of vertical kilometer foot races; is steeper cheaper? *Journal of Applied Physiology* 120(3):370-375. DOI 10.1152/japplphysiol.00546.2015
- **Giovanelli et al. 2019** — Giovanelli N, Sulli M, Kram R et al. (2019). Do poles save energy during steep uphill walking? *European Journal of Applied Physiology* 119(7):1557-1563. DOI 10.1007/s00421-019-04145-2
- **Giovanelli et al. 2022b** — Giovanelli N, Mari L, Patini A et al. (2022). Pole Walking Is Faster but Not Cheaper During Steep Uphill Walking. *International Journal of Sports Physiology and Performance* 17(7):1037-1043. DOI 10.1123/ijspp.2021-0274
- **Giovanelli et al. 2023** — Giovanelli N, Pellegrini B, Bortolan L et al. (2023). Do poles really “save the legs” during uphill pole walking at different intensities? *European Journal of Applied Physiology* 123(12):2803-2812. DOI 10.1007/s00421-023-05254-9
- **Giovanelli et al. 2026** — Giovanelli N, Mari L, Pellegrini B et al. (2026). The impact of pole use on vertical cost of transport and foot force during uphill treadmill walking before and after a simulated trail running competition. *European Journal of Applied Physiology* 126(1):249-258. DOI 10.1007/s00421-025-05881-4
- **Howatson et al. 2011** — Howatson G, Hough P, Pattison J et al. (2011). Trekking Poles Reduce Exercise-Induced Muscle Injury during Mountain Walking. *Medicine & Science in Sports & Exercise* 43(1):140-145. DOI 10.1249/mss.0b013e3181e4b649
- **Lemire et al. 2022** — Lemire M, Falbriard M, Aminian K et al. (2022). Correspondence Between Values of Vertical Loading Rate and Oxygen Consumption During Inclined Running. *Sports Medicine - Open* 8(1):114. DOI 10.1186/s40798-022-00491-2
- **Lemire et al. 2024** — Lemire M, Meyer F, Triguera R et al. (2024). Peak Oxygen Uptake is Slope Dependent: Insights from Ground Reaction Forces and Muscle Oxygenation in Trained Male Runners. *Sports Medicine - Open* 10(1):78. DOI 10.1186/s40798-024-00746-0
- **Martinez-Navarro et al. 2026b** — Martinez-Navarro I, Vicente-Mampel J, López-Grueso R et al. (2026). Uphill Walking Economy and Maximal Oxygen Consumption in Trail Runners: Relationship with Ultra-Trail Performance. *International Journal of Sports Medicine* 47(08):613-621. DOI 10.1055/a-2813-3109
- **Ortiz et al. 2017** — Ortiz ALR, Giovanelli N, Kram R (2017). The metabolic costs of walking and running up a 30-degree incline: implications for vertical kilometer foot races. *European Journal of Applied Physiology* 117(9):1869-1876. DOI 10.1007/s00421-017-3677-y
- **Pellegrini et al. 2015** — Pellegrini B, Peyré-Tartaruga LA, Zoppirolli C et al. (2015). Exploring Muscle Activation during Nordic Walking: A Comparison between Conventional and Uphill Walking. *PLOS ONE* 10(9):e0138906. DOI 10.1371/journal.pone.0138906
- **Pellegrini et al. 2018** — Pellegrini B, Boccia G, Zoppirolli C et al. (2018). Muscular and metabolic responses to different Nordic walking techniques, when style matters. *PLOS ONE* 13(4):e0195438. DOI 10.1371/journal.pone.0195438
- **Saunders et al. 2008** — Saunders MJ, Hipp GR, Wenos DL et al. (2008). Trekking Poles Increase Physiological Responses to Hiking Without Increased Perceived Exertion. *Journal of Strength and Conditioning Research* 22(5):1468-1474. DOI 10.1519/jsc.0b013e31817bd4e8
- **Schwameder et al. 1999** — Schwameder H, Roithner R, Muller E et al. (1999). Knee joint forces during downhill walking with hiking poles. *Journal of Sports Sciences* 17(12):969-978. DOI 10.1080/026404199365362
- **Seiler & Hetlelid 2005** — Seiler S, Hetlelid KJ (2005). The Impact of Rest Duration on Work Intensity and RPE during Interval Training. *Medicine & Science in Sports & Exercise* 37(9):1601-1607. DOI 10.1249/01.mss.0000177560.18014.d8
- **Seiler & Sjursen 2004** — Seiler S, Sjursen JE (2004). Effect of work duration on physiological and rating scale of perceived exertion responses during self-paced interval training. *Scandinavian Journal of Medicine & Science in Sports* 14(5):318-325. DOI 10.1046/j.1600-0838.2003.00353.x
- **Tham et al. 2026** — Tham SK, Shager K, Murugiah M et al. (2026). Effects of uphill running on muscle strength, jumping performance, running time, and aerobic capacity outcomes in athletes and recreational adults: A systematic review and meta-analysis. *Medicine* 105(31):e49977. DOI 10.1097/md.0000000000049977
- **Whiting et al. 2020** — Whiting CS, Allen SP, Brill JW et al. (2020). Steep (30°) uphill walking vs. running: COM movements, stride kinematics, and leg muscle excitations. *European Journal of Applied Physiology* 120(10):2147-2157. DOI 10.1007/s00421-020-04437-y

---

## Teil F — Wie geprüft wurde

**Recherche.** Vier Recherchen, je ein Themenblock.
- Europe PMC zuerst, Zahlen aus dem Abstract oder aus dem frei zugänglichen PMC-Volltext.
- Jede DOI gegen Crossref, jede PMID gegen PubMed.
- Die Berichte nennen die Beleglage je Aussage und machen Regelvorschläge. Im Entwurf sind sie verdichtet und untereinander abgeglichen: Bergab-Aufbau gegen Dosierung, Taper gegen Bergab, Lastmodell gegen den Code (`wochenVolumenSprung` ist zeitbasiert, die Spur trägt keine Höhe).

**Quellenprüfung.** Ein fünfter, unabhängiger Prüfer hat den Entwurf gegen die Originale gehalten, ohne die Notizen der Recherche.
- Grundlage: alle 116 Abstracts frisch aus Europe PMC und 34 Volltexte.
- Geprüft wurde jede Stelle auf vier Dinge: Zuordnung, Zahl, Übertreibung, eigene Rechnung.
- **Ergebnis:**

  | geprüft | bestätigt | abweichend | falsch zugeordnet | übertrieben | nicht prüfbar |
  |---:|---:|---:|---:|---:|---:|
  | 146 | 116 | 7 | 8 | 12 | 3 |

- **Teil E:** Alle Einträge lösen auf die gemeinten Arbeiten auf, und jedes Kürzel im Text hat genau einen Eintrag.
- **Selbst nachgesehen:** die fünf folgenreichsten Befunde an den Abstracts (Frandsen 2025, Sabater Pastor 2022, Lemire 2021a, Viljoen 2021, Ferley & Vukovich 2015). Alle fünf treffen zu.

**Was sich dadurch an den Regeln geändert hat:**
- **R-72c:**
  - Neu: Abfahrten wachsen wie Anstiege, `max(1.10 ×, +100 m)` gegen das 30-Tage-Maximum. Vorher war eine Verdoppelung je Spitze erlaubt.
  - Grund: Die Zahl hinter der Verdoppelung stammt aus Bergabgehen mit Rucksack bei gesunden jungen Erwachsenen. In der Distanz-Kohorte war die Verletzungsrate schon bei Spitzen von 30–100 % erhöht (Faktor 1.52).
- **R-72f:**
  - Neu: Ungewohnt ist, wer 4 Wochen ohne Abstieg war, nicht erst nach 6.
  - Grund: Die 6 Wochen galten nur für Muskelkater und CK. Den Kraftverlust dämpfte ein Lauf 5 Wochen vorher nicht mehr (Eston 2000, neu in Teil E).
- **R-71e:**
  - Neu: „Sehr lange Rennen" beginnen bei 150 km, nicht bei 100 km oder 20 Stunden.
  - Grund: Um 100 km erklärte die VO2max noch den grössten Teil der Zeit, und „20 Stunden" stand in keiner Quelle.
- **R-72d:** Die kleine Abfahrt für Ungewohnte liegt etwa 7 statt 7–10 Tage vorher, denn geprüft ist nur eine Woche.
- **R-76a:**
  - Laufen am Steilen erst ab etwa 1'400 statt 1'300 Hm/h.
  - Die Tempo-Faustregel sinkt mit der Steigung, statt fest bei 6.5 km/h zu stehen.
- **R-78:** Die kurzen Bergintervalle umfassen 10–14 × 30 s statt 8–14, wie in den Studien.
- **R-79:** „Puls erst ab der zweiten Hälfte" ist als Setzung markiert. Die Quelle nennt nur einen Unterschied in der Zeit bis zum Puls-Plateau, keine Richtung.

**Was sich am Wortlaut und an der Beleglage geändert hat:**
- **Wiederholungseffekt:** Er halbiert den Kraftverlust und dämpft den CK-Anstieg stärker. Vorher stand „halbiert beides".
- **Ökonomie am Steilen:**
  - Den Bruch ab ±10 % tragen Espeit und Balducci.
  - Lemire 2021a findet ihn erst bei ±20 %. Diese Arbeit war falsch zugeordnet.
- **Whiting 2020** sagt das Gegenteil dessen, was im Entwurf stand: Steiles Laufen ähnelt dem flachen, steiles Gehen ist eine andere Gangart. Das stützt das Gehtraining sogar.
- **Vorverletzung:** Sie ist nicht der „stärkste" Risikofaktor, sondern gleich stark wie eine chronische Krankheit.
- **Beleglage herabgestuft:**
  - von mittel auf **dünn:** Vorverletzung, billigeres Laufband, Kraft 1× pro Woche als Erhalt, Aufprallwerte der Uhr;
  - von gut auf **mittel:** Kraft → Laufökonomie.
- **Kleinere Präzisierungen:**
  - Studienpopulationen (untrainiert, gehend, mit Rucksack) dort, wo eine Zahl eine Regel trägt;
  - geprüfte Gefällebereiche;
  - die Abstiegsrechnung beim typischen Laborprotokoll;
  - fehlende Quellenangaben bei Stöcken;
  - Negativaussagen heissen jetzt „fand die Recherche nicht".

**Grenzen der Prüfung:**
- Geprüft ist, ob die Quellen sagen, was der Entwurf sagt. Ob die Recherche die richtigen Quellen gefunden hat, prüft das nicht.
- Wo nur der Abstract frei war, blieben Volltext-Zahlen ungeprüft. Drei Stellen waren nicht prüfbar. Sie sind umformuliert oder als Setzung markiert.
- Die Korrekturen folgen den Vorschlägen des Prüfers, teils wörtlich. Ein zweiter Prüfdurchgang über den korrigierten Stand lief nicht.
