// Die Startwerte der Stabilisierung — EINE Stelle, damit Fynn sie aendern kann, ohne dass
// jemand den Code dahinter lesen muss.
//
// ── DER ANLASS (Auftrag «Stabilisierung nach Audit», 22.12.2026) ────────────
// «Alle Zahlenwerte sind Startwerte und werden als Konfiguration angelegt, nicht hart
// codiert.» Die Regeln dahinter stehen in docs/TRAININGSWISSENSCHAFT.md (Register, Repo-Nummern
// R-120 bis R-126); hier stehen nur ihre Zahlen.
//
// Was hier NICHT steht: Werte eines Athleten. Die gehoeren ins Profil.
//
// Rein, ohne Import: jedes Modul darf es laden, auch die Werkzeug-Kette.

export const STARTWERTE = {
  /** Krankheit als Zustand (lib/krankheit.ts, lib/krankheitSperre.ts). */
  krankheit: {
    /** Der Wiedereinstieg dauert so lange wie die Krankheit, aber nie kuerzer oder laenger als das. */
    wiedereinstiegMinTage: 3,
    wiedereinstiegMaxTage: 14,
    /** Dieser Anteil am Anfang ist kurz und locker, danach locker mit dem Wochenumfang der naechsten Zeilen. */
    kurzAnteil: 1 / 3,
    /**
     * Der Wochenumfang danach als Anteil an seinem Schnitt (lib/wochenumfang.ts, Fynn 28.12.2026): so lange
     * wie der Wiedereinstieg der erste Wert, noch einmal so lange der zweite, dann wieder die normale
     * Steigerung. Nach einer Woche Krankheit also Woche 1 mit 60–70 %, Woche 2 mit 90–100 %. Nach Fieber
     * oder Zeichen unterhalb des Halses der tiefere Wert («vorsichtiger»). Aus der Praxis, keine Studienzahl.
     */
    umfangUnterhalb: [0.6, 0.9],
    umfangOberhalb: [0.7, 1],
    /** Was «kurz» heisst, in Minuten. Der Auftrag nennt keine Zahl: dieselbe wie nach einer Beschwerde. */
    kurzMaxMin: 45,
    /** Laenger krank: Intensitaet erst nach bestaetigter Abklaerung durch eine Fachperson. */
    abklaerungNachTagen: 10,
    /** Kommen Symptome so bald nach dem Ende des Wiedereinstiegs wieder, ist es ein Rueckfall. */
    rueckfallTage: 7,
    /** «Bis 48 h symptomfrei»: so viele volle Kalendertage ohne Symptom, bevor es wieder losgeht. */
    symptomfreiTage: 2,
    /** Oberhalb des Halses: so weit voraus bleibt die Intensitaet gesperrt. */
    oberhalbTage: 2,
    /** Die Frage «bist du wieder gesund», wenn keine Morgennachricht kommt: ab und bis zu dieser Stunde. */
    frageAbStunde: 10,
    frageBisStunde: 20,
  },
  /** Rueckfall, Sperrliste und Wiederaufbau (lib/beschwerden.ts, lib/bausteinSperre.ts). */
  beschwerde: {
    /** Zwei Rueckfaelle in derselben Region innert dieser Zeit: erst abklaeren, dann Intensitaet. */
    rueckfallFensterTage: 8 * 7,
    rueckfaelleBisAbklaerung: 2,
    /** So lange nach «frei» bleiben die Bausteine der Region gesperrt. */
    sperrlisteTage: 6 * 7,
    /** Wiederaufbau in einer Sportart mit Stossbelastung: die laengste Einheit je Woche, in Minuten. */
    wiederaufbauStufenMin: [30, 40, 50, 60],
    /** Auch wer vor der Verletzung nur kurz lief, darf im Wiederaufbau so lang laufen. */
    kuerzesteStufeMin: 20,
    /** So weit vor den Beginn zaehlt der laengste Lauf als «Stand vor der Verletzung». */
    standVorTage: 6 * 7,
    /** So lange nach dem Wiederaufbau darf der lange Lauf schneller als 10 % zu diesem Stand zurueck. */
    laengeNachholenTage: 8 * 7,
  },
  /**
   * Umrechnung eines Tests auf die Schwelle (lib/thresholds.ts TEST_PROTOKOLLE, lib/werkzeuge.ts).
   * Der reine 20-Minuten-Lauftest: Tempo durch 0.95, Puls mal 0.98 — bis zum 23.12.2026 galt 0.98
   * fuer beides, und die Schwelle war rund 8 bis 10 s/km zu schnell.
   */
  testfaktoren: {
    lauf20MinTempo: 0.95,
    lauf20MinPuls: 0.98,
    /** Was bis zu diesem Tag (einschliesslich) auf das Tempo des 20-Minuten-Lauftests angewandt wurde. */
    lauf20MinTempoAlt: 0.98,
    lauf20MinTempoAltBis: "2026-12-23",
    rad20MinLeistung: 0.95,
    radRampeLetzteMinute: 0.75,
  },
  /** Der Gespraechsfaden (lib/engines/gespraechsFaden.ts) und «Antwort zuerst» (lib/antwortZuerst.ts). */
  gespraech: {
    /** So weit zurueck stehen die schon gestellten Fragen im Faden. */
    fragenStunden: 48,
    /** So lange nach seiner Nachricht wartet eine automatische, solange die Antwort aussteht. */
    antwortZuerstSekunden: 120,
    /** So viele Beitraege sieht jeder Schreiber, der sich von selbst meldet (lib/proaktivVerlauf.ts, R-141)… */
    beitraege: 10,
    /** …aber keinen, der aelter ist: davor steht, was zaehlt, im Gedaechtnis. */
    beitraegeTage: 4,
    /** Was so kurz davor besprochen wurde, schreibt keiner nochmals (lib/engines/frageTor.ts, R-141). */
    themaStunden: 6,
    /** So lange ohne Antwort, dann ruht eine Frage (R-151). */
    frageRuhtNachStunden: 48,
    /** Seine Antwort zu einer Beschwerde gilt so lange, ausser die Stelle wurde wieder belastet. */
    antwortGiltTage: 3,
    /** So weit zurueck sucht das Frage-Tor nach schon gestellten Fragen. */
    fragenTage: 30,
    /** Derselbe Hinweis («früher ins Bett») kommt in so vielen Tagen hoechstens einmal (lib/engines/hinweise.ts, R-151). */
    hinweisTage: 7,
  },
  /** Offene Zusagen im Gespraechsfaden (lib/zusagen.ts): so lange zaehlt eine Regel ohne Ablauf als frisch, so viele Zeilen hoechstens. */
  zusagen: { frischTage: 14, zeilen: 8 },
  /**
   * Ihm fehlt ein Geraet, oder er ist unterwegs (lib/engines/geraetFehlt.ts). So weit voraus wird
   * der Plan danach abgesucht, und so lange gilt die Sperre, wenn er kein Ende nennt.
   *
   * Am letzten Tag einer Sperre fuers Rad fragt der Coach, ob wieder eines da ist (lib/radFrage.ts): nur nach einer, die
   * so viele Tage galt, denn «am Wochenende kein Rad» endet von selbst richtig. «Noch nicht» verlaengert um
   * `verlaengerungTage`, und so viele Tage nach dem Ende gehoert die Antwort noch zur Frage.
   */
  geraet: { blickTage: 14, fehltTage: 14, reiseTage: 7, frageAbTagen: 5, verlaengerungTage: 7, antwortTage: 2 },
  /** Aerobe Drift innerhalb einer Einheit (lib/execution.ts): nur aus langen lockeren Einheiten. */
  drift: {
    /** Kuerzer gibt es keine Aussage: auf 30 bis 60 Minuten misst die Zahl das Einlaufen, nicht die Ausdauer. */
    abMin: 90,
    /** So viel der Zeit braucht jede Haelfte. Traegt eine einzige lange Runde fast alles, gibt es keinen Vergleich. */
    haelfteMindestens: 1 / 3,
  },
  /** Woran die Auswertung misst (lib/massstab.ts): so viel daneben ist noch «eingehalten». */
  massstab: {
    toleranzProzent: { tempo: 2, puls: 2, watt: 5 },
  },
  /** Passt der Kontrollpuls zum vorgegebenen Tempo? (lib/kontrollwert.ts) */
  kontrollpuls: {
    /** Seine eigenen Einheiten der letzten Tage, ab so vielen Minuten, beim Laufen nur flache. */
    tage: 60,
    mindestMinuten: 20,
    flachHoehenmeterJeKm: 10,
    /** Aehnlich heisst: so nahe am vorgegebenen Tempo oder an den Watt. */
    aehnlichProzent: 5,
    mindestEinheiten: 3,
    /** So viel darf der erwartete Puls ueber dem Deckel liegen, je nachdem, woher er kommt. */
    spielraumProzent: { einheiten: 2, tabelle: 6 },
  },
  /** Das Aenderungsprotokoll des Plans (lib/planProtokoll.ts) und die Nachricht dazu (lib/planMeldung.ts). */
  planProtokoll: {
    aufbewahrenTage: 180,
    /** Gemeldet wird, was die naechsten Tage betrifft — so weit voraus schaut, wer trainiert. */
    meldenTage: 7,
    /** Hoechstens so viele Aenderungen einzeln; der Rest als Zahl. */
    meldenZeilen: 5,
    /** Fragt er «warum», steht so viel aus dem Protokoll im Kontext (lib/planWarum.ts). */
    erklaerenTage: 14,
    erklaerenZeilen: 10,
  },
  /** Nennt er einen Inhalt am falschen Tag, sucht die Pruefung ihn so weit voraus im Plan (lib/engines/planAussage.ts). */
  planAussage: {
    vorausTage: 14,
    /** So weit darf eine genannte Kadenz-Spanne neben der im Plan liegen, um dieselbe zu meinen. */
    kadenzNah: 10,
  },
  /** Der Entscheid vor dem Speichern (lib/planAenderung.ts). */
  planAenderung: {
    /** Lag die Woche schon ueber der Umfangsgrenze, haelt erst so viel MEHR eine Aenderung auf. */
    mehrMinutenAb: 15,
  },
  /** Der Schnitt, an dem die Steigerung haengt: seine letzten normalen Wochen (lib/wochenumfang.ts, Fynn 28.12.2026). */
  umfang: {
    /** So viele normale Wochen braucht der Schnitt. Fehlen sie in den letzten vier, schaut er weiter zurueck … */
    normaleWochen: 3,
    /** … hoechstens so weit. */
    fensterWochen: 8,
    /** Weniger als dieser Anteil des Ueblichen: eine Ausfallwoche, sie zaehlt nicht … */
    ausfallAnteil: 0.6,
    /** … ausser es sind mehr davon. Dann ist der tiefere Umfang sein neuer. */
    ausfallWochenMax: 2,
    /** Mehr Wochen am Stueck krank oder ausgefallen: die erste danach hoechstens so viel vom Schnitt … */
    zurueckAb: 0.6,
    /** … und je Woche hoechstens so viel vom Schnitt mehr. */
    zurueckSchritt: 0.3,
    /**
     * Der Weg zurueck nach einer Verletzung (R-162): er beginnt bei 60 % des Umfangs davor und steigt nach
     * jeder Woche, in der er mindestens diesen Anteil der Stufe trainierte …
     */
    stufeErreichtAnteil: 0.85,
    /** … so viele Wochen lang. Danach sagt der Schnitt wieder genug ueber ihn. */
    wegZurueckWochen: 12,
    /** Begann die Verletzung frueher als so viele Wochen vor dem Weg zurueck, zaehlt ihr «davor» nicht mehr. */
    davorHoechstensWochen: 12,
  },
  /** Die Last je Sportart mit Stossbelastung (lib/lastJeSportart.ts, R-128). */
  lastJeSportart: {
    /** Hoechstens so viel mehr Minuten dieser Sportart als im Schnitt seiner letzten normalen Wochen. */
    steigerungAnteil: 0.1,
    /** Bei wenig Umfang waeren 10 % nur ein paar Minuten: so viel mehr je Woche geht immer. */
    mindestSchrittMin: 15,
    /** Bis hierhin (Minuten je Woche, dreimal eine lockere halbe Stunde) braucht es keine Grenze. */
    sockelMin: 90,
    /** Rueckkehr in die Sportart: dieser Anteil am besten Vier-Wochen-Schnitt davor geht immer (wie R-07) … */
    rueckkehrAnteil: 0.6,
    /** … und so viele Wochen weit zaehlt «davor». */
    rueckkehrWochen: 12,
    /** Kuerzt der Code selbst: eine lockere Einheit nie unter so viele Minuten … */
    kuerzesteLockereMin: 30,
    /** … und die lange nie unter diesen Anteil ihrer geplanten Dauer. */
    langeMindestAnteil: 0.75,
  },
  /** Die Lastpruefung (lib/overload.ts, lib/massnahmeHorizont.ts, R-128): Umfang vor Dichte vor Intensitaet. */
  lastpruefung: {
    /** So viel weniger als geplant (oder als in der Woche davor, wenn das mehr war) ist das Ziel, in der Mitte von 10–20 % … */
    umfangWenigerAnteil: 0.15,
    /** … und ab so viel weniger reicht der Umfang: dann bleiben Dichte und Intensitaet, wie sie sind. */
    reichtAbAnteil: 0.1,
    /** Reicht er nicht, kommt die naechste harte Einheit hoechstens so viele Tage spaeter. */
    spaeterHoechstensTage: 2,
    /** Einmal am Tag, fruehestens ab dieser Stunde: vorher fehlt oft noch die Nacht … */
    abStunde: 10,
    /** … und fehlt sie dann immer noch, ab dieser Stunde ohne sie. */
    ohneNachtAbStunde: 18,
  },
  /** Ein einzelner grosser, geplanter Tag kuerzt nichts (lib/grosserTag.ts, R-128). */
  grosserTag: {
    /** So viel Mal die mittlere Last seiner uebrigen Trainingstage: ab da ist ein Tag gross. */
    faktor: 1.5,
    /** Aus so vielen Tagen stammt der Vergleich … */
    vergleichTage: 28,
    /** … mit mindestens so vielen anderen Trainingstagen. */
    mindestTage: 4,
    /** So viel der gemachten Minuten muss im Plan gestanden haben. */
    geplantAnteil: 0.75,
    /** Am Tag selbst und so viele Tage danach erfaehrt er es als Hinweis. */
    hinweisTage: 1,
  },
  /**
   * So viele Fahrtage bzw. gegebene harte Tage (Termin, Fahrtag, Aufzeichnung) hoechstens hintereinander,
   * wenn weder er noch sein Trainer etwas anderes vorgibt (lib/folgetage.ts, Validator 28).
   */
  folgetage: { fahrtage: 2, harteTage: 2 },
  /** Die Rueckfrage zwei Tage vor einem Fahrtag (lib/fahrtagPlanB.ts, R-111): nur vor dem ersten eines Blocks (Fynn, 26.12.2026). */
  fahrtagFrage: {
    /** So viele Tage ohne Fahrtag duerfen dazwischen liegen, damit zwei Fahrtage zum selben Block gehoeren. */
    pauseTage: 1,
    /** Dauert ein Block schon so lange, wird am ersten Fahrtag der Kalenderwoche wieder gefragt. */
    blockTage: 7,
  },
  /** Was eine Aufzeichnung falsch gemessen hat, zaehlt nicht zur Last (lib/messfehler.ts, R-128). */
  messfehler: {
    /** Vergessener Stopp: die letzte Runde dauert mindestens so viele Minuten … */
    standAbMin: 15,
    /** … kommt kaum vom Fleck … */
    standBisKmh: 1.5,
    /** … nach einer Einheit, die in Bewegung war … */
    standVorherKmh: 4,
    /** … und ihr Puls liegt hoechstens bei diesem Anteil des Schnitts. */
    standPulsAnteil: 0.85,
    /** Schneller ist im Schnitt einer ganzen Einheit niemand (km/h): dann stimmt der Weg nicht. */
    hoechstTempoKmh: { run: 25, ride: 60, swim: 8 },
    /** Ein Durchschnittspuls ausserhalb davon ist ein Fehler des Sensors. */
    pulsVon: 40,
    pulsBis: 220,
  },
  /** Traegt der Puls einer Einheit ohne Brustgurt ein Urteil (lib/pulsPruefung.ts, R-130)? */
  pulsPruefung: {
    /** So viele Runden mit Puls braucht es … */
    mindestRunden: 4,
    /** … von mindestens dieser Laenge … */
    mindestSekunden: 60,
    /** … die zusammen so viel der Einheit abdecken. */
    deckungProzent: 75,
    /** Am Anfang steigt der Puls ohnehin. Danach ist ein Sprung um so viele Schlaege … */
    einlaufSekunden: 300,
    sprungSchlaege: 20,
    /** … zwischen zwei Runden mit gleichem Tempo oder gleicher Leistung ein Messfehler. */
    gleichesTempoProzent: 7,
    gleicheWattProzent: 10,
    /** Liegt der Puls so nahe an der Schrittfrequenz, zaehlt die Uhr wohl Schritte … */
    schrittAbstand: 4,
    /** … wenn das in mehr als diesem Teil der Runden so ist. */
    schrittRundenProzent: 33,
    /** Fehlt die Schrittfrequenz, laesst sich das erst ab diesem Puls nicht mehr ausschliessen. */
    schrittbereichAb: 150,
  },
  /** Der Langzeitwert fuer Ruhepuls und HRV (lib/langzeitBasis.ts, R-129), der zweite Bezug neben der Norm der letzten Wochen. */
  langzeitBasis: {
    /** Verglichen wird der Schnitt so vieler Tage … */
    fensterTage: 28,
    /** … mit dem besten solchen Schnitt davor, aus insgesamt so vielen Tagen. */
    rueckblickTage: 182,
    /** Jeder Schnitt braucht so viele Tage mit einem Wert. */
    mindestWerte: 14,
    /** Ab so vielen Schlaegen ueber dem besten Ruhepuls … */
    ruhepulsSchlaege: 4,
    /** … oder so viel Prozent unter der besten HRV fragt der Coach einmal nach. Bei der Haelfte davon ist der Anlass vorbei. */
    hrvProzent: 10,
  },
  /** Was der Athlet an seinem Geraet sieht, aus den Aufzeichnungen (lib/messbar.ts). */
  messen: {
    fensterTage: 90,
    /** So viele Einheiten ohne eine einzige Messung heissen: er sieht die Groesse nicht. */
    mindestEinheiten: 5,
    /** Zeigt ein Geraet mehr daneben als das, ist es kein Versatz mehr. */
    versatzMaxProzent: 40,
    /** Um diesen Faktor unterscheiden sich schnelle Runden und Pausen in Tempo oder Leistung. */
    wechselFaktor: 1.25,
  },
  /** Plausibilitaet einer neuen Schwelle (lib/schwellenPruefung.ts). */
  schwelle: {
    /** Tempo und Leistung: mehr Abweichung gegenueber dem Vorwert heisst nachfragen. */
    maxAbweichungAnteil: 0.05,
    /** Schwellenpuls, in Schlaegen. */
    maxAbweichungPuls: 5,
    /** So viel darf der Puls gegen die Richtung der Leistung gehen, ohne dass es etwas heisst. */
    pulsRauschen: 2,
    /** So weit zurueck zaehlen die besten Leistungen. */
    vergleichTage: 8 * 7,
    /** So hart darf der erste Schwellenreiz nach einem Test hoechstens sein, sonst geht die Schwelle zurueck. */
    ersterReizRpeMax: 7,
    /** Um diesen Anteil (Mitte von 2 bis 3 %). */
    zurueckAnteil: 0.025,
  },
  /** Der Morgenbericht (lib/engines/wake.ts, lib/nachtNachreichen.ts). */
  morgenbericht: {
    /**
     * Spaetester Zeitpunkt, wenn der Athlet keinen gewaehlt hat. Gerechnet wird er in wake.ts
     * (drei Stunden Geduld, eine Stunde vor Fensterende): bei einer Wunschzeit bis 08:00 ist das
     * 11:00. Diese Zahl zeigt die Einstellung an.
     */
    spaetestens: "11:00",
    /** Bis zu dieser Stunde (Ortszeit) werden Nachtwerte nachgereicht, danach nicht mehr. */
    nachreichenBisStunde: 21,
  },
  /** Passt die eingegebene Anstrengung zum Puls? (lib/rpePruefung.ts, R-130) */
  rpePruefung: {
    /** Ab dieser Zahl («hart» bis «am Limit») passt ein Ø-Puls im Grundlagenbereich nicht dazu. */
    hochAb: 9,
    /** Bis zu dieser Zahl («sehr locker») passt ein Ø-Puls nahe der Schwelle nicht dazu. */
    tiefBis: 2,
    /** Nach einer so langen Einheit ist eine hohe Zahl trotz tiefem Puls normal (Ermuedung). */
    hoechstensMin: 150,
    /** Kuerzer als das sagt der Schnitt nichts: der Puls ist noch am Steigen. */
    mindestMin: 15,
  },
  /** Passen die Angaben vom Morgen zum Rest, und wie lange gelten sie? (lib/morgenPruefung.ts, R-130) */
  morgenPruefung: {
    /** So viele Messwerte der Nacht (HRV, Ruhepuls, Schlaf) braucht es, um etwas gegen ihn zu halten. */
    nachtwerteMindestens: 2,
    /** Ein so langer Trainingstag oder eine so harte Einheit davor erklaert hoechste Muedigkeit. */
    langerTagMin: 90,
    harteEinheitRpe: 8,
    /** Motivation 1 faellt auf, wenn alle anderen Angaben hoechstens so hoch sind (1 = gut). */
    andereBis: 2,
    /** Hat er eine Zahl bestaetigt, wird dieselbe so lange nicht nochmals hinterfragt. */
    bestaetigtGiltTage: 14,
    /** Fuer das Pensum heute zaehlt sein Stress von heute oder gestern. */
    stressGiltTage: 1,
    /** Fuer «zwei Tage in Folge» zaehlen heute und die zwei Tage davor (eine Luecke ist erlaubt). */
    signalGiltTage: 2,
  },
  /** Was der Coach sich merkt, und wie viel davon bei jeder Nachricht dabei ist (lib/engines/gedaechtnisStruktur.ts, memory.ts, R-131) */
  gedaechtnis: {
    /** Ein offener Pruefpunkt verfaellt nach vier Wochen (R-130). */
    pruefpunktTage: 4 * 7,
    /** Was einmal war, steht so lange im Gespraech, danach kommt es nur noch auf Nachfrage. */
    verlaufTage: 14,
    /**
     * Zeichen im Gespraech, ohne ein frisches Dokument: der feste Teil und was zur Frage passt.
     * Der Auftrag verlangt zusammen unter 5'000 (vorher bis 30'000).
     */
    grundZeichen: 4_000,
    frageZeichen: 900,
    /** Davon fuer die Stichworte dessen, was gilt und nicht hineinpasst. */
    verzeichnisZeichen: 600,
    /** Aerztliches, Gesundheit und Abmachungen bleiben, auch wenn der feste Teil voll ist. Erst hier ist Schluss. */
    garantiertZeichen: 8_000,
    /** So lang steht ein einzelner Eintrag hoechstens da, und so lang sein Kern, wenn nicht alles hineinpasst. */
    eintragZeichen: 900,
    kernZeichen: 240,
    /** Was seither umgestellt wurde, haengt so lang an der aelteren Notiz. */
    nachtragZeichen: 140,
    /** Ein eingelesenes Dokument steht so viele Tage ganz im Gespraech (alle zusammen bis zur zweiten Zahl), danach nur sein Anfang. */
    dokumentFrischTage: 3,
    dokumentVollZeichen: 12_000,
    dokumenteZeichen: 24_000,
    dokumentKurzZeichen: 200,
  },
  /** Seine Messreihen im Gespraech (lib/messreihen.ts, R-131): so viele Zeichen, so viele Werte je Groesse, und so viele, wenn er danach fragt. */
  messreihen: { zeichen: 900, werteJeReihe: 4, werteZurFrage: 24 },
  /**
   * Uhr-Schritte aus dem Plantext (lib/uhr/bauplan.ts, R-135): was der Text offenlaesst. Zeiten in Minuten,
   * ausser es steht anders da; zwei Zahlen sind unten und oben. Nennt der Text eine Zahl, gilt seine.
   */
  uhrSchritte: {
    /** Eine einzelne Zahl wird ein enges Band, eine Obergrenze ein Band darunter: auf der Uhr braucht ein Ziel zwei Grenzen. */
    band: { watt: 0.025, puls: 3, tempoSek: 5, deckelPuls: 0.12, deckelWatt: 0.25 },
    /** Formate der Einheitenfamilien im Trainingsdokument. */
    ausdauer: {
      steigerung: 20 / 60,
      steigerungPause: 1,
      antrittPause: 2,
      huegelPause: 2,
      sprintPauseRad: 3,
      freiePause: [2, 5],
      /** So kurz darf eine freie Pause werden, wenn die Belastung selbst nicht laenger ist. */
      kuerzestePause: 1,
      schwimmPause: [0.5, 2.5],
      /** Auslaufen einer harten Einheit, wenn Ein- und Auslaufen offen sind. */
      aus: [5, 15],
      /** Ein- oder Auslaufen einer leichten Einheit, genannt, aber ohne Dauer. */
      rahmen: [5, 10],
      rahmenKurz: [3, 5],
      /** «danach Lauf-ABC» ohne Dauer: so viel darf dafuer uebrig bleiben, sonst ist es ein Hinweis. */
      technik: [3, 15],
    },
    kraft: {
      /** Volle Pausen bei schweren Saetzen: 2–3 Min (Trainingsdokument, Maximalkraft). */
      schwer: [1.5, 3],
      voll: [2, 3],
      kurz: [0.5, 0.75],
      halten: [0.5, 1.5],
      sonst: [0.75, 2],
      runde: [1, 1.5],
      auf: [5, 10],
      aus: [3, 5],
      block: [5, 10],
      /** Sekunden je Wiederholung, je langsamer Wiederholung, und fuer einen Satz mindestens. */
      sekJeWdh: 4,
      sekJeWdhLangsam: 6,
      satzSek: 20,
      /** «max. Haltezeit»: die Uhr soll ihn nicht vorher in die Pause schicken (Sekunden). */
      maxHalten: 60,
      ohneMenge: 40,
      sekJeMeter: 1.2,
      sekJeKontakt: 8,
    },
  },
  /** Eine Auswertung pro Einheit (lib/auswertungReif.ts). */
  auswertung: {
    /** Sind mehrere Quellen verbunden, wartet die Auswertung, bis so lange nichts mehr kam. */
    ruheMin: 12,
    /** Laenger als das haelt eine fehlende Quelle die Auswertung nie auf (ab der ersten Aufzeichnung). */
    hoechstensMin: 40,
    /**
     * Ob eine Quelle eine Einheit ueblicherweise liefert, sagen die letzten Einheiten derselben
     * Sportart: so viele hoechstens, so viele mindestens, aus so vielen Tagen, und in diesem Anteil
     * davon war sie dabei.
     */
    gewohnheitEinheiten: 8,
    gewohnheitMinEinheiten: 2,
    gewohnheitTage: 42,
    gewohnheitAnteil: 0.5,
    /** Kuerzere Aufzeichnungen (Fehlstart, 0 Minuten) loesen keine Nachricht aus. */
    mindestMin: 2,
    /** So lange nach dem Eintreffen prueft jeder Takt eine liegengebliebene Einheit neu, auch ohne neuen Abruf. */
    nachlaufMin: 180,
    /** Am Renntag laenger: das Einlaufen wartet auf das Rennen, nach einem langen Tag bis zum naechsten Morgen (R-155). */
    nachlaufRenntagMin: 1800,
    /** So lange gilt die Temperatur der letzten Einheit als Anhaltspunkt fuer die naechste. */
    temperaturTage: 14,
    /**
     * So kalt und so warm ist es beim Training in Mitteleuropa je Monat ueblicherweise hoechstens
     * (°C, Januar zuerst). Nur um alte Fahrenheit-Zeilen zu erkennen (lib/wetterPlausibel.ts), nie
     * als Urteil ueber einen Wert, der sicher in °C geschrieben wurde.
     */
    temperaturMonat: [
      [-20, 16],
      [-20, 18],
      [-14, 23],
      [-8, 27],
      [-3, 31],
      [1, 35],
      [3, 38],
      [3, 37],
      [-2, 33],
      [-7, 27],
      [-13, 20],
      [-18, 16],
    ],
    /** Von Dezember bis Februar ist eine so hohe Zahl in einer alten Zeile nicht mehr zu deuten (°C oder °F). */
    temperaturZweifelAb: 12,
  },
  /**
   * Die Spanne um eine gerechnete Wettkampfzeit (lib/prognoseSpanne.ts, R-133). Der Auftrag
   * verlangt eine Spanne und nennt keine Breite. Diese hier folgen der Eichung der Prognose vom
   * 23.09.2026 (lib/eigenePrognose.ts: 5 und 10 km wenige Prozent, Halbmarathon 6, Marathon 6 bis
   * 8 Prozent neben zwei fremden Rechnungen) und sind an gelaufenen Wettkaempfen nachzustellen.
   */
  prognose: {
    /** Halbe Breite je Distanz, [Kilometer, Prozent]. Dazwischen wird interpoliert. */
    breite: [
      [5, 2.5],
      [10, 3],
      [21.0975, 5],
      [42.195, 7],
    ],
    /** Ist er die Strecke selbst so schnell gelaufen, ist die halbe Breite hoechstens so gross (Prozent). */
    breiteBelegt: 3,
    /** «So schnell»: die gelaufene Leistung erreicht diesen Anteil des Leistungswerts der Prognose. */
    belegtAb: 0.97,
    /** Das Tempo ist nur aus dem Puls geschaetzt: Prozentpunkte dazu, auf beiden Seiten. */
    zuschlagPuls: 3,
    /** Keine harte Leistung: die Zeit ist eine Untergrenze, Prozentpunkte dazu nach der schnellen Seite. */
    zuschlagUntergrenze: 5,
    /**
     * Hart, aber nicht voll gelaufen (ein Tempolauf im Training): Prozentpunkte dazu nach der
     * schnellen Seite. Voll heisst: bis zu so vielen Minuten mindestens dieser Anteil des
     * Maximalpulses im Schnitt, [Minuten, Anteil].
     */
    zuschlagNichtVoll: 3,
    vollAb: [
      [40, 0.9],
      [90, 0.87],
      [600, 0.83],
    ],
    /** Nur die hinterlegte Schwelle ist bekannt, kein Test und zu wenige Laeufe: halbe Breite (Prozent). */
    breiteSchwelle: 6,
    /** FTP aus einem Test, sonst geschaetzt oder uebernommen: halbe Breite (Prozent). */
    breiteFtpTest: 3,
    breiteFtpSonst: 6,
    /** Ein Test verdraengt die beste Aufzeichnung erst, wenn er um diesen Anteil besser ist (Rundung). */
    testVorsprung: 0.005,
  },
  /** Die Zielleiter (lib/zielleiter.ts, R-134) und die Tage vor einem Wettkampf (R-133). */
  zielleiter: {
    /** So viele Tage vor einem Wettkampf (Prioritaet A oder B) kein ungefragtes Urteil ueber das Ziel. */
    sperrfensterTage: 14,
    /** Eine Stufe umfasst so viele Testzyklen (dieselbe Zahl wie beim Zwischenziel, R-91). */
    zyklenJeStufe: 3,
    /** Und liegt mindestens so viele Prozent ueber dem guten Ende der heutigen Spanne, sonst waere sie keine. */
    stufeUeberSpanneProzent: 2,
    /** Hoechstens so viele Stufen, das Ziel eingerechnet. */
    maxStufen: 4,
    /** Jeder weitere Testzyklus bringt so viel vom vorherigen: ein Jahr zaehlt wie knapp sechs erste Zyklen. */
    abnahmeJeZyklus: 0.85,
    /** Weiter als so viele Testzyklen (rund ein halbes Jahr) wird nicht auf den Renntag hochgerechnet. */
    hochrechnungZyklen: 6,
    /** So lange dauert der Aufbau der Ausdauer fuer eine lange Strecke, wenn der Umfang mitwaechst (Wochen, frueh und spaet). */
    ausdauerWochen: [16, 24] as readonly [number, number],
    /** Ab so viel Ausdauerabschlag (Prozent) ist die Ausdauer der Hebel und nicht das Tempo. */
    ausdauerAbProzent: 3,
    /** Ab dieser Strecke (km) beweist die Schwelle allein nichts: ueber die Zeit entscheidet die Ausdauer. */
    ausdauerAbKm: 21,
    /** Mehr Hoehenmeter je Kilometer: die flach gerechnete Zeit gilt nicht. */
    maxHoehenmeterJeKm: 20,
  },
  /** Die Zeile zum Beitrag der Woche (lib/wochenbeitrag.ts, R-134). */
  wochenbeitrag: {
    /** Ab so vielen Minuten ist eine lockere Einheit die lange der Woche. Laufen: nur, wenn die Schwelle aus seinen Laeufen (lib/langerLauf.ts) fehlt. */
    langAbMin: { lauf: 75, rad: 120, sonst: 90 },
  },
  /** Das Sportprofil (lib/sportProfil.ts): was dort nicht schon einen eigenen Abschnitt hier hat. */
  sportProfil: {
    /** So viel zaehlt eine Radminute fuer Sehnen und Knochen gegenueber einer Laufminute (die Mitte von 50 bis 70 %) … */
    mskAnteilRad: 0.6,
    /** … und eine Schwimmminute gegenueber einer Radminute. */
    mskSchwimmenZuRad: 0.7,
    /** Motocross: Fahrtage und feste Ruhetage je Woche. */
    mxFahrtageJeWoche: 3,
    mxRuhetageJeWoche: 1,
    /** Eine Moto ohne Selbsteinschaetzung zaehlt so (von 10), ein Rennen um diesen Anteil mehr als ein Training. */
    mxRpeOhneAngabe: 8,
    mxRennaufschlag: 0.25,
    /**
     * Fitness: so viele Krafteinheiten je Woche mindestens (R-157, Entscheid Fynn 26.12.2026). Bis dahin
     * verlangte der Code dort keine, auch beim Ziel «stärker werden» nicht.
     */
    fitnessKraftJeWoche: 2,
    /** Eine Sportart ohne eigenes Profil: so viel mehr je Woche, so viele harte Tage in Folge, so viele Ruhetage. */
    allgemeinSteigerungAnteil: 0.1,
    allgemeinHarteTage: 1,
    allgemeinRuhetageJeWoche: 1,
  },
  /**
   * Die Aufnahme neuer Athleten (lib/aufnahme.ts, 26.12.2026): was gilt, solange ein Pflichtfeld fehlt,
   * und wie oft der Coach danach fragt. Alles gesetzt, nichts gemessen — nach den ersten zwanzig
   * neuen Konten pruefen.
   */
  aufnahme: {
    /** Dieselbe Frage kommt fruehestens nach so vielen Tagen wieder … */
    frageWiederholenTage: 7,
    /** … und hoechstens so oft. Danach bleibt die vorsichtige Vorgabe stehen, ohne weitere Frage. */
    frageHoechstens: 2,
    /** Minuten je Woche, mit denen gerechnet wird, solange der Umfang unbekannt ist (das untere Ende je Stufe). */
    startMinuten: { einsteiger: 60, amateur: 120, elite: 240 },
    /** Was «morgens», «mittags» und «abends» in der Einrichtung heissen (HH:MM; null = offen). */
    zeiten: { morgens: { ab: null, bis: "12:00" }, mittags: { ab: "11:00", bis: "15:00" }, abends: { ab: "17:00", bis: null } },
  },
  /** Die ersten zwei Wochen eines neuen Kontos (lib/kalibrierung.ts, 26.12.2026). */
  kalibrierung: {
    /** So lange kein Urteil ueber Form und Oekonomie, und kein Umfang ueber der Rampe. */
    tage: 14,
    /** Die Tests liegen in der zweiten Woche: Tag 8 bis 14 (der Tag der Einrichtung ist Tag 1). */
    testAbTag: 8,
    testBisTag: 14,
    /** Kein Test so viele Tage vor einem Wettkampf, und keiner am Tag danach. */
    wettkampfAbstandTage: 7,
    /** Zwischen zwei Tests liegen so viele Tage (zwei Zielsportarten). */
    testAbstandTage: 3,
    /** Dauer eines eingetragenen Tests samt Ein- und Auslaufen, und seine Arbeitszeit. */
    testMinuten: 60,
    testArbeitMin: 20,
    /** Laenger zurueck gilt die Zusammenfassung nicht mehr als Abschluss: dann entfaellt sie. */
    zusammenfassungBisTag: 28,
  },
  /** Die Zeit nach einem Rennen (lib/rennzeit.ts, R-155, 31.12.2026). Gesetzt, nicht gemessen. */
  rennzeit: {
    /** Zwischen diesen Anteilen der Renndistanz ist eine Aufzeichnung das ganze Rennen und sonst nichts. */
    distanzVon: 0.95,
    distanzBis: 1.15,
    /** Wo es keine Strecke sagt (Hyrox, Triathlon): kuerzer als dieser Anteil der Zielzeit war es nicht das ganze Rennen. */
    zielVon: 0.7,
    /** So genau stoppt man von Hand. Naeher am Ziel entscheidet die offizielle Zeit. */
    stoppuhrSek: 5,
    /** So lange steht ein gelaufenes Rennen im Kontext, mit einer offiziellen Zeit ein Jahr, und hoechstens so viele. */
    imKontextTage: 28,
    offiziellImKontextTage: 365,
    imKontextHoechstens: 4,
  },
  /** Kontext- und Kostenbudget (lib/modelRouting.ts, lib/llm/eingabeGrenze.ts, lib/kontextBudget.ts, R-137). */
  kosten: {
    /**
     * Darf der Chat von selbst auf das Ausweichmodell wechseln? AUS, bis Fynn Modell und Kosten gesehen hat
     * (26.12.2026: «bevor du das ki modell änderst …, frage mich zuerst»). Nur mit Fynns Ja auf true.
     */
    ausweichAn: false as boolean,
    /** Wenn eingeschaltet: ab diesem Anteil des Monatsbudgets laeuft der Chat dieses Kontos auf dem Ausweichmodell (CHAT_AUSWEICH in lib/llm/modelle.ts). */
    ausweichAb: 0.8,
    /** Luft fuer das Denken des Ausweichmodells: eine Obergrenze, bezahlt wird nur, was entsteht. */
    ausweichMaxTokens: 32_000,
    /** Kein Aufruf schickt mehr Eingabe als das (Token, geschaetzt). Darueber wird gekuerzt, notfalls nicht gesendet. */
    eingabeMax: 100_000,
    /** Zeichen je Token, vorsichtig: gemessen sind an echten Anfragen 3.0 bis 3.2 (20.12.2026). Weniger Zeichen heisst mehr geschaetzte Token. */
    zeichenJeToken: 2.8,
    /** Haiku 5.5 und Sonnet 5.5 zerlegen denselben Text in rund 60 % mehr Token: gemessen 1.91 Zeichen je Token. */
    zeichenJeTokenAnthropic: 1.8,
    /** Pauschalen in Token: ein Bild (20 A4-Seiten als Bilder brauchten 44'862), eine Tonaufnahme, eine Seite Text aus einem Dokument. */
    tokensJeBild: 2_300,
    tokensJeTon: 10_000,
    tokensJeDokumentseite: 1_200,
    /** So viele Seiten gelten, wenn sich ein Dokument nicht oeffnen liess. */
    dokumentSeitenUnbekannt: 40,
    /** Was beim Kuerzen immer bleibt: die neuesten Tage je Block, die letzten Nachrichten des Verlaufs, der Anfang eines Werkzeug-Ergebnisses (Zeichen). */
    tageMindestens: 14,
    verlaufMindestens: 6,
    ergebnisMindestens: 4_000,
    /** Zielgroesse des Gedaechtnisses im Chat-Kontext in Zeichen: gemessen und gezeigt, haelt nichts auf. */
    gedaechtnisZeichen: 5_000,
    /** Zielgroesse der Eingabe je Aufruf-Art in Token (lib/kontextBudget.ts). Wird gemessen und gezeigt, haelt nichts auf. */
    budget: {
      chat: 25_000,
      wochenplan: 60_000,
      umplanung: 30_000,
      morgen: 20_000,
      nachTraining: 20_000,
      uhrSchritte: 0,
    },
  },
} as const;
