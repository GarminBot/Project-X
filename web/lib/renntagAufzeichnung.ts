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
import { istHuegelig, istRennen, mitDistanz, nenntEinlaufen, paceAusRennen, paceText, rennArt, rennKm, rennStart, zielband, type RennArt, type RenntagAthlet, type RenntagRennen } from "./renntag";
import { istAufwaermzeile, istRennzeile, nenntRennen, rennMinuten } from "./renntagPlan";
import { passtZurEinheit, sportFamilie, type SportFamilie } from "./sportFamilie";
import { ortszeitAusStempel, tageZwischenIso, zonenTeile } from "./time";

export type RennAufzeichnung = {
  title: string;
  type?: string | null;
  distanceKm: number;
  durationMin: number;
  avgPaceMinPerKm?: number | null;
  /** Ortszeit in den Ziffern (activities.started_at). */
  startedAt?: string | null;
};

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

/**
 * Wie die Aufzeichnungen eines Tages zu seinem Rennen stehen. null ohne Rennen, und wo wir zum Aufwaermen nichts
 * sagen (Fussball, CrossFit): dort bleibt alles wie an jedem anderen Tag.
 *
 * `zeilen`: der Plan dieses Tages. Die Zeile des Rennens nennt oft die Distanz und die Dauer, die am Rennen fehlen.
 */
export function renntagStand<A extends RennAufzeichnung>(p: {
  datum: string;
  rennen: readonly RenntagRennen[];
  zeilen: readonly { title: string; detail?: string | null; sessionTyp?: string | null; durationMin?: number | null }[];
  athlet: RenntagAthlet;
  amTag: readonly A[];
}): RenntagStand<A> | null {
  const heute = p.rennen.filter((r) => r.date === p.datum && istRennen(r));
  const zeile = p.zeilen.find((z) => istRennzeile(z, heute));
  const je = heute
    .map((r) => mitDistanz(r, zeile?.title ?? ""))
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

/** Was die Nachricht zu dieser Aufzeichnung ueber das Rennen wissen muss. Leer, wenn sie nichts damit zu tun hat. */
export function renntagFakten<A extends RennAufzeichnung>(s: RenntagStand<A>, a: A): string[] {
  const { rennen: r, art } = s;
  const km = rennKm(r);
  const name = `«${r.name}»${km && !r.name.includes(String(km)) ? ` (${km} km)` : ""}`;
  if (rennenFehlt(s, a)) return [`Das war NICHT das Rennen ${name}, sondern wohl nur das Aufwärmen dazu. Vom Rennen selbst ist keine Aufzeichnung da: schreib nicht, wie es war.`];
  if (!s.teile.includes(a)) return [];
  const out = [s.teile.length > 1 ? `Das war ein Teil des Rennens ${name}.` : `Das war das Rennen ${name}.`];
  if (s.nebenbei.length > 0) out.push(`Ein- oder Auslaufen steht in einer eigenen Aufzeichnung (${s.nebenbei.map(kurz).join(", ")}).`);
  if (s.planMitEinlaufen || s.nebenbei.length > 0) out.push("Die Dauer im Plan umfasst auch das Einlaufen: das Rennen ist deswegen nicht zu kurz.");
  const pace = a.avgPaceMinPerKm ?? (a.distanceKm > 0 ? a.durationMin / a.distanceKm : null);
  if (art !== "lauf" || !km || !pace || a.distanceKm <= 0) return out;
  if (a.distanceKm > km * 1.15) {
    out.push("Einlaufen und Rennen stecken wohl in EINER Aufzeichnung: ihr Schnitt ist nicht das Renntempo, das steht in den Runden.");
  } else if (a.distanceKm >= km * 0.95 && !istHuegelig(r)) {
    const seine = r.wettkampfDaten?.renntag?.zielPace;
    const sek = paceAusRennen(r, s.athlet);
    const ziel = zielband(r, s.athlet);
    if (ziel) {
      const ist = Math.round(pace * 60);
      const urteil = ist < ziel.vonSek ? "schneller als das Ziel" : ist > ziel.bisSek ? "langsamer als das Ziel" : "im Ziel";
      out.push(`Ziel am Rennen: ${seine || !sek ? paceText(ziel) : paceText({ vonSek: sek, bisSek: sek })}. Schnitt laut Uhr: ${paceText({ vonSek: ist, bisSek: ist })}, ${urteil}. Die Uhr misst meist etwas mehr als die Strecke, es zählt die offizielle Zeit.`);
    }
  }
  return out;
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
