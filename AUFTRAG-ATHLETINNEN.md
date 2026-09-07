# Auftrag: Athletinnen-Framework (RF-01 bis RF-16)

**Stand:** 2026-08-31 · **Status:** Phase 0 und Phase 2 gebaut und committet.

| Phase | Stand |
|---|---|
| 0 Boden sichern | ✅ `23b160f` — vier Fehler behoben, Dokument im Repo |
| 1 Zielgruppe erfassen | ⏸ wartet: die Migration und die Erfassungsfelder kollidieren mit der laufenden Flo-Anbindung in einer anderen Session |
| 2 RF-01.3/01.4 | ✅ `049cf7c`, nachgezogen im Audit: vier weitere Aufrufer setzten `zweitsignalPflicht` nicht — RF-01.3 galt im Chat und nicht in der Planung |
| 3 Zufuhr-Signal + RF-08(a) | ✅ `8a70d38` (Zufuhr) + `3076e75` (RF-08a Schwellen und Sprache). Offen bleibt die Ausschlusspruefung (Verhuetung, Schwangerschaft) — sie braucht Felder aus Phase 1 |
| 4 Phasenmodell | 🚪 Tor: mindestens eine Athletin mit ≥3 erfassten Zyklen |
| 5 RF-02/06/07/08(b)(c) | offen — braucht Phase 1 (Symptom-Feld) und Phase 4 |
| 6 RF-09/10/11/12 | ✅ **gebaut** — RF-09, RF-10, RF-11 (Phase-6-Sitzung); RF-12 am 07.09.2026 nachgezogen (Migration 0092: `koerperkomposition_geklaert_am` + `reds_verdacht_seit`, Episoden-Regel in `lib/koerperkomposition.ts`, Screening an EINER Stelle in `lib/redsLage.ts`, Marker vom proaktiven Lauf; Test `tests/rf12Koerperkomposition.test.mjs`) |
| 7 RF-03/04/05/13 | offen — alle vier setzen die geschaetzte Phase aus Phase 4 voraus |
| 8 RF-14/15 | 🚪 Tor: Athletin in einer Pivot-Sportart bzw. ≥45 Jahre |

**Reihenfolge geaendert gegenueber dem urspruenglichen Plan:** Phase 2 wurde vor
Phase 1 gebaut. Grund: Phase 1 braucht eine Migration auf `health_metrics` und `athlete_profiles` und fasst genau die Dateien an, in denen parallel die
Anbindung von Flo entsteht. Phase 2 braucht keine Migration und ist zugleich die
Haelfte von RF-01, die OHNE Zyklusdaten wirkt.

**Zwei Befunde aus der Umsetzung, die den Plan aendern:**

- `lib/kontextBausteine.ts` ist **toter Code**. Das Modul wurde gebaut, damit die
  Bausteine des Athletenkontexts von einer Stelle kommen — `ladeKontextBausteine`
  und `planFelder` haben repo-weit null Referenzen. Die Drift, die es verhindern
  sollte, besteht unveraendert. Wer dort etwas ergaenzt, ergaenzt totem Code ein Feld.
  Die neue Ladefunktion liegt deshalb in `lib/mahlzeitenFenster.ts`.
- Die Energie-Domaene des REDs-Screenings war **blind**: `lib/coach.ts` uebergab
  dauerhaft `tage: []`. Von vier Signalen war eines strukturell tot, und zwar das,
  das dem Namen des Screenings entspricht. Das ist die Vorbedingung fuer RF-08 —
  ohne sie waere die Menstruationsfunktion bei einer Athletin das einzige Signal
  ihrer Domaene, das feuern kann.

**Arbeitsweise:** Phasen einzeln liefern, nach jedem Block Stopp und Rückmeldung.
Zwei Phasen (4 und 8) haben eine ausdrückliche **Torbedingung** — sie werden erst
gebaut, wenn die dort genannte Voraussetzung messbar erfüllt ist.

## Die drei Quelldokumente — was davon wirklich neu ist

| Dokument | Befund |
|---|---|
| `CLAUDE_CODE_trainings-framework.md` | **Inhaltlich identisch** mit `web/docs/TRAININGSWISSENSCHAFT.md`: R-01 bis R-52 gleich, alle 18 Abschnitte gleich, jeder Abschnittshash gleich. Kein neuer Inhalt. |
| `CLAUDE_CODE_plan-generierung.md` | Das Dokument aus Session 46 (Pre-Generation-Checkliste). Umgesetzt in `lib/planChecklist.ts`, `lib/trainingsRealitaet.ts`, `lib/planSanity.ts`, `trainingAgeYears`. |
| `CLAUDE_CODE_trainings-framework-athletinnen.md` | **Neu.** RF-01 bis RF-16. Der gesamte Inhalt dieses Auftrags. |

## ⚠️ Das Hauptframework NICHT neu importieren

Im gelieferten Export **fehlt die Überschrift `## 6.`** (Zeile 578 geht direkt von
`### 5.13` in den RED-S-Text über). Exakt derselbe Defekt wie beim letzten Import,
in Session 47 repariert.

`splitSections` (`lib/frameworkDoc.ts`) teilt ausschliesslich an `^## <n>.`. Wer die
Datei drüberkopiert, verliert Abschnitt 6 still; `nutritionSections()` liest `[6,13,14]`
und `.filter(Boolean)` schluckt das entstehende `undefined`. Ausgerechnet Abschnitt 6
(RED-S, LEAF-Q, Energieverfügbarkeit) ist die Grundlage von RF-08, RF-09 und RF-12.

**Wenn doch neu importiert wird:** `## 6. Ernährungs-Screening: Energieverfügbarkeit & RED-S`
vor `### 6.1` von Hand ergänzen und die 18 Abschnitte gegenzählen.

## Was bereits gebaut ist (Commit `835da8d`)

Eine parallele Session hat am 31.08. das Fundament gelegt — **ohne das Athletinnen-Dokument
zu kennen**, aus Abschnitt 6 des Hauptframeworks heraus:

- `athlete_profiles.cycle_consent_at` (Art. 7 DSGVO: Nachweis des Zeitpunkts, nicht nur des Zustands)
- `health_metrics.menstrual_flow` (kategorial, Migration `0080_equal_pandemic.sql`)
- `lib/llm/zyklusSchutz.ts` — Anbieter-Pinning für Art.-9-Daten (`allow_fallbacks: false`)
- `lib/appleHealthPayload.ts` — `menstrualFlow`-Parser
- `lib/repo.ts` — `setzeZyklusEinwilligung` / `hatZyklusEinwilligung`, Widerruf löscht die Daten
- `lib/reds.ts` — `signalZyklus`
- Ingest-Route verwirft Zyklusdaten ohne Einwilligung; Einwilligungs-Kasten auf `/profil`

**Das deckt RF-16 vollständig ab** — und geht darüber hinaus: an das Anbieter-Pinning
hat das Dokument nicht gedacht. **RF-08 ist teilweise abgedeckt.**

Der Kern des neuen Dokuments fehlt: **RF-01**, die phasenadjustierte HRV-/Ruhepuls-Baseline.
Der Schema-Kommentar dort sagt *"Ausdrücklich NICHT für zyklusbasierte Periodisierung.
Dazu steht im Referenzdokument nichts"* — das stimmte, als er geschrieben wurde. Jetzt steht
es in einem Referenzdokument, mit Evidenzgraden. Die Schlussfolgerung (kein Cycle Syncing)
bleibt richtig und deckt sich mit RF; was fehlt, ist die Monitoring-Korrektur.

---


## 0. Der Befund, der alles andere ordnet

Produktion, nur lesend abgefragt (Prüfung Linse 3):

| | Stand |
|---|---|
| Konten | 4 |
| `sex` | `m`, `m`, `null`, `null` |
| `cycle_consent_at` | bei allen vier leer |
| `health_metrics` mit `menstrual_flow` | **0 Zeilen** |
| `health_metrics.stress_score` (strukturgleicher Vorläufer) | **0 Zeilen** |
| RPE seit 15.07. | **11 von 369 Einheiten (3.0 %)** — trotz Prompt-Regel, Werkzeugpfad und Uhr-Auslesung |

**Daraus folgt, und das gehört wörtlich ins Auftragsdokument:**

> Kein Teil dieser Reihe ändert am Deploy-Tag für irgendeinen bestehenden Nutzer etwas — ausser er bricht etwas. Die einzige heute messbare Wirkung ist Regression bei zwei männlichen Athleten, die keinerlei Nutzen haben.

Zwei Konsequenzen:

1. **Phase 1 (`sex` nachtragbar, Erfassung über den Chat) ist die einzige Phase mit heutigem Wert** — sie schafft die Voraussetzung dafür, dass je etwas feuert.
2. **Jede Phase mit Regressionsfläche und null Zielgruppe bekommt ein Tor** (Phase 4, Phase 8). Ein Tor ist keine Vertagung ins Ungefähre, sondern eine prüfbare Bedingung.

Die frühere Behauptung "Phase 2 wirkt sofort" ist gestrichen: sie verzweigt auf `sex = w`, und den gibt es nicht.

---

## 1. Entscheidungen (E1-E8) — vor Phase 0 zu treffen

### E1 — RF-08: der Verdachtsweg wird von der Verdikt-Stufe getrennt *(neu geschnitten)*

Der Entwurf machte nur Muster (a) zum harten Marker und liess (b)/(c) unter der Signalregel. Die Prüfung zeigt, dass das RF-08 für zwei von drei Mustern verfehlt — und dass die Alternativlosigkeit nicht besteht.

**Am Code belegt** (`lib/reds.ts`, selbst nachgelesen):
```
progressionPausiert: level === "verdacht",
const fachverweis = level === "verdacht" || energieWiederholt;
```
Beides sind **eigene Felder neben `level`**. RF-08 definiert den "Verdachtsweg" als genau diese zwei Handlungen ("Progression pausieren, klarer Hinweis zur Abklärung") — nicht als Verdikt-Stufe.

**Ausserdem war meine Beschreibung der Zwei-Signal-Regel falsch.** Implementiert ist:
```
aktiv.length >= 2 && energieAktiv && beurteilbareSignale >= 2
```
Also **zwei aktive Signale mit mindestens einem aus `energie`** — nicht "aus zwei Domänen". Und `signalZyklus` trägt selbst `domaene: "energie"`. Zusammen mit der Zufuhr-Blindheit (`coach.ts` übergibt `tage: []`) wäre der Zyklus bei einer Athletin oft das *einzige* energie-Signal, das feuern kann. Der Entwurf hätte damit nicht eine Zählbedingung entfernt, sondern den letzten unabhängigen Beleg in einer blinden Domäne.

**Entscheidung (Vorschlag):**
- Alle drei Muster (a)(b)(c) setzen **`progressionPausiert` und `fachverweis` direkt** — das ist der Verdachtsweg des Dokuments, wörtlich erfüllt.
- Die Anhebung des sichtbaren `level` auf `verdacht` bleibt an der bestehenden Regel. Der Fehlalarmschutz aus `reds.ts:16-28` bleibt auf der Verdikt-Stufe unangetastet.
- **Vorbedingung, nicht verhandelbar:** das Zufuhr-Signal wird **vorher** verdrahtet (neue Phase 3). Ohne das käme eine Athletin systematisch schneller in den Verdachtsweg als ein Mann, ohne dass die Energiezufuhr je geprüft wurde.

### E2 — Schwellen 35/45: zwei Konstanten, nicht eine verschobene *(korrigiert)*

Der Entwurf nannte als Nebenwirkung nur "träger". Übersehen: dieselbe Konstante steuert zwei Grössen.
```
:598  const active = abstand > ZYKLUS_AUSBLEIBEND_TAGE
:605  wiederholt: abstand > ZYKLUS_AUSBLEIBEND_TAGE * 2
```
`wiederholt` geht über `energieWiederholt` direkt in `fachverweis` — also in dieselbe Eskalation, um die E1 ringt. 35→45 verschiebt "wiederholt" still von 70 auf 90 Tage.

**Entscheidung:** entkoppeln. `ZYKLUS_AUSBLEIBEND_TAGE = 45` für `active`, **neue eigene Konstante `ZYKLUS_WIEDERHOLT_TAGE`** — Vorschlag 90 (Kohärenz zu 45), Alternative 70 (heutiges Verhalten). Zusammen mit E1 zu entscheiden, weil beide auf dieselbe Stufe wirken. Der neue Zykluslängen-Ast (b) bekommt 35 als eigenen Wert.

### E3 — `sex` erfassen *(Dringlichkeit korrigiert)*

Der Entwurf schrieb, es gebe keinen Nachtrag-Weg. **Falsch:** `lib/settingsTool.ts:448-451` nimmt `sex` bereits entgegen und validiert es — der Coach kann es heute im Gespräch setzen. Es fehlt nicht der Schreibweg, sondern **die Gelegenheit, ihn zu nutzen**.

**Entscheidung (kleiner als vorgelegt):** freiwillige Onboarding-Frage, aufgenommen in die *Erinnerungs*-Liste von `pruefeAbschluss` (`lib/onboardingAbschluss.ts:66-73`), **nicht** in die Pflichtliste (53-60). Plus Feld auf `/profil` und Korrektur des irreführenden Registrierungstexts ("Geht nur in die Kalorienformel ein" — stimmt ab Phase 2 nicht mehr).

### E4 — RF-12: Anzeige, nicht Verarbeitung — **mit Ausstieg** *(ergänzt)*

Unverändert richtig: Gewicht speist `berechneTdee` und damit den Bedarf, gegen den das Zufuhr-Signal urteilt. Wer die Verarbeitung mit ausblendet, lässt den Verdacht sich selbst aufheben.

**Ergänzt:** RF-12 lautet "ausblenden **bis ärztliche Klärung**". Ohne Ausstiegsbedingung wäre die Ausblendung entweder dauerhaft oder sie kehrt beim Abklingen des Signals unbemerkt zurück — ein abklingendes Signal ist keine ärztliche Klärung. Deshalb ein von der Athletin setzbares `koerperkomposition_geklaert_am` (über `update_athlete_settings`, wie `contraception`), das die Ausblendung aufhebt.

### E5 — RF-09 (LEAF-Q): reduziert mitnehmen, nicht herausnehmen *(korrigiert)*

Der Entwurf schrieb RF-09 "die klinische Einordnung eines Scores" zu. Das Dokument verlangt das nicht: *"als Standard-Screening anbieten (freiwillig)"* — angeboten, nicht ausgewertet. Und der genannte Aufwandstreiber (Turnus) entsteht ohnehin nebenan für RF-10.

**Entscheidung:** RF-09 in Phase 6 auf das reduzieren, was dort steht — derselbe `sent_notifications`-Turnus mit 8-12-Wochen-Schlüssel, der den Fragebogen im Chat **anbietet**. Beantwortung als normales Gespräch, Ablage als Gedächtnis-Eintrag, **ohne Punktwert, ohne klinische Einordnung**. Die vollständige Auswertung bleibt zurückgestellt — als benannter Rest von RF-09, nicht als Herausnahme der Regel.

### E6 — Baseline-Untergrenze: 3 Zyklen, nicht 2 *(neu)*

RF-01 sagt "3-6 Zyklen". Der Entwurf setzte 2 — ohne die Abweichung zu deklarieren, und ausgerechnet dort, wo er die Fehlerrichtung selbst richtig beschreibt: `meanAndStd` teilt durch n statt n-1 und unterschätzt bei kleiner Stichprobe die Streuung, was die 1.5-SD-Schwelle **leichter** erreichbar macht.

**Entscheidung:** 3 abgeschlossene Zyklen **und** mindestens 10 Tage je Gruppe. Die Wartezeit kostet nichts, weil bis dahin die Zweitsignal-Pflicht aus Phase 2 trägt.

**Teil-Zurückweisung:** der Vorschlag "meanAndStd auf n-1 umstellen" gilt **nur für den phasengeteilten Zweig**. Die bestehende Funktion global zu ändern verschiebt das Downgrade-Verhalten für alle heutigen (männlichen) Athleten — genau die Regression, die dieser Plan vermeiden soll.

### E7 — Symptom-Score erst dann als Gate-Eingang *(neu)*

Die gemessenen Füllquoten (0 von allen `stress_score`-Tagen; 11 von 369 RPE) sind der stärkste Praxisbefund der Prüfung. Ein Gate-Eingang, der empirisch nie gesetzt wird, ist keine Regel, sondern ein toter Zweig mit Regressionsrisiko.

**Entscheidung, dreistufig:**
1. Erfassen und im Kontext rendern (Phase 1/5) — sofort.
2. **Gate-Wirkung (RF-02) erst ab gemessener Füllquote:** mindestens 10 erfasste Tage in 14. Darunter fällt das Gate auf das heutige Verhalten zurück.
3. Ein fehlender Wert wird im Morgenbericht **sichtbar** ("heute noch nicht erfasst"), statt still nichts zu tun.

### E8 — RF-15: Alter und Menopausenstatus lösen Verschiedenes aus *(neu)*

Wörtlich gelesen verlöre eine 46-Jährige mit regelmässigem Zyklus ihre phasenspezifische Baseline — also genau die Korrektur, die RF-01 als höchste Priorität führt.

**Entscheidung:** das **Alter** löst den Kraft-/Impact-Teil aus. Die **Aufhebung der Phasentrennung** folgt allein dem angegebenen Menopausenstatus bzw. der Datenlage (kein erkennbarer lutealer Shift).

---

## 2. Aktivierungsschalter (unverändert gültig)

| Schalter | Quelle | Aktiviert |
|---|---|---|
| `istAthletin` | `athlete_profiles.sex` = w | RF-01.3+4, RF-10, RF-11, RF-12, RF-14, RF-15 |
| `zyklusTracking` | `cycle_consent_at` gesetzt | RF-01.1+2, RF-02 bis RF-08, RF-13 |

Ehrliche Folge: **ohne gesetztes `sex` feuert nichts.** RF-16 verbietet jede Ableitung. `sex` wird heute an vier Stellen verschieden gelesen (`lib/tdee.ts:221-223` kennt fünf Schreibweisen, geschrieben werden nur `m`/`w`) — die gemeinsame Normalisierung gehört in Phase 1, sonst entsteht eine fünfte Lesart.

---

## Phase 0 — Boden sichern

### 0.1 Kollision klären *(korrigiert — der Entwurf beschrieb einen veralteten Stand)*

Die Zyklus-Grundlage ist **committet** (`835da8d`), ebenso die Supabase-Auth-Arbeit (`968ef71`, Phase 2) und die Charaktere-Reihe (`ceb3d42`, Phase 6). Uncommitted im Baum stehen nur noch `app/profil/page.tsx`, `lib/actions.ts`, `lib/repo.ts` und `tests/coachStilOberflaeche.test.mjs`.

**In diesem Projekt arbeiten mehrere Sessions gleichzeitig im selben Verzeichnis.** Vor Phase 1 klaeren, welche davon noch am Zyklus-Thema haengt — sonst entstehen zwei Fassungen derselben Regel. Der Stand oben war innerhalb einer Stunde dreimal ein anderer.

**Der echte Kollisionspunkt:** die Auth-Arbeit fasst `lib/adminActions.ts` an — dieselbe Datei wie Punkt 0.4. Beim Committen die eigenen Dateien einzeln nennen, nie `git add -A` (Vorfall `b3b9363`).

**Ausserdem:** alle im Plan zitierten Zeilennummern einmal gegen HEAD nachziehen. Die Stichprobe hat gehalten, die Dateiliste war falsch.

### 0.2 Migration 0080 gegen Produktion belegen
`npm run db:check -- .env.production.local` (nur lesend). Spalten-Hinzufügungen: läuft der Code vor der Migration, antwortet `getAthleteProfile` mit `42703` und jede authentifizierte Seite ist tot (Session 3 und 18).

### 0.3 `lib/healthMerge.ts`: `menstrualFlow` feldweise — **als Verhaltensänderung deklariert** *(ergänzt)*

Verifiziert: neun `ersteMit`-Zeilen (216-224), `menstrualFlow` ist keine davon; der Wert überlebt nur über den `...leit`-Spread. Apple Health steht in `DEFAULT_SOURCE_PRIORITY` an 6. Stelle. Produktionslage: **Garmin 296 Zeilen gegen Apple Health 5** — bei jedem Athleten mit Garmin verschwindet der Zykluswert lautlos.

Aufnahme in `HealthFeld`, `GesundheitsZeile`, `ersteMit`. **Nicht** in `VERGLEICHSFELDER` (kategorial, keine Z-Wert-Reihe).

**Zwei Ergänzungen aus der Prüfung:**
- **RF-16-Konflikt:** die Herkunft rendert den Quellennamen wörtlich in den Prompt (`lib/coach.ts:858`, `if (q?.abweichend) zusaetze.push(q.quelle)`). Für `menstrualFlow` darf dort **keine Gerätemarke** stehen (Dokument Abschnitt 3 und RF-16) — entweder gar keine Herkunft oder neutral ("aus einer zweiten Quelle"). Alle übrigen Felder bleiben unverändert, dort ist die Quellenangabe der bewusst gewählte Ehrlichkeitsmechanismus. Zusätzlich prüfen, ob die Panel-Beschriftung "Laut Apple Health" für Athletinnen angepasst gehört.
- **Deklaration:** das ist kein neutraler Bugfix. Für bestehende einwilligende Konten kann `signalZyklus` dadurch **neu feuern** und über die `energie`-Domäne direkt in die RED-S-Bewertung wirken. Vor dem Deploy einmal lesend nachsehen, wie viele Konten betroffen sind (heute: null, aber die Regel gilt weiter).

### 0.4 `lib/adminActions.ts`: Status `verzichtet` sperren
Verifiziert (141-146): `probeGarminAction` blockt nur `mutierend` und fehlenden Pfad. Die drei Katalog-Einträge (`garminCatalog.ts:1316/1330/1344`) **haben** Pfade — sie sind heute einen Admin-Klick entfernt, ohne Einwilligung. Offene RF-16-Verletzung.
**Präzisierung:** der Riegel setzt gegen den **Status**, nicht gegen eine Namensliste — dann ist ein künftiger `verzichtet`-Eintrag automatisch mitgeschützt.

### 0.5 `lib/coach.ts:1290` reparieren
`koerperZeile` liest `profile.birthDate`; `AthleteProfile` (`lib/repo.ts:81`) führt nur `birthYear` (`birthDate` existiert ausschliesslich im Patch-Typ, Zeile 242). Der lokale Param-Typ ist optional, deshalb schweigt TypeScript. Folge: "Geburtsjahr fehlt" bei **jedem** Athleten; RF-15 hinge an einem toten Wert.

**Zwei Ergänzungen:**
- `koerperZeile` den **echten `AthleteProfile`-Typ** nehmen lassen statt eines eigenen Struktur-Typs — sonst kehrt dieselbe stille Abweichung beim nächsten Feld zurück.
- Der Fix ändert den gecachten Prefix jedes Athleten **einmalig** (Cache-Neuschrift, kein Dauerposten). Gehört erwähnt, weil dieser Plan Cache-Kosten sonst ausweist.

### 0.6 `ART9_FELDER` als eine Liste
In `db/schema.ts`, gelesen von `setzeZyklusEinwilligung` (`lib/repo.ts:1302-1321`) **und** vom Guard-Test. Heute löscht der Widerruf genau ein Feld.

### 0.7 RF-Dokument ins Repo
`web/docs/TRAININGSWISSENSCHAFT-ATHLETINNEN.md`, über `consult_framework` erreichbar. Achtung: Abschnittsnummern kollidieren mit dem Hauptdokument (beide haben 0, 6, 8); `lib/frameworkDoc.ts` schneidet hart auf `^## <n>.` → zweites Modul oder `dokument`-Parameter.

**Verifikation Phase 0**
- Merge-Test: Garmin-Zeile ohne Fluss + Apple-Zeile `stark` → `stark`; **Gegenprobe rot vor dem Fix**.
- Herkunft-Test: bei abweichender Quelle steht **keine Gerätemarke** im gerenderten Kontext.
- Guard: nach `setzeZyklusEinwilligung(false)` ist jedes Feld aus `ART9_FELDER` null (Liste aus dem Schema gelesen).
- `probeGarminAction` mit `verzichtet`-id: abgelehnt, ohne Netzaufruf.
- Kontext: bei gesetztem `birthYear` steht das Alter in `koerperZeile`.
- `npm test`, `tsc --noEmit`, `npm run lint`, `next build`.

---

## Phase 1 — Zielgruppe erkennbar machen und erfassen *(die einzige Phase mit heutigem Wert)*

**Migration** (additiv, nullable, kein Default — ZUERST gegen Produktion):
- `athlete_profiles.contraception` — `keine | kombiniert | gestagen | spirale_hormonell | spirale_kupfer`
- `athlete_profiles.menopause_status` — `keine | perimenopause | postmenopause`, HRT-Status als eigenes Feld
- `athlete_profiles.zyklus_bekannte_ursache` — **neu aus der Prüfung** (siehe unten)
- `athlete_profiles.koerperkomposition_geklaert_am` — E4
- `health_metrics.cycle_symptom_score` — integer 1-5
- `health_metrics.cycle_event` — `beginn | ovulation_bestaetigt`

**`zyklus_bekannte_ursache` — Begründung.** RF-08(a) nennt **zwei** Ausschlüsse: *"ohne bekannte Ursache (Schwangerschaft, Verhütungstyp)"*. Der Entwurf prüfte nur den Verhütungstyp. Eine schwangere Athletin hätte >45 Tage ohne Menstruation und keinen Verhütungstyp — und bekäme den Verdachtsweg samt Progressionspause und Abklärungsaufforderung. Genau die Situation, in der eine unbegründete Energiemangel-Vermutung am meisten Schaden anrichtet.
Umsetzung als **generisches, von der Athletin selbst setzbares Feld** (Kurzliste + Freitext), das Ast (a) stumm schaltet. Deckt Schwangerschaft, Stillzeit, PCOS und medizinische Behandlung ab, **ohne dass die App nach einem davon fragt** — RF-16-konform.

**Warum `cycle_event` und nicht Ableitung:** Abschnitt 2 verlangt jede kalenderbasierte Phase als *Schätzung* und Ovulation nur bei LH-Test oder Temperatursprung als *bestätigt*. Aus einem kategorialen Tageswert ist der erste Blutungstag bei Erfassungslücken (dem Normalfall) nicht zuverlässig ableitbar.
**Teil-Zurückweisung:** die Prüfung merkt an, wir erfassten die Ovulations-*Bestätigung* ohne die Basaltemperatur, aus der sie stammt. Das ist kein Widerspruch — die Athletin misst selbst und meldet das Ergebnis; wir speichern die Bestätigung, nicht die Messreihe. Ein Temperaturfeld kommt **nicht** in diese Phase. Übernommen wird die Benennung: siehe RF-08(c) in Phase 5.

**Ausserdem gebaut:**
- Gemeinsame `istAthletin(sex)`-Normalisierung, aus `lib/tdee.ts:221-223` extrahiert; `sex`-Feld auf `/profil`; korrigierter Registrierungstext; freiwillige Onboarding-Frage (E3).
- `log_health_metric` um `menstrualFlow`, `cycleEvent`, `cycleSymptomScore` — **mit Einwilligungsprüfung im Werkzeug**. Bewusst Felder an einem bestehenden Werkzeug: 28 Werkzeuge gehen bei jeder Nachricht mit, Faustregel 30-50 (`lib/coachTools.ts:169-173`).
- `update_athlete_settings` um `contraception`, `menopauseStatus`, `zyklusBekannteUrsache`, `koerperkompositionGeklaertAm`.
- Grenzen in `lib/healthLimits.ts` (Symptom 1-5 — Skalentreue, nicht Plausibilität), Aufnahme in `healthMerge` an allen vier Stellen, Aufnahme in `ART9_FELDER`.
- Einwilligungs-Kasten auf `/profil` deckt Zyklus **und** Verhütung **und** Menopause. `brauchtAnbieterPinning` bleibt an derselben Spalte — die neuen Felder erben den Art.-9-Transportschutz.

**Der Chat ist die tragende Quelle, nicht der Zusatz** *(ergänzt)*. Es gibt zwei Ingest-Wege, und nur der kostenpflichtige kann Zyklusdaten: der GET-/Kurzbefehl-Pfad (kostenlos, DEPLOYMENT §11) kennt kein `menstrualFlow`; nur `verarbeiteAppPayload` parst es (`lib/appleHealthPayload.ts:468`, Health Auto Export, 24.99 $ einmalig). **Wer die App nicht hat, erfasst ausschliesslich über den Chat.** Das ist die Begründung, warum manuelle Erfassung Priorität vor jeder Anbieter-Anbindung hat.

**Kosten, die dazugehören:** ab Einwilligung laufen **alle** Modellaufrufe dieser Athletin auf einem Anbieter ohne Ausweichen (`allow_fallbacks: false`), gemessen 3/5 statt 5/5. Betrifft auch Morgengruss (ein Zeitfenster pro Tag), Post-Workout und Plan-Erstellung. Bei ausbleibenden Nachrichten gehört `cycle_consent_at` zu den ersten Verdächtigen.

**Verifikation:** Schreibpfade gegen die echte lokale DB über die tatsächlichen Werkzeug-Pfade; Widerruf leert alle neuen Felder; Schreibversuch ohne Einwilligung wird **abgelehnt mit Rückfrage** (Muster `healthLogTool.ts:90-94`), nicht still verworfen; unplausible Werte abgelehnt; **Regression: ein Athlet ohne jedes neue Feld verhält sich byte-identisch**, inkl. TDEE. Browser: `/profil` in vier Zuständen, Registrierung mit und ohne Angabe.

---

## Phase 2 — RF-01.3 und RF-01.4: kein Downgrade aus HRV/RHR allein, plus Sprachregeln

### 2.1 Die Bedingung wird **an der Quelle** gesetzt, nicht zweimal am Verbraucher *(korrigiert)*

Der Entwurf wollte `lib/gating.ts` und `lib/overload.ts` getrennt anfassen. Selbst nachgelesen: beide lesen dieselbe Variable.
```
overload.ts:214   active: hrvLow                      → Signal
overload.ts:306   flagAktiv = ... || (hrvLow && rhrHigh)
overload.ts:298   recoveryCriteria = [hrvLow, rhrHigh, ...]
coach.ts:1986     hrvZweiTageTief = signals.find(s => s.key === "hrv")?.active
gating.ts:324     e.hrvZweiTageTief && e.typ === "hit"
```
Zwei getrennte Eingriffe können auseinanderlaufen — dann liest der Athlet "HRV stark unter der Norm", während das Gate nichts tut, oder umgekehrt.

**Umsetzung:** neues Feld `bestaetigt` am `OverloadSignal` (Vorgabe = `active`). **Verdikt (`flagAktiv`, `recoveryCriteria`) und Gate lesen `bestaetigt`**, die Anzeige liest weiter `active` und der Detailtext nennt den Vorbehalt. Damit erben Signaltext, Verdikt und Gate dieselbe Entscheidung, und die Stelle ist typgeprüft statt an drei Orten wiederholt.

### 2.2 `beobachten` fällt mit unter die Regel *(Entscheidung getroffen statt stillschweigend)*

`recoveryCriteria >= 1` ergibt `level = "beobachten"` — eine Athletin ohne Tracking liefe in jeder Lutealphase aus `hrvLow` allein dorthin. Weil 2.1 an der Quelle ansetzt, ist das ohne Zusatzaufwand mit erledigt: `bestaetigt` speist auch `recoveryCriteria`. Ausdrücklich festgehalten, statt es der Auslegung zu überlassen.

### 2.3 Kennzeichnung "erhöhte Streuung" *(ergänzt)*
RF-01.3 hat zwei Bestandteile; der zweite lautet *"die Engine kennzeichnet aber intern, dass die Baseline eine erhöhte Streuung hat"*. Umsetzung als Flag am Baseline-Ergebnis (`streuungErhoeht`) plus eine Kontextzeile. Eine **Schwellenaufweitung folgt daraus bewusst nicht** — die Schwellen (1.5 SD, 5 bpm) bleiben, weil die eigentliche Korrektur die phasengetrennte Baseline ist.

### 2.4 Sprachregeln — **zwei**, nicht eine *(kritische Ergänzung)*

In den gemeinsamen System-Block (`coachSystemBlocks`, `lib/coach.ts:365-401`), nicht in den Suffix (dort pro Kanal ungecacht):

1. **RF-01.4:** ein lutealer HRV-Abfall wird nicht als Übermüdung kommuniziert.
2. **Cycle-Syncing-Verbot — neu.** Der Plan legt die geschätzte Phase (inkl. "Ovulation") in Kontext und Morgenbericht, hatte aber **keine Regel, die phasenbasierte Trainingsempfehlungen untersagt**. Ein Modell, das "Phase: Lutealphase" liest, formuliert ohne Gegenregel früher oder später "dann legen wir die harte Einheit lieber in die Follikelphase" — genau der Impuls, den die Auftragskopfzeile ausdrücklich benennt. Der Schema-Kommentar in `db/schema.ts:1416-1421` geht **nicht** in den Prompt.
   Wortlaut sinngemäss: *die Phase ist Kontext für Monitoring, Hitze und Ernährung; Trainingsinhalt, Reihenfolge und Intensität werden NIE nach ihr verändert. Tagesanpassungen laufen ausschliesslich über Symptom-Score und die bestehende Downgrade-Logik.*

Dazu der Signal-Detailtext (`overload.ts:205-215`) und der Alarmtext (`lib/alerts.ts:159-190`) — der Alarm geht ungefragt raus.

**Auslegung (unverändert):** die Zweitsignal-Pflicht gilt, **solange keine belastbare phasenspezifische Baseline vorliegt** — unabhängig vom Grund. Das schliesst die Lücke "Tracking aktiv, Historie zu dünn" in die vorsichtige Richtung. Nur für `sex = w`; `sex = null` ändert nichts.

**Verifikation:** Gate-Matrix als reine Funktion — Mann mit HRV zwei Tage tief: unverändert `eine-stufe-runter`; Athletin ohne Zweitsignal: kein Downgrade **und kein `beobachten`**; Athletin mit Schlaf/Stress/RPE: wie bisher; `sex = null`: wie ein Mann. Wortlaut-Tests, dass **beide** Sprachregeln im gemeinsamen Block stehen.

---

## Phase 3 — Zufuhr-Signal schliessen, dann RF-08 Ast (a) *(vorgezogen wegen E1)*

**Reihenfolge ist zwingend.** `lib/coach.ts:2219-2222` übergibt `tage: []` mit der Notiz, das sei "ein eigener Schritt". Solange das steht, ist die Domäne `energie` faktisch blind, und E1 würde den letzten unabhängigen Beleg entfernen.

**Gebaut:**
1. `signalZufuhr` mit echten Tagen verdrahten (Mahlzeiten-Aggregation liegt vor: `lib/mahlzeitenBilanz.ts`, `nutritionStore`).
2. **RF-08 Ast (a):** ausbleibende Menstruation > `ZYKLUS_AUSBLEIBEND_TAGE` (45, E2) **mit doppelter Ausschlussprüfung** — Verhütungstyp UND `zyklus_bekannte_ursache`.
3. **Verdachtsweg nach E1:** Ast (a) setzt `progressionPausiert` und `fachverweis` direkt; `level` bleibt an der bestehenden Regel.
4. `ZYKLUS_WIEDERHOLT_TAGE` als eigene Konstante (E2).
5. **Progressionssperre wirksam machen:** sie greift heute nur bei der vollen Neuplanung (`phasePlan.ts:230`, Prompt-Regel). `lib/planRoll.ts` kennt weder das RED-S-Urteil noch die Sperre — der tägliche Rollplan steigert weiter. Und der Kommentar `reds.ts:232` verweist auf `pruefeProgressionspause`, eine Funktion, die es im ganzen Repo nicht gibt.

**Verifikation:** `tests/reds.test.mjs` erweitern — Ast (a) allein setzt Progressionspause und Fachverweis, hebt `level` aber **nicht** auf `verdacht`; Ausschluss mit jedem Verhütungstyp und mit gesetzter `bekannte_ursache`; Zufuhr-Signal liefert für einen realen Mahlzeitentag ein beurteilbares Ergebnis; Regression: Mann und Athletin ohne Tracking unverändert.

**Zur `kontextReds`-Zusicherung — mein Entwurfsbefund war falsch** *(zurückgenommen)*. Selbst nachgelesen (`reds.ts:766`): `signalZyklus` wird **nur bei vorhandenen Zyklusdaten** angehängt, mit ausführlicher Begründung (755-765). Der Test läuft grün (9/9 mit `--import ./tests/register.mjs`; ein Lauf ohne den Alias-Hook scheitert an `lib/pricing` — ein Runner-Artefakt, kein Testfehler).
**Korrektur:** die Zusicherung "von 4 Signalen" **bleibt** und bekommt einen zweiten Fall dazu — mit Zyklusdaten muss dort "von 5" stehen. Beide Richtungen der bewussten Entwurfsentscheidung geprüft, statt eine Prüfung aufzugeben. **Regel für den Rest des Plans:** Testbehauptungen nur mit dem Projekt-Runner belegen.

---

## Phase 4 — Phasenmodell und phasengetrennte Baselines (RF-01.1+2) — **TOR**

> **Torbedingung:** mindestens eine Athletin mit `sex = w`, gesetzter Einwilligung und ≥3 abgeschlossenen erfassten Zyklen. Bis dahin nicht bauen — die Phase fasst fünf bis **sechs** Rechenmodule an und hat null Zielgruppe.

**Neues Modul `lib/menstruationszyklus.ts`** — rein, ohne Importe (Vorbild `lib/restingHrMethod.ts`).

**Namenskollision, hart:** `Zyklusphase` bedeutet in `lib/gating.ts:124` bereits den **Makrozyklus** (`"aufbau" | "taper"`); `lib/zyklus.ts` ist die 3:1-Periodisierung. Der neue Typ heisst `MenstruationsPhase`. Eine Verwechslung träfe die Downgrade-Logik und wäre zur Laufzeit unsichtbar (beide Werte sind gültige Strings).

**Vier Phasen für die Anzeige, zwei Gruppen für die Rechnung.** Gerechnet gegen niedriges Progesteron (Menstruation + Follikel + Ovulation) und hohes Progesteron (Luteal) — die einzige Trennung mit Evidenz, und die einzige, die bei bereits doppelt ausgedünnter Reihe (Quellenwechsel-Schutz, Ruhepuls-Methode) genug Tage lässt. **Die Begründung gehört in den Modulkopf**, damit eine spätere Session sie nicht als Vereinfachung liest und in vier Gruppen teilt.
Die Grössenordnungen aus dem Dokument (HRV 3-9 %, RHR ~3 %) werden **nicht** hartkodiert — nur die Richtung ist Evidenzgrad A.

**Varianten (Abschnitt 8/9):** kombinierte Verhütung `aktiv`/`pause`; Gestagen-only und Hormonspirale **immer `unbekannt`** (harte Regel, kein Rückfall); Kupferspirale natürlich; Peri-/Postmenopause ohne Phasentrennung (E8: **Status**, nicht Alter), Adaptionsfenster 6-8 Wochen; ohne Marker `unbekannt` als vollwertiger dritter Zustand — es gibt **keinen ableitbaren Backfill**.

### 4.1 Sechs Rechenstellen, nicht fünf — `state.ts` fehlte *(kritische Ergänzung)*

`lib/engines/state.ts` kam im Entwurf nicht vor, ist aber einer von vier `detectOverload`-Aufrufern und speist sechs Verbraucher (`briefing.ts:357`, `chatbot.ts:81`, `healthAlert.ts:97`, `proactive.ts:294`, `sync.ts:1114`, `/admin`). Selbst nachgelesen: die Datei baut **vier explizite Feld-Literale** (`computeReadiness`, `detectOverload`, `flagWochenRueckblick`, `detectHealthAlerts`). Ein neues optionales Feld wird dort nicht mitgegeben, TypeScript schweigt — die Data Engine rechnete gemischt, während `coach.ts:1945` phasengetrennt rechnet. **Zwei Überlastungsurteile aus denselben Daten**: exakt die Fehlerklasse vom 03.08. (Trainingsbereitschaft 8/100).

**Umsetzung:** die Phase **nicht** als optionales Zusatzfeld führen, sondern `OverloadDay`/`AlertDay`/`ReadinessDay` so erweitern, dass das Feld **Pflicht** ist. Dann bricht der Typecheck an jeder vergessenen Stelle, statt still auf den alten Pfad zu fallen.

Betroffene Stellen namentlich: `lib/overload.ts:137-165`, `lib/analyticsReadiness.ts:323-354`, `lib/readiness.ts:109-125`, `lib/alerts.ts:118-190`, `lib/briefing.ts:132-202`, **`lib/engines/state.ts:145/149/172` + `flagWochenRueckblick`**, plus `overload.ts:400/478`.

### 4.2 Untergrenzen — pro Modul, nicht global *(korrigiert)*

Die drei Module führen heute **drei verschiedene** Mindestmengen: `readiness.ts:52` = 3, `analyticsReadiness.ts:152` = 7, `overload.ts` **keine** für HRV (einziger Schutz `hrvBase.std > 0`).

**Festhalten:** die neue Untergrenze (E6: 10 Tage je Gruppe, 3 Zyklen, Streuungs-Untergrenze, n-1) gilt **ausschliesslich für den phasengeteilten Zweig**. Die bestehenden Konstanten bleiben unverändert und steuern den gemischten Rückfall. Je Modul ein Test, dass die alte Zahl für den ungeteilten Pfad noch gilt.

### 4.3 Datenfenster und Rückwirkung
RF-01 verlangt 84-180 Tage; `HEALTH_CONTEXT_DAYS = 60`, `days` in `getHealthMetrics` ist eine **Zeilen**-Grenze (`days × Quellen`). Global erhöhen trifft 13 Aufrufer → **eigener, breiterer Ladepfad nur für die Baseline-Rechnung**.
Die Phasenzuordnung ist **datumsgebunden** — nie "die heutige Phase auf alle Tage". `/analytics` rechnet je Vergangenheitstag neu (`healthDays.slice(i)`), `flagWochenRueckblick` zwei Vorwochen.

### 4.4 Sichtbarer Zustand statt stillem Rückfall *(ergänzt)*
Meldet die Athletin den Zyklusbeginn nicht, fällt ein ganzer Zyklus in `unbekannt`, und "3 abgeschlossene Zyklen" kann trotz monatelanger Erfassung dauerhaft unerfüllt bleiben. Das gehört in den Kontext: *"Phase seit X Tagen unbekannt — Zyklusbeginn nicht gemeldet"*.

**Verifikation — zwei Achsen, nicht eine** *(kritische Korrektur)*.
Der Entwurf prüfte durchgehend nur "ohne Merkmal unverändert". Dieser Fall nimmt in **jedem** denkbaren Entwurf den unveränderten Rückfallpfad — die Divergenz entsteht ausschliesslich bei einer Athletin **mit** Tracking und **zwischen zwei Codepfaden**. Die Matrix wäre grün, während der Fehler in neuer Form zurück ist. Klassiker "die Diagnose misst das Falsche".

- **Achse A (Regression):** Athlet ohne Tracking an allen sechs Stellen byte-identisch. Referenztests, die den Ist-Zustand festhalten, **vor** der Änderung — diese Module haben heute keine dedizierte Testdatei.
- **Achse B (Gleichheit) — ohne sie ist Phase 4 nicht abnehmbar:** für eine Athletin mit vollständigem Tracking Überlastungsurteil, Tagesform und Alarmliste aus `loadAthleteState` gegen dieselben Grössen aus `buildAthleteContext` stellen und **Gleichheit verlangen**.
- Modul-Tests ohne DB: Zyklus mit/ohne Marker, Erfassungslücken, 45-Tage-Zyklus, alle fünf Verhütungstypen, Menopause, `unbekannt`, rückwirkend nachgetragene Marker.

**Bewusst nicht:** keine Phasenschätzung ohne Marker; kein Populationswert; keine gespeicherten Baselines (veralten mit jedem nachgetragenen Marker — Falle `mesocycle_week`).

---

## Phase 5 — RF-02, RF-06, RF-07 und RF-08 (b)(c)

### RF-02 — Symptom-Score, gestuft nach E7
Hebel liegt fertig: `stressWirkung` (`gating.ts:253-278`) staffelt genau wie RF-02 verlangt (Z1/Z2 kaum, HIT stark). Vierte Wirkung in dieselbe Faltung (`staerkere`, Zeile 375).

**Skalenfalle:** Stress ist 1-10, RF-02 ist 1-5. Ungewandelt entspräche eine 5 (maximale Symptomlast) der Stufe 4-6, also der **schwächsten** Wirkung. → eigene ausgeschriebene 1-5-Matrix, **keine** Umrechnung (die erfände Zwischenstufen).

**E7-Gate:** die Faltung wird erst wirksam bei ≥10 erfassten Tagen in 14. Darunter: erfassen, rendern, im Morgenbericht als fehlend ausweisen — aber nicht ins Gate.

**Zwei Nebenwirkungen:** `staerkere` gibt bei gleichem Rang das **erste** Argument zurück — die Reihenfolge entscheidet, welcher Grund angezeigt wird (`tests/coachStilAnsatz.test.mjs`, `tests/taperPhase.test.mjs` prüfen solche Ausgaben). Und der Score kommt **nicht** in `detectOverload`s `recoveryCriteria`: dort genügt ein Kriterium für `beobachten`, was an Symptomtagen dauerhaft feuern und die Stufe entwerten würde. RF-02 sagt ausdrücklich "keine neue Downgrade-Mechanik".

### RF-06 — vollständig, nicht nur die Markierung *(korrigiert)*
Die Regel hat **drei** Teile; der Entwurf baute einen. Der wichtigste fehlte: ein Test an einem Symptomtag setzt Schwellenwerte, und die steuern anschliessend jede Zonenvorgabe — eine Markierung im jsonb ändert daran nichts.

1. **Auslöser explizit:** Symptom-Score ≥ 4.
2. **Markierung:** `performanceSettings.__test` mit Datum, Protokoll, Vorbehalt (Vorbild `__garmin`, `db/schema.ts:778-785`) — **keine Migration** (jsonb).
3. **Zonensperre:** solange ein Test den Vorbehalt trägt und kein Wiederholungstest vorliegt, wird der Wert als **vorläufig** geführt und überschreibt die bestehenden Schwellen **nicht dauerhaft**. Hook existiert dort, wo `uebernehmeSchwellenwerte` manuell gesetzte Werte respektiert.
4. **Retest-Angebot** im 7-10-Tage-Fenster.

`testsGesperrt` (`lib/mx.ts:186-198`, ausgewertet `framework.ts:553-556`) wird **nicht** ausgelöst — RF-06 relativiert, es setzt nicht aus.

### RF-07 — Morgenbericht
Anker: `rohwerteZeilen` (exportiert, `tests/rohwerte.test.mjs`) plus das `[zahlen]`-Array (`briefing.ts:371-453`). Regeln rechnen, das Modell formuliert. Kennzeichnung "geschätzt/bestätigt" nach dem Vorbild `<achtung_schlafwert>` (`wake.ts:459`, eingesetzt `briefing.ts:484`) — **vor** der Anweisung, nicht als Fussnote.

**Die Phase wird EINMAL gerechnet** *(korrigiert)*. Der Entwurf verbot in derselben Phase eine zweite Gate-Rechnung in `briefing.ts` und schlug eine zweite **Phasen**-Rechnung dort vor — bei unterschiedlichen Fenstern (`rohwerteZeilen` 30 Tage gegen Baseline 84-180) könnten beide am Zyklusrand um einen Tag auseinanderliegen, und der Athlet läse im Morgengruss eine andere Phase als im Chat. → Phase in `loadAthleteState` rechnen und an Briefing **und** Kontext durchreichen. Genau das Muster, das `tests/briefingGate.test.mjs` für den Gate erzwingt.

**Ein-Tipp, ehrlich:** Antwort-Chips (`[[antworten: …]]`, `lib/chatMarker.ts`) werden **nur im Web** als Knöpfe gerendert; im Messenger schreibt `strippeMarker` sie als Text aus, `reply_markup`/`inline_keyboard` kommen im Repo nicht vor. In Telegram ist es eine getippte Zahl. Echtes Ein-Tipp bräuchte Telegram-Tastatur plus Callback-Route — eigenes Vorhaben.
Dazu: Punkt 6 der Morgengruss-Anleitung warnt vor einer "Pflichtfrage jeden Morgen" — die Symptomfrage braucht dort eine **ausdrückliche Ausnahme**, sonst widerspricht der Prompt sich selbst.

**Kostenriegel:** der Tag ist verbraucht, sobald der Modellaufruf bezahlt ist (`briefing.ts:588-590`). Eine Symptom-Rückfrage darf **nie** einen zweiten proaktiven Aufruf am selben Tag auslösen — die Antwort läuft über den normalen Chat-Pfad (Muster `healthAlert.ts:207-219`, `sync.ts:1352-1362`).

### RF-08 (b) und (c)
- **(b)** Zykluslängen wiederholt > 35 Tage — braucht die Zyklus-**Gruppierung** aus Phase 4.
- **(c)** Wegfall der lutealen Verschiebung — setzt Phase 4 zwingend voraus. **Ausdrücklich benannt:** wir prüfen (c) nur über **HRV und Ruhepuls**, nicht über die Basaltemperatur (kein Feld). Das Dokument lässt das mit seiner Oder-Aufzählung zu; die Einschränkung steht im Code-Kommentar, damit die nächste Session (c) nicht als vollständig liest.
- Beide setzen nach E1 `progressionPausiert` und `fachverweis`.

### Cache-Zuordnung
| Wert | Ort |
|---|---|
| Verhütung, Menopause, Alter, Geschlecht | `koerperZeile`, **gecachter Prefix** |
| Geschätzte Phase, Zyklustag, Konfidenz | **flüchtig** (`jetztBlock`), ~25 Tokens |
| Symptom-Score | **flüchtig, zwingend** — der Coach setzt ihn im laufenden Gespräch |

`stressScore` erbt diesen Bruch heute schon (`coach.ts:1978`, `:2286` → Prefix); beim Symptom-Score wiegt er schwerer, weil RF-07 tägliche Abfrage verlangt. Gemessene Grössenordnung für denselben Fehler bei Mahlzeiten: 0.034 statt 0.002 Dollar für die nächste Nachricht.

**`jetztBlock` hat neun positionale Parameter** *(ergänzt)* — vier Aufrufer (`chatbot.ts:297`, `coach.ts:2802`, `app/api/coach/route.ts:376`, **`app/api/internal/measure/route.ts:76`**). Ein zehnter optionaler Parameter ist dieselbe Silent-undefined-Falle wie bei `state.ts`, und `measure` ist ausgerechnet die Route, mit der diese Phase ihre Cache-Sauberkeit **belegen** will — vergisst man sie, misst das Prüfwerkzeug einen Kontext, den kein Athlet bekommt (in diesem Projekt schon einmal passiert: `measure` mass nur den Prefix und "bewies" damit, dass Schritte fehlen).
→ Die neuen Werte **nicht** positional anhängen, sondern die Zusatzargumente in ein **benanntes Optionsobjekt** überführen; ein Aufrufer, der es weglässt, ist im Diff sichtbar. Plus Test, dass der in `measure` gebaute Block mit dem aus `app/api/coach/route.ts` übereinstimmt.

**Verifikation:** Gate-Matrix über alle Session-Typen × Symptomstufen 1-5, inkl. Regression `symptom = null` byte-identisch; Kontext-Test über `/api/internal/measure?roh=1`, dass Phase und Symptom **flüchtig** stehen und der Prefix bei wechselndem Score byte-identisch bleibt; Morgengruss-Lauf mit abgefangenem Netz (Phase im `[zahlen]`-Block, Vorbehalt vor der Anweisung, **genau ein** Modellaufruf); RF-06: ein Test mit Vorbehalt ändert `performanceSettings` **nicht** dauerhaft; `tests/proaktivParitaet.test.mjs` bleibt grün.

**Bewusst nicht:** kein neues Werkzeug in `PROAKTIV_WERKZEUGE` (nur **eine** Runde — ein Symptom-Werkzeug verbrauchte sie, bevor `edit_planned_workouts` eine Überlastungsmassnahme ausführen kann); keine Telegram-Tastatur; keine zweite Gate-Rechnung in `briefing.ts`.

---

## Phase 6 — RF-09 (reduziert), RF-10, RF-11, RF-12

**RF-10 — Turnus nach Sportart, am KPI-Zyklus** *(korrigiert)*. Der Entwurf setzte `dedupKey = '2026-H1'`, also halbjährlich für alle. Das Dokument unterscheidet: *"einmal jährlich, bei Ausdauerfokus halbjährlich … als Vorschlag im Rahmen des KPI-Zyklus (3.2)"*. Für eine MX- oder Fussball-Athletin ist doppelt so häufiges Drängen auf einen Arztbesuch nicht gedeckt.
→ `dedupKey` aus der Sportart ableiten (Jahres- bzw. Halbjahresschlüssel), Hinweis bevorzugt an den ohnehin fälligen Testtermin hängen (`zyklusLage`/Testbefehl) statt eine eigene Nachricht zu erzeugen. Mechanik: `sent_notifications` (Unique-Key `(userId, kind, dedupKey)`, atomare Reservierung vorhanden) — **keine Migration**.

**RF-09 (E5)** — derselbe Mechanismus mit 8-12-Wochen-Schlüssel, `kind = 'leafq'`. Bietet den Fragebogen im Chat **an**; Beantwortung als Gespräch, Ablage als Gedächtnis-Eintrag. **Kein Punktwert, keine klinische Einordnung** — das bleibt der benannte Rest von RF-09.

**RF-11** — zwei kleine Auslöser: die Blutungsstärke liegt gespeichert (`stark`), wird in `signalZyklus` aber nicht ausgewertet (leicht/mittel/stark gelten identisch als Anwesenheit); und `erkenneFlaschenhals` (`lib/execution.ts:336-360`) ist fertig, nennt im Ausgabetext aber nur Schlaf und Ernährung. Eisen kommt als dritte Ursache dazu — **vor** einer Planänderung.

**Der Prompt-Konflikt, zwingend zu lösen:** `SUPPLEMENT_GRENZE` (`lib/nutritionRules.ts:67-68`) geht **wörtlich** in den System-Prompt und verbietet dort jede Eisen-Aussage. Ohne Änderung enthielte derselbe Prompt beide Anweisungen. Trennlinie: **Messung empfehlen erlaubt, Dosierung verboten.**
**Ergänzt aus der Prüfung:** das pauschale "kein Grenzwert für Ferritin" ging über das Dokument hinaus und liess RF-11s Höhentrainings-Absatz ersatzlos fallen (*"Ferritin sollte vor Höhenlagern ausreichend sein, Review-Empfehlung ≥40 µg/L"*). Aufhänger existiert: `races.vorbereitung` / `vorbereitungsLage`. Einen Referenzwert **als Begründung für eine ärztliche Messung** zu nennen ist keine Diagnose — die Grenze verläuft bei der Dosierung.

**RF-12 (E4)** — Gewichtsanzeige ausblenden (Dashboard, `WeightNutritionPanel`, `GarminPanel`, `gewichtsZeile`), Verarbeitung unangetastet, Ausstieg über `koerperkomposition_geklaert_am`. `/analytics` lädt das RED-S-Urteil heute gar nicht (es entsteht nur in `buildAthleteContext`) — es braucht dort einen eigenen Aufruf.

**Verifikation:** `tests/reds.test.mjs` erweitern; Ausschlussprüfung je Verhütungstyp; Regression Mann/Athletin ohne Tracking; RF-12 in beide Richtungen (ausgeblendet, nach Klärung wieder sichtbar, TDEE durchgehend unverändert).

### Was gebaut wurde

**RF-11** (`lib/eisen.ts`, im Kontext als eigener Block): drei Auslöser — zwei als `stark` erfasste Blutungstage in 90 Tagen, Stagnation trotz Adhärenz, und ein Höhenlager in 28-84 Tagen. Die Stagnations-Bedingung ist mit `erkenneFlaschenhals` **geteilt** (`stagniertTrotzAdhaerenz`, aus `lib/execution.ts` exportiert) statt nachgebaut: zweimal dieselbe Schwelle im Code hätte auseinanderlaufen und der Athletin zwei widersprechende Aussagen über dieselbe Datenlage geliefert.
Der Höhen-Anker ist ein **eigener** — der nächste Termin mit `vorbereitung = "hoehe"`, nicht der Taper-Anker. Dieselbe Verwechslung hat beim Streckenprofil schon einmal den falschen Block erzeugt.

**RF-09 und RF-10** (`lib/screeningAngebote.ts`, proaktiv über `sent_notifications`): LEAF-Q im 10-Wochen-Takt ab Woche 2, Eisen an der Testwoche mit Jahres- bzw. Halbjahresschlüssel je nach Ausdauerfokus (Zweitsportarten zählen mit). Beide **ohne Modellaufruf** — die Texte stehen inhaltlich fest, und ein Modellaufruf bräuchte für zwei Sätze den vollen Athletenkontext. Höchstens ein Angebot pro Lauf, und keines, wenn in diesem Lauf schon eine Nachricht rausging.

**Der Prompt-Konflikt ist gelöst, wie geplant:** `SUPPLEMENT_GRENZE` verbietet jetzt "KEIN Praeparat und KEINE Dosis" statt "KEINE Empfehlung" und erlaubt die Messung ausdrücklich. Das deckt sich mit der Selbstbeschränkung des Dokuments (Zeile 234: *"Es nennt keine Eisendosierung – nur die Empfehlung zur Messung"*).

### Drei Entscheidungen, die vom Entwurf abweichen

**1. Die `redsVerdacht`-Unterdrückung des LEAF-Q ist gestrichen.** Sie stand nicht im Dokument, sondern war meine Ergänzung ("wer im Verdachtsweg steht, braucht keinen Fragebogen mehr"). Fachlich ist sie falsch herum — der LEAF-Q **ist** das Screening-Instrument für genau diese Lage (6.1). Technisch wäre sie teuer: der Verdacht ist nirgends gespeichert, er entsteht in `screenEnergieverfuegbarkeit` aus zwölf Eingaben. Ihn im proaktiven Lauf nachzubauen wäre eine zweite Auflösung derselben Beurteilung — genau das, was dieses Projekt nicht mehr tut.

**2. RF-12 ist verschoben, nicht übergangen.** Das Ausblenden selbst wäre in einer Stunde gebaut; der **Ausstieg** braucht `koerperkomposition_geklaert_am`, und das ist eine Migration. Im Baum liegt seit dieser Woche eine offene fremde Migration (`0081`) aus der Supabase-Sitzung — eine zweite daneben zu erzeugen riskiert eine Nummernkollision, und eine Ausblendung ohne Ausstieg wäre entweder dauerhaft oder verschwände unbemerkt wieder. RF-12 gehört damit ins Phase-1-Bündel.

**3. Ein Fehler in meiner eigenen Verdrahtung, gefunden beim Schreiben des Tests.** Der proaktive Lauf nahm blind `faellig[0]` und reservierte nur diesen. Fallen beide Angebote in dieselbe Woche, hätte die Reservierung des **ersten** das zweite mitblockiert, obwohl dessen eigener Turnusschlüssel offen ist — beim Eisen-Angebot heisst das Monate. Die Auswahl liegt jetzt als `waehleAngebot` neben der Regel und ist geprüft; die Reihenfolge ist nach **Seltenheit** sortiert (Eisen vor LEAF-Q), damit im Konflikt der seltenere Termin gewinnt.

### Ein benannter Folgepunkt — inzwischen halb erledigt

`BLUTUNG_FENSTER_TAGE` ist 90, `healthDays` reicht im Kontext aber nur 60 Tage zurück. Eine parallele Sitzung hat inzwischen `getZyklusTage` (90 Tage) und einen optionalen `zyklusTage`-Parameter an `buildAthleteContext` gebaut und **auch `pruefeEisen` schon darauf umgestellt** — sobald ein Aufrufer die längere Liste übergibt, gilt sie hier automatisch mit.
**Offen bleibt genau das:** `ladeKontextBausteine` hat weiterhin keinen einzigen Aufrufer (repo-weit geprüft). Bis das verdrahtet ist, sehen RF-08(a) *und* RF-11 unverändert 60 Tage. Die Richtung ist bei beiden die sichere — weniger erfasste Tage heisst seltener auslösen —, aber RF-08(a) urteilt gegen eine 90-Tage-Schwelle, die es damit nie erreichen kann.

### Verifikation (37 Prüfungen, alle grün)

`tests/eisen.test.mjs` (14), `tests/screeningAngebote.test.mjs` (18), `tests/eisenKontext.test.mjs` (4, gegen die echte lokale Datenbank über `buildAthleteContext` — denselben Weg wie der Chat), plus die Trennlinie im Prompt.
Schwerpunkt liegt auf dem **Nicht**-Auslösen: Regression Mann und `unbekannt` bei identischer Datenlage, ein einzelner starker Tag reicht nicht, Blutungen ausserhalb des Fensters zählen nicht, beide Ränder des Höhenfensters, kein Text nennt je eine Dosis. Ein Eisen-Hinweis ohne Anlass wäre eine unbelegte Unterstellung über ihren Körper — dieselbe Fehlerklasse wie die "du isst zu wenig"-Nachricht an jemanden, der das Foto-Feature nur nicht nutzt.

**Gegenprobe durchgeführt:** jeder der fünf Fixes einzeln neutralisiert, jedes Mal fielen **genau** die dafür gebauten Tests (Geschlechtssperre, Prioritätsreihenfolge, Auswahl-Schleife, präzisierte `SUPPLEMENT_GRENZE`, Verdrahtung in den Kontext). Ohne diesen Schritt wäre nicht belegt, dass die Wächter messen, was sie behaupten.

**Nicht verifizierbar (unverändert):** es gibt weiterhin keine Athletin in Produktion — vier Konten, `sex` = m/m/null/null, null Einwilligungen, null `menstrual_flow`-Zeilen. Alles hier Gebaute ist gegen Fixtures und die lokale Datenbank geprüft, nicht gegen einen echten Menschen.

---

## Audit gegen Plan und Wissenschaftsdokument (31.08.2026)

Auf die Frage "alles laut Plan und Wissenschaftsdokument gebaut?" — sechs Prüfer über sechs Dimensionen, jeder Befund danach von einem eigenen Skeptiker gegengelesen, der ihn widerlegen sollte. 12 Agenten, keine Ausfälle. **28 Rohbefunde, 25 hielten stand, 3 fielen.** Kein einziger kritischer.

Die ehrliche Antwort war **nein**: RF-09, RF-10 und RF-11 waren gebaut, aber an mehreren Stellen nicht so, wie die Dokumente es verlangen — und ein Teil der Abweichungen stammt aus derselben Arbeit, die sie einführte.

### Was daraufhin korrigiert wurde

**RF-01.3 galt im Chat und nicht in der Planung** (eigener Commit). `zweitsignalPflicht` war in `detectOverload` eingebaut und von den beiden Kontext-Aufrufern gesetzt — **vier** weitere Stellen bekamen ihn nicht, darunter `flagWochenRueckblick` (speist die NFOR-Eskalation) und `loadOverloadVerdict` (der Pfad, auf dem der Plan tatsächlich zurückgenommen wird). Ohne den Durchgriff entstand die Eskalation zum Fachverweis bei einer Athletin aus genau dem Muster, das RF-01 als *erwartbar* beschreibt.

**Der Höhen-Hinweis stand mitten im Lager.** `tageBisWettkampf` ist per Konstruktion immer ein Wettkampf; der Höhenblock beginnt laut 16.3 sieben Wochen davor. An 22 von 57 Fenstertagen sagte der Hinweis "steht an, jetzt bleibt noch Zeit", während die Athletin laut derselben Zeitschiene schon im Lager oder in der Re-Akklimatisation war. Der Vorlauf ist jetzt eine geteilte Konstante (`HOEHE_LAGER_AB_TAGE` in `lib/mx.ts`), und Einsteiger fallen raus — für sie kennt `vorbereitungsLage` gar keine Höhenphase.

**Das Check-in fragte nach dem Zyklus, ohne Einwilligung.** RF-16 führt in der Trigger-Spalte wörtlich *"Alle RF-Regeln"* und verlangt Opt-in nach Art. 9. Gegated war ausschliesslich das Geschlecht — und das ist seit der TDEE-Runde ein eigenes Feld für die Kalorienrechnung, das eine Athletin gesetzt haben kann, ohne je in Zyklustracking eingewilligt zu haben. Jetzt braucht der Check-in `cycleConsentAt`; der Eisen-Vorschlag bewusst nicht, Ferritin ist ein Blutwert.

**Der Anker von RF-10 war die Deload-Woche, nicht der Testtermin.** `zyklusLage().testwoche` rechnet über `ZYKLEN_BIS_DELOAD`; der KPI-Test aus 3.2 liegt seit der Entkopplung woanders. Gegen den echten Code gerechnet fielen die beiden bei einem Amateur in 13 Ankern nur **zweimal** zusammen — der Eröffnungssatz "diese Woche steht dein Leistungstest an" war fast immer falsch. Jetzt `testLage`.

**Der Turnus-Schlüssel kam aus dem Kalender.** Eine Testwoche über den Jahres- oder Halbjahreswechsel liess den Schlüssel mitten im Fälligkeitsfenster wechseln (zwei Nachrichten), und "halbjährlich" wurde zu "irgendwann in dieser Kalenderhälfte". Jetzt ein Intervall ab Mitgliedschaft.

**Die Menorrhagie-Schwelle war zu weit, nicht zu eng.** Sie zählte *Tage* und verlangte zwei — das hat eine ganz normale Periode. Die Regel hätte damit fast jede Athletin getroffen statt des Drittels, das Bruinvels et al. meinen. Jetzt zwei getrennte **Episoden**; dazu ein toleranter Vergleich des Fluss-Werts (er kommt aus drei verschiedenen Quellen, ein exakter Vergleich verwarf " Stark " lautlos).

**Der LEAF-Q heisst nicht mehr LEAF-Q.** Seine Items stehen in **keinem** der beiden Dokumente — eine Volltextsuche trifft nur Erwähnungen, `consult_framework` kann sie also nicht nachliefern, und sie hineinzukopieren ist eine Lizenzfrage. Die erste Fassung sagte der Athletin trotzdem "es gibt einen Fragebogen (LEAF-Q), magst du ihn durchgehen?" und wies den Coach an, ihn zu *führen* — was tatsächlich gefragt wurde, war damit freie Modellerfindung unter dem Namen eines validierten Instruments. Genau das, was dieses Projekt sonst vermeidet. Jetzt: ein **Check-in, angelehnt an den LEAF-Q**, mit den drei Domänen als feste Konstante, und die ausdrückliche Anweisung, keine standardisierten Items zu erfinden.

**Nachtruhe.** Der Screening-Block war der einzige proaktive Pfad ohne Zeittor — und traf die Nacht systematisch statt gelegentlich: der Turnus-Schlüssel wechselt zur Ortsmitternacht, und der erste Tick danach ist zwangsläufig "still geblieben". Ein Angebot ohne jede Dringlichkeit ging regelmässig gegen 00:0x raus.

**Die Prompt-Überschrift schaltete die eigene Anleitung ab.** *"Steht nichts davon im Kontext, ignorier den Abschnitt"* — eine Athletin, die einwilligt und noch keinen Wert erfasst hat, hätte damit ein Check-in angeboten bekommen, dessen Durchführungsanweisung der Coach überspringt. Die Überschrift trennt jetzt, welche Punkte an Zyklusdaten hängen und welche immer gelten.

### Was bewusst offen bleibt

- **Das lange Zyklus-Fenster ist erst bei 3 von 12 Kontext-Aufrufern verdrahtet.** Die Parallelsitzung hat `getZyklusTage` (150 Tage) gebaut und in Messenger und Morgennachricht eingehängt; den Web-Chat habe ich nachgezogen, weil er sonst ein anderes Urteil gefällt hätte als sein Telegram-Zwilling — dieselbe Asymmetrie, die dieses Projekt schon einmal Wochen gekostet hat. Die übrigen neun (Post-Workout, Alarm, Ernährung, Plan-Erstellung, Messroute) sehen weiterhin 60 Tage, und dort ist die 90-Tage-Schwelle von RF-08(a) unerreichbar. `tests/zyklusFensterParitaet.test.mjs` hält den Stand fest und verhindert, dass die Liste WÄCHST.
- **RF-08(a) ohne Ausschlussprüfung** (Schwangerschaft, zyklusunterdrückende Verhütung). Braucht die Felder aus Phase 1; solange sie fehlen, *fragt* der Coach nach der Ursache, statt sie anzunehmen — das war die bewusste Entscheidung aus Phase 3 und bleibt.
- **Der Widerruf löscht nur `health_metrics`.** Zyklusangaben, die der Coach nach dem Check-in in `memory_entries` festhält, sind nicht erfasst. Das ist eine echte Lücke und braucht eine Entscheidung darüber, *wie* solche Einträge erkennbar gemacht werden — nicht nur eine Zeile Code.
- **RF-12** unverändert verschoben, siehe oben.

---

## Phase 7 — RF-03, RF-04, RF-05, RF-13

**RF-03 — Namensfalle zuerst.** Zwei Temperaturstaffeln: `HITZE_AB_GRAD = 30` (Baustein 2) und `TRAINING_STUFEN` mit 25-Grad-Grenze (Baustein 3). RF-03 sagt "Hitze-Zuschlag", meint aber wörtlich die 25-Grad-Grenze — also **Baustein 3**.
**Und Baustein 2 ist in Produktion tot:** `tagesMaxTempC` hat repo-weit keinen Produzenten, `hitzeZuschlag` liefert immer null. Wer RF-03 nur dort umsetzt, baut eine Regel, die nie feuert — und die beim späteren Nachrüsten einer Datenquelle für **alle** gleichzeitig anspringt.
→ Absenkung in `TRAINING_STUFEN`, **nur** für die Athletin in geschätzter Lutealphase bzw. aktiver Phase kombinierter Verhütung. Natrium-Hinweis (`nutritionRules.ts:287-305`) in dieser Lage betont. Fallback bei fehlender Temperatur (hart 20 Grad) bleibt.

**RF-04.** "7-14 Tage" existiert im Code **nur als Prosa** in `vorbereitungsLage`; Pre-Cooling kommt nirgends vor. Der zyklusabhängige Teil ("Wettkampf nicht in die mittlere Lutealphase legen") ist im Datenmodell nicht abbildbar: Renntermin fix, Akklimatisierungsblock ohne eigenes Datum, kein Abreisedatum.
→ Umsetzbar: **14-Tage-Protokoll als vierter Vorbereitungstyp** und **Pre-Cooling im `taper`-Zweig**. Der Rest ist ein Hinweis an die Athletin, keine Engine-Regel. `vorbereitungsLage` ist eine reine Funktion — der Zyklusbezug kommt als **Parameter** hinein, nicht als Zugriff.

**RF-05 — vier Lücken, teuerste Regel im Verhältnis zum Nutzen.** Kein Start-Abschnitt (Vorgabe ist eine äquivalente Flach-Pace über die ganze Distanz); die Zielzeit wird exakt getroffen (`racePlan.ts:168-172`), ein gebremster Start braucht eine Entscheidung über die Differenz — und dieselbe Zeitachse trägt die Verpflegungszeitpunkte aus 13.5; "Hitze-Wettkampf" ist im Datenmodell **nicht bestimmbar** (kein Wetterfeld an `races`); 2-3 % sind bei 5:00 min/km 6-9 s/km, also **unter** der bestehenden Bandbreite ±10 s/km. Dazu: `lib/racePlan.ts` und `lib/gap.ts` haben **keinerlei** Testabdeckung.
→ Als **Formulierungsregel im Wettkampfplan-Text**, nicht als Eingriff in die Zeitachse.

**RF-13** — einzige Grad-C-Regel, bleibt als Heuristik erkennbar. Formulierungsvorgabe in der 5.9-Vorausschau, Auslöser `istBlockwoche` (`lib/zyklus.ts:378`). Achtung: die Tagesziele liefern **eine** Zahl, keine Spanne — "am oberen Ende der Spanne" braucht entweder eine Spanne oder eine reine Sprachregel.

**Verifikation:** `tests/hydration.test.mjs` schreibt die heutigen Grenzen fest (18/28/33 Grad; "28 Grad lösen gar nichts aus"). Die Absenkung darf diese Tests **nicht** rot machen — das ist der Beleg, dass sie athletinnenspezifisch verzweigt. Die Rehydrations-Zeile nach dem Training (`sync.ts:943-955`) nutzt dieselbe Staffel und darf nicht mitspringen.

---

## Phase 8 — RF-14 und RF-15 — **TOR**

> **Torbedingung:** mindestens eine Athletin mit `sex = w` in einer der betroffenen Sportarten (RF-14) bzw. ≥45 Jahre oder gesetztem Menopausenstatus (RF-15). Diese Phase hat die **grösste Regressionsfläche für bestehende männliche Athleten** und ohne Zielgruppe null Gegenwert.

**Das eigentliche Hindernis bei RF-14:** von den vier genannten Sportarten hat nur **Ski** einen Kraft-Slot. `STRENGTH_SLOT_SPORTS` (`framework.ts:262`) = radsport, laufsport, triathlon, mtb, ski — nicht Fussball, MX, Hyrox. Und der Fallback-Planer ersetzt den Kraft-Tag dort durch einen **Ruhetag** (`planner.ts:123/126`). Ein Fussballer bekommt heute null Krafteinheiten; RF-14 (2×/Woche) ist auf diesem Weg strukturell unerreichbar.

**Die Liste zu erweitern hat drei Wirkungen gleichzeitig, für ALLE Athleten dieser Sportarten:** Fallback tauscht Ruhetage gegen Krafttage, der Coach-Kontext bekommt eine Zeile in jeder Nachricht (`framework.ts:515`), `/profil` einen neuen Abschnitt. **Das ist eine Trainingsvolumen-Änderung, keine Frauenregel** — sie gehört bewusst entschieden.

**Fallstricke:** der Kraft-Detailtext steht **zweimal identisch** in `lib/planner.ts` (157-160 und 286-293; eine für Tage ohne Skelett, eine mit) — eine ACL-Ergänzung an nur einer Stelle läuft auseinander. `PLAN_SCHEMA` läuft unter `strict: true`: ein neues Feld muss in `required`, ein optionales erzeugt einen 400. Alle Sportart-Weichen prüfen `profile.sport`, nie `secondarySports` (jsonb ohne DB-Default; in Produktion stand dort schon `null`) — eine Läuferin mit Zweitsportart Fussball fiele durch.

**RF-15** braucht das Alter erstmals als **Trainings**-Eingabe (heute nur Mifflin, Körper-Zeile, Vollständigkeitsprüfung — und dort war es wegen 0.5 tot). Impact/Plyometrie existiert nirgends als Struktur. Echter Zielkonflikt: `rolleZuSessionTyp` (`skeleton.ts:240-242`) **streicht Athletik im Taper**; RF-15 nennt den erweiterten Kraft-Slot "Standard, nicht Option" — es braucht eine ausdrückliche Ausnahme.
**E8 gilt:** das Alter löst nur den Kraft-/Impact-Teil aus, nicht die Aufhebung der Phasentrennung.

**Verifikation:** die 108-Kombinationen-Regression des Fallback-Planers (9 Sportarten × 4 Level × Wochen 1-4) **vor** der Änderung als Referenz festschreiben, sonst ist "byte-identisch" auch hier nur eine Behauptung; neuer Frequenz-Check in `planSanity.ts` (heute gibt es **keine** Prüfung der Kraft-Frequenz — `pruefeQualitaetsreize` zählt nur `hit` und `schwelle`); Browser je Sportart.
Positiv: zusätzliche Krafteinheiten kollidieren **nicht** mit dem Kontingent harter Einheiten (`mehrsport.ts:47` schliesst `kraft` aus), verdrängen im Fallback aber Ruhe- oder LIT-Tage aus einer festen 7-Slot-Woche.

**Bewusst nicht:** kein Trainingsverbot um die Ovulation (Dokument: "keine Trainingsvermeidung"), nur keine **neuen** plyometrischen Höchstbelastungen — das braucht eine Plyometrie-Kennzeichnung, die es nicht gibt, kommt also nach Phase 4 und ist der kleinste Teil von RF-14.

---

## Bewusst nicht gebaut (über den ganzen Plan)

- **Cycle Syncing in jeder Form** — im Code **und** im Prompt (Phase 2.4). Der Schema-Kommentar (`db/schema.ts:1416-1421`) wird **präzisiert** ("Monitoring ja, Periodisierung nein"), nicht gelöscht — sonst liest die nächste Session ihn als Verbot für RF-01.
- **RF-09 mit Punktwert und klinischer Einordnung** — das Anbieten kommt (E5), die Auswertung nicht.
- **Garmin-, Oura-, Whoop-Zyklusdaten.** Garmins drei Pfade stehen bewusst auf `verzichtet`; Oura hat in der zitierten Scope-Liste keinen passenden Scope; **WHOOPs `read:cycles`/`/cycle` ist der physiologische Tageszyklus (Strain), nicht der Menstruationszyklus** — der Endpunkt liefert real Daten, der Fehler wäre schwer zu bemerken.
- **Basaltemperatur-Feld** (Phase 1) — die Bestätigung wird erfasst, nicht die Messreihe.
- **Ein phasenbasiertes Muskelverletzungs-Flag** (Abschnitt 4 verbietet es).
- **Jede Ableitung** von Geschlecht, Zyklus oder Menopause.
- **Dosierungen** (Eisen), **Empfehlungen** zu Verhütung/HRT, **Diagnosen**.
- **Ein eigenes Zyklus-Werkzeug** — alles als Felder an `log_health_metric` und `update_athlete_settings`.
- **Ein zweiter Löschpfad** — Kontolöschung über die Cascades, Widerruf über `ART9_FELDER`.
- **Ein Produzent für `tagesMaxTempC`** und kein Renntag-Wetterabruf (eigene Datenfrage).

---

## Was ehrlich nicht verifizierbar ist

- **Es ist heute keine Athletin im System** (belegt, nicht vermutet). Alle Phasen sind ausschliesslich über Testkonten und reine Funktionen prüfbar. Phase 4 und Phase 8 haben deshalb Tore.
- **RF-01.1+2 liefern am Deploy-Tag für niemanden einen Effekt** — 3 Zyklen sind drei Monate ab dem ersten erfassten Tag. Ob die phasengetrennte Baseline die Fehlalarme praktisch beseitigt, ist frühestens im Winter beurteilbar.
- **Ob täglich geantwortet wird.** Die einzigen vergleichbaren Signale zeigen 0 % (`stress_score`) und 3 % (RPE, trotz Prompt-Regel, Werkzeug und Uhr-Auslesung). RF-02 und der Symptom-Teil von RF-07 stehen auf einem Eingang, der empirisch praktisch nie gesetzt wird — deshalb E7.
- **Ob das Modell die Sprachregeln befolgt** — der lokale `ANTHROPIC_API_KEY` ist seit Session 1 ungültig. Unterschied zu früher: Baselines, Phasenzuordnung, Mustererkennung und Gate-Wirkung werden **in Code gerechnet** und stehen als fertiges Urteil im Kontext. Das Modell kann sie übersehen, aber nicht falsch herleiten. Für das **Cycle-Syncing-Verbot** gilt das ausdrücklich **nicht**: es ist eine reine Prompt-Regel und damit die schwächste Absicherung des Plans.
- **Ob je ein Zyklus-Payload aus Health Auto Export ankommt.** Feldnamen nicht verbindlich dokumentiert; ein wirksamer Riegel sieht von aussen aus wie ein Parser, der den Namen nicht kennt. Der manuelle Weg ist die tragende Quelle.
- **Ob das Anbieter-Pinning im Alltag trägt** — gemessen 3/5 statt 5/5. Der Preis von RF-16, nicht wegzuoptimieren.

---

## Was die Prüfung geändert hat

**Kritisch (3, alle eingearbeitet):**
1. **`lib/engines/state.ts` fehlte komplett** — vier explizite Feld-Literale, sechs Verbraucher. Ohne Aufnahme hätten Data Engine und Coach-Kontext zwei verschiedene Überlastungsurteile aus denselben Daten gerechnet. → Phase 4.1, Feld als **Pflicht** statt optional.
2. **Die Regressionsprüfung mass das Falsche** — "ohne Merkmal unverändert" kann die Divergenz zwischen zwei Codepfaden prinzipbedingt nicht sehen. → zweite Achse "mit Merkmal überall gleich"; ohne sie ist Phase 4 nicht abnehmbar.
3. **E1 stand auf einer falsch gelesenen Regel.** Implementiert ist "≥2 aktiv **und mindestens ein energie-Signal**", und `signalZyklus` trägt selbst `domaene: "energie"`; zusammen mit der Zufuhr-Blindheit hätte E1 den letzten unabhängigen Beleg entfernt. → neu geschnitten: `progressionPausiert`/`fachverweis` direkt (das **ist** der Verdachtsweg), `level` bleibt an der Regel, Zufuhr-Signal zwingend vorher (neue Phase 3).
4. **Keine Athletin im System** (Linse 3, kritisch) — kippt die Priorisierung: Tore für Phase 4 und 8, Phase 1 ist die einzige mit heutigem Wert.
5. **Symptom-Score-Füllquote 0-3 %** (Linse 3, kritisch) → E7, Gate-Wirkung erst ab gemessener Quote.

**Wichtig (eingearbeitet):**
- Zweitsignal-Pflicht **an der Quelle** (`hrvLow` → neues `bestaetigt`) statt zweimal am Verbraucher.
- **Cycle-Syncing-Verbot als Prompt-Regel** — vorher nur ein Schema-Kommentar, der nie in den Prompt geht.
- **RF-06 vollständig**: Auslöser ≥4, Zonensperre, Retest — vorher nur die Markierung.
- **RF-08(a): Schwangerschaft** als zweiter Ausschluss → generisches `zyklus_bekannte_ursache`.
- **E6: 3 statt 2 Zyklen**; n-1 nur im phasengeteilten Zweig.
- **RF-09 reduziert mitgenommen** statt herausgenommen.
- **RF-16-Konflikt im Herkunfts-Render** (Gerätemarke neben Zykluswert).
- **E2: `wiederholt` entkoppeln** — 35→45 hätte still 70→90 Tage verschoben.
- **`jetztBlock` → Optionsobjekt**, `measure/route.ts` namentlich.
- **`MIN_BASELINE_DAYS` pro Modul** (3/7/keine) statt einer neuen globalen Zahl.
- **Phase 0 Punkt 1 korrigiert** — der Zyklus-Stand ist committet; die echte Kollision ist die Supabase-Auth-Arbeit in `lib/adminActions.ts`.
- **healthMerge-Fix als Verhaltensänderung deklariert**, nicht als neutraler Bugfix.
- **RF-07: Phase einmal in `loadAthleteState`** statt zweiter Rechnung in `briefing.ts`.
- **Kostenloser Kurzbefehl-Weg kann kein `menstrualFlow`** — der Chat ist die tragende Quelle.

**Zurückgenommen (mein Entwurfsbefund war falsch):**
- **`tests/kontextReds.test.mjs:162` bricht nicht.** `signalZyklus` wird nur bei vorhandenen Zyklusdaten angehängt (`reds.ts:766`, mit Begründung 755-765); der Test läuft grün. Die Zusicherung **bleibt** und bekommt einen zweiten Fall ("von 5" mit Zyklusdaten). Neue Regel: Testbehauptungen nur mit dem Projekt-Runner belegen.
- **E3 war überzogen** — `settingsTool.ts:448-451` nimmt `sex` bereits entgegen; es fehlt die Gelegenheit, nicht der Schreibweg.

**Teilweise zurückgewiesen (mit Begründung):**
- **`meanAndStd` auf n-1**: nur im phasengeteilten Zweig. Global geändert verschiebt es das Downgrade-Verhalten aller heutigen Athleten — genau die Regression, die dieser Plan vermeiden soll.
- **Basaltemperatur-Feld für RF-08(c)/Ovulation**: nicht nötig. Die Athletin misst selbst und meldet das Ergebnis; wir speichern die Bestätigung, nicht die Messreihe. Übernommen wird nur die **Benennung** der Einschränkung, dass (c) über HRV und Ruhepuls geprüft wird.

**Kleinere Ergänzungen:** `streuungErhoeht`-Kennzeichnung (RF-01.3, zweiter Halbsatz); `beobachten` fällt mit unter die Regel (statt stillschweigender Auslegung); RF-10 sportartabhängiger Turnus am KPI-Zyklus; RF-12 Ausstiegsbedingung; E8 (Alter vs. Menopausenstatus); Ferritin ≥40 µg/L vor Höhenlagern als Messbegründung; "Phase seit X Tagen unbekannt" als sichtbarer Zustand; `koerperZeile` auf den echten `AthleteProfile`-Typ; `verzichtet`-Riegel gegen den Status statt gegen eine Namensliste.