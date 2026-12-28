// Der vorgegebene Plan (R-127): einlesen, bestaetigen lassen, aufraeumen, Rueckfrage zum Trainer.
//
// Gibt der Trainer oder der Athlet einen Plan ueber mehrere Wochen vor, steht er als Struktur im
// Wochenskelett (lib/makroplan.ts, dazu Regeln in lib/festeRegeln.ts), nicht als Satz im Gedaechtnis.
// Diese Datei entscheidet drei Dinge, die sonst das Modell entschied:
//
//   1. BESTAETIGEN. Aus einem Dokument gelesene Zahlen gelten erst, wenn er sie gesehen hat. Was nicht
//      gelesen wurde, fragt der Coach, er ergaenzt es nicht (`vorgabenTor`, `luecken`).
//   2. AUFRAEUMEN. Eintraege des alten Wochenskeletts, die dem neuen Plan widersprechen, fallen beim
//      Speichern weg und stehen in der Rueckmeldung (`ohneWiderspruch`). Sonst trug die Planung
//      weiter die Kraft vom Montag ein, an dem der neue Plan Ruhe vorsieht.
//   3. DIE EINE RUECKFRAGE. Will er etwas gegen den Plan seines Trainers, fragt der Coach einmal, ob
//      es abgesprochen ist, und fuehrt es danach aus (`trainerGeklaert`).
//
// Rein, ohne Datenbank.

import type { RegelEinheit, SkelettEintrag, SkelettMakroWoche, SkelettRegel, SkelettWochenregel, TrainingSkeleton, Wochentag } from "@/db/schema";
import { anzahlText, mergeRegeln, normalisiereRegeln, regelText } from "./festeRegeln";
import { nebenDemFenster, nenntGeraet } from "./festeRegelnPruefung";
import { makroWocheAm, makroWocheText, normalisiereMakroplan, type Makroplan } from "./makroplan";
import { faelltAus, mitAusfall, normalisiereSkelett } from "./skeleton";
import { sportFamilie } from "./sportFamilie";
import { shiftIsoDate, wochenMontag } from "./time";
import { listeAusEingabe } from "./werkzeugListe";
import { genannteZahlen } from "./wertBeleg";
import { grenzeFuer, type UmfangKontext } from "./wochenumfang";

type Nachricht = { role: string; content: string };

// ── DIE RUECKFRAGE ZUM TRAINER ──────────────────────────────────────────────

const VOR = "(?<![a-zäöüß])";
const NACH = "(?![a-zäöüß])";
/** Auch «mein Coach»: ihm gegenueber meint das den Menschen, nicht diese App. */
const TRAINER = `${VOR}(?:trainer(?:in|s)?|(?<=(?:mein|unser)\\w*\\s)coach(?:in|s)?)${NACH}`;
const ABSPRACHE = String.raw`(?:ab|be)gesprochen|besprochen|abgestimmt|abgemacht|(?:ab)?gekl(?:ä|ae)rt|einverstanden|erlaubt|vorgeschlagen|gesagt|sagte?|meinte?|findet|fand`;
/**
 * Der Trainer und die Absprache im selben Satz: «mein Trainer weiss Bescheid», «abgesprochen mit dem
 * Trainer», «mein Trainer will das so». Das Wollen und das Okay zaehlen nur, wenn sie seine sind:
 * «ich will trotz Trainer am Donnerstag fahren» klaert nichts.
 */
const MIT_TRAINER = new RegExp(
  [
    String.raw`${TRAINER}[^.!?\n]*?${VOR}(?:${ABSPRACHE}|bescheid|wei(?:ss|ß)|in ordnung|ok(?:ay)?)${NACH}`,
    String.raw`${TRAINER}\s+(?:will|m(?:ö|oe)chte|wollte)${NACH}`,
    String.raw`${VOR}(?:${ABSPRACHE}|ok(?:ay)?|in ordnung)(?:\s+(?:mit|f(?:ü|ue)r|so|das|es|auch|mein\w*|dein\w*|unser\w*|de[rnm]|die)){0,3}\s+${TRAINER}`,
    String.raw`${VOR}(?:will|m(?:ö|oe)chte|wollte|wei(?:ss|ß))\s+(?:(?:das|es)\s+)?(?:meine?|deine?|unsere?|der|die)\s+${TRAINER}`,
  ].join("|"),
  "i",
);
/** Beim Namen: «mit Erika abgesprochen», «Erika weiss Bescheid». Ohne /i, denn der grosse Buchstabe zaehlt. */
const MIT_NAMEN = /(?<![A-Za-zÄÖÜäöüß])[Mm]it\s+[A-ZÄÖÜ][a-zäöüß]+\s+(?:(?:so|das|es|schon|auch|bereits)\s+)?(?:abgesprochen|abgestimmt|abgekl(?:ä|ae)rt|gekl(?:ä|ae)rt|besprochen|[Rr](?:ü|ue)cksprache)|(?<![A-Za-zÄÖÜäöüß])[A-ZÄÖÜ][a-zäöüß]+\s+(?:wei(?:ss|ß)\s+(?:es|davon|[Bb]escheid)|ist\s+(?:einverstanden|informiert))/;
/** Fragt der Coach, ob es abgesprochen ist? Auch beim Namen: seine eine Frage gilt, wie er sie auch stellt. */
const COACH_FRAGT = /mit\s+\S+(?:\s+\S+){0,3}\s+(?:abgesprochen|abgestimmt|abgekl(?:ä|ae)rt|gekl(?:ä|ae)rt|besprochen)|r(?:ü|ue)cksprache|wei(?:ss|ß)\s+\S+(?:\s+\S+)?\s+(?:davon|bescheid)/i;
/** «Der Plan vom Trainer ist ok» meint den Plan. */
const PLAN_VOM_TRAINER = /plan\w*\s+(?:(?:vom|von|des|meine[sr]|deine[sr])\s+)(?:(?:mein|dein|unser)\w*\s+|de[rm]\s+)?trainer(?:in|s)?(?![a-zäöüß])/gi;
/** Kommt sein Trainer in diesem Text vor? */
export const nenntTrainer = (text: string): boolean => new RegExp(TRAINER, "i").test(text);
const klaertTrainer = (text: string) => MIT_TRAINER.test(text.replace(PLAN_VOM_TRAINER, "Plan")) || MIT_NAMEN.test(text);
const fragtNachTrainer = (satz: string) => satz.includes("?") && !/(?<![a-zäöüß])wie\s/i.test(satz) && (COACH_FRAGT.test(satz) || klaertTrainer(satz));

/**
 * Ist geklaert, ob sein Trainer davon weiss? Entweder hat der Coach in den letzten Nachrichten danach
 * gefragt (einmal genuegt, egal was er antwortet: bleibt er dabei, gilt sein Wort), oder der Athlet
 * hat es eben selbst gesagt («mein Trainer hat gesagt, ich soll am Donnerstag auch fahren»).
 */
export function trainerGeklaert(verlauf: readonly Nachricht[], athletenText = ""): boolean {
  const coach = verlauf.filter((m) => m.role === "assistant").slice(-6);
  const seine = [...verlauf.filter((m) => m.role === "user").slice(-2).map((m) => m.content), athletenText];
  return seine.some(klaertTrainer) || coach.some((m) => m.content.split(/(?<=[.!?\n])\s*/).some(fragtNachTrainer));
}

// ── EINLESEN UND BESTAETIGEN ────────────────────────────────────────────────

/**
 * Jede Zahl, die diese Wochen vorgeben (Stunden, Fahrtage, Minuten der wichtigsten Einheit, Zahl je
 * Art) und die eine Folge-Regel nennt, mit ihren Schreibweisen: «4 h» und «240 min» sind dieselbe
 * Angabe, «nie drei harte Tage am Stueck» heisst hoechstens zwei. Eine Null steht nirgends als Ziffer
 * («kein Fahrtag») und zaehlt nicht.
 */
export function zahlenDerVorgabe(wochen: readonly SkelettMakroWoche[], regeln: readonly SkelettRegel[] = []): number[][] {
  const eine = (n: number) => Math.round(n * 10) / 10;
  return [
    ...wochen.flatMap((w) => [
      w.stunden ? [w.stunden, eine(w.stunden * 60)] : [],
      w.anker?.minuten ? [w.anker.minuten, eine(w.anker.minuten / 60)] : [],
      ...[w.fahrtage, ...Object.values(w.anzahl ?? {})].map((n) => (n ? [n] : [])),
    ]),
    ...regeln.map((r) => (r.art === "folge" ? [r.hoechstens, r.hoechstens + 1] : [])),
  ].filter((z) => z.length > 0);
}

const JA = /^\W*(?:ja+|jap|jep|jo|jawohl|ok|okay|oki|genau|perfekt|super|top|alles klar|einverstanden|bitte|mach(?: das| es|'s)?|speicher\w*|(?:ü|ue)bernimm\w*|👍)(?![a-zäöü])|(?<![a-zäöü])(?:stimmt|stimmen|passt|passen|korrekt|richtig)(?![a-zäöü])/iu;
const NEIN = /^\W*(?:nein|nee|noe|nö|stopp?|warte|falsch)(?![a-zäöü])|(?<![a-zäöü])(?:(?:stimmt|stimmen|passt|passen)(?: so| noch| leider| ganz)* nicht|nicht (?:richtig|korrekt)|(?:ist|sind) falsch)(?![a-zäöü])/iu;

/**
 * Hat er diese Zahlen gesehen und bestaetigt? Zwei Wege: er hat sie selbst geschrieben, oder die
 * Nachricht des Coachs davor nennt sie alle und er sagt Ja (auch «stimmt, aber die zweite Woche sind
 * 10 Stunden»: dann zaehlt seine Zahl mit). Nennt er nur die fehlende Zahl, ist auch das sein Ja.
 */
export function vorgabeBestaetigt(zahlen: readonly number[][], a: { athletenText: string; seine: readonly string[]; coachNachricht: string }): boolean {
  const in_ = (menge: ReadonlySet<number>) => (z: readonly number[]) => z.some((n) => menge.has(n));
  if (zahlen.every(in_(genannteZahlen([...a.seine, a.athletenText].join("\n"))))) return true;
  // «Stimmt, aber die zweite Woche sind 12 Stunden»: steht seine Zahl nicht in den Wochen, hat das Modell sie uebersehen.
  const berichtigt = [...a.athletenText.matchAll(/([\wäöüß.,]+)\s*(?:h|std|stunden?|fahrtage?)(?![a-zäöüß])/gi)].flatMap((m) => [...genannteZahlen(m[1])]);
  if (NEIN.test(a.athletenText) || berichtigt.some((n) => !zahlen.some((z) => z.includes(n)))) return false;
  const jetzt = in_(genannteZahlen(a.athletenText));
  const gesehen = in_(genannteZahlen(a.coachNachricht));
  return (JA.test(a.athletenText) || zahlen.some(jetzt)) && zahlen.every((z) => gesehen(z) || jetzt(z));
}

const datum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Was in diesen Wochen nicht steht und deshalb gefragt, nie ergaenzt wird. */
export function luecken(wochen: readonly SkelettMakroWoche[], mitFahrtagen: boolean): string[] {
  const out: string[] = [];
  const sortiert = [...wochen].sort((a, b) => a.montag.localeCompare(b.montag));
  const liste = (ws: readonly SkelettMakroWoche[]) => ws.map((w) => `ab ${datum(w.montag)}`).join(", ");
  const ohneStunden = sortiert.filter((w) => w.stunden == null);
  if (ohneStunden.length > 0) out.push(`Stunden fehlen (Woche ${liste(ohneStunden)})`);
  const ohneFahrtage = mitFahrtagen ? sortiert.filter((w) => w.fahrtage == null) : [];
  if (ohneFahrtage.length > 0) out.push(`Zahl der Fahrtage fehlt (Woche ${liste(ohneFahrtage)})`);
  if (sortiert.length > 0 && sortiert.every((w) => w.anzahl?.kraft == null)) out.push("Krafteinheiten sind nicht genannt");
  if (sortiert.length > 0 && sortiert.every((w) => w.anker == null)) out.push("die wichtigste Einheit der Woche ist nicht genannt");
  for (let i = 1; i < sortiert.length; i++) {
    for (let m = shiftIsoDate(sortiert[i - 1].montag, 7); m < sortiert[i].montag; m = shiftIsoDate(m, 7)) out.push(`die Woche ab ${datum(m)} fehlt ganz`);
  }
  return out;
}

/** Was das Werkzeug zurueckgibt, bevor etwas aus einem Dokument gilt. */
export function bestaetigenText(wochen: readonly SkelettMakroWoche[], regeln: readonly SkelettRegel[], mitFahrtagen: boolean): string {
  const offen = luecken(wochen, mitFahrtagen);
  return (
    "NICHT gespeichert: diese Werte hat er noch nicht bestätigt. Erkannt habe ich:\n" +
    [...wochen.map((w) => `- ${makroWocheText(w)}`), ...regeln.map((r) => `- Regel: ${regelText(r)}`)].join("\n") +
    (offen.length > 0 ? `\nNicht gelesen: ${offen.join("; ")}.` : "") +
    "\nZeig ihm in DIESER Antwort genau diese Werte, Woche für Woche mit Zahl, und frag, ob sie stimmen. " +
    (offen.length > 0 ? "Was nicht gelesen ist, fragst du ihn. Trag dafür nichts ein, auch keine naheliegende Zahl. " : "") +
    "Nach seinem Ja rufst du das Werkzeug mit denselben Werten noch einmal auf."
  );
}

// ── WIDERSPRUECHE IM ALTEN WOCHENSKELETT ────────────────────────────────────

const TAGE: readonly Wochentag[] = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const istFahrtag = (e: SkelettEintrag) => e.rolle === "fix" && !e.freiwillig && sportFamilie(e.sport, e.hinweis) === "mx";

/** Ist dieser Eintrag Training dieser Art? "hart" traegt die Rolle "schluessel", "kraft" die Rolle "athletik". */
function eintragPasst(e: SkelettEintrag, einheit: RegelEinheit): boolean {
  if (e.rolle === "ruhe") return false;
  if (einheit === "training") return true;
  if (einheit === "mx") return istFahrtag(e);
  if (einheit === "kraft" || einheit === "beinkraft") return e.rolle === "athletik";
  if (einheit === "hart") return e.rolle === "schluessel";
  if (einheit === "lang") return /\b(?:lang\w*|longrun)\b/i.test(e.hinweis ?? "");
  return sportFamilie(e.sport, e.hinweis) === einheit;
}

const name = (e: SkelettEintrag) => `${e.tag}${e.slot ? ` ${e.slot}` : ""} ${e.hinweis ?? e.rolle}`;

/**
 * Feste Trainingstage, an denen ein dauerhaftes Zeitfenster diese Einheit gar nicht zulaesst: «Rad nur
 * abends» neben «Mi am Rad». Das Skelett verlangt dort sonst weiter, was die Regel verbietet.
 */
export function gegenFenster(s: TrainingSkeleton | null | undefined): string[] {
  return (s?.festeRegeln ?? []).flatMap((r) => {
    if (r.art !== "fenster" || r.ausgesetzt != null || r.bis != null) return [];
    return s!.eintraege
      .filter((e) => {
        if (e.rolle === "fix" || !eintragPasst(e, r.einheit)) return false;
        const nennt = (w: string) => nenntGeraet(e.hinweis ?? "", w);
        if ((r.mit && !r.mit.some(nennt)) || r.ausser?.some(nennt)) return false;
        return nebenDemFenster({ date: shiftIsoDate("2026-01-05", TAGE.indexOf(e.tag)), slot: e.slot ?? null }, r) != null;
      })
      .map(name);
  });
}

const ZAEHLT: Record<Exclude<SkelettWochenregel["typ"], "sport">, RegelEinheit> = { kraft: "kraft", qualitaet: "hart", vo2max: "hart", block: "hart" };

export type Aufgeraeumt = { skelett: TrainingSkeleton; entfernt: string[] };

/**
 * Das Wochenskelett ohne das, was dem vorgegebenen Plan widerspricht. `wochen`: die Wochen, die eben
 * gespeichert wurden; ohne Urheber (im Gespraech abgemacht) bleibt alles, wie es war.
 *
 *   - Wochenzahlen (Kraft, harte Einheiten, Sportart), fuer die der Plan eine andere Zahl nennt;
 *   - feste Fahrtage ueber der Zahl des Plans: in jeder Woche zu viel -> der Eintrag faellt weg, nur in
 *     einzelnen -> er faellt dort aus;
 *   - Tage gegen eine Folge-Regel («nach zwei Fahrtagen Ruhetag»);
 *   - am Tag der wichtigsten Einheit: eine andere Rolle, ein Verbot, eine zu kurze Trainingszeit.
 *
 * `eben`: Tage, die derselbe Aufruf gesetzt hat. Sie gehoeren zum neuen Plan und bleiben.
 */
export function ohneWiderspruch(alt: TrainingSkeleton, wochen: readonly SkelettMakroWoche[], heute: string, eben: readonly Pick<SkelettEintrag, "tag" | "slot">[] = []): Aufgeraeumt {
  const seine = wochen.filter((w) => w.von != null && w.montag >= wochenMontag(heute));
  if (seine.length === 0) return { skelett: alt, entfernt: [] };
  const entfernt: string[] = [];
  let s = alt;

  // 1. Wochenzahlen
  const wochenregeln = (s.wochenregeln ?? []).filter((r) => {
    const art = r.typ === "sport" ? (sportFamilie(r.sport) as RegelEinheit | null) : ZAEHLT[r.typ];
    const zahlen = art ? seine.filter((w) => (r.ab == null || r.ab <= shiftIsoDate(w.montag, 6)) && (r.bis == null || r.bis >= w.montag)).map((w) => w.anzahl?.[art]).filter((n): n is number => n != null) : [];
    // Eine Blockphase legt die harten Tage selbst fest: nennt der Plan ihre Zahl, gilt der Plan.
    const widerspricht = zahlen.some((n) => r.typ === "block" || n < (r.min ?? 0) || (r.max != null && n > r.max));
    if (widerspricht && art) entfernt.push(`Wochenzahl ${r.typ === "block" ? "Blockphase" : `${anzahlText(r.min ?? r.max ?? 0, art)} pro Woche`}`);
    return !widerspricht;
  });
  s = { ...s, wochenregeln };

  // 2. Feste Fahrtage: zuerst, was er selbst zuerst streichen wuerde, dann von hinten, ein Anker zuletzt.
  const rang = (e: SkelettEintrag) => {
    const i = (alt.streichreihenfolge ?? []).findIndex((r) => r.tag === e.tag && (r.slot == null || r.slot === e.slot));
    return i >= 0 ? i : e.anker ? 1000 : 100 + (6 - TAGE.indexOf(e.tag));
  };
  const neu = (e: SkelettEintrag) => eben.some((n) => n.tag === e.tag && (n.slot == null || n.slot === e.slot));
  const nimm = (kandidaten: readonly SkelettEintrag[]) => {
    const weg = kandidaten.filter((e) => !neu(e));
    entfernt.push(...weg.map(name));
    s = { ...s, eintraege: s.eintraege.filter((e) => !weg.includes(e)) };
  };
  const fahrtage = () => s.eintraege.filter(istFahrtag);
  const mitZahl = seine.filter((w) => w.fahrtage != null);
  if (mitZahl.length > 0) {
    const zuViel = fahrtage().length - Math.max(...mitZahl.map((w) => w.fahrtage!));
    if (zuViel > 0) nimm(fahrtage().filter((e) => !neu(e)).sort((a, b) => rang(a) - rang(b)).slice(0, zuViel));
  }

  // 3. Folge-Regeln: der Tag zu viel und das Training am verlangten Ruhetag.
  for (const r of s.festeRegeln ?? []) {
    if (r.art !== "folge" || r.ausgesetzt) continue;
    const am = (i: number) => s.eintraege.filter((e) => e.tag === TAGE[((i % 7) + 7) % 7]);
    const passt = (i: number) => am(i).some((e) => eintragPasst(e, r.einheit));
    for (let i = 0; i < 7; i++) {
      if (!passt(i) || passt(i - 1)) continue;
      let n = 1;
      while (n < 7 && passt(i + n)) n++;
      if (n > r.hoechstens) nimm(am(i + r.hoechstens).filter((e) => eintragPasst(e, r.einheit)));
      else if (n < r.hoechstens) continue;
      if (r.danach) nimm(am(i + r.hoechstens).filter((e) => (r.danach === "ruhe" ? e.rolle !== "ruhe" : e.rolle === "schluessel" || e.rolle === "athletik") && !eintragPasst(e, r.einheit)));
    }
  }

  // 4. Der Tag der wichtigsten Einheit
  for (const a of seine.map((w) => w.anker)) {
    if (!a?.tag) continue;
    nimm(s.eintraege.filter((e) => e.tag === a.tag && !e.freiwillig && (e.rolle === "ruhe" || (e.rolle !== "fix" && !e.slot && !eintragPasst(e, a.art) && (a.art === "mx" || a.art === "hart" || a.art === "kraft")))));
    const ausschluesse = (s.ausschluesse ?? []).filter((x) => {
      const gegen = x.tag === a.tag && ((x.was === "intensitaet" && a.art === "hart") || (x.was === "laenger" && a.minuten != null && (x.minuten ?? 0) < a.minuten));
      if (gegen) entfernt.push(x.was === "intensitaet" ? `«${x.tag} nichts Hartes»` : `«${x.tag} höchstens ${x.minuten} Min»`);
      return !gegen;
    });
    s = { ...s, ausschluesse };
  }

  // 5. Einzelne Wochen mit weniger Fahrtagen als festen Terminen: dort fallen die uebrigen aus.
  let fertig = normalisiereSkelett({ ...s, gesetztAm: alt.gesetztAm }) ?? { ...s, eintraege: [] };
  for (const w of mitZahl) {
    const stehen = [...fertig.eintraege.filter(istFahrtag)].sort((a, b) => rang(a) - rang(b));
    const tagIn = (e: SkelettEintrag) => shiftIsoDate(w.montag, TAGE.indexOf(e.tag));
    const offen = stehen.filter((e) => tagIn(e) >= heute && !faelltAus(fertig, tagIn(e), e));
    for (const e of offen.slice(0, Math.max(0, offen.length - w.fahrtage!))) {
      fertig = mitAusfall(fertig, { datum: tagIn(e), tag: e.tag, ...(e.slot ? { slot: e.slot } : {}), grund: "so im vorgegebenen Plan" });
      entfernt.push(`${name(e)} am ${datum(tagIn(e))}`);
    }
  }
  return { skelett: fertig, entfernt: [...new Set(entfernt)] };
}

// ── WIE VIEL MEHR ES IST ────────────────────────────────────────────────────

/** Ab so viel mehr, als sein Schnitt traegt, nennt der Coach ihm beide Zahlen (dazu mehr als eine halbe Stunde). Startwert. */
const DEUTLICH_MEHR = 1.1;

/**
 * Vorgegebene Wochen, die deutlich mehr verlangen, als er zuletzt trainiert hat. Der Plan gilt trotzdem
 * (die Vorgabe geht der Last vor), aber beide Zahlen soll er einmal lesen. Faengt auch eine falsch
 * gelesene Ziffer. Leer, wenn nichts darueber liegt. Im Aufbau nach einer Krankheit gilt die Vorgabe
 * noch nicht: auch das soll er lesen.
 */
export function ueberSeinemSchnitt(wochen: readonly SkelettMakroWoche[], umfang: UmfangKontext): string {
  const h = (min: number) => `${Math.round((min / 60) * 10) / 10} h`;
  const hoch = wochen.flatMap((w) => {
    const g = grenzeFuer(w.montag, umfang);
    if (g?.grund !== "vorgabe" || g.ohneVorgabe == null || g.grenze <= g.ohneVorgabe * DEUTLICH_MEHR || g.grenze - g.ohneVorgabe <= 30) return [];
    return [`Woche ab ${datum(w.montag)} ${h(g.grenze)} statt höchstens ${h(g.ohneVorgabe)}`];
  });
  const imAufbau = wochen.flatMap((w) => {
    const [g, seine] = [grenzeFuer(w.montag, umfang), umfang.vorgabeMin?.(w.montag)];
    return g?.grund === "krankheit" && seine != null && seine > g.grenze ? [`Woche ab ${datum(w.montag)} höchstens ${h(g.grenze)} statt ${h(seine)}`] : [];
  });
  const schnitt = umfang.schnitt.minuten;
  return [
    hoch.length > 0 &&
      `MEHR ALS BISHER: ${hoch.join(", ")}${schnitt ? ` (Schnitt seiner letzten normalen Wochen: ${h(schnitt)})` : ""}. Der Plan gilt so, der Code kürzt dort nichts. ` +
        "Nenn ihm diese Zahlen einmal und frag, ob das so gewollt ist.",
    imAufbau.length > 0 && `NACH DER KRANKHEIT kommt der Umfang zuerst in Stufen zurück: ${imAufbau.join(", ")}. Danach gilt der Plan wie vorgegeben. Sag ihm das.`,
  ]
    .filter(Boolean)
    .join(" ");
}

// ── DAS TOR VOR DEM SPEICHERN ───────────────────────────────────────────────

/** Die Felder des Einstellungs-Werkzeugs, ueber die das Tor entscheidet. */
export const VORGABEN_FELDER = ["makroplan", "makroplanEntfernen", "makroplanVon", "festeRegeln", "festeRegelnAufheben"] as const;

/** Nur, was das Tor aus der Eingabe des Werkzeugs braucht. */
export type VorgabenEingabe = { makroplan?: unknown; makroplanEntfernen?: string[]; makroplanVon?: string; festeRegeln?: unknown; festeRegelnAufheben?: string[] };

export type VorgabenLage = {
  bestand: Makroplan | null | undefined;
  regeln: readonly SkelettRegel[] | null | undefined;
  /** Letzte Nachrichten, aelteste zuerst. */
  verlauf: readonly Nachricht[];
  athletenText: string;
  /** War in diesem Zug oder kurz davor ein Foto oder Dokument dabei? */
  anhang: boolean;
  mitFahrtagen: boolean;
  heute: string;
};

/**
 * Darf dieser Aufruf den Plan ueber Wochen aendern? `null` = ja. Sonst die Antwort des Werkzeugs, und
 * die Felder makroplan, makroplanEntfernen, festeRegeln und festeRegelnAufheben bleiben ungespeichert.
 */
export function vorgabenTor(ein: VorgabenEingabe, lage: VorgabenLage): string | null {
  const vonTrainer = ein.makroplanVon === "trainer";
  const wochen = normalisiereMakroplan({ am: lage.heute, wochen: listeAusEingabe(ein.makroplan) })?.wochen ?? [];
  const regeln = normalisiereRegeln(listeAusEingabe(ein.festeRegeln));

  // 1. Zahlen aus einem Dokument oder von seinem Trainer: erst nach seiner Bestaetigung.
  const zahlen = zahlenDerVorgabe(wochen, regeln);
  if ((wochen.length > 0 || zahlen.length > 0) && (vonTrainer || lage.anhang)) {
    const coachNachricht = [...lage.verlauf].reverse().find((m) => m.role === "assistant")?.content ?? "";
    // Aus einem Dokument zaehlt nur diese Nachricht: eine 8 aus «um 8 Uhr» von vorhin bestaetigt keine 8 Stunden.
    const seine = lage.anhang ? [] : lage.verlauf.filter((m) => m.role === "user").slice(-6).map((m) => m.content);
    if (!vorgabeBestaetigt(zahlen, { athletenText: lage.athletenText, seine, coachNachricht })) return bestaetigenText(wochen, regeln, lage.mitFahrtagen);
  }

  // 2. Gegen den Plan seines Trainers: erst die eine Rueckfrage.
  const wegWochen = vonTrainer ? [] : (ein.makroplanEntfernen ?? []).map((t) => makroWocheAm(lage.bestand, t)).filter((w) => w?.von === "trainer");
  const geaendert = vonTrainer ? [] : wochen.map((w) => makroWocheAm(lage.bestand, w.montag)).filter((w) => w?.von === "trainer");
  // Aufgehoben, oder durch eine andere Fassung ersetzt («nach drei Fahrtagen» statt nach zwei): lib/festeRegeln.ts mergeRegeln.
  const danach = vonTrainer ? [] : mergeRegeln(lage.regeln ?? [], regeln, ein.festeRegelnAufheben ?? [], lage.heute);
  const wegRegeln = vonTrainer ? [] : (lage.regeln ?? []).filter((r) => r.von === "trainer" && !r.ausgesetzt && !danach.includes(r));
  if ((wegWochen.length > 0 || geaendert.length > 0 || wegRegeln.length > 0) && !trainerGeklaert(lage.verlauf, lage.athletenText)) {
    const was = [...new Set([...wegWochen, ...geaendert].map((w) => `die Woche ab ${datum(w!.montag)}`)), ...wegRegeln.map((r) => `die Regel «${regelText(r)}»`)];
    return (
      `NICHT gespeichert: ${was.join(", ")} ${was.length === 1 ? "kommt" : "kommen"} von seinem Trainer. Frag ihn EINMAL «Ist das mit dem Trainer abgesprochen?». ` +
      "Bleibt er dabei, rufst du das Werkzeug mit denselben Werten noch einmal auf: der Plan des Trainers bleibt stehen, und die Abweichung steht daneben."
    );
  }
  return null;
}
