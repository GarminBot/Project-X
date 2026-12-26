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
    /** Dieser Anteil am Anfang ist kurz und locker, danach gilt der normale lockere Umfang. */
    kurzAnteil: 1 / 3,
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
  /** Die Last je Sportart mit Stossbelastung (lib/lastJeSportart.ts, R-128). */
  lastJeSportart: {
    /** Hoechstens so viel mehr Minuten dieser Sportart als im Schnitt der letzten vier Wochen. */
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
} as const;
