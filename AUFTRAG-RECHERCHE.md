# Auftrag: Der Coach soll denken und nachschlagen, nicht Regeln vorlesen

Gemeldet am 31.08.2026: *"manchmal habe ich das Gefühl, dass der AI-Bot nicht wirklich wie ein AI-Bot funktioniert, sondern eher wie ein Bot, welcher einfach nur die Regeln vorliest. Wenn er etwas nicht findet, oder nichts dazu in der Wissenschaft steht, sollte er online nachforschen."*

Dieses Dokument ist der Plan dazu. **Kein Code, keine Migration.** Was hier steht, ist die Diagnose (an echten Daten belegt), die Entscheidungen, die vor dem Bauen fallen müssen, und die Phasen.

---

## 1. Was ich gemessen habe, bevor ich einen Plan geschrieben habe

Gegen den echten Code und die Produktions-Datenbank (nur lesend), 806 Chat-Nachrichten aus dem August, davon 473 vom Coach.

**Die naheliegende Erklärung stimmt NICHT.** Ich hatte erwartet, der Coach weiche oft aus ("dazu liegt mir nichts vor"). Gezählt: **3 von 473 Antworten**. Er weicht praktisch nie aus. Wer nur eine Websuche anbaut, weil er glaubt, der Bot sage ständig "weiss ich nicht", löst ein Problem, das es nicht gibt.

**Was ich stattdessen gefunden habe — drei getrennte Lücken:**

### Lücke A — Er kann seine eigenen Entscheidungen nicht begründen

Die häufigste Frage des Athleten im ganzen Verlauf ist **"warum"**:

> "Warum hast du mir das Schwellentraining auf Mittwoch gelegt?"
> "Warum ist das kcal-Ziel bei 3600? Ich sehe da eher 3000-3200."
> "Warum 3l pro Tag trinken? Das ist enorm viel an einem normalen Ruhetag."
> "Warum passieren diese Fehler? Stützt du dich nicht auf das hinterlegte Framework?"

Das ist die direkte Folge der Architektur, die seit Session 23 bewusst so gebaut ist: **die Engines rechnen, das Modell formuliert.** `lib/gating.ts`, `lib/overload.ts`, `lib/tdee.ts`, `lib/hydration.ts` liefern fertige Urteile in den Kontext, und der Prompt sagt ausdrücklich *"Der Gate-Block ist bereits fertig gerechnet — übernimm ihn, statt selbst abzuleiten."*

Das war richtig und bleibt richtig (der Vorfall, der dazu geführt hat: TSB -58 stand im Kontext, der Coach empfahl trotzdem den Longrun). Aber der Preis ist genau das gemeldete Gefühl: **der Coach ist Sprachrohr einer Rechnung, die er selbst nicht kennt.** Fragt der Athlet nach dem Warum, kann er nur die Regel wiederholen — nicht erklären, warum die Regel so lautet.

Halb gelöst ist es schon: seit Session 41 trägt jede Gate-Wirkung eine Regel-ID (`R-14`) und einen Grund ("HRV zwei Tage deutlich unter Baseline"). Was fehlt, ist die Ebene darunter — **warum sagt R-14 das, und woher weiss man es?**

### Lücke B — Was nicht im Framework steht, wird still erfunden

Aus einer echten Antwort von gestern:

> "Tiefschlaf ist mit 23 % am oberen Rand des normalen Bereichs (13–23 %)"

Diese Bandbreite steht **nirgends** im Referenzdokument. Sie kommt aus dem Modellwissen — unbelegt, undatiert, für den Athleten aber nicht von einer gerechneten Zahl zu unterscheiden. Das ist die stille Variante des Problems und schlimmer als ein ehrliches "weiss ich nicht": das ganze Projekt ist darauf gebaut, dass Trainingslogik **nicht** Modellwissen ist, und hier läuft sie durch die Hintertür wieder ein.

### Lücke C — "Die Wissenschaft" ist ein Dokument ohne Ausgang

Der Athlet hat selbst gefragt:

> "Steht in der Wissenschaft nichts wegen zwei Schwelleneinheiten pro Woche?"

Die Antwort war inhaltlich richtig, aber sie war ein **Referat über das Dokument**, nicht über die Wissenschaft:

> "Es heisst dort wörtlich, man solle es nicht mit dem Block-Modell vermischen."

`docs/TRAININGSWISSENSCHAFT.md` hat 1226 Zeilen und in Abschnitt 18 eine ordentliche Quellenbasis (Seiler, Bakken, Rønnestad, Mountjoy, Mujika …). Aber: **keine DOIs, keine Links, keine Zuordnung Regel → Quelle, kein Stand-Datum.** Der Coach kann "Bakken 2022" sagen und nichts darüber, was drinsteht. Die Brücke zur Literatur existiert — sie ist eine Sackgasse.

### Die Zusammenfassung in einem Satz

> Der Coach ist bei **Daten** exzellent (dafür sind 50 Sessions gebaut worden), bei **Wissen** hat er nur zwei Modi: Dokument zitieren oder unbelegt raten. Der dritte Modus — nachschauen, mit Quelle — fehlt.

**Websuche löst B und C. A löst sie nicht.** Wer nur die Suche anbaut, bekommt einen Vorleser, der jetzt auch Webseiten vorliest.

---

## 2. Was es dazu braucht

### Technisch — geprüft, nicht geraten

| Baustein | Wofür | Kosten |
|---|---|---|
| **Europe PMC REST API** | Sportwissenschaft, Studien, Abstracts, DOIs, MeSH | **kostenlos, kein API-Key**, JSON |
| **Websuche** — eine von: | alles Übrige (Produkte, Rennen, Vereine, Hersteller) | |
| · OpenRouter `web`-Plugin (Parallel Turbo) | | $0.001 / Suche |
| · OpenRouter `web`-Plugin (Exa) | | $0.007 / Suche |
| · Exa direkt | | **20'000 Suchen/Monat gratis**, danach $7/1000 |
| · Tavily direkt | | 1'000/Monat gratis, dann ~$7.50/1000 |
| (Brave hat sein Gratis-Kontingent im Februar 2026 gestrichen) | | |

**Kostenrechnung gegen die echten Zahlen** (`api_usage`, 7 Tage): der Chat kostet heute **$0.0022 pro Aufruf**, bei 151 Aufrufen die Woche über vier Athleten. Alles zusammen liegt bei rund **$12/Monat**.

Bei angenommenen 10-15 % Recherche-Quote sind das ~75 Suchen im Monat:

* Suche selbst: **$0.00 – $0.53** je nach Anbieter
* der zusätzliche Modell-Durchgang, den jede Recherche kostet: ~**$0.23**
* **Gesamt unter $1/Monat**, also unter 10 % Aufschlag.

**Kosten sind hier kein Blocker.** Das ist bemerkenswert — bei den letzten drei Kosten-Runden war es genau umgekehrt.

**Latenz ist der relevantere Preis.** Eine Chat-Antwort dauert heute im Schnitt 21.5 s. Eine Suche legt 2-6 s drauf, plus einen weiteren Modell-Durchgang. Der Athlet wartet dann ~30 s. `maxDuration` (300 s) und `OPENROUTER_FRIST_MS` (120 s) haben reichlich Luft — es ist eine Frage des Gefühls, nicht der Technik.

### Entscheidungen, die du treffen musst — bevor gebaut wird

**E1 — Wie weit darf der Coach ohne Beleg denken?**
Heute sagt der Prompt: *"Nur aus dem Athletenkontext und dem, was er sagt."* Diese Regel ist für **Daten** goldrichtig und bleibt. Für **Wissen** braucht es eine Wahl:

* (a) *streng*: nichts ohne Quelle. Sicher, aber der Coach wird noch steifer.
* (b) *gekennzeichnet* ← mein Vorschlag: er darf allgemeines Sportwissen nutzen, muss es aber als solches markieren ("Faustregel", "gilt als gut belegt", "meine Einschätzung") — und wenn es zählt, nachschlagen.
* (c) *frei*: er redet, wie ein Sprachmodell eben redet. Damit ist die Kernentscheidung des Projekts hinfällig.

**E2 — Welche Quellen zählen?**
Vorschlag: eine kurze Positivliste (Europe PMC/PubMed, ACSM/IOC/EFSA/World Athletics, Fachjournale) für alles Gesundheitsnahe; freie Websuche nur für Sachfragen ohne Gesundheitsbezug (Streckenprofil eines Rennens, welche Schuhe es gibt, wann die Anmeldung öffnet). Die Alternative — überall frei suchen — macht die medizinischen Grenzen des Projekts angreifbar (siehe E3).

**E3 — Die harten Grenzen bleiben, auch mit Suchergebnis.**
Heute gilt: nur vier Supplement-Themen (Protein, Kreatin, Natrium, Koffein), keine Dosierung aus individuellen Gesundheitsdaten, keine Diagnose, kein Eisen ohne Blutwerte. Eine Websuche ist der bequemste Weg, das auszuhebeln ("im Internet steht, Eisen hilft"). **Die Grenze muss über dem Suchergebnis stehen, nicht daneben.**

**E4 — Was gewinnt bei Widerspruch?**
Wenn eine gefundene Studie der gerechneten Engine widerspricht: die **Engine gewinnt**, der Widerspruch wird ausgesprochen. Alles andere macht die Urteile unvorhersehbar und wäre der Rückweg in genau das Verhalten, das Session 23 abgestellt hat. Eine Studie kann eine Framework-Änderung anstossen — durch dich, nicht durch den Coach im laufenden Gespräch.

**E5 — Darf der Coach von sich aus recherchieren?**
Also nachts, ungefragt, zu offenen Fragen des Athleten. Das ist Phase 5 und bewusst zuletzt: erst muss stehen, dass er auf Zuruf gut recherchiert.

### Sicherheit — das ist neu für dieses Projekt

Eine Webseite ist **fremder Text mit einer Absicht**. Bisher war die einzige derartige Fläche der Kalendertitel, und dafür gibt es schon eine Prompt-Regel. Suchergebnisse sind eine andere Grössenordnung, und der Coach hat **rund 30 schreibende Operationen** auf die Daten des Athleten.

Der etablierte Schutz dagegen ist das **Dual-LLM-Muster**: ein *quarantäniertes* Modell liest den fremden Text und hat **keine Werkzeuge**; es gibt nur eine strukturierte Zusammenfassung zurück. Das privilegierte Modell (der Coach) sieht die Rohseite nie.

Das passt genau auf die vorhandene Architektur — `lib/llm/strukturiert.ts` macht schon so einen schema-gebundenen Aufruf ohne Werkzeuge (die KI-Zweitmeinung von gestern läuft darüber).

---

## 3. Die Phasen

Nach Projektmuster: **Stopp nach jeder Phase**, kleine einzeln revertierbare Commits.

### Phase 1 — Die Erlaubnis (kein Dienst, kein Geld, sofort spürbar)

Das ist die Phase, die das gemeldete Gefühl am direktesten trifft — und sie braucht **keine Websuche**.

* Der Prompt trennt **Daten** von **Wissen**. Für Daten bleibt "nur aus dem Kontext" hart. Für Wissen kommen drei Stufen mit Pflicht zur Kennzeichnung: *gerechnet* (Engine, gilt) — *belegt* (Framework/Quelle, mit Fundstelle) — *Einschätzung* (allgemeines Sportwissen, ausdrücklich als solche markiert).
* Der Coach muss **die Rechnung erklären können**, wenn er nach dem Warum gefragt wird: welche Grösse, welche Schwelle, welche Regel-ID — die Bausteine liegen bereits in `gating.ts` und `overload.ts`, sie werden heute nur nicht ausgespielt.
* Die Erlaubnis, bei einer echten Wissensfrage **eine eigene Meinung zu haben** statt das Dokument zu referieren.

*Ergebnis:* der Coach klingt wie jemand, der versteht, was er sagt. Kostet null.

### Phase 2 — Nachschlagen auf Zuruf

* Ein Rechercheweg, **nicht** als 15. Werkzeug: `consult_framework` bekommt einen zweiten Zweig. Die Reihenfolge ist damit erzwungen (erst das eigene Dokument, dann nach draussen), und es kostet keine zusätzliche Werkzeug-Definition im Prefix jeder Nachricht.
* Zwei Quellwege: **Europe PMC** für alles Wissenschaftliche (gratis, DOI, Abstract), Websuche für Sachfragen.
* Der Abruf läuft **quarantäniert**: eigener schema-gebundener Aufruf ohne Werkzeuge, zurück kommen Aussage + Quelle + Datum + Einschätzung der Belastbarkeit. Der Coach sieht nie die Rohseite.
* Die Grenzen aus E3 stehen **im Prompt über dem Ergebnis**, nicht daneben.

*Ergebnis:* "Steht in der Wissenschaft nichts wegen zwei Schwelleneinheiten?" wird mit einer Studie samt Jahr und Fundstelle beantwortet, nicht mit einem Dokument-Zitat.

### Phase 3 — Was gefunden wurde, bleibt

* Ein Recherche-Speicher (eine Tabelle) mit Frage, Antwort, Quelle, Datum, Athlet oder allgemein.
* Zweimal dieselbe Frage kostet einmal. Wichtiger als das Geld: **zwei Athleten bekommen dieselbe Antwort**, und der Coach widerspricht sich nicht selbst.
* Ein Treffer ist **nicht** automatisch Framework. Er bleibt als "recherchiert, Quelle X, Stand Y" gekennzeichnet — das ist die dritte Kategorie neben *gerechnet* und *Framework*, und sie muss sichtbar bleiben.
* Auf `/admin` sichtbar: was wurde gesucht, was kam zurück, was hat es gekostet. Ohne das ist eine schlechte Recherche von einer guten nicht zu unterscheiden.

### Phase 4 — Die Brücke von der Regel zur Evidenz

* Die Regel-IDs (`R-01` … `R-52`) bekommen ihre Quellen — die Namen stehen bereits in Abschnitt 18, sie sind nur keiner Regel zugeordnet.
* Wo eine Quelle fehlt, wird sie einmalig über Europe PMC gesucht und mit DOI hinterlegt.
* Der Coach kann dann die ganze Kette: *"Ich habe die harte Einheit rausgenommen, weil deine HRV zwei Tage 1,5 SD unter deiner Norm lag (R-14). Die Regel kommt aus … , und hier ist die Studie dahinter."*
* **Nebeneffekt, der über den Chat hinausgeht:** das Framework bekommt Belegtiefe, und es wird sichtbar, welche Regeln gut belegt sind und welche Best Practice sind. Abschnitt 18 sagt das für Fussball, MX und Hyrox heute schon — pro Regel weiss es niemand.

### Phase 5 — Der Coach recherchiert von sich aus

* Bleibt im Gespräch eine Frage offen, oder taucht ein Muster auf, für das das Framework nichts hat: eine Recherche im Hintergrund, gedeckelt (eine pro Athlet und Tag), Ergebnis im Morgengruss oder als geplante Nachricht.
* Läuft über den vorhandenen proaktiven Lauf, keine neue Zeitsteuerung.
* **Ausdrücklich zuletzt.** Ungefragte Recherche ist erst sinnvoll, wenn Phase 2 im Alltag gut ist.

---

## 4. Was das bringt

**Konkret, an den gemessenen Fällen:**

| Heute | Nachher |
|---|---|
| "Es heisst dort wörtlich …" | "Bei Amateuren ist eine Schwelleneinheit die Referenz — das Double-Threshold-Modell ist an Eliteathleten untersucht (Kelemen 2023, Review). Für dich heisst das …" |
| "Tiefschlaf 23 % ist am oberen Rand (13–23 %)" | dieselbe Zahl, aber mit Fundstelle — oder ehrlich als Faustregel gekennzeichnet |
| "Warum hast du mir das Schwellentraining auf Mittwoch gelegt?" → Regel wiederholen | die Kette bis zur Studie, in zwei Sätzen |
| Frage ausserhalb des Frameworks → Modellwissen oder Ausweichen | nachgeschlagen, mit Quelle und Datum |

**Und was es strukturell bringt:**

* Das Framework hört auf, ein Standbild zu sein. Es bekommt einen Ausgang und wächst mit — kontrolliert, mit Provenienz, nicht durch stilles Modellwissen.
* **Weniger Halluzination, nicht mehr.** Das klingt gegenläufig, ist aber der Kern: heute erfindet der Coach Referenzbereiche, weil er keinen Weg hat, sie nachzuschlagen. Ein Rechercheweg plus Kennzeichnungspflicht macht die unbelegte Zahl zur Ausnahme statt zum Normalfall.
* Vertrauen. Der Athlet hat schon einmal gefragt, ob sich der Coach überhaupt aufs Framework stützt. Eine nachprüfbare Antwort ist die einzige Antwort darauf.

**Was es NICHT bringt — ehrlich:**

* Der Coach wird dadurch nicht besser darin, den Plan zu machen. Die Planqualität hängt an den Engines und am Framework, nicht an der Suche.
* Es wird **langsamer**, wenn er sucht (~30 s statt ~21 s). Das ist der eigentliche Preis, nicht das Geld.
* Ein Suchergebnis ist nicht wahr, nur weil es gefunden wurde. Phase 2 muss die Belastbarkeit mitbewerten, sonst tauschen wir Modellwissen gegen Blogwissen — was schlechter wäre.
* Es löst keinen der bekannten offenen Punkte (CalDAV-Wiederholungen, `plan-review`-Arithmetik).

---

## 5. Bewusst NICHT vorgesehen

* **Kein OpenRouter `web`-Plugin als Dauerzustand.** Das Plugin sucht bei *jeder* Anfrage, nicht auf Zuruf — das wäre bei jeder Nachricht eine Suche, also zehnmal so teuer für Ergebnisse, die meistens niemand braucht. Recherche muss eine Entscheidung sein.
* **Kein eigenes 15. Werkzeug**, solange ein zweiter Zweig an `consult_framework` reicht. Werkzeug-Definitionen kosten bei jeder Nachricht, und die Trefferquote der Werkzeugauswahl sinkt mit der Anzahl.
* **Kein automatisches Fortschreiben des Frameworks.** Ein Suchergebnis ändert nie eine Engine-Regel. Das Referenzdokument bleibt deine Entscheidung.
* **Keine freie Websuche zu Gesundheitsthemen ohne Positivliste** (E2/E3).
* **Kein RAG über den Athletenverlauf.** Danach klingt die Meldung, es ist aber ein anderes Problem — der Verlauf ist schon gelöst (Fenster, Verdichtung, Gedächtnis).

---

## 6. Reihenfolge und Aufwand

| Phase | Aufwand | Migration | Externer Dienst | Sofort spürbar |
|---|---|---|---|---|
| 1 Erlaubnis + Erklärbarkeit | klein | nein | nein | **ja, am stärksten** |
| 2 Nachschlagen auf Zuruf | mittel | nein | Europe PMC (gratis) + Suche | ja |
| 3 Speicher + Sichtbarkeit | mittel | **ja** | nein | mittelbar |
| 4 Regel → Evidenz | gross (Fleiss) | nein | Europe PMC | mittelbar |
| 5 Proaktive Recherche | klein | nein | nein | ja |

**Ich würde mit Phase 1 anfangen** — sie kostet nichts, braucht keinen Dienst und keine deiner Entscheidungen ausser E1, und sie trifft das gemeldete Gefühl am direktesten. Wenn danach immer noch "liest Regeln vor" gilt, war die Diagnose falsch, und das wüssten wir vor dem ersten Franken und der ersten Migration.

---

## 7. Entscheidungen (getroffen am 31.08.2026)

| | Entscheidung | Folge |
|---|---|---|
| **E1** Wissensstufe | **(b) gekennzeichnet** | Der Coach darf allgemeines Sportwissen nutzen, muss es aber als Einschätzung markieren. Umgesetzt in Phase 1. |
| **E2** Quellen | Positivliste für Gesundheitsthemen, freie Suche nur für Sachfragen | Gilt ab Phase 2 |
| **Suchanbieter** | **OpenRouter-Plugin auf Zuruf** | Kein zusätzlicher API-Schlüssel. Wichtig: das Plugin sucht normalerweise bei *jeder* Anfrage — es muss also gezielt pro Aufruf zugeschaltet werden, nicht global im Modell-Slug (`:online`). Europe PMC läuft daneben als eigener, kostenloser Weg. |
| **Start** | **Phase 1 zuerst** | erledigt, siehe unten |
| **Phase 4** | noch offen | wird nach Phase 2 neu beurteilt |

---

## 8. Stand der Umsetzung

### Phase 1 — erledigt am 31.08.2026

Reine Prompt-Änderung in `lib/coach.ts`, **kein neuer Dienst, keine Migration, keine neue Abhängigkeit.**

Vorab am Code geprüft und dabei bestätigt, dass Phase 1 wirklich ohne Kontext-Änderung auskommt: die Herleitungen liegen **bereits** im Kontext und wurden nur nicht ausgespielt —

* `lib/gating.ts` rendert Grund **und** Regel-ID: `Volumen -15 % (Stress 8/10) [R-15]`
* der Ernährungsblock trägt `rationale` und `trainingSummary` ("Grundlage: …")
* die Belastbarkeit trägt ihre `begruendung` (aus welchen Anteilen der Wert entsteht)

Drei Eingriffe:

1. **`## Woher deine Aussagen kommen`** trennt jetzt ausdrücklich **Daten** von **Wissen**. Für Daten (Trainings, Messwerte, Beschwerden, Termine, Mahlzeiten) bleibt "nur aus dem Kontext" unverändert hart — das ist die Anti-Halluzinations-Regel aus Session 3 und sie wird nicht angetastet.
2. **Neuer Abschnitt `## Was du weisst, und wie sicher`** — die drei Stufen *gerechnet / belegt / Einschätzung* mit Kennzeichnungspflicht, samt dem echten Vorfall als Begründung (die erfundene 13–23-%-Tiefschlaf-Bandbreite). Bei Widerspruch gewinnt die obere Stufe; widerspricht das Wissen dem gerechneten Urteil, wird es ausgesprochen, gehandelt wird nach dem Urteil (E4).
3. **Neuer Abschnitt `## Warum, nicht nur was`** — die Herleitung in eigenen Worten statt der Regelnummer, Regel-IDs nur auf ausdrückliche Nachfrage, ehrlich sagen was unsicher ist, und angezweifelte Zahlen prüfen statt verteidigen.

**Kosten:** +2'576 Zeichen (~+716 Tokens) im System-Prompt, der von 19'157 auf 21'733 Zeichen wächst. Das ist **ein** Cache-Eintrag, den sich alle Athleten teilen (seit dem Umbau in Session 49 liegt der Suffix in einem eigenen Block) — also einmalig, nicht pro Nachricht und nicht pro Athlet.

**Geprüft:** Typecheck sauber, Lint auf `lib/coach.ts` sauber, die sechs prompt-nahen Testdateien 65/65 grün, alle bestehenden Vorfall-Regeln nachweislich unverändert vorhanden (Stichprobe: "55 Km/h Schnitt", "noch nicht vorgeladen", "DEINE EIGENEN FRUEHEREN ANTWORTEN"). Keine Umlaute in den neuen Prompt-Zeilen — der Prompt ist durchgängig in ASCII-Umschreibung geschrieben, und das bleibt so.

**Was sich damit NICHT beurteilen lässt:** ob das Modell die drei Stufen im echten Gespräch tatsächlich kennzeichnet und ob die Warum-Antworten besser werden. Das ist eine Formulierungsfrage und zeigt sich erst im Betrieb — dieselbe Grenze wie bei jeder Prompt-Änderung in diesem Projekt.

**Woran du es merken solltest:** frag den Coach eine reine Wissensfrage ohne Datenbezug ("wie viel Tiefschlaf ist eigentlich normal?") und eine Warum-Frage zu einer seiner Entscheidungen. Erwartung: bei der ersten eine gekennzeichnete Einschätzung statt einer Zahl, die wie gemessen aussieht; bei der zweiten die Kette (Wert → Schwelle → Folge) statt einer Regelnummer oder eines Framework-Zitats.

**Zur Commit-Historie, offen benannt:** die Prompt-Änderung selbst steckt nicht in einem eigenen Commit, sondern in **`de03eab` ("Vier weitere Zyklus-Brueche …")**. Im selben Arbeitsverzeichnis lief zeitgleich eine zweite Sitzung an der Athletinnen-/RED-S-Arbeit und hat `lib/coach.ts` mitcommittet, während meine Zeilen darin standen — dieselbe Falle wie in Session 52, nur in der anderen Richtung. Den fremden Commit habe ich **bewusst nicht umgeschrieben** (er war zwar noch nicht gepusht, aber die andere Sitzung arbeitet aktiv weiter; ein Rebase hätte ihr die Arbeit unter den Füssen weggezogen). Wer später `git log -S "Was du weisst"` fährt, landet also bei einem Zyklus-Commit — deshalb steht es hier.

**Lehre für parallele Sitzungen in diesem Repo:** getrennte Worktrees nutzen, oder beim Committen die eigenen Dateien einzeln nennen. Ein `git add` auf ein ganzes Verzeichnis nimmt die halbfertige Arbeit der anderen Sitzung mit.

### Phasen 2–5 — offen
