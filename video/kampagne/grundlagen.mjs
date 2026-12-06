// Die Drehbücher der Kampagne (KAMPAGNE.md): alles, was für jedes Video gilt.
// Die Videos selbst stehen in videos-*.mjs. Daraus baut werkzeug/kampagne.mjs
// die Markdown-Fassung und die Seite zum Drehen; werkzeug/kampagne-pruefen.mjs
// schickt jeden Text, der ins Bild oder in eine Beschriftung kommt, durch die
// echte Prüfung der App (web/lib/marketing/pruefung.ts).

export const STAND = "01.12.2026";

// ── Die Vorlage: Runna, «It's meant to be fun.» ─────────────────────────────
// Bild für Bild ausgemessen (ffmpeg, Schnitterkennung, 10 Bilder je Sekunde),
// Ton mit Lautheit und Spektrum. Das Video kam als Instagram-Download (960×720,
// 25 fps, 19.1 s); ab 15.04 s folgt die Endkarte von Instagram, die nicht zum
// Spot gehört.
export const VORLAGE = {
  titel: "Runna, «It's meant to be fun.» (Kampagne «Runna knows»)",
  marken: [{ t: 1.8, text: "Musik" }, { t: 11.68, text: "Satz" }, { t: 13.8, text: "Schriftzug" }],
  eckdaten: [
    "15.0 s Spot, 25 Bilder je Sekunde, 13 Einstellungen: im Schnitt eine neue alle 1.15 s.",
    "Kein gesprochenes Wort. Die Spracherkennung findet nur Musik.",
    "0 bis 1.8 s nur leiser Originalton (Wind), dann setzt die Musik genau mit dem Tippen auf die Uhr ein.",
    "Musik um 178 Schläge pro Minute (halbtaktig 89), ohne Gesang. Atempause bei 8.7 bis 10.2 s, Schluss bei 15.0 s.",
    "Ein Satz im Bild («It's meant to be fun.») erst bei 11.7 s, also nach zwei Dritteln. Bei 13.8 s ersetzt ihn der Schriftzug «RUNNA KNOWS».",
  ],
  // [von, bis, Einstellung und Kamera, was passiert, Ton]
  shots: [
    ["0.00", "0.76", "Nah von hinten: Hinterkopf und Schultern, leicht von unten, grauer Himmel, Bäume unscharf", "steckt den weissen Kabel-Kopfhörer ins rechte Ohr", "Wind, sehr leise"],
    ["0.76", "1.68", "Gross: Gesicht von schräg vorne, Hintergrund ganz unscharf", "Augen zu, rückt den Kopfhörer zurecht, senkt den Blick", "leise"],
    ["1.68", "3.20", "Detail: Handgelenk mit Uhr, über die Schulter von oben", "tippt auf Start, Countdown 3 – 2 – 1", "Musik setzt mit dem Tippen ein (1.8 s)"],
    ["3.20", "4.32", "Halbnah von unten gegen den Himmel", "Blick auf die Uhr, dreht sich weg und läuft aus dem Bild, der leere Himmel steht noch 0.4 s", "Musik"],
    ["4.32", "5.32", "Detail Beine, Kamera auf Schienbeinhöhe fährt seitlich mit, Bewegungsunschärfe", "Laufschritte durchs Gras, Schuhe und Socken gross", "Musik"],
    ["5.32", "6.32", "Nah von vorne, die Kamera fährt rückwärts vor ihm her, leicht von unten", "läuft auf die Kamera zu, lächelt, schaut einmal kurz hinein", "Musik"],
    ["6.32", "7.48", "Totale von der Seite, Bäume dahinter", "hüpft mit ausgebreiteten Armen («Flugzeug») von links nach rechts", "Musik"],
    ["7.48", "8.70", "Halbtotale von vorne, hohes Gras, viel Himmel", "Flugzeugarme, reisst einen Arm hoch, springt, dreht ab", "Musik"],
    ["8.70", "10.24", "Supertotale: winzige Figur im grossen Feld", "dreht sich mit ausgebreiteten Armen im Kreis", "Musik wird dünner: die Atempause"],
    ["10.24", "11.68", "Nah, Weitwinkel, von vorne, leicht von unten", "lacht laut, greift mit der Hand zur Linse, zeigt auf den Zuschauer", "Musik wieder voll"],
    ["11.68", "12.44", "Bodenebene: die Kamera liegt im Gras, Füsse rauschen vorbei, stark unscharf", "der Satz erscheint: «It's meant to be fun.» (klein, weiss, Mitte)", "Musik"],
    ["12.44", "13.60", "Totale: Teich mit Holzgeländer", "läuft dem Geländer entlang, Arme ausgebreitet", "Musik, der Satz steht"],
    ["13.60", "15.04", "Halbtotale tief, auf Höhe des Wassers", "rennt durch knöcheltiefes Wasser, es spritzt. Bei 13.8 s knallt «RUNNA KNOWS» riesig über das Bild, er läuft rechts hinaus, das leere Bild steht bis 15.0 s", "Wasser, Musik, Schluss"],
  ],
  merkmale: [
    "**Ritual vor dem Start.** Drei Detailaufnahmen (Ohr, Gesicht, Uhr), ganz leise. Die Musik setzt genau mit dem Tippen auf die Uhr ein: der Zuschauer startet mit.",
    "**Freude statt Quälerei.** Flugzeugarme, Sprünge, Drehen, Lachen, Wasser. Kein Keuchen, kein Schweiss, keine Pace-Zahl.",
    "**Die Bildgrösse wechselt bei jedem Schnitt:** Detail, Gross, Detail, Halbnah, Detail, Nah, Totale, Halbtotale, Supertotale, Nah, Boden, Totale, Halbtotale.",
    "**Eine Atempause.** Die Supertotale ist mit 1.5 s die längste Einstellung. Danach wirkt das Lachen in die Linse doppelt.",
    "**Der Blick in die Kamera** bei 10.2 s: Ab hier ist der Zuschauer gemeint.",
    "**Ein Satz, spät.** Erst nach zwei Dritteln, klein. Dann die Marke als riesiger Schriftzug über dem laufenden Bild, kein Logo-Film.",
    "**Weiches Licht, ruhige Farben.** Bewölkt, leicht entsättigt, Grün Richtung Oliv, viel Himmel. Natürliche Bewegungsunschärfe an Beinen und Armen.",
    "**Kleidung ruhig und hell:** naturweisses T-Shirt mit kleinem Aufdruck, dunkelblaue Shorts, salbeigrüne Socken, helle Schuhe, weisser Kabel-Kopfhörer, Uhr mit hellem Armband. Nahbar, kein Profi-Look.",
  ],
  uebernehmen: [
    "Aufbau (Ritual, Start mit der Musik, Spiel, Atempause, Blick, Satz, Höhepunkt, Marke), Rhythmus, Licht, Freude, ein einziger Satz.",
    "Die Bildgrössen-Folge und die Länge: 15 s plus Marke.",
  ],
  andersMachen: [
    "**Eigene Worte, auf Deutsch.** Der Satz nach zwei Dritteln sagt, was Sniixx tut. Der Schriftzug am Schluss sagt, was du tust («DU LÄUFST.»). Beides kommt aus dem Satz der Website: «Dein Coach denkt voraus. Du trainierst.»",
    "**Eigene Schrift, Farbe, Klang:** Schibsted Grotesk ExtraBold statt Handschrift, eine Endkarte in Signalrot mit Zeichen und Wortmarke, die zwei Glocken der Serie.",
    "**Unser Erkennungszeichen:** Socken in Signalrot statt salbeigrün.",
    "**Ein echter Produktmoment:** Auf der Garmin steht die Einheit aus Sniixx, kein Countdown einer fremden App.",
    "**Schweizer Winter** statt Sommerwiese: Hochnebel, Raureif, Pfützen, Schnee.",
    "Warum so viel eigen: Wer Aufbau UND Satz UND Schriftbild nachmacht, riskiert die Verwechslung mit Runna (UWG Art. 3 Abs. 1 lit. d) und sieht aus wie ein Abklatsch. Das Format gehört niemandem.",
  ],
};

// ── Die zweite Vorlage: kuuttiaku, «Discipline, Motivation, Obsession» ──────
// Am 25.11.2026 nachgereicht (Instagram-Download 900×720, 25 fps, 19.9 s; ab
// 15.88 s die Endkarte von Instagram). Ausgemessen wie die erste, die Stimme mit
// faster-whisper wortgenau. Das Profil selbst war nicht lesbar (Instagram: 429).
export const VORLAGE_KUUTTI = {
  titel: "kuuttiaku, «Discipline, Motivation, Obsession»",
  marken: [{ t: 2.36, text: "erstes grosses Wort" }, { t: 12.4, text: "Wort für Wort" }],
  eckdaten: [
    "15.9 s, 25 Bilder je Sekunde, 15 Einstellungen: im Schnitt eine neue alle 1.06 s, jeder Schnitt auf einem Satzteil.",
    "Eine Stimme aus dem Off (englisch, ruhig) trägt alles: «There is a relationship between discipline, motivation and obsession, right? So discipline is I will make myself do the thing. Motivation is I want to do the thing. And obsession is I can't not do the thing.»",
    "Jedes gesprochene Wort steht im Bild: kleine Wörter gestreut neben der Person, die Begriffe riesig in Grossbuchstaben in der Mitte. Der Schluss «I CAN'T NOT DO THE THING.» kommt Wort für Wort gross.",
    "Darunter ein dunkler Beat um 75 BPM mit tiefem Bass, in den letzten 2 s ein Anstieg. Kein Logo bis zum Schluss.",
    "Schwimmen, Velo, Laufband, Gym, Laufen, dazwischen Schreibtisch, Hotelzimmer und Büro: das Leben eines Athleten mit Job.",
  ],
  shots: [
    ["0.00", "0.64", "Nah von hinten: bis zur Brust im See, blaue Stunde, Petrol-Töne", "rückt die weisse Badekappe zurecht", "Stimme «There is a …», die Wörter klein links ins Bild gestreut"],
    ["0.64", "2.36", "Totale von der Seite: Rennvelo am Strassenrand, Abendlicht, Feld", "trinkt aus der Flasche", "«relationship», «between» klein rechts oben"],
    ["2.36", "3.04", "Halbnah: dunkles Gym, zwei Läufer auf Laufbändern, Neonröhren", "laufen", "«DISCIPLINE» gross in der Mitte"],
    ["3.04", "3.84", "Detail schwarzweiss: Schulter und Hals mit Schweiss", "atmet", "«MOTIVATION» gross"],
    ["3.84", "5.92", "Halbnah von unten: Gym, Brustgurt, Neonlicht", "schaut auf die Uhr", "«OBSESSION.», dann «DISCIPLINE» gross"],
    ["5.92", "7.52", "Halbtotale von vorne: Schotterweg, Wald, grauer Himmel, Kamera fährt rückwärts", "läuft auf die Kamera zu", "«is», «I», «will», «make» klein gestreut"],
    ["7.52", "8.32", "Halbtotale von oben: Schreibtisch am Abend, Lampe, Kopfhörer", "arbeitet am Computer", "«myself», «do», «the», «thing.» klein gestreut"],
    ["8.32", "9.24", "Nah schwarzweiss von hinten: Neopren, See", "setzt die Schwimmbrille auf", "«MOTIVATION» gross"],
    ["9.24", "9.96", "Nah von hinten am See, bewölkt", "trinkt", "«is», «I» klein"],
    ["9.96", "10.76", "Halbtotale: Hotelzimmer, Laptop im Bett, warmes Licht", "arbeitet", "«want», «to», «do», «the» klein"],
    ["10.76", "11.44", "Halbnah: Büro, Mütze, schwarzer Pulli", "tippt", "«thing.» klein"],
    ["11.44", "12.40", "Nah schwarzweiss: Oberkörper im Gym", "atmet", "«and» klein, «OBSESSION», «IS» gross"],
    ["12.40", "13.20", "Nah von unten, Weitwinkel: Gym, Tanktop", "schaut hoch", "«I», «CAN'T» gross"],
    ["13.20", "13.92", "Halbnah: dunkles Gym, Mütze verkehrt herum", "schiebt den Schlitten", "«NOT», «DO», «THE» gross nacheinander"],
    ["13.92", "15.88", "Totale schwarzweiss: Läufer vor einem Feld, von der Seite", "läuft durchs Bild", "«THING.» gross, der Beat steigt an, dann Schluss"],
  ],
  merkmale: [
    "**Ein Gedanke in drei Teilen,** gesprochen: Begriff, dann seine Erklärung. 14 s Stimme, keine Musik-Pause.",
    "**Jedes Wort im Bild:** klein und gestreut neben der Person, solange erklärt wird; riesig in der Mitte, wenn ein Begriff fällt. Das letzte Satzende kommt Wort für Wort gross.",
    "**Bildwechsel auf jedem Satzteil:** 15 Einstellungen in 15.9 s.",
    "**Sport und Alltag im Wechsel:** drei Ausdauersportarten und Gym, dazwischen Schreibtisch, Hotel und Büro. Das ist Identität («so lebe ich»), nicht Freude.",
    "**Dunkel und kühl:** Petrol und Blau, warme Haut, drei Einstellungen in Schwarzweiss genau bei den grossen Begriffen.",
    "**Kleidung schlicht:** dunkel oder grau, weisse Badekappe, weisser Helm, weisse Socken, Mütze. Ein Teamtrikot ist das einzige Logo.",
  ],
  uebernehmen: [
    "Stimme mit Wort-für-Wort-Schrift, die grossen Begriffe in der Mitte, das Wort-für-Wort-Ende.",
    "Der Wechsel zwischen Sport und Alltag (Schule, Schreibtisch, Wecker), die dunklen Farben, Schwarzweiss zur Betonung.",
  ],
  andersMachen: [
    "**Eigener Text, eigene Stimme:** Der Ton der Vorlage klingt nach einem fremden Podcast-Ausschnitt. Den dürften wir weder posten noch in Anzeigen nutzen. Du sprichst einen eigenen Gedanken.",
    "**Auf Hochdeutsch gesprochen:** Nur so passen die Wörter im Bild zu dem, was man hört. Schweizer Färbung ist erwünscht.",
    "**Ein Gedanke, der nach Sniixx klingt:** klug statt nur hart. Kein Pathos über Besessenheit; bei uns zählt, was heute dran ist.",
    "**Absender in den ersten 3 s, Endkarte in Signalrot, Socken in Signalrot,** und kein freier Oberkörper in Nahaufnahme (Körperbild, Meta).",
  ],
};

// ── Für jedes Video ──────────────────────────────────────────────────────────
// Jeder Abschnitt: { id, titel, punkte: [Markdown-Zeilen] }
export const GRUNDLAGEN = [
  {
    id: "kamera",
    titel: "Kamera (iPhone)",
    punkte: [
      "**Einstellungen → Kamera → Video aufnehmen: 4K, 25 fps.** Das Licht in der Schweiz flackert mit 50 Hz. Mit 25 fps flimmert nichts in der Halle, im Gym und unter Strassenlampen. Runna ist auch mit 25 fps gedreht.",
      "**Im selben Menü «HDR-Video» ausschalten, also SDR.** Instagram zeigt HDR je nach Handy zu hell oder flau, und Bildschirmaufnahmen, Endkarte und Schrift sind SDR: gemischt gibt das Farbsprünge. Im Selbstversuch musste das HDR-Video der Uhr erst umgerechnet werden, sonst war es flau.",
      "**Einstellungen → Kamera → Formate: «Hohe Effizienz» (HEVC), ProRes aus, kein Apple Log.** ProRes braucht in 4K rund 1 GB für 10 Sekunden, HEVC rund 30 MB. Ein Drehtag in ProRes wären über 100 GB, die weder aufs Handy passen noch zu mir kommen, und Instagram rechnet am Ende ohnehin auf 1080×1920 mit wenig Datenrate herunter. Apple Log braucht eine Farbkorrektur, sonst ist es flau. In der Blackmagic-App dasselbe: H.265, Rec.709.",
      "**Einstellungen → Kamera → Zeitlupe aufnehmen: 1080p, 120 fps.** Zeitlupe nur dort, wo im Drehbuch «120 fps» steht.",
      "**Raster einschalten** (Einstellungen → Kamera → Raster): Horizont gerade, Person auf einer Drittellinie.",
      "**Immer hochkant drehen (9:16)**, das Handy senkrecht. Nichts quer filmen, auch keine Totalen.",
      "**Belichtung und Schärfe sperren:** auf das Gesicht tippen und halten, bis «AE/AF-Sperre» erscheint. Dann mit dem Sonnen-Regler leicht dunkler ziehen (etwa −0.5). Der Himmel bleibt gezeichnet, das Bild wirkt filmischer.",
      "**Kein Kinomodus, kein Porträt-Filter.** Beide machen an Haaren und Armen hässliche Kanten. Unschärfe kommt von 2× oder 3× und Abstand.",
      "**Action-Modus** nur für die Mitlauf-Einstellungen und nur bei Tageslicht. In der Dämmerung rauscht er.",
      "**Linse vor jeder Einstellung abwischen.** Kommt das Handy im Winter aus der warmen Tasche, beschlägt es: zwei Minuten draussen liegen lassen.",
      "Flugmodus an, Akku voll, Powerbank dabei, mindestens 30 GB frei (4K mit 25 fps braucht rund 150 MB pro Minute).",
      "**Für den echten Runna-Look (freiwillig):** die Gratis-App «Blackmagic Camera». 25 fps, Shutter 180° (= 1/50 s) gibt die natürliche Bewegungsunschärfe an Beinen und Armen; Weissabgleich fix (bewölkt 6000 K, Halle 4000 K). Bei Sonne ist 1/50 s zu hell: dann einen ND-Filter zum Aufstecken (ND8 bis ND16) oder einfach die normale Kamera-App.",
    ],
  },
  {
    id: "objektive",
    titel: "Objektive und Bildgrössen",
    punkte: [
      "**0.5× (Ultraweitwinkel):** Energie und Nähe. Lachen in die Kamera, Hand zur Linse, Bodenaufnahmen, enge Räume (Gym, Garderobe). Mindestens 40 cm Abstand zum Gesicht, sonst wird die Nase gross (ausser es soll lustig sein).",
      "**1×:** Details (Uhr, Schuhe, Hände, Handy), Halbnahe, Gesichter ab einem Meter.",
      "**2×, 3× oder 5× (Tele):** Läufe im Profil mit unscharfem Hintergrund, Totalen von weit weg. Berge und Bäume wirken dann gross hinter der Person.",
      "**Detail:** nur ein Ding (Uhr, Auge, Schuh). **Gross:** das Gesicht füllt das Bild. **Nah:** Kopf und Schultern. **Halbnah:** bis zur Hüfte. **Halbtotale:** die ganze Person. **Totale:** Person und Ort. **Supertotale:** die Person ist winzig, der Ort ist alles.",
    ],
  },
  {
    id: "bewegung",
    titel: "Kamerabewegung ohne teures Material",
    punkte: [
      "**Mitlaufen:** Die Kamera-Person läuft seitlich mit, Knie leicht gebeugt, kleine schnelle Schritte, Handy mit beiden Händen vor der Brust, Ellbogen am Körper.",
      "**Velo-Fahrt:** Die Kamera-Person fährt auf dem Velo neben oder vor der Person her (Feldweg ohne Verkehr). Das ist die ruhigste Fahrt ohne Gimbal.",
      "**Rückwärts vor der Person:** nur auf ebenem, bekanntem Weg, und eine dritte Person führt die Kamera-Person an der Schulter. Ohne dritte Person: vorwärts vorauslaufen und das Handy über die Schulter nach hinten halten (0.5×).",
      "**Boden:** Handy in der Hülle flach ins Gras oder an einen Stein gelehnt, 0.5×, die Person rennt 30 bis 50 cm daran vorbei.",
      "**Stativ:** für alles, was du allein drehst (Supertotale, Details am Handgelenk). Ein kleines Handy-Stativ reicht.",
      "Ein Gimbal (z. B. DJI Osmo Mobile) ist schön, aber nicht nötig.",
    ],
  },
  {
    id: "licht",
    titel: "Licht und Zeit",
    punkte: [
      "**Am besten: bewölkt oder Hochnebel.** Weiches Licht wie bei Runna, keine harten Schatten. Der Schweizer Winter liefert das gratis.",
      "**Bei Sonne** nur die erste und die letzte Stunde, Sonne von hinten oder von der Seite, nie mittags.",
      "**Tageslicht Ende November bis Mitte Dezember:** etwa 07:50 bis 16:40. Die Aussenaufnahmen eines Drehtags sind um 15:45 im Kasten.",
      "**Dunkel** (Stirnlampe, Flutlicht, Strassenlicht) nur in den Drehbüchern, die es verlangen. Dann 25 fps und das Handy ruhig halten (Stativ oder Velo-Fahrt).",
    ],
  },
  {
    id: "ton-am-set",
    titel: "Ton am Set",
    punkte: [
      "**Originalton immer mitlaufen lassen:** Schritte, Atem, Kabelrascheln, Piepen der Uhr, Wasser, Schlitten, Ball. Die ersten ein bis zwei Sekunden jedes Kino-Films sind Originalton.",
      "Bei Wind das Mikrofon unten am Handy mit der Hand abschirmen, nicht zuhalten.",
      "Keine Musik laut am Set abspielen. Zum Mitbewegen leise über einen Kopfhörer.",
    ],
  },
  {
    id: "ordnung",
    titel: "Klappe, Takes, Übergabe",
    punkte: [
      "**Klappe:** vor jeder Einstellung eine Sekunde die Nummer in die Kamera: mit den Fingern die Shot-Nummer zeigen und sagen «Kino LA 1, Shot 3, Take 2». So finde ich beim Schneiden jede Stelle.",
      "**Jede Einstellung mindestens dreimal.** Zwei Sekunden vor der Bewegung starten, zwei Sekunden danach stoppen. Bewegungen drei bis fünf Sekunden länger filmen als im Drehbuch, damit der Schnitt auf den Takt passt.",
      "**Übergabe im Original** (AirDrop, Kabel oder iCloud-Link), nie über WhatsApp oder Telegram: die komprimieren. Ein Ordner je Video-Kennung, z. B. «KINO-LA-1».",
      "**Bildschirmaufnahmen** (App, Telegram, Uhr) am Handy mit der eingebauten Bildschirmaufnahme, Hochformat, Nicht-stören an (keine fremden Mitteilungen im Bild).",
    ],
  },
  {
    id: "schnitt",
    titel: "Schnitt und Musik",
    punkte: [
      "**Längen:** Kino 15 bis 17 s (wie Runna: 15 s plus Marke). POV und Frage-Karte 8 bis 15 s (ein Witz, ein Moment). Alltag, Beweis und Liste 20 bis 40 s. Mikrofon und Interview 45 bis 60 s. So liegen auch die erfolgreichen Vorbilder: um 10 s oder zwischen 45 und 90 s.",
      "**Ton an:** Über 75 % der Reels laufen mit Ton (Meta 2024), Sprache und Musik zusammen wirken doppelt so stark auf Interesse an der Marke wie Musik allein (Meta 2025). Die Kino-Filme bleiben ohne Sprache wie die Vorlage; die anderen Richtungen haben deine Stimme. So zeigt der Test, was bei uns besser läuft.",
      "**Wo du sprichst: Schweizerdeutsch,** in deinen eigenen Worten. Die Sätze im Drehbuch sind der Inhalt, nicht der Wortlaut. Der Untertitel steht auf Hochdeutsch und so, wie er im Drehbuch steht (er ist geprüft).",
      "**Ein Gesicht in den ersten 3 s,** wo es geht: rund 10 % mehr Zuschauer nach 10 Sekunden (Emplifi, 10'110 Reels, 2026).",
      "**Zum Weiterschicken schreiben:** Instagram verteilt Reels am stärksten nach «Sends» (Weiterleitungen pro Reichweite, Adam Mosseri). Darum endet jede Beschriftung, wo es passt, mit «Schick das …».",
      "**Schnitt auf den Schlag.** Kino: alle drei bis vier Schläge (etwa 1 bis 1.3 s), einmal eine Atempause von 1.5 bis 2 s.",
      "**Die erste Sekunde bewegt sich.** Kein stehendes Bild, kein Logo, keine Begrüssung.",
      "**Die Musik setzt mit einer Handlung ein:** Uhr starten, Tür auf, Schlitten los, Anpfiff.",
      "**Vor dem Schriftzug 0.3 s nur Originalton** (Spritzen, Atem), dann der Schriftzug auf den Schlag mit den zwei Glocken der Serie (E6 und H6, wie im Selbstversuch).",
      "**Farbe:** alle Videos gleich. Leicht entsättigt (etwa −15), Grün Richtung Oliv, Schatten leicht angehoben, Haut warm, feines Korn. Kein Instagram-Filter.",
      "**Musik für normale Beiträge:** ein Song aus der Instagram-Bibliothek geht. **Für Anzeigen nicht:** dort nur Musik aus der Meta Sound Collection oder eigene. Ich baue dir pro Richtung einen eigenen Track wie beim Launch-Film; dann gibt es keine Lizenzfrage und jeder Schnitt sitzt auf dem Schlag.",
      "**Wer schneidet:** Schick mir die Clips, dann schneide ich sie in Remotion (wie den Selbstversuch). Schneidest du selbst in CapCut, gelten dieselben Zeiten aus dem Drehbuch.",
    ],
  },
  {
    id: "text",
    titel: "Text im Bild und Endkarte",
    punkte: [
      "**Absender in den ersten 3 Sekunden, in jedem Video:** Zeichen und Wortmarke «sniixx» klein (48 px hoch), weiss mit weichem Schatten, oben links im sicheren Bereich (60 px von links, 290 px von oben), von 0.0 bis 3.0 s, ohne Animation. Warum: Wer die Marke erst am Schluss zeigt, verliert sie. Bei Ons Kino-Film mit Elmo übersahen 55 % die Marke, die nur 2.2 s am Ende stand (iSpot 2025). Marke in den ersten 2 s: 25 % mehr Markenwahl (System1 für TikTok 2025). Die Garmin zeigt nur den Namen der Einheit, nicht «Sniixx».",
      "**Die Marke höchstens ein Viertel der Zeit im Bild:** Absender (3 s) plus Endkarte (1.2 s) reichen. Kein Dauer-Logo in der Ecke.",
      "**Der Satz nach zwei Dritteln:** Schibsted Grotesk SemiBold, 44 px bei 1080 px Breite, weiss, mit Punkt, weicher Schatten. Mitte, auf halber Höhe. Steht 2 bis 3 s. Höchstens 32 Zeichen pro Zeile, höchstens zwei Zeilen.",
      "**Der Schriftzug:** Schibsted Grotesk ExtraBold, Grossbuchstaben, weiss, 150 bis 190 px, zwei Zeilen, ohne Animation. Er ersetzt den Satz hart auf dem Schlag und steht bis zum Ende der Einstellung (etwa 1.2 s).",
      "**Endkarte (1.2 s):** Signalrot (#D92B20) über das ganze Bild, Zeichen und Wortmarke in Weiss in der Mitte, darunter klein «Link in der Bio» (Beitrag) oder «14 Tage kostenlos testen» (Anzeige).",
      "**Sicherer Bereich (1080×1920):** Text nur zwischen 270 und 1250 px von oben, links 60 px und rechts 230 px frei. Oben liegt der Kopf von Instagram, unten die Beschriftung, rechts die Knöpfe.",
      "**Haken-Text** (POV, Alltag, Beweis): ab dem ersten Bild sichtbar, höchstens sechs Wörter, oben im sicheren Bereich (300 bis 520 px von oben).",
      "**Wo gesprochen wird: Untertitel immer eingebrannt.** Die meisten schauen zuerst ohne Ton.",
      "**Manifest: jedes Wort im Bild.** Kleine Wörter (Schibsted Grotesk Bold, 44 px, weiss) erscheinen genau auf dem gesprochenen Wort, gestreut in einer lockeren Schräge neben der Person, nie über dem Gesicht; sie bleiben bis zum Satzende. Die grossen Begriffe (ExtraBold, Grossbuchstaben, 150 bis 180 px, warmes Weiss) stehen in der Mitte, bis zum nächsten Schnitt. Kein Einblenden, harte Schnitte.",
    ],
  },
  {
    id: "recht",
    titel: "Recht und Sicherheit",
    punkte: [
      "**Einwilligung:** Jede erkennbare Person unterschreibt vor dem Dreh, dass das Video als Beitrag und als Anzeige laufen darf. Unter 18 unterschreiben die Eltern mit.",
      "**Felder:** Im Winter sind viele Äcker angesät. Nur auf Wegen, gemähten Wiesen und Allmenden drehen, sonst den Bauern fragen.",
      "**Gym, Box, Sportplatz, Hallenbad:** vorher den Inhaber oder den Verein fragen. Keine fremden Gäste erkennbar im Bild.",
      "**Keine fremden Logos gross im Bild:** kein Vereinswappen, kein Gym-Logo, keine andere Trainings-App. Kleine Marken auf Schuhen und Kleidern sind in Ordnung.",
      "**Kein Vergleich mit Runna oder anderen Apps** im Bild oder im Text (UWG).",
      "**App-Bildschirme nur echt:** Aufnahmen aus deinem Konto, nichts nachgebaut. Schneller als echt nur mit dem Wort «Zeitraffer» im Bild. Vor dem Posten prüfen, ob private Werte, Orte oder Namen zu sehen sind.",
      "**Nur Geräte im Bild, die man heute verbinden kann.** WHOOP, Oura, COROS und Suunto stehen auf «bald»: weder am Handgelenk noch im Text.",
      "**Wasser und Kälte:** nur knöcheltief, nur stehendes oder ruhiges Wasser, nie auf Eis, nie in Flüssen mit Strömung. Trockene Socken und Schuhe dabei, nach jedem Take sofort warm anziehen. Unter 3 °C keine Wasser-Einstellung, dann die Pfütze.",
      "**Strassen:** nur Wege ohne Verkehr. Niemand geht rückwärts ohne Führung.",
      "**Keine Vorher-nachher-Bilder, kein Körperbild, keine Gesundheitsversprechen** (Meta-Richtlinien; die Prüfung der App sperrt sie).",
    ],
  },
];

// ── Kurzfassung für den Drehzettel ──────────────────────────────────────────
// Steht auf dem ausgedruckten Drehzettel unter «Vor dem Losgehen»
// (werkzeug/kampagne-drehzettel.mjs): dieselben Regeln wie in GRUNDLAGEN, nur
// kurz, dazu das Licht im Dunkeln. Wer oben etwas ändert, zieht es hier mit.
// spalte: 1 links, 2 rechts; abhaken: mit Kästchen statt Punkten.
export const CHECKLISTE = [
  {
    titel: "Handy",
    spalte: 1,
    abhaken: true,
    punkte: [
      "**4K, 25 fps.** «HDR-Video» aus (SDR). Formate «Hohe Effizienz», ProRes aus.",
      "**Zeitlupe 1080p, 120 fps**, nur wo «120 fps» steht.",
      "**Raster an, immer hochkant** (9:16), auch die Totalen.",
      "**Belichtung und Schärfe sperren** (AE/AF-Sperre), dann etwa −0.5 dunkler.",
      "**Flugmodus, Akku voll, Powerbank**, mindestens 30 GB frei.",
      "Linse vor jeder Einstellung abwischen. Aus der warmen Tasche zwei Minuten liegen lassen, sonst beschlägt sie.",
    ],
  },
  {
    titel: "Uhr",
    spalte: 1,
    abhaken: true,
    punkte: ["**Die Einheit von heute aus Sniixx liegt auf der Garmin** (im Plan «Auf der Uhr» prüfen). Nichts nachstellen."],
  },
  {
    titel: "Beim Drehen",
    spalte: 2,
    abhaken: true,
    punkte: [
      "**Klappe:** vor jeder Einstellung die Shot-Nummer mit den Fingern zeigen und sagen, z. B. «Manifest LA 1, Shot 5, Take 2».",
      "**Jede Einstellung mindestens dreimal.** Zwei Sekunden vorher starten, zwei danach stoppen, Bewegungen drei bis fünf Sekunden länger als im Drehbuch.",
      "**Originalton immer mitlaufen lassen:** Schritte, Atem, Piepen der Uhr, Wasser. Bei Wind das Mikrofon mit der Hand abschirmen.",
      "**Übergabe im Original** (AirDrop, Kabel, iCloud-Link), nie über WhatsApp. Ein Ordner je Video-Kennung.",
    ],
  },
  {
    titel: "Sicherheit und Recht",
    spalte: 2,
    abhaken: false,
    punkte: [
      "Jede erkennbare Person unterschreibt vor dem Dreh die Einwilligung.",
      "Nur Wege ohne Verkehr. Im Winter nur auf Wegen und gemähten Wiesen, Äcker sind oft angesät.",
      "Wasser nur knöcheltief, kein Eis. Unter 3 °C keine Wasser-Einstellung.",
      "Im Dunkeln mit Licht und Reflektoren.",
    ],
  },
];

// ── Kleidung ───────────────────────────────────────────────────────────────
export const KLEIDUNG = {
  warum:
    "Alle Videos tragen dieselbe ruhige Grundgarderobe mit einem einzigen roten Punkt. So erkennt man in einer Sekunde, dass das Sniixx ist, auch ohne Logo. Runna macht es genauso: hell, nahbar, ein farbiger Akzent an den Socken.",
  grund: [
    "**Oberteil:** T-Shirt in Naturweiss (ecru), locker (eine Grösse grösser), Baumwolle oder Baumwoll-Look, höchstens ein kleiner Schriftzug. Kein reines Weiss (blendet), kein glänzendes Funktionsshirt.",
    "**Unter 8 °C:** dasselbe als Langarm in Ecru, darunter ein dünnes, enges Funktionsshirt. Für die Ritual-Einstellungen geht ein Sweatshirt in Ecru oder Hellgrau.",
    "**Hose:** Laufshorts dunkel (navy, anthrazit oder schwarz), 5 bis 7 Zoll, ohne grosses Logo. Unter 3 °C: schwarze lange Tights unter den Shorts.",
    "**Socken: Signalrot, mittelhoch.** Das ist unser Erkennungszeichen. In jeder Fuss-Einstellung gut sichtbar.",
    "**Schuhe:** hell (weiss, hellgrau, creme), sauber geputzt. Die Marke ist egal.",
    "**Uhr:** deine Garmin, auf dem Display die Einheit aus Sniixx. Armband möglichst hell oder neutral.",
    "**Kopfhörer:** weisse Kabel-Kopfhörer (Apple EarPods, USB-C oder Lightning, rund 20 CHF). Das Kabel sagt «jetzt kommt Musik», im Runna-Film ist es das erste Bild.",
    "**Haare:** natürlich, ruhig verwuschelt. Mütze nur, wo das Drehbuch sie nennt (dann Signalrot oder Ecru).",
  ],
  nie: [
    "Neonfarben und grosse Logos.",
    "Rot an einer anderen Stelle als dem Akzent: das Rot gehört der Marke.",
    "Sonnenbrille in Nahaufnahmen: die Augen tragen die Freude.",
    "WHOOP, Oura, COROS oder Suunto am Handgelenk (lassen sich noch nicht verbinden).",
    "Aufdrucke fremder Apps, Vereine oder Gyms.",
  ],
  mitbringen: [
    "Ersatz-Shirt, trockene rote Socken, zweites Paar Schuhe, Handtuch.",
    "Warme Jacke, Mütze und Handschuhe für zwischen den Takes (vor jedem Take ausziehen).",
    "Fusselrolle, Taschentücher (Nase im Winter), Wasser, etwas Süsses.",
  ],
  sport: [
    { sport: "Laufen", text: "die Grundgarderobe." },
    { sport: "Hybrid und Gym", text: "Ecru-T-Shirt oder -Tanktop, schwarze Shorts, rote Socken, flache Trainingsschuhe, Kreide an den Händen. Kein Gürtel mit Logo." },
    { sport: "Rennrad", text: "schlichtes Trikot (schwarz, navy oder ecru) ohne Teamlogos, schwarze Trägerhose oder Tights, rote Socken, weisser oder schwarzer Helm. Die Brille in Nahaufnahmen hochschieben." },
    { sport: "Mountainbike", text: "Ecru-Shirt oder dunkles Langarm, dunkle Shorts, rote Socken, Helm." },
    { sport: "Fussball", text: "neutrales Trainingsshirt in Ecru oder Weiss ohne Wappen, schwarze Hose, Stutzen in Signalrot. Die Mitspieler in dunklen Leibchen." },
    { sport: "Langlauf", text: "enges schwarzes Langarm oder dunkle Langlaufjacke, schwarze Tights, Mütze oder Stirnband in Signalrot (die Socken sieht man nicht)." },
    { sport: "Motocross", text: "die eigene Ausrüstung des Fahrers, nur mit seiner Einwilligung und der des Filmers. Sponsorenlogos nie formatfüllend." },
  ],
};
