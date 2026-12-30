// MX-/SX-Rennserie (R-85, Fynns Trainingsdokument vom 11.11.2026, 16.4.11).
//
// Eine Rennserie heisst: jede Woche ein Rennen, ueber Monate. Dafuer passt der
// 3:1-Aufbauzyklus nicht. Zwischen dem ERSTEN und dem LETZTEN Serienrennen gilt
// deshalb der Rennserien-Mikrozyklus: das Rennen ist der Spitzenreiz der Woche, die
// Tage davor folgen einer Schablone, das Ziel ist Erhalt und Frische, kein CTL-Aufbau.
// Nach dem letzten Rennen folgt eine Uebergangsperiode mit Dirt-Bike-Pause, danach
// wieder der 3:1-Zyklus mit den MX-Adaptionen (der gilt auch IM Uebergang, 16.4.11
// "Geltungsbereich").
//
// ── DER ZEITRAUM IST EIN KALENDERMARKER WIE DAS TRAININGSLAGER (16.2) ──────
//
// races.kind "rennserie": date = erstes, endDate = letztes Serienrennen, sport mx.
// Die einzelnen Rennen bleiben eigene Wettkaempfe — sie tragen den R-49-Aufschlag,
// die Wettkampfwoche und die Kraft "wettkampfdicht" (lib/kraftphase.ts, Erhalt).
// getRaces liefert den Marker nur auf Wunsch (sonst laesen ihn rund 40 Stellen, die
// "kind !== trainingslager" als Rennen werten, als Wettkampf) und markiert jedes
// MX-Rennen im Zeitraum NACH dem Auftakt (`rennserie`). taperAnkerRennen nimmt ein
// solches Rennen nie als Taper-Anker: die Schablone bereitet jedes Rennen vor, einen
// Taper oder ein Sharpening je Wochenrennen gibt es nicht. Der Auftakt ist der
// Saisonstart, auf den die Preseason mit Taper zulaeuft (Punkt 3) — er bleibt normal.
// Waehrend der Serie ersetzt der Serienblock die Saisonphase (lib/saison.ts).
//
// Rein, ohne Datenbank: die Lage folgt aus dem Datum, wie bei zyklusLage und lagerLage.

import { istErsatzTitel, ohneMxErsatz } from "./ersatzTitel";
import { istMxEinheit } from "./mx";
import { shiftIsoDate, weekdayShortZurich } from "./time";

export type RennserieMarker = {
  id?: string;
  name: string;
  /** Erstes Rennen — der Zeitraum, der gilt (rennserienAusZeilen), nicht unbedingt das eingetragene Datum. */
  von: string;
  /** Letztes Rennen, ebenso. */
  bis: string;
  /** Zuletzt angelegt oder geaendert — fuer den Ausloeser der Planpflege (planRefreshNeed). */
  geaendertAm?: Date | null;
};

/**
 * Nach dem letzten Rennen mindestens so lange keine Motos: "2-6 Wochen echte
 * Dirt-Bike-Pause" (16.4.11 Punkt 5), das untere Ende — wie bei jeder Spanne des
 * Dokuments (Entscheid Fynn, 11.11.2026).
 */
export const BIKE_PAUSE_MIN_TAGE = 14;
/** Das obere Ende: so lange dauert die Uebergangsperiode hoechstens. */
export const UEBERGANG_MAX_TAGE = 42;
/** Laenger als eine Saison ist keine Serie (Werkzeug und Formular pruefen es): rund neun Monate. */
export const RENNSERIE_MAX_TAGE = 275;

/**
 * Die Serien, die fuer diesen Athleten gelten: nur bei Hauptsportart MX (16.4.11 regelt
 * MX/SX). Ein Marker, der nach einem Sportwechsel stehen bleibt, setzt sonst den 3:1-Zyklus
 * eines Laeufers aus. EINE Regel fuer Kontext, Wochenkontext und Neuaufbau.
 */
export function wirksameRennserien(sport: string | null | undefined, serien: readonly RennserieMarker[] | null | undefined): readonly RennserieMarker[] {
  return sport === "mx" ? (serien ?? []) : [];
}

export type RennserieLage =
  | { art: "aktiv"; serie: RennserieMarker; woche: number; wochen: number }
  | { art: "uebergang"; serie: RennserieMarker; tagNachEnde: number; pauseBis: string; uebergangBis: string }
  | null;

const tageZwischen = (von: string, bis: string) =>
  Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);
const kurz = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Die Serie, die an diesem Tag laeuft — erstes bis letztes Rennen, beide eingeschlossen. */
export function serieAm(serien: readonly RennserieMarker[], datum: string): RennserieMarker | null {
  return serien.find((s) => s.von <= datum && datum <= s.bis) ?? null;
}

/**
 * Die Dirt-Bike-Pause nach einer Serie: die 14 Tage nach dem letzten Rennen — ausser der
 * Tag gehoert schon zur naechsten Serie (zwei Serien kurz hintereinander).
 */
export function bikePauseAm(serien: readonly RennserieMarker[], datum: string): RennserieMarker | null {
  if (serieAm(serien, datum)) return null;
  return serien.find((s) => datum > s.bis && datum <= shiftIsoDate(s.bis, BIKE_PAUSE_MIN_TAGE)) ?? null;
}

type RennenZeile = {
  id?: string;
  date: string;
  endDate?: string | null;
  name: string;
  kind?: string | null;
  sport?: string | null;
  cancelledAt?: Date | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

const istMxRennen = (x: RennenZeile) => (x.kind ?? "wettkampf") === "wettkampf" && x.sport === "mx" && x.cancelledAt == null;

/**
 * Die Marker mit dem Zeitraum, der GILT: vom ersten bis zum letzten MX-Rennen, das im
 * eingetragenen Zeitraum liegt und nicht abgesagt ist ("ausschliesslich zwischen dem ersten
 * und letzten Rennen der Serie", 16.4.11). Wer "April bis September" eintraegt und am
 * 14.04. zum ersten Mal faehrt, hat bis zum 13.04. den 3:1-Zyklus samt Taper auf den
 * Auftakt. Ohne eingetragenes Rennen gilt der eingetragene Zeitraum.
 *
 * Der AUFTAKT IST DER SAISONSTART und bleibt ein gewoehnliches Rennen: vor ihm laeuft die
 * Preseason, die mit einem Taper endet (Punkt 3, "letzte ~2 Wochen: Taper"). Erst die
 * Rennen danach sind Wochenrennen ohne eigenen Taper. EINE Rechnung fuer getRaces und
 * getRennserien (lib/repo.ts).
 */
export function rennserienAusZeilen(zeilen: readonly RennenZeile[]): (RennserieMarker & { auftakt: string | null })[] {
  return zeilen
    .filter((r) => r.kind === "rennserie" && r.cancelledAt == null)
    .map((r) => {
      const eingetragenBis = r.endDate ?? r.date;
      const tage = zeilen
        .filter((x) => istMxRennen(x) && x.date >= r.date && x.date <= eingetragenBis)
        .map((x) => x.date)
        .sort();
      return {
        ...(r.id ? { id: r.id } : {}),
        name: r.name,
        von: tage[0] ?? r.date,
        bis: tage.at(-1) ?? eingetragenBis,
        auftakt: tage[0] ?? null,
        geaendertAm: r.updatedAt ?? r.createdAt ?? null,
      };
    })
    .sort((a, b) => a.von.localeCompare(b.von));
}

/**
 * Gehoert dieses Rennen zu einer Serie — als MX-Wettkampf in ihrem Zeitraum NACH dem
 * Auftakt? Dann traegt es den Namen der Serie (getRaces), und taperAnkerRennen nimmt es nie
 * als Anker. Der Auftakt selbst und alles andere: null.
 */
export function serieDesRennens(
  serien: readonly (RennserieMarker & { auftakt: string | null })[],
  r: { date: string; kind?: string | null; sport?: string | null },
): string | null {
  if ((r.kind ?? "wettkampf") !== "wettkampf" || r.sport !== "mx") return null;
  const s = serien.find((x) => x.von <= r.date && r.date <= x.bis && x.auftakt != null && r.date > x.auftakt);
  return s?.name ?? null;
}

/** Laeuft heute eine Serie, oder liegt ihr Ende hoechstens sechs Wochen zurueck? */
export function rennserieLage(serien: readonly RennserieMarker[], heute: string): RennserieLage {
  const aktiv = serieAm(serien, heute);
  if (aktiv) {
    return {
      art: "aktiv",
      serie: aktiv,
      woche: Math.floor(tageZwischen(aktiv.von, heute) / 7) + 1,
      wochen: Math.floor(tageZwischen(aktiv.von, aktiv.bis) / 7) + 1,
    };
  }
  const vorbei = serien
    .filter((s) => s.bis < heute && tageZwischen(s.bis, heute) <= UEBERGANG_MAX_TAGE)
    .sort((a, b) => b.bis.localeCompare(a.bis))[0];
  if (!vorbei) return null;
  return {
    art: "uebergang",
    serie: vorbei,
    tagNachEnde: tageZwischen(vorbei.bis, heute),
    pauseBis: shiftIsoDate(vorbei.bis, BIKE_PAUSE_MIN_TAGE),
    uebergangBis: shiftIsoDate(vorbei.bis, UEBERGANG_MAX_TAGE),
  };
}

/** Die Renntage einer Serie: die MX-Wettkaempfe in ihrem Zeitraum (nie ein Lager, nie der Marker selbst). */
export function renntageDerSerie(
  serie: RennserieMarker,
  races: readonly { date: string; kind?: string | null; sport?: string | null }[],
): string[] {
  return [
    ...new Set(
      races
        .filter((r) => (r.kind ?? "wettkampf") === "wettkampf" && r.sport === "mx" && r.date >= serie.von && r.date <= serie.bis)
        .map((r) => r.date),
    ),
  ].sort();
}

/**
 * Die Wochenschablone (16.4.11 Punkt 1), gezaehlt RUECKWAERTS vom naechsten
 * Serienrennen. Das Dokument nennt die Tage fuer ein Rennen am Samstag (Supercross):
 * So Erholung, Mo Haupt-Fahrtag, Di 2. Fahrtag + Kraft, Mi Rad, Do kurz und scharf,
 * Fr Reise/Ruhe, Sa Rennen. Relativ zum Renntag gilt dieselbe Folge auch fuer ein
 * Rennen am Sonntag — in der Schweiz der Regelfall.
 *
 * ABWEICHUNG VOM DOKUMENT (Entscheid Fynn, 22.12.2026): dort steht die Kraft-Erhaltung am
 * 2. Fahrtag. Seit «keine Kraft am Fahrtag» fuer alle MX-Athleten gilt (KRAFT_FAHRTAG_REGEL),
 * liegt sie am Rad-Tag danach. Die Auslegung steht auch im Trainingsdokument unter 16.4.11.
 */
const SCHABLONE: readonly string[] = [
  "RENNEN — der Spitzenreiz der Woche (Belastung mit dem Rennaufschlag, R-49)",
  "Reise, Ruhe oder kurze Aktivierung",
  "kurz und scharf: Sprints und Starts, wenige Runden — eingestellt, aber nicht ermuedet",
  "Rad Z1/Z2 zur Absorption, kein Qualitaetsreiz — dazu die EINE Kraft-Erhaltungseinheit der Woche: Oberkoerper und Rumpf, Beine nur leicht, weil am Tag danach gefahren wird",
  "2. Fahrtag: Motos und Technik, Qualitaet vor Umfang — keine Kraft an diesem Tag",
  "Haupt-Fahrtag: laengere Motos und Streckenarbeit, solange die Erholung frisch ist",
  "Reise oder komplette Erholung nach dem Rennen",
];

/**
 * Was die Schablone fuer diesen Tag vorsieht. Der Tag nach einem Rennen ist Erholung,
 * vom vorigen Rennen aus gezaehlt; die fuenf Tage vor dem naechsten folgen der Schablone
 * rueckwaerts. Bei woechentlichen Rennen (dem Fall des Dokuments) ergibt das genau die
 * Tabelle. Liegen zwei bis vier Wochen zwischen den Rennen (in der Schweiz haeufig),
 * bleibt die Erholung beim Rennen, und die Tage dazwischen sind null: Erhalt und Frische
 * ohne feste Rolle.
 */
export function serienTag(datum: string, renntage: readonly string[]): string | null {
  if (renntage.includes(datum)) return SCHABLONE[0];
  const voriges = [...renntage].reverse().find((r) => r < datum);
  if (voriges && tageZwischen(voriges, datum) === 1) return SCHABLONE[6];
  const naechstes = renntage.find((r) => r > datum);
  if (!naechstes) return null;
  const abstand = tageZwischen(datum, naechstes);
  return abstand <= 5 ? SCHABLONE[abstand] : null;
}

/** Wie viele Tage der Kalenderwoche (montag bis sonntag) in der Serie liegen. */
export function serienTageInWoche(s: RennserieMarker, montag: string, sonntag: string): number {
  const von = s.von > montag ? s.von : montag;
  const bis = s.bis < sonntag ? s.bis : sonntag;
  return von > bis ? 0 : tageZwischen(von, bis) + 1;
}

/**
 * Die Serie, die diese Kalenderwoche praegt: mindestens vier ihrer sieben Tage liegen in
 * ihr. Die Woche vor einem Auftakt am Sonntag ist Preseason (3:1, ggf. Entlastung), die
 * Woche nach dem letzten Rennen gehoert dem Uebergang — beides gilt laut Dokument nicht
 * als Serie.
 */
export function serieDerWoche(serien: readonly RennserieMarker[], montag: string, sonntag: string): RennserieMarker | null {
  return serien.find((s) => serienTageInWoche(s, montag, sonntag) >= 4) ?? null;
}

/**
 * Kraft und Fahrtag in Worten (Entscheid Fynn, 22.12.2026) — EINE Fassung fuer den Chat, den
 * Neuaufbau und das Edit-Werkzeug. Gerechnet wird sie in lib/kraftAbstand.ts; hier steht sie,
 * weil jenes Modul dieses laedt und nicht umgekehrt.
 */
export const KRAFT_FAHRTAG_REGEL =
  "Am Fahrtag (Motocross, Training wie Rennen) steht KEINE Kraft, auch keine leichte und auch nicht nach dem Fahren; reine Mobilitaet ist erlaubt. " +
  "Schwere Beinkraft steht nie in den 24 h vor einem Fahrtag. Die Kraft der Woche liegt auf einem Tag ohne Motorrad: " +
  "Oberkoerper und Rumpf duerfen am Tag davor stehen, die Beine dann nur leicht.";

const FRISCHE =
  "FRISCHE-HIERARCHIE (verbindlich): intensives Fahren nie in ermuedetem Zustand — das ist ein Sturzrisiko, nicht nur ein Qualitaetsproblem. " +
  "Support-Training absorbiert Resterschoepfung, nie umgekehrt: nach harter Kraft ist lockeres Rad vertretbar, aber kein Fahrtag direkt nach einer harten " +
  "Off-Bike-Einheit (Rad- oder Lauf-Intervalle, Schwelle). Die dosierte Ausnahme ist MX10 (Fatigue Technique), nur geplant.";

const mitId = (s: RennserieMarker) => `"${s.name}"${s.id ? ` (id ${s.id}, manage_races)` : ""}`;

/**
 * Der Block im Kontext (Chat und Planung): was gerade gilt, oder welche Serie als
 * naechste kommt. Leer ohne Serie. Mit der id des Markers, damit der Coach ihn loeschen
 * kann (getRaces liefert ihn nicht, er steht also in keiner Wettkampfliste).
 * Fuer das Modell, nicht fuer den Athleten — Regelnummern duerfen stehen.
 */
export function rennserieBlock(
  serien: readonly RennserieMarker[],
  races: readonly { date: string; kind?: string | null; sport?: string | null }[],
  heute: string,
): string {
  const lage = rennserieLage(serien, heute);
  const kommend = [...serien].filter((s) => s.von > heute).sort((a, b) => a.von.localeCompare(b.von))[0] ?? null;
  const kommendZeile = kommend
    ? `KOMMEND: Rennserie ${mitId(kommend)}, erstes Rennen ${kurz(kommend.von)}, letztes ${kurz(kommend.bis)}. ` +
      `Bis zum Auftakt gilt der 3:1-Zyklus; auf den Auftakt laeuft die Preseason zu (zuletzt ~2 Wochen Taper mit Sprints statt langer Motos, Kraft nur Erhalt, 16.4.11 Punkt 3). ` +
      `Ab dem Auftakt gilt die Wochenschablone der Serie.`
    : "";
  if (!lage) return kommendZeile ? `## MX-Rennserie (gerechnet, 16.4.11, R-85)\n${kommendZeile}` : "";
  if (lage.art === "aktiv") {
    const s = lage.serie;
    const naechstes = renntageDerSerie(s, races).find((r) => r >= heute) ?? null;
    return (
      `## MX-Rennserie (gerechnet, 16.4.11, R-85)\n` +
      `AKTIV: Rennserie ${mitId(s)}, Woche ${lage.woche} von ${lage.wochen} (erstes Rennen ${kurz(s.von)}, letztes ${kurz(s.bis)}). ` +
      (naechstes ? `Naechstes Serienrennen: ${kurz(naechstes)}. ` : `Kein weiteres Serienrennen eingetragen — frag nach den Renndaten, die Schablone haengt an ihnen. `) +
      `Der 3:1-Zyklus ist AUSGESETZT: keine Blockwoche, keine Deload- oder Testwoche, kein Taper und kein Sharpening je Rennen, kein CTL-Aufbau — Ziel ist Erhalt und Frische. ` +
      `Wochenschablone, gezaehlt vom Rennen aus: Rennen; Tag danach Reise/Erholung; dann Haupt-Fahrtag (laengere Motos); 2. Fahrtag (Motos/Technik); ` +
      `Rad Z1/Z2 mit der einen Kraft-Erhaltungseinheit (Oberkoerper, Rumpf, Beine leicht); kurz und scharf (Sprints, Starts); Vortag Reise/Ruhe/Aktivierung. Kraft nur Erhalt. ` +
      `Liegen mehr als sieben Tage zwischen zwei Rennen: nach dem Erholungstag Erhalt und Frische ohne feste Rolle, die Schablone gilt fuer die fuenf Tage vor dem naechsten Rennen.\n${FRISCHE}` +
      (kommendZeile ? `\n${kommendZeile}` : "")
    );
  }
  return (
    `## MX-Rennserie (gerechnet, 16.4.11, R-85)\n` +
    `UEBERGANG: die Rennserie ${mitId(lage.serie)} endete am ${kurz(lage.serie.bis)} (vor ${lage.tagNachEnde} Tagen). ` +
    (heute <= lage.pauseBis
      ? `Bis und mit ${kurz(lage.pauseBis)} echte Dirt-Bike-Pause — KEINE Motos (mindestens 2 Wochen). `
      : `Die Mindestpause ist vorbei; die Uebergangsperiode dauert bis spaetestens ${kurz(lage.uebergangBis)} (2-6 Wochen ohne Bike). `) +
    `Fitness off-bike vor der Wiederaufnahme des Fahrens: Rad, Lauf, Ski-Erg oder Rudergeraet (mit Oberkoerperanteil), Schwimmen als Reha-Werkzeug. ` +
    `Die Wochenstruktur ist wieder der 3:1-Zyklus mit den MX-Adaptionen.\n${FRISCHE}` +
    (kommendZeile ? `\n${kommendZeile}` : "")
  );
}

/**
 * Prueft einen neuen Marker — EINE Fassung fuer das Werkzeug (manage_races) und das
 * Formular auf /plan. Gibt den Grund der Ablehnung zurueck (Umlaute, ohne Regelnummer;
 * der Athlet liest ihn auf /plan) oder null.
 */
export function rennserieFehler(a: {
  sport: string | null | undefined;
  von: string;
  bis: string | null | undefined;
  bestehende: readonly RennserieMarker[];
}): string | null {
  if (a.sport !== "mx") return "Eine Rennserie gibt es nur für Motocross als Hauptsportart.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.von)) return "Das Datum des ersten Rennens fehlt.";
  if (!a.bis || !/^\d{4}-\d{2}-\d{2}$/.test(a.bis)) return "Für eine Rennserie braucht es auch das Datum des letzten Rennens.";
  if (a.bis <= a.von) return "Das letzte Rennen muss nach dem ersten liegen.";
  if (tageZwischen(a.von, a.bis) > RENNSERIE_MAX_TAGE) return "Eine Rennserie dauert höchstens rund neun Monate — bitte die Daten prüfen.";
  const ueberlappt = a.bestehende.find((s) => s.von <= a.bis! && s.bis >= a.von);
  if (ueberlappt) return `Im selben Zeitraum steht schon die Rennserie «${ueberlappt.name}» (${kurz(ueberlappt.von)} bis ${kurz(ueberlappt.bis)}).`;
  return null;
}

/**
 * Der Auftrag an den Neuaufbau, je Tag des Fensters: in der Serie die Rolle
 * aus der Schablone, in der Dirt-Bike-Pause "keine Motos". Gleiches Muster wie
 * fundamentAuftrag und gemeinsameTermineAuftrag.
 *
 * Die Frische-Hierarchie steht fuer JEDEN MX-Athleten darin, auch ohne Serie: die
 * Pruefung (rennserieBefunde) gilt fuer jeden Fahrtag, und ein Modell, das die Regel erst
 * im Befund liest, kostet einen zweiten Aufruf. Leer nur ohne MX. Die Serien gehen durch
 * wirksameRennserien — der Aufrufer reicht sie roh.
 */
export function rennserieAuftrag(a: {
  sport: string | null | undefined;
  serien: readonly RennserieMarker[];
  races: readonly { date: string; kind?: string | null; sport?: string | null }[];
  tage: readonly string[];
}): string {
  if (a.sport !== "mx") return "";
  const serien = wirksameRennserien(a.sport, a.serien);
  const zeilen: string[] = [];
  let inSerie = false;
  for (const d of a.tage) {
    const s = serieAm(serien, d);
    if (s) {
      inSerie = true;
      const rolle = serienTag(d, renntageDerSerie(s, a.races));
      zeilen.push(`- ${kurz(d)}: ${rolle ?? "zwischen zwei Serienrennen ohne feste Rolle — Erhalt und Frische, Fahrtage nach dem Skelett, kein Aufbau"}`);
      continue;
    }
    const p = bikePauseAm(serien, d);
    if (p) zeilen.push(`- ${kurz(d)}: Dirt-Bike-Pause nach der Serie "${p.name}" — KEINE Motos; Fitness off-bike (Rad, Lauf, Ski-Erg/Rudern, Athletik)`);
  }
  if (zeilen.length === 0) return `\n\n## MX: FRISCHE VOR DEM FAHREN (gilt fuer jeden Fahrtag, R-85)\n${FRISCHE}`;
  return (
    `\n\n## MX-RENNSERIE (gilt fuer diese Tage, R-85)\n` +
    (inSerie
      ? `In der Serie ist der 3:1-Zyklus AUSGESETZT: keine Blockwoche, keine Deload- oder Testwoche, kein Taper je Rennen, kein CTL-Aufbau — Erhalt und Frische. ` +
        `Ein Serienrennen steht als Wettkampf im Plan, nie als Trainingseinheit.\n`
      : "") +
    `${FRISCHE}\n` +
    zeilen.join("\n")
  );
}

// ── Pruefung (lib/planSanity.ts) ──────────────────────────────────────────

type PlanZeile = {
  date: string;
  title: string;
  detail?: string | null;
  sessionTyp?: string | null;
  /**
   * Darf der Aufrufer diese Zeile NICHT aendern (vereinbart, fester Termin, ausserhalb der
   * Tage seines Laufs)? Fehlt = aenderbar. Daran haengt nur `behebbar`, nie der Befund selbst.
   */
  fest?: boolean;
};

// ── WAS EIN FAHRTAG IST: DER TITEL ENTSCHEIDET, NICHT DER TEXT ──────────────
//
// istMxEinheit liest Titel UND Text. Fuer einen Fahrtag ist das zu weit: an den
// Planzeilen des MX-Kontos der Produktion gemessen (11.11.2026, 42 Zeilen) galten 12
// nur ueber den Text als MX — Ruhetag, Stretching, Kraft, ein Lauftest, weil der Text
// "fuer die Motos am Samstag" sagt. Keine davon ist ein Fahrtag. Und am Titel allein
// stand "Lockerer Lauf (Ersatz fuer MX)". Deshalb: ein MX-Wort im Titel, nicht verneint,
// und vor jedem Wort einer anderen Sportart.
const MX_IM_TITEL = /\bmx\b|motocross|enduro|supercross|\bmotos?\b|fahrtechnik|fahrtag/i;
const ANDERE_IM_TITEL = /\b(lauf|laufen|jog|jogging|run|rad|radfahren|velo|ride|schwimmen|swim|kraft|krafttraining|athletik|stretching|yoga|mobility|hyrox|fussball|rudern)\b/i;
const NICHT_GEFAHREN = /\b(ersatz|statt|anstelle|ohne|kein\w*|nach|vor)\b[^.,;:()]{0,20}\b(mx|motocross|motos?|fahrtag|fahrtechnik)\b/i;

/** Ein Fahrtag nach dem Titel der Planzeile (siehe oben). */
export function istFahrtagTitel(ganzerTitel: string): boolean {
  // Eine Ersatzzeile der Beschwerden-Sperre zitiert den Fahrtag, der ausfaellt, und «MX-Ersatz» nennt ihn (lib/ersatzTitel.ts).
  if (istErsatzTitel(ganzerTitel)) return false;
  const titel = ohneMxErsatz(ganzerTitel);
  const mx = MX_IM_TITEL.exec(titel);
  if (!mx || NICHT_GEFAHREN.test(titel)) return false;
  const andere = ANDERE_IM_TITEL.exec(titel);
  return andere == null || mx.index < andere.index;
}

const istFahrtag = (t: PlanZeile) => t.sessionTyp !== "ruhe" && istFahrtagTitel(t.title);
/**
 * Eine harte Einheit ohne Bike. Im Zweifel nicht: nennt der Titel keine andere Sportart,
 * aber der Text MX ("Kurz und scharf: Sprints + Starts" auf der Strecke), zaehlt sie als
 * Fahren — eine Warnung zu viel waere hier eine falsche.
 */
const istHartOffBike = (t: PlanZeile) =>
  (t.sessionTyp === "hit" || t.sessionTyp === "schwelle") &&
  !istFahrtagTitel(t.title) &&
  !(ANDERE_IM_TITEL.exec(t.title) == null && istMxEinheit(t.title, t.detail ?? ""));
/**
 * MX10 (Fatigue Technique, lib/mxBibliothek.ts) ist die "kontrollierte Ausnahme" der
 * Frische-Hierarchie (16.4.11 Punkt 2): Technik unter Ermuedung, dosiert und geplant.
 */
export const istMx10 = (t: { title: string; detail?: string | null }) => /\bmx ?10\b|fatigue[ -]technique|technik unter erm(ü|ue)dung/i.test(`${t.title} ${t.detail ?? ""}`);

/**
 * Frische-Hierarchie (16.4.11 Punkt 2): ein Fahrtag direkt nach einer harten
 * Off-Bike-Einheit. Je Fahrtag hoechstens ein Befund. Harte Kraft zaehlt NICHT —
 * welche Kraft "erschoepfend" war, steht in keiner Planzeile, und nach harter Kraft
 * ist lockeres Fahren laut Dokument vertretbar; gewertet wird, was der Typ sicher sagt.
 *
 * `behebbar`: an einem der beiden Tage steht eine betroffene Zeile, die der Aufrufer
 * aendern darf. Sonst kostete ein zweiter Versuch einen Aufruf ohne Wirkung.
 */
export function frischeVerstoesse(plan: readonly PlanZeile[], ab: string): { datum: string; vortag: string; behebbar: boolean }[] {
  const out: { datum: string; vortag: string; behebbar: boolean }[] = [];
  const gesehen = new Set<string>();
  // Ein geplanter MX10-Tag ist die Ausnahme, kein Verstoss.
  const fahrtag = (t: PlanZeile) => istFahrtag(t) && !istMx10(t);
  for (const t of plan) {
    if (t.date < ab || gesehen.has(t.date) || !fahrtag(t)) continue;
    const vortag = shiftIsoDate(t.date, -1);
    if (plan.some((v) => v.date === vortag && istHartOffBike(v))) {
      gesehen.add(t.date);
      out.push({
        datum: t.date,
        vortag,
        behebbar:
          plan.some((f) => f.date === t.date && fahrtag(f) && !f.fest) || plan.some((v) => v.date === vortag && istHartOffBike(v) && !v.fest),
      });
    }
  }
  return out;
}

/** Fahrtage in der Dirt-Bike-Pause nach einer Serie. `behebbar` wie bei der Frische. */
export function bikePauseVerstoesse(
  plan: readonly PlanZeile[],
  serien: readonly RennserieMarker[],
  ab: string,
): { datum: string; serie: RennserieMarker; behebbar: boolean }[] {
  const out: { datum: string; serie: RennserieMarker; behebbar: boolean }[] = [];
  const gesehen = new Set<string>();
  for (const t of plan) {
    if (t.date < ab || gesehen.has(t.date) || !istFahrtag(t)) continue;
    const s = bikePauseAm(serien, t.date);
    if (s) {
      gesehen.add(t.date);
      out.push({ datum: t.date, serie: s, behebbar: plan.some((f) => f.date === t.date && istFahrtag(f) && !f.fest) });
    }
  }
  return out;
}

export type RennserieBefund = {
  art: "frische" | "bikepause";
  /** Der Fahrtag, um den es geht. */
  datum: string;
  /** Frische: der Tag davor mit der harten Off-Bike-Einheit — beheben laesst es sich an beiden. */
  vortag?: string;
  /** Laesst sich der Befund an einer Zeile beheben, die der Aufrufer aendern darf (PlanZeile.fest)? */
  behebbar: boolean;
  /** Fuer das Modell (Regelnummern erlaubt). */
  text: string;
  /** Fuer den Athleten (/plan): Umlaute, keine Regelnummern. */
  athletenText: string;
};

/**
 * Frische-Hierarchie (16.4.11 Punkt 2) und Dirt-Bike-Pause (Punkt 5) als Befunde — EINE
 * Fassung fuer /plan, Chat (lib/planSanity.ts), Neuaufbau und Edit-Werkzeug. Nur fuer MX:
 * Punkt 2 praezisiert R-42/R-54 und gilt fuer jeden Fahrtag, nicht nur in der Serie.
 */
export function rennserieBefunde(
  plan: readonly PlanZeile[],
  a: { sport: string | null | undefined; serien: readonly RennserieMarker[] | null | undefined; ab: string },
): RennserieBefund[] {
  if (a.sport !== "mx") return [];
  const out: RennserieBefund[] = [];
  for (const v of frischeVerstoesse(plan, a.ab)) {
    out.push({
      art: "frische",
      datum: v.datum,
      vortag: v.vortag,
      behebbar: v.behebbar,
      text:
        `${v.datum}: Fahrtag direkt nach einer harten Off-Bike-Einheit am ${v.vortag} — Frische-Hierarchie (R-85, 16.4.11): intensives Fahren nie ermuedet, ` +
        `das ist ein Sturzrisiko. Tausch die Tage oder mach den Vortag locker.`,
      athletenText: `Am ${kurz(v.datum)} fährst du direkt nach einer harten Einheit am Vortag. Gefahren wird frisch, sonst steigt das Sturzrisiko — sag es dem Coach im Chat, er passt die Tage an.`,
    });
  }
  for (const v of bikePauseVerstoesse(plan, a.serien ?? [], a.ab)) {
    const bis = shiftIsoDate(v.serie.bis, BIKE_PAUSE_MIN_TAGE);
    out.push({
      art: "bikepause",
      datum: v.datum,
      behebbar: v.behebbar,
      text:
        `${v.datum}: Fahrtag in der Dirt-Bike-Pause nach der Rennserie "${v.serie.name}" (letztes Rennen ${v.serie.bis}) — bis und mit ${bis} keine Motos (R-85). ` +
        `Ersetze ihn durch Fitness off-bike (Rad, Lauf, Ski-Erg, Rudern, Athletik).`,
      athletenText: `Am ${kurz(v.datum)} steht ein Fahrtag, obwohl nach deiner Rennserie bis ${kurz(bis)} Bike-Pause vorgesehen ist — sag es dem Coach im Chat, er passt ihn an.`,
    });
  }
  return out;
}
