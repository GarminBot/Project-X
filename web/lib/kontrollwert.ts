// Passt der Kontrollpuls zur Vorgabe? (R-149, 24.12.2026; der gemeldete Fall F-20)
//
// «5:20-5:50/km, Puls unter 135»: die beiden Zahlen kamen aus zwei Quellen, und bei diesem Tempo
// lag sein Puls noch nie unter 135. Haelt er das Tempo, steht er ueber der Grenze und liest, er sei
// zu hart gelaufen. Darum gilt: der erwartete Puls beim vorgegebenen Tempo (oder den Watt) liegt
// unter dem Deckel. Sonst geht der Vorschlag zurueck an das Modell.
//
// ── WOHER DER ERWARTETE PULS KOMMT ─────────────────────────────────────────
//
// Gemessen an allen Konten, 100 Tage, ohne Strava (24.12.2026):
//   1. Aus seinen eigenen aehnlichen Einheiten (Median): 4 bpm daneben, beim Laufen wie am Rad.
//   2. Aus den Zonentabellen (lib/uhr/zielUmrechnung.ts): 6 bis 9 bpm daneben, je Person bis 33.
//      Darum nur ohne eigene Einheiten, mit viel Spielraum, und nie mit einer zweifelhaften Schwelle.
//
// Intervalle ueber der Schwelle (hit) bekommen kein Urteil: in kurzen Bloecken kommt der Puls nicht
// an. Rein, ohne Datenbank.

import type { PerformanceSettings, VorgabeGroesse, WatchPlan } from "@/db/schema";
import { formatPace } from "./analyticsShaping";
import { istErsatzTitel } from "./ersatzTitel";
import { fuehrung, ohneZielwerte, zielAngaben, GROESSE_NAME, type ZielAngabe } from "./fuehrendeVorgabe";
import { sessionTypAusText } from "./gating";
import { istMxEinheit } from "./mx";
import { sportFamilie, watchSportHinweis, type SportFamilie } from "./sportFamilie";
import { STARTWERTE } from "./startwerte";
import { istLeistungstest } from "./testOhneZiel";
import { shiftIsoDate } from "./time";
import { classifySport } from "./trainingLoad";
import { PACE_FAKTOR, PCT_FTP, PCT_LTHR } from "./uhr/zielUmrechnung";
import { familieDerPlanzeile } from "./wochenvertrag";
import type { ZielwertBefund } from "./zielBaender";

type Ausdauer = "lauf" | "rad";

export type PulsEinheit = {
  date: string;
  type: string;
  title?: string | null;
  durationMin: number;
  avgHr?: number | null;
  avgPaceMinPerKm?: number | null;
  avgWatts?: number | null;
  /** true = gemessen; geschaetzte Watt sagen nichts ueber den Puls. */
  deviceWatts?: boolean | null;
  distanceKm?: number | null;
  elevationGainM?: number | null;
};

export type KontrollLage = {
  /** Seine lockeren Einheiten: Sekunden je km beim Laufen, Watt am Rad, dazu der Ø-Puls. */
  einheiten: readonly { familie: Ausdauer; wert: number; puls: number }[];
  /** Fuer die Zonentabelle; null, wenn eine der beiden Schwellen fehlt oder in Klaerung ist. */
  lauf: { lthr: number; schwelle: number } | null;
  rad: { lthr: number; schwelle: number } | null;
  /** Die FTP, auch wenn der Schwellenpuls fehlt: «65 % FTP» braucht sie. */
  ftp: number | null;
};

export function kontrollLage(ps: PerformanceSettings | null | undefined, einheiten: readonly PulsEinheit[], zweifel: { rad?: string; lauf?: string }, heute: string): KontrollLage {
  const k = STARTWERTE.kontrollpuls;
  const ab = shiftIsoDate(heute, -k.tage);
  const aus: { familie: Ausdauer; wert: number; puls: number }[] = [];
  for (const e of einheiten) {
    if (e.date < ab || e.date > heute || e.durationMin < k.mindestMinuten || !((e.avgHr ?? 0) > 0)) continue;
    // Im Schnitt einer harten Einheit stecken Einlaufen und Pausen: ihr Puls gehoert nicht zum Tempo.
    if (["hit", "schwelle", "wettkampf"].includes(sessionTypAusText(e.title ?? ""))) continue;
    const art = classifySport(e.type);
    if (art === "run") {
      if (!((e.avgPaceMinPerKm ?? 0) > 0)) continue;
      if ((e.distanceKm ?? 0) > 0 && (e.elevationGainM ?? 0) / e.distanceKm! > k.flachHoehenmeterJeKm) continue;
      aus.push({ familie: "lauf", wert: e.avgPaceMinPerKm! * 60, puls: e.avgHr! });
    } else if (art === "ride" && e.deviceWatts === true && (e.avgWatts ?? 0) > 0) {
      aus.push({ familie: "rad", wert: e.avgWatts!, puls: e.avgHr! });
    }
  }
  const pace = ps?.thresholdPaceMinPerKm;
  return {
    einheiten: aus,
    lauf: !zweifel.lauf && ps?.lthrRun && pace ? { lthr: ps.lthrRun, schwelle: pace * 60 } : null,
    rad: !zweifel.rad && ps?.lthrRide && ps.ftpWatts ? { lthr: ps.lthrRide, schwelle: ps.ftpWatts } : null,
    ftp: ps?.ftpWatts ?? null,
  };
}

// Stuetzpunkte: Anteil der Schwelle gegen Anteil des Schwellenpulses, an den Zonengrenzen.
const LAUF_PUNKTE = (["z1", "z2", "z3", "z4"] as const).map((z) => [1 / PACE_FAKTOR[z], PCT_LTHR[z]] as const);
const RAD_PUNKTE = (["z1", "z2", "z3", "z4"] as const).map((z, i) => [PCT_FTP[i], PCT_LTHR[z]] as const);

function linear(punkte: readonly (readonly [number, number])[], x: number): number {
  let i = 0;
  while (i < punkte.length - 2 && x > punkte[i + 1][0]) i++;
  const [a, b] = [punkte[i], punkte[i + 1]];
  return a[1] + ((x - a[0]) * (b[1] - a[1])) / (b[0] - a[0]);
}

const median = (werte: readonly number[]): number => {
  const s = [...werte].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export type ErwarteterPuls = { puls: number; einheiten: number; spielraumProzent: number };

/** Der Puls, der zu diesem Tempo (Sekunden je km) oder diesen Watt gehoert; null, wenn wir es nicht wissen. */
export function erwarteterPuls(lage: KontrollLage, familie: Ausdauer, wert: number, locker: boolean): ErwarteterPuls | null {
  const k = STARTWERTE.kontrollpuls;
  if (locker) {
    const nah = lage.einheiten.filter((e) => e.familie === familie && Math.abs(e.wert / wert - 1) <= k.aehnlichProzent / 100);
    if (nah.length >= k.mindestEinheiten) return { puls: Math.round(median(nah.map((e) => e.puls))), einheiten: nah.length, spielraumProzent: k.spielraumProzent.einheiten };
  }
  const t = lage[familie];
  if (!t) return null;
  const anteil = familie === "lauf" ? t.schwelle / wert : wert / t.schwelle;
  // Ueber der Schwelle wird aus der Tabelle keine Vorhersage mehr.
  const puls = Math.min(PCT_LTHR.z4, linear(familie === "lauf" ? LAUF_PUNKTE : RAD_PUNKTE, anteil)) * t.lthr;
  return { puls: Math.round(puls), einheiten: 0, spielraumProzent: k.spielraumProzent.tabelle };
}

export type KontrollZeile = { date: string; title: string; detail?: string | null; sessionTyp?: string | null; watchSport?: string | null; watchPlan?: Pick<WatchPlan, "steps"> | null };

type Unpassend = { deckel: ZielAngabe; vorgabe: ZielAngabe; erwartet: ErwarteterPuls; fuehrt: VorgabeGroesse };

const mitte = (a: ZielAngabe): number | null => (a.von != null && a.bis != null ? (a.von + a.bis) / 2 : (a.von ?? a.bis));

/** Der erste Puls-Deckel, unter dem das Tempo (oder die Watt) daneben nicht zu halten ist. */
function unpassend(z: KontrollZeile, lage: KontrollLage, hauptFamilie: SportFamilie | null): Unpassend | null {
  if (z.sessionTyp !== "schwelle" && z.sessionTyp !== "z1z2") return null;
  if (istErsatzTitel(z.title) || istLeistungstest(z) || istMxEinheit(z.title, z.detail)) return null;
  const vomTitel = familieDerPlanzeile(z.title);
  const familie = (vomTitel && vomTitel !== "sonst" && vomTitel !== "kraft" ? vomTitel : null) ?? sportFamilie(watchSportHinweis(z.watchSport ?? undefined)) ?? hauptFamilie;
  if (familie !== "lauf" && familie !== "rad") return null;
  const alle = zielAngaben(z.detail ?? "").filter((a) => !a.abbruch);
  const partner = alle.filter((a) => a.groesse === (familie === "lauf" ? "tempo" : "watt"));
  if (partner.length === 0) return null;
  const abstand = (a: ZielAngabe, b: ZielAngabe) => (a.ab < b.ab ? b.ab - a.bisStelle : a.ab - b.bisStelle);
  for (const deckel of alle.filter((a) => a.groesse === "puls" && a.bis != null && !a.nebenteil)) {
    // Das Tempo gleich daneben, bei gleichem Abstand das davor («5:50/km, Puls unter 150, dann …»).
    const vorgabe = partner.reduce((n, p) => (abstand(p, deckel) < abstand(n, deckel) ? p : n));
    // Gehoert er zum Einlaufen oder zur Pause («dazwischen 126–169 W, Puls bis 166»), ist er keine Vorgabe.
    if (vorgabe.nebenteil) continue;
    const roh = mitte(vorgabe);
    const wert = roh != null && /%/.test(vorgabe.roh) ? (lage.ftp ? (roh / 100) * lage.ftp : null) : roh;
    if (!wert) continue;
    const erwartet = erwarteterPuls(lage, familie, wert, z.sessionTyp === "z1z2");
    if (erwartet && erwartet.puls > deckel.bis! * (1 + erwartet.spielraumProzent / 100)) return { deckel, vorgabe, erwartet, fuehrt: fuehrung({ title: z.title, detail: z.detail, watchPlan: z.watchPlan }).groesse };
  }
  return null;
}

const kurzDatum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const zeigeMitte = (a: ZielAngabe): string => (a.groesse === "tempo" ? formatPace((mitte(a) ?? 0) / 60) : a.roh);

/** Der Validator dazu: Vorgabe und Kontrollwert, die nicht zusammenpassen, ab `ab`. */
export function kontrollwertBefunde(zeilen: readonly KontrollZeile[], lage: KontrollLage, opts: { ab: string; hauptFamilie?: SportFamilie | null }): ZielwertBefund[] {
  return zeilen.flatMap((z) => {
    const u = z.date < opts.ab ? null : unpassend(z, lage, opts.hauptFamilie ?? null);
    if (!u) return [];
    const { vorgabe, deckel, erwartet } = u;
    const woher =
      erwartet.einheiten > 0
        ? `In seinen letzten ${erwartet.einheiten} ähnlichen Einheiten lag der Puls bei ${zeigeMitte(vorgabe)} im Mittel bei ${erwartet.puls}`
        : `Nach seinen Zonen gehört zu ${zeigeMitte(vorgabe)} ein Puls um ${erwartet.puls}`;
    const groesse = GROESSE_NAME[vorgabe.groesse];
    const nachPuls = u.fuehrt === "puls";
    return [
      {
        datum: z.date,
        text:
          `${kurzDatum(z.date)} «${z.title}»: ${vorgabe.roh} und ${deckel.roh} passen nicht zusammen. ${woher}. ` +
          `Hält er das eine, bricht er das andere. Führ die Einheit nach EINER Grösse: nimm ein ${groesse === "Tempo" ? "Tempo" : "Wattband"}, das zu diesem Puls passt, oder lass eine der beiden Zahlen weg. Eine ärztliche Pulsgrenze bleibt immer.`,
        athletenText: `Am ${kurzDatum(z.date)} passen ${groesse} und Pulsgrenze nicht zusammen. Richte dich nach ${nachPuls ? "dem Puls" : groesse === "Tempo" ? "dem Tempo" : "den Watt"}, die andere Zahl ist nur Kontrolle. Der Coach passt sie noch an.`,
      },
    ];
  });
}

/**
 * Die Beschreibung ohne die Zahl, die nicht passt; null, wenn nichts zu tun ist oder kein lesbarer
 * Text uebrig bliebe. In einer lockeren Einheit bleibt der Puls stehen: er ist die vorsichtigere
 * Grenze und kann eine aerztliche sein. An der Schwelle bleibt die Vorgabe aus dem Test.
 */
export function ohneUnpassendes(z: KontrollZeile, lage: KontrollLage, hauptFamilie: SportFamilie | null): string | null {
  const u = unpassend(z, lage, hauptFamilie);
  if (!u) return null;
  const pulsBleibt = u.fuehrt === "puls" || z.sessionTyp === "z1z2" || zielAngaben(z.detail ?? "").some((a) => a.abbruch);
  const neu = ohneZielwerte(z.detail ?? "", [pulsBleibt ? (u.vorgabe.groesse as "tempo" | "watt") : "puls"]);
  return neu != null && neu !== z.detail ? neu : null;
}
