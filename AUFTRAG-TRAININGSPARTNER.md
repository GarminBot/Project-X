# Auftrag: Trainingspartner („zusammen trainieren")

**Stand: 20.09.2026 — alle Entscheidungen getroffen, noch nichts gebaut.**
Idee des Betreibers: sich in der App gegenseitig als Freund hinzufügen (Link per
WhatsApp), beide geben an, wann sie zusammen trainieren könnten, und die App zeigt,
an welchen Tagen das passt — ohne dass einer von beiden seinen Plan verbiegen muss.

---

## 0. Der Satz, der alles andere einordnet

**Der grösste Hebel auf „wird trainiert" ist sozial, nicht analytisch.**

Alles in diesem Projekt — 68 Regeln, Zonen, drei Planungshorizonte, Überlastungs-
erkennung — setzt voraus, dass trainiert wird. Ein fester Termin mit einer zweiten
Person ist der stärkste Adhärenz-Faktor im Ausdauersport. Das ist das erste Feature,
das nicht besser plant, sondern dafür sorgt, dass Geplantes stattfindet.

**Und es macht den Plan ehrlicher.** Heute läuft der Athlet mittwochs mit seinem
Kollegen, während der Plan Intervalle behauptet. `comparePlanToActual` ordnet über
Datum und Sportart-Familie zu — der gemeinsame lockere Lauf zählt damit als „gemacht",
obwohl der Reiz ein völlig anderer war. Diese Ungenauigkeit wandert in die Trefferquote,
in die Belastungsrechnung und in das, was der Coach über den Athleten glaubt. Ein
Fixtermin „Mittwoch, gemeinsam, locker" räumt das auf.

---

## 1. Die eine Formulierung, an der das Feature hängt

Die ursprüngliche Idee lautete „*dann planen die jeweiligen Coaches die gleichen
Trainings*". **Das ist trainingswissenschaftlich fast immer falsch.** Zwei Athleten
haben verschiedene Schwellen, verschiedene Wochenstruktur, verschiedene Zyklusphase
(einer im Aufbau, einer in der Deloadwoche), verschiedene Form, verschiedene
Überlastungslage. „Dasselbe Training" heisst zwangsläufig: mindestens einer macht
etwas, das nicht zu seinem Plan gehört — genau das, was die Engine verhindern soll.

Abschnitt 2 des Referenzdokuments sagt zur Grauzone (Zone 3, zwischen LT1 und LT2):
**„bewusst minimieren, alle Level"**. Und dort landet gemeinsames Training bei
unterschiedlichem Niveau: der Schnellere zieht, der Langsamere hängt sich rein, beide
laufen in Zone 3 — der Bereich, der am meisten kostet und am wenigsten bringt.

> **Die tragende Formulierung ist deshalb: gleicher Termin, gleiche Struktur, eigene
> Intensität.**

Konkret: „6×3 Min hart, 2 Min Trab" ist eine gemeinsame Einheit — zusammen einlaufen,
zusammen starten, jeder sein Tempo, an der Pause wieder treffen. „6×1000 in 4:00" ist
keine, sondern die Vorgabe für einen von beiden.

**Daraus folgt, welche Einheiten zu zweit funktionieren:**

| Einheit | zu zweit | warum |
|---|---|---|
| Lockerer Dauerlauf (Z1/Z2) | **fast immer gut** | Tempo verhandelbar; langsamer ist für den Schnelleren kein Verlust |
| Intervalle (gleiche Struktur) | **gut** | gemeinsam starten, getrennt laufen, an der Pause treffen |
| Longrun | **gut bei ähnlicher Zieldauer** | sonst bricht einer ab oder der andere hängt an |
| Schwellen-/Tempolauf | **heikel** | tempo-gebunden — hier landet man am ehesten in Zone 3 |
| Kraft / Athletik | **nur beide zusammen** | sonst keine gemeinsame Aktivität |
| Ruhetag, Wettkampf | **nein** | geschützt bzw. belegt |

---

## 2. Befund: was steht, was fehlt

| Baustein | Zustand | Datei |
|---|---|---|
| Einladungslink per WhatsApp, einmalig einlösbar | **existiert** (`?einladung=CODE`) | `lib/invites.ts`, `db/schema.ts` `inviteCodes` |
| Fixtermin, der in *jeder* Woche gilt (R-35) | **existiert** (Rolle `fix`) | `lib/skeleton.ts`, `mergeSkelett` |
| Fixtermin wird beim Planen respektiert | **existiert** | `lib/planNormalize.ts` `fehlenderFixTermin` |
| Belegte Zeit als Wochentags-Regel | **existiert** | `lib/tagesbloecke.ts`, `manage_day_blocks` |
| Reine, DB-freie Auflösung als Muster | **existiert** | `lib/tagesbloecke.ts` (kein Import, kein Netz) |
| Zwei Konten in einer Tabelle | **existiert genau einmal** (ohne Gesundheitsdaten) | `empfehlungen` (`werberId`/`geworbenerId`) |
| Freundschaft / Partner | **fehlt** | — |
| Verfügbarkeits-Angabe | **fehlt** | — |
| Vergleich zweier Pläne | **fehlt** | — |

### Was die Architektur heute sagt (gemessen, nur gelesen)

- **175 Stellen** in `lib/repo.ts` filtern nach `userId`.
- RLS entzieht `anon`/`authenticated` alle Rechte inklusive TRUNCATE (Migration `0075`).
- **Jeder** Auslöser der Neuplanung ruft `deferPlanRegeneration(user.sub, …)` — den
  eingeloggten Nutzer. **Es gibt keinen Pfad, der für ein fremdes Konto plant.**

Cross-User ist also nicht „nicht gebaut", sondern strukturell ausgeschlossen. Jede
Öffnung ist eine bewusste Entscheidung. **Der Entwurf unten öffnet genau eine Stelle:
Termine — und keine Gesundheitsdaten.**

---

## 3. Entscheidungen

| | Frage | Entscheidung |
|---|---|---|
| **E1** | Was sieht der andere vom Plan? | **Nur das Ergebnis.** Der Vergleich läuft serverseitig; angezeigt wird „Mi passt gut", „Do nur mit Umplanung". Keiner sieht Plan oder Einheit des anderen. |
| **E2** | Was passiert nach dem Abmachen? | **Fixtermin bei beiden.** Jeder Coach plant seine eigene Einheit hinein. **Kein Eingriff ins fremde Konto, keine ausgelöste Neuplanung dort.** |
| **E3** | Rhythmus | **Beides** — wiederkehrend („jeden Mittwoch") und einzelne Termine. |
| **E4** | Verfügbarkeit | **Bewusst angeben** auf `/freunde`, unabhängig von Kalender und Tagesblöcken. |
| **E5** | Konflikt mit dem eigenen Plan | **Vorne verhindern, nicht hinten absagen** — siehe 3.1. |
| **E6** | Freund weg / Konto gelöscht | **„Nicht mehr verfügbar" auf dem Profil** unter `/freunde`, keine Chat-Nachricht. |
| **E7** | Benachrichtigung bei Annahme | Kurze Coach-Nachricht; die Verfügbarkeit gibt man auf dem Profil des Freundes an. |
| **E8** | Grenzen / Rate-Limit | **Kein Rate-Limit** — Begründung und der eine Rest in 3.2. |
| **E9** | Coach-Werkzeug | **Lesen ja, schreiben nein.** Eine Verabredung ist eine soziale Handlung. |
| **E10** | Freund ohne Abo | Termin funktioniert; der Vergleich meldet ehrlich „kein Plan vorhanden". |

### Warum E4 mehr ist als Komfort

**Die Verfügbarkeitsangabe ist die Datenschutzgrenze.** Verglichen wird ausschliesslich
an Tagen, die **beide** angeboten haben. Was jemand nicht anbietet, wird über ihn auch
nicht ausgewertet — und aus dem Ergebnis lässt sich nichts über die übrigen Tage
ableiten.

### 3.1 E5 im Detail — der Konflikt wird vorne gelöst

Die ursprüngliche Empfehlung war ein Absage-Knopf. **Die Entscheidung des Betreibers ist
besser, weil sie das Problem verschiebt, statt es zu verwalten:**

**Fall A — absehbar.** Passt ein Tag nicht, kommt der Termin **gar nicht erst zustande**.
Der Vergleich zeigt ihn nicht als Möglichkeit an. Kein Konflikt, keine Absage, kein Leck.

**Fall B — kurzfristig** (der Termin steht, die Lage ändert sich). Dann fragt der Coach
**zuerst seinen eigenen Athleten** und bietet drei Wege an:

1. Termin halten wie geplant
2. **Termin halten, aber kleiner** — leichtere Einheit, gemeinsam
3. absagen

**Der Athlet entscheidet, die App schickt von sich aus nichts.** Damit verlässt keine
Gesundheitsinformation das Konto: was der andere erfährt, hat der Athlet selbst gewählt.

> **Wichtig für die Phasenlogik:** Fall B braucht **nur das eigene Konto** — „meine
> Verabredung gegen meinen Plan". Das ist ein Eigen-Check und kommt früh (Phase 2).
> Nur Fall A braucht den Partner-Vergleich (Phase 3).

**Option 2 ist trainingswissenschaftlich der beste Ausgang** und sozial auch: der Termin
hält, die Belastung stimmt. Genau dafür ist die Regel aus Abschnitt 1 gebaut — gleiche
Struktur, eigene Intensität lässt sich nach unten anpassen, ohne dass der andere seinen
Reiz verliert.

**Wie der andere es erfährt:** über den Status der Verabredung auf `/freunde`
(*gehalten / kleiner vorgeschlagen / abgesagt*) plus eine kurze Coach-Nachricht, weil
eine Absage zeitkritisch ist. **Ohne Grund, ohne Freitext** — für das „warum" gibt es
WhatsApp, wo die beiden ohnehin schreiben. Das erspart der App einen Nachrichtenkanal
zwischen Nutzern (siehe Abschnitt 9).

**Wann ist „rechtzeitig"?** Sobald der Konflikt erkennbar ist — der Plan steht 14 Tage
im Voraus, das Gate-Urteil am Morgen. Praktisch: beim Erstellen des Plans, spätestens in
der Morgennachricht des Tages.

### 3.2 E8 — die Korrektur an meiner eigenen Begründung

Mein Einwand lautete, eine offene Einladungsfunktion sei ein Weg, fremde Adressen
anzuschreiben. **Das trifft hier nicht zu:** die App verschickt nichts. Der Athlet
kopiert einen Link und verschickt ihn selbst über WhatsApp. Es gibt keinen Versandkanal,
der sich missbrauchen liesse. Der Einwand galt einem Mechanismus, den dieser Entwurf
nicht hat.

**Was bleibt, und es ist kein Sicherheits-, sondern ein Rechenargument:** der Vergleich
läuft über *Freunde × angebotene Tage*. Eine grosszügige Obergrenze für aktive
Freundschaften (Grössenordnung 20) hält den Seitenaufbau berechenbar. Sie ist keine
Missbrauchsschranke.

**Der eine realistische Fall** — jemand postet seinen Link öffentlich, ein Fremder löst
ihn ein — ist bereits abgedeckt: `invite_codes` ist **einmal** einlösbar (existiert), und
ein Freund lässt sich jederzeit entfernen (E6).

### 3.3 E6 im Detail

„Nicht mehr verfügbar" deckt bewusst **zwei Fälle mit demselben Text** ab: der andere hat
die Freundschaft entfernt, oder er hat sein Konto gelöscht. **Sie zu unterscheiden wäre
selbst eine Information** — für die eigene Planung bedeuten beide dasselbe.

Der Eintrag bleibt sichtbar, bis man ihn selbst wegklickt (sonst verschwindet jemand
kommentarlos und man rätselt). **Bereits entstandene Fixtermine bleiben stehen** — sie
gehören dem jeweiligen Athleten und sind ab dann normale Termine.

---

## 4. Datenmodell (Skizze)

Zwei neue Tabellen, keine Gesundheitsdaten:

**`trainingspartner`** — die Freundschaft.
`aId`, `bId` (beide `references users.id`, `ON DELETE CASCADE`), `seit`,
`eingeladenVon`, `beendetAm`. Unique über das sortierte Paar, damit eine Freundschaft
nicht doppelt entsteht. `beendetAm` trägt E6: die Zeile überlebt das Entfernen auf der
Gegenseite, bis der andere sie selbst wegklickt. Die Einladung läuft über `invite_codes`
mit einer neuen `art` (`"partner"`) — der Mechanismus ist erprobt und einmalig einlösbar.

**`partner_verfuegbarkeit`** — wann jemand kann.
`userId`, `weekdays` (ISO 1–7, wie `tagesbloecke`), optional `startTime`/`endTime`,
optional `partnerId` (null = gilt für alle Freunde). Bewusst **dieselbe
Wochentags-Darstellung** wie `tagesbloecke`, damit es nicht zwei Zählweisen gibt — die
JavaScript-Zählung (0 = So) ist dort ausdrücklich als Fehlerquelle vermerkt.

**Die Verabredung selbst braucht keine eigene Tabelle.** Sie ist bei jedem der beiden
ein `fix`-Eintrag im Wochenskelett (wiederkehrend) bzw. eine gepinnte Planzeile
(einmalig) — beides existiert und wird von Planung, Sanity-Check und Anzeige bereits
respektiert. Ein zweiter Speicher wäre genau die zweite Wahrheit, die das Projekt
vermeidet. *(Offen für Phase 3: der Status aus 3.1 braucht ein Feld — zu klären, ob er
an die Planzeile gehört oder an die Freundschaft.)*

---

## 5. Die Kernlogik: passt es?

Als **reine Funktion** (`lib/partnerMatch.ts`), nach dem Muster von `lib/tagesbloecke.ts`:
kein Import aus der Datenbank, kein Netz, keine Zeitzone — damit ohne DB testbar.

**Eingabe je Tag und Athlet:** Session-Typ, geplante Dauer, Verschiebbarkeit.
**Ausgabe:** `passt` / `passt knapp` / `nur mit Umplanung` / `geht nicht` plus ein Satz.

| Du \ Er | locker | hart | lang | Kraft | Ruhetag | Wettkampf |
|---|---|---|---|---|---|---|
| **locker** | passt | umplanen | knapp | nein | nein | nein |
| **hart** | umplanen | passt (eigene Zonen) | nein | nein | nein | nein |
| **lang** | knapp | nein | passt bei ähnlicher Dauer | nein | nein | nein |
| **Kraft** | nein | nein | nein | passt | nein | nein |

Dazu die **Verschiebbarkeit**, die entscheidet, ob „umplanen" realistisch ist:

- `fix` (Vereinstraining) → gar nicht verschiebbar
- Schlüsseltag laut Skelett → schwer
- lockerer Tag ohne Skelett-Rolle → leicht
- Ruhetag → **geschützt**, nie als Verhandlungsmasse anbieten
- Gate meldet an dem Tag `reduzieren` → der Tag ist nicht verhandelbar

**„lang" ist kein eigener Session-Typ**, sondern `z1z2` ab einer Dauerschwelle — die
Kategorie wird aus Typ **und** Dauer abgeleitet.

---

## 6. Phasen

**Phase 1 — Freundschaft und Termin.**
`/freunde` mit Liste, Einladungslink, Annahme, Profil je Freund (E7), Verfügbarkeit
angeben, Termin abmachen → Fixtermin bei beiden. Dazu E6.
*Ehrlich dabei:* in Phase 1 macht man Termine „blind" ab — die App warnt noch nicht.

**Phase 2 — der Coach weiss Bescheid, und der Eigen-Check.**
Zwei Dinge, beide **nur im eigenen Konto**:

1. Eine Zeile im Athletenkontext: „Mittwoch 18:30 ist eine gemeinsame Einheit mit einem
   Partner." Klein im Aufwand, gross in der Wirkung — der Coach gibt dann „6×3 Min hart
   nach eigenem Gefühl" statt „6×1000 in 4:00". **Das ist der fachliche Kern aus
   Abschnitt 1.**
2. **E5 Fall B:** Verabredung gegen eigenen Plan und Gate-Urteil prüfen, und bei Konflikt
   den eigenen Athleten fragen (halten / kleiner / absagen).

**Phase 3 — der Partner-Vergleich.**
Die Matrix aus Abschnitt 5, Schnittmenge auf `/freunde`, **E5 Fall A** (Termine, die
nicht passen, werden gar nicht erst angeboten), Status der Verabredung.

---

## 7. Datenschutz

Ausgetauscht werden **Termindaten** (Datum, Uhrzeit, Dauer, Typ, Status der Verabredung)
— keine Messwerte, keine Pläne, keine Zonen, keine Gesundheitszustände. Der Vergleich
läuft serverseitig in derselben Datenbank, angezeigt wird nur das Ergebnis.

Trotzdem nötig:

- **Einwilligung beim Annehmen der Einladung**, in zwei Sätzen: *„An den Tagen, die ihr
  beide anbietet, prüft die App, ob eure Trainings zusammenpassen. Der andere sieht
  deinen Plan nicht — nur, ob der Tag passt."*
- **Widerruf = Freund entfernen**, sofort wirksam (E6).
- **Erweiterung der Datenschutzerklärung** (`web/content/datenschutz.md`).

**Das benannte Restrisiko:** aus „Donnerstag passt nicht" liesse sich über viele Wochen
etwas über die Wochenstruktur des anderen erahnen. Begrenzt durch E4 — verglichen wird
nur an bewusst angebotenen Tagen. **E5 senkt es zusätzlich:** kurzfristige Änderungen
gehen über den Athleten, nicht über das System.

---

## 8. Bewusst nicht gebaut

- **Cross-User-Neuplanung.** Eine Handlung des einen löst keine Planung im Konto des
  anderen aus (E2). Die Plan-Erstellung läuft asynchron und dauerte gemessen bis zu
  137 s; scheitert sie beim anderen, stünde eine Verabredung ohne Einheit da — und
  niemand erführe davon.
- **Automatische Absage durch den Coach** (E5). Der Coach redet nur mit seinem eigenen
  Athleten.
- **Freitext zwischen Nutzern.** Die Statusänderung ist eine Auswahl aus drei Zuständen,
  kein Nachrichtenfeld. Der Link kam über WhatsApp, das Gespräch läuft dort weiter — die
  App braucht keinen Chat und damit auch keine Moderation.
- **Gruppen / mehr als zwei Personen.** Erst wenn es Paare gibt.
- **Gegenseitige Plan-Ansicht.** Voller rechtlicher Preis, wenig Mehrwert über E1 hinaus.

---

## 9. Realitätsprüfung

In Produktion sind vier Athleten; real existiert heute vermutlich **ein** Paar. Dem
gegenüber stehen zwei Tabellen, ein Einladungs-Flow, Verfügbarkeit, Matrix,
Einwilligung, Löschkaskade, Datenschutztext und Tests.

**Phase 1 + 2 sind klein genug, dass sich der Bau lohnt** — sie greifen fast nur in
vorhandene Mechanik (Einladungscodes, Skelett-Fixtermin, Athletenkontext) und liefern
sofort einen ehrlicheren Plan. Phase 3 ist der Teil, der auf mehr Paare warten kann.
