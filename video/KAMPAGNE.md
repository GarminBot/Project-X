# Kampagne Winter 2026: 33 Drehbücher

Stand 01.12.2026. Auftrag von Fynn (25.11.2026): Videos, die einem Runna-Film auf Instagram «sehr sehr ähnlich» sind, dazu Formate, die auf Instagram sonst viele Aufrufe holen. Für Laufen, Hybrid und die Multisport-Auswahl, mindestens 20, ganz genau beschrieben, mit Kleidung. Danach eine Werbekampagne, und von der Richtung, die gewinnt, gibt es mehr. Am selben Abend kam ein zweites Video dazu (kuuttiaku); daraus ist die Richtung Manifest entstanden. Am 01.12.2026 kam Fynns Idee «Ziel zuerst» dazu (KINO-LA-5, in Runde 1 statt KINO-MS-2).

**33 Videos:** 14 Laufen, 7 Hybrid, 12 Multisport, in 6 Richtungen. 18 davon sind Runde 1 (drei je Richtung), der Rest Runde 2.

Die Daten stehen in [kampagne/](kampagne/). Daraus baut `node werkzeug/kampagne.mjs --md` diese Datei und `--html=<datei>` die Seite zum Drehen. Jeder Text im Bild, jeder Untertitel und jede Beschriftung läuft durch die Prüfung der App (unten, «Bauen und prüfen»).

## Übersicht

| Video | Titel | Richtung | Sport | Länge | Drehtag | Runde |
|---|---|---|---|---|---|---|
| [KINO-LA-1](#kino-la-1) | Kopfhörer rein | Kino | Laufen | 16.32 s | D1 | 1 |
| [KINO-LA-2](#kino-la-2) | Über dem Nebel | Kino | Laufen | 16.2 s | D2 | 2 |
| [KINO-LA-3](#kino-la-3) | Stirnlampe | Kino | Laufen | 16.2 s | D2 | 2 |
| [KINO-LA-4](#kino-la-4) | Lauftreff | Kino | Laufen | 16.2 s | D1 | 2 |
| [KINO-LA-5](#kino-la-5) | Ziel zuerst | Kino | Laufen | 12.24 s | D6 + D1 + D2 + D4 + W | 1 |
| [KINO-HY-1](#kino-hy-1) | Kreide | Kino | Hybrid | 16.2 s | D3 | 1 |
| [KINO-MS-1](#kino-ms-1) | Eine Woche | Kino | Multisport | 16.2 s | D4 | 2 |
| [KINO-MS-2](#kino-ms-2) | Flutlicht | Kino | Multisport | 16.2 s | D4 | 2 |
| [KINO-MS-3](#kino-ms-3) | Spur | Kino | Multisport | 16.2 s | D5 | 2 |
| [KINO-MS-4](#kino-ms-4) | Neun | Kino | Multisport | 14.0 s | alle | 2 |
| [KINO-MS-5](#kino-ms-5) | Brunnen | Kino | Multisport | 16.2 s | D4 | 2 |
| [ALLTAG-MS-1](#alltag-ms-1) | Neben der Schule | Alltag | Multisport | 27.7 s | W | 1 |
| [ALLTAG-MS-2](#alltag-ms-2) | Turnier am Samstag | Alltag | Multisport | 24.0 s | D4 + B | 1 |
| [ALLTAG-LA-1](#alltag-la-1) | Kurze Nacht | Alltag | Laufen | 20.2 s | Gelegenheit | 2 |
| [ALLTAG-HY-1](#alltag-hy-1) | Dritter harter Tag | Alltag | Hybrid | 22.2 s | D3 + B | 1 |
| [ALLTAG-LA-2](#alltag-la-2) | Tagebuch | Alltag | Laufen | 3 × 30 bis 45 s | W + D6 | 2 |
| [POV-LA-1](#pov-la-1) | Locker heisst locker | POV | Laufen | 11.2 s | D1 | 1 |
| [POV-LA-2](#pov-la-2) | Typen | POV | Laufen | 17.0 s | D1 | 2 |
| [POV-HY-1](#pov-hy-1) | No Rep | POV | Hybrid | 11.2 s | D3 | 2 |
| [POV-HY-2](#pov-hy-2) | Ich gegen ihn | POV | Hybrid | 16.0 s | D3 | 1 |
| [POV-MS-1](#pov-ms-1) | Drei Trainer | POV | Multisport | 16.0 s | D4 | 1 |
| [STIMME-LA-1](#stimme-la-1) | Offenes Mikrofon | Stimme | Laufen | 52.2 s | D6 | 1 |
| [STIMME-LA-2](#stimme-la-2) | Wie viele Kilometer? | Stimme | Laufen | 49.2 s | D1b | 1 |
| [STIMME-HY-1](#stimme-hy-1) | Drei Fehler | Stimme | Hybrid | 31.2 s | D3 | 1 |
| [STIMME-MS-1](#stimme-ms-1) | Frage-Karte | Stimme | Multisport | 11.2 s | alle | 2 |
| [BEWEIS-LA-1](#beweis-la-1) | Vom Chat auf die Uhr | Beweis | Laufen | 19.7 s | D1 + B | 1 |
| [BEWEIS-LA-2](#beweis-la-2) | Fünf Zonen | Beweis | Laufen | 24.7 s | D1 | 1 |
| [BEWEIS-HY-1](#beweis-hy-1) | Hybrid-Woche | Beweis | Hybrid | 22.0 s | W + D3 | 1 |
| [BEWEIS-MS-1](#beweis-ms-1) | Spielplan | Beweis | Multisport | 19.7 s | B + D4 | 2 |
| [MANIFEST-MS-1](#manifest-ms-1) | Wollen, müssen, wissen | Manifest | Multisport | 16.2 s | S + D1 + D2 + D3 + D4 + W | 1 |
| [MANIFEST-LA-1](#manifest-la-1) | Niemand sieht's | Manifest | Laufen | 15.4 s | S + D2 + D1 + D6 | 1 |
| [MANIFEST-HY-1](#manifest-hy-1) | Klüger | Manifest | Hybrid | 14.5 s | S + D3 + W | 1 |
| [MANIFEST-MS-2](#manifest-ms-2) | Zwischen allem | Manifest | Multisport | 12.2 s | S + W | 2 |

## Die Richtungen

Die Kampagne soll zeigen, welche Richtung bei uns wirkt. Deshalb ist jede Richtung eine klare Wette mit eigener Hypothese.

- **Kino** (Freude, wie im Runna-Film). Emotion und ein wiedererkennbarer Look stoppen den Daumen und bauen die Marke. Freude ist in Anzeigen von Trainings-Apps fast leer: In 335 Anzeigen von Runna zeigen 1.5 % Freude, obwohl 73 % der App-Bewertungen davon sprechen. *Risiko:* Weniger Klicks als die anderen Richtungen. Deshalb steht der Absender in den ersten 3 s.
- **Alltag** (Das Leben kommt dazwischen, der Plan zieht nach). Ein echtes Problem und seine Lösung in einer echten Woche führen am direktesten zur Registrierung. *Risiko:* Braucht echte Ereignisse (Turnier, kurze Nacht). Was nicht echt passiert, wird nicht gedreht.
- **POV** (Humor zum Weiterschicken). Höchste Reichweite und die meisten Weiterleitungen, günstige Impressionen. *Risiko:* Viele lachen, wenige registrieren sich.
- **Stimme** (Menschen reden: Mikrofon, Interview, Liste). Echte Stimmen halten am längsten (Halte-Rate) und bauen Vertrauen. Runnas Mikrofon- und Frage-Videos holen 10- bis 100-mal mehr Aufrufe als ihre Produktvideos. *Risiko:* Länger (45 bis 60 s), und die Marke steht weniger im Zentrum.
- **Beweis** (Das Produkt bei der Arbeit). Weniger Reichweite, aber die besten Klicks und Registrierungen bei Leuten, die schon nach einem Plan suchen. *Risiko:* Organisch schwach (Produktvideos bei Runna: 5'000 bis 30'000 Aufrufe).
- **Manifest** (Eine Stimme, ein Gedanke, jedes Wort im Bild (nach kuuttiaku)). Sprache und Musik zusammen halten am besten (Meta: doppelte Wirkung auf das Interesse an der Marke), und ein Satz über die eigene Art zu trainieren wird geteilt. Dunkel und ernst als Gegenstück zur Freude der Kino-Filme. *Risiko:* Disziplin-Videos gibt es viele, und sie können streng wirken. Deshalb mit einem Gedanken, der nach Sniixx klingt: klug statt nur hart.

## Die Vorlagen

### 1. Runna, «It's meant to be fun.» (Kampagne «Runna knows»)

- 15.0 s Spot, 25 Bilder je Sekunde, 13 Einstellungen: im Schnitt eine neue alle 1.15 s.
- Kein gesprochenes Wort. Die Spracherkennung findet nur Musik.
- 0 bis 1.8 s nur leiser Originalton (Wind), dann setzt die Musik genau mit dem Tippen auf die Uhr ein.
- Musik um 178 Schläge pro Minute (halbtaktig 89), ohne Gesang. Atempause bei 8.7 bis 10.2 s, Schluss bei 15.0 s.
- Ein Satz im Bild («It's meant to be fun.») erst bei 11.7 s, also nach zwei Dritteln. Bei 13.8 s ersetzt ihn der Schriftzug «RUNNA KNOWS».

| # | Zeit | Einstellung | Was passiert | Ton und Text |
|---|---|---|---|---|
| 1 | 0.00–0.76 | Nah von hinten: Hinterkopf und Schultern, leicht von unten, grauer Himmel, Bäume unscharf | steckt den weissen Kabel-Kopfhörer ins rechte Ohr | Wind, sehr leise |
| 2 | 0.76–1.68 | Gross: Gesicht von schräg vorne, Hintergrund ganz unscharf | Augen zu, rückt den Kopfhörer zurecht, senkt den Blick | leise |
| 3 | 1.68–3.20 | Detail: Handgelenk mit Uhr, über die Schulter von oben | tippt auf Start, Countdown 3 – 2 – 1 | Musik setzt mit dem Tippen ein (1.8 s) |
| 4 | 3.20–4.32 | Halbnah von unten gegen den Himmel | Blick auf die Uhr, dreht sich weg und läuft aus dem Bild, der leere Himmel steht noch 0.4 s | Musik |
| 5 | 4.32–5.32 | Detail Beine, Kamera auf Schienbeinhöhe fährt seitlich mit, Bewegungsunschärfe | Laufschritte durchs Gras, Schuhe und Socken gross | Musik |
| 6 | 5.32–6.32 | Nah von vorne, die Kamera fährt rückwärts vor ihm her, leicht von unten | läuft auf die Kamera zu, lächelt, schaut einmal kurz hinein | Musik |
| 7 | 6.32–7.48 | Totale von der Seite, Bäume dahinter | hüpft mit ausgebreiteten Armen («Flugzeug») von links nach rechts | Musik |
| 8 | 7.48–8.70 | Halbtotale von vorne, hohes Gras, viel Himmel | Flugzeugarme, reisst einen Arm hoch, springt, dreht ab | Musik |
| 9 | 8.70–10.24 | Supertotale: winzige Figur im grossen Feld | dreht sich mit ausgebreiteten Armen im Kreis | Musik wird dünner: die Atempause |
| 10 | 10.24–11.68 | Nah, Weitwinkel, von vorne, leicht von unten | lacht laut, greift mit der Hand zur Linse, zeigt auf den Zuschauer | Musik wieder voll |
| 11 | 11.68–12.44 | Bodenebene: die Kamera liegt im Gras, Füsse rauschen vorbei, stark unscharf | der Satz erscheint: «It's meant to be fun.» (klein, weiss, Mitte) | Musik |
| 12 | 12.44–13.60 | Totale: Teich mit Holzgeländer | läuft dem Geländer entlang, Arme ausgebreitet | Musik, der Satz steht |
| 13 | 13.60–15.04 | Halbtotale tief, auf Höhe des Wassers | rennt durch knöcheltiefes Wasser, es spritzt. Bei 13.8 s knallt «RUNNA KNOWS» riesig über das Bild, er läuft rechts hinaus, das leere Bild steht bis 15.0 s | Wasser, Musik, Schluss |

**Was das Video ausmacht**

- **Ritual vor dem Start.** Drei Detailaufnahmen (Ohr, Gesicht, Uhr), ganz leise. Die Musik setzt genau mit dem Tippen auf die Uhr ein: der Zuschauer startet mit.
- **Freude statt Quälerei.** Flugzeugarme, Sprünge, Drehen, Lachen, Wasser. Kein Keuchen, kein Schweiss, keine Pace-Zahl.
- **Die Bildgrösse wechselt bei jedem Schnitt:** Detail, Gross, Detail, Halbnah, Detail, Nah, Totale, Halbtotale, Supertotale, Nah, Boden, Totale, Halbtotale.
- **Eine Atempause.** Die Supertotale ist mit 1.5 s die längste Einstellung. Danach wirkt das Lachen in die Linse doppelt.
- **Der Blick in die Kamera** bei 10.2 s: Ab hier ist der Zuschauer gemeint.
- **Ein Satz, spät.** Erst nach zwei Dritteln, klein. Dann die Marke als riesiger Schriftzug über dem laufenden Bild, kein Logo-Film.
- **Weiches Licht, ruhige Farben.** Bewölkt, leicht entsättigt, Grün Richtung Oliv, viel Himmel. Natürliche Bewegungsunschärfe an Beinen und Armen.
- **Kleidung ruhig und hell:** naturweisses T-Shirt mit kleinem Aufdruck, dunkelblaue Shorts, salbeigrüne Socken, helle Schuhe, weisser Kabel-Kopfhörer, Uhr mit hellem Armband. Nahbar, kein Profi-Look.

**Was wir übernehmen**

- Aufbau (Ritual, Start mit der Musik, Spiel, Atempause, Blick, Satz, Höhepunkt, Marke), Rhythmus, Licht, Freude, ein einziger Satz.
- Die Bildgrössen-Folge und die Länge: 15 s plus Marke.

**Was wir anders machen**

- **Eigene Worte, auf Deutsch.** Der Satz nach zwei Dritteln sagt, was Sniixx tut. Der Schriftzug am Schluss sagt, was du tust («DU LÄUFST.»). Beides kommt aus dem Satz der Website: «Dein Coach denkt voraus. Du trainierst.»
- **Eigene Schrift, Farbe, Klang:** Schibsted Grotesk ExtraBold statt Handschrift, eine Endkarte in Signalrot mit Zeichen und Wortmarke, die zwei Glocken der Serie.
- **Unser Erkennungszeichen:** Socken in Signalrot statt salbeigrün.
- **Ein echter Produktmoment:** Auf der Garmin steht die Einheit aus Sniixx, kein Countdown einer fremden App.
- **Schweizer Winter** statt Sommerwiese: Hochnebel, Raureif, Pfützen, Schnee.
- Warum so viel eigen: Wer Aufbau UND Satz UND Schriftbild nachmacht, riskiert die Verwechslung mit Runna (UWG Art. 3 Abs. 1 lit. d) und sieht aus wie ein Abklatsch. Das Format gehört niemandem.

### 2. kuuttiaku, «Discipline, Motivation, Obsession»

- 15.9 s, 25 Bilder je Sekunde, 15 Einstellungen: im Schnitt eine neue alle 1.06 s, jeder Schnitt auf einem Satzteil.
- Eine Stimme aus dem Off (englisch, ruhig) trägt alles: «There is a relationship between discipline, motivation and obsession, right? So discipline is I will make myself do the thing. Motivation is I want to do the thing. And obsession is I can't not do the thing.»
- Jedes gesprochene Wort steht im Bild: kleine Wörter gestreut neben der Person, die Begriffe riesig in Grossbuchstaben in der Mitte. Der Schluss «I CAN'T NOT DO THE THING.» kommt Wort für Wort gross.
- Darunter ein dunkler Beat um 75 BPM mit tiefem Bass, in den letzten 2 s ein Anstieg. Kein Logo bis zum Schluss.
- Schwimmen, Velo, Laufband, Gym, Laufen, dazwischen Schreibtisch, Hotelzimmer und Büro: das Leben eines Athleten mit Job.

| # | Zeit | Einstellung | Was passiert | Ton und Text |
|---|---|---|---|---|
| 1 | 0.00–0.64 | Nah von hinten: bis zur Brust im See, blaue Stunde, Petrol-Töne | rückt die weisse Badekappe zurecht | Stimme «There is a …», die Wörter klein links ins Bild gestreut |
| 2 | 0.64–2.36 | Totale von der Seite: Rennvelo am Strassenrand, Abendlicht, Feld | trinkt aus der Flasche | «relationship», «between» klein rechts oben |
| 3 | 2.36–3.04 | Halbnah: dunkles Gym, zwei Läufer auf Laufbändern, Neonröhren | laufen | «DISCIPLINE» gross in der Mitte |
| 4 | 3.04–3.84 | Detail schwarzweiss: Schulter und Hals mit Schweiss | atmet | «MOTIVATION» gross |
| 5 | 3.84–5.92 | Halbnah von unten: Gym, Brustgurt, Neonlicht | schaut auf die Uhr | «OBSESSION.», dann «DISCIPLINE» gross |
| 6 | 5.92–7.52 | Halbtotale von vorne: Schotterweg, Wald, grauer Himmel, Kamera fährt rückwärts | läuft auf die Kamera zu | «is», «I», «will», «make» klein gestreut |
| 7 | 7.52–8.32 | Halbtotale von oben: Schreibtisch am Abend, Lampe, Kopfhörer | arbeitet am Computer | «myself», «do», «the», «thing.» klein gestreut |
| 8 | 8.32–9.24 | Nah schwarzweiss von hinten: Neopren, See | setzt die Schwimmbrille auf | «MOTIVATION» gross |
| 9 | 9.24–9.96 | Nah von hinten am See, bewölkt | trinkt | «is», «I» klein |
| 10 | 9.96–10.76 | Halbtotale: Hotelzimmer, Laptop im Bett, warmes Licht | arbeitet | «want», «to», «do», «the» klein |
| 11 | 10.76–11.44 | Halbnah: Büro, Mütze, schwarzer Pulli | tippt | «thing.» klein |
| 12 | 11.44–12.40 | Nah schwarzweiss: Oberkörper im Gym | atmet | «and» klein, «OBSESSION», «IS» gross |
| 13 | 12.40–13.20 | Nah von unten, Weitwinkel: Gym, Tanktop | schaut hoch | «I», «CAN'T» gross |
| 14 | 13.20–13.92 | Halbnah: dunkles Gym, Mütze verkehrt herum | schiebt den Schlitten | «NOT», «DO», «THE» gross nacheinander |
| 15 | 13.92–15.88 | Totale schwarzweiss: Läufer vor einem Feld, von der Seite | läuft durchs Bild | «THING.» gross, der Beat steigt an, dann Schluss |

**Was das Video ausmacht**

- **Ein Gedanke in drei Teilen,** gesprochen: Begriff, dann seine Erklärung. 14 s Stimme, keine Musik-Pause.
- **Jedes Wort im Bild:** klein und gestreut neben der Person, solange erklärt wird; riesig in der Mitte, wenn ein Begriff fällt. Das letzte Satzende kommt Wort für Wort gross.
- **Bildwechsel auf jedem Satzteil:** 15 Einstellungen in 15.9 s.
- **Sport und Alltag im Wechsel:** drei Ausdauersportarten und Gym, dazwischen Schreibtisch, Hotel und Büro. Das ist Identität («so lebe ich»), nicht Freude.
- **Dunkel und kühl:** Petrol und Blau, warme Haut, drei Einstellungen in Schwarzweiss genau bei den grossen Begriffen.
- **Kleidung schlicht:** dunkel oder grau, weisse Badekappe, weisser Helm, weisse Socken, Mütze. Ein Teamtrikot ist das einzige Logo.

**Was wir übernehmen**

- Stimme mit Wort-für-Wort-Schrift, die grossen Begriffe in der Mitte, das Wort-für-Wort-Ende.
- Der Wechsel zwischen Sport und Alltag (Schule, Schreibtisch, Wecker), die dunklen Farben, Schwarzweiss zur Betonung.

**Was wir anders machen**

- **Eigener Text, eigene Stimme:** Der Ton der Vorlage klingt nach einem fremden Podcast-Ausschnitt. Den dürften wir weder posten noch in Anzeigen nutzen. Du sprichst einen eigenen Gedanken.
- **Auf Hochdeutsch gesprochen:** Nur so passen die Wörter im Bild zu dem, was man hört. Schweizer Färbung ist erwünscht.
- **Ein Gedanke, der nach Sniixx klingt:** klug statt nur hart. Kein Pathos über Besessenheit; bei uns zählt, was heute dran ist.
- **Absender in den ersten 3 s, Endkarte in Signalrot, Socken in Signalrot,** und kein freier Oberkörper in Nahaufnahme (Körperbild, Meta).

## Für jedes Video

### Kamera (iPhone)

- **Einstellungen → Kamera → Video aufnehmen: 4K, 25 fps.** Das Licht in der Schweiz flackert mit 50 Hz. Mit 25 fps flimmert nichts in der Halle, im Gym und unter Strassenlampen. Runna ist auch mit 25 fps gedreht.
- **Im selben Menü «HDR-Video» ausschalten, also SDR.** Instagram zeigt HDR je nach Handy zu hell oder flau, und Bildschirmaufnahmen, Endkarte und Schrift sind SDR: gemischt gibt das Farbsprünge. Im Selbstversuch musste das HDR-Video der Uhr erst umgerechnet werden, sonst war es flau.
- **Einstellungen → Kamera → Formate: «Hohe Effizienz» (HEVC), ProRes aus, kein Apple Log.** ProRes braucht in 4K rund 1 GB für 10 Sekunden, HEVC rund 30 MB. Ein Drehtag in ProRes wären über 100 GB, die weder aufs Handy passen noch zu mir kommen, und Instagram rechnet am Ende ohnehin auf 1080×1920 mit wenig Datenrate herunter. Apple Log braucht eine Farbkorrektur, sonst ist es flau. In der Blackmagic-App dasselbe: H.265, Rec.709.
- **Einstellungen → Kamera → Zeitlupe aufnehmen: 1080p, 120 fps.** Zeitlupe nur dort, wo im Drehbuch «120 fps» steht.
- **Raster einschalten** (Einstellungen → Kamera → Raster): Horizont gerade, Person auf einer Drittellinie.
- **Immer hochkant drehen (9:16)**, das Handy senkrecht. Nichts quer filmen, auch keine Totalen.
- **Belichtung und Schärfe sperren:** auf das Gesicht tippen und halten, bis «AE/AF-Sperre» erscheint. Dann mit dem Sonnen-Regler leicht dunkler ziehen (etwa −0.5). Der Himmel bleibt gezeichnet, das Bild wirkt filmischer.
- **Kein Kinomodus, kein Porträt-Filter.** Beide machen an Haaren und Armen hässliche Kanten. Unschärfe kommt von 2× oder 3× und Abstand.
- **Action-Modus** nur für die Mitlauf-Einstellungen und nur bei Tageslicht. In der Dämmerung rauscht er.
- **Linse vor jeder Einstellung abwischen.** Kommt das Handy im Winter aus der warmen Tasche, beschlägt es: zwei Minuten draussen liegen lassen.
- Flugmodus an, Akku voll, Powerbank dabei, mindestens 30 GB frei (4K mit 25 fps braucht rund 150 MB pro Minute).
- **Für den echten Runna-Look (freiwillig):** die Gratis-App «Blackmagic Camera». 25 fps, Shutter 180° (= 1/50 s) gibt die natürliche Bewegungsunschärfe an Beinen und Armen; Weissabgleich fix (bewölkt 6000 K, Halle 4000 K). Bei Sonne ist 1/50 s zu hell: dann einen ND-Filter zum Aufstecken (ND8 bis ND16) oder einfach die normale Kamera-App.

### Objektive und Bildgrössen

- **0.5× (Ultraweitwinkel):** Energie und Nähe. Lachen in die Kamera, Hand zur Linse, Bodenaufnahmen, enge Räume (Gym, Garderobe). Mindestens 40 cm Abstand zum Gesicht, sonst wird die Nase gross (ausser es soll lustig sein).
- **1×:** Details (Uhr, Schuhe, Hände, Handy), Halbnahe, Gesichter ab einem Meter.
- **2×, 3× oder 5× (Tele):** Läufe im Profil mit unscharfem Hintergrund, Totalen von weit weg. Berge und Bäume wirken dann gross hinter der Person.
- **Detail:** nur ein Ding (Uhr, Auge, Schuh). **Gross:** das Gesicht füllt das Bild. **Nah:** Kopf und Schultern. **Halbnah:** bis zur Hüfte. **Halbtotale:** die ganze Person. **Totale:** Person und Ort. **Supertotale:** die Person ist winzig, der Ort ist alles.

### Kamerabewegung ohne teures Material

- **Mitlaufen:** Die Kamera-Person läuft seitlich mit, Knie leicht gebeugt, kleine schnelle Schritte, Handy mit beiden Händen vor der Brust, Ellbogen am Körper.
- **Velo-Fahrt:** Die Kamera-Person fährt auf dem Velo neben oder vor der Person her (Feldweg ohne Verkehr). Das ist die ruhigste Fahrt ohne Gimbal.
- **Rückwärts vor der Person:** nur auf ebenem, bekanntem Weg, und eine dritte Person führt die Kamera-Person an der Schulter. Ohne dritte Person: vorwärts vorauslaufen und das Handy über die Schulter nach hinten halten (0.5×).
- **Boden:** Handy in der Hülle flach ins Gras oder an einen Stein gelehnt, 0.5×, die Person rennt 30 bis 50 cm daran vorbei.
- **Stativ:** für alles, was du allein drehst (Supertotale, Details am Handgelenk). Ein kleines Handy-Stativ reicht.
- Ein Gimbal (z. B. DJI Osmo Mobile) ist schön, aber nicht nötig.

### Licht und Zeit

- **Am besten: bewölkt oder Hochnebel.** Weiches Licht wie bei Runna, keine harten Schatten. Der Schweizer Winter liefert das gratis.
- **Bei Sonne** nur die erste und die letzte Stunde, Sonne von hinten oder von der Seite, nie mittags.
- **Tageslicht Ende November bis Mitte Dezember:** etwa 07:50 bis 16:40. Die Aussenaufnahmen eines Drehtags sind um 15:45 im Kasten.
- **Dunkel** (Stirnlampe, Flutlicht, Strassenlicht) nur in den Drehbüchern, die es verlangen. Dann 25 fps und das Handy ruhig halten (Stativ oder Velo-Fahrt).

### Ton am Set

- **Originalton immer mitlaufen lassen:** Schritte, Atem, Kabelrascheln, Piepen der Uhr, Wasser, Schlitten, Ball. Die ersten ein bis zwei Sekunden jedes Kino-Films sind Originalton.
- Bei Wind das Mikrofon unten am Handy mit der Hand abschirmen, nicht zuhalten.
- Keine Musik laut am Set abspielen. Zum Mitbewegen leise über einen Kopfhörer.

### Klappe, Takes, Übergabe

- **Klappe:** vor jeder Einstellung eine Sekunde die Nummer in die Kamera: mit den Fingern die Shot-Nummer zeigen und sagen «Kino LA 1, Shot 3, Take 2». So finde ich beim Schneiden jede Stelle.
- **Jede Einstellung mindestens dreimal.** Zwei Sekunden vor der Bewegung starten, zwei Sekunden danach stoppen. Bewegungen drei bis fünf Sekunden länger filmen als im Drehbuch, damit der Schnitt auf den Takt passt.
- **Übergabe im Original** (AirDrop, Kabel oder iCloud-Link), nie über WhatsApp oder Telegram: die komprimieren. Ein Ordner je Video-Kennung, z. B. «KINO-LA-1».
- **Bildschirmaufnahmen** (App, Telegram, Uhr) am Handy mit der eingebauten Bildschirmaufnahme, Hochformat, Nicht-stören an (keine fremden Mitteilungen im Bild).

### Schnitt und Musik

- **Längen:** Kino 15 bis 17 s (wie Runna: 15 s plus Marke). POV und Frage-Karte 8 bis 15 s (ein Witz, ein Moment). Alltag, Beweis und Liste 20 bis 40 s. Mikrofon und Interview 45 bis 60 s. So liegen auch die erfolgreichen Vorbilder: um 10 s oder zwischen 45 und 90 s.
- **Ton an:** Über 75 % der Reels laufen mit Ton (Meta 2024), Sprache und Musik zusammen wirken doppelt so stark auf Interesse an der Marke wie Musik allein (Meta 2025). Die Kino-Filme bleiben ohne Sprache wie die Vorlage; die anderen Richtungen haben deine Stimme. So zeigt der Test, was bei uns besser läuft.
- **Wo du sprichst: Schweizerdeutsch,** in deinen eigenen Worten. Die Sätze im Drehbuch sind der Inhalt, nicht der Wortlaut. Der Untertitel steht auf Hochdeutsch und so, wie er im Drehbuch steht (er ist geprüft).
- **Ein Gesicht in den ersten 3 s,** wo es geht: rund 10 % mehr Zuschauer nach 10 Sekunden (Emplifi, 10'110 Reels, 2026).
- **Zum Weiterschicken schreiben:** Instagram verteilt Reels am stärksten nach «Sends» (Weiterleitungen pro Reichweite, Adam Mosseri). Darum endet jede Beschriftung, wo es passt, mit «Schick das …».
- **Schnitt auf den Schlag.** Kino: alle drei bis vier Schläge (etwa 1 bis 1.3 s), einmal eine Atempause von 1.5 bis 2 s.
- **Die erste Sekunde bewegt sich.** Kein stehendes Bild, kein Logo, keine Begrüssung.
- **Die Musik setzt mit einer Handlung ein:** Uhr starten, Tür auf, Schlitten los, Anpfiff.
- **Vor dem Schriftzug 0.3 s nur Originalton** (Spritzen, Atem), dann der Schriftzug auf den Schlag mit den zwei Glocken der Serie (E6 und H6, wie im Selbstversuch).
- **Farbe:** alle Videos gleich. Leicht entsättigt (etwa −15), Grün Richtung Oliv, Schatten leicht angehoben, Haut warm, feines Korn. Kein Instagram-Filter.
- **Musik für normale Beiträge:** ein Song aus der Instagram-Bibliothek geht. **Für Anzeigen nicht:** dort nur Musik aus der Meta Sound Collection oder eigene. Ich baue dir pro Richtung einen eigenen Track wie beim Launch-Film; dann gibt es keine Lizenzfrage und jeder Schnitt sitzt auf dem Schlag.
- **Wer schneidet:** Schick mir die Clips, dann schneide ich sie in Remotion (wie den Selbstversuch). Schneidest du selbst in CapCut, gelten dieselben Zeiten aus dem Drehbuch.

### Text im Bild und Endkarte

- **Absender in den ersten 3 Sekunden, in jedem Video:** Zeichen und Wortmarke «sniixx» klein (48 px hoch), weiss mit weichem Schatten, oben links im sicheren Bereich (60 px von links, 290 px von oben), von 0.0 bis 3.0 s, ohne Animation. Warum: Wer die Marke erst am Schluss zeigt, verliert sie. Bei Ons Kino-Film mit Elmo übersahen 55 % die Marke, die nur 2.2 s am Ende stand (iSpot 2025). Marke in den ersten 2 s: 25 % mehr Markenwahl (System1 für TikTok 2025). Die Garmin zeigt nur den Namen der Einheit, nicht «Sniixx».
- **Die Marke höchstens ein Viertel der Zeit im Bild:** Absender (3 s) plus Endkarte (1.2 s) reichen. Kein Dauer-Logo in der Ecke.
- **Der Satz nach zwei Dritteln:** Schibsted Grotesk SemiBold, 44 px bei 1080 px Breite, weiss, mit Punkt, weicher Schatten. Mitte, auf halber Höhe. Steht 2 bis 3 s. Höchstens 32 Zeichen pro Zeile, höchstens zwei Zeilen.
- **Der Schriftzug:** Schibsted Grotesk ExtraBold, Grossbuchstaben, weiss, 150 bis 190 px, zwei Zeilen, ohne Animation. Er ersetzt den Satz hart auf dem Schlag und steht bis zum Ende der Einstellung (etwa 1.2 s).
- **Endkarte (1.2 s):** Signalrot (#D92B20) über das ganze Bild, Zeichen und Wortmarke in Weiss in der Mitte, darunter klein «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige).
- **Sicherer Bereich (1080×1920):** Text nur zwischen 270 und 1250 px von oben, links 60 px und rechts 230 px frei. Oben liegt der Kopf von Instagram, unten die Beschriftung, rechts die Knöpfe.
- **Haken-Text** (POV, Alltag, Beweis): ab dem ersten Bild sichtbar, höchstens sechs Wörter, oben im sicheren Bereich (300 bis 520 px von oben).
- **Wo gesprochen wird: Untertitel immer eingebrannt.** Die meisten schauen zuerst ohne Ton.
- **Manifest: jedes Wort im Bild.** Kleine Wörter (Schibsted Grotesk Bold, 44 px, weiss) erscheinen genau auf dem gesprochenen Wort, gestreut in einer lockeren Schräge neben der Person, nie über dem Gesicht; sie bleiben bis zum Satzende. Die grossen Begriffe (ExtraBold, Grossbuchstaben, 150 bis 180 px, warmes Weiss) stehen in der Mitte, bis zum nächsten Schnitt. Kein Einblenden, harte Schnitte.

### Recht und Sicherheit

- **Einwilligung:** Jede erkennbare Person unterschreibt vor dem Dreh, dass das Video als Beitrag und als Anzeige laufen darf. Unter 18 unterschreiben die Eltern mit.
- **Felder:** Im Winter sind viele Äcker angesät. Nur auf Wegen, gemähten Wiesen und Allmenden drehen, sonst den Bauern fragen.
- **Gym, Box, Sportplatz, Hallenbad:** vorher den Inhaber oder den Verein fragen. Keine fremden Gäste erkennbar im Bild.
- **Keine fremden Logos gross im Bild:** kein Vereinswappen, kein Gym-Logo, keine andere Trainings-App. Kleine Marken auf Schuhen und Kleidern sind in Ordnung.
- **Kein Vergleich mit Runna oder anderen Apps** im Bild oder im Text (UWG).
- **App-Bildschirme nur echt:** Aufnahmen aus deinem Konto, nichts nachgebaut. Schneller als echt nur mit dem Wort «Zeitraffer» im Bild. Vor dem Posten prüfen, ob private Werte, Orte oder Namen zu sehen sind.
- **Nur Geräte im Bild, die man heute verbinden kann.** WHOOP, Oura, COROS und Suunto stehen auf «bald»: weder am Handgelenk noch im Text.
- **Wasser und Kälte:** nur knöcheltief, nur stehendes oder ruhiges Wasser, nie auf Eis, nie in Flüssen mit Strömung. Trockene Socken und Schuhe dabei, nach jedem Take sofort warm anziehen. Unter 3 °C keine Wasser-Einstellung, dann die Pfütze.
- **Strassen:** nur Wege ohne Verkehr. Niemand geht rückwärts ohne Führung.
- **Keine Vorher-nachher-Bilder, kein Körperbild, keine Gesundheitsversprechen** (Meta-Richtlinien; die Prüfung der App sperrt sie).

## Kleidung

Alle Videos tragen dieselbe ruhige Grundgarderobe mit einem einzigen roten Punkt. So erkennt man in einer Sekunde, dass das Sniixx ist, auch ohne Logo. Runna macht es genauso: hell, nahbar, ein farbiger Akzent an den Socken.

**Grundgarderobe**

- **Oberteil:** T-Shirt in Naturweiss (ecru), locker (eine Grösse grösser), Baumwolle oder Baumwoll-Look, höchstens ein kleiner Schriftzug. Kein reines Weiss (blendet), kein glänzendes Funktionsshirt.
- **Unter 8 °C:** dasselbe als Langarm in Ecru, darunter ein dünnes, enges Funktionsshirt. Für die Ritual-Einstellungen geht ein Sweatshirt in Ecru oder Hellgrau.
- **Hose:** Laufshorts dunkel (navy, anthrazit oder schwarz), 5 bis 7 Zoll, ohne grosses Logo. Unter 3 °C: schwarze lange Tights unter den Shorts.
- **Socken: Signalrot, mittelhoch.** Das ist unser Erkennungszeichen. In jeder Fuss-Einstellung gut sichtbar.
- **Schuhe:** hell (weiss, hellgrau, creme), sauber geputzt. Die Marke ist egal.
- **Uhr:** deine Garmin, auf dem Display die Einheit aus Sniixx. Armband möglichst hell oder neutral.
- **Kopfhörer:** weisse Kabel-Kopfhörer (Apple EarPods, USB-C oder Lightning, rund 20 CHF). Das Kabel sagt «jetzt kommt Musik», im Runna-Film ist es das erste Bild.
- **Haare:** natürlich, ruhig verwuschelt. Mütze nur, wo das Drehbuch sie nennt (dann Signalrot oder Ecru).

**Je Sportart**

- **Laufen:** die Grundgarderobe.
- **Hybrid und Gym:** Ecru-T-Shirt oder -Tanktop, schwarze Shorts, rote Socken, flache Trainingsschuhe, Kreide an den Händen. Kein Gürtel mit Logo.
- **Rennrad:** schlichtes Trikot (schwarz, navy oder ecru) ohne Teamlogos, schwarze Trägerhose oder Tights, rote Socken, weisser oder schwarzer Helm. Die Brille in Nahaufnahmen hochschieben.
- **Mountainbike:** Ecru-Shirt oder dunkles Langarm, dunkle Shorts, rote Socken, Helm.
- **Fussball:** neutrales Trainingsshirt in Ecru oder Weiss ohne Wappen, schwarze Hose, Stutzen in Signalrot. Die Mitspieler in dunklen Leibchen.
- **Langlauf:** enges schwarzes Langarm oder dunkle Langlaufjacke, schwarze Tights, Mütze oder Stirnband in Signalrot (die Socken sieht man nicht).
- **Motocross:** die eigene Ausrüstung des Fahrers, nur mit seiner Einwilligung und der des Filmers. Sponsorenlogos nie formatfüllend.

**Nie**

- Neonfarben und grosse Logos.
- Rot an einer anderen Stelle als dem Akzent: das Rot gehört der Marke.
- Sonnenbrille in Nahaufnahmen: die Augen tragen die Freude.
- WHOOP, Oura, COROS oder Suunto am Handgelenk (lassen sich noch nicht verbinden).
- Aufdrucke fremder Apps, Vereine oder Gyms.

**Mitbringen**

- Ersatz-Shirt, trockene rote Socken, zweites Paar Schuhe, Handtuch.
- Warme Jacke, Mütze und Handschuhe für zwischen den Takes (vor jedem Take ausziehen).
- Fusselrolle, Taschentücher (Nase im Winter), Wasser, etwas Süsses.

## Drehtage

### D1 Feld und Wasser

**Wann:** ein bewölkter Tag, 10:00 bis 15:45. **Wo:** Feldweg mit Wiese und Waldrand, eine Pfütze oder Furt, ein gerader flacher Abschnitt von 40 m. **Wer:** Fynn, eine Kamera-Person, die Nordic-Walkerin (ab 13:00).

**Videos:** KINO-LA-1, POV-LA-1, POV-LA-2, BEWEIS-LA-1, BEWEIS-LA-2, KINO-MS-1 (DI Laufen), KINO-MS-4 (Laufen), STIMME-MS-1 (Pfütze, 120 fps), MANIFEST-MS-1 (Schotterweg, Feld), MANIFEST-LA-1 (grauer Feldweg, Überholen), KINO-LA-5 (Training: Füsse im Matsch, Uhr beim Intervall)

**Ablauf**

- 10:00 Einlaufen, dann BEWEIS-LA-2 Zone 1 bis 3
- 10:45 KINO-LA-1 ohne die Pfütze
- 12:00 BEWEIS-LA-1 (Lauf-Teil) und die Zusatz-Shots für KINO-MS-1 und KINO-MS-4
- 13:00 POV-LA-1 mit der Walkerin
- 13:45 POV-LA-2 (die Typen draussen)
- 14:30 BEWEIS-LA-2 Zone 4 und 5
- 15:00 Pfütze zuletzt (nasse Schuhe): KINO-LA-1 Shot 13 und die Zeitlupen

**Packliste**

- Garmin geladen, die Einheit des Tages darauf
- EarPods mit Kabel
- Stativ, Powerbank
- zwei Paar rote Socken extra, zweite Schuhe, Handtuch, warme Jacke
- Stirnband, Hoodie, selbstgemachte Startnummer, drei Jacken (POV-LA-2)
- Einwilligung der Walkerin

### D1b Lauftreff

**Wann:** Samstag, 09:00 bis 11:00. **Wo:** derselbe Feldweg oder ein breiter Uferweg. **Wer:** Fynn, vier bis sechs Freundinnen und Freunde, eine Kamera-Person mit Velo.

**Videos:** KINO-LA-4, STIMME-LA-2, POV-LA-2 (Wettkämpfer mit der Gruppe)

**Ablauf**

- 09:00 Einwilligungen, rote Socken verteilen
- 09:15 KINO-LA-4
- 10:00 STIMME-LA-2 (Interviews im Laufen)
- 10:40 POV-LA-2 Shot 4

**Packliste**

- rote Socken für alle (Fünferpack)
- Hand-Mikrofon mit rotem Würfel, zwei Funkmikrofone
- Velo für die Kamera-Person
- Einwilligungen

### D2 Morgen und Nebel

**Wann:** früh 06:45 bis 08:15, Nachmittag 14:00 bis 16:30, an einem Tag mit Hochnebel. **Wo:** Zuhause und Dorfstrasse (morgens), ein Hügel über der Nebeldecke (nachmittags). **Wer:** Fynn, eine Kamera-Person.

**Videos:** KINO-LA-3, KINO-LA-2, ALLTAG-LA-1 (nur nach einer echten kurzen Nacht), MANIFEST-LA-1 (Wecker, Stirnlampe, Regen), MANIFEST-MS-1 (Ufer in der blauen Stunde, Regen), MANIFEST-HY-1 (lockerer Lauf im Nebel), KINO-LA-5 (Training: Schuhe im Flur, Gesicht mit Stirnlampe, Stirnlampen-Klick)

**Ablauf**

- 06:45 KINO-LA-3 Shots 1 und 2 zuhause
- 07:00 KINO-LA-3 draussen bis zum ersten Licht
- 14:00 auf dem Hügel: KINO-LA-2 oben zuerst, solange die Sonne steht
- 15:30 KINO-LA-2 unten im Nebel

**Packliste**

- Stirnlampe
- Stativ
- Wetter-App mit Nebelobergrenze, Webcam vom Hügel
- zweites Langarm
- Stirnlampe auch für den Abstieg

### D3 Box

**Wann:** eine ruhige Zeit ohne Gäste, z. B. Sonntag 12:00 bis 16:00. **Wo:** CrossFit-Box oder Gym mit Schlitten, Wall-Ball-Ziel, Rudergerät und Tür nach draussen (mit Erlaubnis). **Wer:** Fynn, ein Trainingspartner, ein Kollege als Kampfrichter, eine Kamera-Person.

**Videos:** KINO-HY-1, POV-HY-1, POV-HY-2, STIMME-HY-1, ALLTAG-HY-1 (Training), BEWEIS-HY-1 (Kraft-Clips), KINO-MS-1 (MO Kraft), KINO-MS-4 (Hyrox, Fitness), STIMME-MS-1 (Kreide, 120 fps), MANIFEST-HY-1 (Box), MANIFEST-MS-1 (Laufband, Kreide, Schlitten)

**Ablauf**

- 12:00 STIMME-HY-1 (noch frisch, Stimme klar)
- 12:45 KINO-HY-1
- 13:45 POV-HY-2 mit dem Partner
- 14:30 POV-HY-1 mit dem Kampfrichter
- 15:15 Zusatz-Shots für KINO-MS-1, KINO-MS-4, BEWEIS-HY-1, ALLTAG-HY-1

**Packliste**

- Kreide
- Leiter für die Aufnahme von oben
- Funkmikrofon
- schwarzes Shirt für den Kampfrichter
- neue Schuhe im Karton (STIMME-HY-1)
- Einwilligungen, Erlaubnis der Box

### D4 Platz und Strasse

**Wann:** 11:00 bis 18:30 (Strasse am Tag, Platz ab 16:45 im Flutlicht). **Wo:** Nebenstrassen mit Kurven und einem Dorfbrunnen, Kunstrasen mit Flutlicht (mit Erlaubnis des Vereins). **Wer:** Fynn, Erich (Rennrad), fünf bis acht Mitspieler, drei Freunde als Trainer, eine Kamera-Person.

**Videos:** KINO-MS-5, KINO-MS-1 (Velo, Matchli), POV-MS-1, KINO-MS-2, BEWEIS-MS-1 (Match), KINO-MS-4 (Rennrad, Mountainbike, Fussball), MANIFEST-MS-1 (Velo im Abendlicht, Flutlicht), KINO-LA-5 (Training: Hände auf den Knien im Flutlicht)

**Ablauf**

- 11:00 KINO-MS-5 mit Erich
- 13:30 KINO-MS-1 Velo-Shots, KINO-MS-4 Rennrad und Mountainbike
- 15:30 POV-MS-1 am Spielfeldrand (noch hell)
- 16:45 KINO-MS-2 im Flutlicht
- 17:45 KINO-MS-1 Matchli, BEWEIS-MS-1, KINO-MS-4 Fussball

**Packliste**

- Ball, Pfeife, dunkle Leibchen
- rote Stutzen
- Stoppuhr, Klemmbrett, Trainerjacke ohne Wappen
- Rennrad, Helm, Velo für die Kamera-Person
- Einwilligungen, Erlaubnis des Vereins

### D5 Schnee

**Wann:** sobald Schnee liegt, 10:00 bis 15:00. **Wo:** eine Loipe mit Wald und offener Ebene. **Wer:** Fynn (oder wer gut Langlauf fährt), eine Kamera-Person auf Ski.

**Videos:** KINO-MS-3, KINO-MS-4 (Langlauf), STIMME-MS-1 (Schnee, 120 fps)

**Ablauf**

- 10:00 Wald-Shots
- 12:00 Ebene und Supertotale
- 14:00 der Fall in den Tiefschnee zuletzt

**Packliste**

- Langlauf-Ausrüstung
- rote Mütze
- Handwärmer für den Akku
- Loipenpass

### D6 Chlauslauf

**Wann:** Samstag, 5.12.2026. **Wo:** Start- und Zielgelände in Niederrohrdorf, mit Erlaubnis des Veranstalters. **Wer:** Fynn, eine zweite Person für die Einwilligungen; läuft Fynn selbst mit, betreut sie das Mikrofon, und zwei Kamera-Personen stehen am Ziel (KINO-LA-5).

**Videos:** STIMME-LA-1, MANIFEST-LA-1 (Startnummer, Start, auf der Strecke), KINO-LA-5 (Zieleinlauf, alle Ziel-Shots)

**Ablauf**

- eine Stunde vor dem ersten Start aufbauen
- Mikrofon steht, bis die letzten im Ziel sind
- für KINO-LA-5: Kamera A und B zehn Minuten vor Fynns erwarteter Zielzeit bereit, beide mit 120 fps; nach dem Lauf je ein Foto der Ausschnitte (Füsse, Gesicht, Hände, Uhr) für die Trainings-Shots

**Packliste**

- Mikrofon mit rotem Würfel auf Stativ
- Schild A3 «Warum läufst du heute?»
- zwei Handys auf Stativen, Funkmikrofon
- viele Einwilligungen, Stifte
- Flyer

### W Über eine Woche

**Wann:** eine normale Trainingswoche, jeden Tag 10 Minuten. **Wo:** wo das Training wirklich stattfindet. **Wer:** Fynn, meist allein mit Stativ.

**Videos:** ALLTAG-MS-1, BEWEIS-HY-1, ALLTAG-LA-2 (Folgen 1 und 2), MANIFEST-MS-2, MANIFEST-MS-1 (Schreibtisch, Wecker), MANIFEST-HY-1 (Treppe, Bettkante), KINO-LA-5 (Faszienrolle, Regen am Fenster)

**Ablauf**

- jeden Tag zwei Clips: einer vom Training, einer vom Alltag davor

**Packliste**

- Stativ
- /plan der Woche

### S Stimme

**Wann:** 30 Minuten, vor den Drehtagen der Manifest-Videos. **Wo:** ein ruhiger, gedämpfter Raum (Kleiderschrank, Zimmer mit Vorhängen und Teppich). **Wer:** Fynn.

**Videos:** MANIFEST-MS-1, MANIFEST-LA-1, MANIFEST-HY-1, MANIFEST-MS-2

**Ablauf**

- Funkmikrofon am Kragen oder Handy 20 cm vor dem Mund, Flugmodus
- jeder Text dreimal, ruhig, Hochdeutsch, nach jedem Satz eine halbe Sekunde Pause
- die Aufnahmen schickst du mir zuerst: Ich lege die Zeiten fest, dann wird gedreht

**Packliste**

- Funkmikrofon oder Kopfhörer mit Mikrofon
- die Texte ausgedruckt oder auf dem zweiten Handy
- ein Glas Wasser

### B Bildschirm

**Wann:** eine Stunde zuhause, nach den Drehtagen. **Wo:** am Handy. **Wer:** Fynn.

**Videos:** alle Bildschirmaufnahmen: /plan, Chat, Garmin-Menü, Zonen, Kalender

**Ablauf**

- Nicht-stören an, volle Helligkeit, Hochformat
- jede Aufnahme mit 2 s Ruhe davor und danach
- langsam scrollen: schneller machen kann ich im Schnitt, langsamer nicht

**Packliste**

- Handy geladen
- die echten Chats und Pläne der Drehtage

## Die Videos

Ein Shot: Zeit in Sekunden (25 fps), Bild, Kamera (Position, Höhe, Objektiv, Bewegung), was passiert, Ton, Text im Bild. «…» ist wörtlich, {{…}} füllst du nach dem Dreh aus dem, was wirklich passiert ist. Bei den Haken und Sätzen gilt A in Runde 1; B und C sind die neuen Anfänge für Phase 2.

<a id="kino-la-1"></a>

### KINO-LA-1 «Kopfhörer rein»

**Kino · Laufen · 16.32 s · Drehtag D1 · Runde 1**

Der Runna-Film, so nah wie es geht: Kopfhörer rein, auf der Garmin die Einheit aus Sniixx starten, dann nur noch Freude im Feld, am Schluss durch die Pfütze.

*Warum:* Die direkte Antwort auf die Vorlage. Testet, ob reine Emotion ohne Produkterklärung bei uns funktioniert. Er ist der Massstab für alle anderen Kino-Filme.

| | |
|---|---|
| Besetzung | Fynn, eine Kamera-Person |
| Ort | Feldweg mit Wiese (gemäht oder Allmend) und Waldrand, dazu eine grosse Pfütze auf dem Weg oder eine knöcheltiefe Furt mit Holzsteg in der Nähe. Viel freier Himmel. |
| Licht | Bewölkt oder Hochnebel, 10 bis 15 Uhr. Kein Regen. |
| Kleidung | Grundgarderobe: Ecru-Langarm (ab 8 °C das T-Shirt), dunkle Shorts, rote Socken, helle Schuhe, weisse Kabel-Kopfhörer, Garmin. |
| Requisiten | Garmin mit der Einheit des Tages (im Plan «Auf der Uhr» prüfen); Apple EarPods mit Kabel; Stativ; trockene rote Socken und zweite Schuhe; Handtuch, warme Jacke |
| Musik | Eigener Track (ton/kampagne-kino.js, auch für Anzeigen frei): hell und treibend, Indie mit gezupften Gitarren, 166.7 BPM, ein Schlag genau 9 Bilder. Bis 1.80 s gedämpft wie aus dem Kopfhörer, Drop genau auf dem Tastendruck, Atempause bei der Supertotale (9.00 bis 10.44 s), Stopp bei 13.32 s, Schriftzug-Schlag mit den zwei Glocken bei 14.04 s. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=kino-la-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.00–0.60 | Nah von hinten: Hinterkopf und Schultern | 1 m hinter Fynn, Schulterhöhe leicht von unten, 1×, Stativ | steckt den rechten Kabel-Kopfhörer ins Ohr, der Atem dampft | Wind, Kabelrascheln; die Musik leise und dumpf wie aus dem Kopfhörer | Absender klein oben links (bis 3.0 s) |
| 2 | 0.60–1.20 | Gross: Gesicht schräg von vorne | 1.5 m, Augenhöhe, 2× (Hintergrund ganz unscharf) | Augen zu, atmet langsam aus (Dampfwolke), rückt den Kopfhörer zurecht, senkt den Blick zur Uhr | Ausatmen, Musik weiter dumpf |  |
| 3 | 1.20–3.24 | Detail: linkes Handgelenk mit der Garmin | über die rechte Schulter von oben, 30 cm, 1×, die Uhr im mittleren Drittel | Von 1.20 bis 1.80 s steht der Name der Einheit aus Sniixx lesbar auf dem Display. Genau bei 1.80 s drückt der Daumen Start, die Uhr vibriert, der erste Schritt erscheint. | der Drop genau auf dem Tastendruck (1.80 s), das Piepen der Uhr bleibt hörbar |  |
| 4 | 3.24–4.68 | Halbnah von unten gegen den Himmel | Hüfthöhe, schräg nach oben, 1×, statisch | Blick von der Uhr hoch in die Weite, kurzes Lächeln, dreht sich nach rechts und läuft aus dem Bild. Der leere Himmel steht noch 0.4 s. | Musik, E-Dur |  |
| 5 | 4.68–5.76 | Detail Beine von der Seite | 30 cm über dem Boden, fährt mit (Velo oder Mitlaufen), 1× | Schritte von links nach rechts, rote Socken und helle Schuhe gross, Kies spritzt | Musik wechselt nach H-Dur, Schritte |  |
| 6 | 5.76–6.84 | Nah von vorne | Kamera-Person läuft voraus und hält das Handy über die Schulter zurück (0.5×), oder geht geführt rückwärts (1×) | läuft locker auf die Kamera zu, Blick nach vorne, am Ende ein kurzes Grinsen in die Linse | Musik |  |
| 7 | 6.84–7.92 | Totale von der Seite, Waldrand dahinter | 15 m weg, 2×, Stativ | drei grosse Hüpfer mit ausgebreiteten Armen («Flugzeug»), quer durchs Bild von links nach rechts | Musik |  |
| 8 | 7.92–9.00 | Halbtotale von vorne, viel Himmel | Kniehöhe, 1×, statisch | kommt auf die Kamera zu, Flugzeugarme, reisst den rechten Arm hoch (Faust), springt, dreht nach links ab | Musik, cis-Moll |  |
| 9 | 9.00–10.44 | Supertotale: winzige Figur im Feld | 60 bis 100 m weg, 3× oder 5×, Stativ, Horizont im unteren Drittel | bleibt stehen und dreht sich zweimal mit ausgebreiteten Armen im Kreis | Atempause: nur Gitarre und Fläche, ein Anstieg, Wind |  |
| 10 | 10.44–11.52 | Nah, Weitwinkel | 50 cm vor dem Gesicht, Brusthöhe leicht von unten, 0.5× | lacht laut (echt, siehe Regie), streckt die rechte Hand zur Linse, als wolle er sie greifen, und zeigt dann auf den Zuschauer | wieder voll, A-Dur, Becken auf dem Schnitt |  |
| 11 | 11.52–12.24 | Boden: Füsse rauschen vorbei | Handy flach am Wegrand, 0.5× | die Füsse fliegen 40 cm an der Linse vorbei, rote Socken, Kies | Musik, Knirschen | Satz (Variante A, B oder C), Mitte |
| 12 | 12.24–13.32 | Totale am Wasser | Stativ, 2×, Steg oder Ufer quer im Bild | läuft über den Steg oder dem Ufer entlang, Arme ausgebreitet, von links nach rechts | Musik, am Ende ein kurzer Wirbel | Satz steht |
| 13 | 13.32–15.12 | Halbtotale tief von der Seite: die Pfütze | 20 cm über dem Wasser, 1×, statisch; dazu ein Take mit 120 fps | rennt durch die Pfütze oder die Furt, das Wasser spritzt hoch, läuft rechts aus dem Bild; das leere Bild steht bis 15.12 s | bei 13.32 s Stopp der Musik, nur das Spritzen; bei 14.04 s Schlag, E-Dur und die zwei Glocken | ab 14.04 s Schriftzug «DU LÄUFST.» (ersetzt den Satz) |
| 14 | 15.12–16.32 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken klingen aus | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Satz nach zwei Dritteln:** A «Dein Coach denkt voraus.» (Runde 1) · B «Laufen darf leicht sein. Planen auch.» · C «Dein Plan kennt deine Nacht.»

**Schriftzug:** «DU LÄUFST.»

**Regie**

- Echtes Lachen in Shot 10: Die Kamera-Person ruft kurz vor dem Take etwas Unerwartetes («Flugzeug Fynn, bitte landen!») oder erzählt einen schlechten Witz. Drei bis fünf Takes, das beste Lachen kommt meist beim dritten.
- Flugzeugarme und Sprünge übertreiben. Was sich peinlich anfühlt, sieht im Bild leicht aus.
- In die Kamera schauen nur in Shot 6 (kurz) und Shot 10 (voll), sonst nie.
- Locker laufen, nie sprinten. Es geht um Leichtigkeit, nicht um Tempo.
- Auf der Uhr steht die echte Einheit des Drehtags. Am Vorabend im Plan prüfen, dass sie auf der Garmin liegt. Nichts nachstellen.

**Beschriftung**

```text
Kopfhörer rein. Uhr starten. Kopf frei.

Sniixx plant deine Woche, schickt jede Einheit auf deine Garmin und meldet sich morgens mit der Analyse deiner Nacht. Du läufst einfach.

14 Tage kostenlos testen, Link in der Bio.

#laufen #lauftraining #trainingsplan #joggen #laufenimwinter
```

**Titelbild:** Shot 10, das Lachen mit der Hand zur Linse; darauf «DU LÄUFST.» in der Mitte.

**Achtung:** Pfütze oder Furt: nur knöcheltief, kein Eis, kein fliessendes Wasser. Unter 3 °C nur die Pfütze. Felder im Winter oft angesät: nur auf Wegen und gemähten Wiesen.

<a id="kino-la-2"></a>

### KINO-LA-2 «Über dem Nebel»

**Kino · Laufen · 16.2 s · Drehtag D2 · Runde 2**

Start im grauen Hochnebel, bergauf durch den Wald, oben bricht Fynn durch die Nebeldecke in die Sonne und steht über dem Nebelmeer.

*Warum:* Ein Bild, das es so nur im Schweizer Winter gibt: Wer im Mittelland wohnt, kennt das Grau seit Wochen. Der Ausbruch ins Licht ist das stärkste Gefühl, das wir ohne Budget filmen können.

| | |
|---|---|
| Besetzung | Fynn, eine Kamera-Person |
| Ort | Ein Hügel, der über die Nebeldecke ragt (je nach Nebelobergrenze z. B. Heitersberg, Hasenberg, Lägern, Gislifluh, Bözberg). Unten ein Feldweg im Nebel, dazwischen ein Waldweg bergauf, oben eine Kuppe mit freier Sicht. |
| Licht | Unten grau, oben Sonne. Ideal ab 14:30, dann steht die Sonne tief und warm (Untergang etwa 16:40). |
| Kleidung | Grundgarderobe mit Ecru-Langarm. Oben in der Sonne wirkt Ecru im Gegenlicht warm. |
| Requisiten | Garmin mit der Einheit des Tages; Stativ; Wetter-App mit Nebelobergrenze (MeteoSchweiz) und eine Webcam vom Hügel; zweites Langarm (Schweiss beim Aufstieg) |
| Musik | Beginnt gedämpft und eng (wie unter einer Decke), öffnet sich beim Durchbruch in die Sonne: Indie mit Fläche, 120 bis 128 BPM, der grosse Einsatz bei 7.6 s statt beim Start. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=kino-la-2 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–0.9 | Detail: Schuh, Schnürsenkel, nasses Laub | von oben, 40 cm, 1× | zieht den Doppelknoten fest, die rote Socke blitzt | Schnürsenkel, Krähen im Nebel, gedämpft | Absender klein oben links (bis 3.0 s) |
| 2 | 0.9–1.8 | Nah: Gesicht im Nebel, nur Grau dahinter | von der Seite, 1.5 m, 2× | blickt den Hang hinauf, der Atem dampft | Atem |  |
| 3 | 1.8–3.0 | Detail: Garmin | über die Schulter, 30 cm, 1× | die Einheit aus Sniixx auf dem Display, Start-Taste | Klick: die Musik setzt ein, aber gedämpft |  |
| 4 | 3.0–4.2 | Totale: Feldweg, der im Nebel verschwindet | Stativ, 2×, Weg in der Bildmitte | läuft von der Kamera weg und wird zur grauen Silhouette | Musik gedämpft |  |
| 5 | 4.2–5.2 | Detail: Füsse bergauf auf nassem Laub | Bodenhöhe, 0.5×, Kamera liegt am Weg | rote Socken, Laub fliegt hoch | Schritte |  |
| 6 | 5.2–6.4 | Halbnah von vorne im Wald | Kamera-Person läuft voraus, Handy über die Schulter, 0.5× | läuft bergauf, Blick nach oben, es wird heller | Musik steigt |  |
| 7 | 6.4–7.6 | Nah von hinten | hinter Fynn her laufend, 1× | läuft auf eine helle Lichtung zu, Sonnenstrahlen brechen durch den Nebel | Musik steigt weiter |  |
| 8 | 7.6–8.8 | Totale im Gegenlicht | Stativ oben auf der Kuppe, 2×, Sonne hinter Fynn | tritt aus dem Nebel ins Licht, Silhouette mit leuchtendem Rand | der grosse Einsatz der Musik |  |
| 9 | 8.8–10.4 | Supertotale: das Nebelmeer | Stativ, 3× oder 5×, Nebelmeer im unteren Drittel, Alpen am Horizont (falls sichtbar) | winzige Figur auf der Kuppe breitet die Arme aus | Atempause |  |
| 10 | 10.4–11.8 | Nah, Weitwinkel, Sonne von der Seite | 50 cm, 0.5× | lacht laut, zeigt hinter sich aufs Nebelmeer und dann auf den Zuschauer | Musik voll |  |
| 11 | 11.8–12.8 | Halbtotale von der Seite im Gegenlicht | 2×, 120 fps | springt mit beiden Armen hoch | Musik | Satz (A oder B), Mitte |
| 12 | 12.8–13.8 | Boden: Raureif glitzert in der Sonne | 0.5×, Handy flach im Gras | die Füsse rauschen vorbei | Musik | Satz steht |
| 13 | 13.8–15.0 | Totale: Krete, unten das Nebelmeer | Stativ, 2× | läuft der Krete entlang ins Licht und aus dem Bild | 0.3 s nur Wind, dann Schlag und die zwei Glocken | Schriftzug «DU LÄUFST.» |
| 14 | 15.0–16.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken klingen aus | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Satz nach zwei Dritteln:** A «Dein Coach denkt voraus.» (Runde 1) · B «Klarer Kopf. Klarer Plan.»

**Schriftzug:** «DU LÄUFST.»

**Regie**

- Am Drehtag morgens die Nebelobergrenze prüfen: Sie muss mindestens 50 m unter der Kuppe liegen. Sonst verschieben.
- Zuerst oben drehen (Shots 8 bis 13, solange die Sonne steht), dann unten im Nebel (Shots 1 bis 7). Der Schnitt dreht die Reihenfolge um.
- Den Aufstieg locker laufen, oben nicht ausser Atem lachen: zwei Minuten verschnaufen, dann Shot 10.

**Beschriftung**

```text
Seit Wochen grau? Dann geh rauf.

Sniixx plant deine Woche zwei Wochen voraus und passt sie jeden Tag an. Du musst nur noch laufen.

14 Tage kostenlos testen, Link in der Bio.

#laufen #nebelmeer #lauftraining #trainingsplan #schweiz
```

**Titelbild:** Shot 9, das Nebelmeer mit der kleinen Figur; «DU LÄUFST.» oben.

**Achtung:** Abstieg im Dunkeln vermeiden: um 16:30 fertig sein, Stirnlampe trotzdem im Rucksack.

<a id="kino-la-3"></a>

### KINO-LA-3 «Stirnlampe»

**Kino · Laufen · 16.2 s · Drehtag D2 · Runde 2**

Dunkler Wintermorgen: Auf dem Nachttisch leuchtet die Morgennachricht von Sniixx auf, die Stirnlampe klickt an, Fynn läuft durchs dunkle Dorf in die Dämmerung.

*Warum:* Zeigt den echten Alltag der Zielgruppe: Wer neben Arbeit oder Schule trainiert, läuft im Winter im Dunkeln. Die Morgennachricht ist ein echtes Produkt-Bild, das kein anderer Film hat.

| | |
|---|---|
| Besetzung | Fynn, eine Kamera-Person |
| Ort | Schlafzimmer (Nachttisch), Hausflur, Haustür, Dorfstrasse mit Laternen, Feldweg mit Blick nach Osten. |
| Licht | 06:45 bis 08:10: erst Nacht mit Laternen, dann blaue Stunde, dann erstes Licht (Sonnenaufgang Ende November etwa 07:50, Mitte Dezember 08:10). |
| Kleidung | Grundgarderobe mit Ecru-Langarm, dazu eine schlichte Stirnlampe (schwarz oder weiss). Reflektoren nicht abkleben: Sicherheit geht vor. |
| Requisiten | Handy mit Telegram oder WhatsApp, Mitteilungen an; Stirnlampe; Stativ; Garmin |
| Musik | Leise und warm, Synthie-Fläche mit einem Puls, 100 bis 110 BPM, wird mit dem Tageslicht heller. Einsatz auf das Klicken der Stirnlampe. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=kino-la-3 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–0.9 | Detail: Handy auf dem Nachttisch, dunkles Zimmer | Stativ, 40 cm, 1× | das Display leuchtet auf: die Mitteilung der Morgennachricht von Sniixx (echt, an diesem Morgen gekommen) | Vibrieren auf Holz | Absender klein oben links (bis 3.0 s) |
| 2 | 0.9–1.8 | Gross: Gesicht im Bett, das Display-Licht im Gesicht | von der Seite, 1× | liest, ein kleines Lächeln | Stille, eine Uhr tickt |  |
| 3 | 1.8–2.6 | Detail: Stirnlampe in der Hand, dunkler Flur | 30 cm, 1× | der Daumen drückt den Knopf, das Licht geht an | Klick: die Musik setzt ein |  |
| 4 | 2.6–3.6 | Halbnah: Haustür von aussen | Stativ, 1×, Kamera im Dunkeln | die Tür geht auf, Fynn tritt hinaus, der Lichtkegel streift die Linse | Musik |  |
| 5 | 3.6–4.6 | Detail: Garmin im Lampenlicht | über die Schulter, 1× | die Einheit aus Sniixx, Start-Taste | Piep |  |
| 6 | 4.6–5.6 | Boden: nasser Asphalt, eine Laterne spiegelt sich | 0.5×, Handy flach am Strassenrand | die Füsse platschen durch die Spiegelung, rote Socken | Musik, Platschen |  |
| 7 | 5.6–6.8 | Totale: Dorfstrasse mit Laternen | Stativ, 2× | läuft von Laterne zu Laterne auf die Kamera zu | Musik |  |
| 8 | 6.8–8.0 | Nah: der Atem leuchtet im Lampenkegel | Mitlaufen seitlich, 1× | die Atemwolke leuchtet, er grinst | Musik |  |
| 9 | 8.0–9.6 | Supertotale: Feld in der blauen Stunde | Stativ, 3× | nur der Lichtpunkt der Stirnlampe wandert durchs dunkelblaue Feld | Atempause |  |
| 10 | 9.6–11.0 | Nah, Weitwinkel, Dämmerung | 50 cm, 0.5× | lacht in die Kamera, schaltet die Stirnlampe aus, zeigt zum hellen Horizont | Musik voll |  |
| 11 | 11.0–12.2 | Totale: Silhouette vor dem orangen Horizont | Stativ, 2× | läuft quer durchs Bild | Musik | Satz (A, B oder C), Mitte |
| 12 | 12.2–13.6 | Halbtotale von der Seite | 1×, 120 fps | springt über eine Pfütze, die Pfütze spiegelt den Himmel | Musik | Satz steht |
| 13 | 13.6–15.0 | Totale: die Sonne kommt | Stativ, 2× | läuft ins erste Sonnenlicht und aus dem Bild | 0.3 s nur Schritte, dann Schlag und die zwei Glocken | Schriftzug «DU LÄUFST.» |
| 14 | 15.0–16.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken klingen aus | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Satz nach zwei Dritteln:** A «Die Morgennachricht ist schon da.» (Runde 1) · B «Dein Coach war früher wach.» · C «Dein Coach denkt voraus.»

**Schriftzug:** «DU LÄUFST.»

**Regie**

- Die Mitteilung in Shot 1 muss die echte Morgennachricht dieses Morgens sein. Sie kommt erst, wenn die Uhr die Nacht ausgewertet hat: Uhr am Abend laden, morgens nach dem Aufwachen kurz synchronisieren, dann kommt sie. Die Vorschau prüfen: keine Werte, die du nicht zeigen willst.
- Shots 1 und 2 zu Hause zuerst drehen, dann raus. Für Shot 2 das Display auf volle Helligkeit.
- Die Laternen-Totale (Shot 7) braucht ein ruhiges Stativ: im Dunkeln verwackelt alles.

**Beschriftung**

```text
06:52. Die Morgennachricht ist schon da.

Sniixx meldet sich, wenn deine Uhr die Nacht ausgewertet hat: wie du geschlafen hast, was heute ansteht, ein Hinweis für den Tag. Auf Telegram oder WhatsApp.

14 Tage kostenlos testen, Link in der Bio.

#laufen #morgenlauf #laufenimwinter #trainingsplan #lauftraining
```

**Titelbild:** Shot 8, die leuchtende Atemwolke; «DU LÄUFST.» in der Mitte.

**Achtung:** Auf der Dorfstrasse nur ohne Verkehr drehen (Sonntag früh), Kamera-Person mit Warnweste ausserhalb des Bilds.

<a id="kino-la-4"></a>

### KINO-LA-4 «Lauftreff»

**Kino · Laufen · 16.2 s · Drehtag D1 · Runde 2**

Vier bis sechs Leute, ein Lauftreff am Samstagmorgen: Fäuste zum Start, Lauf in der Gruppe, ein Wettrennen zum Baum, Abklatschen, alle lachen.

*Warum:* Lauftreffs sind auf Instagram einer der stärksten Trends im Laufen. Testet, ob Gemeinschaft mehr zieht als die einzelne Person.

| | |
|---|---|
| Besetzung | Fynn und drei bis fünf Freundinnen und Freunde, eine Kamera-Person |
| Ort | Derselbe Feldweg wie KINO-LA-1, dazu ein einzelner Baum oder Wegweiser als Ziel für das Wettrennen. |
| Licht | Bewölkt, 09:00 bis 11:00. |
| Kleidung | Alle in Ecru, Grau oder Dunkelblau, jede Person mit roten Socken. Keine Vereinsshirts. |
| Requisiten | rote Socken für alle (Fünferpack); Einwilligungen; Stativ |
| Musik | Fröhlicher Indie mit Klatschen, 120 bis 128 BPM. Einsatz auf das erste Abklatschen. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=kino-la-4 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–0.9 | Detail: sechs Füsse im Kreis, alle mit roten Socken | von oben, 1×, Stativ über der Mitte oder vom Arm | die Füsse tänzeln vor Kälte | Lachen, Stimmen, Wind | Absender klein oben links (bis 3.0 s) |
| 2 | 0.9–1.8 | Nah: Fäuste treffen sich in der Mitte | 1×, von unten aus der Mitte | fünf Fäuste stossen zusammen | Fist-Bump: die Musik setzt ein |  |
| 3 | 1.8–2.8 | Detail: drei Handgelenke, drei Uhren | 1× | drei Daumen drücken gleichzeitig Start | Piep, Piep, Piep |  |
| 4 | 2.8–4.0 | Halbtotale von vorne, die Gruppe läuft los | Kamera-Person rückwärts geführt oder auf dem Velo voraus, 1× | die Gruppe läuft in zwei Reihen auf die Kamera zu, alle reden und lachen | Musik |  |
| 5 | 4.0–5.0 | Boden: viele Füsse rauschen vorbei | 0.5×, flach am Wegrand | zwölf Füsse, rote Socken, Kies | Musik, Getrappel |  |
| 6 | 5.0–6.2 | Totale von der Seite | Stativ, 2× | die Gruppe zieht quer durchs Bild, einer winkt in die Kamera | Musik |  |
| 7 | 6.2–7.4 | Nah, mitlaufend | seitlich, 1× | zwei reden, eine lacht laut | Musik |  |
| 8 | 7.4–8.6 | Halbtotale von vorne | Kniehöhe, 1× | einer zeigt auf den Baum: «Wer zuerst!», alle sprinten los | Musik zieht an |  |
| 9 | 8.6–10.0 | Supertotale: die Gruppe als kleine Punkte im Feld | Stativ, 3× | die Punkte rennen auf den einzelnen Baum zu | Atempause |  |
| 10 | 10.0–11.4 | Nah, Weitwinkel | 0.5×, 60 cm | der Sieger (Fynn) dreht sich zur Kamera, lacht, zeigt auf den Zuschauer, hinter ihm kommen die anderen | Musik voll |  |
| 11 | 11.4–12.6 | Detail: Hände klatschen ab, 120 fps | 1× | drei Abklatscher hintereinander | Klatschen | Satz (A oder B), Mitte |
| 12 | 12.6–13.8 | Halbtotale | 1× | alle legen sich die Arme über die Schultern, eine Reihe, lachen | Musik | Satz steht |
| 13 | 13.8–15.0 | Totale von hinten | Stativ, 2× | die Gruppe läuft Arm in Arm davon | 0.3 s nur Lachen, dann Schlag und die zwei Glocken | Schriftzug «IHR LAUFT.» |
| 14 | 15.0–16.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken klingen aus | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Satz nach zwei Dritteln:** A «Dein Lauftreff steht fest im Plan.» (Runde 1) · B «Dein Coach denkt voraus.»

**Schriftzug:** «IHR LAUFT.»

**Regie**

- Das Wettrennen echt laufen lassen, nicht spielen: einmal mit Ernst, dann wird das Lachen danach echt.
- Wer nicht in die Kamera schauen soll, schaut nicht hinein. Nur Fynn in Shot 10.
- Satz A stimmt nur, wenn der Lauftreff in deinem Plan als fester Termin steht (Wochenstruktur). Wenn nicht: Satz B.

**Beschriftung**

```text
Samstag, 9 Uhr. Wer kommt mit?

Dein Lauftreff steht bei Sniixx als fester Termin im Plan, und die Woche baut sich darum herum. Der Rest passt sich an.

Markier die Person, die immer zu spät kommt. Link in der Bio.

#lauftreff #runclub #laufen #trainingsplan #laufenschweiz
```

**Titelbild:** Shot 12, die Reihe Arm in Arm; «IHR LAUFT.» in der Mitte.

**Achtung:** Alle Personen unterschreiben die Einwilligung vor dem Dreh.

<a id="kino-la-5"></a>

### KINO-LA-5 «Ziel zuerst»

**Kino · Laufen · 12.24 s · Drehtag D6 + D1 + D2 + D4 + W · Runde 1**

Fynns Idee: Das Video beginnt mit dem Zieleinlauf (laut, schnell, Publikum) und springt dann immer wieder zurück ins Training (leise, langsam, zäh). Zuerst sind die Trainings-Stücke lang und die Ziel-Blitze kurz, dann kippt es: Das Training wird kürzer, das Ziel länger, bis das Ziel ganz übernimmt. Am Schluss: «Jedes Ziel fängt mit dem ersten Training an.»

*Warum:* Der Grundsatz aus dem Clip, den Fynn geschickt hat (ein Werber in einer alten Talkshow): «Start at the peak moment … then you go back and show how he did it.» Der Höhepunkt ist der Haken, das Zurückspringen hält, weil jeder wissen will, wie es dazu kam. Der harte Wechsel laut und leise hält den Daumen in jeder Sekunde. Und die Geschichte ist echt: Fynns eigenes Ziel.

| | |
|---|---|
| Besetzung | Fynn; am Ziel zwei Kamera-Personen (A frontal, B tief neben der Zeitmatte); für Shot Z7 Freunde hinter der Ziellinie |
| Ort | Ziel eines echten Laufs (z. B. der Chlauslauf am 5.12., sonst der nächste Volkslauf, mit Erlaubnis des Veranstalters); fürs Training: Flur zuhause, matschiger Feldweg, Bahn oder Kunstrasen im Flutlicht, Boden zuhause, Fenster. |
| Licht | Ziel bei Tageslicht. Training dunkel und kühl (Morgen, Abend, Regen), im Schnitt noch dunkler gegradet: Die zwei Welten sollen sich auch in der Farbe unterscheiden. |
| Kleidung | In beiden Welten dieselben roten Socken (sie verbinden die Bilder). Am Ziel das Rennoutfit mit Startnummer; im Training Langarm oder Regenjacke, Stirnlampe. |
| Requisiten | Garmin (Intervall-Einheit aus Sniixx für T5, Stopp im Ziel für Z6); Stirnlampe; zwei Handys am Ziel, eins flach auf einem Mini-Stativ neben der Zeitmatte (mit Erlaubnis); Faszienrolle; Einwilligungen der Freunde |
| Musik | Treibender Beat um 125 BPM, der nur im Ziel läuft: Jeder Schnitt ins Training schneidet Musik und Publikum hart weg, übrig bleiben Atem, Regen und Schritte. Bei 8.04 s alles still, nur ein Herzschlag (die Zeitlupe), bei 8.64 s kommen Publikum und Musik mit voller Wucht zurück, bei 10.08 s der Schlag mit den zwei Glocken. Wiedereinsatz und Schlag liegen auf ganzen Schlägen. Alle Schnitte liegen auf einem Raster von 0.12 s (3 Bilder), so kann ich den Track genau darauf bauen. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=kino-la-5 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.00–0.96 | Ziel 1, Halbtotale von vorne: Zielgerade, Fynn im Endspurt, Publikum links und rechts | Kamera A seitlich hinter der Ziellinie (nicht im Weg), Brusthöhe, 3×, folgt ihm | Endspurt, Mund offen, Blick auf die Uhr über dem Ziel | Originalton laut: Publikum, Kuhglocken, Speaker; Musik voll | «Ziel: {{Zeit}}» oben (die echte Zeit); Absender klein oben links (bis 3.0 s) |
| 2 | 0.96–2.16 | Training 1, Halbnah: dunkler Morgen im Flur, Stirnlampe | Stativ, 1×, tief | bindet langsam die Schuhe, ein Seufzer, draussen Regen | harter Schnitt in die Stille: nur Regen und Atem | «Der Weg dahin:» oben |
| 3 | 2.16–2.28 | Ziel 2, Detail: Kuhglocke, klatschende Hände | 1×, 120 fps | Bewegung, keine erkennbaren Gesichter | ein lauter Glockenschlag |  |
| 4 | 2.28–3.24 | Training 2, Detail Füsse (Paar 1): Schritte durch Matsch im Regen | Bodenhöhe, 0.5×, Kamera am Wegrand | schwer und langsam, die roten Socken nass | Platschen, Atem, Regen |  |
| 5 | 3.24–3.48 | Ziel 3, Detail Füsse (Paar 1): der Fuss trifft die Zeitmatte | Kamera B flach neben der Zeitmatte, 0.5×, 120 fps, dieselbe Höhe wie Training 2 | schnell, rote Socke | Piep der Zeitmessung, Publikum |  |
| 6 | 3.48–4.20 | Training 3, Gross (Paar 2): Gesicht im Dunkeln mit Stirnlampe, Atemdampf | 2×, Gesicht von der Seite | Bergsprint: presst die Luft aus, verzerrt vor Anstrengung | keuchender Atem, sonst nichts |  |
| 7 | 4.20–4.44 | Ziel 4, Gross (Paar 2): dasselbe Gesicht im Ziel | Kamera A, 3×, gleicher Ausschnitt wie Training 3 | Schrei, Lachen | Publikum, Schrei |  |
| 8 | 4.44–5.04 | Training 4, Halbtotale (Paar 3): Bahn oder Kunstrasen im Flutlicht | Stativ, 2× | nach dem Intervall, Hände auf den Knien, allein | schwerer Atem, Wind |  |
| 9 | 5.04–5.40 | Ziel 5, Halbtotale (Paar 3): auf der Ziellinie | Kamera A, 2× | reisst beide Arme hoch | Publikum, Kuhglocken |  |
| 10 | 5.40–5.88 | Training 5, Detail (Paar 4): Garmin mit der Intervall-Einheit aus Sniixx | über die Schulter, 1× | der Daumen drückt die Rundentaste, der nächste Schritt erscheint | Piep der Uhr, Atem |  |
| 11 | 5.88–6.24 | Ziel 6, Detail (Paar 4): Garmin im Ziel | Kamera B, 1× | drückt Stopp, die Endzeit steht auf dem Display | Piep, Publikum |  |
| 12 | 6.24–6.60 | Training 6, von oben: abends auf dem Boden mit der Faszienrolle | Stativ, 1× | rollt, verzieht das Gesicht | Stille, eine Uhr tickt |  |
| 13 | 6.60–7.08 | Ziel 7, Halbnah: hinter der Ziellinie | Kamera A, 1× | Freunde umarmen Fynn, Schulterklopfen | Publikum, Lachen |  |
| 14 | 7.08–7.32 | Training 7, Detail: Regen am Fenster, die nassen Schuhe im Flur | 1× | nichts bewegt sich | Regen |  |
| 15 | 7.32–7.92 | Ziel 8, Totale: das Ziel von der Seite, viele Menschen | Kamera A erhöht, 0.5× | Fynn läuft durchs Bild | Publikum am lautesten |  |
| 16 | 7.92–8.04 | Training 8, Detail: Stirnlampe | 1× | der Daumen drückt den Knopf, das Licht geht an | Klick |  |
| 17 | 8.04–10.08 | Ziel 9, Halbtotale von vorne in Zeitlupe | Kamera A, 2×, 120 fps (auf 25 fps verlangsamt) | überquert die Ziellinie mit erhobenen Armen, ganz langsam | ab 8.04 s still, nur ein Herzschlag; ab 8.64 s Publikum und Musik mit voller Wucht | ab 8.64 s Satz (A, B oder C), Mitte |
| 18 | 10.08–11.04 | Ziel 10, Nah nach dem Ziel | Kamera A, 1×, geht auf ihn zu | atmet, lächelt, schaut in die Kamera | Schlag und die zwei Glocken | Schriftzug «FANG HEUTE AN.» (ersetzt den Satz) |
| 19 | 11.04–12.24 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken klingen aus | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Satz nach zwei Dritteln:** A «Jedes Ziel fängt mit dem ersten Training an.» (Runde 1) · B «Alles ist möglich.» · C «Everything is possible.»

**Schriftzug:** «FANG HEUTE AN.»

**Regie**

- Am Ziel gibt es nur einen Versuch: Kamera A und B stehen zehn Minuten vor deiner erwarteten Zielzeit bereit und filmen durch, bis du hinter der Linie bist. Kamera A filmt alle Ziel-Shots (Z1, Z4, Z5, Z7 bis Z10) in einem Durchgang, Kamera B tief neben der Zeitmatte (Z3, Z6), beide mit 120 fps.
- Die Paare sind der Trick: Füsse, Gesicht, Hände und Uhr haben im Training denselben Ausschnitt wie im Ziel. Mach am Ziel nach dem Lauf ein Foto von jedem Ausschnitt und richte die Trainings-Shots daran aus.
- Die Zeit im Bild («Ziel: {{Zeit}}») ist deine echte Zeit, auch wenn sie nicht die Zielzeit ist. Ein ehrliches Ziel ist besser als ein geschöntes.
- «Der Weg dahin» zeigt echtes Training aus deinem Plan. Clips aus den Wochen vor dem Lauf (z. B. vom Selbstversuch) sind die besten, weil sie wirklich davor entstanden sind.
- Satz B ohne «mit Sniixx»: Ein Versprechen, dass mit uns alles möglich ist, können wir nicht halten (UWG, und Meta lehnt Erfolgsversprechen im Fitness-Bereich ab). Satz C ist dieselbe Idee auf Englisch, dann auch der Schriftzug «START TODAY.» (Runde 2).
- Kuhglocken und Publikum nur ohne erkennbare Gesichter oder mit Einwilligung.

**Beschriftung**

```text
Das Ziel sieht jeder. Den Weg dahin nicht.

{{Wochen}} Wochen Training mit Sniixx: zwei Wochen voraus geplant, jeden Tag nachgerechnet, jede Einheit auf der Garmin. Dann war das Ziel da.

Was ist dein Ziel? 14 Tage kostenlos testen, Link in der Bio.

#laufen #lauftraining #laufziel #trainingsplan #volkslauf
```

**Titelbild:** Ziel 9, der Moment über der Linie; darüber «Ziel: {{Zeit}}».

**Achtung:** Am Ziel nicht im Weg stehen: Kamera A seitlich, Kamera B nur mit Erlaubnis des Veranstalters neben der Zeitmatte. Echte Zeit, echte Bilder: Nichts im Ziel nachstellen, was nicht im Rennen passiert ist.

<a id="kino-hy-1"></a>

### KINO-HY-1 «Kreide»

**Kino · Hybrid · 16.2 s · Drehtag D3 · Runde 1**

Hybrid wie im Runna-Film: Kreide an den Händen, Start auf der Uhr, ein Kilometer draussen in der Kälte, drinnen Schlitten, Wall Balls und Rudern, am Schluss liegt Fynn lachend auf der Matte.

*Warum:* Hyrox und Hybrid sind der am schnellsten wachsende Bereich im Fitness-Sport. Die Bilder (Kreidewolke, Schlitten, Wall Ball) stoppen den Daumen, und der Wechsel drinnen und draussen erzählt Laufen und Kraft in einem Bild.

| | |
|---|---|
| Besetzung | Fynn, eine Kamera-Person |
| Ort | CrossFit-Box oder Gym mit Schlitten, Wall-Ball-Ziel, Rudergerät und einer Tür direkt nach draussen. Zu einer leeren Zeit (z. B. Sonntagmittag), mit Erlaubnis. |
| Licht | Drinnen: Tageslicht durch Fenster oder Tor, Kunstlicht nur mit 25 fps. Draussen: bewölkt. |
| Kleidung | Ecru-T-Shirt oder -Tanktop, schwarze Shorts, rote Socken, flache Trainingsschuhe, Kreide an Händen und Shirt (sichtbar). |
| Requisiten | Kreide (Block oder Schale); Garmin mit einer Hyrox- oder Kraft-Einheit aus Sniixx; Stativ, eventuell eine Leiter für die Aufnahme von oben; zwei Kettlebells |
| Musik | Treibend und hart, aber fröhlich: Electro-Indie oder Big Beat, 125 bis 130 BPM. Einsatz auf den Tastendruck der Uhr. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=kino-hy-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–0.9 | Detail: Hände über der Kreideschale | von oben, 40 cm, 1×, 120 fps | die Hände klatschen, eine Kreidewolke steigt auf | Klatschen, Hall der Halle | Absender klein oben links (bis 3.0 s) |
| 2 | 0.9–1.8 | Gross: Gesicht, Kreidestaub im Gegenlicht | 2×, Fenster hinter Fynn | Blick nach unten, atmet aus | Atem |  |
| 3 | 1.8–2.8 | Detail: Garmin | über die Schulter, 1× | die Einheit aus Sniixx, Start-Taste | Klick: die Musik setzt ein |  |
| 4 | 2.8–3.8 | Halbtotale: die Tür der Halle von aussen | Stativ, 1× | stösst die Tür auf und läuft in die Kälte, Atemwolke | Musik |  |
| 5 | 3.8–4.8 | Boden: Füsse auf dem Asphalt | 0.5×, flach am Weg | rote Socken, Trainingsschuhe, schnelle Schritte | Musik |  |
| 6 | 4.8–5.8 | Boden vor dem Schlitten | 0.5×, Handy am Boden 2 m vor dem Schlitten, Schlitten kommt auf die Kamera zu | Hände an den Stangen, Beine drücken, Blick konzentriert (kein Schmerzgesicht) | Schaben der Kufen |  |
| 7 | 5.8–6.8 | Von oben: Wall Ball | Leiter oder Galerie, 1×, Vogelperspektive | der Ball fliegt auf die Kamera zu ans Ziel und fällt zurück in die Hände | Ball-Schlag |  |
| 8 | 6.8–7.8 | Detail: Rudergriff und Gesicht | seitlich, 1× | zieht durch, atmet aus | Schwungrad |  |
| 9 | 7.8–9.4 | Totale: die leere Halle | 0.5×, Stativ in der Ecke | trägt zwei Kettlebells quer durch die grosse, leere Halle | Atempause: nur Schritte und Hall |  |
| 10 | 9.4–10.8 | Nah, Weitwinkel, am Boden | 0.5×, 50 cm, Kamera auf Bodenhöhe | sitzt auf der Matte, Kreide im Gesicht, lacht in die Kamera und streckt die kreidige Hand zur Linse | Musik voll |  |
| 11 | 10.8–12.0 | Halbtotale von der Seite | 1×, 120 fps | Burpee mit Weitsprung, die Kreide stäubt | Musik | Satz (A, B oder C), Mitte |
| 12 | 12.0–13.4 | Nah, tief vor dem Schlitten | 0.5× | die letzten Meter Schlitten, er grinst dabei | Musik | Satz steht |
| 13 | 13.4–15.0 | Totale | Stativ, 1× | lässt sich rückwärts auf die Matte fallen, Arme ausgebreitet, eine Kreidewolke | 0.3 s nur Ausatmen, dann Schlag und die zwei Glocken | Schriftzug «DU TRAINIERST.» |
| 14 | 15.0–16.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken klingen aus | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Satz nach zwei Dritteln:** A «Laufen und Kraft. In einem Plan.» (Runde 1) · B «Höchstens zwei harte Tage pro Woche.» · C «Dein Coach denkt voraus.»

**Schriftzug:** «DU TRAINIERST.»

**Regie**

- Kein Schmerzgesicht, keine Quälerei: Anstrengung ja, aber mit Freude. Das unterscheidet uns von jedem anderen Hyrox-Video.
- Die Kreide grosszügig: auf den Händen, am Shirt, ein Wisch im Gesicht.
- Die Einheit auf der Uhr ist die echte des Tages. Liegt keine Hyrox- oder Kraft-Einheit an, dreh an einem Tag, an dem eine im Plan steht.

**Beschriftung**

```text
Ein Kilometer raus, eine Station rein. Achtmal.

Sniixx plant Laufen, Stationen und Kraft in einem Plan, mit höchstens zwei harten Tagen pro Woche, und baut auf dein Rennen zu.

14 Tage kostenlos testen, Link in der Bio.

#hyrox #hybridtraining #krafttraining #laufen #trainingsplan
```

**Titelbild:** Shot 1, die Kreidewolke; «DU TRAINIERST.» darüber.

**Achtung:** Gym-Logo und fremde Gäste nicht im Bild. Schlitten und Kettlebells nicht schwerer als im Training: kein Ego für die Kamera.

<a id="kino-ms-1"></a>

### KINO-MS-1 «Eine Woche»

**Kino · Multisport · 16.2 s · Drehtag D4 · Runde 2**

Fynns echte Woche in 15 Sekunden, verbunden mit Match-Cuts (dieselbe Bewegung in einem anderen Sport): Kraft, Laufen, Matchli, Velo, Longrun.

*Warum:* Match-Cuts zwischen Sportarten gehören zu den meistgeteilten Formaten im Multisport. Und es ist unsere stärkste Wahrheit: ein Plan für alles, was du machst.

| | |
|---|---|
| Besetzung | Fynn, eine Kamera-Person; für das Matchli zwei bis drei Mitspieler |
| Ort | Gym (Kraft), Feldweg (Laufen), Kunstrasen mit Flutlicht (Matchli), ruhige Strasse (Velo), Fluss oder Feld (Longrun). Die Shots entstehen an D1, D3 und D4. |
| Licht | Wie der jeweilige Drehtag; das Matchli im Flutlicht. |
| Kleidung | Je Sport nach der Kleiderliste, der rote Punkt in jedem Bild: Socken beim Laufen, Kraft und Velo, Stutzen beim Fussball. |
| Requisiten | Handy mit /plan (echte Woche); Langhantel; Ball; Velo und Helm; Garmin |
| Musik | Ein Song mit klaren Schlägen, 120 BPM, jeder Match-Cut auf einen Schlag. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=kino-ms-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–1.4 | Detail: Handy in der Hand, /plan mit der Woche | über die Schulter, 1×, oder als Bildschirmaufnahme | der Daumen tippt auf Montag | Tippen: die Musik setzt ein | Absender klein oben links (bis 3.0 s) |
| 2 | 1.4–2.6 | MO Kraft, Detail: Hände greifen die Langhantel | 1×, seitlich, Kreide | greift zu, die Hantel hebt ab | Musik | «MO · KRAFT» oben |
| 3 | 2.6–3.8 | MO Kraft, Halbtotale | 1×, Kniehöhe | steht aus der Kniebeuge auf | Musik | «MO · KRAFT» |
| 4 | 3.8–4.8 | DI Laufen, Detail: Hand an der Uhr (Match zum Griff) | 1×, dieselbe Bildposition wie die Hände an der Hantel | drückt Start | Piep auf dem Schlag | «DI · LAUFEN» |
| 5 | 4.8–6.0 | DI Laufen, Boden | 0.5× | Füsse mit roten Socken über den nassen Weg | Musik | «DI · LAUFEN» |
| 6 | 6.0–7.2 | MI Matchli, Boden (Match zum Fuss) | 0.5×, Flutlicht | Fuss mit roter Stutze schiesst den Ball | Schuss auf dem Schlag | «MI · MATCHLI» |
| 7 | 7.2–8.4 | MI Matchli: der Ball fliegt auf die Kamera zu | Kamera hinter dem Tor, 1× | der Ball schlägt ins Netz vor der Linse | Netz | «MI · MATCHLI» |
| 8 | 8.4–9.6 | FR Velo: das Vorderrad dreht auf die Kamera zu (Match zum Ball) | 0.5×, Boden, Velo rollt an | das Rad füllt das Bild | Freilauf-Surren | «FR · VELO» |
| 9 | 9.6–11.0 | FR Velo, Totale im Nebel | Stativ, 3× | fährt klein durch die graue Landschaft | Atempause | «FR · VELO» |
| 10 | 11.0–12.2 | SO Longrun, Nah, Weitwinkel | 0.5× | lacht in die Kamera, zeigt auf den Zuschauer | Musik voll | Satz (A oder B), Mitte |
| 11 | 12.2–13.6 | SO Longrun, Totale am Fluss | Stativ, 2× | läuft dem Ufer entlang | Musik | Satz steht |
| 12 | 13.6–15.0 | SO Longrun, Halbtotale | 1×, 120 fps | springt über die Pfütze und läuft aus dem Bild | 0.3 s nur Spritzen, dann Schlag und die zwei Glocken | Schriftzug «DU TRAINIERST.» |
| 13 | 15.0–16.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken klingen aus | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Satz nach zwei Dritteln:** A «Dein Coach plant alles zusammen.» (Runde 1) · B «Matchli am Mittwoch. Longrun am Sonntag. Ein Plan.»

**Schriftzug:** «DU TRAINIERST.»

**Regie**

- Match-Cuts gelingen nur, wenn die Hand oder der Fuss im zweiten Bild an derselben Stelle steht wie im ersten. Nach jeder ersten Einstellung ein Foto machen und das zweite danach ausrichten.
- Die Tage im Bild müssen deine echte Woche sein (Satz B stimmt nur, wenn das Matchli am Mittwoch und der Longrun am Sonntag im Plan stehen). Shot 1 ist die echte Woche auf /plan.

**Beschriftung**

```text
Kraft, Laufen, Matchli, Velo, Longrun. Eine Woche.

Sniixx plant alle deine Sportarten in einem Plan: das Vereinstraining als feste Termine, der Rest darum herum. Neun Sportarten stehen zur Wahl.

14 Tage kostenlos testen, Link in der Bio.

#multisport #trainingsplan #fussball #laufen #velo
```

**Titelbild:** Shot 6, der Schuss mit der roten Stutze im Flutlicht; «DU TRAINIERST.» darüber.

**Achtung:** Fussballplatz und Flutlicht nur mit Erlaubnis des Vereins.

<a id="kino-ms-2"></a>

### KINO-MS-2 «Flutlicht»

**Kino · Multisport · 16.2 s · Drehtag D4 · Runde 2**

Fussball im Runna-Stil: rote Stutzen hochziehen, Pfiff, Flutlicht, Dribbling, Tor, die Mannschaft springt Fynn auf den Rücken.

*Warum:* Fussball ist die grösste Sportart der Schweiz, und kaum eine Trainings-App spricht Fussballer an. Testet, ob wir über Fussball Leute holen, die neben dem Verein trainieren.

| | |
|---|---|
| Besetzung | Fynn, fünf bis acht Mitspieler, eine Kamera-Person, jemand mit Pfeife |
| Ort | Kunstrasen mit Flutlicht, Tor mit Netz, Spielerbank. |
| Licht | Ab 16:45 dunkel genug für Flutlicht. Nebel im Flutlicht ist ein Geschenk. |
| Kleidung | Fynn: Ecru-Trainingsshirt ohne Wappen, schwarze Hose, Stutzen in Signalrot. Die anderen in dunklen Leibchen ohne Vereinslogo. |
| Requisiten | Ball; Pfeife; dunkle Leibchen; Einwilligungen aller Mitspieler |
| Musik | Hymnisch und treibend, 125 BPM, mit einem Chor-«Oh» im Höhepunkt. Einsatz auf den Pfiff. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=kino-ms-2 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–0.9 | Detail: Hände ziehen die rote Stutze übers Schienbein | 1×, Bank am Spielfeldrand, Flutlicht | zieht die Stutze hoch | Stoff, Stollen auf Beton, Stimmen | Absender klein oben links (bis 3.0 s) |
| 2 | 0.9–1.8 | Gross: Gesicht, Flutlicht von hinten | 2× | Blick aufs Feld, Atem im Licht | Atem |  |
| 3 | 1.8–2.8 | Detail: die Pfeife | 1× | jemand pfeift | Pfiff: die Musik setzt ein |  |
| 4 | 2.8–3.8 | Boden: Schuh auf dem Kunstrasen | 0.5×, 120 fps | der erste Schritt, Granulat springt hoch | Musik |  |
| 5 | 3.8–4.8 | Boden, mitlaufend | 0.5× | Ball am Fuss, rote Stutzen, Dribbling | Musik |  |
| 6 | 4.8–5.8 | Nah von vorne | Kamera-Person läuft voraus, 0.5× über die Schulter | läuft mit dem Ball auf die Kamera zu, Blick hoch | Musik |  |
| 7 | 5.8–7.0 | Halbtotale | 1× | jongliert, der Ball steigt hoch ins Flutlicht | Musik |  |
| 8 | 7.0–8.2 | Totale von der Seite | Stativ, 2× | Sprint mit Ball an zwei dunklen Leibchen vorbei | Musik |  |
| 9 | 8.2–9.8 | Supertotale: der ganze Platz im Dunkeln | vom Rand oder der Tribüne, 0.5×, Stativ | der beleuchtete Platz, Nebel im Licht, kleine Spieler | Atempause |  |
| 10 | 9.8–11.2 | Hinter dem Tor | Kamera hinter dem Netz, 1× | der Ball schlägt vor der Linse ins Netz | Netz, Jubel setzt ein |  |
| 11 | 11.2–12.4 | Nah, Weitwinkel | 0.5×, Kamera-Person rennt mit | Torjubel: rennt auf die Kamera zu, lacht, zeigt auf den Zuschauer | Musik voll | Satz (A, B oder C), Mitte |
| 12 | 12.4–13.6 | Halbtotale | 1× | zwei Mitspieler springen ihm auf den Rücken | Jubel | Satz steht |
| 13 | 13.6–15.0 | Totale | Stativ, 2× | die Mannschaft jubelt im Flutlicht und Nebel | 0.3 s nur Jubel, dann Schlag und die zwei Glocken | Schriftzug «DU SPIELST.» |
| 14 | 15.0–16.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken klingen aus | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Satz nach zwei Dritteln:** A «Dein Trainingsplan kennt deinen Spielplan.» (Runde 1) · B «Match am Samstag? Steht im Plan.» · C «Dein Coach denkt voraus.»

**Schriftzug:** «DU SPIELST.»

**Regie**

- Das Tor in Shot 10 darf gestellt sein (Ball aus drei Metern), der Jubel nicht: Erst beim dritten echten Tor drehen.
- Satz A stimmt, wenn der Vereinskalender verbunden und als Wettkampfkalender eingestuft ist oder die Spiele im Plan stehen. Vor dem Posten in deinem Konto nachsehen.

**Beschriftung**

```text
Training am Dienstag, Match am Samstag. Und dazwischen?

Sniixx plant um dein Vereinstraining herum: Ausdauer, Kraft und Erholung, die im Teamtraining zu kurz kommen. Verbinde den Kalender deines Vereins, und jedes Spiel steht im Plan.

14 Tage kostenlos testen, Link in der Bio.

#fussball #fussballtraining #trainingsplan #athletik #schweiz
```

**Titelbild:** Shot 11, der Torjubel; «DU SPIELST.» oben.

**Achtung:** Platz und Flutlicht nur mit Erlaubnis des Vereins, kein Vereinswappen im Bild.

<a id="kino-ms-3"></a>

### KINO-MS-3 «Spur»

**Kino · Multisport · 16.2 s · Drehtag D5 · Runde 2**

Langlauf im frischen Schnee: Die Bindung klickt, die Stöcke stechen ein, Fynn gleitet durch den verschneiten Wald hinaus in die weite weisse Ebene und lässt sich am Schluss lachend in den Schnee fallen.

*Warum:* Saisonal genau richtig (Dezember bis Februar) und optisch das Gegenteil von allem, was im Feed läuft: weiss, ruhig, weit. Und Langlauf ist eine unserer neun Sportarten.

| | |
|---|---|
| Besetzung | Fynn (oder wer gut Langlauf fährt), eine Kamera-Person |
| Ort | Loipe mit Wald und offener Ebene, je nach Schnee z. B. Einsiedeln, Rothenthurm, Jura, Toggenburg, Goms oder Engadin. |
| Licht | Sonne mit blauem Himmel oder leichter Schneefall. Schnee braucht Belichtung −1.0 (sonst wird er grau). |
| Kleidung | Enges schwarzes Langarm oder dunkle Langlaufjacke, schwarze Tights, Mütze oder Stirnband in Signalrot. |
| Requisiten | Langlauf-Ausrüstung; Garmin; Stativ; Handwärmer für den Akku |
| Musik | Weit und hell, Synthie-Fläche und Klavier, 110 BPM, mit einem Puls wie Stockeinsätze. Einsatz auf das Klicken der Bindung. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=kino-ms-3 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–0.9 | Detail: Schuh tritt in die Bindung | 1×, 30 cm, seitlich | der Schuh tritt ein | Schnee knirscht, Stille | Absender klein oben links (bis 3.0 s) |
| 2 | 0.9–1.8 | Gross: Gesicht mit roter Mütze, Schneeflocken | 2× | Blick in die Spur, Atem dampft | Atem |  |
| 3 | 1.8–2.6 | Detail: die Bindung | 1× | klick | Klick: die Musik setzt ein |  |
| 4 | 2.6–3.6 | Detail: Garmin am Handgelenk über dem Handschuh | 1× | die Einheit aus Sniixx, Start-Taste | Piep |  |
| 5 | 3.6–4.6 | Boden: Stockspitzen stechen in den Schnee | 0.5×, Kamera im Schnee | zwei Stöcke stechen neben der Linse ein, Schnee fliegt | Musik |  |
| 6 | 4.6–5.8 | Nah von vorne, mitfahrend | Kamera-Person fährt auf Ski voraus und filmt zurück, 0.5× | gleitet auf die Kamera zu, Blick nach vorne | Musik |  |
| 7 | 5.8–7.0 | Totale im verschneiten Wald | Stativ, 2× | gleitet zwischen den Tannen durch, Schnee fällt von einem Ast | Musik |  |
| 8 | 7.0–8.2 | Halbtotale von der Seite | 1×, 120 fps | Skating-Schritt, der Schnee stiebt | Musik |  |
| 9 | 8.2–9.8 | Supertotale: weisse Ebene | Stativ, 5× | ein kleiner Punkt mit roter Mütze zieht durch die weite Ebene | Atempause |  |
| 10 | 9.8–11.2 | Nah, Weitwinkel | 0.5× | bleibt stehen, lacht in die Kamera, Schnee im Gesicht, zeigt auf den Zuschauer | Musik voll |  |
| 11 | 11.2–12.4 | Boden: Ski gleiten vorbei | 0.5×, Kamera neben der Spur | die Ski rauschen 30 cm an der Linse vorbei | Musik, Zischen | Satz (A oder B), Mitte |
| 12 | 12.4–13.6 | Totale von hinten | Stativ, 2× | gleitet die Spur entlang in die Sonne | Musik | Satz steht |
| 13 | 13.6–15.0 | Halbtotale | 1×, 120 fps | lässt sich rückwärts in den Tiefschnee neben der Loipe fallen, Arme ausgebreitet, eine Schneewolke | 0.3 s Stille, dann Schlag und die zwei Glocken | Schriftzug «DU GLEITEST.» |
| 14 | 15.0–16.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken klingen aus | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Satz nach zwei Dritteln:** A «Neue Saison. Derselbe Coach.» (Runde 1) · B «Neun Sportarten. Ein Plan.»

**Schriftzug:** «DU GLEITEST.»

**Regie**

- Nie auf der Loipe stehen bleiben oder filmen, wenn andere kommen: Shots neben der Spur, Kamera-Person immer ausserhalb.
- Der Fall in den Schnee nur in Tiefschnee ohne Steine darunter, Stöcke vorher ablegen.
- Akku: Kälte leert ihn schnell. Handy in der Innentasche, Handwärmer dazu.

**Beschriftung**

```text
Im Winter auf die Ski. Der Plan kommt mit.

Sniixx plant Langlauf genauso wie Laufen, Velo oder Kraft, alles in einem Plan, und passt die Woche an, wenn sich die Saison ändert.

14 Tage kostenlos testen, Link in der Bio.

#langlauf #skating #wintertraining #trainingsplan #schweiz
```

**Titelbild:** Shot 9, die weisse Ebene mit dem roten Punkt; «DU GLEITEST.» oben.

**Achtung:** Loipenpass lösen. Regeln der Loipe beachten.

<a id="kino-ms-4"></a>

### KINO-MS-4 «Neun»

**Kino · Multisport · 14.0 s · Drehtag alle · Runde 2**

Neun Sportarten, eine pro Schlag: Laufen, Rennrad, Mountainbike, Triathlon, Hyrox, Fitness, Fussball, Motocross, Langlauf. Jedes Bild bewegt sich von links nach rechts, so wirkt es wie eine einzige Bewegung.

*Warum:* Zeigt in 12 Sekunden die ganze Breite. Der Film entsteht fast ohne eigenen Drehtag aus den Einstellungen der anderen Drehtage.

| | |
|---|---|
| Besetzung | wer an den anderen Drehtagen im Bild ist; Motocross nur mit Noe und nc film (Einwilligung) |
| Ort | von den anderen Drehtagen; Triathlon (Schwimmen) im Hallenbad nur mit Erlaubnis. |
| Licht | wie der jeweilige Drehtag. |
| Kleidung | je Sport nach der Kleiderliste, in jedem Bild der rote Punkt. |
| Requisiten | an jedem Drehtag dieselbe Einstellung zusätzlich: Halbtotale von der Seite, Bewegung von links nach rechts, 2 s, 1× |
| Musik | Ein Schlag pro Sportart, 100 BPM (0.6 s pro Schlag sind zu schnell zum Lesen, deshalb zwei Schläge = 1.2 s pro Sportart). |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=kino-ms-4 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–1.2 | Laufen: Halbtotale von der Seite | 1×, von links nach rechts | läuft durchs Bild | Musik ab Bild 1 (erster Schlag) | «LAUFEN» riesig; Absender klein oben links (bis 3.0 s) |
| 2 | 1.2–2.4 | Rennrad | 1×, von links nach rechts | fährt durchs Bild | Schlag | «RENNRAD» |
| 3 | 2.4–3.6 | Mountainbike | 1×, von links nach rechts | springt über eine Wurzel | Schlag | «MOUNTAINBIKE» |
| 4 | 3.6–4.8 | Triathlon: Schwimmen | 1×, vom Beckenrand | Kraulzug von links nach rechts | Schlag | «TRIATHLON» |
| 5 | 4.8–6.0 | Hyrox: Schlitten | 1×, von links nach rechts | schiebt den Schlitten durchs Bild | Schlag | «HYROX» |
| 6 | 6.0–7.2 | Fitness: Kettlebell-Swing | 1× | Swing von links nach rechts | Schlag | «FITNESS» |
| 7 | 7.2–8.4 | Fussball: Sprint mit Ball | 1×, Flutlicht | dribbelt von links nach rechts | Schlag | «FUSSBALL» |
| 8 | 8.4–9.6 | Motocross | aus dem Video von nc film (nur mit Freigabe) | Sprung von links nach rechts | Schlag | «MOTOCROSS» |
| 9 | 9.6–10.8 | Langlauf | 1×, von links nach rechts | Skating-Schritt | Schlag | «LANGLAUF» |
| 10 | 10.8–12.8 | Nah, Weitwinkel (aus KINO-LA-1, Shot 10) | 0.5× | Fynn lacht in die Kamera und zeigt auf den Zuschauer | Musik voll, dann Schlag und die zwei Glocken | Satz «Neun Sportarten. Ein Plan.», dann Schriftzug «DU TRAINIERST.» |
| 11 | 12.8–14.0 | Endkarte | keine Kamera: im Schnitt | Signalrot, Zeichen und Wortmarke weiss | Glocken klingen aus | «Link in der Bio» oder «14 Tage kostenlos testen» |

**Satz nach zwei Dritteln:** A «Neun Sportarten. Ein Plan.» (Runde 1)

**Schriftzug:** «DU TRAINIERST.»

**Regie**

- An jedem Drehtag dieselbe Zusatz-Einstellung drehen: Halbtotale von der Seite, Kamera auf Hüfthöhe, Bewegung immer von links nach rechts, 2 s. Nur so fliesst die Folge.
- Die Sportnamen sind die Namen aus der App. Kommt eine Sportart dazu oder fällt eine weg, stimmt der Film nicht mehr.

**Beschriftung**

```text
Laufen, Rennrad, Mountainbike, Triathlon, Hyrox, Fitness, Fussball, Motocross, Langlauf.

Neun Sportarten, ein Plan: Sniixx plant, was du machst, in einer Woche zusammen, und schickt jede Einheit auf deine Garmin.

Welche ist deine? 14 Tage kostenlos testen, Link in der Bio.

#multisport #trainingsplan #triathlon #hyrox #langlauf
```

**Titelbild:** Ein Raster aus neun Standbildern; «DU TRAINIERST.» in der Mitte.

**Achtung:** Motocross-Bild nur mit Freigabe von Noe und nc film (siehe MX.md). Hallenbad nur mit Erlaubnis, keine fremden Badegäste im Bild.

<a id="kino-ms-5"></a>

### KINO-MS-5 «Brunnen»

**Kino · Multisport · 16.2 s · Drehtag D4 · Runde 2**

Rennrad im Runna-Stil: Helmschnalle klickt, die Garmin am Lenker startet, Fahrt durch Nebel und Kurven, Pause an einem Dorfbrunnen, Wasser ins Gesicht, Lachen.

*Warum:* Radfahrer sind eine unserer vier Zielgruppen, und der Dorfbrunnen ist ein Bild, das sofort Schweiz sagt.

| | |
|---|---|
| Besetzung | Erich (oder wer Rennrad fährt), eine Kamera-Person mit Velo oder Auto auf Nebenstrassen |
| Ort | Nebenstrasse mit Kurven und Feldern, ein Dorfbrunnen mit Röhre. |
| Licht | Bewölkt oder Hochnebel, 11 bis 15 Uhr. Bei Sonne die tiefe Nachmittagssonne von der Seite. |
| Kleidung | Schlichtes Trikot (schwarz, navy oder ecru) ohne Teamlogos, schwarze Trägerhose oder Tights, rote Socken, weisser oder schwarzer Helm. Brille in Nahaufnahmen auf den Helm. |
| Requisiten | Rennrad; Garmin am Lenker oder am Handgelenk mit der Einheit aus Sniixx; Trinkflasche |
| Musik | Treibend, analoger Synthie, 118 BPM. Einsatz auf das Klicken der Helmschnalle. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=kino-ms-5 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–0.9 | Detail: Hände schliessen die Helmschnalle unter dem Kinn | 1×, 40 cm | die Finger führen die Schnalle zusammen | Wind | Absender klein oben links (bis 3.0 s) |
| 2 | 0.9–1.7 | Detail: Schnalle | 1×, 20 cm | klick | Klick: die Musik setzt ein |  |
| 3 | 1.7–2.7 | Detail: Garmin am Lenker | 1×, über die Schulter | die Einheit aus Sniixx, Start | Piep |  |
| 4 | 2.7–3.7 | Detail: Schuh klickt ins Pedal | 1×, tief | rote Socke, klick, erster Tritt | Klick |  |
| 5 | 3.7–4.9 | Nah von der Seite, mitfahrend | Kamera-Person fährt daneben, 1× | fährt locker, Blick nach vorne | Musik, Freilauf |  |
| 6 | 4.9–6.1 | Boden: das Rad rauscht vorbei | 0.5×, am Strassenrand | Rad füllt kurz das Bild, rote Socke | Musik, Rauschen |  |
| 7 | 6.1–7.3 | Totale: Kurve im Nebel | Stativ, 3× | legt sich in die Kurve | Musik |  |
| 8 | 7.3–8.5 | Halbtotale von vorne | Stativ am Strassenrand, 2× | fährt aus dem Sattel, Wiegetritt bergauf | Musik |  |
| 9 | 8.5–10.1 | Supertotale: Strasse zwischen Feldern | Stativ, 5× | ein kleiner Punkt auf der langen Strasse | Atempause |  |
| 10 | 10.1–11.5 | Nah, Weitwinkel, am Brunnen | 0.5× | schöpft Wasser aus der Röhre ins Gesicht, lacht, zeigt auf den Zuschauer | Wasser, Musik voll |  |
| 11 | 11.5–12.7 | Detail: Flasche unter der Brunnenröhre | 1× | die Flasche füllt sich | Plätschern | Satz (A oder B), Mitte |
| 12 | 12.7–13.8 | Halbtotale | 1× | schwingt sich aufs Rad | Musik | Satz steht |
| 13 | 13.8–15.0 | Totale | Stativ, 2× | fährt aus dem Dorf hinaus und aus dem Bild | 0.3 s nur Freilauf, dann Schlag und die zwei Glocken | Schriftzug «DU FÄHRST.» |
| 14 | 15.0–16.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken klingen aus | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Satz nach zwei Dritteln:** A «Dein Coach rechnet in Watt.» (Runde 1) · B «Dein Coach denkt voraus.»

**Schriftzug:** «DU FÄHRST.»

**Regie**

- Die Mitfahrt (Shot 5) nur auf Nebenstrassen ohne Verkehr, die Kamera-Person fährt hinten rechts versetzt, nie daneben auf der Gegenspur.
- Satz A stimmt, wenn die Einheit ein Ziel in Watt hat (mit Leistungsmesser). Ohne Leistungsmesser: Satz B.

**Beschriftung**

```text
Kurz ans Wasser, dann weiter.

Sniixx plant deine Fahrten mit einem Ziel in Watt, Puls oder Gefühl und schickt sie als strukturiertes Training auf deine Garmin.

14 Tage kostenlos testen, Link in der Bio.

#rennrad #velo #radtraining #trainingsplan #schweiz
```

**Titelbild:** Shot 10, Wasser ins Gesicht am Brunnen; «DU FÄHRST.» oben.

**Achtung:** Strassenverkehr: Kamera-Person nie auf der Fahrbahn stehen, Stativ nur neben der Strasse.

<a id="alltag-ms-1"></a>

### ALLTAG-MS-1 «Neben der Schule»

**Alltag · Multisport · 27.7 s · Drehtag W · Runde 1**

So trainierst du neben der Schule: die echte Woche auf /plan, dazu für jeden Tag ein kurzer Clip aus dem echten Training. Schule bis 15:30, Matchli am Mittwoch, Longrun am Sonntag.

*Warum:* Das stärkste Multisport-Format der Recherche: «so trainiere ich neben meinem 9-to-5» mit der Woche im Bild (1.6 Mio. Aufrufe). Es zeigt genau, was Sniixx macht: Training in die freien Fenster einer echten Woche.

| | |
|---|---|
| Besetzung | Fynn. Die Clips filmst du meist selbst mit Stativ. |
| Ort | Schulweg, Zimmer, Gym, Feldweg, Fussballplatz: wo die Einheiten wirklich stattfinden. |
| Licht | Wie es kommt, das ist der Punkt. Nur die erste und die letzte Einstellung bei Tageslicht. |
| Kleidung | Alltag: Hoodie und Rucksack. Im Training die Grundgarderobe mit den roten Socken. |
| Requisiten | Handy mit /plan (die echte Woche); Kalender verbunden, die Schulzeiten als belegt; Garmin; Stativ |
| Musik | Ruhiger Hip-Hop- oder Lo-Fi-Beat, 85 bis 90 BPM, leise unter der Stimme. Jeder Tageswechsel auf einen Schlag. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=alltag-ms-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.5 | Nah: Fynn kommt aus dem Schulhaus, Rucksack auf einer Schulter | 1 m vor ihm, Augenhöhe, 1×, er läuft auf die Kamera zu | schaut in die Kamera und sagt den ersten Satz | Fynn: «So trainier ich neben der Schule.» | Haken (A oder B); Absender klein oben links (bis 3.0 s); Untertitel |
| 2 | 2.5–5.5 | Bildschirm: /plan mit der echten Woche | Bildschirmaufnahme, im Schnitt langsamer Zoom auf Montag | der Daumen wischt einmal durch die Woche | Fynn: «Den Plan schreibt mein Coach. Um die Schule herum.» | Untertitel |
| 3 | 5.5–8.0 | MO: Halbtotale im Gym | Stativ, 1× | eine saubere Kniebeuge | Fynn: «Montag Kraft.» | «MO · {{Einheit}}» oben, Untertitel |
| 4 | 8.0–10.5 | DI: Nah im Dunkeln mit Stirnlampe | mitlaufend, 1× | läuft locker, Atem im Lampenlicht | Fynn: «Dienstag locker. Erst um fünf, vorher hab ich Schule.» | «DI · {{Einheit}}», Untertitel |
| 5 | 10.5–13.0 | MI: Halbtotale im Flutlicht | 1× | Matchli, Ball, Lachen | Fynn: «Mittwoch Matchli. Das steht fix im Plan.» | «MI · Matchli», Untertitel |
| 6 | 13.0–15.0 | DO: Halbtotale im Zimmer | Stativ, 1× | sitzt am Schreibtisch, streckt sich | Fynn: «Donnerstag Ruhetag.» | «DO · Ruhetag», Untertitel |
| 7 | 15.0–17.5 | FR: Totale auf der Strasse | Stativ, 2× | fährt mit dem Velo durchs Bild | Fynn: «Freitag Velo, wenn's drinliegt.» | «FR · {{Einheit}}», Untertitel |
| 8 | 17.5–20.0 | SA: Halbnah | 1× | {{was am Samstag wirklich ansteht}} | Fynn: «{{Samstag}}» | «SA · {{Einheit}}», Untertitel |
| 9 | 20.0–23.5 | SO: Totale im Nebel, dann Nah | Stativ 2×, dann 0.5× | Longrun am Fluss, zum Schluss ein Grinsen in die Kamera | Fynn: «Und Sonntag Longrun.» | «SO · Longrun», Untertitel |
| 10 | 23.5–26.5 | Nah: wieder auf dem Schulweg | 1×, wie Shot 1 | spricht in die Kamera | Fynn: «Und wenn etwas dazukommt, schreib ich's ihm. Dann plant er die Woche neu.» | Untertitel, dann «Dein Coach denkt voraus.» |
| 11 | 26.5–27.7 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Schule bis 15:30. Training trotzdem.» (Runde 1) · B «Meine Trainingswoche neben der Schule» · C «Mein Training neben dem 100-%-Job»

**Regie**

- Die Tage und Einheiten sind deine echten aus /plan dieser Woche. Die Beispiele oben zeigen nur die Form; {{…}} ersetzt du durch das, was dort steht.
- Jeden Tag zwei kurze Clips (5 bis 10 s): einen vom Training, einen vom Alltag davor. Nichts drehen, was nicht im Plan steht.
- Der Satz zu Dienstag stimmt nur, wenn der Kalender verbunden ist und die Schule als belegt gilt. Sonst den zweiten Teil weglassen.
- Haken C ist dasselbe Video mit Erich oder jemandem mit Vollzeitjob (Runde 2).

**Beschriftung**

```text
So sieht meine Trainingswoche neben der Schule aus.

Den Plan schreibt Sniixx: zwei Wochen voraus, um Schule, Matchli und freie Abende herum. Kommt etwas dazu, schreib ich es dem Coach, und die Woche passt sich an.

Wie sieht deine Woche aus? Link in der Bio.

#trainingsplan #multisport #laufen #fussball #krafttraining
```

**Titelbild:** Shot 2, die Woche auf /plan, darüber gross «Schule bis 15:30. Training trotzdem.»

**Achtung:** Nur Mitschülerinnen und Mitschüler im Bild, die eingewilligt haben. Schulhaus von aussen ist in Ordnung, drinnen nicht.

<a id="alltag-ms-2"></a>

### ALLTAG-MS-2 «Turnier am Samstag»

**Alltag · Multisport · 24.0 s · Drehtag D4 + B · Runde 1**

Die Mannschaft meldet ein Turnier für Samstag. Fynn schreibt es dem Coach, und der Plan zieht nach: das Turnier steht als Wettkampf drin, der Longrun rutscht. Dann das Turnier, dann der verschobene Lauf.

*Warum:* Unsere Kernfunktion als Geschichte, die jeder Fussballer und jede Läuferin kennt. Im Multisport sind Formate über Termin-Chaos eine Lücke, die noch niemand besetzt.

| | |
|---|---|
| Besetzung | Fynn, die Mannschaft am Turnier, eine Kamera-Person |
| Ort | Zimmer oder Garderobe (Handy), Turnierplatz, Laufstrecke für den verschobenen Lauf. |
| Licht | Tageslicht am Turnier; der Lauf bewölkt. |
| Kleidung | Turnier: Ecru-Trainingsshirt ohne Wappen, schwarze Hose, rote Stutzen. Lauf: Grundgarderobe. |
| Requisiten | Telegram oder WhatsApp mit Sniixx; /plan; Ball |
| Musik | Treibender Beat, 120 BPM, setzt ein, wenn der Plan sich ändert (Shot 5). |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=alltag-ms-2 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.0 | Detail über die Schulter: Gruppenchat der Mannschaft | 1×, 30 cm | neue Nachricht «Samstag Turnier, wer ist dabei?», Fynn tippt einen Daumen hoch | Nachrichtenton | Haken (A, B oder C); Absender klein oben links (bis 3.0 s) |
| 2 | 2.0–3.5 | Gross: Fynn überlegt | 2× | schaut kurz in die Kamera | Fynn: «Samstag wär eigentlich Longrun.» | Untertitel |
| 3 | 3.5–7.0 | Bildschirm: Chat mit Sniixx | Bildschirmaufnahme | Fynn tippt: «Am Samstag ist ein Fussballturnier dazugekommen.» | Tippen | die getippte Nachricht ist der Text |
| 4 | 7.0–11.0 | Bildschirm: die Antwort des Coachs (echt) | Bildschirmaufnahme, im Schnitt Zoom auf die entscheidende Zeile | die Antwort kommt | Nachrichtenton | Markierung: roter Strich unter der Zeile |
| 5 | 11.0–14.0 | Bildschirm: /plan nach der Änderung | Bildschirmaufnahme | Samstag: Turnier als Wettkampf; Longrun am {{neuer Tag}} | die Musik setzt ein | «Samstag: Turnier» · «Longrun: {{neuer Tag}}» |
| 6 | 14.0–18.0 | Samstag: drei kurze Turnier-Clips | 0.5× und 1×, mitten im Spiel | Ball am Fuss, Schuss, Jubel | Musik |  |
| 7 | 18.0–21.0 | {{neuer Tag}}: Totale, dann Nah | Stativ 2×, dann 0.5× | der verschobene Lauf, locker, am Schluss ein Grinsen in die Kamera | Fynn: «Longrun halt am {{neuer Tag}}.» | Untertitel |
| 8 | 21.0–22.8 | Totale: läuft aus dem Bild | Stativ, 2× | läuft davon | Musik | «Dein Plan passt sich an.» |
| 9 | 22.8–24.0 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Samstag Turnier. Und mein Longrun?» (Runde 1) · B «Fussball oder Longrun?» · C «Mein Team hat ein Turnier eingeplant.»

**Regie**

- Alles echt: Die Nachricht schreibst du, wenn wirklich ein Turnier oder Match dazukommt. Was der Coach antwortet und wohin der Longrun rutscht, filmen wir so, wie es kommt. Die {{…}} füllen wir aus der echten Antwort.
- Im Gruppenchat die Namen und Bilder der anderen im Schnitt mit einem grauen Balken abdecken (wie im Selbstversuch).
- Wartezeit herausschneiden, nicht beschleunigen. Läuft etwas schneller als echt, steht «Zeitraffer» im Bild.

**Beschriftung**

```text
Samstag Turnier, Sonntag Longrun? Ein Satz an den Coach, und die Woche ist neu geplant.

Sniixx trägt das Turnier als Wettkampf ein, verschiebt, was verschoben werden muss, und zeigt es im Plan, nicht nur im Chat.

Schick das deinem Mitspieler, der auch noch läuft. Link in der Bio.

#fussball #laufen #trainingsplan #multisport #schweiz
```

**Titelbild:** Shot 5, der Plan mit dem Turnier am Samstag; darüber «Samstag Turnier. Und mein Longrun?»

**Achtung:** Nur echte Bildschirme aus deinem Konto. Keine Antwort nachschreiben.

<a id="alltag-la-1"></a>

### ALLTAG-LA-1 «Kurze Nacht»

**Alltag · Laufen · 20.2 s · Drehtag Gelegenheit · Runde 2**

Nach einer kurzen Nacht (Prüfung, Fest, Nachtzug) kommt die Morgennachricht und sagt es, wie es ist. Fynn liest sie im Bett, dann der Lauf, der heute passt.

*Warum:* Jede Läuferin kennt den Morgen nach einer kurzen Nacht. Die Morgennachricht ist ein Produktbild, das sonst niemand hat. In der Ich-Form erzählt, damit keine Anzeige dem Zuschauer etwas über seine Gesundheit unterstellt (Meta-Richtlinie).

| | |
|---|---|
| Besetzung | Fynn; die Bettszene mit Stativ allein |
| Ort | Schlafzimmer, dann die Laufstrecke von D1. |
| Licht | Morgens; im Zimmer das Fenster als einzige Lampe. |
| Kleidung | Bett: Schlafshirt. Lauf: Grundgarderobe. |
| Requisiten | Garmin (über Nacht getragen); Handy mit der Morgennachricht; Stativ |
| Musik | Leise Fläche, 90 BPM, wird hell, wenn er rausgeht. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=alltag-la-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.0 | Gross: Fynn im Bett, der Wecker klingelt | Stativ, 1×, von der Seite | Hand über den Augen, stöhnt | Wecker | Haken (A oder B); Absender klein oben links (bis 3.0 s) |
| 2 | 2.0–6.0 | Bildschirm: die Morgennachricht (echt) | Bildschirmaufnahme, Zoom auf die Zeilen zu Nacht und Einheit | die Nachricht kommt | Nachrichtenton | Markierung der zwei wichtigsten Zeilen |
| 3 | 6.0–8.0 | Nah: Fynn liest | 1× | nickt, grinst | Fynn: «Fair.» | Untertitel |
| 4 | 8.0–15.0 | Vier Shots vom Lauf, der heute im Plan steht | wie KINO-LA-1: Boden, Totale, Nah | die Einheit, wie die Nachricht sie vorschlägt | Musik |  |
| 5 | 15.0–19.0 | Nah nach dem Lauf | 0.5× | spricht in die Kamera | Fynn: «{{was du über den Morgen sagen willst}}» | Untertitel, dann «Dein Plan kennt deine Nacht.» |
| 6 | 19.0–20.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «{{Stunden}} Stunden geschlafen. Und jetzt?» (Runde 1) · B «Kurze Nacht. Was sagt mein Coach?»

**Regie**

- Nur drehen, wenn es wirklich passiert ist. Was in der Nachricht steht, bestimmt die Geschichte: Ein einzelner schlechter Morgen stuft eine harte Einheit noch nicht automatisch zurück. Steht dort «die Intervalle bleiben, aber …», dann ist genau das die Geschichte.
- Die Vorschau der Nachricht vor dem Posten prüfen: keine Werte, die du nicht zeigen willst.
- Kein Satz über Krankheit oder Verletzung, die der Plan verhindert (Heilversprechen).

**Beschriftung**

```text
Kurze Nacht. Die Morgennachricht sagt es, wie es ist.

Sniixx meldet sich, wenn deine Uhr die Nacht ausgewertet hat: Schlaf, Ruhepuls und HRV gegen deine eigene Norm, dazu, was heute ansteht.

Link in der Bio.

#laufen #schlaf #hrv #trainingsplan #lauftraining
```

**Titelbild:** Shot 1, die Hand über den Augen; darüber der Haken.

**Achtung:** Gelegenheits-Video: Stativ und Ablauf bereit haben, dann am Morgen nach einer echten kurzen Nacht drehen.

<a id="alltag-hy-1"></a>

### ALLTAG-HY-1 «Dritter harter Tag»

**Alltag · Hybrid · 22.2 s · Drehtag D3 + B · Runde 1**

Nach zwei harten Tagen will jemand noch eine Hyrox-Simulation einschieben und fragt den Coach. Die Antwort hält die Regel: höchstens zwei harte Tage pro Woche. Am Tag danach die Technik, dann die harte Einheit mit voller Energie.

*Warum:* Hybrid-Athleten trainieren zu oft zu hart, und jeder kennt den Drang nach «noch einer». Die Regel ist echt (Hyrox-Seite) und lässt sich in einer Chat-Antwort zeigen.

| | |
|---|---|
| Besetzung | Wer mit Sniixx auf ein Hyrox-Rennen trainiert: Fynn, wenn ein Hyrox-Rennen in seinem Plan steht, sonst eine Kollegin oder ein Kollege mit eigenem Konto. Eine Kamera-Person. |
| Ort | Box oder Gym (D3). |
| Licht | wie D3. |
| Kleidung | Ecru-T-Shirt, schwarze Shorts, rote Socken, Kreide. |
| Requisiten | Handy mit dem Chat; Wall Ball; Schlitten |
| Musik | Ruhig bis Shot 6, dann treibend, 125 BPM. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=alltag-hy-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.0 | Halbtotale: liegt nach dem Training auf der Matte, Handy in der Hand | 1×, Stativ, leicht von oben | tippt | Atmen | Haken (A oder B); Absender klein oben links (bis 3.0 s) |
| 2 | 2.0–5.0 | Bildschirm: der Chat | Bildschirmaufnahme | tippt: «Kann ich morgen noch eine Hyrox-Simulation machen?» | Tippen | die getippte Nachricht |
| 3 | 5.0–9.0 | Bildschirm: die Antwort (echt) | Bildschirmaufnahme, Zoom auf die Zeile mit der Regel | die Antwort kommt | Nachrichtenton | Markierung |
| 4 | 9.0–11.0 | Gross: das Gesicht | 2× | verdreht die Augen, grinst | «Okay, okay.» | Untertitel |
| 5 | 11.0–15.0 | Nächster Tag: die vorgeschlagene Einheit | 1× und 0.5× | {{was der Coach vorschlägt, z. B. Technik am Wall Ball oder locker laufen}} | ruhige Musik |  |
| 6 | 15.0–19.5 | Der harte Tag: Schlitten, Wall Balls, Jubel | 0.5× am Boden vor dem Schlitten, 1× von der Seite | volle Energie, am Schluss Faust in die Luft | die Musik zieht an |  |
| 7 | 19.5–21.0 | Totale: liegt lachend auf der Matte | Stativ, 1× | Arme ausgebreitet | Musik | «Höchstens zwei harte Tage pro Woche.» |
| 8 | 21.0–22.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Dritter harter Tag diese Woche?» (Runde 1) · B «Noch eine Simulation? Mein Coach sagt …»

**Regie**

- Die Antwort ist echt. Erlaubt der Coach den dritten harten Tag (weil die Woche bisher locker war), gibt es dieses Video nicht. Dann in einer Woche mit zwei harten Tagen noch einmal fragen.
- Die Simulation am harten Tag wirklich machen, wie sie im Plan steht.

**Beschriftung**

```text
Noch eine Hyrox-Simulation? Nicht diese Woche.

Im Hyrox-Plan von Sniixx stehen höchstens zwei harte Tage pro Woche. Dazwischen Technik oder locker, damit der harte Tag wirklich hart sein kann.

Schick das der Person, die nie einen Ruhetag nimmt. Link in der Bio.

#hyrox #hybridtraining #trainingsplan #erholung #fitness
```

**Titelbild:** Shot 1 von oben, auf der Matte mit Handy; darüber der Haken.

**Achtung:** Wer nicht Fynn ist, unterschreibt die Einwilligung und zeigt nur das eigene Konto.

<a id="alltag-la-2"></a>

### ALLTAG-LA-2 «Tagebuch»

**Alltag · Laufen · 3 × 30 bis 45 s · Drehtag W + D6 · Runde 2**

Eine Serie in drei Folgen bis zu einem echten Ziel. Folge 1: das Ziel und der Plan. Folge 2: die Woche dazwischen mit allem, was dazwischenkam. Folge 3: der Tag X mit ehrlichem Ergebnis.

*Warum:* Tagebuch-Serien bis zu einem Rennen gehören zu den erfolgreichsten Formaten: Under Armour holte mit vier Folgen 4.6 Mio. Aufrufe auf Instagram. Eine Serie bringt Follower, weil man wissen will, wie es ausgeht.

| | |
|---|---|
| Besetzung | Fynn, für Folge 3 eine Kamera-Person |
| Ort | Wo das Training stattfindet; Folge 3 am Rennen oder auf der Teststrecke. |
| Licht | wie es kommt. |
| Kleidung | Grundgarderobe, in Folge 3 dieselben roten Socken wie in Folge 1 (Wiedererkennung). |
| Requisiten | Ziel in Sniixx eingetragen (Wettkampf oder Zieltermin); Garmin |
| Musik | Je Folge dasselbe ruhige Thema (Wiedererkennung), in Folge 3 gross. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=alltag-la-2 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | F1 0.0–2.5 | Folge 1, Nah: Fynn spricht in die Kamera | 1× | sagt das Ziel | Fynn: «In {{Tage}} Tagen will ich {{Ziel}}.» | Haken «{{Ziel}}. Schaffe ich das?»; «Folge 1 von 3»; Absender klein oben links (bis 3.0 s) |
| 2 | F1 2.5–7.0 | Bildschirm: das Ziel im Kalender und die nächsten zwei Wochen auf /plan | Bildschirmaufnahme | scrollt | Fynn: «Das ist mein Plan bis dahin.» | Untertitel |
| 3 | F1 7.0–25.0 | Die erste Schlüssel-Einheit: drei bis fünf Shots | wie KINO-LA-1 | läuft die Einheit, Uhr piept bei den Wechseln | Musik |  |
| 4 | F1 25.0–30.0 | Nah danach | 0.5× | ausser Atem, ehrlich | Fynn: «{{wie es war}}. Folge zwei in einer Woche.» | Untertitel |
| 5 | F2 0.0–30.0 | Folge 2: was in der Woche wirklich passiert ist | Mischung aus Nah, Bildschirm, Training | z. B. ein Matchli, eine kurze Nacht, Kälte, und was der Plan daraus gemacht hat | Fynn erzählt | «Folge 2 von 3», Untertitel |
| 6 | F3 0.0–45.0 | Folge 3: der Tag X | Rote Socken anziehen (Detail), Uhr starten, Start, drei Rennbilder, Ziel, die echte Zeit auf der Uhr | das ehrliche Ergebnis, geschafft oder nicht | Fynn: «{{Ergebnis}}.» | «Folge 3 von 3», die echte Zeit, Untertitel |

**Haken:** A «{{Ziel}}. Schaffe ich das?» (Runde 1) · B «Folge 1: mein Ziel bis {{Datum}}»

**Regie**

- Das Ziel ist dein echtes, z. B. das aus dem Selbstversuch (7.53 km unter 30 Minuten bis 31.12.), falls es noch gilt.
- Das Ergebnis wird gezeigt, wie es ist. Ein verpasstes Ziel mit einer ehrlichen Folge 3 ist besser als jedes geschönte Video.
- Zwischen den Folgen höchstens eine Woche, sonst vergessen die Leute die Serie.

**Beschriftung**

```text
Folge 1 von 3: {{Ziel}}. Schaffe ich das?

Mein Plan bis dahin kommt von Sniixx: zwei Wochen voraus, jeden Tag nachgerechnet. Ich zeige euch jede Woche, was passiert ist.

Folg mir, wenn du wissen willst, wie es ausgeht.

#laufen #lauftraining #trainingsplan #laufziel #schweiz
```

**Titelbild:** Je Folge: Nah von Fynn mit «Folge N von 3» gross.

**Achtung:** Die Zahlen (Zeit, Puls, Pace) nur von der Uhr oder aus der App, nichts runden oder schönen.

<a id="pov-la-1"></a>

### POV-LA-1 «Locker heisst locker»

**POV · Laufen · 11.2 s · Drehtag D1 · Runde 1**

Der Plan sagt «locker», die Uhr piept, weil der Puls zu hoch ist, Fynn wird immer langsamer, und eine Nordic-Walkerin überholt ihn freundlich.

*Warum:* Zone-2-Witze gehören zu den meistgeteilten Laufthemen. Ein Witz, 10 s, und das Produkt steckt drin: das Pulsziel aus deinen eigenen Schwellen, das die Garmin meldet.

| | |
|---|---|
| Besetzung | Fynn, eine ältere Nordic-Walkerin (Nachbarin, Grosi), eine Kamera-Person |
| Ort | Gerader Feldweg von D1, mindestens 50 m einsehbar. |
| Licht | Bewölkt. |
| Kleidung | Fynn: Grundgarderobe. Die Walkerin: ihre eigene Sportkleidung, gern farbig (sie darf auffallen), mit Stöcken. |
| Requisiten | Garmin mit einer lockeren Einheit mit Pulsziel; Nordic-Walking-Stöcke; Einwilligung der Walkerin |
| Musik | Komischer, sehr langsamer Marsch oder Fagott-Thema, 70 BPM; beim Überholen ein kurzes Tusch. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=pov-la-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–1.6 | Halbtotale von vorne, Feldweg | Kniehöhe, Stativ, 1× | läuft extrem konzentriert und extrem langsam auf die Kamera zu, Ellbogen eng, ernster Blick | Schritte, komische Musik | Haken (A, B oder C); Absender klein oben links (bis 3.0 s) |
| 2 | 1.6–3.0 | Detail: Garmin | über die Schulter, 1× | die Uhr meldet den Puls über dem Zielbereich, sie piept | Piepen |  |
| 3 | 3.0–5.0 | Nah: Gesicht | 2× | schaut auf die Uhr, seufzt, wird noch langsamer, fast Gehen | Seufzer |  |
| 4 | 5.0–8.2 | Totale von der Seite | Stativ, 2×, 20 m weg | die Nordic-Walkerin zieht locker an ihm vorbei und nickt ihm freundlich zu; er nickt zurück | Stöcke klacken, Tusch |  |
| 5 | 8.2–10.0 | Nah, Weitwinkel | 0.5×, 60 cm | schaut in die Kamera, zuckt mit den Schultern, grinst | Musik | «Locker heisst locker.» |
| 6 | 10.0–11.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «POV: Dein Plan sagt ‹locker›.» (Runde 1) · B «Zone 2 ist kein Rennen.» · C «Wenn die Uhr dich ausbremst»

**Regie**

- Fynn spielt es ernst, nie ins Publikum zwinkern ausser im letzten Shot. Je ernster, desto lustiger.
- Der Piepser ist echt: Läuft die Einheit mit Pulsziel, meldet die Garmin, wenn du drüber bist. Für den Take kurz antraben, bis sie piept.
- Die Walkerin ist die Heldin: freundlich, überlegen, nie gemein.

**Beschriftung**

```text
Locker heisst locker. Auch wenn's wehtut, überholt zu werden.

Bei Sniixx hat jeder lockere Lauf ein Ziel in Puls oder Pace aus deinen eigenen Schwellen, und deine Garmin meldet sich, wenn du drüber bist.

Schick das der Person, die jeden lockeren Lauf zum Rennen macht. Link in der Bio.

#laufen #zone2 #lauftraining #trainingsplan #joggen
```

**Titelbild:** Shot 4, die Walkerin überholt; darüber der Haken.

**Achtung:** Die Walkerin unterschreibt die Einwilligung.

<a id="pov-la-2"></a>

### POV-LA-2 «Typen»

**POV · Laufen · 17.0 s · Drehtag D1 · Runde 2**

Fynn spielt fünf Typen von Läufern, wenn der Plan «locker» sagt: der Kontrolleur, der Verhandler, der Wettkämpfer, der Wetterfrosch und am Schluss der mit Plan.

*Warum:* «Typen von …»-Sketche sind im Sport seit Jahren das stärkste Comedy-Format (bis 17.2 Mio. Aufrufe). Jeder erkennt sich oder einen Kollegen und schickt es weiter.

| | |
|---|---|
| Besetzung | Fynn spielt alle Typen; für den Wettkämpfer die Gruppe vom Lauftreff (KINO-LA-4) im Hintergrund |
| Ort | Feldweg, Sofa, Fenster mit Regen (oder Giesskanne vor dem Fenster). |
| Licht | Bewölkt; innen Fensterlicht. |
| Kleidung | Pro Typ ein Erkennungsstück: Kontrolleur mit Stirnband, Verhandler im Hoodie auf dem Sofa, Wettkämpfer mit Startnummer, Wetterfrosch mit drei Jacken übereinander, der mit Plan in der Grundgarderobe. |
| Requisiten | Stirnband; Hoodie; Startnummer (selbst gemacht, ohne Veranstalter); drei Jacken; Handy mit dem Chat |
| Musik | Verspielter Beat, 110 BPM, ein Schnitt pro Typ auf den Schlag. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=pov-la-2 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–1.5 | Nah: Fynn zur Kamera | 1× | kündigt an | Fynn: «Läufer, wenn der Plan ‹locker› sagt:» | Haken (A oder B); Absender klein oben links (bis 3.0 s); Untertitel |
| 2 | 1.5–4.5 | Halbnah, mitlaufend | 1× | Typ 1: schaut alle zwei Sekunden auf die Uhr, tippt drauf, schüttelt das Handgelenk | Piepen | «Der Kontrolleur» |
| 3 | 4.5–7.5 | Halbnah: Sofa in Laufkleidern | Stativ, 1× | Typ 2: tippt im Chat «Kann ich die Intervalle auf morgen schieben?» und schaut unschuldig in die Kamera | Tippen | «Der Verhandler» |
| 4 | 7.5–10.5 | Totale von der Seite | 2× | Typ 3: sprintet mit Startnummer an der Lauftreff-Gruppe vorbei, dreht sich um, Daumen hoch | Musik | «Der Wettkämpfer» |
| 5 | 10.5–13.0 | Halbnah am Fenster | Stativ, 1× | Typ 4: schaut in den Regen, zieht die dritte Jacke an | Regen | «Der Wetterfrosch» |
| 6 | 13.0–15.8 | Halbtotale, dann Boden | 1×, dann 0.5× | Typ 5: läuft locker und lacht, rote Socken rauschen an der Linse vorbei | die Musik wird schön | «Der mit Plan» |
| 7 | 15.8–17.0 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Wenn der Plan ‹locker› sagt:» (Runde 1) · B «Welcher Läufer bist du?»

**Regie**

- Jeder Typ ist eine eigene Einstellung: alle Shots eines Typs nacheinander drehen, dann umziehen.
- Die Nachricht des Verhandlers ist eine echte Nachricht an deinen Coach. Die Antwort zeigen wir nicht.
- Übertreiben ist Pflicht, aber niemand wird ausgelacht ausser Fynn selbst.

**Beschriftung**

```text
Welcher bist du?

Bei Sniixx bekommt jeder Lauf ein Ziel, das zu deiner Woche passt. Ob du dich daran hältst, ist deine Sache.

Schick das deinem Lauftreff. Link in der Bio.

#laufen #lauftreff #laufhumor #trainingsplan #joggen
```

**Titelbild:** Ein Raster aus den fünf Typen; darüber «Welcher Läufer bist du?»

**Achtung:** Die Startnummer selbst gestalten, keine echte eines Veranstalters.

<a id="pov-hy-1"></a>

### POV-HY-1 «No Rep»

**POV · Hybrid · 11.2 s · Drehtag D3 · Runde 2**

Wall Ball Nummer 100, Fynn jubelt, der Kampfrichter schüttelt den Kopf: «No Rep.» Fynns Gesicht in Zeitlupe, dann Nummer 101 und er bricht lachend zusammen.

*Warum:* Fail-Comedy und Kampfrichter-Momente gehören zu den stärksten Hyrox-Formaten (bis 399'000 Aufrufe). Jeder, der Hyrox macht, kennt das, und schickt es seinem Partner.

| | |
|---|---|
| Besetzung | Fynn, ein Kollege als Kampfrichter (schwarzes Shirt), eine Kamera-Person |
| Ort | Box mit Wall-Ball-Ziel. |
| Licht | wie D3. |
| Kleidung | Fynn: Ecru-Tanktop, schwarze Shorts, rote Socken, Kreide. Kampfrichter: schwarzes Shirt ohne Logo. |
| Requisiten | Wall Ball; Ziel; Einwilligung des Kampfrichters |
| Musik | Ein dramatischer Ton beim «No Rep» (Dun-dun), sonst ein Beat mit 125 BPM. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=pov-hy-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.0 | Halbtotale | 1×, Stativ | wirft den letzten Ball ans Ziel, reisst die Arme hoch | Fynn: «Hundert!» | Haken (A oder B); Absender klein oben links (bis 3.0 s) |
| 2 | 2.0–3.5 | Nah: der Kampfrichter | 2× | schüttelt langsam den Kopf, zeigt mit der flachen Hand «nein» | Kampfrichter: «No Rep.» | «No Rep.» |
| 3 | 3.5–5.5 | Gross: Fynns Gesicht | 2×, im Schnitt langsamer Zoom | ungläubig, Mund offen | Dun-dun |  |
| 4 | 5.5–8.0 | Halbtotale | 1× | macht Nummer 101 und lässt sich lachend auf die Matte fallen | Lachen |  |
| 5 | 8.0–10.0 | Von oben: das Ziel, ein Ball trifft | Leiter, 1× | ein sauberer Wurf | Musik | «Laufen, Stationen, Kraft. Ein Plan.» |
| 6 | 10.0–11.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «POV: Wall Ball Nummer 100» (Runde 1) · B «Wenn der Kampfrichter streng ist»

**Regie**

- Das «No Rep» kommt ohne Vorwarnung: Fynn weiss nicht, bei welchem Take es kommt. So bleibt das Gesicht echt.
- Der Kampfrichter bleibt ernst bis zum Schluss.

**Beschriftung**

```text
Hundert Wall Balls. Neunundneunzig zählen.

Sniixx plant Laufen, Stationen und Kraft in einem Plan und baut auf dein Hyrox-Rennen zu, mit einer Generalprobe zwei bis vier Wochen vor dem Start.

Schick das deinem Hyrox-Partner. Link in der Bio.

#hyrox #wallballs #hybridtraining #fitness #trainingsplan
```

**Titelbild:** Shot 3, das ungläubige Gesicht; darüber «No Rep.»

<a id="pov-hy-2"></a>

### POV-HY-2 «Ich gegen ihn»

**POV · Hybrid · 16.0 s · Drehtag D3 · Runde 1**

Hyrox im Doppel: Fynn und sein Trainingspartner im Vergleich, Station für Station. Er schiebt den Schlitten wie ein Traktor, Fynn rudert davon, beide verfehlen das Wall-Ball-Ziel.

*Warum:* Paar- und Partner-Formate holen im Fitness-Bereich die grössten Zahlen der Recherche (bis 14.7 Mio.). Hyrox wird oft im Doppel gelaufen, und das Video wird dem eigenen Partner geschickt.

| | |
|---|---|
| Besetzung | Fynn, ein Trainingspartner, eine Kamera-Person |
| Ort | Box mit Schlitten, Rudergerät, Wall-Ball-Ziel und Tür nach draussen. |
| Licht | wie D3. |
| Kleidung | Beide: Ecru oder Hellgrau oben, schwarz unten, rote Socken. |
| Requisiten | Schlitten; Rudergerät; zwei Wall Balls; Einwilligung des Partners |
| Musik | Verspielter Beat, 120 BPM, ein Schnitt pro Station. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=pov-hy-2 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.0 | Halbnah: beide nebeneinander | 1×, Stativ | verschränkte Arme, schauen ernst in die Kamera | Stille, dann der Beat | Haken (A oder B); Absender klein oben links (bis 3.0 s) |
| 2 | 2.0–4.5 | Boden vor dem Schlitten | 0.5× | der Partner schiebt den Schlitten wie ein Traktor; Fynn schiebt, der Schlitten rührt sich kaum | Schaben | «Schlitten: er» · «Schlitten: ich» |
| 3 | 4.5–7.0 | Von der Seite am Rudergerät | 1× | Fynn zieht ruhig und schnell; der Partner keucht | Schwungrad | «Rudern: ich» · «Rudern: er» |
| 4 | 7.0–9.5 | Totale draussen | 2×, Stativ | der Partner sprintet los, Fynn läuft ruhig und holt ihn ein, als dieser keucht | Schritte | «Laufen: er» · «Laufen: ich» |
| 5 | 9.5–12.5 | Halbtotale | 1× | beide werfen gleichzeitig und verfehlen das Ziel, schauen sich an, lachen | Ball prallt ab | «Wall Balls: wir» |
| 6 | 12.5–14.8 | Nah | 0.5× | beide klatschen ab und schauen in die Kamera | Abklatschen | «Zwei Athleten. Zwei Pläne.» |
| 7 | 14.8–16.0 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Hyrox im Doppel: ich gegen ihn» (Runde 1) · B «Schick das deinem Doppelpartner»

**Regie**

- Die Stärken sind echt: Wer wirklich besser schiebt, schiebt. Nichts vorspielen, was nicht stimmt, ausser beim Wall Ball (gemeinsam verfehlen darf gespielt sein).
- «Zwei Pläne» stimmt nur, wenn beide mit Sniixx trainieren (die Probezeit reicht). Sonst den letzten Text weglassen.

**Beschriftung**

```text
Hyrox im Doppel: Wer schiebt, wer rudert, wer verfehlt?

Bei Sniixx bekommt jede Person ihren eigenen Plan nach ihrem eigenen Stand: Laufen, Stationen und Kraft.

Schick das deinem Doppelpartner. Link in der Bio.

#hyrox #hyroxdoubles #hybridtraining #trainingspartner #fitness
```

**Titelbild:** Shot 1, beide mit verschränkten Armen; darüber der Haken.

<a id="pov-ms-1"></a>

### POV-MS-1 «Drei Trainer»

**POV · Multisport · 16.0 s · Drehtag D4 · Runde 1**

Fynn macht drei Sportarten, und jeder Trainer will ihn am Dienstag: der Fussballtrainer, die Leiterin vom Lauftreff, der Coach im Gym. Sie zerren an ihm, bis er sein Handy zeigt: Der Plan hat für alle drei Platz.

*Warum:* Multisportler kennen das Gezerre. Die Recherche zeigt Termin-Chaos als Lücke ohne Anbieter, und die Lösung ist eine echte Funktion: das Vereinstraining steht fest, der Rest wird darum geplant.

| | |
|---|---|
| Besetzung | Fynn und drei Freunde in Rollen: Fussballtrainer (Trainerjacke, Pfeife), Lauftreff-Leiterin (Stoppuhr), Gym-Coach (Tanktop, Klemmbrett) |
| Ort | Rand eines Fussballplatzes oder eine Turnhalle. |
| Licht | Tageslicht oder Flutlicht. |
| Kleidung | Fynn in der Grundgarderobe mit roten Socken; die drei Trainer übertrieben in ihrer Rolle, ohne Vereinslogos. |
| Requisiten | Pfeife; Stoppuhr; Klemmbrett; Handy mit /plan; Einwilligungen |
| Musik | Chaotisch bis Shot 5 (drei Themen übereinander), dann ein klarer Akkord, wenn das Handy kommt. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=pov-ms-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.0 | Halbtotale: Fynn steht in der Mitte, die drei kommen ins Bild | 0.5×, Stativ | Fynn lächelt ahnungslos | Schritte | Haken (A oder B); Absender klein oben links (bis 3.0 s) |
| 2 | 2.0–4.0 | Nah: Fussballtrainer | 1× | pfeift und zeigt auf Fynn | «Dienstag Training!» | Untertitel |
| 3 | 4.0–6.0 | Nah: Lauftreff-Leiterin | 1× | hält die Stoppuhr hoch | «Dienstag Intervalle!» | Untertitel |
| 4 | 6.0–8.0 | Nah: Gym-Coach | 1× | klopft aufs Klemmbrett | «Dienstag Beine!» | Untertitel |
| 5 | 8.0–10.0 | Halbtotale | 0.5× | alle drei ziehen an Fynn, er wird hin und her gerissen | drei Themen durcheinander |  |
| 6 | 10.0–12.5 | Detail: Fynn hält das Handy hoch, darüber die Bildschirmaufnahme von /plan | 1×, Bildschirm im Schnitt eingesetzt | die echte Woche: Dienstag Vereinstraining fest, die Intervalle und die Kraft an anderen Tagen | klarer Akkord | Markierung der drei Einheiten |
| 7 | 12.5–14.8 | Halbtotale | 0.5× | die drei schauen aufs Handy, zucken mit den Schultern und gehen. Fynn grinst in die Kamera | Musik | «Ein Plan für alle drei.» |
| 8 | 14.8–16.0 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Drei Sportarten. Drei Trainer. Ein Dienstag.» (Runde 1) · B «Wenn jeder Trainer dich ganz will»

**Regie**

- Die Woche auf dem Handy ist deine echte. Steht dein Vereinstraining an einem anderen Tag, heisst das Video «Ein Mittwoch» und die Sätze ändern sich mit.
- Die drei spielen es mit Liebe, nicht böse: Jeder Trainer meint es gut.

**Beschriftung**

```text
Drei Sportarten, drei Trainer, ein Dienstag.

Bei Sniixx steht das Vereinstraining als fester Termin im Plan, und Laufen, Kraft und der Rest werden darum herum geplant. Ein Plan für alles, was du machst.

Schick das deinem Trainer. Link in der Bio.

#multisport #fussball #laufen #krafttraining #trainingsplan
```

**Titelbild:** Shot 5, alle ziehen an Fynn; darüber der Haken.

**Achtung:** Alle drei unterschreiben die Einwilligung. Keine echten Vereinsjacken mit Wappen.

<a id="stimme-la-1"></a>

### STIMME-LA-1 «Offenes Mikrofon»

**Stimme · Laufen · 52.2 s · Drehtag D6 · Runde 1**

Am Chlauslauf steht ein Mikrofon mit einem roten Schild: «Warum läufst du heute?» Wer will, sagt einen Satz. Daraus werden acht bis zehn Antworten unter leiser Musik.

*Warum:* Runnas offenes Mikrofon am New York Marathon kam auf 1.5 Mio. Aufrufe und 8'400 Weiterleitungen, das in Boston auf 721'000. Bei uns ist es lokal, auf Schweizerdeutsch und an einem Lauf, an dem Sniixx schon im Startpäckli liegt.

| | |
|---|---|
| Besetzung | Fynn (bleibt hinter der Kamera), eine zweite Person für die Einwilligungen, Läuferinnen und Läufer, die freiwillig etwas sagen |
| Ort | Start- oder Zielgelände des Chlauslaufs Niederrohrdorf (Sa 5.12.2026), mit Erlaubnis des Veranstalters. Sonst ein anderer Volkslauf oder ein Lauftreff. |
| Licht | Tageslicht; das Mikrofon so stellen, dass das Licht von vorne auf die Gesichter fällt. |
| Kleidung | Fynn: Grundgarderobe mit roter Mütze (gut zu finden für Leute, die mitmachen wollen). |
| Requisiten | Mikrofon auf Stativ mit Mikro-Würfel in Signalrot (Zeichen und «sniixx» weiss); Schild A3, Signalrot, weisse Schrift: «Warum läufst du heute?»; Funkmikrofon (z. B. DJI Mic Mini oder Rode Wireless) im Hand-Mikrofon, Empfänger am Handy; zwei Handys auf Stativen: Halbnah (Kopf bis Brust) und Totale; Einwilligungen (Papier und als Formular auf dem Handy), Stifte |
| Musik | Leiser, warmer Indie unter den Stimmen, 90 BPM. Die Stimmen sind immer lauter als die Musik. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=stimme-la-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.5 | Totale: das Mikrofon mit dem roten Schild, dahinter Läufer | Stativ, 0.5× | Leute gehen vorbei, einer schaut neugierig | Stimmen, Lautsprecher-Durchsagen leise | «Wir haben am Chlauslauf ein Mikrofon hingestellt.»; Absender klein oben links (bis 3.0 s) |
| 2 | 2.5–4.0 | Detail: das Schild | 1× | «Warum läufst du heute?» | Musik setzt ein |  |
| 3 | 4.0–48.0 | Halbnah: je eine Person am Mikrofon | Stativ, 1×, Kopf bis Brust, Mikro-Würfel unten im Bild | acht bis zehn Antworten, je 3 bis 6 s | Originalton, Musik leise darunter | Untertitel Hochdeutsch, nah am Gesagten |
| 4 | 48.0–51.0 | Totale: Start oder Ziel, viele Läufer | Stativ, 0.5× | das Feld läuft los oder kommt an | Musik | «Danke, Rohrdorferberg.» |
| 5 | 51.0–52.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Wir haben am Chlauslauf ein Mikrofon hingestellt.» (Runde 1) · B «Warum läufst du heute?»

**Regie**

- Vorher beim Veranstalter (TSR Rohrdorferberg) fragen, ob das Mikrofon stehen darf und ob er im Video genannt werden möchte.
- Nicht fragen, nicht helfen: Das Mikrofon steht allein, die Kamera läuft durch. Fynn erklärt nur, wenn jemand fragt.
- Wer etwas gesagt hat, unterschreibt danach die Einwilligung. Ohne Unterschrift kommt niemand ins Video. Kinder nur mit Eltern.
- Wer eine andere App oder eine Marke nennt, kommt nicht ins Video.
- Reihenfolge im Schnitt: lustig, berührend, lustig, berührend, und die stärkste Antwort zum Schluss.
- Die Untertitel der Antworten prüfe ich nach dem Dreh mit derselben Prüfung wie alle anderen Texte.

**Beschriftung**

```text
Wir haben am Chlauslauf ein Mikrofon hingestellt und gefragt: Warum läufst du heute?

Danke an alle, die etwas gesagt haben.

Und du? Warum läufst du? Link in der Bio.

#chlauslauf #laufen #volkslauf #aargau #laufenschweiz
```

**Titelbild:** Die stärkste Person am Mikrofon, darüber «Warum läufst du heute?»

**Achtung:** Am 5.12. ist auch der Flyer im Startpäckli: Fynn hat ihn dabei, falls jemand fragt.

<a id="stimme-la-2"></a>

### STIMME-LA-2 «Wie viele Kilometer?»

**Stimme · Laufen · 49.2 s · Drehtag D1b · Runde 1**

Fynn läuft mit einem Mikrofon neben Läuferinnen und Läufern her und fragt: «Wie viele Kilometer läufst du heute?» Dann eine Nachfrage. Zum Schluss fragen sie ihn.

*Warum:* Das Interview im Laufen ist eines der erfolgreichsten Läufer-Formate (Kate Mackz: 795'000 Follower, eine Folge im Weissen Haus über 2 Mio. Aufrufe). Fynn wird damit zum Gesicht, das man wiedererkennt.

| | |
|---|---|
| Besetzung | Fynn als Moderator, vier bis sechs Läuferinnen und Läufer (Lauftreff, Kollegen, Leute am Fluss, die zusagen), eine Kamera-Person auf dem Velo |
| Ort | Breiter Uferweg oder Feldweg, auf dem ein Velo vor den Laufenden fahren kann. |
| Licht | Bewölkt, Samstagmorgen. |
| Kleidung | Fynn: Grundgarderobe mit roter Mütze; das Mikrofon mit dem roten Würfel ist das Markenzeichen. |
| Requisiten | Hand-Mikrofon mit Mikro-Würfel in Signalrot; zwei Funkmikrofone (eins am Kragen von Fynn, eins im Hand-Mikrofon), Empfänger am Handy; Velo für die Kamera-Person; Einwilligungen |
| Musik | Leiser Beat unter den Stimmen, 95 BPM. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=stimme-la-2 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.0 | Nah, Weitwinkel: Fynn läuft neben einer Läuferin und hält ihr das Mikrofon hin | Kamera-Person auf dem Velo davor, 0.5× | stellt die Frage | Fynn: «Wie viele Kilometer läufst du heute?» | Haken (A oder B); Absender klein oben links (bis 3.0 s); Untertitel |
| 2 | 2.0–12.0 | Gespräch 1 | wie Shot 1 | Antwort und eine Nachfrage aus der Liste unten | Originalton, Musik leise | Untertitel |
| 3 | 12.0–22.0 | Gespräch 2 | wie Shot 1, andere Seite | eine andere Person | Originalton | Untertitel |
| 4 | 22.0–32.0 | Gespräch 3 | wie Shot 1 | eine dritte Person | Originalton | Untertitel |
| 5 | 32.0–42.0 | Gespräch 4 | wie Shot 1 | eine vierte Person | Originalton | Untertitel |
| 6 | 42.0–48.0 | Nah: die letzte Person nimmt Fynn das Mikrofon ab und fragt ihn | 0.5× | Fynn lacht, ausser Atem | «Und du?» Fynn: «{{deine Einheit heute}}, steht so im Plan.» | Untertitel |
| 7 | 48.0–49.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Wie viele Kilometer läufst du heute?» (Runde 1) · B «Ich frag Läufer, was ihr Plan sagt»

**Fragen**

- Wie viele Kilometer läufst du heute?
- Was ist dein nächstes Ziel?
- Was machst du, wenn dein Plan «locker» sagt und du dich super fühlst?
- Läufst du nach Plan oder nach Gefühl?
- Was war dein schlimmster Lauf?
- Was isst du vor einem langen Lauf?

**Regie**

- Vor jedem Gespräch fragen, ob die Person mitmachen will, und sie erst danach filmen. Die Einwilligung unterschreiben sie nach dem Lauf.
- Das echte Mikrofon steckt am Kragen, das Hand-Mikrofon ist für das Bild. So bleibt der Ton gut, auch wenn es wackelt.
- Wer eine andere App nennt, kommt nicht ins Video. Fynn sagt selbst nie etwas über andere Apps.
- Fynns eigene Einheit am Schluss ist die echte des Tages.
- Gut für eine Serie: jede Woche eine Folge an einem anderen Ort.

**Beschriftung**

```text
Wie viele Kilometer läufst du heute?

Ich hab am Samstag am Fluss nachgefragt. Danke an alle, die mitgemacht haben.

Und du? Schick das deinem Lauftreff. Link in der Bio.

#laufen #lauftreff #laufenschweiz #joggen #trainingsplan
```

**Titelbild:** Shot 1, Fynn mit dem roten Mikrofon neben der Läuferin; darüber die Frage.

**Achtung:** Velo-Kamera nur auf breiten Wegen ohne Verkehr, die Laufenden haben immer Vortritt.

<a id="stimme-hy-1"></a>

### STIMME-HY-1 «Drei Fehler»

**Stimme · Hybrid · 31.2 s · Drehtag D3 · Runde 1**

Fynn erklärt in der Box drei Fehler vor dem ersten Hyrox, zu jedem ein kurzes Bild: jeden Tag hart, die Stationen nur mit Renngewicht, Neues in der Rennwoche.

*Warum:* Listen brechen im Fitness-Bereich am häufigsten aus (40.2 % über dem Median), Tipps werden gespeichert, und «Hyrox für Anfänger» ist ein Suchbegriff. Die drei Punkte stehen so auf unserer Hyrox-Seite.

| | |
|---|---|
| Besetzung | Fynn, eine Kamera-Person |
| Ort | Box (D3). |
| Licht | Fensterlicht von der Seite auf das Gesicht. |
| Kleidung | Ecru-T-Shirt, schwarze Shorts, rote Socken, Kreide an den Händen. |
| Requisiten | Funkmikrofon am Kragen; Schlitten mit zwei Gewichten (leicht und schwer); Laufschuhe, ein Paar neue im Karton |
| Musik | Leiser Beat unter der Stimme, 100 BPM; zu jeder Nummer ein kurzer Klick. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=stimme-hy-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.5 | Nah: Fynn spricht in die Kamera, Kreide an den Händen | Stativ, 1×, Augenhöhe | sagt den Haken | Fynn: «Drei Fehler vor deinem ersten Hyrox.» | Haken (A oder B); Absender klein oben links (bis 3.0 s) |
| 2 | 2.5–4.0 | Boden vor dem Schlitten | 0.5× | der Schlitten schiesst vorbei | Schaben |  |
| 3 | 4.0–11.0 | Nah, dann B-roll: lockerer Lauf und Wall-Ball-Technik | 1× | erklärt Punkt 1 | Fynn: «Eins: jeden Tag hart. Höchstens zwei harte Tage pro Woche, dazwischen Technik oder locker.» | «1 · Jeden Tag hart», Untertitel |
| 4 | 11.0–19.0 | Nah, dann B-roll: Schlitten mit schweren Gewichten | 1× und 0.5× | erklärt Punkt 2 | Fynn: «Zwei: die Stationen nur mit Renngewicht. Trainier sie regelmässig schwerer, dann ist das Renngewicht am Wettkampftag nicht dein Maximum.» | «2 · Nur Renngewicht», Untertitel |
| 5 | 19.0–27.0 | Nah, dann B-roll: neue Schuhe im Karton, Hand legt sie zurück | 1× | erklärt Punkt 3 | Fynn: «Drei: etwas Neues in der Rennwoche. Keine neue Übung, keine neuen Schuhe.» | «3 · Neues in der Rennwoche», Untertitel |
| 6 | 27.0–30.0 | Nah | 1× | zeigt aufs Handy | Fynn: «So baut Sniixx deinen Hyrox-Plan.» | Untertitel |
| 7 | 30.0–31.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «3 Fehler vor deinem ersten Hyrox» (Runde 1) · B «Erster Hyrox? Lass diese drei weg.»

**Regie**

- Die drei Punkte stehen wörtlich so auf sniixx.com (Hyrox-Seite). Bitte nicht ausbauen: Was du zusätzlich sagst, muss ich zuerst gegen die Trainingsgrundlagen prüfen.
- Zwei bis drei Takes pro Punkt, der Schnitt nimmt den besten.

**Beschriftung**

```text
Drei Fehler vor deinem ersten Hyrox. Speicher dir das für die Rennwoche.

1. Jeden Tag hart: höchstens zwei harte Tage pro Woche.
2. Die Stationen nur mit Renngewicht: regelmässig schwerer trainieren.
3. Neues in der Rennwoche: keine neue Übung, keine neuen Schuhe.

So baut Sniixx deinen Hyrox-Plan. Link in der Bio.

#hyrox #hyroxtraining #hybridtraining #fitness #trainingsplan
```

**Titelbild:** Fynn nah mit Kreide; darüber «3 Fehler vor deinem ersten Hyrox».

<a id="stimme-ms-1"></a>

### STIMME-MS-1 «Frage-Karte»

**Stimme · Multisport · 11.2 s · Drehtag alle · Runde 2**

Eine Textkarte über Zeitlupen aus allen Sportarten: «Mit welcher Ausrede hast du schon ein Training geschwänzt?» Zehn Sekunden, gemacht für Kommentare.

*Warum:* Runnas meistgesehenes Video ist eine Textkarte mit einer Frage (2.5 Mio. Aufrufe, 1'940 Kommentare). Kostet keinen eigenen Drehtag: Die Zeitlupen kommen von D1 bis D5.

| | |
|---|---|
| Besetzung | niemand zusätzlich |
| Ort | Zeitlupen der anderen Drehtage: Pfütze, Kreidewolke, Ball im Netz, Schnee. |
| Licht | wie die Drehtage. |
| Kleidung | wie die Drehtage. |
| Musik | Für den Beitrag ein dramatisch-komisches Stück aus der Instagram-Bibliothek. Als Anzeige nur mit eigener Musik. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=stimme-ms-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–10.0 | Vier Zeitlupen nacheinander, je 2.5 s | 120 fps von den Drehtagen | Pfütze spritzt, Kreidewolke, Ball im Netz, Fall in den Schnee | dramatische Musik | die Frage (A oder B) gross in der Mitte, die ganze Zeit; Absender klein oben links (bis 3.0 s) |
| 2 | 10.0–11.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Mit welcher Ausrede hast du schon ein Training geschwänzt?» (Runde 1) · B «Was ist das Verrückteste, das du je für einen Longrun gemacht hast?»

**Regie**

- Die Kommentare beantwortest du selbst, freundlich und kurz. Es gibt keine automatischen Antworten.
- Für Beiträge gedacht. In der Kampagne nur, wenn es als Beitrag deutlich über dem Median liegt.

**Beschriftung**

```text
Wir wollen es wissen. Ein paar Antworten zeigen wir in der nächsten Story.

Link in der Bio.

#laufen #fitness #training #hyrox #multisport
```

**Titelbild:** Die Frage gross auf der Pfützen-Zeitlupe.

**Achtung:** «Ein paar Antworten zeigen wir in der nächsten Story» nur schreiben, wenn du das wirklich machst.

<a id="beweis-la-1"></a>

### BEWEIS-LA-1 «Vom Chat auf die Uhr»

**Beweis · Laufen · 19.7 s · Drehtag D1 + B · Runde 1**

Fynn schreibt dem Coach, er solle das heutige Training auf die Uhr schicken. Die Antwort kommt, die Garmin synchronisiert, die Einheit ist da, Start, und die Uhr führt durch die Intervalle.

*Warum:* Zeigt in 20 Sekunden, was ein Chatbot nicht kann: handeln statt nur antworten. Die Haken-Formel «kaltes Öffnen mitten in der Handlung» passt genau.

| | |
|---|---|
| Besetzung | Fynn, eine Kamera-Person |
| Ort | Haustür oder Bank am Feldweg, dann die Strecke von D1. |
| Licht | Bewölkt. |
| Kleidung | Grundgarderobe. |
| Requisiten | Telegram oder WhatsApp mit Sniixx; Garmin, mit Garmin Connect verbunden (vorher prüfen, dass die Verbindung nicht abgelaufen ist); eine Intervall-Einheit im Plan |
| Musik | Ruhig bis zum Start, dann treibend, 128 BPM; jeder Schrittwechsel der Uhr auf einen Schlag. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=beweis-la-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.5 | Detail über die Schulter: der Chat | 1×, 30 cm | Fynn tippt: «Kannst du mir das Training von heute auf die Uhr schicken?» | Tippen | Haken (A oder B); Absender klein oben links (bis 3.0 s) |
| 2 | 2.5–5.5 | Bildschirm: die Antwort des Coachs (echt) | Bildschirmaufnahme | die Antwort kommt | Nachrichtenton | Markierung der Zeile |
| 3 | 5.5–8.0 | Detail: Garmin | 1× | Synchronisieren, die Einheit erscheint im Menü «Trainings» | Vibration | «{{Name der Einheit}}» |
| 4 | 8.0–10.0 | Detail: Garmin | 1× | Start, der erste Schritt «Einlaufen» erscheint | Piep, die Musik setzt ein |  |
| 5 | 10.0–16.0 | Drei Shots vom Intervall | Boden 0.5×, Totale 2×, Detail Uhr 1× | die Uhr piept beim Wechsel, Fynn zieht an, rote Socken | Piep auf dem Schlag |  |
| 6 | 16.0–18.5 | Nah nach dem Intervall | 0.5× | ausser Atem, grinst in die Kamera | Fynn: «Ich muss nur laufen.» | Untertitel, dann «Strukturiert auf deine Uhr.» |
| 7 | 18.5–19.7 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Ich schreib meinem Coach.» (Runde 1) · B «In 20 Sekunden auf der Garmin»

**Regie**

- Was der Coach antwortet, filmen wir so, wie es kommt. Liegt die Einheit schon auf der Uhr (automatisch geschickt), sagt er das, und genau das zeigen wir.
- Wartezeit beim Synchronisieren herausschneiden, nicht beschleunigen. Haken B nur, wenn es vom Tippen bis zur Einheit auf der Uhr wirklich unter 20 s dauert.
- Nur Garmin: Andere Uhren bekommen die Einheit über Intervals.icu oder als Datei, das wäre ein anderes Video.

**Beschriftung**

```text
Ein Satz im Chat, und die Einheit ist auf der Uhr.

Sniixx schickt jede Einheit als strukturiertes Training auf deine Garmin, mit Schritten und Zielen. Die Uhr piept bei jedem Wechsel, du läufst einfach.

14 Tage kostenlos testen, Link in der Bio.

#garmin #laufen #intervalltraining #trainingsplan #lauftraining
```

**Titelbild:** Shot 3, die Einheit auf der Garmin; darüber der Haken.

**Achtung:** Bildschirm: Nicht-stören an, keine fremden Mitteilungen.

<a id="beweis-la-2"></a>

### BEWEIS-LA-2 «Fünf Zonen»

**Beweis · Laufen · 24.7 s · Drehtag D1 · Runde 1**

Dieselbe Strecke, dieselbe Einstellung, fünfmal gelaufen: Zone 1 bis Zone 5, jede mit Fynns echter Pace und seinem Pulsbereich aus Sniixx. Zum Schluss: woher die Zonen kommen.

*Warum:* Die «Pace-Leiter» (dieselbe Person in verschiedenen Tempi) kam auf 4.8 Mio. Aufrufe. Lehrreich, wird gespeichert, und es zeigt eine echte Stärke: Zonen aus deinen eigenen Schwellen statt aus einer Formel.

| | |
|---|---|
| Besetzung | Fynn, eine Kamera-Person |
| Ort | Ein gerader, flacher Wegabschnitt von 40 m, quer zur Kamera. |
| Licht | Bewölkt, gleichmässig (alle fünf Läufe im selben Licht). |
| Kleidung | Grundgarderobe, in allen fünf Läufen gleich. |
| Requisiten | Garmin; Stativ (bleibt für alle Läufe am selben Ort); deine Zonen aus Sniixx (Pace und Puls) |
| Musik | Pro Zone eine Stufe schneller: 80, 95, 110, 125, 140 BPM, oder ein Stück, das sich steigert. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=beweis-la-2 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.5 | Halbtotale von der Seite (immer dieselbe) | Stativ, 2×, Hüfthöhe | läuft in Zone 1 durchs Bild | Fynn: «So sehen meine fünf Zonen aus.» | Haken (A oder B); «Zone 1 · {{Pace}} · {{Puls}}»; Absender klein oben links (bis 3.0 s) |
| 2 | 2.5–4.0 | Nah: Gesicht in Zone 1 | Mitlaufen, 1× | entspannt | Atem ruhig | «Zone 1» |
| 3 | 4.0–6.5 | Halbtotale, gleiche Einstellung | Stativ | Zone 2 | Musik eine Stufe höher | «Zone 2 · {{Pace}} · {{Puls}}» |
| 4 | 6.5–8.0 | Nah: Zone 2 | Mitlaufen, 1× | noch locker | Atem | «Zone 2» |
| 5 | 8.0–10.5 | Halbtotale, gleiche Einstellung | Stativ | Zone 3 | Musik höher | «Zone 3 · {{Pace}} · {{Puls}}» |
| 6 | 10.5–12.0 | Nah: Zone 3 | Mitlaufen, 1× | konzentriert | Atem schneller | «Zone 3» |
| 7 | 12.0–14.5 | Halbtotale, gleiche Einstellung | Stativ | Zone 4 | Musik höher | «Zone 4 · {{Pace}} · {{Puls}}» |
| 8 | 14.5–16.0 | Nah: Zone 4 | Velo-Fahrt, 1× | hart | Atem laut | «Zone 4» |
| 9 | 16.0–18.5 | Halbtotale, gleiche Einstellung | Stativ | Zone 5 | Musik am höchsten | «Zone 5 · {{Pace}} · {{Puls}}» |
| 10 | 18.5–20.0 | Nah: Zone 5, danach Hände auf den Knien | 0.5× | am Anschlag, dann lacht er | Keuchen, Lachen | «Zone 5» |
| 11 | 20.0–23.5 | Bildschirm: die Zonen in Sniixx | Bildschirmaufnahme | die fünf Bereiche | Fynn: «Die rechnet Sniixx aus meinen eigenen Schwellen, nicht aus einer Formel.» | «Deine Zonen kommen aus deinen Schwellen.» |
| 12 | 23.5–24.7 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Meine 5 Zonen, gleiche Strecke» (Runde 1) · B «So sieht Zone 2 wirklich aus»

**Regie**

- Pace und Puls im Bild sind deine echten Bereiche aus Sniixx. Was die Uhr beim Lauf anzeigt, muss im Bereich liegen, sonst neu laufen.
- Erst 15 Minuten einlaufen. Zone 5 nur für die 40 m, danach zwei Minuten Pause. Zone 4 und 5 am Ende des Drehtags.
- Zwischen den Läufen nicht umziehen und nichts am Stativ ändern: Der Unterschied soll nur im Laufen liegen.

**Beschriftung**

```text
Meine fünf Zonen, gleiche Strecke. Speicher dir das.

Bei Sniixx kommen deine Zonen aus deinen eigenen Schwellen, gemessen mit einem Feldtest, der alle paar Wochen im Plan steht, und nicht aus einer Faustformel.

14 Tage kostenlos testen, Link in der Bio.

#laufen #pulszonen #zone2 #lauftraining #trainingsplan
```

**Titelbild:** Fünf Standbilder übereinander, je mit Zone und Pace; darüber der Haken.

**Achtung:** Zone 5 nur gesund und eingelaufen; bei Schmerzen abbrechen.

<a id="beweis-hy-1"></a>

### BEWEIS-HY-1 «Hybrid-Woche»

**Beweis · Hybrid · 22.0 s · Drehtag W + D3 · Runde 1**

Eine Woche Laufen und Kraft im geteilten Bild: oben die Tageskarte aus /plan, unten dieselbe Einheit im echten Training. Sieben Tage in 20 Sekunden.

*Warum:* «Meine Hybrid-Woche» mit dem Plan im Bild gehört zu den stärksten Hybrid-Formaten, und Bildschirmaufnahmen sind das häufigste Format in den Anzeigen von Trainings-Apps. Oben Plan, unten Wirklichkeit: Der Beweis steckt im Bild.

| | |
|---|---|
| Besetzung | Fynn; die Clips meist mit Stativ allein |
| Ort | Box, Feldweg, Zuhause (Ruhetag). |
| Licht | wie es kommt. |
| Kleidung | Training: Grundgarderobe oder Gym-Variante mit roten Socken. |
| Requisiten | /plan der echten Woche; Stativ |
| Musik | Treibender Beat, 115 BPM, ein Tag pro zwei Takte. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=beweis-hy-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.0 | Geteilt: oben /plan mit der Woche, unten Fynn nah | unten 1×, Stativ | Fynn sagt den Satz | Fynn: «Meine Hybrid-Woche.» | Haken (A oder B); Absender klein oben links (bis 3.0 s); Untertitel |
| 2 | 2.0–4.3 | MO: oben die Tageskarte, unten die Einheit | unten Halbtotale 1× | {{Einheit Montag}} | Musik | «MO» |
| 3 | 4.3–6.6 | DI: oben die Tageskarte, unten die Einheit | unten Boden 0.5× | {{Einheit Dienstag}} | Musik | «DI» |
| 4 | 6.6–8.9 | MI: oben die Tageskarte, unten die Einheit | unten Halbtotale 1× | {{Einheit Mittwoch}} | Musik | «MI» |
| 5 | 8.9–11.2 | DO: oben die Tageskarte, unten die Einheit | unten Nah 1× | {{Einheit Donnerstag}} | Musik | «DO» |
| 6 | 11.2–13.5 | FR: oben die Tageskarte, unten die Einheit | unten Totale 2× | {{Einheit Freitag}} | Musik | «FR» |
| 7 | 13.5–15.8 | SA: oben die Tageskarte, unten die Einheit | unten 0.5× | {{Einheit Samstag}} | Musik | «SA» |
| 8 | 15.8–18.0 | SO: oben die Tageskarte, unten die Einheit | unten Totale 2× | {{Einheit Sonntag}} | Musik | «SO» |
| 9 | 18.0–20.8 | Nah, ganzes Bild | 0.5× | grinst in die Kamera | Fynn: «Laufen und Kraft in einem Plan.» | Untertitel |
| 10 | 20.8–22.0 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Laufen und Kraft: meine Woche» (Runde 1) · B «So sieht eine Hybrid-Woche aus»

**Regie**

- Oben steht genau die Einheit, die unten läuft: dieselbe Woche, dieselben Tage. Ruhetag zeigt einen echten Ruhetag (Sofa, Spaziergang).
- Für die Tageskarten /plan auf dem Handy aufnehmen und jeden Tag einzeln antippen.

**Beschriftung**

```text
Oben der Plan, unten die Woche.

Sniixx plant Laufen und Kraft in einem Plan, zwei Wochen voraus, mit Übungen, Sätzen und Wiederholungen, und rechnet jeden Tag nach.

14 Tage kostenlos testen, Link in der Bio.

#hybridtraining #krafttraining #laufen #hyrox #trainingsplan
```

**Titelbild:** Der geteilte Bildschirm vom Montag; darüber der Haken.

<a id="beweis-ms-1"></a>

### BEWEIS-MS-1 «Spielplan»

**Beweis · Multisport · 19.7 s · Drehtag B + D4 · Runde 2**

Fynn verbindet den Kalender seines Vereins und stuft ihn als Wettkampfkalender ein. Auf /plan stehen danach alle Spiele als Wettkämpfe, und die Woche plant sich darum.

*Warum:* Für Fussballerinnen und Fussballer der klarste Grund für Sniixx: jedes Spiel automatisch im Plan, mit Verschiebung und Absage. Das zeigt kein anderer Film.

| | |
|---|---|
| Besetzung | Fynn |
| Ort | Zuhause (Bildschirm), dann Fussballplatz (D4). |
| Licht | wie D4. |
| Kleidung | Zuhause: Hoodie. Platz: Ecru-Trainingsshirt, rote Stutzen. |
| Requisiten | die Abo-Adresse des Vereinskalenders (Kalender zum Abonnieren, z. B. aus der Vereins-App); /verbindungen; /plan |
| Musik | Ruhig, ein Klick bei jedem Schritt, dann treibend beim Spiel. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=beweis-ms-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–2.0 | Nah: Fynn hält das Handy in die Kamera | 1× | zeigt auf den Bildschirm | Fynn: «Schau, jedes Spiel automatisch im Plan.» | Haken (A oder B); Absender klein oben links (bis 3.0 s); Untertitel |
| 2 | 2.0–8.0 | Bildschirm: /verbindungen, Kalender, Abo-Adresse einfügen, «Wettkampfkalender» | Bildschirmaufnahme (Zeitraffer angeschrieben, wenn schneller) | die echten Schritte | Klicks | «Zeitraffer» nur wenn schneller |
| 3 | 8.0–12.0 | Bildschirm: /plan mit den Spielen als Wettkämpfe | Bildschirmaufnahme | scrollt durch die nächsten Wochen | Musik | Markierung der Spiele |
| 4 | 12.0–16.0 | Zwei Shots vom Match | 0.5× und 1× | Ball, Zweikampf | Musik |  |
| 5 | 16.0–18.5 | Nah am Spielfeldrand | 0.5× | spricht in die Kamera | Fynn: «Wird ein Spiel verschoben, zieht der Plan mit.» | Untertitel |
| 6 | 18.5–19.7 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Jedes Spiel automatisch im Plan» (Runde 1) · B «Dein Trainingsplan kennt deinen Spielplan»

**Regie**

- Nur drehen, wenn dein Verein einen Kalender zum Abonnieren hat. Sonst fällt das Video weg.
- Vereinsname, Gegner und Orte im Kalender im Schnitt abdecken, wenn der Verein nicht einverstanden ist.

**Beschriftung**

```text
Den Kalender des Vereins verbinden, fertig: Jedes Spiel steht im Plan.

Sniixx stuft einen Vereinskalender als Wettkampfkalender ein. Dann ist jedes Spiel ein Wettkampf, mit Absage und Verschiebung, und die Woche wird darum herum geplant.

14 Tage kostenlos testen, Link in der Bio.

#fussball #trainingsplan #fussballtraining #verein #schweiz
```

**Titelbild:** Shot 3, /plan mit den markierten Spielen; darüber der Haken.

<a id="manifest-ms-1"></a>

### MANIFEST-MS-1 «Wollen, müssen, wissen»

**Manifest · Multisport · 16.2 s · Drehtag S + D1 + D2 + D3 + D4 + W · Runde 1**

Die Vorlage mit unserem Gedanken: Motivation heisst «ich will», Disziplin heisst «ich trainiere, auch wenn ich nicht will», und ein Plan heisst «ich weiss, was heute zählt». Dazu Velo, Laufband, Kreide, Regen, Schreibtisch und Flutlicht.

*Warum:* So nah an der Vorlage wie es geht, mit einer Pointe, die nur wir haben: nicht Besessenheit, sondern Wissen, was heute dran ist. Sprache und Musik zusammen halten laut Meta und Emplifi am besten.

| | |
|---|---|
| Besetzung | Fynn (Stimme und Bild), eine Kamera-Person |
| Ort | Seeufer oder Reussufer in der blauen Stunde, Strassenrand mit Velo im Abendlicht, dunkles Gym mit Laufband, Strasse im Regen, Schreibtisch mit Lampe, Kunstrasen im Flutlicht, ein Feld. |
| Licht | Dämmerung, Dunkelheit, Neon. Nichts bei Mittagslicht. Im Schnitt dunkel und kühl gegradet, die Shots 5 und 16 schwarzweiss. |
| Kleidung | Dunkel statt hell: schwarzes oder anthrazitfarbenes T-Shirt oder Langarm, schwarze Shorts oder Tights, Socken in Signalrot (sie leuchten im Dunkeln), dazu eine Kappe in Ecru als heller Punkt wie die weisse Kappe der Vorlage. Im Alltag: schwarzer Hoodie oder Langarm in Ecru, Kopfhörer. |
| Requisiten | Funkmikrofon oder Handy für die Stimme; Velo, Trinkflasche; Stirnlampe; Kreide; Handy mit /plan (echt); Ball |
| Musik | Dunkler, ruhiger Beat, 75 BPM, tiefer Bass, ab 13.5 s ein Anstieg bis zur Endkarte. Die Stimme liegt 6 bis 8 dB über der Musik. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=manifest-ms-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–1.3 | Nah von hinten: Fynn am Ufer in der blauen Stunde | Schulterhöhe, 1×, Stativ | rückt die Kappe zurecht, der Atem dampft | Stimme: «Zwischen Motivation,» | klein «Zwischen», GROSS «MOTIVATION»; Absender klein oben links (bis 3.0 s) |
| 2 | 1.3–2.5 | Totale von der Seite: Velo am Strassenrand, Abendlicht | Stativ, 2× | trinkt aus der Flasche | «Disziplin» | GROSS «DISZIPLIN» |
| 3 | 2.5–4.2 | Halbnah: dunkles Gym, Fynn auf dem Laufband, Neonröhren | 1×, leicht von unten | läuft gleichmässig | «und einem Plan gibt es einen Unterschied.» | klein «und einem», GROSS «PLAN», klein «gibt es einen Unterschied.» |
| 4 | 4.2–4.7 | Detail: Hand drückt Start an der Garmin | 1× | Klick | Pause, nur Musik |  |
| 5 | 4.7–5.8 | Nah schwarzweiss: Gesicht im Profil, Schweiss | 2× | atmet aus | «Motivation heisst:» | GROSS «MOTIVATION», klein «heisst:» |
| 6 | 5.8–7.3 | Halbtotale von vorne: Schotterweg, Fynn läuft auf die Kamera zu | Kamera-Person läuft voraus, 0.5× über die Schulter | rote Socken, ruhiger Blick | «Ich will heute trainieren.» | klein gestreut «Ich», «will», «heute», «trainieren.» |
| 7 | 7.3–7.7 | Detail: Handy-Wecker leuchtet im dunklen Zimmer | 1×, Stativ | die Hand stellt ihn ab | Pause |  |
| 8 | 7.7–8.8 | Halbnah von unten: Gym, Kreide, Fynn vor der Langhantel | 0.5× | klatscht die Kreide ab | «Disziplin heisst:» | GROSS «DISZIPLIN», klein «heisst:» |
| 9 | 8.8–11.0 | Halbtotale: Strasse im Regen unter einer Laterne | Stativ, 2× | läuft mit Stirnlampe durchs Licht | «Ich trainiere, auch wenn ich nicht will.» | klein gestreut «Ich trainiere,», «auch», «wenn», «ich», «nicht», «will.» |
| 10 | 11.0–11.4 | Detail: Handy mit /plan, heute (echt) | 1× | der Daumen tippt auf die Einheit | Pause |  |
| 11 | 11.4–12.4 | Halbtotale von oben: Schreibtisch am Abend, Lampe, Kopfhörer, Hefte | Stativ, 1× | lernt, das Handy mit dem Plan liegt daneben | «Und ein Plan heisst:» | klein «Und ein», GROSS «PLAN», klein «heisst:» |
| 12 | 12.4–12.9 | Nah von unten: Gym | 0.5× | schaut hoch | «Ich» | GROSS «ICH» |
| 13 | 12.9–13.3 | Halbnah: Schlitten in der dunklen Box | 0.5×, Boden | schiebt an | «weiss,» | GROSS «WEISS,» |
| 14 | 13.3–13.6 | Detail: Garmin | 1× | Start | «was» | GROSS «WAS» |
| 15 | 13.6–14.0 | Nah im Flutlicht: Ball am Fuss | 0.5× | Schuss | «heute» | GROSS «HEUTE» |
| 16 | 14.0–15.0 | Totale schwarzweiss: läuft von der Seite vor einem Feld durchs Bild | Stativ, 3× | läuft hinaus | «zählt.» und der Anstieg der Musik | GROSS «ZÄHLT.» |
| 17 | 15.0–16.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Zwischen Motivation, Disziplin und einem Plan» (Runde 1) · B «Motivation ist nicht das Problem.» · C «Was dich trainieren lässt»

**Stimme (Hochdeutsch, ruhig):**

> Zwischen Motivation, Disziplin und einem Plan gibt es einen Unterschied.
> Motivation heisst: Ich will heute trainieren.
> Disziplin heisst: Ich trainiere, auch wenn ich nicht will.
> Und ein Plan heisst: Ich weiss, was heute zählt.

**Grosse Wörter:** «MOTIVATION» · «DISZIPLIN» · «PLAN» · «ICH» · «WEISS,» · «WAS» · «HEUTE» · «ZÄHLT.»

**Regie**

- Zuerst die Stimme aufnehmen (Drehtag S), dann drehen. Die Bilder werden auf die Stimme geschnitten.
- Hochdeutsch, ruhig, wie ein Satz an dich selbst. Nach jedem Satz eine halbe Sekunde Pause. Drei Durchgänge, ich nehme den besten.
- Die kurzen Shots am Schluss (12 bis 15) sind je eine halbe Sekunde: jeden 3 s lang drehen, der Schnitt nimmt die beste halbe Sekunde.
- Kein freier Oberkörper in Nahaufnahme. Ein dunkles T-Shirt sieht im Neonlicht genauso stark aus.

**Beschriftung**

```text
Motivation heisst: Ich will. Disziplin heisst: Ich mache es trotzdem. Ein Plan heisst: Ich weiss, was heute zählt.

Meinen Plan schreibt Sniixx, zwei Wochen voraus, um Schule, Matchli und Velo herum, und jeden Tag nachgerechnet.

Schick das der Person, mit der du trainierst. Link in der Bio.

#disziplin #motivation #multisport #trainingsplan #hybridtraining
```

**Titelbild:** Shot 3, das Laufband im Neonlicht; darüber gross «PLAN».

**Achtung:** Die Strasse im Regen nur ohne Verkehr, Stirnlampe an.

<a id="manifest-la-1"></a>

### MANIFEST-LA-1 «Niemand sieht's»

**Manifest · Laufen · 15.4 s · Drehtag S + D2 + D1 + D6 · Runde 1**

Die Läufe, die niemand sieht: der Wecker um sechs, die Kilometer im Regen, die lockeren Tage, an denen du schneller könntest. Und am Renntag sieht man alles.

*Warum:* Spricht jede Läuferin an, die im Dunkeln trainiert, und macht den lockeren Lauf zur Tugend. Genau das plant Sniixx: viel ruhig, wenig hart.

| | |
|---|---|
| Besetzung | Fynn (Stimme und Bild), eine Kamera-Person, für Shot 8 eine Person vom Lauftreff |
| Ort | Dunkles Zimmer, Haustür, Strasse mit Laternen im Regen, grauer Feldweg, Startgelände eines Volkslaufs (z. B. Chlauslauf am 5.12.). |
| Licht | Nacht und Morgendämmerung, dann grauer Tag, das Rennen bei Tageslicht. Shot 13 schwarzweiss. |
| Kleidung | Dunkel statt hell: schwarzes oder anthrazitfarbenes T-Shirt oder Langarm, schwarze Shorts oder Tights, Socken in Signalrot (sie leuchten im Dunkeln), dazu eine Kappe in Ecru als heller Punkt wie die weisse Kappe der Vorlage. Im Alltag: schwarzer Hoodie oder Langarm in Ecru, Kopfhörer. |
| Requisiten | Stirnlampe; Startnummer und Sicherheitsnadeln (am Renntag die echte); Garmin; Funkmikrofon für die Stimme |
| Musik | Wie MANIFEST-MS-1, mit Regen als Geräusch in den Shots 3 bis 5. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=manifest-la-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–1.6 | Detail: Handy-Wecker leuchtet im dunklen Zimmer, 05:58 | Stativ, 1× | die Hand greift danach | Stimme: «Niemand sieht den Wecker um» | GROSS «NIEMAND», klein «sieht den Wecker um»; Absender klein oben links (bis 3.0 s) |
| 2 | 1.6–3.0 | Nah: Fynn auf der Bettkante | 1×, von der Seite | die Stirnlampe klickt an, Licht im Gesicht | «sechs.» | GROSS «SECHS.» |
| 3 | 3.0–3.6 | Halbnah: die Haustür geht auf, draussen Regen | Stativ von aussen | tritt hinaus | Pause, Regen |  |
| 4 | 3.6–4.6 | Halbtotale: Strasse im Regen, Laterne | Stativ, 2× | läuft durchs Licht | «Niemand sieht die Kilometer im» | GROSS «NIEMAND», klein «sieht die Kilometer im» |
| 5 | 4.6–5.6 | Boden: Schuh platscht in die Pfütze, 120 fps | 0.5× | rote Socke, Spritzer | «Regen.» | GROSS «REGEN.» |
| 6 | 5.6–6.0 | Detail: Garmin zeigt Puls und Zone (echt) | 1× | ein Blick aufs Handgelenk | Pause |  |
| 7 | 6.0–7.0 | Halbtotale: grauer Feldweg | Stativ, 2× | läuft locker | «Niemand sieht die Tage,» | GROSS «NIEMAND», klein «sieht die Tage,» |
| 8 | 7.0–8.6 | Halbtotale von der Seite | Stativ, 2× | eine Person vom Lauftreff überholt, Fynn bleibt ruhig im Tempo | «an denen du locker läufst,» | klein «an denen du», GROSS «LOCKER», klein «läufst,» |
| 9 | 8.6–10.2 | Nah: Gesicht, ruhiger Atem, Blick nach vorne | mitlaufend, 1× | lässt den anderen ziehen | «obwohl du schneller könntest.» | klein gestreut «obwohl», «du», «schneller», «könntest.» |
| 10 | 10.2–10.8 | Detail: Hände stecken die Startnummer an | 1× | Sicherheitsnadel | Pause, Stimmen des Startgeländes |  |
| 11 | 10.8–11.8 | Halbnah: Startgelände, Fynn mit Startnummer zwischen anderen | 1× | hüpft auf der Stelle | «Aber am Renntag» | klein «Aber am», GROSS «RENNTAG» |
| 12 | 11.8–12.6 | Totale: das Feld läuft los | Stativ erhöht, 0.5× | Start | «sieht man» | klein «sieht man» |
| 13 | 12.6–14.2 | Halbtotale schwarzweiss: Fynn auf der Strecke, zieht an anderen vorbei | Stativ am Rand, 2× | kraftvoll, aber locker im Gesicht | «alles.» und der Anstieg der Musik | GROSS «ALLES.» |
| 14 | 14.2–15.4 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Niemand sieht den Wecker um sechs.» (Runde 1) · B «Die Läufe, die niemand sieht»

**Stimme (Hochdeutsch, ruhig):**

> Niemand sieht den Wecker um sechs.
> Niemand sieht die Kilometer im Regen.
> Niemand sieht die Tage, an denen du locker läufst, obwohl du schneller könntest.
> Aber am Renntag sieht man alles.

**Grosse Wörter:** «NIEMAND» · «SECHS.» · «REGEN.» · «LOCKER» · «RENNTAG» · «ALLES.»

**Regie**

- Die Renntag-Shots (10 bis 13) am Chlauslauf oder einem anderen Volkslauf drehen. Fremde Läufer nur von hinten oder klein, erkennbare Personen nur mit Einwilligung.
- Shot 8: Der Überholende läuft wirklich schneller, Fynn wirklich locker. Nicht spielen, was der Puls nicht hergibt.
- Shot 5 die Pfütze nur bei über 3 °C, sonst ein Schuh auf nassem Asphalt.

**Beschriftung**

```text
Niemand sieht den Wecker um sechs. Niemand sieht die lockeren Tage. Am Renntag sieht man alles.

Sniixx plant viele ruhige Läufe und wenige harte, so wie es dein Ziel braucht, und schickt jede Einheit auf deine Garmin.

14 Tage kostenlos testen, Link in der Bio.

#laufen #lauftraining #laufenimwinter #trainingsplan #disziplin
```

**Titelbild:** Shot 2, Gesicht im Licht der Stirnlampe; darüber gross «SECHS.»

**Achtung:** Strasse im Dunkeln nur ohne Verkehr, mit Licht und Reflektoren.

<a id="manifest-hy-1"></a>

### MANIFEST-HY-1 «Klüger»

**Manifest · Hybrid · 14.5 s · Drehtag S + D3 + W · Runde 1**

Jeden Tag hart trainieren kann jeder. Das Problem ist der Tag danach. Stark wird, wer weiss, wann hart dran ist, und wann nicht. Dunkle Box, Kreide, Schlitten, dann der steife Morgen, der Technik-Tag und der harte Tag mit voller Kraft.

*Warum:* Hybrid-Athleten trainieren oft zu hart. Der Satz dreht das übliche Disziplin-Pathos um und endet bei einer echten Regel des Hyrox-Plans: höchstens zwei harte Tage pro Woche.

| | |
|---|---|
| Besetzung | Fynn (Stimme und Bild), eine Kamera-Person |
| Ort | Dunkle Box mit Schlitten und Wall-Ball-Ziel, Treppenhaus, Schlafzimmer, Feldweg im Nebel. |
| Licht | Neon in der Box, sonst Dämmerung. Shots 2 und 11 schwarzweiss. |
| Kleidung | Dunkel statt hell: schwarzes oder anthrazitfarbenes T-Shirt oder Langarm, schwarze Shorts oder Tights, Socken in Signalrot (sie leuchten im Dunkeln), dazu eine Kappe in Ecru als heller Punkt wie die weisse Kappe der Vorlage. Im Alltag: schwarzer Hoodie oder Langarm in Ecru, Kopfhörer. |
| Requisiten | Schlitten; Wall Ball; Kreide; Handy mit /plan (echt); Garmin; Funkmikrofon für die Stimme |
| Musik | Wie MANIFEST-MS-1, beim harten Tag (Shot 10) ein Schlag mehr. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=manifest-hy-1 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–1.2 | Halbnah von unten: Schlitten in der dunklen Box, Neon | 0.5×, Boden | schiebt an | Stimme: «Jeden Tag hart» | klein «Jeden Tag», GROSS «HART»; Absender klein oben links (bis 3.0 s) |
| 2 | 1.2–2.4 | Von oben, schwarzweiss: Wall Ball | Leiter, 1× | der Ball fliegt ans Ziel | «trainieren kann jeder.» | klein «trainieren kann», GROSS «JEDER.» |
| 3 | 2.4–2.9 | Detail: Kreidewolke, 120 fps | 1× | Hände klatschen | Pause |  |
| 4 | 2.9–4.4 | Halbtotale: Treppenhaus am Morgen | 1×, von unten | steigt steif die Treppe hinunter, hält sich am Geländer, verzieht das Gesicht (mit einem Augenzwinkern) | «Das Problem ist der Tag danach.» | klein «Das Problem ist der Tag», GROSS «DANACH.» |
| 5 | 4.4–5.6 | Halbnah: Bettkante im dunklen Zimmer | 1× | massiert die Oberschenkel | «Und der Tag danach.» | klein «Und der Tag», GROSS «DANACH.» |
| 6 | 5.6–6.1 | Detail: Handy mit /plan: heute Technik oder locker (echt) | 1× | der Daumen tippt | Pause |  |
| 7 | 6.1–7.3 | Halbtotale: lockerer Lauf im Nebel | Stativ, 2× | läuft ruhig | «Stark wird,» | GROSS «STARK», klein «wird,» |
| 8 | 7.3–8.6 | Halbnah: Technik am Wall Ball, leichter Ball | 1× | konzentriert, sauber | «wer weiss, wann hart dran ist.» | klein «wer», GROSS «WEISS,», klein «wann hart dran ist.» |
| 9 | 8.6–9.4 | Detail: Garmin, Start der harten Einheit | 1× | Klick | Pause |  |
| 10 | 9.4–10.6 | Halbtotale: der harte Tag | 0.5× am Boden vor dem Schlitten | schiebt mit voller Kraft, Schrei | «Und wann» | klein «Und wann» |
| 11 | 10.6–11.8 | Totale schwarzweiss von oben: liegt auf der Matte, Arme ausgebreitet | Leiter, 1× | atmet, lacht | «nicht.» | GROSS «NICHT.» |
| 12 | 11.8–13.3 | dasselbe Bild |  | liegt still | der Anstieg der Musik, dann Stille | «Höchstens zwei harte Tage pro Woche.» (klein, Mitte) |
| 13 | 13.3–14.5 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Jeden Tag hart trainieren kann jeder.» (Runde 1) · B «Härter ist nicht immer besser.»

**Stimme (Hochdeutsch, ruhig):**

> Jeden Tag hart trainieren kann jeder.
> Das Problem ist der Tag danach.
> Und der Tag danach.
> Stark wird, wer weiss, wann hart dran ist.
> Und wann nicht.

**Grosse Wörter:** «HART» · «JEDER.» · «DANACH.» · «STARK» · «WEISS,» · «NICHT.»

**Regie**

- Die Treppe (Shot 4) mit einem Augenzwinkern spielen: ein bisschen steif, nicht leidend.
- Der Satz am Schluss stimmt für einen Hyrox-Plan. Steht bei dir kein Hyrox-Ziel im Plan, dreht die Person, die eines hat (wie bei ALLTAG-HY-1).
- Shots 6 und 9: echte Bildschirme und die echte Einheit des Tages.

**Beschriftung**

```text
Jeden Tag hart trainieren kann jeder. Stark wird, wer weiss, wann hart dran ist. Und wann nicht.

Im Hyrox-Plan von Sniixx stehen höchstens zwei harte Tage pro Woche, dazwischen Technik oder locker, damit der harte Tag wirklich hart sein kann.

Schick das der Person, die nie einen Ruhetag nimmt. Link in der Bio.

#hyrox #hybridtraining #krafttraining #trainingsplan #erholung
```

**Titelbild:** Shot 11, auf der Matte von oben; darüber gross «NICHT.»

**Achtung:** Box nur mit Erlaubnis, keine fremden Gäste im Bild.

<a id="manifest-ms-2"></a>

### MANIFEST-MS-2 «Zwischen allem»

**Manifest · Multisport · 12.2 s · Drehtag S + W · Runde 2**

Ein Tag in fünf Wörtern: Schule bis vier, Training bis sieben, Lernen bis zehn, Schlafen bis sechs, und morgen wieder. Den Plan dafür macht Fynn nicht mehr selbst.

*Warum:* Das stärkste Multisport-Format der Recherche (Training neben dem 9-to-5) im Manifest-Stil. Für Erwachsene dasselbe mit «Arbeit bis fünf» (Runde 2, z. B. mit Erich).

| | |
|---|---|
| Besetzung | Fynn (Stimme und Bild), meist allein mit Stativ |
| Ort | Schulhaus von aussen, Training (Gym, Flutlicht oder Feldweg), Schreibtisch, Bett, Haustür, Feld. |
| Licht | Später Nachmittag bis früher Morgen, dunkel gegradet. Shot 9 schwarzweiss. |
| Kleidung | Alltag: schwarzer Hoodie, Rucksack. Training: wie die anderen Manifest-Videos, Socken in Signalrot. |
| Requisiten | Rucksack; Schreibtischlampe, Hefte; Handy-Wecker; Handy mit /plan (echt); Funkmikrofon für die Stimme |
| Musik | Wie MANIFEST-MS-1, jeder Zeitblock auf einem Schlag. |
| Ziel-Adresse (Anzeige) | https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=manifest-ms-2 |

| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |
|---|---|---|---|---|---|---|
| 1 | 0.0–1.2 | Halbtotale: Fynn kommt mit Rucksack aus dem Schulhaus | Stativ, 1× | geht auf die Kamera zu | Stimme: «Schule bis vier.» | GROSS «SCHULE», klein «bis vier.»; Absender klein oben links (bis 3.0 s) |
| 2 | 1.2–2.4 | Halbnah: Training (Flutlicht, Gym oder Feldweg, was an dem Tag im Plan steht) | 1× | volle Bewegung | «Training bis sieben.» | GROSS «TRAINING», klein «bis sieben.» |
| 3 | 2.4–3.6 | Halbtotale von oben: Schreibtisch, Lampe, Hefte, Kopfhörer | Stativ, 1× | lernt | «Lernen bis zehn.» | GROSS «LERNEN», klein «bis zehn.» |
| 4 | 3.6–4.8 | Nah: Bett im Dunkeln | Stativ, 1× | legt das Handy weg, Licht aus | «Schlafen bis sechs.» | GROSS «SCHLAFEN», klein «bis sechs.» |
| 5 | 4.8–6.0 | Detail: Handy-Wecker 06:00 | 1× | die Hand stellt ihn ab | «Und morgen wieder.» | klein «Und», GROSS «MORGEN», klein «wieder.» |
| 6 | 6.0–6.5 | Halbnah: Haustür, kalter Morgen | Stativ von aussen | tritt hinaus | Pause |  |
| 7 | 6.5–8.0 | Detail: Handy mit /plan, heute (echt) | über die Schulter, 1× | der Daumen tippt auf die Einheit des Tages | «Den Plan dafür» | klein «Den», GROSS «PLAN», klein «dafür» |
| 8 | 8.0–9.6 | Halbtotale: läuft im Morgengrauen los | Stativ, 2× | rote Socken, Atem | «mache ich nicht mehr selbst.» | klein «mache ich nicht mehr», GROSS «SELBST.» |
| 9 | 9.6–11.0 | Totale schwarzweiss: läuft durchs Feld | Stativ, 3× | läuft hinaus | der Anstieg der Musik | «Dein Coach denkt voraus.» (klein, Mitte) |
| 10 | 11.0–12.2 | Endkarte | keine Kamera: im Schnitt | Signalrot über das ganze Bild, Zeichen und Wortmarke weiss in der Mitte | die zwei Glocken | «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige) |

**Haken:** A «Schule bis vier. Training bis sieben.» (Runde 1) · B «Arbeit bis fünf. Training bis sieben.»

**Stimme (Hochdeutsch, ruhig):**

> Schule bis vier.
> Training bis sieben.
> Lernen bis zehn.
> Schlafen bis sechs.
> Und morgen wieder.
> Den Plan dafür mache ich nicht mehr selbst.

**Grosse Wörter:** «SCHULE» · «TRAINING» · «LERNEN» · «SCHLAFEN» · «MORGEN» · «PLAN» · «SELBST.»

**Regie**

- Die Zeiten sind deine echten. Ist die Schule um halb vier fertig, heisst es «Schule bis halb vier».
- Haken B ist dasselbe Video mit einer Person mit Vollzeitjob (Runde 2), Text: «Arbeit bis fünf. Training bis sieben. Familie bis zehn. Schlafen bis sechs. Und morgen wieder.»
- Shot 2 zeigt das Training, das an diesem Tag wirklich im Plan steht.

**Beschriftung**

```text
Schule bis vier. Training bis sieben. Lernen bis zehn. Schlafen bis sechs. Und morgen wieder.

Den Plan dafür schreibt Sniixx: zwei Wochen voraus, in die freien Fenster deiner Woche, und neu, wenn etwas dazukommt.

Schick das der Person, die auch alles unter einen Hut bringen muss. Link in der Bio.

#trainingsplan #schule #multisport #disziplin #laufen
```

**Titelbild:** Shot 3, der Schreibtisch mit Lampe; darüber gross «LERNEN».

**Achtung:** Schulhaus nur von aussen, keine Mitschüler erkennbar ohne Einwilligung.

## Kampagne: so testen wir

### Phase 0: gratis vortesten

- Jedes fertige Video zuerst als normales Reel posten, zwei bis drei pro Woche, abends 18:30.
- Nach sieben Tagen ablesen: Aufrufe, durchschnittliche Wiedergabedauer, Weiterleitungen, Gespeichert, neue Follower. Vergleich mit dem Median deines Kontos.
- Was deutlich über dem Median liegt, geht sicher in Phase 1.

### Phase 1: Richtungs-Test (7 Tage, bezahlt)

- Eine Kampagne, optimiert auf «Einrichtung abgeschlossen». Das Ereignis schickt die App schon über die Conversions API an Meta (lib/marketing/plattformen/meta.ts).
- Sechs Anzeigengruppen, eine pro Richtung, je die drei Videos der Runde 1. Pro Gruppe ein Konzept: So vermischt Meta die Richtungen nicht.
- Zielgruppe breit: Deutschschweiz, 18 bis 55, Advantage+-Zielgruppe, Platzierungen automatisch.
- Budget: CHF 10 bis 15 pro Tag und Gruppe, also CHF 420 bis 630 für sieben Tage. Meta empfiehlt, 20 bis 30 % des Werbegelds fürs Testen zu reservieren. Ist das zu viel: zuerst die drei Richtungen, die in Phase 0 am besten liefen.
- Ziel-Adresse je Video: https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=<video-id klein>. So zählt jede Registrierung in unserer Datenbank beim richtigen Video.
- Anzeigenname: Video-ID und Haken, z. B. «KINO-LA-1_A». Endkarte mit «14 Tage kostenlos testen».
- Keine Varianten desselben Videos: Fast gleiche Anzeigen behandelt Meta als eine. Die Haken B und C kommen in Phase 2.

### Phase 2: mehr von der Richtung, die gewinnt

- Vom Sieger-Video drei bis fünf neue Anfänge (die ersten 1 bis 3 s): die Haken B und C aus dem Drehbuch und neue. Ein neuer Anfang hebt die Haken-Rate, ein neuer Mittelteil die Halte-Rate.
- Drei neue Videos derselben Richtung mit einer anderen Sportart: zuerst die Drehbücher der Runde 2 dieser Richtung.
- Die Sieger in eine Dauer-Kampagne (Advantage+). Jede Woche die schwächste Anzeige ersetzen. Eine Dauer-Anzeige pausieren, wenn ihre Kosten pro Einrichtung zwei Tage lang 20 % über dem Schnitt liegen.

### Kennzahlen

| Kennzahl | Formel | Richtwert |
|---|---|---|
| Haken-Rate | 3-Sekunden-Wiedergaben ÷ Impressionen | Schnitt 25 %, gut ab 30 % (88'329 Meta-Anzeigen, 1. Halbjahr 2026) |
| Halte-Rate | ThruPlays ÷ 3-Sekunden-Wiedergaben | 40 bis 50 % normal, unter 30 % schwach |
| Link-Klickrate | Link-Klicks ÷ Impressionen | 0.9 bis 1.5 % normal |
| Kosten pro Einrichtung | Ausgaben ÷ «Einrichtung abgeschlossen» | die Zahl, die zählt; dazu die Registrierungen mit diesem utm_content in unserer Datenbank |

### Wann wir entscheiden

- Nicht vor drei Tagen und rund 2'000 Impressionen urteilen.
- Eine Anzeige stoppen, wenn sie das Doppelte deiner Ziel-Kosten pro Einrichtung ausgegeben hat, ohne eine einzige Einrichtung.
- Sieger ist die tiefste Kosten pro Einrichtung nach mindestens 10'000 Impressionen.
- Ehrlich zum Budget: Mit CHF 10 bis 15 pro Tag kommt keine Gruppe auf die rund 50 Einrichtungen pro Woche, die Meta zum Lernen braucht. Darum entscheiden zuerst Haken-Rate, Halte-Rate und Klickrate; die Registrierungen in der Datenbank bestätigen.
- Erwartung: Auf 20 bis 25 Anzeigen kommt etwa ein klarer Sieger. Das ist normal, kein Misserfolg.

### Meta

- Kein Text, der dem Zuschauer einen Gesundheits- oder Fitnesszustand unterstellt («Ist deine HRV im Keller?»). Deshalb erzählen unsere Haken in der Ich-Form.
- Kein Vorher-nachher, kein Körperbild, keine Heilversprechen: Die Prüfung der App sperrt sie.
- Musik in Anzeigen nur aus der Meta Sound Collection oder eigene.
- Partnerschaftsanzeigen über das Konto von Mitwirkenden (z. B. Noe) kosten laut Meta im Schnitt 19 % weniger pro Ergebnis.
- Ein bis zwei Standbilder als Vergleich lohnen sich (z. B. ein Bild aus KINO-LA-1 mit dem Satz): Meta empfiehlt Bilder im Mix.

## Quellen der Recherche (25.11.2026)

Herstellerzahlen (Virlo, Motion, Billo) sind nicht unabhängig geprüft. Instagram selbst war ohne Login nicht lesbar; die Zahlen stammen aus TikTok, YouTube und Artikeln.

- Runna: Plakate der Kampagne «Runna Knows» am New York Marathon: https://manfromuncle.info/work/runna/
- Runna mit SubwayTakes, 643'000 Aufrufe: https://www.youtube.com/shorts/yq35HNovBjg
- Runna, Frage-Karte «unhinged long run», 2.5 Mio.: https://www.tiktok.com/@runna/video/7491347299264630038
- Runna, offenes Mikrofon New York, 1.5 Mio.: https://www.tiktok.com/@runna/video/7568862313889959170
- Analyse von 335 Runna-Anzeigen (Freude 1.5 %): https://www.rocketshiphq.com/i-analyzed-335-runna-ads-with-ai-what-i-would-do-as-a-creative-strategist/
- Pace-Leiter, 4.8 Mio.: https://www.tiktok.com/@nicofelich/video/7315546376148880686
- «Types of runners», 17.2 Mio.: https://www.tiktok.com/@daniel.labelle/video/6853892341690879238
- Interview im Laufen (Kate Mackz): https://dailydot.com/how-many-miles-you-running-tiktok-white-house
- Under Armour, Trainingstagebuch in vier Folgen: https://shortyawards.com/15th/virtual-training-diary
- Fitness-Formate, Ausbruch über den Median (Herstellerzahlen): https://virlo.ai/tiktok-ideas/fitness
- Hyrox-Formate (Herstellerzahlen): https://virlo.ai/agents/hyrox-pbdffw
- Training neben dem 9-to-5 (Herstellerzahlen): https://virlo.ai/agents/ironman-70-3-training-bcq58k
- Mosseri: Weiterleitungen treiben die Reichweite: https://www.socialmediatoday.com/news/instagram-chief-post-share-rates-key-driver-reach/716540/
- System1 für TikTok: Marke in den ersten 2 s: https://ads.tiktok.com/business/en-US/blog/creative-effectiveness
- iSpot: On mit Elmo, Marke übersehen: https://www.ispot.tv/hub/character-appeal-vs-brand-recall-key-insights-from-on-runnings-elmo-campaign/
- Meta: Reels mit Ton: https://developers.facebook.com/blog/post/2024/11/07/unlock-the-power-of-reel-ads/
- Meta: Tipps für Reels (Dez. 2025): https://www.socialmediatoday.com/news/meta-shares-reels-tips-for-marketers/806808/
- Emplifi: Sprache und Gesicht in Reels: https://www.socialmediatoday.com/news/human-speech-and-presence-help-drive-reels-engagement/815381
- Meta: Budget für Tests, verschiedene Konzepte: https://business.meta.com/news/three-steps-to-optimize-your-performance-with-creative-diversification/
- Meta Andromeda: Vielfalt statt Varianten: https://business.meta.com/news/the-creative-advantage-unlocking-the-power-of-diversification-with-meta-andromeda/
- Haken-Rate und Halte-Rate, 88'329 Anzeigen (Herstellerzahlen): https://billo.app/blog/hook-rate-to-hold-rate
- Testen für Abo-Apps (RevenueCat): https://www.revenuecat.com/blog/growth/high-velocity-creative-testing-framework-apps-meta
- Sieger-Quote 2026 (Herstellerzahlen): https://motionapp.com/thumbstop-pulse/cb2026-key-benchmarks-and-insights
- Lernphase bei Meta: https://www.jonloomer.com/learning-phase/
- Meta-Richtlinien für Fitness-Anzeigen: https://www.magier.com/blog/meta-ads-creative-best-practices-for-health-and-fitness-brands

## Bauen und prüfen

```bash
cd video
node werkzeug/kampagne.mjs --md                         # diese Datei
node werkzeug/kampagne.mjs --html=out/kampagne.html     # die Seite zum Drehen
cd ../web && node --experimental-strip-types --import ./tests/register.mjs ../video/werkzeug/kampagne-pruefen.mjs
cd ../video
node ton/baue-ton.mjs --kampagne=KINO-LA-1             # der eigene Track (public/ton/, nicht versioniert)
node werkzeug/kampagne-animatic.mjs KINO-LA-1          # Animatic mit Musik (out/kampagne/)
node ton/baue-ton.mjs --kampagne=KINO-LA-5             # ebenso für «Ziel zuerst»
node werkzeug/kampagne-animatic.mjs KINO-LA-5
```

Eigene Musik haben bisher: KINO-LA-1, KINO-LA-5 (Feld `takt`, Arrangements in `ton/kampagne-kino.js`). Dort verlangt die Prüfung jeden Schnitt auf einem ganzen Bild (25 fps) und nach dem Drop auf dem Raster der Musik (`takt.raster`, sonst ein Schlag; bei KINO-LA-5 ein Sechzehntel, 3 Bilder), dazu Drop, Stopp, Stille, Wiedereinsatz und Schriftzug. Wer bei KINO-LA-1 Schnitte verschiebt, verschiebt die Abschnitte im Arrangement mit (sie stehen dort in Schlägen). KINO-LA-5 liest seine Abschnitte (Ziel, Training, Endkarte) aus dem Drehbuch, dort genügt das Drehbuch.

Die Prüfung schickt jeden Text in «…» aus Ton und Text im Bild, jeden Satz, Schriftzug, Haken und jede Frage durch `pruefeText` (art «allgemein») und jede Beschriftung durch `pruefeText` (art «instagram», höchstens 5 Hashtags). Dazu: Zeiten lückenlos und steigend, die Länge stimmt, Haken höchstens 7 Wörter, Satz höchstens 64 Zeichen, drei Videos je Richtung in Runde 1, jeder Drehtag und jedes Video existiert. Ein Befund heisst Exit 1. Ändert sich die Probezeit (`PROBEZEIT_TAGE`) oder eine gesperrte Aussage, meldet sie das.

Was die Prüfung nicht kann: ob ein Satz zu dem passt, was die App in deinem Konto wirklich tut. Darum stehen bei jedem Video die Bedingungen in der Regie («stimmt nur, wenn …»), und alles mit {{…}} wird nach dem Dreh aus dem Echten gefüllt und noch einmal geprüft.
