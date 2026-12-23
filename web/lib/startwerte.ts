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
  },
} as const;
