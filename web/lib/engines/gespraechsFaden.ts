// Der Gespraechsfaden: worauf sich eine kurze Nachricht bezieht (R-138, R-139, Auftrag
// «Gespraech und Glaubwuerdigkeit», 23.12.2026).
//
// WARUM: der Coach sagte, wie viel der Einheiten hart war, der Athlet fragte «Warum ist das so
// tief?» und bekam eine Erklaerung zum Erholungswert. Auf «Sag Bescheid, dann tausche ich» kam
// ein «Ich geh.», und die Antwort war «Gute Nacht». Zwischen der letzten Nachricht des Coachs und
// der Antwort des Athleten stehen im Aufruf mehrere tausend Zeichen Uhrzeit, Wetter und Essen, und
// das Modell griff nach dem naechstbesten Thema daraus.
//
// Darum steht direkt vor seiner Nachricht noch einmal, was gerade offen ist: die letzte Nachricht
// im Wortlaut, die offene Frage samt Feld, das offene Angebot, und was in den letzten 48 Stunden
// schon gefragt wurde. Gerechnet aus dem gespeicherten Verlauf, ohne Modell.
//
// Und ein Ja auf ein Angebot loest es aus: «Passt» auf «Sag kurz Bescheid, dann raeume ich den
// Eintrag von der Uhr» bekam ein 👍, und geschehen ist nichts. Das Modell fuehrt aus, der Code
// prueft, ob dafuer ein Werkzeug lief (angebotUnerledigt), und fasst sonst einmal nach.
//
// Rein, ohne Datenbank: die Regeln stehen in tests/gespraechsFaden.test.mjs.

import type { MorgenCheck } from "@/db/schema";
import { leseMarker, ohneCodeMarker } from "../chatMarker";
import { hatMorgenCheck } from "../morgenCheck";
import { PLAN_GEAENDERT } from "../planMeldung";
import { STARTWERTE } from "../startwerte";
import { wannText } from "../time";
import { kurzZitat, saetzeMitStelle } from "./aussagen";
import { BESCHWERDE_FELD, FELDER, MORGEN_FELD, RPE_FELD, RPE_SICHER, feldDer, istNurSkala, klar, ohneMarker } from "./fragen";

/** Eine Zeile des Verlaufs, aelteste zuerst — so wie getCoachMessages sie liefert. */
export type FadenZeile = { role: string; content: string; createdAt: Date | string };

export type Angebot = {
  /** Der Satz, wie der Coach ihn schrieb. */
  satz: string;
  /**
   * frei: «Soll ich sie auf die Uhr senden?» — ein Ja oder Ok genuegt.
   * bedingung: «Wenn dich der Eintrag stoert, nehme ich ihn raus» — nur ein echtes Ja, ein Ok heisst «lass ihn».
   * wahl: «Heute noch, oder soll ich sie verschieben?» — erst seine Wahl loest etwas aus.
   */
  bindung: "frei" | "bedingung" | "wahl";
  /** Braucht es dafuer ein Werkzeug? «Soll ich dir das erklaeren?» nicht. */
  tun: boolean;
  /** Das Werkzeug, wenn es nur eines sein kann. */
  werkzeug: string | null;
};

export type OffeneFrage = {
  satz: string;
  /** Wohin die Antwort gehoert, oder null (nur Gespraech). */
  feld: string | null;
  /** Auf der Skala oder der Karte angetippt: steht im Datensatz, nicht im Verlauf. */
  eingetragen?: string;
};

/** Was der Athlet per Knopf beantwortet hat — davon steht nichts im Verlauf. */
export type FadenStand = {
  /** Einheiten mit Empfinden: Kennung zu Wert. */
  rpe?: ReadonlyMap<string, number>;
  /** Tage, an denen die Morgenwerte da sind. */
  morgen?: ReadonlySet<string>;
};

/** Der Stand aus den Einheiten und Gesundheitstagen, die der Aufrufer ohnehin geladen hat. */
export function fadenStandAus(
  einheiten: readonly { id: string; rpe?: number | null }[],
  tage: readonly { date: string; morgenCheck?: MorgenCheck | null }[],
): FadenStand {
  return {
    rpe: new Map(einheiten.flatMap((a): [string, number][] => (a.rpe == null ? [] : [[a.id, a.rpe]]))),
    morgen: new Set(tage.filter((t) => hatMorgenCheck(t.morgenCheck)).map((t) => t.date)),
  };
}

export type GestellteFrage = {
  am: Date;
  satz: string;
  status: "beantwortet" | "offen";
  /** Was eingetragen ist, oder was er dazu (beantwortet) oder danach (offen) schrieb. */
  text: string | null;
};

export type Gespraechsfaden = {
  letzte: { text: string; am: Date; art: string };
  frage: OffeneFrage | null;
  angebot: Angebot | null;
  /** Nach dem Angebot kam die Nachricht, dass sich der Plan geaendert hat: es stammt aus dem alten. */
  angebotUeberholt?: true;
  /** Anstrengung und Beschwerde stehen beide offen: eine Zahl ohne Bezug gehoert dann zu keinem sicher. */
  mehrdeutig: string[] | null;
  gefragt: GestellteFrage[];
};

const FRAGEN_STUNDEN = STARTWERTE.gespraech.fragenStunden;
const MAX_FRAGEN = 8;

const zeit = (v: Date | string): Date => (v instanceof Date ? v : new Date(v));
const saetzeVon = (text: string): string[] => saetzeMitStelle(ohneMarker(text)).map((s) => s.satz.trim());

// ── ANGEBOTE ────────────────────────────────────────────────────────────────
//
// Gemessen an 5700 echten Nachrichten: gut die Haelfte der Angebote traegt kein Fragezeichen
// («Sag kurz Bescheid, dann …», «Wenn du willst, pushe ich dir den Block»).

const FUELLWORT = "(?:mir |kurz |einfach |nur |gern |gerne |ruhig |doch |dann )*";
const BESCHEID = "(?:bescheid|es|ja|ok|okay|gruenes licht|ein ok|ein okay)";
const WENN_DU_WILLST = String.raw`(?:wenn|falls) du (?:[^,.;:!?—–]{0,90} )?(?:willst|magst|moechtest|einverstanden bist)`;
const ANGEBOT: readonly RegExp[] = [
  /\bsoll ich\b/,
  /\b(?:willst|moechtest|magst) du,? (?:dass|das) ich\b/,
  new RegExp(String.raw`\b(?:sag|schreib|gib) ${FUELLWORT}${BESCHEID}\b.{0,24}\bdann\b.{0,40}\bich\b`),
  new RegExp(String.raw`\bich\b.{0,110}[—–,;-]\s*(?:sag|schreib) ${FUELLWORT}(?:bescheid|es|ja)\b`),
  /\bich\b.{0,110}\bein (?:kurzes )?(?:ja|ok|okay) (?:genuegt|reicht)\b/,
  new RegExp(String.raw`\b${WENN_DU_WILLST}\b.{0,60}\bich\b`),
  new RegExp(String.raw`\bich\b.{0,110}\b${WENN_DU_WILLST}\b`),
];
/** «Nur auf dein ausdrückliches Ja», «ein Ja genügt»: er wartet auf ein Ja, auch ohne Fragezeichen. */
export const AUF_SEIN_JA = /\bauf dein\w* (?:\S+ )?ja\b|\bein (?:\S+ )?ja (?:genuegt|reicht)\b|\bsag (?:mir )?(?:einfach |kurz |nur |noch einmal )?(?:ja|trotzdem)\b/;
/** «Sag mir, welchen Weg du willst», «sag mir, ob du es so willst». Nicht «sag mir nachher, wie es war»: das hat Zeit. */
const SAG_MIR = /\b(?:sag|schreib) mir,? (?:(?:einfach|kurz|doch|bitte|noch|nur) )*(?:welche\w*|was (?:du|dir|ich)|ob|wie du|wofuer)\b/;
/** So weit hinten in der Nachricht steht, was er noch wissen will: laenger, weil danach oft «dann trage ich es ein» folgt. */
const AM_ENDE = 220;
/**
 * Bittet der Coach am Ende um eine Antwort, ohne Fragezeichen? Auf «Zwei Wege … Sag mir, welchen du
 * willst» kam ein «Ja», zurueck ein 👍, und geschehen ist nichts (Gespraechsprobe, 29.12.2026). An 2459
 * echten Nachrichten traf es 20, und 18 davon warteten wirklich auf ihn.
 */
export const bittetUmAntwort = (text: string): boolean => [SAG_MIR, AUF_SEIN_JA].some((re) => re.test(klar(text).slice(-AM_ENDE)));
/** «Ich melde mich um 21:15 — sag Bescheid, wenn du das nicht willst»: das geschieht ohnehin, ein Ja aendert nichts. */
const NUR_ABBESTELLEN = /[,;—–-]\s*(?:wenn|falls|ausser) [^,;—–]*\bnicht\b[^,;—–]*$/;
const BEDINGUNG = /\b(?:wenn|falls|sobald|sofern|solange)\b/;
const WILLE = new RegExp(String.raw`\b${WENN_DU_WILLST}\b`, "g");

/** Nur reden, nachsehen oder lassen: dafuer braucht es kein schreibendes Werkzeug. */
const REDEN =
  /^(?:er)?(?:erklaer|zeig|sag|beschreib|rechn|vorrechn|ausrechn|nachrechn|auflist|nenn|schau|anschau|nachschau|nachseh|anseh|seh|guck|pruef|vergleich|such|raussuch|heraussuch|helf|fass|zusammenfass|erzaehl|antwort|frag|red|mein|denk|bin|hab|wuerd|kann|muss|darf|will|krieg|bekomm|weiss|lass|belass|behalt|beibehalt|bleib)/;

/** Das Werkzeug, wo es nur eines sein kann. Bei Plan, Ziel oder Essen waehlt das Modell. */
const WERKZEUG: readonly [RegExp, string][] = [
  [/\b(?:auf|von) (?:die|der|deine|deiner) (?:uhr|garmin)\b|\bpush/, "push_workout_to_watch"],
  [/\berinner|\bmeld\w* (?:ich )?mich|\bich mich\b.{0,40}\bmelden\b/, "schedule_message"],
];

/** Das Verb des Angebots: am Ende des Nebensatzes («soll ich ihn loeschen») oder vor dem «ich» («dann raeume ich»). */
function angebotsVerb(n: string): string | null {
  const sollIch = /\b(?:soll|dass|das) ich\b([^,?!.;:—–]*)/.exec(n);
  if (sollIch) return sollIch[1].trim().split(/\s+/).at(-1) || null;
  return /([a-z']+) ich\b/.exec(n.replace(/^.*\bdann\b/, "dann"))?.[1] ?? /\bich ([a-z']+)/.exec(n)?.[1] ?? null;
}

/** Bietet dieser Satz etwas an, das ein Ja ausloest? */
export function alsAngebot(satz: string): Angebot | null {
  const n = klar(satz);
  if (!ANGEBOT.some((r) => r.test(n))) return null;
  if (!/\bsoll ich\b|\bdann\b/.test(n) && NUR_ABBESTELLEN.test(n)) return null;
  const verb = angebotsVerb(n);
  const tun = !verb || !REDEN.test(verb);
  return {
    satz: kurzZitat(satz),
    bindung: n.includes("?") && /\b(?:oder|entweder)\b/.test(n) ? "wahl" : BEDINGUNG.test(n.replace(WILLE, " ")) ? "bedingung" : "frei",
    tun,
    werkzeug: tun ? (WERKZEUG.find(([re]) => re.test(n))?.[1] ?? null) : null,
  };
}

/** Das juengste Angebot in diesen Nachrichten, mit der Nachricht, in der es steht — oder null. */
function angebotIn(nachrichten: readonly string[]): { angebot: Angebot; stelle: number } | null {
  for (let stelle = nachrichten.length - 1; stelle >= 0; stelle--) {
    for (const satz of saetzeVon(nachrichten[stelle]).reverse()) {
      const angebot = alsAngebot(satz);
      if (angebot) return { angebot, stelle };
    }
  }
  return null;
}
const letztesAngebot = (nachrichten: readonly string[]): Angebot | null => angebotIn(nachrichten)?.angebot ?? null;

/** Steht in dieser Nachricht ein Angebot, auch ohne Fragezeichen? */
export const bietetAn = (text: string): boolean => letztesAngebot([text]) !== null;

/** «Bitte» allein ist ein Ja, «Bitte die Werte nochmals pruefen» eine neue Bitte. */
const ECHTES_JA =
  /^(?:ja+|jo+|jep|jap|jup|yes|yep|(?:sehr )?gern|gerne|unbedingt|bitte(?=[\s!.,]*(?:$|ja(?![a-z])|mach|gern))|mach|machs|mach's|einverstanden|abgemacht|auf jeden fall)(?![a-z])/;
const OK = /^(?:ok|okay|okey|okei|oki+|passt|klar|sicher|genau|voll)(?![a-z])/;
const EINSCHRAENKUNG = /\b(?:nein|nicht|kein\w*|aber|lieber|erst|spaeter|warte|moment|ausser|statt|oder|warum|wieso|was|wie|wann|welche\w*)\b|\?/;
const JA_ZEICHEN = /^(?:\s|👍|👌|✅|🙏|🏻|🏼|🏽|🏾|🏿)+$/u;

/**
 * Nimmt er dieses Angebot an? Nur ein kurzes, klares Ja ohne Einschraenkung. «Super, danke» kann
 * beides heissen und zaehlt nicht: das Modell liest den Faden und entscheidet.
 */
export function nimmtAn(text: string, angebot: Pick<Angebot, "bindung">): boolean {
  const roh = text.trim();
  if (!roh || roh.length > 90 || angebot.bindung === "wahl") return false;
  const n = klar(roh);
  if (EINSCHRAENKUNG.test(n)) return false;
  return ECHTES_JA.test(n) || (angebot.bindung === "frei" && (OK.test(n) || JA_ZEICHEN.test(roh)));
}

/** Klingt die Antwort nach «erledigt»? Dann entschuldigt eine Frage am Ende nichts. */
const ERLEDIGT =
  /\b(?:erledigt|gemacht|geschickt|gesendet|gepusht|geloescht|entfernt|eingetragen|umgestellt|verschoben|getauscht|gestrichen|notiert|gesetzt|gebucht|steht jetzt|liegt (?:jetzt )?(?:drauf|auf)|ist (?:jetzt )?(?:drin|drauf|raus|weg|geplant))\b/;

/**
 * Er hat ein Angebot angenommen, und dafuer lief in diesem Zug kein Werkzeug — oder null.
 * Fragt die Antwort nur zurueck, ist das in Ordnung: dann fehlt ihr eine Angabe.
 */
export function angebotUnerledigt(p: {
  faden: Pick<Gespraechsfaden, "angebot" | "angebotUeberholt"> | null;
  athletenText: string;
  antwortText: string;
  gelaufeneWerkzeuge: readonly string[];
}): Angebot | null {
  const a = p.faden?.angebot;
  if (!a || !a.tun || p.faden?.angebotUeberholt || !nimmtAn(p.athletenText, a)) return null;
  // Der Plan-Weg legt eine geaenderte Einheit selbst auf die Uhr.
  const genuegt = a.werkzeug ? [a.werkzeug, "edit_planned_workouts", "update_training_plan"] : null;
  if (p.gelaufeneWerkzeuge.some((w) => (genuegt ? genuegt.includes(w) : !/^(?:get_|consult_)/.test(w)))) return null;
  const antwort = ohneMarker(p.antwortText).trim();
  return antwort.endsWith("?") && !ERLEDIGT.test(klar(antwort)) ? null : a;
}

/** Der Nachsatz fuer die Nachfass-Runde. */
export function angebotNachfassHinweis(a: Angebot): string {
  return (
    `[System] Er hat dein Angebot angenommen: «${a.satz}» In diesem Zug lief dafuer noch kein Werkzeug, es ist also NICHTS geschehen. ` +
    `Fuehr es jetzt mit ${a.werkzeug ?? "dem passenden Werkzeug"} aus und bestaetige danach in einem Satz, was geschehen ist. ` +
    "Geht es nicht, sag in einem Satz, woran es liegt. Fehlt dir eine Angabe, frag genau nach ihr."
  );
}

// ── FRAGEN ──────────────────────────────────────────────────────────────────

/** Die Fragen einer Nachricht, ohne die Angebote. Skala und Morgenkarte sind auch Fragen. */
function fragenIn(text: string, stand: FadenStand): OffeneFrage[] {
  const out: OffeneFrage[] = saetzeVon(text)
    .filter((s) => s.includes("?") && !alsAngebot(s))
    .map((s) => ({ satz: kurzZitat(s), feld: feldDer(s) }));
  const m = leseMarker(text);
  if (m.rpe) {
    const wert = stand.rpe?.get(m.rpe);
    const eingetragen = wert == null ? undefined : `${wert}/10 eingetragen`;
    const da = out.find((f) => f.feld === RPE_FELD);
    if (da) da.eingetragen = eingetragen;
    else out.push({ satz: "Wie anstrengend war es, 1 bis 10?", feld: RPE_FELD, eingetragen });
  }
  if (m.morgenCheck) {
    out.push({
      satz: "Muedigkeit, Muskelkater, Stress, Motivation, je 1 bis 5?",
      feld: MORGEN_FELD,
      eingetragen: stand.morgen?.has(m.morgenCheck) ? "auf der Karte eingetragen" : undefined,
    });
  }
  return out;
}

/**
 * Stehen in diesen Nachrichten eine Frage nach der Anstrengung UND eine nach einer Beschwerde offen?
 * Dann ist eine Zahl ohne Bezug keiner sicher zuzuordnen. Hat er die Skala schon angetippt, ist die
 * Anstrengung beantwortet, und die Zahl gehoert zur Beschwerde.
 */
export function fragtNachZweiZahlen(texte: string | readonly string[], stand: FadenStand = {}): string[] | null {
  let beschwerde = false;
  let anstrengung = false;
  for (const text of typeof texte === "string" ? [texte] : texte) {
    const fragen = saetzeVon(text).filter((s) => s.includes("?"));
    const skala = leseMarker(text).rpe;
    if (fragen.some((s) => feldDer(s) === BESCHWERDE_FELD)) beschwerde = true;
    if (skala != null && stand.rpe?.has(skala)) continue;
    if (skala != null || fragen.some((s) => feldDer(s) === RPE_FELD || RPE_SICHER.test(klar(s)))) anstrengung = true;
  }
  return beschwerde && anstrengung ? [BESCHWERDE_FELD, RPE_FELD] : null;
}

/**
 * Hat er eine Frage beantwortet? Zu einem Feld zaehlt, was er spaeter zu diesem Thema schrieb
 * (oder gleich danach als Zahl). Ohne Feld gilt seine naechste Nachricht, sofern der Coach
 * dazwischen nichts mehr schrieb und er nicht selbst fragt.
 */
function antwortAuf(f: OffeneFrage, zeilen: readonly FadenZeile[], i: number): Pick<GestellteFrage, "status" | "text"> {
  if (f.eingetragen) return { status: "beantwortet", text: f.eingetragen };
  const spaeter = zeilen.slice(i + 1).filter((z) => z.role === "user");
  if (spaeter.length === 0) return { status: "offen", text: null };
  const direkt = zeilen[i + 1].role === "user" ? zeilen[i + 1].content : null;
  const re = FELDER.find((x) => x.feld === f.feld)?.re;
  const treffer = re
    ? direkt && /^\W*\d/.test(direkt)
      ? direkt
      : spaeter.find((z) => re.test(klar(z.content)))?.content
    : direkt && !direkt.includes("?")
      ? direkt
      : undefined;
  const kurz = (s: string): string => kurzZitat(s).slice(0, 90);
  return treffer ? { status: "beantwortet", text: kurz(treffer) } : { status: "offen", text: kurz(spaeter[0].content) };
}

// ── DER FADEN ───────────────────────────────────────────────────────────────

/** So lange nach der Nachricht des Athleten gilt die naechste des Coachs noch als Antwort darauf. */
const ANTWORT_FENSTER_MS = 6 * 60_000;

function artDer(zeilen: readonly FadenZeile[], i: number): string {
  const z = zeilen[i];
  const davor = zeilen[i - 1];
  const m = leseMarker(z.content);
  if (m.rpe) return "von dir aus geschickt, nach dem Training, mit der Skala 1–10 darunter";
  if (m.morgenCheck) return "von dir aus geschickt, am Morgen, mit der Karte fuer die Morgenwerte darunter";
  const antwort = davor?.role === "user" && zeit(z.createdAt).getTime() - zeit(davor.createdAt).getTime() <= ANTWORT_FENSTER_MS;
  return antwort ? "deine Antwort auf seine Nachricht" : "von dir aus geschickt, nicht als Antwort";
}

/**
 * Alles, was der Coach seit der letzten Nachricht des Athleten schrieb: auf jede davon kann er antworten.
 * Was er selbst zuletzt schrieb, zaehlt nicht mit, das beantwortet erst dieser Zug. `von` und `bis`
 * (ausschliesslich) sind Stellen in `zeilen`; gleich heisst: der Coach hat noch nichts geschrieben.
 */
export function offeneStrecke(zeilen: readonly Pick<FadenZeile, "role">[]): { von: number; bis: number } {
  let bis = zeilen.length;
  while (bis > 0 && zeilen[bis - 1].role === "user") bis--;
  let von = bis;
  while (von > 0 && zeilen[von - 1].role !== "user") von--;
  return { von, bis };
}

/**
 * Der Stand vor seiner neuen Nachricht. `zeilen` ist der gespeicherte Verlauf, aelteste zuerst;
 * was er seit der letzten Nachricht des Coachs geschrieben hat, darf schon darin stehen.
 * null = der Coach hat noch nichts geschrieben.
 */
export function gespraechsFaden(zeilen: readonly FadenZeile[], jetzt: Date, stand: FadenStand = {}): Gespraechsfaden | null {
  const { von: anfang, bis } = offeneStrecke(zeilen);
  if (anfang === bis) return null;
  const bisher = zeilen.slice(0, bis);
  const offene = bisher.slice(anfang);

  const frage =
    [...offene]
      .reverse()
      .flatMap((z) => fragenIn(z.content, stand).reverse())
      .find((f) => !f.eingetragen) ?? null;

  const gefragt = frischGefragt(bisher, jetzt, stand, (f, i) => i >= anfang && f.satz === frage?.satz);

  // Traegt die juengste nur die Skala, steht das, worauf er antwortet, eine davor (R-140: zwei Themen, zwei Nachrichten).
  const stelle = bis - 2 >= anfang && istNurSkala(bisher[bis - 1].content) ? bis - 2 : bis - 1;
  const letzte = bisher[stelle];
  // Uhr und Erinnerung haengen nicht am Plan von gestern: ein solches Angebot gilt weiter.
  const offen = angebotIn(offene.map((z) => z.content));
  const ueberholt = offen != null && offen.angebot.tun && !offen.angebot.werkzeug && offene.slice(offen.stelle + 1).some((z) => z.content.includes(PLAN_GEAENDERT));
  return {
    letzte: { text: ohneCodeMarker(letzte.content).trim(), am: zeit(letzte.createdAt), art: artDer(bisher, stelle) },
    frage,
    angebot: offen?.angebot ?? null,
    ...(ueberholt ? { angebotUeberholt: true as const } : {}),
    mehrdeutig: fragtNachZweiZahlen(offene.map((z) => z.content), stand),
    gefragt,
  };
}

/** Die Fragen der letzten 48 Stunden mit ihrem Stand, die aelteste zuerst. */
function frischGefragt(zeilen: readonly FadenZeile[], jetzt: Date, stand: FadenStand, ohne: (f: OffeneFrage, i: number) => boolean = () => false): GestellteFrage[] {
  const gefragt = new Map<string, GestellteFrage>();
  zeilen.forEach((z, i) => {
    if (z.role === "user" || !istFrisch(z, jetzt)) return;
    for (const f of fragenIn(z.content, stand)) {
      if (ohne(f, i)) continue;
      // Dieselbe Frage zweimal gestellt: es zaehlt die juengste.
      const schluessel = klar(f.satz);
      gefragt.delete(schluessel);
      gefragt.set(schluessel, { am: zeit(z.createdAt), satz: f.satz, ...antwortAuf(f, zeilen, i) });
    }
  });
  return [...gefragt.values()].slice(-MAX_FRAGEN);
}
const istFrisch = (z: FadenZeile, jetzt: Date): boolean => zeit(z.createdAt).getTime() >= jetzt.getTime() - FRAGEN_STUNDEN * 3_600_000;

/**
 * Derselbe Faden fuer eine Nachricht, die der Coach von sich aus schickt (R-141): was er in den letzten
 * 48 Stunden gefragt hat, und welches Angebot noch offen ist. Auf keines davon hat der Athlet eben
 * geantwortet, also fuehrt es auch niemand aus.
 */
export function fadenVonSichAus(zeilen: readonly FadenZeile[], jetzt: Date, stand: FadenStand = {}): Pick<Gespraechsfaden, "gefragt" | "angebot"> {
  const { von, bis } = offeneStrecke(zeilen);
  const offene = bis === zeilen.length ? zeilen.slice(von, bis).filter((z) => istFrisch(z, jetzt)) : [];
  return { gefragt: frischGefragt(zeilen, jetzt, stand), angebot: letztesAngebot(offene.map((z) => z.content)) };
}

const ANGEBOT_TEXT: Record<Angebot["bindung"], (a: Angebot) => string> = {
  frei: (a) => `Offenes Angebot von dir: «${a.satz}» Sagt er Ja, fuehr es JETZT aus${a.werkzeug ? ` (${a.werkzeug})` : ""} und bestaetige, was geschehen ist.`,
  bedingung: (a) =>
    `Offenes Angebot von dir, an eine Bedingung geknuepft: «${a.satz}» Ein Ja heisst, sie trifft zu: dann fuehr es JETZT aus${a.werkzeug ? ` (${a.werkzeug})` : ""}. Ein blosses Ok loest nichts aus.`,
  wahl: (a) => `Du hast ihm eine Wahl gelassen: «${a.satz}» Ist seine Wahl eindeutig, fuehr sie JETZT aus, sonst frag mit einem Satz nach.`,
};

const UEBERHOLT_TEXT = (a: Angebot): string =>
  `Angebot von dir, bevor sich sein Plan geaendert hat: «${a.satz}» Betrifft es den Plan, fuehr es auch bei einem Ja nicht einfach aus: pruef es am Plan, wie er jetzt steht, und sag ihm, was davon noch passt. ` +
  "Betrifft es etwas anderes, fuehr es bei einem Ja aus.";

export const FADEN_ANWEISUNG =
  "Seine Nachricht unten folgt auf diesen Abschnitt. Ist sie kurz («ja», «nein», «ok», «warum?», «das meinte ich», ein Ausruf), bezieht sie sich darauf. " +
  "Ist der Bezug unklar, frag mit einem Satz nach, statt ein Thema aus dem uebrigen Kontext zu waehlen. Was schon beantwortet ist, fragst du nicht noch einmal.";

function gefragtZeilen(gefragt: readonly GestellteFrage[], jetzt: Date, tz: string | null | undefined): string[] {
  return gefragt.map((g) => {
    const stand = g.status === "beantwortet" ? `beantwortet: «${g.text}»` : g.text ? `offen, er schrieb danach: «${g.text}»` : "offen";
    return `- ${wannText(g.am, jetzt, tz)}: «${g.satz}» — ${stand}`;
  });
}
/** R-151: derselbe Hinweis hoechstens einmal pro Woche. Was trotzdem kommt, streicht das Hinweis-Tor. */
const hinweisZeilen = (hinweise: readonly string[], ausser: string): string[] =>
  hinweise.length > 0 ? [`Diese Hinweise hatte er in den letzten Tagen schon. Gib sie nicht noch einmal, auch nicht anders formuliert oder weil im Kontext eine Massnahme dazu steht${ausser}: ${hinweise.join("; ")}.`] : [];
const zusagenZeilen = (zusagen: readonly string[]): string[] => (zusagen.length > 0 ? ["Das hast du ihm zugesagt, es gilt noch:", ...zusagen.map((z) => `- ${z}`)] : []);

/**
 * Der Abschnitt fuer den Aufruf, direkt vor der Nachricht des Athleten. Er steht hinter allen
 * Cache-Grenzen: er aendert sich mit jeder Nachricht. `gesperrt`: wonach er jetzt nicht fragt (frageTor.ts).
 */
export function renderFaden(f: Gespraechsfaden | null, jetzt: Date, tz: string | null | undefined, zusagen: readonly string[] = [], gesperrt: readonly string[] = [], hinweise: readonly string[] = []): string {
  if (!f) return "";
  const zeilen = ["<gespraechsfaden>", `Deine letzte Nachricht (${wannText(f.letzte.am, jetzt, tz)}, ${f.letzte.art}):`, `«${f.letzte.text}»`];
  if (f.frage) zeilen.push(`Offene Frage von dir: «${f.frage.satz}»${f.frage.feld ? ` Die Antwort gehoert in: ${f.frage.feld}.` : ""}`);
  if (f.mehrdeutig) {
    zeilen.push(
      `ACHTUNG: Zwei Fragen von dir stehen offen (${f.mehrdeutig.join(" / ")}). Sagt er nicht dazu, was seine Zahl meint, trag nichts ein und frag mit einem Satz nach.`,
    );
  }
  if (f.angebot) zeilen.push(f.angebotUeberholt ? UEBERHOLT_TEXT(f.angebot) : ANGEBOT_TEXT[f.angebot.bindung](f.angebot));
  if (f.gefragt.length > 0) zeilen.push(`In den letzten ${FRAGEN_STUNDEN} Stunden schon gefragt:`, ...gefragtZeilen(f.gefragt, jetzt, tz));
  zeilen.push(...zusagenZeilen(zusagen));
  if (gesperrt.length > 0) zeilen.push("Haeng keine Frage an nach (ausser seine Nachricht unten handelt davon):", ...gesperrt.map((g) => `- ${g}`));
  zeilen.push(...hinweisZeilen(hinweise, " (ausser seine Nachricht unten handelt davon)"));
  zeilen.push(FADEN_ANWEISUNG, "</gespraechsfaden>");
  return zeilen.join("\n");
}

/** Der Abschnitt fuer eine Nachricht von sich aus. Leer, wenn es nichts zu beachten gibt. */
export function renderFadenVonSichAus(
  f: Pick<Gespraechsfaden, "gefragt" | "angebot">,
  jetzt: Date,
  tz: string | null | undefined,
  mehr: { zusagen?: readonly string[]; gesperrt?: readonly string[]; hinweise?: readonly string[]; genannt?: string | null } = {},
): string {
  const zeilen: string[] = [];
  if (f.gefragt.length > 0) zeilen.push(`In den letzten ${FRAGEN_STUNDEN} Stunden hast du ihn gefragt:`, ...gefragtZeilen(f.gefragt, jetzt, tz));
  if (f.angebot) zeilen.push(`Offenes Angebot von dir: «${f.angebot.satz}» Er hat nicht geantwortet: fuehr es nicht von dir aus aus und biete es nicht noch einmal an.`);
  zeilen.push(...zusagenZeilen(mehr.zusagen ?? []));
  if (mehr.genannt) zeilen.push(mehr.genannt);
  if (mehr.gesperrt?.length) zeilen.push("Danach fragst du jetzt NICHT:", ...mehr.gesperrt.map((g) => `- ${g}`));
  zeilen.push(...hinweisZeilen(mehr.hinweise ?? [], ""));
  return zeilen.length > 0 ? ["<gespraechsfaden>", ...zeilen, "</gespraechsfaden>"].join("\n") : "";
}
