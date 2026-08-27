# Auftrag: Alles ausser Chat auf GLM-5.3-Flash — weg von Anthropic

Stand: 27.08.2026. Entscheid des Betreibers: Der Chat bleibt auf DeepSeek V4 Flash
(`deepseek/deepseek-v4-flash-0731`), **alle anderen Modell-Aufgaben wechseln auf
`z-ai/glm-5.3-flash`** (OpenRouter). Kein automatischer Anthropic-Aufruf mehr;
der teure Haiku-Rueckfall faellt weg.

Arbeitsweise wie ueblich: Phase fuer Phase, nach jeder Phase Zusammenfassung und
STOPP. Kleine, einzeln revertierbare Commits. Jede Phase endet mit gruenem
Typecheck, Lint, Build und den genannten Verifikationen.

---

## 0. Warum GLM-5.3-Flash — die Faktenlage (27.08.2026)

**Qualitaet** (Artificial Analysis Intelligence Index v4.1.1, live abgerufen):
GLM-5.3-Flash **57** — ueber Claude Sonnet 5 (53–55), ueber DeepSeek V4 Pro (53),
ueber DeepSeek V4 Flash (50–52). Z.ai, erschienen 26.08.2026, MIT-Lizenz,
320B MoE / 18B aktiv, 1M+ Kontext, multimodal (Text + Bild).

**Preis:** $0.15 / $0.50 je Mio (struct-faehige Anbieter). Zum Vergleich:
Sonnet 5 $2/$10, DeepSeek Pro $1.32/$3.96 bei den gepinnten Anbietern.
(KORRIGIERT 27.08.: hier stand "$1.74/$3.48" aus der Recherche — die eigene
Live-Pruefung der Endpoints ergab, dass Fireworks/Together/Cloudflare
weiterhin 1.32/3.96 verlangen; nur Phala ist auf 1.45/4.36 gedriftet.)

**Live-Test vom 27.08.2026** (Skripte im Session-Scratchpad, echter System-Prompt
und echtes PLAN_SCHEMA aus dem Repo extrahiert, realistischer ~70k-Token-Kontext):

| Test | Ergebnis | Zeit | Kosten |
|---|---|---|---|
| Plan-Neuerstellung, strict JSON-Schema, effort low | 0 Fehler, 0 Warnungen: 14/14 Tage, 4 Ruhetage, fixer Mi-Termin uebernommen, Wettkampftag respektiert, Tage 8–14 grob, Budget eingehalten, 0x Eszett | **3.7 s** | $0.0124 |
| Dasselbe mit effort medium | 0 Fehler, 0 Warnungen; Begruendungen referenzieren CTL/TSB/Mediane konkret | 5.1 s | $0.0124 |
| Werkzeuge (echte edit_planned_workouts-Definition, mehrteilige Anweisung) | EIN Aufruf mit allen 3 Operationen; `jedeWoche`, `vereinbart`, `sessionTyp fix`, `watchEligible false` alle korrekt; saubere Schweizer Abschluss-Antwort | 10.2 s / 1.3 s | $0.0005 |
| Bild (erzeugtes PNG, gepinnte Anbieter) | Farben und Form korrekt beschrieben | 8.1 s | $0.00003 |
| PDF (file-parser-Plugin, mistral-ocr) | 4/4 Kernelemente extrahiert | 2.1 s | $0.0021 |
| Morgennachricht (Briefing-Faktenblock) | Gute Prosa, Ziffern, keine Floskeln — ABER "Finn" statt "Fynn" | 1.4 s | $0.0001 |

**Drei Befunde aus dem Test, die den Umbau formen:**
1. **`reasoning: {enabled: false}` wird mit 400 abgelehnt** — "Reasoning is
   mandatory for this endpoint". GLM-5.3-Flash ist ein reines Reasoning-Modell.
   Die fest verdrahtete Abschalt-Zeile in `lib/llm/openrouterBody.ts` (dort als
   "DIE WICHTIGSTE ZEILE" markiert, fuer DeepSeek weiterhin richtig) muss
   **pro Modell** entschieden werden. Ohne das bricht JEDER GLM-Aufruf.
2. **`slot: "am"` bei Einzel-Einheiten:** GLM fuellt das nullable Pflichtfeld in
   2 von 2 Plan-Laeufen mit "am" statt null. Der Normalisierer muss den Slot
   einer Einzel-Einheit auf null setzen (deterministisch, eine Zeile).
3. **Namens-Wackler in Prosa** ("Finn"/"Interval"): Prompt-Gegenmassnahme — den
   Vornamen woertlich in die Anweisung ("Sprich ihn mit exakt 'Fynn' an").

**DeepInfra war am Testtag zeitweise ueberlastet** (429 engine_overloaded,
Tag-1-Ansturm) — die Anbieterliste mit `allow_fallbacks: true` hat nahtlos auf
Parasail/Modal/Together umgeleitet. Genau das bestehende Pinning-Muster.

**Endpoints, live geprueft:** deepinfra, modal, parasail, together, cloudflare
bieten alle structured_outputs + tools zu $0.15/$0.50, maxOutput >= 943k
(Cloudflare 1.18M). Die billigeren Endpoints ($0.075: Z.AI = China, Novita,
GMICloud) koennen KEIN structured_outputs — sie duerfen nie in die Liste.

**Kosten-Prognose** (Basis: echte api_usage der letzten 14 Tage, 4 Athleten,
$13.26 gesamt): nach dem Umbau **~$2–3 je 14 Tage, also ~$4–6/Monat statt ~$28**.
Groesste Posten: Plan $5.27 → ~$0.60, plan-roll $2.52 → ~$0.34, Haiku-Chat-
Rueckfall $2.25 → ~$0.10–0.30 (auf GLM), Briefing $1.22 → ~$0.11.

**Nebenbefund Preistabelle:** Die fuer 01.09.2026 hinterlegte Sonnet-Erhoehung
auf $3/$15 wurde laut cloudzero/Artificial Analysis (Aug 2026) GESTRICHEN —
$2/$10 ist Dauerpreis. `lib/pricing.ts` korrigieren (Phase 0), auch wenn es
nach dem Umbau kaum noch zaehlt.

---

## Phase 0 — Fundament: Registry, Preise, Reasoning pro Modell

Ohne diese Phase bricht jeder GLM-Aufruf (Befund 1). Alles Weitere baut darauf.

1. **`lib/llm/modelle.ts`:** GLM-Eintrag in MODELLE:
   `id: "z-ai/glm-5.3-flash"`, `label: "GLM 5.3 Flash"`, `anbieter: "openrouter"`,
   `bilder: true` (live bewiesen), `werkzeuge: true`, `maxOutput: 131072`
   (konservativ; gepinnte Endpoints koennen mehr),
   `anbieterListe: ["deepinfra", "modal", "parasail", "together", "cloudflare"]`.
   Dazu ein neues Registry-Feld fuer das Reasoning-Verhalten, z.B.
   `reasoning: "aus" | "pflicht"` — DeepSeek-Modelle "aus" (bisheriges Verhalten,
   byte-gleich), GLM "pflicht".
2. **`lib/llm/openrouterBody.ts`:** `reasoning` aus der Registry ableiten statt
   fest `{enabled: false}`: bei "aus" unveraendert `{enabled: false}`, bei
   "pflicht" `{effort}` mit Effort als Option des Aufrufers (Vorgabe "low").
   Den bestehenden Warnkommentar ("DIE WICHTIGSTE ZEILE") um den 400-Befund
   ergaenzen — die Zeile bleibt fuer DeepSeek die wichtigste, sie gilt nur
   nicht mehr universell.
3. **`lib/pricing.ts`:** GLM 0.15/0.50 eintragen (Cache-Multiplikatoren 1.0 —
   ob OpenRouter fuer GLM implizites Caching weitergibt, ist nicht erhoben;
   `usage.cost` gewinnt ohnehin). Sonnet-Korrektur (Erhoehung gestrichen,
   Quelle in den Kommentar). DeepSeek-Pro-Preise dokumentieren (KORRIGIERT
   27.08. nach eigener Live-Pruefung: Fireworks/Together/Cloudflare weiterhin
   1.32/3.96, nur Phala auf 1.45/4.36 gedriftet — die urspruenglich hier
   notierte Recherche-Behauptung "1.74/3.48" war falsch).
4. **max_tokens-Puffer pruefen:** Denk-Tokens zaehlen gegen `max_tokens` —
   exakt die Fehlerklasse aus Session 37/45. Jede Route, die auf GLM wechselt,
   braucht Luft (Test: 21–1729 Denk-Tokens bei effort low). plan-roll heute
   4000 → auf 8000; proaktive Pfade pruefen.
5. **Tests:** openrouterGrundgeruest(GLM) enthaelt `reasoning.effort` und KEIN
   `enabled: false`; openrouterGrundgeruest(Flash/Pro) ist BYTE-GLEICH zu vorher
   (Regression!). Preistabelle reproduziert die Test-Kosten ($0.0124 fuer
   69'846 in / 3'855 out).

**STOPP nach Phase 0.** Verhalten in Produktion noch unveraendert (kein Default
zeigt auf GLM).

---

## Phase 1 — Plan-Neuerstellung auf GLM (der teuerste Posten, 40 %)

1. **`lib/modelRouting.ts`, Aufgabe "plan":** Default GLM statt SONNET.
   `batch` ergibt sich automatisch zu false (kein Anthropic) — der Batch-Code
   bleibt stehen und greift wieder, falls jemand per Modellwahl auf Sonnet
   zurueckstellt. Der `denken`-Parameter wird fuer GLM zu `effort: "medium"`
   (gemessen 5.1 s — Qualitaet vor Tempo, Zeit spielt keine Rolle mehr).
2. **`fremdErlaubt` an den Plan-Aufrufern** setzen (lib/plan.ts
   neuplanungAusfuehren, lib/planBatch.ts startePlanBatch) — sonst liefert das
   Routing weiterhin Sonnet.
3. **`lib/planNormalize.ts`:** Slot einer Einzel-Einheit auf null normalisieren
   (Befund 2). Mit Test: ein Tag mit genau einem Eintrag und slot "am" → null;
   ein echtes AM/PM-Paar bleibt unangetastet.
4. **Anzeige-Texte:** /plan sagt beim Anstossen "ein paar Minuten" (Batch-Aera).
   Auf dem GLM-Direktweg ist der Plan in Sekunden da — Text an den tatsaechlichen
   Weg koppeln, nicht pauschal aendern.
5. **/admin Modellwahl:** das Feld `plan_model` wieder aktivieren (es wurde
   bewusst entfernt, als es nur Sonnet gab): Auswahl GLM 5.3 Flash (Vorgabe) /
   Sonnet 5 (laeuft dann wieder ueber Batch) / DeepSeek Pro. Der tote Override
   in der DB (einmal Flash) wird beim Aktivieren geloescht oder ueberschrieben.
6. **Verifikation:** lokal ein echter Plan-Lauf gegen ein Testkonto (kompletter
   Pfad inkl. Schreiben, planSanity gruen, slot-Normalisierung greift); nach dem
   Deploy ein Lauf pro Prod-Konto beobachten (`plan_last_regenerated_at`,
   /admin-Kosten: Plan-Lauf ~$0.012–0.017 statt ~$0.14).

**STOPP nach Phase 1.**

---## Phase 2 — plan-roll, proaktive Nachrichten, interne Aufgaben auf GLM

1. **"plan-roll":** PRO → GLM (Route in modelRouting.ts). Der 90-s-Frist-Rahmen
   bleibt; gemessene GLM-Zeiten liegen weit darunter.
2. **"proaktiv" (Morgengruss) und "proaktiv-kurz" (Post-Workout, Alarm,
   Naehrstoff):** Default GLM statt SONNET/PRO. Die Athleten-Modellwahl auf
   /admin bleibt darueber.
3. **"profile_update" / intern** (Uhr-Schritte, Naehrwertziele, Verdichtung):
   Default GLM statt FLASH/HAIKU.
4. **Prompt-Gegenmassnahme Namens-Wackler** (Befund 3): in briefing.ts (und wo
   sonst mit Vornamen angesprochen wird) den Namen woertlich vorgeben.
5. **Verifikation:** Morgennachricht des Folgetags an allen vier Konten
   (sent_notifications + Inhalt), Post-Workout nach der naechsten Einheit;
   /admin "Letzter Hintergrund-Lauf" ohne Fehler; Kosten-Karte zeigt GLM.

**STOPP nach Phase 2.**

---

## Phase 3 — Bild-Pfade und PDF (die letzten Anthropic-Zwaenge)

1. **Bild-Uebersetzung fuer OpenRouter bauen:** `lib/llm/strukturiert.ts` wirft
   heute bei Bild/Dokument an einem fremden Modell (`pruefeFaehigkeit`). Neu:
   Anthropic-Bildbloecke → OpenAI-Form `{type: "image_url", image_url: {url:
   "data:<mediatype>;base64,<data>"}}` (Form im Live-Test bewiesen). Die Sperre
   bleibt fuer Modelle mit `bilder: false` (DeepSeek!) voll erhalten.
2. **"vision"-Route:** Default GLM statt SONNET (auch der Budget-Zweig: GLM ist
   billiger als Haiku — die bisherige Verbilligungs-Kaskade entfaellt).
   `lib/meal.ts` ruft mit `fremdErlaubt` auf. /admin-Bildauswahl bietet GLM an.
3. **PDF:** `lib/trainingHistory.ts` verlangt hart ANTHROPIC_API_KEY und
   schickt Anthropic-`document`-Bloecke. Neu ueber die LLM-Schicht:
   bei OpenRouter-Modellen `plugins: [{id: "file-parser", pdf: {engine:
   "mistral-ocr"}}]` + `{type: "file", file: {filename, file_data:
   "data:application/pdf;base64,..."}}` (Form im Live-Test bewiesen,
   ~$0.002/Seite OCR). Der Anthropic-`document`-Weg bleibt fuer Claude-Modelle
   im Code.
4. **Verifikation:** ein echtes Essensfoto durch den meal-Pfad (lokal, echter
   Aufruf) — Zutaten plausibel; ein echtes Trainingsplan-PDF durch den
   Kennenlern-Pfad — Extrakt vollstaendig. ACHTUNG: beides ist mit synthetischen
   Proben getestet, aber nicht mit echten Fotos/PDFs — DAS ist der eigentliche
   Restest dieser Phase.

   **Stand nach der Umsetzung (28.08.2026), ehrlich getrennt:**
   - BELEGT (E2E gegen die echte API, echte App-Pfade): ein MEHRSEITIGES
     Trainingsplan-PDF (3 Seiten) — der Inhalt der letzten Seite steht im
     Extrakt, werte exakt (165/240), serviert von Together; ein PDF OHNE
     JEDE TEXTEBENE (Blockschrift als Vektor-Rechtecke) — mistral-ocr las
     "LTHR 172" korrekt, womit die Engine-Wahl belegt ist (pdf-text faende
     dort nichts); eine gerenderte Teller-Komposition durch den ECHTEN
     analyzeMealPhoto-Pfad — GLM zerlegte in 3 Zutaten mit Gramm
     ("Nudeln 220 g, Tomatensauce 100 g, Erbsen 40 g"), meals-Zeile
     geschrieben, DeepInfra. Drei verschiedene Anbieter in einem Lauf —
     das strict-konforme PDF-Schema ist damit auf Together, Modal UND
     (Bild) DeepInfra/Cloudflare durch.
   - OFFEN, nur vom Nutzer erledigbar: ein ECHTES Tellerfoto (JPEG von der
     Kamera) und ein echtes Fremdplan-PDF. Autonom geht das nicht ohne
     Grenzueberschreitung (private Fotos gehoeren nicht ungefragt an einen
     Drittdienst, ein Download braeuchte eine Freigabe). Beim naechsten
     echten Essensfoto/PDF-Upload nach dem Deploy pruefen: Zutatenliste
     plausibel, Extrakt vollstaendig — die USDA-Suchbegriffe sind nur mit
     gesetztem USDA_API_KEY beurteilbar (lokal fehlt er, alles lief als
     "geschaetzt").

**STOPP nach Phase 3.**

---

## Phase 4 — Rueckfall-Kette: weg von Haiku, laenger warten ist ok

**Befund aus Produktion (14 Tage):** ~100 von ~370 Chat-Aufrufen liefen auf
Haiku direkt bei Anthropic ($2.25 — teurer als alle 272 Flash-Aufrufe zusammen),
OHNE dass irgendeine Modellwahl gesetzt war (`user_model_settings` leer). Das ist
der automatische Rueckfall aus `lib/llm/aufruf.ts` (OpenRouter-Fehler oder
90-s-Frist; Flash hat gemessen p90 ~25 s, Ausreisser 34 s+).

**Warum es ueberhaupt einen Rueckfall braucht:** OpenRouter-Anbieter fallen real
aus (DeepInfra-429 heute live gesehen; DeepSeek-Latenz-Schwanz gemessen). Ohne
Rueckfall bekaeme der Athlet im Chat eine Fehlermeldung. Aber der Rueckfall muss
weder Anthropic noch teuer sein:

1. **Chat-Rueckfall: Flash → GLM** (statt Haiku). Anderes Labor, andere
   Anbieter — deckt einen DeepSeek-/DeepInfra-Ausfall ab. GLM-Chat-Aufruf
   kostet ~$0.003 statt ~$0.03 (Haiku, Faktor 10).
2. **GLM-Pfade (alles andere): Rueckfall → Flash** (umgekehrt, gleiches
   Argument). Bei strukturierten Antworten prueft der Rueckfall die
   Schema-Faehigkeit wie bisher.
3. **Frist rauf:** 90 s → 120 s (Betreiber-Entscheid: lieber warten als teuer).
   Proaktive Pfade duerfen zusaetzlich schlicht scheitern — der naechste Tick
   wiederholt, die Reservierungen geben frei (bestehendes Muster).
4. **Kein automatischer Anthropic-Aufruf mehr.** Faellt OpenRouter KOMPLETT aus:
   ehrliche Fehlermeldung im Chat, proaktiv der naechste Tick. Der
   ANTHROPIC_API_KEY bleibt zwei Wochen als manueller Not-Schalter dokumentiert
   (COACH_CHAT_MODEL / Modellwahl auf /admin koennen jederzeit ohne Deploy auf
   Claude zurueck), danach kann er aus Vercel raus.
5. **Rueckfall sichtbar machen:** Grund in console.error + der Rueckfall ist in
   api_usage ohnehin am Modell ablesbar (gleiches Label, anderes model).
   Erfolgskriterium nach einer Woche: Haiku-Anteil in api_usage = 0, Rueckfall-
   Anteil (GLM unter label chat) unter ~10 %.

**Stand nach der Umsetzung (28.08.2026):** alle fuenf Punkte gebaut.
`rueckfallModellFuer` (modelle.ts) liefert das Gegenmodell (GLM<->Flash,
Pro->GLM, Anthropic->null); frageModell, chatAufruf UND strukturierterAufruf
kreuzen — chatAufruf mit Bild-Gate (ein Foto faellt nie auf Flash),
strukturiert zusaetzlich mit Respekt vor der Plan-Frist (signal.aborted ->
kein Gegenversuch). Frist 120 s. Kein automatischer Anthropic-Aufruf mehr —
belegt per fetch-Mock-Messung (tests/kreuzRueckfall.test.mjs, 8 Faelle) UND
live: eine ungueltige Modell-ID kreuzte in allen drei Transporten echt auf
GLM, die Kostenzeilen tragen model + fallback_from + fallback_grund.
schluesselVorhanden verlangt fuer OpenRouter-Modelle jetzt den eigenen
Schluessel (die alte ODER-Logik haette nach der Reservierung scheitern
lassen). **Not-Schalter-Frist: der ANTHROPIC_API_KEY bleibt bis 11.09.2026
in Vercel** (zwei Wochen ab Umbau); Rueckweg ohne Deploy jederzeit ueber
/admin -> Modellwahl bzw. COACH_CHAT_MODEL.

**STOPP nach Phase 4.**

---

## Phase 5 — Aufraeumen, Guards, Doku, Beobachtung

1. **Guard-Tests erweitert:** kein Pfad ausser der LLM-Schicht kennt Modell-IDs
   (bestehender Guard); neu: kein Task-Default zeigt mehr auf ein
   Anthropic-Modell (ausser als bewusste /admin-Wahl); trainingHistory ohne
   ANTHROPIC_API_KEY-Zwang.
2. **Doku:** CLAUDE.md-Eintrag (Session-Protokoll), DEPLOYMENT.md
   (OpenRouter-only-Betrieb, welche Env-Variablen noch gebraucht werden,
   Not-Schalter-Anleitung), /admin-Hinweistexte.
3. **Beobachtungswoche:** taeglich /admin Kosten-Karte (Erwartung ~$0.15–0.25/Tag
   gesamt statt ~$0.95) und "Letzter Hintergrund-Lauf"; Morgennachrichten auf
   Namens-/Rechtschreib-Wackler pruefen (Befund 3). Bei Qualitaetsproblemen
   einzelne Aufgaben per /admin zurueckstellen — ohne Deploy.

**Stand nach der Umsetzung (28.08.2026):** Punkt 1 gebaut (neuer Test in
routing.test.mjs: kein Task-Default zeigt bei aktivem OpenRouter auf Anthropic,
ueber ALLE_TASK_TYPEN; der trainingHistory-Punkt war seit Phase 3 erledigt und
ist durch multimodalOpenrouter.test.mjs festgenagelt; guard-llm prueft seit
Phase 4 zusaetzlich importierte Anthropic-Konstanten, ganzdatei-weise). Punkt 2
gebaut (CLAUDE.md-Session-Eintrag, DEPLOYMENT.md 12d komplett neu inkl.
Not-Schalter-Anleitung und Beobachtungswoche, /admin-Texte inkl. der veralteten
"alles laeuft auf Haiku"-Budgetzeile). Vestigial aufgeraeumt: die tote
Konstanten-Kette COACH_CHAT/PROACTIVE/BACKGROUND_MODEL ist raus
(merkeTokens-model ist Pflicht — der alte Sonnet-Default haette GLM-Aufrufe zum
Sonnet-Preis gebucht), "(Einfuehrungspreis)" bei Sonnet gestrichen
(Preiserhoehung abgesagt), die Sonnet-Prosa in Routing/Briefing/Coach sagt den
heutigen Stand. Punkt 3 (Beobachtungswoche) liegt beim Betreiber — die
Messpunkte stehen in DEPLOYMENT.md 12d.

---

## Risiken, offen benannt

- **Das Modell ist einen Tag alt.** Die Tests sind Proben, kein Dauerbetrieb.
  Absicherung: jede Aufgabe bleibt per /admin/Env ohne Deploy umstellbar,
  Sonnet/Haiku/Flash bleiben in der Registry, der Batch-Weg bleibt im Code.
- **Anbieter-Ueberlastung in der Anfangszeit** (DeepInfra-429 live gesehen) —
  die Fuenfer-Liste traegt; Notausgang OPENROUTER_PROVIDER.
- **Prosa-Wackler** (ein Namens-Fehler in einer Probe) — Prompt-Massnahme plus
  Beobachtungswoche; die Morgennachricht ist historisch die empfindlichste
  Stelle.
- **Bild-/PDF-Qualitaet an ECHTEN Fotos/PDFs ungetestet** (synthetische Proben
  bestanden) — deshalb eigener Verifikationsschritt in Phase 3.
- **GLM-Caching ueber OpenRouter unbekannt** — Abrechnung ist ueber usage.cost
  korrekt, nur die Vorhersage koennte konservativ zu hoch sein.
- **Ein Restposten bleibt vorerst bei Anthropic bezahlbar:** nichts Automatisches
  mehr — aber wer auf /admin bewusst Sonnet waehlt, zahlt Sonnet. Das ist
  Absicht (Notausgang), keine Luecke.
