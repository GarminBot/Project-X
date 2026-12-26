// Deterministische Nachbearbeitung des KI-Plans.
//
// WARUM ES DAS BRAUCHT — an echten Produktionsdaten belegt (13.08.2026):
// Ein Athlet hatte "Di und Do 19:30-21:00 Fussballtraining" als Wochenskelett
// vereinbart. Der erzeugte 14-Tage-Plan hielt das an den ERSTEN BEIDEN
// Terminen ein (Do 13.08., Di 18.08.) und ignorierte es danach vollstaendig:
// Do 20.08., Di 25.08., Do 27.08. und Di 01.09. trugen "Lockere Einheit".
// Ausserdem fehlte Sa 29.08. komplett — kein Eintrag, kein Ruhetag, einfach
// eine Luecke im Kalender.
//
// Bis hierher gab es dagegen nur `skelettAbgleich` (lib/skeleton.ts), und der
// BERICHTET die Abweichung bloss im Coach-Kontext, statt sie zu beheben. Eine
// Vereinbarung, die nur als Hinweis an das Modell weitergereicht wird, ist
// keine Vereinbarung — genau das hat der Athlet gemerkt.
//
// Arbeitsteilung wie im Rest des Projekts: die Regeln erzwingen die Struktur,
// die KI fuellt sie mit Inhalt. Diese Datei ist der erzwingende Teil.
import { decktFixenTerminAb, faelltAus, fixAusdruecklichAbgesagt, hatAusschluss, rolleZuSessionTyp, skelettFuerTag } from "./skeleton";
import type { Level } from "./framework";
import type { SkelettEintrag, TrainingSkeleton, WatchSport, Wochentag } from "@/db/schema";
import { shiftIsoDate, weekdayShortZurich } from "./time";
import { decktTerminAb, fixTerminAus, istAktiv, type GemeinsamerTermin } from "./partnerTermine";
import { sessionTypAusText } from "./gating";
import { QUALITAET_SESSION_TYPEN } from "./intensitaet";
import { zaehltZumUmfang } from "./pistentag";
import { ordneRenntag, type Renntage } from "./renntagPlan";

/** Das Minimum, das ein Plan-Eintrag mitbringen muss. */
export type NormalisierbarerTag = {
  date: string;
  day: string;
  title: string;
  detail: string;
  watchEligible: boolean;
  // WatchSport statt string: der Schreibpfad in lib/plan.ts baut daraus den
  // watchPlan, und ein aufgeweichter Typ wuerde die Sportart-Verengung dort
  // stillschweigend verlieren.
  watchSport?: WatchSport;
  slot?: "am" | "pm" | "ganztags" | null;
  sessionTyp?: string;
  /** Geplante Dauer in Minuten. 0 = Ruhetag. */
  durationMin?: number;
  /** Echte Arbeitszeit einer harten Einheit im Zielband (lib/reiz.ts). */
  arbeitMin?: number | null;
  /** Startzeit "HH:MM", null wenn nur der Tagesabschnitt feststeht. */
  startTime?: string | null;
  /**
   * Nur bei BESTEHENDEN Zeilen gesetzt (im Gespraech vereinbart, `pinned`).
   *
   * Sie duerfen inhaltlich nicht angetastet werden — der Athlet hat sich
   * darauf verlassen. Ihre STRUKTUR schon: ein falscher Wochentag ist reine
   * Anzeige, und ein fixer Vereinstermin gehoert auch neben eine vereinbarte
   * Einheit. Der Aufrufer erkennt an der id, dass er hier aktualisieren muss
   * statt einzufuegen.
   */
  id?: string;
};

/**
 * Der Text eines GEFUELLTEN Ruhetags — nicht eines gewollten.
 *
 * Ein vom Coach entschiedener Ruhetag traegt immer eine Begruendung ("nach dem
 * Spiel gestern Abend", "vor dem Auswaertsspiel morgen"). Dieser Satz sagt
 * nichts ueber den Tag aus, weil ueber den Tag niemand nachgedacht hat — er
 * ist damit der brauchbare Marker, um beides auseinanderzuhalten.
 *
 * BEWUSST NICHT MEHR "kein Loch darin": genau das war die Falschaussage. An
 * einem Tag, an dem schlicht nichts geplant wurde, IST es ein Loch, und der
 * Athlet las das Gegenteil — im belegten Fall sogar an einem Wettkampftag.
 */
export const RUHETAG_FUELLTEXT =
  "Hier steht nichts im Plan. Wenn du an dem Tag trainieren willst, sag mir Bescheid — dann trage ich etwas ein.";

/** Ist das ein gefuellter Ruhetag (kein vom Coach gewollter)? */
export const istFuellRuhetag = (detail: string | null | undefined): boolean =>
  typeof detail === "string" &&
  (detail.includes(RUHETAG_FUELLTEXT) || detail.includes("kein Loch darin"));

export type NormalisierungsBericht = {
  /** Tage, die gar keinen Eintrag hatten und als Ruhetag ergaenzt wurden. */
  ruhetageErgaenzt: string[];
  /** Tage, an denen ein fixer Skelett-Termin gefehlt hat und ergaenzt wurde. */
  fixErgaenzt: string[];
  /** Leere Tage, die aus dem Skelett (grundlage/athletik) gefuellt wurden statt als Ruhetag. */
  skelettErgaenzt: string[];
  /** Wettkampftage, die sonst als Ruhetag gefuellt worden waeren. */
  wettkampfErgaenzt: string[];
  /** Renntage, deren Zeilen der Code auf EINE Rennzeile gebracht hat (lib/renntagPlan.ts). */
  renntagGeordnet: string[];
  /** Zeilen, deren Wochentags-Label nicht zum Datum passte. */
  tageKorrigiert: string[];
  /** Tage, an denen AM/PM nach 8.4 getauscht wurde (Prioritaets-Einheit zuerst). */
  reihenfolgeGetauscht: string[];
  /** Einzel-Einheiten, deren Tagesabschnitt (am/pm) auf ganztags bereinigt wurde. */
  slotBereinigt: string[];
  /** Tage mit "nie vormittags", an denen eine Startzeit vor 12 Uhr entfernt wurde. */
  vormittagBereinigt: string[];
  /** Tage mit "hoechstens eine Einheit", an denen der feste Termin die eigene Einheit ersetzt hat. */
  fixErsetzt: string[];
};

/**
 * Regel 0c: an einem Tag, an dem der Athlet vormittags nicht kann, verliert
 * eine Einheit ihre Startzeit vor 12 Uhr — und eine EINZELNE Einheit ihren
 * Morgen-Slot.
 *
 * Bewusst nur das, was sich ohne Abwaegung beheben laesst: eine Einheit ohne
 * Uhrzeit bleibt dieselbe Einheit, nur ohne die falsche Stunde. Ein AM/PM-Paar
 * an so einem Tag bleibt stehen — welche der zwei Einheiten weichen muss, ist
 * eine Trainingsentscheidung; die Pruefung (pruefeVereinbarungen) meldet es,
 * und der Neuaufbau bekommt dafuer einen zweiten Versuch.
 *
 * Exportiert, weil sie einzeln pruefbar sein soll (tests); bis zum 12.11.2026
 * brauchte sie auch der rollende Tag, der nicht durch die ganze Normalisierung
 * lief. Zeilen MIT id sind vereinbart (gepinnt) und bleiben unangetastet — der
 * Athlet hat sie so gewollt.
 *
 * Seit dem 31.10.2026 auch fuer "harte Einheit erst ab 12 Uhr"
 * (intensitaetVormittag, Erich: "harte Laeufe nicht morgens im Dunkeln"): dort
 * gilt dasselbe nur fuer die harte Einheit. Ein Paar mit der harten Einheit am
 * Morgen bleibt auch hier stehen — sie mit der Abend-Einheit zu tauschen, wuerde
 * ein vereinbartes "morgens Lauf, abends Kraft" umdrehen.
 */
export function bereinigeVormittag<
  T extends { id?: string | null; date: string; slot?: string | null; startTime?: string | null; sessionTyp?: string | null; title?: string; detail?: string | null },
>(amTag: T[], skelett: TrainingSkeleton | null | undefined): boolean {
  const datum = amTag[0]?.date;
  if (!datum) return false;
  const tag = weekdayShortZurich(datum);
  const alles = hatAusschluss(skelett, tag, "vormittag");
  const nurHart = hatAusschluss(skelett, tag, "intensitaetVormittag");
  if (!alles && !nurHart) return false;
  const betroffen = (w: T) => alles || QUALITAET_SESSION_TYPEN.has(w.sessionTyp ?? sessionTypAusText(w.title ?? "", w.detail));
  let geaendert = false;
  for (const w of amTag) {
    if (w.id != null || !betroffen(w)) continue;
    const h = /^(\d{1,2}):\d{2}$/.exec((w.startTime ?? "").trim());
    if (h && Number(h[1]) < 12) {
      w.startTime = null;
      geaendert = true;
    }
  }
  if (amTag.length === 1 && amTag[0].id == null && amTag[0].slot === "am" && betroffen(amTag[0])) {
    (amTag[0] as { slot?: string | null }).slot = "ganztags";
    geaendert = true;
  }
  return geaendert;
}

/**
 * Fuellt Luecken und erzwingt die fixen Skelett-Termine.
 *
 * ZWEI REGELN, beide bewusst NICHT-DESTRUKTIV:
 *
 * 1. Jeder Tag im Zeitraum bekommt mindestens eine Zeile. Fehlt eine, steht
 *    dort ein ausdruecklicher Ruhetag. Ein Loch im Kalender ist fuer den
 *    Athleten nicht unterscheidbar von "die App hat es vergessen" — und im
 *    Soll-Ist-Abgleich taucht der Tag sonst gar nicht auf.
 *
 * 2. Ein Skelett-Eintrag mit rolle "fix" ist ein FREMDER Termin (Vereins-,
 *    Mannschaftstraining). Er wird nie verschoben und darf nie fehlen. Fehlt
 *    er an seinem Wochentag, wird er ERGAENZT — nicht ersetzt. Hat der Tag
 *    schon eine Einheit, entsteht daraus ein AM/PM-Paar mit dem fixen Termin
 *    am Abend: genau die Lage "morgens locker laufen, abends Vereinstraining",
 *    die ein Athlet mit festem Wochenplan tatsaechlich hat.
 *
 * 3. Ein LEERER Tag, fuer den das Skelett grundlage oder athletik vorsieht,
 *    wird damit gefuellt statt mit einem Ruhetag (R-35). Bis zum 07.09.2026 las
 *    diese Datei das Skelett nur fuer "fix" — die zwei Rollen, aus denen R-53
 *    die Zwischentage des MX-Athleten baut ("Rad Z1/Z2 und/oder Laufen Z1/Z2,
 *    Athletik nach Trainingsskelett"), fielen durch und wurden zu "Ruhetag".
 *    Genau das Fehlverhalten aus 16.4.4, eine Ebene tiefer. Nur leere Tage:
 *    WAS an einem belegten Tag steht, hat die Periodisierung entschieden.
 *    Laeuft VOR Regel 2, damit ein fixer Abendtermin daraus ein AM/PM-Paar
 *    macht statt den Tag zu belegen, bevor die Grundlage dran war.
 *
 * NICHT angetastet: "schluessel" und "ruhe". Ob ein Tag hart wird, haengt am
 * Wochenbudget (Abschnitt 1), das kennt diese Datei nicht — das entscheidet
 * die Periodisierung bzw. der Formel-Rueckfall (lib/planner.ts). Und ein
 * leerer Tag mit Rolle "ruhe" IST ein Ruhetag; Regel 1 liefert ihn ohnehin.
 */
export function normalisierePlan(
  workouts: NormalisierbarerTag[],
  opts: {
    /** Erster Tag des Zeitraums (ISO). */
    von: string;
    /** Anzahl Tage ab `von`. */
    tage: number;
    skelett?: TrainingSkeleton | null;
    /** Zeitzone des Athleten — bestimmt den Wochentag. */
    zeitzone?: string | null;
    /**
     * Level des Athleten — nur fuer Regel 3: Einsteiger bekommen aus einem
     * am/pm-Skelettpaar EINE Einheit (8.4, siehe skelettFuerTag). Fehlt es,
     * gilt "amateur", also das Paar.
     */
    level?: Level;
    /**
     * Bis zu welchem Tag Luecken mit Ruhetagen gefuellt werden. Ohne Angabe:
     * ueber das ganze Fenster (`tage`).
     *
     * ── WARUM DAS GETRENNT SEIN MUSS ────────────────────────────────────────
     * `tage` spannt sich in lib/plan.ts bis zur SPAETESTEN Vereinbarung, damit
     * auch eine weit entfernte gepinnte Zeile die Struktur-Korrektur bekommt.
     * Die Ruhetag-Fuellung darf aber NICHT so weit laufen: sagt der Athlet
     * "Social Ride jede Woche bis Mitte September", entstehen dazwischen
     * Dutzende Ruhetage, die niemand geplant hat.
     *
     * An echten Produktionsdaten belegt: ein Konto hatte 31 Planzeilen bis zum
     * 16.09., davon 19 Ruhetage — und ab dem 30.08. waren 15 von 18 Tagen
     * "Ruhetag". Das ist kein Trainingsplan, das ist ein Fuellmuster.
     */
    fuelleBisTag?: number;
    /**
     * Tage mit einem Wettkampf, Datum -> Name.
     *
     * ── DER FUND, DER DAS NOETIG MACHTE ────────────────────────────────────
     * Am 29.08. lag in der Datenbank ein "Ruhetag" mit dem Text "Kein
     * Training — bewusst frei. Erholung ist Teil des Plans, kein Loch darin."
     * An genau diesem Tag stand ein C-Wettkampf im Kalender. Der Coach WUSSTE
     * davon (er begruendet den Vortag ausdruecklich damit) und liess den
     * Spieltag selbst leer — woraufhin die Fuellung einen "bewusst frei"-Tag
     * darueberlegte.
     *
     * Damit zaehlte der Tag in der Wochensumme als null Minuten, im
     * Coach-Kontext als Ruhetag, und der Text behauptete woertlich "kein Loch
     * darin" — an einem Wettkampftag.
     */
    wettkampfTage?: Map<string, string>;
    /**
     * Die Rennen und was die Regel zum Aufwaermen ueber den Athleten braucht (R-155): ein Renntag ist EINE
     * Zeile, das Rennen, mit dem Einlaufen in ihrem Text.
     */
    renntage?: Renntage;
    /**
     * Gemeinsame Termine im Fenster — Verabredungen mit einem Trainingspartner
     * und Clublaeufe (AUFTRAG-TRAININGSPARTNER.md 3.1). Sie werden wie ein
     * fixer Skelett-Termin behandelt: fehlt am Tag eine Einheit, die sie
     * traegt, wird sie ERGAENZT, nie ersetzt. Aufgeloest kommen sie aus
     * lib/partnerRepo.ts (ladeGemeinsameTermine); ins Skelett wird nichts
     * geschrieben — dieselbe Quelle wie das Overlay in ladePlanSicht.
     */
    termine?: GemeinsamerTermin[];
  },
): { workouts: NormalisierbarerTag[]; bericht: NormalisierungsBericht } {
  const wettkampfTage = opts.wettkampfTage ?? new Map<string, string>();
  const bericht: NormalisierungsBericht = {
    ruhetageErgaenzt: [],
    wettkampfErgaenzt: [],
    renntagGeordnet: [],
    fixErgaenzt: [],
    skelettErgaenzt: [],
    reihenfolgeGetauscht: [],
    tageKorrigiert: [],
    slotBereinigt: [],
    vormittagBereinigt: [],
    fixErsetzt: [],
  };
  // ── AUF DAS FENSTER BESCHNEIDEN ──────────────────────────────────────────
  //
  // Ohne das liefen Modell-Tage jenseits von `tage` an JEDER Regel vorbei und
  // wurden trotzdem gespeichert: in Produktion entstanden so 21 statt 14 Tage,
  // und die sieben ueberzaehligen hatten weder Ruhetag-Fuellung noch fixe
  // Termine. Bestehende (vereinbarte) Zeilen bleiben, auch wenn sie weiter
  // vorn liegen — sie zu loeschen waere Datenverlust, nicht Aufraeumen.
  const bis = shiftIsoDate(opts.von, opts.tage - 1);
  const raus = workouts.filter((w) => w.id != null || (w.date >= opts.von && w.date <= bis));
  // Ohne Angabe wie bisher: ueber das ganze Fenster fuellen.
  const fuelleBis = Math.min(opts.fuelleBisTag ?? opts.tage, opts.tage);

  // Fixe Termine je Wochentag. Mehrere am selben Tag sind erlaubt (z.B.
  // Vereinstraining plus ein zweiter fester Termin).
  const fixeProTag = new Map<Wochentag, SkelettEintrag[]>();
  for (const e of opts.skelett?.eintraege ?? []) {
    if (e.rolle !== "fix") continue;
    const liste = fixeProTag.get(e.tag) ?? [];
    liste.push(e);
    fixeProTag.set(e.tag, liste);
  }

  for (let i = 0; i < opts.tage; i++) {
    const datum = shiftIsoDate(opts.von, i);
    // Kein Zeitzonen-Argument noetig: weekdayShortZurich rechnet den Wochentag
    // aus dem DATUMS-LABEL (Date.UTC auf Jahr/Monat/Tag), nicht aus einem
    // Zeitpunkt — der Wochentag eines Kalendertags ist ueberall derselbe.
    const tag = weekdayShortZurich(datum) as Wochentag;
    let amTag = raus.filter((w) => w.date === datum);

    // Ein Renntag zuerst: danach gelten fuer die eine Rennzeile dieselben Regeln wie fuer jede andere.
    if (opts.renntage) {
      const geordnet = ordneRenntag(amTag, datum, opts.renntage, i < fuelleBis);
      if (geordnet !== amTag) {
        (amTag.length === 0 ? bericht.wettkampfErgaenzt : bericht.renntagGeordnet).push(datum);
        for (const w of amTag) if (!geordnet.includes(w)) raus.splice(raus.indexOf(w), 1);
        for (const w of geordnet) if (!amTag.includes(w)) raus.push(w);
        amTag = geordnet;
      }
    }

    // ── Regel 0: das Wochentags-Label folgt dem Datum ─────────────────────
    //
    // Es kam bisher ungeprueft vom Modell, und in Produktion stimmten 4 von 20
    // Labels nicht: der 20.08. stand als "Mi", ist aber ein Donnerstag. Auf
    // /plan las sich das als verschobene Woche. Das Datum ist die Wahrheit,
    // das Label reine Anzeige — es gibt keinen Fall, in dem die Modellangabe
    // besser waere.
    for (const w of amTag) {
      if (w.day !== tag) {
        w.day = tag;
        bericht.tageKorrigiert.push(datum);
      }
    }

    // ── Regel 0b: eine EINZELNE Einheit traegt keinen Tagesabschnitt ──────
    //
    // GLM-5.3-Flash fuellt das nullable Pflichtfeld `slot` in 2 von 2
    // Plan-Livetests (27.08.2026) mit "am" — auch an Tagen mit genau einer
    // Einheit, entgegen der Schema-Beschreibung ("NUR setzen, wenn zwei
    // Einheiten"). Ein einzelner "AM"-Eintrag wuerde auf /plan als halber
    // Doppeltag angezeigt und koennte die 8.4-Invariante (ein Tag hat EINE
    // Einheit oder ein AM/PM-Paar) an anderen Stellen verwirren. Das Datum
    // ist die Wahrheit, der Slot einer Einzel-Einheit reine Fiktion.
    //
    // VOR Regel 2 mit Absicht: ergaenzt die einen fixen Abend-Termin, setzt
    // sie die bestehende Einheit ohnehin wieder auf "am" — dann ist das Paar
    // echt und der Slot verdient.
    if (amTag.length === 1 && (amTag[0].slot === "am" || amTag[0].slot === "pm")) {
      amTag[0].slot = "ganztags";
      bericht.slotBereinigt.push(datum);
    }

    // Regel 0c: "nie vormittags" — vereinbarte (gepinnte) Zeilen ausgenommen,
    // ihr Inhalt bleibt unangetastet (siehe lib/plan.ts, wendePlanAn).
    if (bereinigeVormittag(amTag, opts.skelett)) bericht.vormittagBereinigt.push(datum);

    // ── Regel 3: leerer Tag, aber das Skelett sieht Grundlage/Athletik vor ──
    //
    // Nur innerhalb des Fuell-Fensters (wie Regel 1) und nie an einem
    // Wettkampftag — dort ist der Wettkampf der Inhalt, nicht die Grundlage.
    // VOR Regel 2, damit ein fixer Termin danach ein AM/PM-Paar daraus macht.
    if (amTag.length === 0 && i < fuelleBis && !wettkampfTage.has(datum)) {
      const vorgesehen = skelettFuerTag(opts.skelett ?? null, tag, opts.level ?? "amateur").filter(
        (e) => e.rolle === "grundlage" || e.rolle === "athletik",
      );
      for (const e of vorgesehen) {
        // blockwoche/taper sind fuer diese zwei Rollen ohne Belang
        // (grundlage -> z1z2, athletik -> kraft). Der Taper-Fall "Athletik
        // wird locker" braeuchte die Saisonlage, die hier nicht vorliegt — ein
        // LEERER Tag im Taper ist selten, weil das Modell den Taper
        // ausdruecklich plant. Dieselbe Abbildung wie der Formel-Rueckfall,
        // nicht nachgebaut.
        const typ = rolleZuSessionTyp(e.rolle, { blockwoche: false, taper: false });
        const eintrag: NormalisierbarerTag = {
          date: datum,
          day: tag,
          title: skelettTitel(e, typ),
          detail: e.hinweis
            ? `${e.hinweis} — aus deinem Wochenskelett (R-35). Umfang und Inhalt legt der Coach fest.`
            : "Aus deinem Wochenskelett (R-35). Umfang und Inhalt legt der Coach fest.",
          // Ohne Struktur und Dauer nichts fuer die Uhr; die Dauer bleibt
          // ehrlich offen, bis der Coach die Einheit fuellt — eine geratene
          // Zahl saehe in der Wochensumme aus wie eine geplante.
          watchEligible: false,
          sessionTyp: typ,
          slot: vorgesehen.length > 1 && e.slot ? e.slot : "ganztags",
        };
        raus.push(eintrag);
        amTag.push(eintrag);
      }
      if (vorgesehen.length > 0) bericht.skelettErgaenzt.push(datum);
    }

    // ── Regel 2: fixer Termin fehlt? ──────────────────────────────────────
    //
    // Skelett-Termine (Vereinstraining) UND gemeinsame Termine (Verabredung,
    // Clublauf) — ueber DIESELBE Pruefung wie der Einzeltag-Weg
    // (fehlendeFixTermine, unten). Eine zweite Kopie waere genau die Drift,
    // die dieses Projekt schon mehrfach eingefangen hat.
    const termineAmTag = (opts.termine ?? []).filter((t) => t.datum === datum);
    // Ein fester Termin, der an DIESEM Datum ausfaellt (Trainer hat abgesagt),
    // wird nicht erzwungen — sonst kam er mit jeder Neuplanung zurueck
    // (24.09.2026).
    const fixeHeute = (fixeProTag.get(tag) ?? []).filter((e) => !faelltAus(opts.skelett, datum, e));
    for (const fehlt of fehlendeFixTermine(amTag, fixeHeute, termineAmTag)) {
      // "HOECHSTENS EINE EINHEIT" UND EIN FESTER TERMIN: der Termin ist die
      // Einheit. Ein Paar daraus zu machen, braeche die Abmachung im Code
      // selbst — und an einem "nie vormittags"-Tag rutschte die eigene Einheit
      // dabei auf den Morgen (Pruefer-Befund 26.10.2026). Vereinbarte
      // (gepinnte) Zeilen bleiben, wie immer.
      if (hatAusschluss(opts.skelett, tag, "doppel")) {
        // Ein Rennen weicht keinem Termin: es ist die Einheit des Tages.
        const eigene = amTag.filter((x) => x.id == null && x.sessionTyp !== "wettkampf");
        for (const w of eigene) {
          raus.splice(raus.indexOf(w), 1);
          amTag.splice(amTag.indexOf(w), 1);
        }
        if (eigene.length > 0 && !bericht.fixErsetzt.includes(datum)) bericht.fixErsetzt.push(datum);
      }
      // EIN RUHETAG IST KEINE EINHEIT, neben der der Termin stehen koennte.
      // Plant das Modell den Tag frei, sagt es: nichts Eigenes. Der Termin ist
      // dann der Tag. Vorher entstand ein Paar "morgens Ruhetag, abends
      // Matchli" (Fynn, 11.11.2026, Neuaufbau vom 30.10.). Vereinbarte
      // (gepinnte) Zeilen bleiben, wie immer.
      const ruhe = amTag.filter(
        (x) => x.id == null && (x.sessionTyp === "ruhe" || (x.durationMin === 0 && /\bruhe/i.test(x.title))),
      );
      if (ruhe.length > 0 && ruhe.length === amTag.length) {
        for (const w of ruhe) {
          raus.splice(raus.indexOf(w), 1);
          amTag.splice(amTag.indexOf(w), 1);
        }
        if (!bericht.fixErsetzt.includes(datum)) bericht.fixErsetzt.push(datum);
      }
      // Hat der Tag schon eine Einheit, wird daraus ein AM/PM-Paar. Der fixe
      // Termin ist praktisch immer abends (Vereinstraining), die geplante
      // Einheit wandert entsprechend auf den Morgen — es sei denn, der Termin
      // traegt eine Uhrzeit am Vormittag.
      const abends = !fehlt.startTime || Number(fehlt.startTime.slice(0, 2)) >= 12;
      const eintrag: NormalisierbarerTag = {
        date: datum,
        day: tag,
        title: fehlt.titel,
        detail: fehlt.detail,
        // Ein fremder Termin gehoert nie auf die Uhr: wir kennen weder Inhalt
        // noch Struktur, und der Verein bzw. Club plant ihn, nicht wir. Die
        // eigene Einheit an einer Verabredung bekommt ihre Struktur erst vom
        // Coach — bis dahin ebenfalls nicht.
        watchEligible: false,
        sessionTyp: fehlt.sessionTyp,
        durationMin: fehlt.dauerMin,
        startTime: fehlt.startTime,
        slot: amTag.length > 0 ? (abends ? "pm" : "am") : "ganztags",
      };
      if (amTag.length > 0) {
        for (const w of amTag) if (!w.slot || w.slot === "ganztags") w.slot = abends ? "am" : "pm";
      }
      raus.push(eintrag);
      amTag.push(eintrag);
      bericht.fixErgaenzt.push(datum);
    }

    // ── Regel 1: gar nichts an diesem Tag? ────────────────────────────────
    //
    // Nur innerhalb des Fuell-Fensters. Jenseits davon bleibt der Tag LEER —
    // eine weit entfernte Vereinbarung soll die Struktur-Korrektur bekommen,
    // aber keine drei Wochen Ruhetage nach sich ziehen.
    if (amTag.length === 0 && i < fuelleBis) {
      const wettkampf = wettkampfTage.get(datum);
      if (wettkampf) {
        // EIN WETTKAMPFTAG IST NIE EIN RUHETAG. Er ist die Belastung des
        // Tages — mit null Minuten in der Wochensumme und "bewusst frei" im
        // Text waere er in jeder Auswertung falsch.
        //
        // Kein Ausdenken einer Einheit: der Wettkampf IST der Inhalt, wir
        // kennen weder Anstosszeit noch Dauer genau. 90 Minuten ist die
        // dokumentierte Schaetzung wie beim fixen Vereinstermin.
        raus.push({
          date: datum,
          day: tag,
          title: wettkampf,
          detail: "Wettkampf aus deinem Kalender. Der Tag gehört ihm, dazu kommt keine weitere Einheit.",
          watchEligible: false,
          sessionTyp: "fix",
          durationMin: 90,
          slot: "ganztags",
        });
        bericht.wettkampfErgaenzt.push(datum);
        continue;
      }
      raus.push({
        date: datum,
        day: tag,
        title: "Ruhetag",
        detail: RUHETAG_FUELLTEXT,
        watchEligible: false,
        sessionTyp: "ruhe",
        durationMin: 0,
        slot: "ganztags",
      });
      bericht.ruhetageErgaenzt.push(datum);
    }
  }

  erzwingeReihenfolge(raus, bericht);
  raus.sort((a, b) => (a.date === b.date ? slotRang(a.slot) - slotRang(b.slot) : a.date < b.date ? -1 : 1));
  return { workouts: raus, bericht };
}

/**
 * Abschnitt 8.4: bei zwei Einheiten am selben Tag gehoert die PRIORITAETS-
 * Einheit ZUERST.
 *
 * Begruendung aus dem Dokument: vorermuedete Beine durch vorheriges
 * Krafttraining verschlechtern die Qualitaet der intensiven Einheit
 * nachweislich. Genau danach gefragt hat der Athlet das Gegenteil als Beispiel
 * genannt ("Krafttraining vor einem Longrun") und sich dann ausdruecklich fuer
 * die Dokument-Reihenfolge entschieden.
 *
 * Bis hierher stand das nur als Satz im Planungs-Prompt — also als Bitte an
 * das Modell. Dieselbe Klasse wie das Wochenskelett: eine Regel, die nur
 * mitgeteilt wird, gilt nicht.
 *
 * NICHT angetastet werden Tage mit einem FIXEN Termin: ein Vereinstraining um
 * 19:30 laesst sich nicht auf den Morgen ziehen, nur weil die Theorie es
 * schoener faende. Dort gilt die Realitaet.
 */
function erzwingeReihenfolge(workouts: NormalisierbarerTag[], bericht: NormalisierungsBericht): void {
  const proTag = new Map<string, NormalisierbarerTag[]>();
  for (const w of workouts) {
    if (w.slot !== "am" && w.slot !== "pm") continue;
    const liste = proTag.get(w.date) ?? [];
    liste.push(w);
    proTag.set(w.date, liste);
  }

  for (const [datum, paar] of proTag) {
    if (paar.length !== 2) continue;
    if (paar.some((w) => w.sessionTyp === "fix" || w.sessionTyp === "wettkampf")) continue; // fremder Termin oder Rennen, feste Uhrzeit

    const morgens = paar.find((w) => w.slot === "am");
    const abends = paar.find((w) => w.slot === "pm");
    if (!morgens || !abends) continue;

    // Tauschen nur, wenn abends die Prioritaets-Einheit steht UND morgens die
    // nachrangige. Zwei gleichwertige Einheiten laesst die Regel in Ruhe.
    if (istPrioritaet(abends) && istNachrangig(morgens)) {
      morgens.slot = "pm";
      abends.slot = "am";
      bericht.reihenfolgeGetauscht.push(datum);
    }
  }
}

/** Schwelle/HIT — die Einheit, um die herum der Tag gebaut wird. */
function istPrioritaet(w: NormalisierbarerTag): boolean {
  if (w.sessionTyp === "hit" || w.sessionTyp === "schwelle") return true;
  return /schwelle|intervall|tempo|hit|vo2|longrun|langer lauf|längerer lauf/i.test(`${w.title} ${w.detail}`);
}

/** Kraft/Athletik — vorermuedet sie die Beine, leidet die harte Einheit. */
function istNachrangig(w: NormalisierbarerTag): boolean {
  if (w.sessionTyp === "athletik" || w.sessionTyp === "kraft") return true;
  return /kraft|athletik|stabi|core|gym/i.test(`${w.title} ${w.detail}`);
}

function slotRang(slot: NormalisierbarerTag["slot"]): number {
  return slot === "am" ? 0 : slot === "pm" ? 2 : 1;
}

/** Titel einer aus dem Skelett gefuellten Grundlage-/Athletik-Einheit. */
function skelettTitel(e: SkelettEintrag, typ: string): string {
  const sport = e.sport ? e.sport.charAt(0).toUpperCase() + e.sport.slice(1) : "";
  if (typ === "kraft") return sport ? `Athletik (${sport})` : "Athletik";
  return sport ? `${sport} Grundlage (Z1/Z2)` : "Lockere Grundlage (Z1/Z2)";
}

function fixTitel(fix: SkelettEintrag): string {
  if (fix.hinweis) {
    // "Fussballtraining 19:30–21:00" -> "Fussballtraining (fix)". Die Uhrzeit
    // steht im detail, im Titel wuerde sie die Planansicht nur zumuellen.
    const ohneZeit = fix.hinweis.replace(/\s*\d{1,2}[:.]\d{2}\s*[–\-—]\s*\d{1,2}[:.]\d{2}\s*/g, " ").trim();
    if (ohneZeit) return `${ohneZeit} (fix)`;
  }
  return fix.sport ? `${fix.sport} (fix)` : "Fester Termin";
}

/**
 * Deckt ein vorhandener Eintrag den fixen Termin ab?
 *
 * Bewusst grosszuegig: das Modell schreibt mal "Fussballtraining", mal
 * "Fussballtraining (fix)", mal "Vereinstraining Fussball". Alle drei meinen
 * denselben Termin, und ein zweiter Eintrag daneben waere ein Duplikat im
 * Plan des Athleten — schlimmer als eine leicht abweichende Formulierung.
 */
/**
 * Fehlt an diesem Wochentag ein fixer Termin in den vorhandenen Zeilen?
 *
 * Exportiert, damit der EINZELTAG-Weg (lib/planEditTool.ts) dieselbe Pruefung
 * benutzt wie die Neuplanung. Eine zweite Kopie waere genau die Drift, die
 * dieses Projekt schon mehrfach eingefangen hat.
 *
 * ZWEI QUELLEN seit dem Trainingspartner-Feature: das Skelett (Vereinstraining)
 * und die gemeinsamen Termine (Verabredung mit einem Partner, Clublauf).
 * Letztere werden hier ERZWUNGEN, nicht kopiert — die Zeile im Plan ist die
 * eigene Einheit des Athleten an diesem Termin, die Verabredung selbst bleibt
 * in ihrer Tabelle (AUFTRAG-TRAININGSPARTNER.md 3.1).
 */
export type FixErgaenzung = {
  titel: string;
  detail: string;
  startTime: string | null;
  /** Vereinstraining: 90 Min als Schaetzung; gemeinsamer Termin: seine Dauer. */
  dauerMin: number;
  /** "fix" fuer fremde Termine; die eigene Einheit an einer Verabredung traegt ihre Struktur. */
  sessionTyp: "fix" | "z1z2" | "hit" | "kraft";
  quelle: "skelett" | "termin";
};

/**
 * ALLE fehlenden fixen Termine eines Tages — aus dem Skelett (Vereinstraining)
 * und aus den gemeinsamen Terminen (Verabredung, Clublauf). Die eine Pruefung
 * fuer Neuplanung (normalisierePlan) und Einzeltag (ergaenzeFixenTermin).
 * Abgesagte Termine stehen nicht mehr an und werden nicht erzwungen.
 */
export function fehlendeFixTermine(
  vorhanden: { title: string; detail?: string | null; sessionTyp?: string | null; startTime?: string | null }[],
  fixeDesTages: SkelettEintrag[],
  termineDesTages: GemeinsamerTermin[],
): FixErgaenzung[] {
  const heraus: FixErgaenzung[] = [];
  for (const e of fixeDesTages) {
    if (e.rolle !== "fix") continue;
    // EIN FREIWILLIGER TERMIN WIRD NICHT ERZWUNGEN ("Matchli (freiwillig)"): ob er
    // diese Woche drin steht, entscheidet die Planung. Bis zum 16.11.2026 haengte
    // die Normalisierung Fynns Matchli jede Woche mit 90 Min an, und "clear" im
    // Edit-Werkzeug setzte es sofort wieder ein (ergaenzeFixenTermin, derselbe Weg).
    if (e.freiwillig) continue;
    const abgedeckt = vorhanden.some((w) =>
      decktFixenTerminAb({ title: w.title, detail: w.detail ?? "", sessionTyp: w.sessionTyp ?? undefined } as NormalisierbarerTag, e),
    );
    if (abgedeckt) continue;
    // Sagt eine Zeile des Tages ausdruecklich, dass der Termin ausfaellt
    // ("Ruhetag — Fussballtraining vom Trainer abgesagt"), wird er nicht
    // wieder angehaengt: das Modell wusste es (Gedaechtnis, Chat), und die
    // Normalisierung ueberstimmte es (24.09.2026).
    if (vorhanden.some((w) => fixAusdruecklichAbgesagt(w, e))) continue;
    heraus.push({
      titel: fixTitel(e),
      detail: e.hinweis ? `${e.hinweis} — fester Termin aus deinem Wochenplan.` : "Fester Termin aus deinem Wochenplan.",
      startTime: null,
      dauerMin: 90,
      sessionTyp: "fix",
      quelle: "skelett",
    });
  }
  for (const t of termineDesTages) {
    if (!istAktiv(t)) continue;
    // Auch die in DIESEM Durchlauf ergaenzten Zeilen zaehlen: zwei Termine mit
    // derselben Uhrzeit ergeben eine Einheit, nicht zwei.
    const alle = [...vorhanden, ...heraus.map((h) => ({ title: h.titel, detail: h.detail, startTime: h.startTime }))];
    if (alle.some((w) => decktTerminAb(w, t))) continue;
    const f = fixTerminAus(t);
    heraus.push({ ...f, quelle: "termin" });
  }
  return heraus;
}

export function fehlenderFixTermin(
  vorhanden: { title: string; detail?: string | null; sessionTyp?: string | null; startTime?: string | null }[],
  skelett: TrainingSkeleton | null | undefined,
  wochentag: string,
  /** Gemeinsame Termine DIESES Tages (lib/partnerRepo.ts ladeGemeinsameTermine). */
  termine: GemeinsamerTermin[] = [],
  /** Das Datum — nur damit ein einmaliger Ausfall (skelett.ausfaelle) greift. */
  datum?: string,
): FixErgaenzung | null {
  const fixe = (skelett?.eintraege ?? []).filter(
    (e) => e.rolle === "fix" && e.tag === wochentag && !(datum && faelltAus(skelett, datum, e)),
  );
  return fehlendeFixTermine(vorhanden, fixe, termine)[0] ?? null;
}

// passtZumFixen stand hier. Die Regel liegt jetzt als decktFixenTerminAb in
// lib/skeleton.ts — es gab eine zweite, abweichende Fassung in
// lib/planSanity.ts, und die beiden gaben fuer denselben Skeletteintrag
// verschiedene Antworten.

/**
 * Geplanter Wochenumfang je Kalenderwoche — DETERMINISTISCH gerechnet.
 *
 * Der Nutzer meldete: "zeit steht im training und wird nicht beruecksichtigt".
 * Zurecht: die Dauer stand nur im Fliesstext, es gab nirgends eine Summe und
 * damit auch keinen Abgleich mit dem vereinbarten Wochenbudget. Ein Modell,
 * das 14 Einzeltage schreibt, rechnet die Woche nicht nach.
 *
 * Die Summe wird hier gerechnet und dem Coach als fertige Zahl gegeben —
 * dieselbe Arbeitsteilung wie bei Trainingslast und Ueberlastung.
 *
 * Tage ohne Dauerangabe zaehlen als 0 und werden separat ausgewiesen, damit
 * eine niedrige Summe nicht faelschlich nach wenig Training aussieht.
 */
export function wochenSummen(
  workouts: { date: string; title?: string | null; durationMin?: number | null; sessionTyp?: string | null }[],
): { montag: string; minuten: number; einheiten: number; ohneDauer: number; tage: number }[] {
  const proWoche = new Map<string, { minuten: number; einheiten: number; ohneDauer: number; tage: Set<string> }>();
  for (const w of workouts) {
    const mo = montagVon(w.date);
    const e = proWoche.get(mo) ?? { minuten: 0, einheiten: 0, ohneDauer: 0, tage: new Set<string>() };
    // Der Tag zaehlt zur Abdeckung, AUCH wenn er ein Ruhetag ist — sonst gilt
    // eine Woche mit drei Ruhetagen als angeschnitten, obwohl sie
    // vollstaendig geplant ist.
    e.tage.add(w.date);
    proWoche.set(mo, e);
    if (w.sessionTyp === "ruhe" || !zaehltZumUmfang({ title: w.title })) continue;
    e.einheiten += 1;
    if (typeof w.durationMin === "number" && w.durationMin > 0) e.minuten += w.durationMin;
    else e.ohneDauer += 1;
  }
  return [...proWoche.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([montag, e]) => ({ montag, minuten: e.minuten, einheiten: e.einheiten, ohneDauer: e.ohneDauer, tage: e.tage.size }));
}

/** Montag der Kalenderwoche, in der dieses Datum liegt (reine Datums-Arithmetik). */
function montagVon(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  // getUTCDay: 0 = Sonntag. Der Montag liegt entsprechend 0-6 Tage zurueck.
  const zurueck = (d.getUTCDay() + 6) % 7;
  return shiftIsoDate(iso, -zurueck);
}

/**
 * Bis wann ist LUECKENLOS geplant?
 *
 * ── WARUM NICHT EINFACH DIE LETZTE ZEILE ────────────────────────────────────
 * Genau das stand in lib/plan.ts, und es war die zweite Haelfte der gemeldeten
 * Falschaussage. An echten Daten: ein Konto hatte Zeilen bis zum 31.08., danach
 * NUR noch drei einzelne gepinnte "Social Ride"-Termine am 02., 09. und 16.09.
 * Die letzte Zeile sagte also "geplant bis 16.09." — waehrend zwischen dem
 * 01.09. und dem 15.09. an elf Tagen ueberhaupt nichts stand.
 *
 * Eine weit entfernte Einzelvereinbarung ist kein Plan. Der Plan reicht so
 * weit, wie jeder Tag belegt ist; alles danach sind vereinbarte Termine, und
 * die Anzeige muss beides auseinanderhalten.
 *
 * Liegt hier statt in lib/plan.ts, weil das Modul rein ist — plan.ts zieht
 * next/server mit und ist damit nicht direkt pruefbar.
 */
export function zusammenhaengendGeplantBis(
  workouts: { date: string }[],
  today: string,
): string | null {
  const belegt = new Set(workouts.map((w) => w.date));
  if (!belegt.has(today)) return null;
  let letzter = today;
  for (;;) {
    const naechster = shiftIsoDate(letzter, 1);
    if (!belegt.has(naechster)) return letzter;
    letzter = naechster;
  }
}
