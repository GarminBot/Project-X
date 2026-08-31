# Auftrag: Coach-Charaktere — Tonfall wählbar, Trainingsentscheidung unberührt

Stand: 29.08.2026. Entscheid des Betreibers: Der Athlet wählt einen **Charakter**,
der bestimmt, WIE der Coach mit ihm redet und motiviert. Was der Coach
entscheidet, ändert sich dadurch nicht. Vorbild ist die Dreiteilung aus dem
gezeigten Screenshot: COACHING STYLE, REPLY LENGTH, TRAINING APPROACH.

Arbeitsweise wie üblich: Phase für Phase, nach jeder Phase Zusammenfassung und
STOPP. Kleine, einzeln revertierbare Commits. Jede Phase endet mit grünem
Typecheck, Lint, Build und den genannten Verifikationen.

---

## 0. Die drei Achsen — und die Grenze dazwischen

| Achse | Werte | Wirkt auf | Wirkt NIE auf |
|---|---|---|---|
| **Charakter** | `director`, `partner`, `companion` | Tonfall, Direktheit, Motivationsart, Zahlendichte | Trainingsinhalt, Werkzeuge, Sicherheitsregeln |
| **Antwortlänge** | `kurz`, `mittel`, `lang` | die Prompt-Anweisung (NICHT `maxTokens`, siehe Fallstrick 7) | Werkzeug-Aufrufe — die bleiben immer vollständig |
| **Trainingsansatz** | `easy`, `balanced`, `hard`, `aggressiv` | Position innerhalb der wissenschaftlichen Bänder | Gates, Grenzwerte, Sicherheitsregeln |

**Alle Charaktere behalten alle Werkzeuge.** Dafür ist nichts zu tun:
`coachTools()` filtert ausschliesslich nach verbundenen Apps.

### Warum der Charakter die Trainingsentscheidung nicht anfassen darf

Nicht weil "Code entscheidet und das Modell nur formuliert" — der Coach
entscheidet sehr wohl. Die Trennlinie verläuft zwischen **Daten und
Modellwissen**: seine Entscheidung muss aus den Daten dieses Athleten folgen.
Daraus folgt die Regel, die diesen Auftrag trägt:

> **Zwei Athleten mit identischen Daten bekommen dieselbe Trainingsentscheidung,
> unabhängig vom gewählten Tonfall.** Der Charakter ändert, wie das Ergebnis
> klingt — nicht, was der Coach abwägt.

### Warum der Trainingsansatz trotzdem eine legitime eigene Achse ist

Das Referenzdokument gibt **Bänder** vor, keine Punkte:

- `lib/framework.ts:697` — "max. **+10 %** Umfang/Woche" ist eine Obergrenze.
  4 % sind genauso regelkonform wie 10 %.
- `lib/zyklus.ts:246` — "**3–5** CTL-Punkte pro Woche" ist eine Spanne.
- Ebenso: Testfrequenz, Anteil harter Einheiten in der Blockwoche, Wochenbudget.

Innerhalb dieser Bänder ist die Wahl **Risikopräferenz**, nicht Wissenschaft —
und die gehört dem Athleten. Unverhandelbar bleiben die harten Gates: R-14,
Überlastung (`lib/overload.ts`), NFOR-Eskalation, Taper, Nachtruhe, RED-S.
Ein "aggressiver" Athlet bekommt bei TSB −58 dieselbe Ansage wie ein
vorsichtiger, nur anders formuliert.

**Wichtig für Phase 5:** Der Trainingsansatz wird NICHT als Formel gerechnet.
Code hält die Bandgrenzen und die Gates; die Position im Band ist eine
Entscheidung des Coachs, informiert durch die Präferenz des Athleten als Datum.
Eine feste Progressionsformel wäre vier Wochen vor einem A-Rennen falsch, egal
welche Zahl darin steht.

---

## 1. Der kritische technische Punkt: der geteilte Cache

`coachSystemBlocks()` (lib/coach.ts:361) baut zwei Blöcke:

- **Basisblock** — System-Prompt + Werkzeug-Katalog + Marker-Anleitung, mit
  `cache_control` 1h. Dieser Eintrag wird von **allen Kanälen und allen
  Athleten gemeinsam** gelesen. Das war eine bewusste Optimierung: vorher
  schrieb jeder Kanal seinen eigenen 1300-Token-Eintrag.
- **Suffix** — eigener, ungecachter Block. Heute: Onboarding, Messenger-Hinweis,
  Kurzfassen bei Budgetdruck.

**Wandert der Charakter-Ton in den Basisblock, zersplittert der geteilte Cache
in 3 × 3 = 9 Varianten (mit Phase 5: 36).** Das ist der teuerste Fehler, der
hier möglich ist.

Der Ton gehört daher in den **Suffix**. Dafür muss der heutige `## Ton`-Abschnitt
aufgeteilt werden:

| bleibt im Basisblock (für jeden Charakter gleich) | wandert in den Suffix (variabel) |
|---|---|
| Hochdeutsch, kein Dialekt, "ss" statt Eszett | Wärme vs. Direktheit |
| Ehrlichkeit, keine erfundenen Fakten | Motivationsart |
| Zahlen belegen, Grenzen | Länge, Zahlendichte |
| **Erste Person** (siehe unten) | ~~Wer entscheidet, wer vorschlägt~~ **FALSCH, gestrichen 31.08.** |
| Übertraining klar ansprechen | Der Name des Charakters |

⚠️ **Korrektur vom 31.08.2026 (adversarische Prüfung, kritischer Befund).** Die Zeile
"wer entscheidet, wer vorschlägt" war falsch: das ist eine **Entscheidungs**-Achse,
keine Ton-Achse. Der Basisblock verlangt bei Überlastungsurteil REDUZIEREN die
AUSFÜHRUNG per `edit_planned_workouts`; ein Charakter, der stattdessen "die Wahl
lässt", ändert damit die Zeile in `planned_workouts` — die Trainingsentscheidung
hinge am Tonfall, bei einem Sicherheitsbefund. Der Suffix regelt AUSSCHLIESSLICH
Wärme, Direktheit, Zahlendichte und Länge. Durchgesetzt von `PFLICHT_UNBERUEHRT`
(in jedem Suffix) und einem Wächter in `tests/coachStilTexte.test.mjs`.

**Ebenfalls korrigiert:** der Standard-Ton bleibt im Basisblock und wird vom Suffix
ausdrücklich ERSETZT, statt entfernt zu werden. Die erste Fassung hatte ihn
herausgenommen — für die drei proaktiven Kanäle, die keinen Suffix bekommen, wäre
er damit ersatzlos gelöscht gewesen.

---

## 2. Fallstricke, die vorab bekannt sind

1. **Erste Person.** Steht im Suffix "Du heisst Ada", ist "Ada hat den Longrun
   verschoben" ein realistisches Modellverhalten — Sprachmodelle rutschen bei
   gegebenem Namen gern in die dritte Person. Der Coach spricht IMMER in der
   ersten Person ("ich habe dir den Longrun verschoben"). Die Regel gehört in
   den **Basisblock** (universal), der Name in den **Suffix**.
2. **Der Name lebt im Text, nicht im Rahmen.** In Telegram ist der Bot-Name fest
   und für alle Nutzer gleich; eine Absenderzeile pro Charakter gibt es dort
   nicht. Der Name erscheint in der Auswahl auf `/profil` und wenn der Coach
   sich vorstellt.
3. **`briefing.ts` hat ZWEI eigene Längenregeln** ("Sechs bis zehn Sätze" und
   "Höchstens 5 kurze Sätze" im Wiederholungsversuch nach abgeschnittener Antwort)
   direkt in der Instruktion, nicht im Suffix. Ohne Anpassung wirkt der
   Längen-Regler dort nicht.
4. **`nutrition.ts` und `meal.ts` benutzen `coachSystemBlocks` gar nicht** —
   eigener System-Prompt, schema-gebundene Ausgabe. Den Athleten-Freitext
   bekommen sie sehr wohl (über `buildAthleteContext`); was fehlt, ist der
   System-TON. Der Nährstoff-Hinweis braucht ihn als **zusätzlichen** Block
   (nur das `message`-Feld ist Prosa). Die Foto-Analyse bleibt aussen vor: sie liefert Nährwerte, kein
   Gespräch.
5. **Budget-Drossel gewinnt.** `KURZFASSEN_SUFFIX` (lib/budget.ts:169) greift ab
   85 % Monatsbudget und kollidiert mit "lang". Die Drossel sticht — sonst
   hebelt eine Stileinstellung die Kostenbremse aus.
6. **`methodologyPreference` gewinnt über den Charakter.** Wer dort "erklär mir
   immer das Warum" stehen hat, bekommt das auch als Director. Die spezifischere
   Anweisung des Athleten sticht die allgemeine Voreinstellung. Gerendert wird
   sie als "## Anweisungen des Athleten" (lib/coach.ts:2411).
7. **Antwortlänge wirkt NUR über die Anweisung, nicht über `maxTokens`.**
   *(Korrigiert am 31.08.2026 auf Entscheid des Betreibers — die erste Fassung
   verlangte hier zusätzlich eine Obergrenze je Länge.)* Drei Gründe: bezahlt
   werden die erzeugten Tokens und nicht die Grenze, eine Staffelung spart also
   nichts; eine niedrigere Grenze schneidet einen laufenden Werkzeug-Aufruf
   mitten im JSON ab (Session 29 — es kam weder Text noch eine Änderung an);
   und `lib/budget.ts:165` hält bereits fest, dass eine Obergrenze allein nur
   abschneidet. Die pauschale Notbremse (`COACH_MAX_TOKENS`) bleibt unberührt —
   die Anthropic-API verlangt das Feld ohnehin.
8. **Der Stilwechsel greift ab der NÄCHSTEN Nachricht.** Der System-Prompt steht
   beim Aufruf bereits fest. In der laufenden Antwort bestätigt der Coach nur.
   Das gehört in die Werkzeug-Beschreibung, sonst sagt er "ab jetzt kürzer" und
   schreibt drei Absätze.
9. **Migrationsrichtung.** Spalten HINZUFÜGEN heisst: Migration ZUERST gegen
   Produktion, dann Code pushen.

---

## 3. Entschieden

- **Standard für neue Nutzer:** `partner` / `mittel` / `balanced`. Ein neuer
  Athlet kennt sich noch nicht, und Director ist die Einstellung, die man
  wählt — nicht die, in die man geworfen wird.
- **Regler unabhängig, aber vom Charakter vorbelegt.** Jeder Charakter bringt
  Werte für Länge (und später Trainingsansatz) mit. Verstellt der Nutzer einen
  Regler, **bleibt der Charakter stehen** — es entsteht kein anonymer
  "Custom"-Zustand, der die Auswahl unlesbar macht.
- **Adaption nur auf ausdrückliche Äusserung.** "Fass dich kürzer" → der Coach
  stellt um und sagt es dazu. **Keine stille Ableitung aus dem Verhalten**, auch
  nicht als Rückfrage: dass jemand kurz schreibt, heisst nicht, dass er kurz
  lesen will. Eine ausgesprochene Bitte ist ein Datum, ein Schreibstil eine
  Vermutung.
- **Jede Änderung ist sichtbar** auf `/profil`. Ein Coach, der still an seinen
  eigenen Reglern dreht, wäre unheimlich.
- **Namen:** noch offen. Intern gelten `director` / `partner` / `companion`;
  die Anzeigenamen kommen in Phase 4 und sind bis dahin ohne Migration
  änderbar. Kriterien: echte Vornamen, international lesbar (nicht nur DACH),
  sympathisch, kein generischer KI-Namensraum (Aria, Nova, Luna, Iris, Sage).
  Kandidatensets: `Ada · Sam · Nora`, `Kai · Robin · Mara`, `Vera · Jonas · Milo`.

---

## Phase 0 — Datenmodell und eine Auflösung

- Drei Spalten auf `athlete_profiles`: `coach_style`, `reply_length`,
  `training_approach`. Defaults `partner` / `mittel` / `balanced`.
  Migration zuerst gegen Produktion, dann Code.
- Neues `lib/coachStil.ts` mit **einer** Auflösung `stilFuer(profile)`, die alle
  Kanäle benutzen. Kein zweiter Ort, an dem Ton entsteht — die Lektion aus
  `ladePlanSicht`.
- Kaputte oder unbekannte Werte in der Spalte fallen auf den Default zurück
  statt zu werfen (Muster: `getCocktail`, `resolveSourceOrder`).

**Wirkung: keine.** Der Coach verhält sich exakt wie heute.
**Verifikation:** Migration in beiden Datenbanken bestätigt; `stilFuer` liefert
für ein unverändertes Profil dieselben Texte, die heute im Prompt stehen.

## Phase 1 — Ton im Chat

- `## Ton` aufteilen wie in Abschnitt 1; die Erste-Person-Regel neu in den
  Basisblock.
- Drei Charakter-Texte und drei Längen-Texte, zusammengesetzt im **Suffix**.
- Verdrahtet in Web-Chat (app/api/coach/route.ts, alle drei Aufrufstellen) und
  Telegram/WhatsApp (lib/chatbot.ts).
- Vorrangregeln umsetzen: Budget-Drossel > Länge; `methodologyPreference` >
  Charakter.
- KEINE Staffelung von `maxTokens` je Länge (Fallstrick 7). Die pauschale Notbremse bleibt.

**Verifikation:** Der Basisblock ist über alle 9 Kombinationen **byte-identisch**
(dieser Test ist der wichtigste des Auftrags). Kein Charakter-Text enthält eine
Trainingsregel. Alle drei Längen erzeugen unterschiedliche Suffixe.

## Phase 2 — alle proaktiven Kanäle

Sonst ist der Coach im Chat "Companion" und die Morgennachricht klingt weiter
wie Director.

- Morgengruss (lib/briefing.ts) — **inklusive der eigenen Längenregel Z. 91**.
- Post-Workout (lib/sync.ts).
- Nährstoff-Hinweis (lib/nutrition.ts) — Ton als zusätzlicher Block, siehe
  Fallstrick 4.
- **Gesundheitsalarm bleibt ausgenommen:** eine Warnung wird nicht
  weichgespült. Der Ton darf wirken, die Substanz nicht.

**Verifikation:** je Kanal ein Aufruf pro Charakter, Suffix enthält den
erwarteten Ton; die Faktenblöcke (R-50-Morgenzahlen, Post-Workout-Fakten)
bleiben unverändert.

## Phase 3 — Umstellen im Gespräch

- Drei Felder in `update_athlete_settings` — **kein 15. Werkzeug**,
  Definitionen kosten bei jeder Nachricht Tokens.
- Werkzeug-Beschreibung: nur auf ausdrückliche Bitte; niemals aus dem
  Schreibverhalten ableiten; der neue Stil greift ab der nächsten Nachricht.

**Verifikation:** End-to-end gegen die echte lokale Datenbank über den
tatsächlichen Werkzeug-Pfad; Änderung landet in der Spalte und im nächsten
Suffix.

## Phase 4 — Sichtbare Auswahl

- Karte auf `/profil` nach dem Vorbild des Screenshots: drei Charakter-Karten,
  zwei Segment-Regler. Native Elemente, kein Client-JavaScript nötig —
  `/profil` arbeitet bereits mit `<details>` und Formularen.
- Anzeigenamen und Beschreibungen festlegen (siehe Abschnitt 3).
- Eine Frage im Kennenlern-Katalog (lib/coach.ts `ONBOARDING_SUFFIX`).

**Verifikation:** im Browser mit Testkonto alle drei Charaktere durchschalten,
Auswahl wird gespeichert und im Kontext sichtbar.

## Phase 5 — Trainingsansatz ✅ ERLEDIGT (31.08.2026)

- Die Präferenz geht als **Datum** in den Planungskontext ("er will am oberen
  Ende des Bandes fahren"), nicht als Formel.
- Bandgrenzen bleiben Code, Gates bleiben unantastbar.
- `planSanity.ts` prüft das Ergebnis wie bisher gegen die reale
  Trainingshistorie.

**Verifikation:** identische Daten, vier Ansätze → das Gate-Urteil ist in allen
vier Fällen identisch.

## Phase 6 — Guards ✅ ERLEDIGT (31.08.2026)

1. **Basisblock byte-identisch** über alle Kombinationen. Fällt der Test, ist
   der geteilte Cache tot und es wird teuer.
2. Jeder Charakter bekommt alle Werkzeuge (bei gleichen verbundenen Apps).
3. Das gerechnete Gate-Urteil ist über alle Charaktere identisch.
4. Kein charakterabhängiger Text enthält eine Trainingsregel oder einen
   Grenzwert.
5. Jeder Suffix enthält die harten Sicherheitsregeln.

**Ehrliche Grenze:** Prüfbar ist, dass die **Eingabe** identisch ist — gleicher
Befund, gleiche Daten, gleiche Werkzeuge — und dass keine Trainingsregel im
charakterabhängigen Teil steht. Dass die **Entscheidung** über alle Charaktere
in der Substanz gleich bleibt, ist nicht mechanisch beweisbar; das trägt die
Prompt-Anweisung.

---

## Offen

- Anzeigenamen der drei Charaktere (Phase 4).
- Ob der Charakter in der Chat-Oberfläche sichtbar wird (Monogramm o. Ä.) oder
  nur auf `/profil` — Designfrage, gehört zur laufenden Design-Arbeit.


---

## Stand 31.08.2026: sechs Phasen gebaut — EIN entschiedener Punkt fehlt

| Phase | Commit |
|---|---|
| 0 Datenmodell | `c87d9f3` |
| 1 Ton im Chat | `4b42748`, `2dc3d52` |
| 2 proaktive Kanaele | `1548eb5` |
| 3 Umstellen im Gespraech | `aedba3d` |
| 4 Auswahl auf /profil | `7cfdf82`, `ec155f8` |
| 5 Trainingsansatz | `5e0d63c`, `c0266e1` |
| 6 Guards | `ceb3d42` |

**71 Pruefungen**, jeder Kernwaechter mit bewiesener Gegenprobe.

### Was aus dem Auftrag bewusst ANDERS umgesetzt wurde

1. **"Wer entscheidet" ist KEINE Charakter-Achse** (Korrektur 31.08., siehe
   oben). Der Suffix regelt ausschliesslich Waerme, Direktheit, Zahlendichte
   und Laenge.
2. **Der Trainingsansatz ist keine Formel, sondern ein Datum.** Er steht im
   "## Athlet"-Block, nicht im Stil-Suffix — er beschreibt den Athleten, nicht
   die Redeweise. Keine Zahl in den Texten; ein Waechter haelt das fest.
3. **maxTokens wird nicht gestaffelt** (Entscheid des Betreibers, siehe
   Fallstrick 7).
4. **Der Ansatz loest als einziges der drei Stil-Felder eine Neuplanung aus** —
   die anderen zwei sind Ton, ein Neuaufbau dafuer waere absurd.

### Offen

- **DIE VORBELEGUNG FEHLT** (Vorgabe (f), oben unter "Entschieden" versprochen).
  Ein Wechsel `partner -> director` schreibt heute ausschliesslich
  `coach_style`; Laenge und Ansatz bleiben stehen. Belegt: keine einzige
  Stelle im Code beruehrt beim Setzen von `coachStyle` eine der anderen zwei
  Achsen (die drei Treffer einer gemeinsamen Suche sind Typdeklarationen und
  Beschreibungstexte). Gefunden von der Abschlusspruefung am 31.08.; sie ist
  zwischen "Entschieden" und den Phasen durchgefallen, ohne dass jemand
  dagegen entschieden haette.
  **Sichtbare Folge:** wer "Director" waehlt (Karte: "Knapp, ohne Umschweife"),
  behaelt ein zuvor gesetztes `lang` — der Coach widerspricht seiner eigenen
  Karte. Heute trifft das niemanden, weil alle Bestandskonten auf
  partner/mittel/balanced stehen.
  **Braucht zuerst eine Entscheidung des Betreibers:** welche Laenge bringt
  welcher Charakter mit?
  **Und eine Korrektur am Satz oben:** "(und spaeter Trainingsansatz)" gilt
  NICHT mehr. Der Ansatz loest eine Neuplanung aus (settingsTool.ts) — ein
  "sei direkter mit mir" kostete sonst einen Plan-Neuaufbau. Ausserdem ist die
  Vermischung von Ton und Trainingshaerte genau der kritische Befund vom
  31.08. Vorbelegt wird die LAENGE, nicht der Ansatz.

- **Frage 11 wird im vorgezeichneten Ablauf oft nicht erreicht** (vorbestehend,
  nicht von dieser Arbeit eingefuehrt). Die Abschlussregel sagt "Nach Frage 6
  ... introCompleted=true"; danach faellt der ganze Katalog aus dem Prompt
  (`profile.coachIntroCompleted ? "" : ONBOARDING_SUFFIX`). Die Charakterfrage
  ist Nummer 11. In Produktion ist genau das dokumentiert (CLAUDE.md, Session
  44: "stand um 09:29, nach Frage 3 von 11").

- **Die Anzeigenamen der drei Charaktere.** Es stehen die Rollenbezeichnungen
  (Director / Partner / Companion). Der Wechsel ist eine Zeile je Charakter in
  `COACH_STIL_ANZEIGE` (lib/coachStil.ts), ohne Migration — in der Datenbank
  stehen nur die Kennungen. Kriterien und Kandidatensets siehe Abschnitt 3.
  **Achtung: es sind vier Stellen, nicht drei.** Fallstrick 1 verlangt den
  Namen auch im Suffix ("Du heisst ..."), und dafuer gibt es heute keinen Pfad.
  Die Erste-Person-Regel (Vorgabe g) steht bereits im Basisblock und wird erst
  mit den Namen scharf.
- **Ob der Charakter in der Chat-Oberflaeche sichtbar wird** (Monogramm o. AE.)
  — Designfrage, gehoert zur laufenden Design-Arbeit.

### Was NICHT mechanisch beweisbar ist

Geprueft ist, dass die **Eingabe** ueber alle Charaktere identisch ist:
derselbe Athletenkontext (byte-genau ueber alle neun Kombinationen), dieselben
Werkzeuge, dasselbe gerechnete Gate-Urteil, und keine Trainingsregel im
charakterabhaengigen Text. Dass das Modell daraus dieselbe **Entscheidung**
ableitet, traegt die Prompt-Anweisung (`PFLICHT_UNBERUEHRT`), nicht ein Test.
Das steht so auch im Kopf von tests/coachStilGleichheit.test.mjs.
