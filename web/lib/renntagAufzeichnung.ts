// Welche Aufzeichnung eines Renntags ist das Rennen, und welche ist nur das Ein- oder Auslaufen? (R-155)
//
// Auf der Uhr steht am Renntag nur das Einlaufen, das Rennen startet der Athlet als eigene Aktivitaet. Die erste
// Aufzeichnung des Tages ist also fast immer das Einlaufen, und der Coach haette dazu geschrieben, waehrend der
// Athlet an der Startlinie steht. Jetzt wartet er auf das Rennen, und das Drumherum bekommt keine eigene Nachricht.
//
// Im Zweifel gilt eine Aufzeichnung als das Rennen: dann kommt die Nachricht wie an jedem anderen Tag. Der Fehler
// in die andere Richtung waere schlimmer: Stunden zu spaet hiesse es, vom Rennen sei nichts da.
//
// Rein, ohne Datenbank.

import { stelltFrage } from "./engines/fragen";
import { alsLaufrennen, istRennen, letzterRenntag, mitDistanz, nenntEinlaufen, paceAusRennen, rennArt, rennKm, rennStart, type RennArt, type RenntagAthlet, type RenntagRennen } from "./renntag";
import { istAufwaermzeile, istRennzeile, nenntRennen, rennMinuten } from "./renntagPlan";
import { rennzeit, rennzeitAuftrag, rennzeitFakt, type Rennzeit, type ZeitAufzeichnung } from "./rennzeit";
import { passtZurEinheit, sportFamilie, type SportFamilie } from "./sportFamilie";
import { STARTWERTE } from "./startwerte";
import { ortszeitAusStempel, tageZwischenIso, zonenTeile } from "./time";
import { rennstrecke } from "./zielleiter";

export type RennAufzeichnung = ZeitAufzeichnung & {
  title: string;
  type?: string | null;
  /** Ortszeit in den Ziffern (activities.started_at). */
  startedAt?: string | null;
};

type Planzeile = { title: string; detail?: string | null; sessionTyp?: string | null; durationMin?: number | null };

export type RenntagStand<A> = {
  rennen: RenntagRennen;
  athlet: RenntagAthlet;
  art: RennArt;
  /** Was das Rennen selbst aufzeichnet. Leer: davon ist (noch) nichts da. */
  teile: A[];
  /** Ein- und Auslaufen, die kurze Fahrt zum Start. */
  nebenbei: A[];
  /** So lange nach dem Aufwaermen kann die Aufzeichnung des Rennens noch kommen. */
  geduldMin: number;
  /** Die Dauer im Plan zaehlt das Einlaufen mit: das Rennen allein ist kuerzer. */
  planMitEinlaufen: boolean;
};

/** Laenger ist kein Aufwaermen; eine andere Sportart zaehlt nur kurz als das Drumherum. */
const AUFWAERMEN_MAX_MIN = 45;
const DANEBEN_MAX_MIN = 30;
/** Ohne Distanz entscheidet die Dauer, und die ist unsicher: 5 km sind in 20 Minuten gelaufen. */
const OHNE_DISTANZ_MAX_MIN = 18;
/** Unter diesem Anteil der Distanz war es nicht das ganze Rennen. Das GPS irrt sich nur um wenige Prozent. */
const RENNEN_AB_ANTEIL = 0.8;
/** Dazwischen verraet es das Tempo: vor 5 km laeuft mancher 4.5 km ein, nur viel langsamer als im Rennen. */
const GANZ_AB_ANTEIL = 0.97;
const ZU_LANGSAM = 1.25;
/** Dauer, wenn sie niemand kennt, und was nach dem Ziel noch vergeht, bis die Uhr sendet. */
const RENNEN_MIN = 120;
const NACHLAUF_MIN = 240;
/** Fehlt das Rennen, fragt der Coach, wie es lief. Das hat Zeit bis zum Morgen. */
const NICHT_AB_MIN = 22 * 60;
const NICHT_BIS_MIN = 7 * 60;

/** Womit ein Rennen aufgezeichnet wird. Triathlon und HYROX sind mehreres. */
export const RENN_FAMILIE: Partial<Record<RennArt, SportFamilie>> = { lauf: "lauf", rad: "rad", mtb: "rad", langlauf: "ski", mx: "mx" };

const minuten = (uhr: string | null): number | null => (uhr ? Number(uhr.slice(0, 2)) * 60 + Number(uhr.slice(3, 5)) : null);
const beginn = (a: RennAufzeichnung): number | null => minuten(ortszeitAusStempel(a.startedAt));
// «Kraft» mit Kilometern ist ein Sammeltyp, dann zaehlt nur der Titel (wie in lib/doppeltagZuordnung.ts).
const familie = (a: RennAufzeichnung): SportFamilie | null => sportFamilie(a.title, a.distanceKm > 2 && /^kraft$/i.test(a.type ?? "") ? null : a.type);

/** Die Distanz, an der sich eine Aufzeichnung messen laesst: im Triathlon und im HYROX ist sie nie EIN Weg. */
const strecke = (r: RenntagRennen, art: RennArt): number | null => (art === "hyrox" || art === "triathlon" ? null : rennKm(r));

type Lage = { art: RennArt; km: number | null; start: number | null; paceSek: number | null };

/** Ist das fuer sich genommen sicher nicht das Rennen? */
function istDrumherum(a: RennAufzeichnung, l: Lage): boolean {
  if (a.durationMin > AUFWAERMEN_MAX_MIN) return false;
  // «Einlaufen: Stauseelauf» heisst auch die Aufzeichnung, in der jemand die Uhr bis ins Ziel laufen liess.
  if (istAufwaermzeile(a)) return l.km == null || a.distanceKm < l.km;
  const von = beginn(a);
  if (l.start != null && von != null) {
    if (von + a.durationMin <= l.start + 3) return true;
    // Wer beim Startschuss loslaeuft, ist im Rennen, auch wenn er es nicht beendet.
    if (von >= l.start - 5 && von <= l.start + 15) return false;
  }
  const f = familie(a);
  switch (l.art) {
    case "mx":
      return (f != null && f !== "mx" && f !== "sonst") || /ruder|rowing|ergometer/i.test(`${a.title} ${a.type ?? ""}`);
    case "triathlon":
      return (f === "lauf" || f === "rad") && a.durationMin <= 25;
    case "hyrox":
      return a.durationMin <= DANEBEN_MAX_MIN;
    default: {
      if (!passtZurEinheit(RENN_FAMILIE[l.art] ?? null, f)) return a.durationMin <= DANEBEN_MAX_MIN;
      if (l.km == null || a.distanceKm <= 0) return a.durationMin <= OHNE_DISTANZ_MAX_MIN;
      const anteil = a.distanceKm / l.km;
      const langsam = l.paceSek != null && (a.durationMin * 60) / a.distanceKm > l.paceSek * ZU_LANGSAM;
      return anteil < RENNEN_AB_ANTEIL || (anteil < GANZ_AB_ANTEIL && langsam);
    }
  }
}

const kleinstes = <A>(liste: readonly A[], mass: (a: A) => number): A | null => liste.reduce<A | null>((b, a) => (b == null || mass(a) < mass(b) ? a : b), null);

function teileAuf<A extends RennAufzeichnung>(l: Lage, amTag: readonly A[]): { teile: A[]; nebenbei: A[] } {
  const moeglich = amTag.filter((a) => !istDrumherum(a, l) && passtZurEinheit(RENN_FAMILIE[l.art] ?? null, familie(a)));
  if (l.art === "mx") return { teile: moeglich, nebenbei: amTag.filter((a) => istDrumherum(a, l)) };
  if (l.art === "triathlon") {
    // Einzeln aufgezeichnet sieht der Laufteil aus wie ein Einlaufen: er kommt nur nach dem Schwimmen.
    const erster = Math.min(...moeglich.map((a) => beginn(a) ?? Infinity));
    const nebenbei = amTag.filter((a) => istDrumherum(a, l) && (moeglich.length === 0 || istAufwaermzeile(a) || (beginn(a) ?? Infinity) < erster));
    return { teile: moeglich.length === 0 ? [] : amTag.filter((a) => !nebenbei.includes(a)), nebenbei };
  }
  const ohneTitel = moeglich.filter((a) => !istAufwaermzeile(a));
  const wahl = ohneTitel.length > 0 ? ohneTitel : moeglich;
  const mitWeg = l.km == null ? [] : wahl.filter((a) => a.distanceKm > 0);
  const rennen = mitWeg.length > 0 ? kleinstes(mitWeg, (a) => Math.abs(a.distanceKm - l.km!)) : kleinstes(wahl, (a) => -a.durationMin);
  return {
    teile: rennen ? [rennen] : [],
    nebenbei: amTag.filter((a) => a !== rennen && (istDrumherum(a, l) || (rennen != null && a.durationMin <= DANEBEN_MAX_MIN))),
  };
}

/** «Rennen über 8.2 km: die ersten 2 km verhalten»: die Strecke, nicht ein Abschnitt davon. */
const STRECKE_IM_PLAN = /(?<![a-zäöüß])(?:(?:rennen|wettkampf)\s+(?:über|ueber|von)|(?:renn)?(?:distanz|strecke)\s*:?)\s+(?:die\s+|rund\s+|ca\.?\s+)?(\d{1,3}(?:[.,]\d{1,3})?)\s*km(?![a-zäöüß/])/i;

/**
 * Das Rennen mit seiner Distanz. Fehlt sie am Eintrag, steht sie in der Planzeile, oder sie ergibt sich aus Tempo
 * und Zeit der Notiz. Nur hier, wo eine Aufzeichnung gemessen wird: fuer die Uhr gilt, was am Rennen steht (mitDistanz).
 */
function mitStrecke(rennen: RenntagRennen, zeile: Planzeile | undefined, athlet: RenntagAthlet): RenntagRennen {
  const r = mitDistanz(rennen, zeile?.title ?? "");
  if (rennKm(r) != null) return r;
  const imPlan = Number((STRECKE_IM_PLAN.exec(zeile?.detail ?? "")?.[1] ?? "").replace(",", "."));
  const km = imPlan >= 1 ? imPlan : rennArt(r, athlet.sport) === "lauf" ? rennstrecke(alsLaufrennen(r))?.km : null;
  return km ? { ...r, course: { distanzM: Math.round(km * 1000) } } : r;
}

/**
 * Wie die Aufzeichnungen eines Tages zu seinem Rennen stehen. null ohne Rennen, und wo wir zum Aufwaermen nichts
 * sagen (Fussball, CrossFit): dort bleibt alles wie an jedem anderen Tag.
 *
 * `zeilen`: der Plan dieses Tages. Die Zeile des Rennens nennt oft die Distanz und die Dauer, die am Rennen fehlen.
 */
export function renntagStand<A extends RennAufzeichnung>(p: {
  datum: string;
  rennen: readonly RenntagRennen[];
  zeilen: readonly Planzeile[];
  athlet: RenntagAthlet;
  amTag: readonly A[];
}): RenntagStand<A> | null {
  const heute = p.rennen.filter((r) => r.date === p.datum && istRennen(r));
  const zeile = p.zeilen.find((z) => istRennzeile(z, heute));
  const je = heute
    .map((r) => mitStrecke(r, zeile, p.athlet))
    .map((r) => ({ r, art: rennArt(r, p.athlet.sport) }))
    .filter(({ art }) => art !== "fussball" && art !== "sonst")
    .map(({ r, art }) => ({ r, art, ...teileAuf({ art, km: strecke(r, art), start: minuten(rennStart(r)), paceSek: paceAusRennen(r, p.athlet) }, p.amTag) }));
  if (je.length === 0) return null;
  // Zwei Rennen am selben Tag: was fuer eines davon das Rennen ist, ist nie das Drumherum des anderen.
  const teile = p.amTag.filter((a) => je.some((x) => x.teile.includes(a)));
  const { r, art } = je.find((x) => x.teile.length > 0) ?? je[0];
  return {
    rennen: r,
    athlet: p.athlet,
    art,
    teile,
    nebenbei: p.amTag.filter((a) => !teile.includes(a) && je.every((x) => x.nebenbei.includes(a))),
    geduldMin: Math.max(RENNEN_MIN, rennMinuten(r, p.athlet) ?? zeile?.durationMin ?? 0) + NACHLAUF_MIN,
    planMitEinlaufen: nenntEinlaufen(zeile?.detail),
  };
}

/** Ist zu diesem Rennen nur das Aufwaermen da? */
export const rennenFehlt = <A>(s: RenntagStand<A>, a: A): boolean => s.teile.length === 0 && s.nebenbei.includes(a);

/** Ab dieser Minute des Renntags laeuft das Rennen fruehestens: am Start, oder wenn das Aufwaermen vorbei ist. */
function rennenAb<A extends RennAufzeichnung>(s: RenntagStand<A>, a: A): number {
  const von = beginn(a);
  return Math.max(minuten(rennStart(s.rennen)) ?? 0, von == null ? 0 : von + a.durationMin) || 12 * 60;
}

/** Wartet diese Aufzeichnung noch auf die des Rennens? `jetzt`: Ortstag und Minute des Tages. */
export function wartetAufsRennen<A extends RennAufzeichnung>(s: RenntagStand<A>, a: A, jetzt: { iso: string; minuten: number }): boolean {
  if (!rennenFehlt(s, a)) return false;
  if (jetzt.minuten >= NICHT_AB_MIN || jetzt.minuten < NICHT_BIS_MIN) return true;
  return tageZwischenIso(s.rennen.date, jetzt.iso) * 1440 + jetzt.minuten < rennenAb(s, a) + s.geduldMin;
}

/**
 * Hat seit dem Start schon jemand vom Rennen geredet: er selbst, oder der Coach mit der Frage danach? Dann fragt
 * er nicht noch einmal, auch wenn die Aufzeichnung nie kommt.
 */
export function schonBesprochen<A extends RennAufzeichnung>(s: RenntagStand<A>, a: A, verlauf: readonly { role: string; content: string; createdAt: Date }[], zone: string): boolean {
  const vomRennen = (text: string) => nenntRennen(text, s.rennen.name) || /rennen|wettkampf|wie (?:war|lief|ging)/i.test(text);
  return verlauf.some((m) => {
    const am = zonenTeile(m.createdAt, zone);
    const seither = am.iso > s.rennen.date || (am.iso === s.rennen.date && am.minuten >= rennenAb(s, a));
    return seither && (m.role === "user" || (stelltFrage(m.content) && vomRennen(m.content)));
  });
}

/** Der Vermerk an Ein- und Auslaufen: an der Einheit zu lesen, als Nachricht geht er nicht hinaus. */
export const drumherumVermerk = (s: RenntagStand<unknown>): string => `Gehört zum Rennen «${s.rennen.name}».`;

const kurz = (a: RennAufzeichnung): string => `${a.distanceKm > 0 ? `${a.distanceKm} km in ` : ""}${a.durationMin} Min`;

/**
 * Garmin schickt einen Triathlon in Disziplinen, und das Rad kommt oft von einem anderen Geraet und frueher: eine
 * davon ist nie das Rennen, auch wenn noch keine zweite da ist.
 */
const DISZIPLINEN: readonly (SportFamilie | null)[] = ["schwimmen", "rad", "lauf"];
const istDisziplin = (s: { art: RennArt }, a: RennAufzeichnung): boolean => s.art === "triathlon" && DISZIPLINEN.includes(familie(a));

/** Die Aufzeichnung, die das ganze Rennen ist. null, wenn es in Teilen aufgezeichnet ist. */
const inEinem = <A extends RennAufzeichnung>(s: RenntagStand<A>): A | null => (s.teile.length === 1 && !istDisziplin(s, s.teile[0]) ? s.teile[0] : null);

/** Die Zeit am Rennen aus dieser Aufzeichnung. null, wenn sie nicht das ganze Rennen ist: nur das Einlaufen, eine Disziplin. */
export const rennzeitAus = <A extends RennAufzeichnung>(s: RenntagStand<A>, a: A): Rennzeit | null =>
  inEinem(s) === a ? rennzeit({ rennen: s.rennen, athlet: s.athlet, aufzeichnung: a }) : null;

/** Was die Nachricht zu dieser Aufzeichnung ueber das Rennen wissen muss. Leer, wenn sie nichts damit zu tun hat. */
export function renntagFakten<A extends RennAufzeichnung>(s: RenntagStand<A>, a: A): string[] {
  const { rennen: r, art } = s;
  const km = rennKm(r);
  const name = `«${r.name}»${km && !r.name.includes(String(km)) ? ` (${km} km)` : ""}`;
  if (rennenFehlt(s, a)) return [`Das war NICHT das Rennen ${name}, sondern wohl nur das Aufwärmen dazu. Vom Rennen selbst ist keine Aufzeichnung da: schreib nicht, wie es war.`];
  if (!s.teile.includes(a)) return [];
  const disziplin = istDisziplin(s, a);
  const out = [disziplin || s.teile.length > 1 ? `Das war ein Teil des Rennens ${name}.` : `Das war das Rennen ${name}.`];
  if (s.nebenbei.length > 0) out.push(`Ein- oder Auslaufen steht in einer eigenen Aufzeichnung (${s.nebenbei.map(kurz).join(", ")}).`);
  const zeit = rennzeitAus(s, a);
  const soll = strecke(r, art);
  const anteil = !zeit && soll && a.distanceKm > 0 ? a.distanceKm / soll : 1;
  if (disziplin) {
    out.push(`Welche Zeit das ganze Rennen war, weisst du nicht: nenn keine${istGelaufen(s) ? "" : ", und schreib nicht, als wäre er im Ziel"}.`);
  } else if (art === "lauf" && anteil > STARTWERTE.rennzeit.distanzBis) {
    out.push(
      "Einlaufen und Rennen stecken wohl in EINER Aufzeichnung: ihr Schnitt ist nicht das Renntempo, das steht in den Runden. " +
        "Welche Zeit das Rennen allein war, weisst du nicht: nenn keine, und sag ihm, dass er dir die offizielle schicken kann.",
    );
  } else if (anteil < STARTWERTE.rennzeit.distanzVon && s.teile.length === 1) {
    out.push(`Aufgezeichnet sind nur ${a.distanceKm} von ${soll} km. Warum, weisst du nicht: er kann ausgestiegen sein, oder die Uhr hielt an. Schreib nicht, als wäre er im Ziel, und nenn keine Rennzeit.`);
  } else if (s.planMitEinlaufen || s.nebenbei.length > 0) {
    // Den Satz «das Rennen ist deswegen nicht zu kurz» gab das Modell weiter, einmal verkehrt herum (Probe 31.12.2026).
    out.push("Die Dauer im Plan umfasst auch das Einlaufen, diese Aufzeichnung ist nur das Rennen. Vergleich die beiden nicht, auch nicht im Text.");
  }
  return zeit ? [...out, `${rennzeitFakt(zeit)} ${rennzeitAuftrag(zeit)}`] : out;
}

// ── DIE LETZTEN RENNEN ───────────────────────────────────────────────────────

export type GelaufenesRennen<R> = { rennen: R; zeit: Rennzeit | null };

/**
 * Kennt niemand Distanz und Start, kann eine kurze Aufzeichnung das Einlaufen sein. Fuer die Nachricht gilt sie im
 * Zweifel als das Rennen (siehe oben), im Gespraech nicht: am Start hoerte er sonst, das Rennen sei vorbei. Und ein
 * Triathlon in Disziplinen ist erst vorbei, wenn nach einer anderen das Laufen kam.
 */
function sicherDasRennen<A extends RennAufzeichnung>(s: RenntagStand<A>, a: A): boolean {
  if (istDisziplin(s, a)) return familie(a) === "lauf" && s.teile.some((b) => familie(b) !== "lauf" && (beginn(b) ?? Infinity) < (beginn(a) ?? 0));
  return a.durationMin > AUFWAERMEN_MAX_MIN || strecke(s.rennen, s.art) != null || (rennStart(s.rennen) != null && beginn(a) != null);
}

const istGelaufen = <A extends RennAufzeichnung>(s: RenntagStand<A>): boolean => s.teile.some((a) => sicherDasRennen(s, a));

/**
 * Die Rennen, die schon gelaufen sind, das neueste zuerst: es gibt eine Aufzeichnung davon, oder er hat die
 * offizielle Zeit genannt. Im Motocross kommt nach dem ersten Lauf noch einer, dort sagt es nur der Kalender, und
 * ein mehrtaegiges ist erst nach dem letzten Tag vorbei.
 */
export function gelaufeneRennen<R extends RenntagRennen, A extends RennAufzeichnung & { date: string }>(p: {
  heute: string;
  rennen: readonly R[];
  einheiten: readonly A[];
  /** Der Plan der Renntage, soweit noch bekannt. */
  zeilen?: readonly (Planzeile & { date: string })[];
  athlet: RenntagAthlet;
}): GelaufenesRennen<R>[] {
  return p.rennen
    .filter((r) => r.date <= p.heute && (letzterRenntag(r) ?? "") < p.heute && tageZwischenIso(r.date, p.heute) <= STARTWERTE.rennzeit.offiziellImKontextTage && istRennen(r))
    .flatMap((r): GelaufenesRennen<R>[] => {
      const stand = renntagStand({ datum: r.date, rennen: [r], zeilen: (p.zeilen ?? []).filter((z) => z.date === r.date), athlet: p.athlet, amTag: p.einheiten.filter((e) => e.date === r.date) });
      const teile = stand && stand.art !== "mx" ? stand.teile : [];
      const vorbei = stand != null && teile.length > 0 && (r.date < p.heute || istGelaufen(stand));
      if (!vorbei && !r.wettkampfDaten?.resultat?.gesamtSek) return [];
      return [{ rennen: r, zeit: rennzeit({ rennen: stand?.rennen ?? r, athlet: p.athlet, aufzeichnung: stand && inEinem(stand) }) }];
    })
    .sort((a, b) => b.rennen.date.localeCompare(a.rennen.date));
}

/** Was noch bevorsteht. Ist das Rennen von heute gelaufen, gibt es dazu keine Einteilung und keine Frist mehr. */
export const nochNichtGelaufen = <R>(rennen: readonly R[], gelaufen: readonly GelaufenesRennen<R>[]): R[] => rennen.filter((r) => !gelaufen.some((g) => g.rennen === r));

/**
 * Die Ergebnisse fuer den Kontext des Gespraechs. Leer ohne Rennen in den letzten Wochen. Eines ohne Zeit steht auch
 * da: aus der Liste der kommenden ist es weg, und die offizielle Zeit kommt oft erst am Tag danach.
 */
export function rennergebnisText<R extends RenntagRennen & { id?: string }>(gelaufen: readonly GelaufenesRennen<R>[], heute: string): string {
  const { imKontextTage, imKontextHoechstens } = STARTWERTE.rennzeit;
  const zeilen = gelaufen.filter(({ rennen, zeit }) => zeit?.offiziell || tageZwischenIso(rennen.date, heute) <= imKontextTage).slice(0, imKontextHoechstens);
  if (zeilen.length === 0) return "";
  return [
    "Schon vorbei (gerechnet: nennst du Zeit oder Abstand, dann genau diese):",
    ...zeilen.map(({ rennen: r, zeit }) => `- ${r.date}: ${r.name}${r.id ? ` [id ${r.id}]` : ""}. ${zeit ? rennzeitFakt(zeit) : "Eine Zeit für das ganze Rennen gibt es nicht."}`),
    ...(zeilen.some((x) => !x.zeit?.offiziell) ? ["Es zählt die offizielle Zeit. Nennt er sie, trag sie in derselben Antwort mit manage_races ein, ohne nachzufragen (action resultat, nur id und gesamtSek), dann gilt sie."] : []),
  ].join("\n");
}

/**
 * Fuer den Soll-Ist-Vergleich, der nur Plan und Aufzeichnung kennt: ist das neben dieser Rennzeile sicher nur das
 * Drumherum? Bis dahin galt der Wettkampf nach dem Einlaufen als «gemacht».
 */
export function nurDrumherum(zeile: { title: string; sessionTyp?: string | null }, a: Pick<RennAufzeichnung, "title" | "distanceKm" | "durationMin">): boolean {
  if (zeile.sessionTyp !== "wettkampf" || a.durationMin > AUFWAERMEN_MAX_MIN) return false;
  const r = { name: zeile.title, date: "" };
  const km = strecke(r, rennArt(r));
  if (istAufwaermzeile(a)) return km == null || a.distanceKm < km;
  return km != null && a.distanceKm > 0 && a.distanceKm < km * RENNEN_AB_ANTEIL;
}
