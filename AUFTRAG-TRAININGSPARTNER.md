# Auftrag: Trainingspartner („zusammen trainieren")

**Stand: 21.09.2026 — entschieden, noch nichts gebaut. In einem Zug zu bauen, ohne Phasen.**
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
in die Belastungsrechnung und in das, was der Coach über den Athleten glaubt.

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
| Overlay pro Tag, ohne Kopie (Weg A) | **existiert** (Wettkämpfe, `amTag`-Map) | `lib/plan.ts` `ladePlanSicht` |
| Fixtermin wird beim Planen erzwungen | **existiert** | `lib/planNormalize.ts` `fehlenderFixTermin` |
| Belegte Zeit als Wochentags-Regel + Ausnahme | **existiert** | `lib/tagesbloecke.ts`, `manage_day_blocks` |
| Reine, DB-freie Auflösung als Muster | **existiert** | `lib/tagesbloecke.ts` (kein Import, kein Netz) |
| Zwei Konten in einer Tabelle | **existiert genau einmal** (ohne Gesundheitsdaten) | `empfehlungen` |
| Freundschaft, Verfügbarkeit, Verabredung | **fehlt** | — |
| Vergleich zweier Pläne | **fehlt** | — |

### Was die Architektur heute sagt (gemessen, nur gelesen)

- **175 Stellen** in `lib/repo.ts` filtern nach `userId`.
- RLS entzieht `anon`/`authenticated` alle Rechte inklusive TRUNCATE (Migration `0075`).
- **Jeder** Auslöser der Neuplanung ruft `deferPlanRegeneration(user.sub, …)` — den
  eingeloggten Nutzer. **Es gibt keinen Pfad, der für ein fremdes Konto plant.**

Cross-User ist also nicht „nicht gebaut", sondern strukturell ausgeschlossen. **Der
Entwurf unten öffnet genau eine Stelle: Termine — und keine Gesundheitsdaten.**

---

## 3. Entscheidungen

| | Frage | Entscheidung |
|---|---|---|
| **E1** | Was sieht der andere vom Plan? | **Nur das Ergebnis.** Der Vergleich läuft serverseitig; angezeigt wird „Mi passt gut", „Do nur mit Umplanung". Keiner sieht Plan oder Einheit des anderen. |
| **E2** | Wo lebt die Verabredung? | **Als Overlay aufgelöst, nicht kopiert** (Weg A, wie Wettkämpfe) — siehe 3.1. Jeder Coach plant seine eigene Einheit hinein. ~~Kein Eingriff ins fremde Konto, keine ausgelöste Neuplanung dort.~~ **Revidiert am 23.09.2026:** Die Verabredung stösst die Neuplanung in beiden Konten an — siehe Nachtrag in Abschnitt 8. Geschrieben wird ins fremde Konto weiterhin nichts. |
| **E3** | Rhythmus | **Beides** — wiederkehrend („jeden Mittwoch") und einzelne Termine. |
| **E4** | Verfügbarkeit | **Bewusst angeben** auf `/freunde`, unabhängig von Kalender und Tagesblöcken. |
| **E5** | Konflikt mit dem eigenen Plan | **Vorne verhindern, nicht hinten absagen** — siehe 3.2. |
| **E6** | Freund weg / Konto gelöscht | **„Nicht mehr verfügbar" auf dem Profil** unter `/freunde`, keine Chat-Nachricht. |
| **E7** | Benachrichtigung bei Annahme | Kurze Coach-Nachricht; die Verfügbarkeit gibt man auf dem Profil des Freundes an. |
| **E8** | Grenzen / Rate-Limit | **Kein Rate-Limit** — Begründung und der eine Rest in 3.4. |
| **E9** | Coach-Werkzeug | **Lesen ja, schreiben nein.** Eine Verabredung ist eine soziale Handlung. |
| **E10** | Freund ohne Abo | Termin funktioniert; der Vergleich meldet ehrlich „kein Plan vorhanden". |

### Warum E4 mehr ist als Komfort

**Die Verfügbarkeitsangabe ist die Datenschutzgrenze.** Verglichen wird ausschliesslich
an Tagen, die **beide** angeboten haben. Was jemand nicht anbietet, wird über ihn auch
nicht ausgewertet — und aus dem Ergebnis lässt sich nichts über die übrigen Tage
ableiten.

### 3.1 E2 im Detail — aufgelöst statt kopiert

Der naheliegende Weg wäre, die Verabredung als `fix`-Eintrag ins Wochenskelett **beider**
Athleten zu schreiben. **Das wäre eine Kopie in zwei Konten**, und bei einer Absage oder
Zeitänderung laufen sie auseinander — genau die zweite Wahrheit, die Punkt 4 des
Datenbank-Prinzips ausschliesst.

Stattdessen dasselbe Muster wie bei Wettkämpfen: die Verabredung bleibt in ihrer Tabelle
und wird **pro Tag aufgelöst**.

- `ladePlanSicht` legt sie wie `races` als Overlay über den Plan (`amTag`-Map).
- `fehlenderFixTermin` (`lib/planNormalize.ts`, bereits exportiert und von Neuplanung
  **und** `planEditTool` genutzt) bekommt die Verabredungen als zusätzliche Quelle und
  behandelt sie wie einen fixen Termin. **Nicht daneben eine zweite Prüfung bauen** —
  der Kommentar dort sagt ausdrücklich, dass eine Kopie „genau die Drift" wäre.
- Ins Skelett wird **nichts** geschrieben.

### 3.2 E5 im Detail — der Konflikt wird vorne gelöst

**Fall A — absehbar.** Passt ein Tag nicht, kommt der Termin **gar nicht erst zustande**.
Der Vergleich zeigt ihn nicht als Möglichkeit an. Kein Konflikt, keine Absage, kein Leck.

**Fall B — kurzfristig** (der Termin steht, die Lage ändert sich). Dann fragt der Coach
**zuerst seinen eigenen Athleten** und bietet drei Wege an:

1. Termin halten wie geplant
2. **Termin halten, aber kleiner** — leichtere Einheit, gemeinsam
3. absagen

**Der Athlet entscheidet, die App schickt von sich aus nichts.** Damit verlässt keine
Gesundheitsinformation das Konto: was der andere erfährt, hat der Athlet selbst gewählt.

> Fall B braucht **nur das eigene Konto** — „meine Verabredung gegen meinen Plan".
> Nur Fall A braucht den Partner-Vergleich.

**Option 2 ist trainingswissenschaftlich der beste Ausgang** und sozial auch: der Termin
hält, die Belastung stimmt. Genau dafür ist die Regel aus Abschnitt 1 gebaut.

**Wie der andere es erfährt:** über den Status der Verabredung auf `/freunde`
(*gehalten / kleiner vorgeschlagen / abgesagt*) plus eine kurze Coach-Nachricht, weil
eine Absage zeitkritisch ist. **Ohne Grund, ohne Freitext** — für das „warum" gibt es
WhatsApp, wo die beiden ohnehin schreiben. Das erspart der App einen Nachrichtenkanal
zwischen Nutzern (siehe Abschnitt 8).

**Wann ist „rechtzeitig"?** Sobald der Konflikt erkennbar ist — der Plan steht 14 Tage
im Voraus, das Gate-Urteil am Morgen. Praktisch: beim Erstellen des Plans, spätestens in
der Morgennachricht des Tages.

### 3.3 E6 im Detail

„Nicht mehr verfügbar" deckt bewusst **zwei Fälle mit demselben Text** ab: der andere hat
die Freundschaft entfernt, oder er hat sein Konto gelöscht. **Sie zu unterscheiden wäre
selbst eine Information** — für die eigene Planung bedeuten beide dasselbe.

Der Eintrag bleibt sichtbar, bis man ihn selbst wegklickt. **Bereits vergangene
Verabredungen bleiben in der Historie**, künftige verfallen.

### 3.4 E8 — die Korrektur an einer früheren Begründung

Der ursprüngliche Einwand lautete, eine offene Einladungsfunktion sei ein Weg, fremde
Adressen anzuschreiben. **Das trifft hier nicht zu:** die App verschickt nichts. Der
Athlet kopiert einen Link und verschickt ihn selbst. Es gibt keinen Versandkanal, der
sich missbrauchen liesse.

**Was bleibt, ist kein Sicherheits-, sondern ein Rechenargument:** der Vergleich läuft
über *Freunde × angebotene Tage*. Eine grosszügige Obergrenze für aktive Freundschaften
(Grössenordnung 20) hält den Seitenaufbau berechenbar.

**Der eine realistische Fall** — jemand postet seinen Link öffentlich — ist abgedeckt:
`invite_codes` ist **einmal** einlösbar (existiert), und ein Freund lässt sich jederzeit
entfernen (E6).

---

## 4. Datenmodell

Drei neue Tabellen, keine Gesundheitsdaten.

**`trainingspartner`** — die Freundschaft.
`id`, `aId`, `bId` (beide `references users.id`, `ON DELETE CASCADE`), `seit`,
`eingeladenVon`, `beendetAm`. Unique über das sortierte Paar. `beendetAm` trägt E6:
die Zeile überlebt das Entfernen auf der Gegenseite, bis der andere sie wegklickt.
Die Einladung läuft über `invite_codes` mit einer neuen `art` (`"partner"`).

**`partner_verfuegbarkeit`** — wann jemand kann.
`userId`, `weekdays` (ISO 1–7), optional `startTime`/`endTime`, optional `partnerId`
(null = gilt für alle Freunde).

**`partner_verabredungen`** — die Verabredung, gemeinsam für beide.
Nach dem Muster von `tagesbloecke`, **drei Zeilenarten**:

| Art | Felder | bedeutet |
|---|---|---|
| Regel | `weekdays`, kein `datum` | „jeden Mittwoch" |
| einmalig | `datum`, keine Regel | „diesen Samstag" |
| Ausnahme | `datum` **und** `regelId` | dieser eine Tag: abgesagt / kleiner / andere Zeit |

Dazu `partnerschaftId`, `startTime`, `dauerMin`, `typ` (locker/hart/lang/kraft),
`status` (nur auf Ausnahme-Zeilen). **Keine `userId`** — die Verabredung gehört beiden.

> **Wochentage überall als ISO 1–7 wie `tagesbloecke`, NIE als JavaScript-Zählung
> (0 = So).** Das ist dort ausdrücklich als Fehlerquelle vermerkt: die Verwechslung
> verschiebt eine Regel um einen Tag.

### Die zwei Wächter, die hier anschlagen werden

`tests/kontoExport.test.mjs` und `tests/kaskade.test.mjs` verlangen für jede Tabelle mit
Bezug zu `users` einen Eintrag oder eine **begründete Ausnahme am Feld selbst**. Beim
Empfehlungsprogramm ist das am 09.09. schiefgegangen, weil die Tabelle `werberId`/
`geworbenerId` statt `user_id` trägt und durch das Raster fiel.

**Hier ist es zweimal heikler:**

- `trainingspartner` hat `aId`/`bId` → wird nur vom `pg_constraint`-Zweig gefunden.
- `partner_verabredungen` hat **gar keinen direkten users-Verweis** (nur
  `partnerschaftId`) → **fällt durch beide Raster** und muss von Hand berücksichtigt
  werden.

**Export rollenbasiert, nicht roh:** in jeder Zeile steht eine zweite Person. Als
Werber-Analogie (siehe `lib/kontoExport.ts`): eigene Angaben vollständig, die andere
Person als laufende Nummer.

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

- fester Termin (Vereinstraining) → gar nicht verschiebbar
- Schlüsseltag laut Skelett → schwer
- lockerer Tag ohne Skelett-Rolle → leicht
- Ruhetag → **geschützt**, nie als Verhandlungsmasse anbieten
- Gate meldet an dem Tag `reduzieren` → der Tag ist nicht verhandelbar

**„lang" ist kein eigener Session-Typ**, sondern `z1z2` ab einer Dauerschwelle — die
Kategorie wird aus Typ **und** Dauer abgeleitet.

---

## 6. Umfang

Alles zusammen, kein Etappenplan:

1. **`/freunde`** — Liste, Einladungslink erzeugen, Annahme mit Einwilligungstext,
   Profil je Freund, Freund entfernen (E6).
2. **`invite_codes`** um die `art` `"partner"` erweitert.
3. **Drei Tabellen** (Abschnitt 4), Migration `0104`, mit RLS nach dem Muster `0075`.
4. **Verfügbarkeit angeben** — Wochentage, optional Zeitfenster.
5. **Der Vergleich** (`lib/partnerMatch.ts`, Abschnitt 5) und die Anzeige der
   Schnittmenge auf `/freunde`. Termine, die nicht passen, werden gar nicht erst
   angeboten (E5 Fall A).
6. **Verabredung anlegen** — wiederkehrend oder einzeln, aufgelöst als Overlay (3.1),
   inklusive Erweiterung von `fehlenderFixTermin`.
7. **Coach-Kontext:** eine Zeile im Athletenkontext („Mittwoch 18:30 ist eine gemeinsame
   Einheit mit einem Partner"). Klein im Aufwand, gross in der Wirkung — der Coach gibt
   dann „6×3 Min hart nach eigenem Gefühl" statt „6×1000 in 4:00". **Das ist der
   fachliche Kern aus Abschnitt 1.** Dazu E9: lesen ja, schreiben nein.
8. **Eigen-Check (E5 Fall B):** Verabredung gegen eigenen Plan und Gate-Urteil, bei
   Konflikt den eigenen Athleten fragen (halten / kleiner / absagen).
9. **Status der Verabredung** als Ausnahme-Zeile, sichtbar auf `/freunde`, plus kurze
   Coach-Nachricht bei einer Absage.
10. **Datenschutzerklärung** (`web/content/datenschutz.md`) um einen Absatz erweitern.

---

## 7. Datenschutz

Ausgetauscht werden **Termindaten** (Datum, Uhrzeit, Dauer, Typ, Status) — keine
Messwerte, keine Pläne, keine Zonen, keine Gesundheitszustände. Der Vergleich läuft
serverseitig in derselben Datenbank, angezeigt wird nur das Ergebnis.

Trotzdem nötig:

- **Einwilligung beim Annehmen der Einladung**, in zwei Sätzen: *„An den Tagen, die ihr
  beide anbietet, prüft die App, ob eure Trainings zusammenpassen. Der andere sieht
  deinen Plan nicht — nur, ob der Tag passt."*
- **Widerruf = Freund entfernen**, sofort wirksam (E6).
- **Erweiterung der Datenschutzerklärung.**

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
- **Kopie im Wochenskelett** (3.1).
- **Gruppen / mehr als zwei Personen.**
- **Gegenseitige Plan-Ansicht.** Voller rechtlicher Preis, wenig Mehrwert über E1 hinaus.

### Nachtrag 23.09.2026 — die Cross-User-Neuplanung ist revidiert

**Auslöser:** Der Betreiber legte eine Verabredung an einem Tag an, den der Vergleich
„nur mit Umplanung" nannte — *„es hat nicht funktioniert … der Plan wurde auch nicht
angepasst, obwohl stand, dass der Plan angepasst werden müsste"*. Nachgemessen: keine
Aktion stiess eine Neuplanung an, auch nicht im eigenen Konto; und der volle Neuaufbau
lud den Plan ohne Overlay, sah also keine einzige Verabredung. Die Seite versprach
„er steht bei beiden im Plan" — das hielt nur als Overlay neben der alten Einheit.

**Was jetzt gilt:** Anlegen, Status (kleiner, abgesagt) und Löschen stossen
`deferPlanRegeneration` für **beide** Konten an, wenn der Termin in die nächsten 14 Tage
fällt (`planeBeideNeu` in `lib/partnerActions.ts`); der Partner bekommt dazu eine feste
Kurznachricht (höchstens sechs je Freundschaft und Tag). Der Coach des anderen plant aus
**dessen** Kontext — ins fremde Konto wird weiterhin keine Zeile geschrieben, und E1 bleibt:
niemand sieht die Einheit des anderen. Im fremden Konto gilt **kein erzwungener Uhr-Push**
(seine eigene Auto-Push-Einstellung entscheidet) und **höchstens ein Anstoss je 30 Minuten**;
was die Sperre verwirft, holt seine Planpflege nach. Auch „Freund entfernen" plant beide neu.

**Die Sorge von oben, beantwortet:** „scheitert sie beim anderen, erführe niemand davon"
— `planRefreshNeed` erkennt eine Verabredung, die jünger ist als der Plan, und die
Planpflege (dreimal täglich) holt den Neuaufbau nach, mit Wiederhol-Sperre. Auf
`/freunde` steht je Verabredung, ob sie im Plan ist, ob die Anpassung läuft, gescheitert
ist oder auf die Planpflege wartet.

**Bekannte Lücke:** Löscht einer eine Verabredung, die der andere schon eingeplant hat,
geht der Anstoss an beide, und der andere bekommt eine Nachricht. Scheitert sein Anstoss
aber (oder verwirft ihn die 30-Minuten-Sperre), bleibt seine Einheit bis zu seinem nächsten
Neuaufbau stehen — ohne Zeile gibt es nichts, woran seine Planpflege es erkennen könnte.
Dasselbe beim Entfernen des Freundes. „Absagen" statt „Löschen" hat das Netz.

---

## 9. Realitätsprüfung

In Produktion sind vier Athleten; real existiert heute vermutlich **ein** Paar. Das
Feature greift grösstenteils in vorhandene Mechanik (Einladungscodes, Overlay-Auflösung,
`fehlenderFixTermin`, Athletenkontext) — der neue Teil sind drei Tabellen, eine Seite und
die Vergleichsfunktion.
