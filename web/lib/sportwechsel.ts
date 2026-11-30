// Der Sportartwechsel als Ereignis (Fynns Delta vom 14.11.2026, seine Regel zum Sportartwechsel).
//
// Eine Sportart endet oder kommt dazu: "Kontingent und Wochenstruktur sofort neu ableiten,
// gespeicherte Struktur-Eintraege dem Athleten zur Bestaetigung vorlegen statt still
// weiterzufuehren". Fynn nahm am 10.11.2026 Fussball aus seinen Sportarten. Danach steuerten
// weiter: das Matchli im Wochenskelett (seit dem 16.11. eine offene Frage, lib/skeleton.ts),
// die Rahmenbedingungen ("Immer Dienstags und Donnerstags Fussballtraining"), drei
// Gedaechtnis-Eintraege zum Fussball — und /profil stiess keinen Neuaufbau an.
//
// Hier steht nur Reines: das Ereignis aus vorher und nachher, die Bezuege der abgelegten
// Sportart in dem, was er gespeichert hat, und die Texte fuer Coach, Planung und /profil.
// Geschrieben wird das Ereignis allein in updateAthleteProfile (lib/repo.ts), nach der
// Einrichtung. Freitext des Athleten schreibt der Code nie um — er zeigt ihn nur.

import type { SportwechselEreignis, SportwechselKern, TrainingSkeleton } from "@/db/schema";
import { SPORTS } from "./framework";
import { betriebeneFamilien, offeneSportBezuege } from "./skeleton";
import { sportFamilie, type SportFamilie } from "./sportFamilie";
import { SPORTWECHSEL_FOLGE_MS } from "./sportwahl";
import { zurichDayKey } from "./time";

/** So lange steht ein Wechsel im Kontext, im Auftrag jedes Neuaufbaus und auf /profil. */
export const SPORTWECHSEL_TAGE = 28;

const NAME: Record<SportFamilie, string> = {
  lauf: "Laufen",
  rad: "Rad",
  schwimmen: "Schwimmen",
  kraft: "Kraft",
  fussball: "Fussball",
  ski: "Langlauf",
  mx: "Motocross",
  sonst: "eine andere Sportart",
};

const sportName = (id: string) => SPORTS.find((s) => s.id === id)?.label ?? id;

/**
 * Das Ereignis aus den Sportarten vorher und nachher (Hauptsportart und Zweitsportarten).
 * null, wenn sich die MENGE nicht aendert — eine neue Reihenfolge ist kein Wechsel.
 */
export function sportwechselEreignis(
  vorher: readonly (string | null | undefined)[],
  nachher: readonly (string | null | undefined)[],
  am: string,
): SportwechselEreignis | null {
  const v = new Set(vorher.filter((x): x is string => !!x));
  const n = new Set(nachher.filter((x): x is string => !!x));
  const abgelegt = [...v].filter((id) => !n.has(id)).map((id) => ({ id, name: sportName(id) }));
  const neu = [...n].filter((id) => !v.has(id)).map((id) => ({ id, name: sportName(id) }));
  if (abgelegt.length === 0 && neu.length === 0) return null;
  return { am, abgelegt, neu };
}

export { SPORTWECHSEL_FOLGE_MS };

/** Nur der Kern — ein gespeicherter Vorgaenger traegt keine eigene Folge mit (keine Verschachtelung). */
function kernVon(e: SportwechselKern): SportwechselKern {
  return { am: e.am, abgelegt: e.abgelegt.map((s) => ({ id: s.id, name: s.name })), neu: e.neu.map((s) => ({ id: s.id, name: s.name })) };
}

export type SportwechselFolge = {
  /** Was in athlete_profiles.letzter_sportwechsel stehen soll — null heisst: keiner. */
  ereignis: SportwechselEreignis | null;
  /** Gehoert dieser Wechsel zu einer laufenden Folge? */
  folge: boolean;
  /** Netto seit dem Beginn der Folge — null, wenn die Folge netto nichts aendert. */
  netto: SportwechselEreignis | null;
};

/**
 * Das Ereignis nach einem weiteren Wechsel: die NETTO-Aenderung der Folge (siehe
 * SPORTWECHSEL_FOLGE_MS), gemessen an den Sportarten vor ihrem ersten Wechsel.
 *
 *   - Aendert sich die MENGE nicht (Haupt- und Zweitsportart getauscht): null, nichts zu schreiben.
 *   - Neue Folge: das Ereignis dieses Schritts, mit den Sportarten davor als `basis` und dem
 *     bisherigen Ereignis als `davor`.
 *   - Laufende Folge: netto gegen `basis`. Hebt sich alles auf, gilt wieder `davor` (oder keiner).
 *
 * Ein Bestandsereignis ohne `basis` beginnt nie eine laufende Folge — so wird nichts geraten.
 */
export function sportwechselBuendeln(a: {
  vorher: readonly (string | null | undefined)[];
  nachher: readonly (string | null | undefined)[];
  am: string;
  bisher: SportwechselEreignis | null | undefined;
}): SportwechselFolge | null {
  const schritt = sportwechselEreignis(a.vorher, a.nachher, a.am);
  if (!schritt) return null;
  // Ein Ereignis ohne Kern traegt nur den Stand eines geleerten Skeletts — kein Wechsel, keine Folge.
  const b = hatSportwechselKern(a.bisher) ? a.bisher! : null;
  const abstand = b?.am ? Date.parse(a.am) - Date.parse(b.am) : NaN;
  const laufend = !!b && Array.isArray(b.basis) && Number.isFinite(abstand) && abstand >= 0 && abstand < SPORTWECHSEL_FOLGE_MS;
  if (laufend) {
    const basis = [...new Set(b!.basis!.filter((x): x is string => typeof x === "string" && x !== ""))];
    const netto = sportwechselEreignis(basis, a.nachher, a.am);
    const davor = b!.davor ? kernVon(b!.davor) : null;
    return { ereignis: netto ? { ...netto, basis, davor } : davor, folge: true, netto };
  }
  const basis = [...new Set(a.vorher.filter((x): x is string => typeof x === "string" && x !== ""))];
  return { ereignis: { ...schritt, basis, davor: b ? kernVon(b) : null }, folge: false, netto: schritt };
}

/** Der Grund fuer den Neuaufbau ("Sportarten geändert: Fussball abgelegt, Radsport neu"). */
export function sportwechselGrund(e: SportwechselEreignis): string {
  const teile = [
    ...(e.abgelegt.length > 0 ? [`${e.abgelegt.map((s) => s.name).join(", ")} abgelegt`] : []),
    ...(e.neu.length > 0 ? [`${e.neu.map((s) => s.name).join(", ")} neu`] : []),
  ];
  return `Sportarten geändert: ${teile.join(", ")}`;
}

/**
 * Traegt das Ereignis einen Wechsel? Ein Ereignis ohne abgelegte und ohne neue Sportart traegt nur
 * den Stand eines geleerten Skeletts (`skelettFolge`, nach einem reinen Tausch von Haupt- und
 * Zweitsportart) — fuer Kontext, Auftrag, /profil und die Folge ist es kein Wechsel.
 */
export function hatSportwechselKern(e: SportwechselKern | null | undefined): boolean {
  return !!e && ((e.abgelegt?.length ?? 0) > 0 || (e.neu?.length ?? 0) > 0);
}

/** Das Ereignis ohne den Stand eines geleerten Skeletts — null, wenn ohne ihn kein Wechsel bleibt. */
export function ohneSkelettFolge(e: SportwechselEreignis): SportwechselEreignis | null {
  const { skelettFolge: _weg, ...rest } = e;
  void _weg;
  return hatSportwechselKern(rest) ? rest : null;
}

/** Gilt der Wechsel noch (die ersten SPORTWECHSEL_TAGE Tage, nach dem Zuercher Kalender)? */
export function sportwechselLaeuft(e: SportwechselEreignis | null | undefined, heute: string): e is SportwechselEreignis {
  if (!e?.am || !hatSportwechselKern(e)) return false;
  const tag = zurichDayKey(new Date(e.am));
  const tage = Math.round((Date.parse(`${heute}T00:00:00Z`) - Date.parse(`${tag}T00:00:00Z`)) / 86_400_000);
  return tage >= 0 && tage < SPORTWECHSEL_TAGE;
}

/**
 * Die Familien, die er nicht mehr betreibt, obwohl er sie vor dem Wechsel betrieb — nur
 * die zaehlen als "von vor dem Wechsel". Weiter betrieben heisst: eine seiner Sportarten
 * von heute, ein fester Termin im Wochenskelett, den er nicht erst beantworten muss (sein
 * Matchli "freiwillig" bleibt Fussball), oder eine vereinbarte Sportart je Woche.
 */
export function abgelegteFamilien(
  e: SportwechselEreignis,
  sportarten: readonly (string | null | undefined)[],
  skelett: TrainingSkeleton | null | undefined,
): SportFamilie[] {
  const betrieben = betriebeneFamilien(sportarten.filter((x): x is string => !!x));
  const offen = new Set(offeneSportBezuege(skelett).map((o) => `${o.tag}|${o.slot ?? "-"}`));
  for (const x of skelett?.eintraege ?? []) {
    if (x.rolle !== "fix" || offen.has(`${x.tag}|${x.slot ?? "-"}`) || offen.has(`${x.tag}|-`)) continue;
    const f = sportFamilie(x.sport) ?? sportFamilie(x.hinweis);
    if (f && f !== "sonst") betrieben.add(f);
  }
  for (const r of skelett?.wochenregeln ?? []) {
    const f = r.typ === "sport" ? sportFamilie(r.sport) : null;
    if (f && f !== "sonst") betrieben.add(f);
  }
  const weg = new Set<SportFamilie>();
  for (const s of e.abgelegt) for (const f of betriebeneFamilien([s.id])) if (!betrieben.has(f)) weg.add(f);
  return [...weg];
}

// Woerter auf -lauf, die kein Lauf sind (dieselbe Liste wie in lib/beschwerden.ts):
// "Verlauf", "Tagesablauf", "Kreislauf" nennen kein Laufen.
const KEIN_LAUF = /^(ablauf\w*|ablaeuf\w*|abläuf\w*|verlauf\w*|kreislauf\w*|anlauf|zulauf|vorlauf|ruecklauf|rücklauf|umlauf|durchlauf|tagesablauf|wochenablauf)$/;

/** Welche dieser Familien nennt der Text (je Wort, wie lib/sportFamilie.ts)? Die erste, sonst null. */
export function nenntFamilie(text: string | null | undefined, familien: readonly SportFamilie[]): SportFamilie | null {
  if (!text || familien.length === 0) return null;
  for (const t of text.toLowerCase().split(/[^a-zäöüß0-9]+/)) {
    if (!t || KEIN_LAUF.test(t)) continue;
    const f = sportFamilie(t);
    if (f && familien.includes(f)) return f;
  }
  return null;
}

/** Der Satz, in dem die Familie steht, gekuerzt — zum Zeigen, nie zum Umschreiben. */
function auszug(text: string, familie: SportFamilie): string {
  const saetze = text.split(/(?<=[.!?;])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const satz = saetze.find((s) => nenntFamilie(s, [familie]) != null) ?? text.trim();
  return satz.length > 140 ? `${satz.slice(0, 139).trimEnd()}…` : satz;
}

export type SportBezug = {
  wo: "rahmen" | "vorlieben" | "anweisungen" | "gedaechtnis" | "wettkampf" | "serie";
  familie: SportFamilie;
  auszug: string;
  /** Gedaechtnis-Eintrag oder Wettkampf: die Kennung fuers Werkzeug. */
  id?: string;
  /** Wettkampf: das Datum. Gedaechtnis: der Tag des Eintrags. */
  datum?: string;
};

/**
 * Was er gespeichert hat und eine abgelegte Sportart nennt. Gedaechtnis-Eintraege nur von
 * VOR dem Wechsel (was danach kam, hat er im Wissen um den Wechsel gesagt), Wettkaempfe
 * nur ab heute, Nachrichten nur als Serie (eine einmalige ist bald vorbei).
 */
export function sportBezuege(a: {
  ereignis: SportwechselEreignis;
  familien: readonly SportFamilie[];
  heute: string;
  rahmen?: string | null;
  vorlieben?: string | null;
  anweisungen?: string | null;
  gedaechtnis?: readonly { id?: string; content: string; createdAt: Date | string }[];
  rennen?: readonly { id?: string; name: string; date: string; sport?: string | null }[];
  serien?: readonly { text: string; wiederholung?: unknown }[];
}): SportBezug[] {
  const f = a.familien;
  if (f.length === 0) return [];
  const out: SportBezug[] = [];
  const feld = (wo: SportBezug["wo"], text: string | null | undefined) => {
    const fam = nenntFamilie(text, f);
    if (fam && text) out.push({ wo, familie: fam, auszug: auszug(text, fam) });
  };
  feld("rahmen", a.rahmen);
  feld("vorlieben", a.vorlieben);
  feld("anweisungen", a.anweisungen);
  const seit = Date.parse(a.ereignis.am);
  for (const m of a.gedaechtnis ?? []) {
    const erstellt = m.createdAt instanceof Date ? m.createdAt.getTime() : Date.parse(m.createdAt);
    if (!(erstellt < seit)) continue;
    const fam = nenntFamilie(m.content, f);
    if (fam) out.push({ wo: "gedaechtnis", familie: fam, auszug: auszug(m.content, fam), ...(m.id ? { id: m.id } : {}), datum: zurichDayKey(new Date(erstellt)) });
  }
  for (const r of a.rennen ?? []) {
    if (r.date < a.heute) continue;
    const ueberSport = r.sport ? [...betriebeneFamilien([r.sport])].find((x) => f.includes(x)) ?? null : null;
    const fam = ueberSport ?? nenntFamilie(r.name, f);
    if (fam) out.push({ wo: "wettkampf", familie: fam, auszug: r.name, ...(r.id ? { id: r.id } : {}), datum: r.date });
  }
  for (const s of a.serien ?? []) {
    if (!s.wiederholung) continue;
    const fam = nenntFamilie(s.text, f);
    if (fam) out.push({ wo: "serie", familie: fam, auszug: auszug(s.text, fam) });
  }
  return out;
}

const datumKurz = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const namen = (familien: readonly SportFamilie[]) => familien.map((x) => NAME[x]).join(" und ");

/**
 * Das Kontingent harter Einheiten, neu abgeleitet fuer die Sportarten von heute: dieselbe
 * Rechnung wie der Wochenvertrag (Reiz-Mindestkatalog nach Wochenstunden, Masters-Deckel,
 * Fundamentphase), aber OHNE die gespeicherten Wochenzahlen — die sind Abmachungen von vor
 * dem Wechsel und gehen zur Rueckfrage. Fynns Abnahme S-3: "Kontingent am Tag des
 * Saisonendes neu berechnet und zur Bestaetigung vorgelegt".
 */
export type NeuesKontingent = {
  min: number;
  max: number;
  /** Name der Hauptsportart (SPORTS). */
  sportName: string;
  /** Wochenstunden des Profils; null oder 0 = offen. */
  stunden: number | null;
  /** Die gespeicherten Qualitaets- und VO2max-Zahlen im Wortlaut — offen oder schon bestaetigt. */
  abmachungen: { text: string; offen: boolean }[];
};

const zahl = (k: { min: number; max: number }) => (k.max > k.min ? `${k.min} bis ${k.max}` : `${k.min}`);

/** Der Block fuer den Coach-Kontext, solange der Wechsel laeuft. Leer ohne Wechsel. */
export function sportwechselBlock(a: {
  ereignis: SportwechselEreignis | null | undefined;
  heute: string;
  familien: readonly SportFamilie[];
  bezuege: readonly SportBezug[];
  /** Das neu abgeleitete Kontingent; fehlt, wenn es nicht zu rechnen war. */
  kontingent?: NeuesKontingent | null;
}): string {
  if (!sportwechselLaeuft(a.ereignis, a.heute)) return "";
  const e = a.ereignis;
  const am = datumKurz(zurichDayKey(new Date(e.am)));
  const was = [
    ...(e.abgelegt.length > 0 ? [`abgelegt ${e.abgelegt.map((s) => s.name).join(", ")}`] : []),
    ...(e.neu.length > 0 ? [`neu ${e.neu.map((s) => s.name).join(", ")}`] : []),
  ].join("; ");
  const zeilen = [`\n\n## Sportartwechsel (gerechnet)`, `Am ${am} hat er seine Sportarten geaendert: ${was}.`];
  // Was er abgelegt hat, aber ueber eine andere Sportart oder das Skelett weiter betreibt
  // (Fynns "Matchli (freiwillig)" nach dem Fussball): kein Bezug ist veraltet.
  const weiter = [...new Set(e.abgelegt.flatMap((s) => [...betriebeneFamilien([s.id])]))].filter((f) => !a.familien.includes(f));
  if (weiter.length > 0) {
    zeilen.push(`${namen(weiter)} ${weiter.length > 1 ? "bleiben" : "bleibt"} trotzdem in seiner Woche (ueber eine andere seiner Sportarten oder einen festen Termin im Wochenskelett) — was dazu gespeichert ist, gilt weiter.`);
  }
  if (a.familien.length > 0) {
    zeilen.push(
      `${namen(a.familien)} ${a.familien.length > 1 ? "gehoeren" : "gehoert"} seither nicht mehr zu seinen Sportarten. Was das Wochenskelett noch nennt, gilt (dort steht, was er bestaetigt hat oder noch beantworten soll); sonst planst und empfiehlst du nichts mehr dazu.`,
    );
  }
  if (e.neu.length > 0) {
    zeilen.push(`Neu dazu: ${e.neu.map((s) => s.name).join(", ")}. Wie oft in der Woche, sagt er oder das Wochenskelett — frag, wenn es nirgends steht.`);
  }
  const k = a.kontingent;
  if (k) {
    const grundlage = `${k.sportName}, ${k.stunden && k.stunden > 0 ? `${k.stunden} h/Woche` : "ohne Wochenziel"}`;
    const offen = k.abmachungen.filter((x) => x.offen);
    const fest = k.abmachungen.filter((x) => !x.offen);
    zeilen.push(
      `Kontingent neu abgeleitet fuer seine Sportarten von heute (${grundlage}): ${zahl(k)} harte Einheiten je Woche (Mindestkatalog, Wochenvertrag ohne Abmachungen).` +
        (offen.length > 0
          ? ` Vereinbart ist noch ${offen.map((x) => `"${x.text}"`).join(" und ")} von vor dem Wechsel: leg ihm beides vor und frag einmal, was gelten soll (bleibt: dieselbe Wochenzahl bestaetigen; weg: wochenregelnAufheben).`
          : fest.length > 0
            ? ` Es gilt seine Abmachung ${fest.map((x) => `"${x.text}"`).join(" und ")}, bis er sie aendert.`
            : ` Sag es ihm einmal in Klartext; die Zahl gilt, solange er nichts anderes abmacht.`),
    );
  }
  if (a.bezuege.length > 0) {
    const WO: Record<SportBezug["wo"], string> = {
      rahmen: "Rahmenbedingungen",
      vorlieben: "Vorlieben",
      anweisungen: "Anweisungen",
      gedaechtnis: "Gedaechtnis",
      wettkampf: "Wettkampfkalender",
      serie: "Nachrichten-Serie",
    };
    zeilen.push(`Noch gespeichert und von VOR dem Wechsel — es nennt ${namen([...new Set(a.bezuege.map((b) => b.familie))])} und steuert nichts mehr, bis er es bestaetigt:`);
    for (const b of a.bezuege) {
      const wann = b.wo === "wettkampf" && b.datum ? ` am ${datumKurz(b.datum)}` : b.wo === "gedaechtnis" && b.datum ? ` (${datumKurz(b.datum)})` : "";
      zeilen.push(`- ${WO[b.wo]}${wann}: "${b.auszug}"${b.id ? ` [id ${b.id}]` : ""}`);
    }
    zeilen.push(
      `Frag ihn einmal, was davon bleibt. Was weg soll, aenderst du auf sein Wort: Rahmenbedingungen, Vorlieben und Anweisungen mit update_athlete_settings, einen Gedaechtnis-Eintrag mit manage_memory, einen Wettkampf mit manage_races, eine Serie mit schedule_message (storno). Seinen Text schreibst du nie ohne sein Wort um.`,
    );
  }
  return zeilen.join("\n");
}

/**
 * Der Auftrag ans Ende des Kontexts jedes Neuaufbaus, solange der Wechsel laeuft — "Kontingent
 * und Wochenstruktur sofort neu ableiten" und den Grund nennen. Leer ohne Wechsel.
 */
export function sportwechselAuftrag(a: { ereignis: SportwechselEreignis | null | undefined; heute: string; familien: readonly SportFamilie[] }): string {
  if (!sportwechselLaeuft(a.ereignis, a.heute)) return "";
  const e = a.ereignis;
  if (a.familien.length === 0 && e.neu.length === 0) return "";
  const am = datumKurz(zurichDayKey(new Date(e.am)));
  const teile = [`\n\n## Sportartwechsel — gilt fuer diese Planung (gerechnet)`];
  if (a.familien.length > 0) {
    teile.push(
      `Seit dem ${am} ${a.familien.length > 1 ? "gehoeren" : "gehoert"} ${namen(a.familien)} nicht mehr zu seinen Sportarten. Plane dazu keine Einheit und keinen Termin — auch nicht aus Rahmenbedingungen, Vorlieben, Gedaechtnis oder dem bisherigen Plan, die von vor dem Wechsel sind. Was das Wochenskelett noch nennt, gilt.`,
    );
  }
  if (e.neu.length > 0) teile.push(`Neu dazu seit dem ${am}: ${e.neu.map((s) => s.name).join(", ")} — nach seinem Ziel und dem, was das Wochenskelett dazu sagt.`);
  teile.push(
    `Leite Wochenstruktur und Qualitaetskontingent fuer die Sportarten von heute neu ab: die Zahl der harten Einheiten steht im Wochenvertrag, und frei gewordene Tage sind keine Ruhetage, nur weil dort bisher die andere Sportart stand.`,
  );
  return teile.join("\n");
}

/** Fuer /profil: was noch die abgelegte Sportart nennt, in seinen Worten. Ein Satz je Ort. */
export function sportwechselHinweise(bezuege: readonly SportBezug[]): string[] {
  const je = new Map<SportBezug["wo"], SportBezug[]>();
  for (const b of bezuege) je.set(b.wo, [...(je.get(b.wo) ?? []), b]);
  const n = (wo: SportBezug["wo"]) => namen([...new Set((je.get(wo) ?? []).map((b) => b.familie))]);
  const out: string[] = [];
  if (je.has("rahmen")) out.push(`Deine Rahmenbedingungen nennen noch ${n("rahmen")}.`);
  if (je.has("vorlieben")) out.push(`Deine Vorlieben nennen noch ${n("vorlieben")}.`);
  if (je.has("anweisungen")) out.push(`Deine Anweisungen an den Coach nennen noch ${n("anweisungen")}.`);
  const g = je.get("gedaechtnis")?.length ?? 0;
  if (g > 0) out.push(`${g === 1 ? "Ein Eintrag" : `${g} Einträge`} im Gedächtnis ${g === 1 ? "nennt" : "nennen"} noch ${n("gedaechtnis")}.`);
  for (const w of je.get("wettkampf") ?? []) out.push(`Im Wettkampfkalender steht noch «${w.auszug}»${w.datum ? ` am ${datumKurz(w.datum)}` : ""}.`);
  const s = je.get("serie")?.length ?? 0;
  if (s > 0) out.push(`${s === 1 ? "Eine wiederkehrende Nachricht nennt" : `${s} wiederkehrende Nachrichten nennen`} noch ${n("serie")}.`);
  return out;
}

/** Der Auftrag aus dem Profil, fuer den Neuaufbau (lib/plan.ts) — dieselbe Rechnung wie der Kontext. */
export function sportwechselAuftragFuer(
  profile: {
    letzterSportwechsel?: SportwechselEreignis | null;
    sport?: string | null;
    secondarySports?: readonly string[] | null;
    trainingSkeleton?: TrainingSkeleton | null;
  },
  heute: string,
): string {
  const e = profile.letzterSportwechsel ?? null;
  if (!sportwechselLaeuft(e, heute)) return "";
  return sportwechselAuftrag({
    ereignis: e,
    heute,
    familien: abgelegteFamilien(e, [profile.sport, ...(profile.secondarySports ?? [])], profile.trainingSkeleton ?? null),
  });
}
