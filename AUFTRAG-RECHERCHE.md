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

### Phase 2 — erledigt am 31.08.2026

Neues `web/lib/recherche.ts`, zweiter Zweig an `consult_framework`, Erweiterung der Provider-Schicht um `webSuche`. **Keine Migration, keine neue Abhängigkeit, kein zusätzlicher API-Schlüssel.**

**Zwei Wege, und der Unterschied ist nicht kosmetisch.** Live gemessen mit derselben Frage („wie viel Tiefschlaf ist normal?"):

| | Quellen |
|---|---|
| freie Websuche | barmer.de, focus.de, dak.de, **brain-effect.com** (ein Nahrungsergänzungs-Shop) |
| mit Fachdomain-Filter | pmc.ncbi.nlm.nih.gov, pubmed.ncbi.nlm.nih.gov, ncbi.nlm.nih.gov |

Ein Coach, der über Supplemente spricht, darf keinen Verkäufer als Beleg zitieren. Deine E2-Entscheidung war damit nicht Vorsicht, sondern Notwendigkeit. Daraus die Aufteilung:

* **Wissenschaft** (alles Gesundheitsnahe) → Europe PMC, kostenlos und ohne Schlüssel. Findet sich dort nichts, folgt eine Websuche **ausschliesslich auf Fachdomains** (PubMed, PMC, Cochrane, WHO, EFSA, ACSM, World Athletics).
* **Sache** (Ausrüstung, Termine, Veranstaltungen) → freie Websuche.

**Wer die Art wählt, ist die wichtigste Sicherung:** nicht das Modell allein. Es schlägt eine Art vor, aber eine Regel stuft auf Wissenschaft **hoch**, sobald Gesundheitsbegriffe in Frage oder Suchbegriff vorkommen. Herunterstufen kann es nie. Ohne das könnte es die Positivliste umgehen, indem es „sache" wählt — und genau dann käme der Supplement-Shop zurück.

**Quarantäne gegen eingebettete Anweisungen:** der Abruf läuft über `strukturierterAufruf`, und der kennt keine Werkzeuge. Das Modell, das den fremden Text liest, kann also nichts auslösen und gibt nur eine schemagebundene Zusammenfassung zurück. Der Coach mit seinen ~30 Schreiboperationen sieht die Rohseite nie. Das ist das Dual-LLM-Muster — der einzige Schutz, der strukturell wirkt statt auf Wohlverhalten zu hoffen.

**Keine erfundenen Studien:** bei Wissenschaft kommen die Fundstellen aus **unserem** Europe-PMC-Abruf. Das Modell nennt nur die Nummern der Treffer, die es benutzt hat; eine Nummer ausserhalb der Liste fällt weg. Titel, Jahr und DOI kann es damit nicht erfinden — höchstens die falsche von sechs echten wählen.

#### Fünf Funde, die es nur gab, weil vor dem Bauen live geprüft wurde

1. **Sortierung nach Zitationen ist unbrauchbar.** `sort=CITED desc` liefert für eine Schlaf-Frage die „Heart Disease and Stroke Statistics" — hoch zitiert, thematisch komplett daneben. Die Standardsortierung trifft das Thema. Ohne diesen Test hätte der Coach themenfremde Studien zitiert.
2. **Der `PUB_TYPE:"Review"`-Filter greift über diesen Endpunkt gar nicht** — die Treffer bleiben identisch. Ihn mitzuschicken hätte vorgetäuscht, dass nur Reviews kommen.
3. **Die Plugin-Kollision.** PDF-Auswertung und Websuche sind beide OpenRouter-`plugins`. Sie standen kurzzeitig als zwei getrennte Spreads da — und zwei Spreads mit demselben Schlüssel löschen einander lautlos. Ein PDF *mit* Websuche hätte eines von beidem verloren, ohne Fehler. Jetzt bauen beide **eine** Liste an einer Stelle.
4. **„Belastbarkeit hoch" bei null Fundstellen.** Im ersten Live-Lauf antwortete das Modell völlig korrekt „die Fundstellen enthalten dazu keine Angaben" — und stufte sich im selben Atemzug auf *hoch* ein. Der Text war ehrlich, das Etikett daneben. Die Einstufung gehört deshalb nicht dem Modell: keine benutzte Fundstelle, kein Ergebnis.
5. **Europe PMC beantwortet Referenzbereiche systematisch nicht.** „Wie viel Tiefschlaf ist normal" ist Lehrbuch- und Leitlinienwissen, keine Studienaussage. Ohne den Fachdomain-Rückfall hätte ausgerechnet die Frage nichts geliefert, die diesen Auftrag ausgelöst hat.

#### Der Beleg, dass es das ursprüngliche Problem löst

Die erfundene Zahl aus Lücke B, jetzt durch den echten Werkzeug-Pfad:

> „Nach einem NCBI-Lehrbuch entfällt auf Stage 3 ca. 3–8 % und auf Stage 4 ca. 10–15 %, zusammen also etwa **13–23 %** Slow-Wave-Sleep … Metaanalyse mit 169 Studien und 5273 Teilnehmenden … nimmt mit dem Alter um etwa 2 Prozentpunkte pro Lebensdekade ab … als grobe Orientierung, mit hoher individueller Streuung."

Die Zahl war also richtig — der Coach hatte sie nur aus dem Bauch. Jetzt hat er sie mit Quelle, mit Altersabhängigkeit und ehrlich als Orientierung gekennzeichnet.

#### Kosten und Latenz, gemessen

| | Kosten je Recherche | Dauer |
|---|---|---|
| Wissenschaft, Treffer in Europe PMC | ~$0.0006 (Suche gratis) | 4–10 s |
| Wissenschaft mit Fachdomain-Rückfall | ~$0.008 | bis 25 s |
| Sache (freie Websuche) | ~$0.0075 | ~5 s |

Bei ~75 Recherchen im Monat liegt das **unter $0.50** — gegen rund $12/Monat Gesamtkosten. Der spürbare Preis ist die Latenz, nicht das Geld: mit Rückfall wartet der Athlet bis zu 25 s statt der üblichen 21 s für eine Chat-Antwort.

**Warum das Plugin pro Aufruf zugeschaltet wird und nicht global über `:online`:** es sucht sonst bei *jeder* Anfrage, also auch bei „wie war mein Lauf". Bei ~21 Chat-Nachrichten am Tag wäre das ein Vielfaches der heutigen Gesamtkosten für Ergebnisse, die niemand braucht.

#### Geprüft

Typecheck, Lint und `next build` (inklusive `guard-llm.mjs`, der SDK-Clients und hartkodierte Modell-IDs ausserhalb der Provider-Schicht verbietet) sauber. 13 Unit-Prüfungen, darunter die Regression, dass eine reine PDF-Auswertung sich exakt wie vorher verhält. Ende-zu-Ende über den **echten** Werkzeug-Pfad gegen die echte Literaturdatenbank und das echte Modell, fünf Fälle: Studienlage, Referenzbereich, Hochstufung trotz „sache", freie Websuche, und der unveränderte Abschnitts-Weg. Kein Import-Zyklus (im Projekt schon einmal zur Laufzeit `undefined` geworden).

**Ein eigener Fehler unterwegs:** ich hatte Backticks in den System-Prompt geschrieben — und der Prompt *ist* ein Template-String. Das hat ihn vorzeitig beendet. Vom Test gefangen, nicht vom Typecheck, weil ich nach dem Edit nicht erneut geprüft hatte.

**Nicht verifizierbar:** ob der Coach das Werkzeug im echten Gespräch zum richtigen Zeitpunkt aufruft und einen brauchbaren englischen Suchbegriff bildet. Die Trefferqualität hängt spürbar am Suchbegriff — das ist die eigentliche offene Frage dieser Phase.

### Phase 3 — erledigt am 31.08.2026

Neue Tabelle `recherche_cache` (Migration `0082`, lokal **und** produktiv angewendet), neues `web/lib/rechercheCache.ts`, Karte auf `/admin`.

**Ehrlich zum Nutzen, vorab gemessen:** über 333 Athleten-Nachrichten im August (vier Athleten) gab es **eine** Frage, die eine Recherche ausgelöst hätte — gegen **sechs** Fragen der Art „warum hast du X entschieden". Der Speicher spart bei diesem Volumen Rappen. Ich habe das vorgelegt und empfohlen, Phase 4 vorzuziehen; die Entscheidung war „erst 3, dann 4". Der Speicher wird interessant, wenn mehr Tester dazukommen — dann greift vor allem die zweite Zusage.

**Zwei Ebenen, weil sie Verschiedenes sparen:**

* **A — der Europe-PMC-Abruf.** Braucht keine Tabelle: eine Zeile `next: { revalidate: 7 Tage }` am `fetch`, exakt nach dem Vorbild von `lib/foodDb.ts`. Spart einen HTTP-Abruf und schont ein fremdes Kontingent.
* **B — die ausgewertete Antwort.** Das ist das Geld *und* die Konsistenz. Dafür die Tabelle.

**Global, ohne `user_id`** — die Antwort ist per Konstruktion athletenunabhängig (der Rechercheaufruf bekommt keinen Athletenkontext). Nur so ist die Zusage „zwei Athleten bekommen dieselbe Antwort" überhaupt erfüllbar. Daraus folgt zweierlei: die Tabelle gehört **nicht** in `EXPORT_TABELLEN` (der Test dort prüft beide Richtungen), und Personenbezogenes darf gar nicht erst hinein — dafür sorgt ein Aufnahmefilter, nicht die Tabelle.

#### Die Normalisierung ist der Kern, und sie tut bewusst wenig

Der teuerste denkbare Fehler dieses Moduls: zwei verschiedene Fragen auf denselben Schlüssel abbilden. Der Athlet bekäme eine mit DOI belegte Antwort auf eine Frage, die er nie gestellt hat — und nichts daran sähe falsch aus. Ein *verpasster* Treffer kostet dagegen Bruchteile eines Rappens. Diese Asymmetrie bestimmt jede Entscheidung.

**Angewendet:** Unicode-Normalform, Kleinschreibung, Mehrfach-Leerzeichen, Randsatzzeichen, Umlaut-Faltung (das Projekt führt selbst beide Schreibweisen nebeneinander).

**Bewusst NICHT angewendet**, mit je einem Gegenbeispiel aus genau diesem Fachgebiet:

| Naheliegend | Warum es hier falsch wäre |
|---|---|
| Wortreihenfolge sortieren | *„niedriger Ruhepuls bei hoher HRV"* und *„niedrige HRV bei hohem Ruhepuls"* sind als Wortmenge identisch — fachlich das Gegenteil. Das erste ist gute Erholung, das zweite die Signatur, auf die `lib/overload.ts` reagiert. Der Speicher würde einer Warnfrage die Entwarnung ausliefern. |
| Stoppwörter entfernen | Killt die Negation: *„unbedenklich"* vs. *„nicht unbedenklich"*. |
| Zahlen normalisieren | *„bei 60 kg"* und *„bei 90 kg"* sind verschiedene Fragen. |
| Stemming, Synonyme, Ähnlichkeit | Erhöht die Trefferquote und genau damit das Risiko oben. |

**Ehrlich:** *„Wie viel Tiefschlaf ist normal?"* und *„Wieviel Tiefschlaf braucht man?"* trifft diese Funktion **nicht** zusammen. Das ist der bewusst gezahlte Preis.

#### Vier weitere Schutzregeln

1. **Klartext-Gegenprobe.** Der Schlüssel ist ein Hash, aber bei einem Treffer werden Frage, Suchbegriff und Art zusätzlich byteweise verglichen. Praktisch unwahrscheinlich, im Schadensfall aber genau die Sorte Fehler, die niemand bemerkt.
2. **Ein „nichts gefunden" wird NIE gespeichert.** Das kann an einem schlechten Suchbegriff, einem Netzfehler oder einem Anbieterausfall liegen — 90 Tage festgeschrieben hiesse, eine beantwortbare Frage dauerhaft als unbeantwortbar zu markieren.
3. **`REGEL_VERSION` steckt im Schlüssel.** Ändern sich Anweisungen, Schema oder Deckelungsregeln, entwertet der Deploy den Bestand von selbst — sonst lieferte der Speicher wochenlang Antworten nach der alten Regel, ein Fehler, der sich selbst versteckt.
4. **Alter im Ergebnis.** Kam die Antwort aus dem Speicher, steht ihr Alter im Kopf: bei einer Sachfrage ist „gestern nachgeschlagen" eine andere Aussage als „gerade eben".

#### Ein Zwischenfall bei der Migration, der Schaden verhindert hat

`npm run db:generate` erzeugte **nicht nur** meine Tabelle, sondern zusätzlich:

```sql
ALTER TABLE "users" DROP COLUMN "password_hash";
ALTER TABLE "users" DROP COLUMN "token_version";
```

Das ist die Arbeit der parallel laufenden Supabase-Auth-Sitzung, die ihren Drop **bewusst nicht** als Migration führt, sondern in `db/nach-deploy/` — weil er erst nach bewiesenem Deploy laufen darf (die Drei-Schritt-Regel aus CLAUDE.md, bezahlt mit zwei Ausfällen). Ein automatisch erzeugter Drop hätte genau das ausgehebelt.

Behoben: die Migration ist **von Hand geschrieben** und enthält nur `CREATE TABLE`, `CREATE INDEX` und `ENABLE ROW LEVEL SECURITY`. Der Snapshot ist „Stand 0081 **plus** meine Tabelle" — `password_hash` bleibt darin, damit die andere Sitzung ihren Drop später sauber generieren kann. Nachgeprüft: in beiden Datenbanken ist die Spalte unversehrt.

**RLS musste von Hand hinein.** Migration `0075` lief einmalig über die damals vorhandenen Tabellen; eine neue erbt über `ALTER DEFAULT PRIVILEGES` nur den Rechte-Entzug, **nicht** das RLS-Flag. `tests/rlsRiegel.test.mjs` („jede Tabelle in public hat RLS aktiv") wäre sonst gefallen. Nach 0075 legt keine Migration mehr eine Tabelle an — es gab keinen Präzedenzfall im Repo. In Produktion gegengeprüft: RLS aktiv, **0 offene anon-Rechte**.

#### Ein falsches Grün, das fast durchgegangen wäre

Die Speicher-Tests waren beim ersten Lauf grün — ohne irgendetwas zu prüfen. Die Testumgebung hatte keine `DATABASE_URL`, und `liesAusCache` schluckt Datenbankfehler bewusst und meldet still „kein Treffer". Damit ist *jede* Erwartung „hier ist noch nichts" trivial erfüllt. Aufgefallen ist es nur, weil ein Test direkt in die Tabelle schreibt und deshalb laut wurde.

Ursache war ein **statischer** Import: er wird gehoistet und lief vor dem Setzen der Variable. Behoben mit durchgehend dynamischen Projekt-Importen (das Muster von `tests/kontoExport.test.mjs`) **plus** einem eigenen Test „die Datenbank ist wirklich erreichbar", der genau diese Klasse künftig fängt.

#### Geprüft

20 Prüfungen, davon 10 gegen die echte lokale Datenbank über die tatsächlichen Schreibpfade: schreiben und wiederfinden, eine andere Frage trifft nicht, dieselbe Frage als andere Art trifft nicht, zweimal schreiben legt nichts doppelt an, ein Fehlschlag wird nicht gespeichert, Persönliches wird nicht abgelegt — und eine künstlich erzeugte Kollision wird nachweislich erkannt und verworfen (die Meldung erschien im Lauf). Lint und Kodierung sauber.

**`npm run build` konnte nicht durchlaufen**, und zwar aus fremdem Grund: `lib/sync.ts` ruft `syncWahooForUser`, und `lib/wahoo.ts` ist eine noch untracked, in Arbeit befindliche Datei der Parallel-Session. Mein Code ist davon nicht betroffen (er erscheint in keiner Fehlermeldung), aber der Build ist bis dahin blockiert.

### Phase 4 — erledigt am 31.08.2026

Neues `web/lib/regelEvidenz.ts`, dritter Zweig an `consult_framework`, ein Satz im System-Prompt. **Keine Migration, kein Dienst.**

Für jede der **zehn Regeln, die im Code tatsächlich Entscheidungen treffen** (R-07, R-11 bis R-16, R-23, R-41, R-43) wurde die Primärquelle gesucht — und anschliessend von einem zweiten, adversarischen Durchgang gegen Crossref geprüft: existiert die DOI, und trägt die Arbeit die Regel wirklich oder nur das Thema?

#### Das Ergebnis ist ernüchternd, und genau deshalb wertvoll

| | |
|---|---|
| DOIs geprüft, alle existieren (**keine erfunden**) | **10 von 10** |
| Quellen, die die Regel **wirklich tragen** | **3** — R-07, R-13, R-16 (Beleglage *mittel*) |
| Quellen, die nur das **Thema** berühren | **7** (Beleglage *dünn*) |
| Regeln mit **guter** Beleglage | **0** |

**Die konkreten Schwellen der Trainingssteuerung — „1,5 SD", „zwei Tage in Folge", „drei Wochen", „50–70 %" — sind überwiegend Konvention und Praxiserfahrung, keine gemessenen Werte.** Das Referenzdokument sagt das für Fussball, MX und Hyrox bereits selbst („als Best Practice statt wissenschaftlich belegt kennzeichnen"); für die Kernregeln der täglichen Steuerung war es bis hierher unbekannt.

Das ist kein Mangel des Frameworks. Es ist die ehrliche Antwort auf die Frage, die dein Athlet im Juli gestellt hat: *„warum passieren diese Fehler? stützt du dich nicht auf das hinterlegte Framework?"*

#### Zwei inhaltliche Funde, die über diese Phase hinausgehen

1. **R-12 wird von der gefundenen Arbeit teilweise widerlegt.** Bellenger et al. (2016, Meta-Analyse über 27 Studien, DOI `10.1007/s40279-016-0484-2`) finden, dass ein HRV-Anstieg sowohl bei positiver Anpassung *als auch* bei Overreaching auftritt — und dass die Ruhe-HRV bei Overreaching „largely unaffected" bleibt. **Abschnitt 5.2 des Referenzdokuments unterstellt die andere Richtung** (HRV fällt unter die Baseline). Die Zwei-Signal-Bedingung der Regel ist dadurch vernünftiger, als sie begründet war — belegt ist sie trotzdem nicht.
2. **Abschnitt 18 enthält keine einzige Quelle zum HRV-Monitoring.** Weder Buchheit noch Plews noch Kiviniemi noch die HRV-gesteuerten Studien. Mehrere Kernregeln (R-11, R-12, R-13, R-14) beruhen darauf. Die Quellenbasis deckt das Thema, auf dem die tägliche Steuerung steht, schlicht nicht ab.

Beides gehört ins Referenzdokument — das ist deine Entscheidung, nicht meine, und deshalb hier nur benannt.

#### Wie der Coach es nutzt

* **Ein Satz im System-Prompt** (`EVIDENZ_HINWEIS`) nennt die Gesamtlage: Schwellen sind überwiegend Konvention, die Regeln gelten trotzdem, aber bei einer Warum-Frage wird ehrlich gesagt, worauf die Zahl beruht. Er steht dort, weil er für *jede* Warum-Frage gilt.
* **Die Einzelbelege kosten nichts im Prefix.** Sie kommen über `consult_framework` mit einer Regelnummer — mit DOI **und** mit der Angabe, wo die Quelle die Regel *nicht* deckt. Dieses Feld ist das wertvollste der ganzen Datei, und ein Test erzwingt, dass es nie leer ist.
* **Bewusst nur die zehn wirkenden Regeln**, nicht alle 52. Die übrigen sind Prosa ohne Code-Wirkung; sie zu belegen wäre Fleissarbeit ohne Nutzen — und jede Zeile ist Text, den jemand pflegen muss.

#### Geprüft

11 Prüfungen, darunter: jede DOI hat die Form `10.xxxx/...`, eine Beleglage besser als „keine" ohne Quellenangabe ist unmöglich, die Grenze muss mitgehen, die Einstufung wird im Text ausgeschrieben statt geschönt — und die Regression, dass die beiden bestehenden Wege des Werkzeugs unverändert funktionieren. Lint und Kodierung sauber.

### Phase 5 — geprüft und bewusst NICHT gebaut (31.08./01.09.2026)

Entworfen und von drei Skeptikern zerlegt (Lärm, Korrektheit, Ausführung). **Alle drei kamen auf „hält nicht stand" bzw. „nur mit Änderung", und der Entwurf selbst kam zum Schluss: es gibt keinen tragfähigen Auslöser.** Das ist das Ergebnis der Phase, nicht ihr Ausfall.

#### Der Killer ist das Zeitbudget

Die einzige Variante, die inhaltlich vertretbar schien — eine Zeile im Morgengruss, wenn der ohnehin rausgeht — liegt im proaktiven Lauf **vor** dem Morgengruss. Gemessen über 7 Tage in Produktion:

| | |
|---|---|
| Garmin-Sync | 11–25 s |
| Zweitmeinung | max 17.2 s |
| **Recherche** | **~23 s** (zwei Aufrufe: Literatur → Fachweb) |
| Morgengruss | max 23.1 s |
| **Summe** | **~74 s bei `maxDuration = 60`** |

Ein harter Vercel-Abbruch umgeht jedes `catch`. Die Variante würde also ausgerechnet den Morgengruss abwürgen — die Nachricht, an der die Qualität gemessen wird und die schon einmal wochenlang ausfiel.

#### Drei weitere Befunde, jeder für sich ausreichend

1. **Die scheinbar sicherste Variante ist die gefährlichste.** Einen personenbezogenen Befund („Ruhepuls seit 9 Tagen +4 bpm") und eine allgemeine Literaturaussage in **denselben Satz** zu stellen erzeugt eine Kausalaussage, die *keine der beiden Hälften enthält*. Genau die Klasse impliziter Fehlaussagen, die niemand bemerkt.
2. **Dieselbe Recherche käme wiederholt.** `ki_zweitmeinung` ist ein einzelnes jsonb-Feld, das täglich überschrieben wird — es gibt keine Historie. Am Tag 15 bekommt das Modell praktisch dieselbe 60-Tage-Serie und dieselbe Anweisung und stellt dieselbe Frage. Der Cache macht die Wiederholung **gratis und damit unsichtbar**.
3. **Der Bedarf existiert nicht.** Gemessen: 1 Recherche in 18 h Live-Betrieb, vom Athleten selbst ausgelöst. Ungefragt wären es ~7 Zweitmeinungs-Befunde pro Tag — das 120-Fache. Und heute bekommt ein Athlet bereits ~1.1 ungefragte Nachrichten täglich; eine weitere wäre **+90 % ungefragtes Volumen**.

#### Was Phase 5 wollte, ist teilweise schon erfüllt

Der Coach recherchiert **bereits von sich aus** — im Gespräch, wenn es angebracht ist. Belegt aus dem Live-Betrieb, 69 Sekunden nach der Frage eines Athleten:

> „Gute Frage — und eine, bei der man schnell Scheinpräzision kriegt. Deshalb habe ich kurz in der Fachliteratur nachgesehen, statt dir eine Zahl aus dem Bauch zu nennen."

Was Phase 5 zusätzlich brächte, ist Recherche *ohne* Anlass im Gespräch. Genau dort sitzt das Lärmrisiko, und genau dort ist der Nutzen null.

#### Das Messtor, das die Entscheidung später trägt

Ohne eine Zeile Code ablesbar auf `/admin` unter *Recherche-Speicher*: **erst wenn der reaktive Weg über 30 Tage ≥ 10 Aufrufe von echten Athleten zeigt und die Trefferquote über 0 liegt**, ist bewiesen, dass überhaupt Nachfrage besteht. Vorher ist jede proaktive Variante eine Wette.

Kommt es später doch: das Zeitbudget muss zuerst gelöst sein (eigene Invocation statt im proaktiven Lauf), der Auslöser braucht eine Historie gegen Wiederholung, und Befund und Literaturaussage dürfen **nie** in denselben Satz.

---

## Nachtrag: Wetter läuft NICHT über die Recherche (01.09.2026)

Aufgekommen durch die Frage, ob der Coach das Wetter an einem anderen Ort nachsehen kann, ohne dass der Athlet ihn ins Profil einträgt. Antwort war: **nein** — und der Grund war nicht der fehlende Online-Zugriff, sondern eine unerreichbare Fähigkeit.

`lib/weather.ts` konnte seit jeher **jeden** Ort geocodieren (Open-Meteo, kostenlos, kein Schlüssel). Aufgerufen wurde es aber an allen sieben Stellen ausschliesslich mit `profile.city`, es holte nur den **heutigen** Tag, und es gab **kein Werkzeug** dafür.

**Der Live-Test zeigte, dass die Websuche hier nicht einspringen kann.** Über den echten Recherche-Weg mit *„Wetter Davos morgen"* kam zurück:

> „Für den **11.05.2026** werden 90 % Niederschlagswahrscheinlichkeit angegeben" — bei einem Abruf am **01.09.** Daneben eine zweite Quelle mit „22 Grad", während die erste „4 bis 8 °C" nannte.

Suchmaschinen indexieren Wetterseiten, nicht deren Inhalt von heute. Das ist kein Ausreisser, sondern die Bauart.

**Gebaut:** `getForecast(ort, tage)` in `lib/weather.ts` (bis 16 Tage, mit Regen und Wind) und das Werkzeug `get_weather`. Es verweist in seiner Beschreibung ausdrücklich von `consult_framework` weg — sonst würde der Coach eine Wetterfrage recherchieren und veraltete Werte bekommen. Bewusst **kein** Sonderfall in `lib/recherche.ts`: die Recherche ist für Wissen gebaut (Quelle, Belastbarkeit, Fundstellen), das hier ist ein Messwert-Abruf; beides zu vermischen hätte dem Ergebnis eine Beleglage angeklebt, die es nicht hat.

**Ein Fund beim Testen:** *„Zuerich"* fand nichts — Open-Meteo kennt nur *„Zürich"*. Der System-Prompt des Coachs ist durchgehend in ASCII-Umschreibung geschrieben, er wird also genau so schreiben. Ohne den ergänzten Umlaut-Rückfall wäre die grösste Stadt des Landes nicht abfragbar gewesen. Der zweite Versuch läuft nur, wenn der erste nichts fand, und darf danebenliegen — dann bleibt es bei der ehrlichen Fehlmeldung.

**Bewusst ohne Mock-Rückfall:** `getWeather` fällt bei einem Fehler auf Platzhalterwerte zurück, weil es nur eine Kontextzeile füllt. Hier hat der Athlet ausdrücklich gefragt — eine erfundene Vorhersage für einen Wettkampfort wäre schlimmer als ein ehrliches „ging nicht".


## Nachtrag: der Coach hat die Recherche nicht benutzt (01.09.2026)

Aufgekommen durch die Rückfrage, ob der Coach denn nicht auch **ohne** eigenes Werkzeug recherchieren könne. Die Antwort ist **doch, technisch reicht das weit** — live geprüft mit zwei Fragen, für die es kein Werkzeug gibt: *„Wann findet der Zürich Marathon 2027 statt?"* (11. April 2027, Start 08:00 Quaibrücke) und *„Welche neuen Laufschuhe hat On 2026?"* (Cloudmonster 3, mit Preisen und Quelle). Der `sache`-Pfad ist eine freie Websuche **ohne** Domain-Filter; die Themengrenze im Prompt nennt „Ausruestung, Wettkaempfe und das Leben, soweit es sein Training beruehrt" und schliesst im Zweifel ein.

**Das Problem war ein anderes: er hat sie nicht benutzt.** Am 01.09. um 13:13 fragte ein Athlet „Ich bin gerade in zug, wie ist das wetter?" — und bekam zwei Minuten später *„Da Zug nur ~15 km entfernt liegt, dürfte es dort praktisch identisch sein: 23–25°C"*. Extrapoliert statt recherchiert, mit erfundener Zahl. Der Recherche-Cache in Produktion zeigte für den ganzen Zeitraum **genau einen** Eintrag, und das war eine Wissensfrage.

**Reproduziert und behoben**, je drei Läufe gegen das echte Modell:

| Zustand | Verhalten |
|---|---|
| ohne Regel, ohne Werkzeug *(der Vorfall)* | 3/3 geschätzt — Wohnort statt gefragtem Ort |
| **mit Regel, ohne Werkzeug** | 3/3 `consult_framework`, `art: sache` |
| mit Regel und Werkzeug | 3/3 `get_weather {"ort":"Zug, Schweiz"}` |

Die mittlere Zeile ist die wichtigste: die neue Regel `SACHFRAGEN` wirkt **allein**, also auch für künftige Fragen ohne Werkzeug. Auslöser war nicht, dass der Coach die Recherche nicht kannte — bei einer Frage ohne jeden Kontextbezug (Startgeld) recherchierte er auch vorher schon, 3/3 —, sondern dass ein **ähnlicher Wert im Kontext stand** und naheliegender war als eine Suche.

**Zweiter Fund derselben Prüfung** (55 Befunde, 17 nach adversarischer Gegenprobe bestätigt): `bestimmeArt` stufte 4 von 12 realistischen Sachfragen falsch auf den Wissenschaftsweg hoch, weil `eisen` in *reisen/speisen/preisen* steckt, `puls` in *Impuls*, `schlaf` in *Schlafsack*. Behoben mit einer Ausschlussliste — **nicht** mit einer Wortgrenze, die gemessen 6 echte Fälle gebrochen hätte (Tiefschlaf, Nachtschlaf, Ruhepuls, Maximalpuls, Belastungspuls, Trainingspuls) und dabei nur 4 der 6 Fehlalarme löste.

**Benannt, aber bewusst nicht gebaut** (drei bestätigte Befunde derselben Prüfung):
- Die Recherche läuft mit `notwendig: false` — bei erschöpftem Call-Budget fällt sie ersatzlos weg. Vertretbar: eine Antwort ohne Recherche ist besser als keine.
- `MAX_TOKENS = 1500` deckelt Antwort **und** Denken. Reisst die Antwort mittendrin ab, ist das JSON kaputt, und der Coach bekommt „Die Websuche ist fehlgeschlagen" statt eines Teilergebnisses — ohne zweiten, kürzeren Versuch. Bei GLM mit `effort: low` ist der Denk-Anteil klein (gemessen 48–66 Tokens), das Risiko also gering.
- Nur der Chat kann recherchieren; die proaktiven Nachrichten bekommen nur `edit_planned_workouts` und `schedule_message`. Bewusst so — sie leben im Zeitbudget eines Cron-Laufs.
