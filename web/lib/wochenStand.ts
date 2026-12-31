// Was eine Kalenderwoche traegt und was sie hoechstens tragen darf, gerechnet und als Satz fuer den
// Coach (28.12.2026).
//
// ── DER ANLASS ──────────────────────────────────────────────────────────────
// Schlug der Coach etwas vor, das ihm kein Werkzeug vorgerechnet hatte, zaehlte er die Minuten der
// Woche selbst zusammen. Die Summe stimmte nicht: genannt war eine unter der Grenze, in Wahrheit lag
// sie darueber, und der Code lehnte genau den Weg ab, den der Athlet eben gewaehlt hatte. Auch nach
// dem Speichern nannte das Werkzeug keine Summe, also rechnete er auch dort selbst.
//
// Jetzt steht ueberall, wo es um den Umfang geht, was der Code rechnet: dieselben Minuten und
// dieselbe Grenze wie in der Pruefung des Plans (lib/wochenumfang.ts, lib/lastJeSportart.ts). Was
// er danach schreibt, vergleicht lib/engines/wochenMinuten.ts damit.
//
// Reine Rechnung, ohne Datenbank.

import { GRUNDLAGE_KOPF, type WochenZahlen } from "./engines/wochenMinuten";
import { minutenDerSportart, sportGrenzeFuer, sportHerkunft, sportMinutenDerWoche, stossWort, type LastPlanZeile } from "./lastJeSportart";
import { zaehltZumUmfang } from "./pistentag";
import { sportFamilie, type SportFamilie } from "./sportFamilie";
import { shiftIsoDate, wochenMontag } from "./time";
import { bezugsMontag, entlastungBezug, entlastungBis, grenzeFuer, grundlageDerGrenze, imAufbau, UMFANG_SPIEL_MIN, wochenMinuten, type GrundDerGrenze, type Grundlage, type UmfangKontext, type WochenGrenze } from "./wochenumfang";

export type SportStand = { familie: SportFamilie; wort: string; minuten: number; grenze: number; grundlage: string };

export type WochenStand = {
  montag: string;
  /** Vor heute trainiert plus ab heute geplant, gezaehlt wie in der Pruefung des Plans. */
  minuten: number;
  /** Davon vor heute trainiert. */
  trainiert: number;
  /** Hoechstens so viele. Null, wenn keine Grenze gilt (zu wenig Daten, Lager, Rennserie, krank). */
  grenze: number | null;
  /** Die Stunden dieser Woche hat er selbst oder sein Trainer vorgegeben: dann ist `grenze` die Vorgabe. */
  vorgegeben: boolean;
  /** Er wollte nach der Rueckfrage mehr (lib/bestaetigteWoche.ts): `grenze` ist der Stand der Woche, das hier die gerechnete Zahl. */
  gerechnet?: number;
  /** Liegt die Grenze tiefer als gewohnt, der Grund: die erste Antwort auf «warum nur so wenig?». */
  warum?: string;
  /** Die Zahlen hinter der Grenze, fuer die Frage «von welcher Woche aus rechnest du?» (grundlageText). Fehlt bei einer Vorgabe. */
  grundlage?: Grundlage;
  /** Sportarten mit Stossbelastung, deren eigene, tiefere Grenze erreicht ist oder weniger Platz laesst als die der ganzen Woche. */
  sportarten: SportStand[];
};

/** Warum eine Woche weniger traegt als sonst: der Coach nennt es, wenn er gefragt wird. */
function warumWeniger(g: Pick<WochenGrenze, "grund" | "ohneVorgabe" | "ohneSteigerung">): string | null {
  if (g.grund === "krankheit") return "Aufbau nach der Krankheit";
  if (g.grund === "schrittweise") return "schrittweise zurück, nach mehreren Wochen mit wenig Training";
  if (g.grund === "wiedereinstieg") return "Wiedereinstieg nach der Pause";
  if (g.grund === "verletzung") return "Weg zurück nach der Verletzung";
  if (g.grund === "ziel") return "keine Steigerung über sein Wochenziel hinaus";
  if (g.grund === "bestaetigt") return `so viel hat er nach der Rückfrage bestätigt, gerechnet wären es höchstens ${g.ohneVorgabe} Min; von sich aus kürzt diese Woche niemand`;
  return g.grund === "rampe" && g.ohneSteigerung ? "noch ohne Steigerung, weil die Woche davor deutlich unter dem Schnitt lag" : null;
}

const mitGrundlage = (...p: Parameters<typeof grundlageDerGrenze>): { grundlage?: Grundlage } => {
  const grundlage = grundlageDerGrenze(...p);
  return grundlage ? { grundlage } : {};
};

/** Das Hoechste fuer diese Woche, mit denselben Ausnahmen wie umfangsVerstoesse. */
function hoechstens(montag: string, k: UmfangKontext): Pick<WochenStand, "grenze" | "vorgegeben" | "gerechnet" | "warum" | "grundlage"> {
  // Der Aufbau nach einer Krankheit geht allem anderen vor.
  if (imAufbau(montag, k.rueckkehr).length === 0) {
    if (k.ausgenommenAm?.(montag) === true) return { grenze: null, vorgegeben: false };
    const vorgabe = k.vorgabeMin?.(montag);
    if (vorgabe != null) return { grenze: vorgabe > 0 ? vorgabe : null, vorgegeben: vorgabe > 0 };
    if (k.entlastungAm?.(montag) === true || k.benanntEntlastung === montag) {
      const bezug = entlastungBezug(montag, k);
      if (!bezug) return { grenze: null, vorgegeben: false };
      const gerechnet = entlastungBis(montag, bezug.minuten, { ...k, bestaetigt: undefined });
      const grenze = entlastungBis(montag, bezug.minuten, k);
      if (grenze > gerechnet) return ausGrund({ grenze, grund: "bestaetigt", ohneVorgabe: gerechnet, gerechnetAus: "entlastung" }, montag, k);
      return { grenze, vorgegeben: false, warum: "Entlastungswoche", ...mitGrundlage({ grund: "entlastung" }, montag, k) };
    }
  }
  const g = grenzeFuer(montag, k);
  return g ? ausGrund(g, montag, k) : { grenze: null, vorgegeben: false };
}

function ausGrund(g: Pick<WochenGrenze, "grenze" | "grund" | "ohneSteigerung"> & GrundDerGrenze, montag: string, k: UmfangKontext): Pick<WochenStand, "grenze" | "vorgegeben" | "gerechnet" | "warum" | "grundlage"> {
  const warum = warumWeniger(g);
  const gerechnet = g.grund === "bestaetigt" && g.ohneVorgabe != null ? { gerechnet: g.ohneVorgabe } : {};
  return { grenze: g.grenze, vorgegeben: g.grund === "vorgabe", ...gerechnet, ...(warum ? { warum } : {}), ...mitGrundlage(g, montag, k) };
}

/** Die Woche ab `montag`, oder null, wenn sie noch nicht ausgeplant ist: dann steht ihre Summe nicht fest. */
export function wochenStand(zeilen: readonly LastPlanZeile[], k: UmfangKontext, montag: string): WochenStand | null {
  const minuten = wochenMinuten(zeilen, k, montag);
  if (minuten == null) return null;
  const { grenze, vorgegeben, ...gruende } = hoechstens(montag, k);
  const last = vorgegeben ? null : k.jeSportart;
  const sportarten = (last?.sportarten ?? []).flatMap((s): SportStand[] => {
    const g = sportGrenzeFuer(montag, s, k.heute);
    const seine = g ? sportMinutenDerWoche(zeilen, last!, s.familie, k.heute, montag) : null;
    // Haelt die Grenze der ganzen Woche sie mit ein, genuegt deren Zahl (wie in alleUmfangsVerstoesse).
    if (!g || !seine || (grenze != null && (grenze <= g.grenze || (seine <= g.grenze && grenze - minuten <= g.grenze - seine)))) return [];
    return [{ familie: s.familie, wort: stossWort(s.familie), minuten: seine, grenze: g.grenze, grundlage: sportHerkunft(g, s.familie) }];
  });
  const vorbei = [0, 1, 2, 3, 4, 5, 6].map((i) => shiftIsoDate(montag, i)).filter((d) => d < k.heute);
  return { montag, minuten, trainiert: Math.round(vorbei.reduce((s, d) => s + (k.vergangenProTag.get(d) ?? 0), 0)), grenze, vorgegeben, ...gruende, sportarten };
}

/** Eine Woche, die noch nicht ausgeplant ist: ihre Summe steht nicht fest, was sie hoechstens tragen darf schon. */
export type OffeneWoche = Pick<WochenStand, "montag" | "grenze" | "vorgegeben" | "warum" | "grundlage">;
export const offeneWoche = (k: UmfangKontext, montag: string): OffeneWoche => ({ montag, ...hoechstens(montag, k) });

const name = (montag: string) => `Woche ab ${montag.slice(8, 10)}.${montag.slice(5, 7)}.`;
/** Ein Tag ohne Zeile: die Woche wird erst noch geplant. */
export const nichtAusgeplant = (s: OffeneWoche): string => `${name(s.montag)}: noch nicht ausgeplant, ihre Summe steht noch nicht fest${grenzText(s)}`;
const grenzText = (s: OffeneWoche) => (s.grenze == null ? "" : `, ${s.vorgegeben ? "vorgegeben" : "höchstens"} ${s.grenze} Min${s.warum ? ` (${s.warum})` : ""}`);

/** Liegt die Woche ein paar Minuten darueber und geht trotzdem durch? Dann braucht die Zahl diese Erklaerung. */
const spielText = (s: WochenStand): string => {
  const zuViel = [...(s.grenze != null && !s.vorgegeben ? [s.minuten - s.grenze] : []), ...s.sportarten.map((x) => x.minuten - x.grenze)].filter((n) => n > 0);
  return zuViel.length > 0 && zuViel.every((n) => n <= UMFANG_SPIEL_MIN) ? ` (bis ${UMFANG_SPIEL_MIN} Min darüber geht es durch)` : "";
};

/** «Woche ab 28.12.: 184 Min, höchstens 184 Min; davon 120 Min Laufen, höchstens 130 Min». */
export const standText = (s: WochenStand): string =>
  `${name(s.montag)}: ${s.minuten} Min${grenzText(s)}${s.sportarten.map((x) => `; davon ${x.minuten} Min ${x.wort}, höchstens ${x.grenze} Min`).join("")}${spielText(s)}`;

/** Dieselbe Woche vor und nach einer Aenderung. */
export function vergleichText(vorher: WochenStand | null, nachher: WochenStand): string {
  if (!vorher) return standText(nachher);
  const sport = nachher.sportarten.map((x) => {
    const davor = vorher.sportarten.find((v) => v.familie === x.familie);
    return `; davon ${davor ? `jetzt ${davor.minuten}, danach ` : ""}${x.minuten} Min ${x.wort}, höchstens ${x.grenze} Min`;
  });
  return `${name(nachher.montag)}: jetzt ${vorher.minuten} Min, mit dieser Änderung ${nachher.minuten} Min${grenzText(nachher)}${sport.join("")}`;
}

/**
 * Worauf die Grenzen beruhen, einmal fuer die ganze Antwort des Werkzeugs, "" ohne eine gerechnete Grenze.
 *
 * Der Anlass (29.12.2026): das Werkzeug nannte nur die Grenze. Gefragt, von welcher Woche aus er rechnet,
 * nahm der Coach die Erklaerung aus einer Notiz im Gedaechtnis («ab der letzten normalen Woche»), und die
 * stimmte nicht. Wer eine Zahl nennt, muss auch wissen, woher sie kommt.
 */
export function grundlageText(staende: readonly (OffeneWoche & { sportarten?: readonly SportStand[] })[]): string {
  const je = staende.flatMap((s) => (s.grenze != null && s.grundlage ? [{ woche: name(s.montag), ...s.grundlage }] : []));
  // Meist haengen alle Wochen am selben Schnitt: der steht einmal da, und nur der Weg von dort je Woche.
  const basen = [...new Set(je.map((x) => x.basis))].map((basis) => {
    const wege = je.filter((x) => x.basis === basis);
    const kopf = `${wege.length < je.length ? `${wege[0].woche}: ` : ""}${basis}`;
    return wege.every((x) => x.weiter === wege[0].weiter) ? `${kopf}, ${wege[0].weiter}` : `${kopf}: ${wege.map((x) => `${x.woche} ${x.weiter}`).join("; ")}`;
  });
  const teile = [...basen, ...new Set(staende.flatMap((s) => (s.sportarten ?? []).map((x) => `${x.wort} allein: ${x.grundlage}`)))];
  return teile.length > 0 ? `${GRUNDLAGE_KOPF}, in Minuten je Woche: ${teile.join("; ")}. Fragt er danach, sagst du genau das. Steht im Gedächtnis oder im Gespräch eine andere Rechnung, auch von dir, ist sie überholt: wiederhol sie nicht` : "";
}

/** Die Zahlen aus dieser Begruendung: erklaert der Coach sie, sind sie keine erfundene Wochensumme (lib/engines/wochenMinuten.ts). */
export const grundlageZahlen = (k: UmfangKontext): number[] =>
  [k.schnitt, ...(k.jeSportart?.sportarten ?? []).map((s) => s.schnittVor(bezugsMontag(k.heute)))]
    .flatMap((s) => [s.minuten ?? 0, ...s.wochen.map((w) => w.minuten)])
    .concat(k.wiedereinstieg?.vorher ?? 0, k.nachVerletzung?.vorher ?? 0, (k.jeSportart?.sportarten ?? []).map((s) => s.nachVerletzung?.vorher ?? 0))
    .filter((n) => n > 0);

/**
 * So viele Minuten hebt eine Aenderung die Woche ueber ihre Grenze, 0 = gar nicht. Wegen des Spielraums geht
 * das bis UMFANG_SPIEL_MIN durch, wenn er es will. Als eigener Vorschlag nicht: in der Gespraechsprobe nannte
 * der Coach 180 als das Hoechste und bot im selben Atemzug 190 an (28.12.2026).
 */
export function hebtDarueber(vorher: WochenStand | null, nachher: WochenStand | null): number {
  if (!nachher || nachher.vorgegeben) return 0;
  const um = (neu: number, alt: number, grenze: number | null) => (grenze != null && neu > alt ? Math.max(0, neu - grenze) : 0);
  return Math.max(
    um(nachher.minuten, vorher?.minuten ?? 0, nachher.grenze),
    ...nachher.sportarten.map((x) => um(x.minuten, vorher?.sportarten.find((v) => v.familie === x.familie)?.minuten ?? 0, x.grenze)),
  );
}

/** So viele Wochen voraus kann der Coach eine Zahl nennen, die der Code kennt. */
const WOCHEN_VORAUS = 6;

type Geplant = LastPlanZeile;
type Getan = { date: string; type: string; title?: string | null; durationMin?: number | null };

/**
 * Alles, was der Code zu den Wochen ab heute gerechnet hat, fuer die Pruefung der fertigen Antwort
 * (lib/engines/wochenMinuten.ts). Mehrere Zahlen je Woche, denn der Coach liest mehrere: die Summe des
 * Werkzeugs, im Kontext den Plan erst ab heute, und was bis heute aufgezeichnet ist.
 */
export function wochenZahlen(p: {
  heute: string;
  k: UmfangKontext | null;
  /** Die Zeilen, die auch die Pruefung des Plans zaehlt. */
  zeilen: readonly LastPlanZeile[];
  /** Der Plan ab heute, wie er im Kontext steht. */
  sicht: readonly Geplant[];
  /** Die Aufzeichnungen, zusammengefuehrt. */
  einheiten: readonly Getan[];
}): WochenZahlen[] {
  const montagJetzt = wochenMontag(p.heute);
  const summe = (xs: readonly { durationMin?: number | null }[]) => Math.round(xs.reduce((s, x) => s + (x.durationMin ?? 0), 0));
  return Array.from({ length: WOCHEN_VORAUS }, (_, w) => shiftIsoDate(montagJetzt, 7 * w)).map((montag) => {
    const inDerWoche = (x: { date: string }) => wochenMontag(x.date) === montag;
    const plan = p.sicht.filter((z) => inDerWoche(z) && z.date >= p.heute && z.sessionTyp !== "ruhe" && zaehltZumUmfang({ title: z.title }));
    const getan = p.einheiten.filter((a) => inDerWoche(a) && a.date <= p.heute && zaehltZumUmfang(a));
    const stand = p.k ? wochenStand(p.zeilen, p.k, montag) : null;
    /** Ab heute geplant, bis heute getan, und beides zusammen mit dem, was heute wirklich war. */
    const teile = (pl: readonly Geplant[], ge: readonly Getan[]) => [summe(pl), summe(ge), summe(ge) + summe(pl.filter((z) => z.date > p.heute))];
    const grenze = p.k && !stand ? hoechstens(montag, p.k).grenze : null;
    const last = p.k?.jeSportart;
    const laufSumme = last ? sportMinutenDerWoche(p.zeilen, last, "lauf", p.heute, montag) : null;
    const laeufe = teile(plan.filter((z) => minutenDerSportart(z, "lauf", null) > 0), getan.filter((a) => sportFamilie(a.type) === "lauf"));
    const jeTag = new Map<string, number>();
    for (const x of [...plan, ...getan]) jeTag.set(x.date, (jeTag.get(x.date) ?? 0) + (x.durationMin ?? 0));
    return {
      montag,
      summen: [stand?.minuten, grenze, ...teile(plan, getan)].filter((n): n is number => n != null && n > 0),
      laufen: [laufSumme, ...laeufe].filter((n): n is number => n != null && n > 0),
      einheiten: [...plan, ...getan].map((x) => x.durationMin ?? 0).concat([...jeTag.values()]).filter((n) => n > 0),
      laengsterTag: Math.max(0, ...jeTag.values()),
      ...(stand ? { grenzen: [stand.grenze, stand.gerechnet, ...stand.sportarten.map((x) => x.grenze)].filter((n): n is number => n != null), text: standText(stand), satz: `Im Plan stehen für die ${name(montag)} ${stand.minuten} Minuten.` } : {}),
    };
  });
}

/** Woher seine Wochenminuten kommen, fuer jede Antwort des Werkzeugs, in der es um den Umfang geht. */
export const NUR_GERECHNETE =
  "Wochenminuten nennst du nur, wie sie hier stehen, und rechnest keine selbst. Schlägst du etwas anderes vor, ruf das Werkzeug zuerst mit nurPruefen: true auf, es rechnet dir die Woche aus und speichert nichts.";
