// Die Pruefung der festen Regeln (lib/festeRegeln.ts) an Planzeilen, und was der Code selbst
// richten darf. EINE Rechnung fuer das Chat-Werkzeug, den Neuaufbau (Zweitversuch und Netz), den
// Planlauf und /plan.
//
// Rein, ohne Datenbank. Getrennt von festeRegeln.ts, weil lib/skeleton.ts jene Datei laedt und
// diese hier ueber lib/kraftAbstand.ts und lib/wochenvertrag.ts wieder bei skeleton.ts landet.

import type { RegelEinheit, SkelettRegel, TrainingSkeleton, VorgabeGroesse } from "@/db/schema";
import { istErsatzTitel } from "./ersatzTitel";
import { istTestBegriff, regelGiltAm, regelText } from "./festeRegeln";
import { GROESSE_NAME, fremdeGroessen, ohneZielwerte, zielAngaben } from "./fuehrendeVorgabe";
import { istKraftFuerFahrtag, istSchwereBeinkraft, type KraftZeile } from "./kraftAbstand";
import { KRAFT_FAHRTAG_REGEL, istFahrtagTitel } from "./rennserie";
import { sportFamilie, watchSportHinweis } from "./sportFamilie";
import { istLeistungstest } from "./testOhneZiel";
import { shiftIsoDate, weekdayShortZurich } from "./time";

export type RegelZeile = KraftZeile & {
  watchSport?: string | null;
  /** Welche Zielarten auf der Uhr stehen (lib/fuehrendeVorgabe.ts uhrGroessen) — fehlt, wo es keine Schritte gibt. */
  watchZiele?: readonly Exclude<VorgabeGroesse, "gefuehl">[];
};
/** Seine Obergrenzen der Pulszonen 1 bis 4 je Sportart (lib/healthkit/workoutDetail.ts zonenGrenzenBpm). */
export type PulsGrenzen = { lauf?: readonly [number, number, number, number] | null; rad?: readonly [number, number, number, number] | null };

/**
 * Bei Motocross als Hauptsportart gilt sie, ohne dass jemand sie sagen muss (Entscheid Fynn,
 * 22.12.2026). Planung und Planlauf setzen sie ueber lib/kraftAbstand.ts durch; hier steht sie
 * fuer das Chat-Werkzeug, das eine solche Einheit gar nicht erst schreibt.
 */
export const MX_KRAFT_REGEL: SkelettRegel = { id: "kraft-selberTag-mx", art: "paar", einheit: "kraft", bezug: "mx", lage: "selberTag" };

/** Die Regeln, die fuer diesen Athleten gelten: seine eigenen, bei Motocross dazu die des Fahrtags. */
export function wirksameRegeln(skelett: Pick<TrainingSkeleton, "festeRegeln"> | null | undefined, sport: string | null | undefined): SkelettRegel[] {
  const eigene = skelett?.festeRegeln ?? [];
  return sport === "mx" && !eigene.some((r) => r.id === MX_KRAFT_REGEL.id && r.bis == null && r.ab == null) ? [...eigene, MX_KRAFT_REGEL] : eigene;
}

const woerter = (t: string) => t.toLowerCase().replace(/[^a-z0-9äöüß]+/g, " ").trim();

/**
 * Hat der Athlet das wirklich so geschrieben? Woertlich, ohne Satzzeichen und Gross/Klein. Ein
 * "ok" genuegt nicht: es stuende in fast jeder Nachricht.
 */
export function zitatBelegt(zitat: unknown, nachrichten: readonly string[]): boolean {
  if (typeof zitat !== "string") return false;
  const z = woerter(zitat);
  if (z.length < 10 || z.split(" ").length < 2) return false;
  return nachrichten.some((n) => ` ${woerter(n)} `.includes(` ${z} `));
}

/** Ab so vielen Minuten ist eine Ausdauereinheit "lang", wenn ihr Titel es nicht selbst sagt. */
const LANG_AB_MIN = 90;
const LANG_TITEL = /long\s?run|longrun|long\s?ride|(?<![a-zäöüß])lange[rns]?\s+(?:lauf|dauerlauf|ausfahrt|rad|tour|einheit)|marathon-?lauf/i;
/** Was in Klammern oder nach "statt" steht, ist nicht, was stattfindet: "Lockerer Lauf (Ersatz fuer MX)". */
const NICHT_STATT = /\((?:ersatz|statt|anstelle|ohne|kein)[^)]*\)|(?<![a-zäöüß])(?:statt|anstelle|ersatz für|ersatz fuer|nach|vor)\s.*$/i;

/** Die Sportarten und die Kraft: verschiedene Dinge, die in EINER gekoppelten Zeile stehen koennen. */
const EIGENE_ART: ReadonlySet<RegelEinheit> = new Set(["kraft", "beinkraft", "lauf", "rad", "schwimmen", "mx", "fussball"]);

/** Ist diese Planzeile Training dieser Art? Ruhetag und Ausgefallenes nie. */
export function einheitPasst(z: RegelZeile, einheit: RegelEinheit): boolean {
  if (z.sessionTyp === "ruhe" || z.outcome === "ausgefallen" || (!z.sessionTyp && /^\s*(ruhetag|ruhe|pause|frei)\b/i.test(z.title))) return false;
  switch (einheit) {
    case "training":
      return true;
    case "kraft":
      return istKraftFuerFahrtag(z);
    case "beinkraft":
      return istSchwereBeinkraft(z) || (istKraftFuerFahrtag(z) && /(?<![a-zäöüß])beine?(?![a-zäöüß])|beintraining|leg\s?day/i.test(z.title));
    case "hart":
      return (z.sessionTyp === "hit" || z.sessionTyp === "schwelle") && !istErsatzTitel(z.title);
    case "lang":
      return z.sessionTyp !== "kraft" && (LANG_TITEL.test(z.title) || (z.durationMin ?? 0) >= LANG_AB_MIN) && !istFahrtagTitel(z.title);
    case "mx":
      return istFahrtagTitel(z.title);
    default: {
      if (z.sessionTyp === "kraft") return false;
      if (istErsatzTitel(z.title)) return einheit === "rad" && /aufs rad/i.test(z.title);
      const titel = z.title.replace(NICHT_STATT, " ");
      // Je Teil gelesen: "Rad + Kraft" ist fuer sportFamilie "sonst", hier aber beides.
      const teile = titel.split(/[+&/]|,\s|(?<![a-zäöüß])(?:und|danach|dann)(?![a-zäöüß])/i).map((t) => sportFamilie(t));
      if (teile.some((f) => f === einheit)) return true;
      return teile.every((f) => f == null) && sportFamilie(watchSportHinweis(z.watchSport)) === einheit;
    }
  }
}

/**
 * Nach welcher Groesse steuert er diese Einheit, wenn er es festgelegt hat? Die engere Regel gewinnt
 * («lockere Läufe» vor «Läufe»), bei gleicher Enge die zuletzt gesagte. Ein Leistungstest, die Kraft,
 * das Motorradfahren und der Match haben keine Zielgroesse in diesem Sinn.
 */
export function vorgabeRegelFuer(z: RegelZeile, regeln: readonly SkelettRegel[] | null | undefined): Extract<SkelettRegel, { art: "vorgabe" }> | null {
  const kandidaten = (regeln ?? []).filter((r): r is Extract<SkelettRegel, { art: "vorgabe" }> => r.art === "vorgabe" && regelGiltAm(r, z.date) && einheitPasst(z, r.einheit));
  if (kandidaten.length === 0 || z.sessionTyp === "kraft" || z.sessionTyp === "fix" || z.sessionTyp === "wettkampf" || einheitPasst(z, "mx") || einheitPasst(z, "fussball") || istLeistungstest(z)) return null;
  const hart = z.sessionTyp === "hit" || z.sessionTyp === "schwelle";
  const passend = kandidaten.filter((r) => r.nur == null || (r.nur === "hart") === hart);
  return passend.reverse().sort((a, b) => Number(b.nur != null) - Number(a.nur != null) || Number(b.einheit !== "training") - Number(a.einheit !== "training")).at(0) ?? null;
}

/** Die Zielwerte einer Einheit, die gegen diese Festlegung stehen: im Text wie auf der Uhr. */
function fremdeZiele(z: RegelZeile, fuehrt: VorgabeGroesse): string[] {
  const fremd = fremdeGroessen(fuehrt);
  const imText = zielAngaben(`${z.title}\n${z.detail ?? ""}`).filter((a) => fremd.includes(a.groesse)).map((a) => a.roh);
  const aufUhr = (z.watchZiele ?? []).filter((g) => fremd.includes(g)).map((g) => `${GROESSE_NAME[g]} auf der Uhr`);
  return [...new Set([...imText, ...(imText.length > 0 ? [] : aufUhr)])];
}

/** Der Pulsbereich einer lockeren Einheit in seinen Zonen. Null ohne Schwellenpuls oder bei einer harten. */
function pulsSatz(z: RegelZeile, grenzen: PulsGrenzen | undefined): string | null {
  if (z.sessionTyp !== "z1z2") return null;
  const g = einheitPasst(z, "rad") ? grenzen?.rad : einheitPasst(z, "lauf") ? grenzen?.lauf : null;
  return g ? `Puls ${g[0] + 1}–${g[1]} bpm.` : null;
}

const VERNEINT = String.raw`(?<![a-zäöüß])(?:ohne|kein\w*|nie|statt|verzicht\w*|weglassen)\s[^.;:()]{0,40}`;
const maskiert = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Kommt dieses Wort im Text vor, nicht verneint? "unterarm" meint nie den Unterarmstuetz: das ist
 * eine Rumpfuebung. "test" meint nur einen benannten Leistungstest, nicht "Gel-Test" oder "Testlauf".
 */
function nennt(text: string, begriff: string): boolean {
  const kern = istTestBegriff(begriff)
    ? "(?<![a-zäöüß])(?:leistungs|feld|schwellen|stufen|rampen|ramp|laktat|ftp|vdot|css)[- ]?(?:re)?tests?(?![a-zäöüß])"
    : maskiert(begriff) + (begriff === "unterarm" ? "(?!st(?:ü|ue)tz)" : "");
  return new RegExp(kern, "i").test(text.replace(new RegExp(`${VERNEINT}${kern}`, "gi"), " "));
}

export type RegelVerstoss = {
  regel: SkelettRegel;
  /** Der Tag der Einheit, die weichen muss. */
  datum: string;
  /** Der Titel dieser Einheit. */
  titel: string;
  /** Der Tag der anderen Einheit (bei "ohne" derselbe). */
  bezugDatum: string;
  /** Steht die Einheit fest (vereinbart, Verabredung)? Dann aendert der Code nichts. */
  fest: boolean;
  /** Nur bei "folge": die Tage der Folge samt dem Tag zu viel, und ob dieser Tag frei (oder locker) bleiben sollte. */
  folge?: { tage: string[]; ruhetag: boolean };
  /** Der Befund fuer das Modell. */
  text: string;
  /** Derselbe Befund in den Worten des Athleten. */
  athletenText: string;
};

const kurz = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Soll der Coach vor jeder Kuerzung fragen (Regel "rueckfrage")? */
export const fragtVorKuerzen = (regeln: readonly SkelettRegel[] | null | undefined, heute: string): boolean => (regeln ?? []).some((r) => r.art === "rueckfrage" && regelGiltAm(r, heute));

/** Was die Pruefung ausser den Zeilen braucht. */
export type RegelLageHeute = {
  heute: string;
  fahrtage?: ReadonlySet<string>;
  /** So viele Tage in Folge wollte er in dieser Woche ausdruecklich (Abweichung im Makroplan, R-127). */
  folgeErlaubt?: (regelId: string, datum: string) => number | null;
};

/** Was am Tag nach der Folge nicht stehen darf: am Ruhetag kein Training, am lockeren Tag nichts Hartes, Langes und keine Kraft. */
const stoertDanach = (z: RegelZeile, r: Extract<SkelettRegel, { art: "folge" }>): boolean =>
  r.danach === "ruhe" ? einheitPasst(z, "training") : r.danach === "locker" && (["hart", "lang", "kraft"] as const).some((e) => einheitPasst(z, e));

/**
 * Wo eine Folge laenger wird als die Regel erlaubt: der erste Tag zu viel, oder der Tag danach, der
 * frei (oder locker) bleiben sollte. Nach dem Tag zu viel beginnt die Zaehlung neu, denn faellt er
 * weg, stimmt der Rest wieder.
 */
function folgeBrueche(zeilen: readonly RegelZeile[], r: Extract<SkelettRegel, { art: "folge" }>, k: RegelLageHeute): { datum: string; tage: string[]; ruhetag: boolean }[] {
  const tage = new Set(zeilen.filter((z) => einheitPasst(z, r.einheit)).map((z) => z.date));
  if (r.einheit === "mx" || r.einheit === "training") for (const d of k.fahrtage ?? []) tage.add(d);
  const out: { datum: string; tage: string[]; ruhetag: boolean }[] = [];
  let folge: string[] = [];
  for (const d of [...tage].sort()) {
    folge = folge.length > 0 && shiftIsoDate(folge[folge.length - 1], 1) === d ? [...folge, d] : [d];
    if (folge.length > Math.max(r.hoechstens, k.folgeErlaubt?.(r.id, d) ?? 0)) {
      out.push({ datum: d, tage: folge, ruhetag: false });
      folge = [];
      continue;
    }
    const danach = shiftIsoDate(d, 1);
    if (folge.length >= r.hoechstens && !tage.has(danach) && zeilen.some((z) => z.date === danach && stoertDanach(z, r))) {
      out.push({ datum: danach, tage: [...folge, danach], ruhetag: true });
    }
  }
  return out.filter((b) => b.datum >= k.heute && regelGiltAm(r, b.datum));
}

function folgeVerstoesse(zeilen: readonly RegelZeile[], r: Extract<SkelettRegel, { art: "folge" }>, k: RegelLageHeute): RegelVerstoss[] {
  const trainer = r.von === "trainer";
  return folgeBrueche(zeilen, r, k).flatMap((b) =>
    zeilen
      .filter((z) => z.date === b.datum && (b.ruhetag ? stoertDanach(z, r) : einheitPasst(z, r.einheit)))
      .map((z) => ({
        regel: r,
        datum: z.date,
        titel: z.title,
        bezugDatum: b.tage[0],
        fest: z.pinned === true || z.fest === true,
        folge: { tage: b.tage, ruhetag: b.ruhetag },
        text:
          `${kurz(z.date)} ("${z.title}") bricht eine feste Regel ${trainer ? "aus dem Plan seines Trainers" : "des Athleten"}: ${regelText(r)} (davor ${b.tage.slice(0, -1).map(kurz).join(", ")}).` +
          `${r.wortlaut ? ` Seine Worte: «${r.wortlaut}».` : ""} ${b.ruhetag ? `${r.danach === "locker" ? "Halt den Tag locker" : "Lass den Tag frei"} und leg die Einheit auf einen anderen.` : "Leg sie auf einen anderen Tag."}`,
        athletenText: `Am ${kurz(z.date)} steht «${z.title}» gegen ${trainer ? "die Regel deines Trainers" : "deine Regel"} «${regelText(r)}». Sag dem Coach im Chat, wohin er die Einheit legen soll.`,
      })),
  );
}

/**
 * Was gegen die festen Regeln steht, ab heute. Je Einheit und Regel hoechstens ein Befund.
 * `fahrtage`: gefahren, ohne dass es im Plan stand (aufgezeichnet, Rennen) — der Bezug "mx" zaehlt sie mit.
 */
export function regelVerstoesse(zeilen: readonly RegelZeile[], regeln: readonly SkelettRegel[] | null | undefined, k: RegelLageHeute): RegelVerstoss[] {
  if (!regeln?.length) return [];
  const out: RegelVerstoss[] = [];
  for (const r of regeln) {
    // Wann gekuerzt wird, steht nicht an einer Planzeile: das fragen die Lastpruefung und das Werkzeug.
    if (r.art === "rueckfrage") continue;
    if (r.art === "folge") {
      out.push(...folgeVerstoesse(zeilen, r, k));
      continue;
    }
    for (const z of zeilen) {
      if (z.date < k.heute || !regelGiltAm(r, z.date) || !einheitPasst(z, "training")) continue;
      const fest = z.pinned === true || z.fest === true;
      const worte = r.wortlaut ? ` Seine Worte: «${r.wortlaut}».` : "";
      if (r.art === "ohne") {
        if (r.in && !einheitPasst(z, r.in)) continue;
        const text = `${z.title}\n${z.detail ?? ""}`;
        const treffer = r.begriffe.filter((b) => nennt(text, b) || (istTestBegriff(b) && istLeistungstest(z as never)));
        if (treffer.length === 0) continue;
        out.push({
          regel: r,
          datum: z.date,
          titel: z.title,
          bezugDatum: z.date,
          fest,
          text: `${kurz(z.date)} ("${z.title}") nennt ${treffer.map((t) => `«${t}»`).join(", ")} — feste Regel des Athleten: ${regelText(r)}.${worte} Schreib die Einheit ohne das.`,
          athletenText: `In der Einheit vom ${kurz(z.date)} steht ${treffer.join(", ")}, das du nicht mehr im Plan haben wolltest. Sag dem Coach im Chat, dass er sie anpassen soll.`,
        });
        continue;
      }
      if (r.art === "vorgabe") {
        if (vorgabeRegelFuer(z, regeln) !== r) continue;
        const fremd = fremdeZiele(z, r.fuehrt);
        if (fremd.length === 0) continue;
        const nenne = fremd.map((x) => `«${x}»`).join(", ");
        out.push({
          regel: r,
          datum: z.date,
          titel: z.title,
          bezugDatum: z.date,
          fest,
          text: `${kurz(z.date)} ("${z.title}") gibt ${nenne} vor — feste Regel des Athleten: ${regelText(r)}.${worte} ${r.fuehrt === "gefuehl" ? "Schreib die Einheit ohne Zahl, nach Gefühl." : `Schreib die Vorgabe als ${GROESSE_NAME[r.fuehrt]}, ohne die andere Zahl.`}`,
          athletenText: `In der Einheit vom ${kurz(z.date)} steht ${nenne}, du wolltest aber: ${regelText(r)}. Sag dem Coach im Chat, dass er sie anpassen soll.`,
        });
        continue;
      }
      if (!einheitPasst(z, r.einheit)) continue;
      const bezugDatum = r.lage === "selberTag" ? z.date : shiftIsoDate(z.date, r.lage === "tagDavor" ? 1 : -1);
      const bezug = zeilen.find(
        (b) =>
          b.date === bezugDatum &&
          einheitPasst(b, r.bezug) &&
          // Dieselbe Zeile nur, wenn sie zwei verschiedene Dinge koppelt ("MX + Kraft").
          (b !== z || (r.einheit !== r.bezug && EIGENE_ART.has(r.einheit) && EIGENE_ART.has(r.bezug))),
      );
      const gefahren = r.bezug === "mx" && k.fahrtage?.has(bezugDatum) === true;
      if (!bezug && !gefahren) continue;
      const standard = r === MX_KRAFT_REGEL;
      const bezugTitel = bezug && bezug !== z ? ` ("${bezug.title}" am ${kurz(bezugDatum)})` : gefahren && !bezug ? ` (gefahren am ${kurz(bezugDatum)})` : "";
      out.push({
        regel: r,
        datum: z.date,
        titel: z.title,
        bezugDatum,
        fest,
        text: standard
          ? `${kurz(z.date)} ("${z.title}") steht an einem Fahrtag${bezugTitel}. ${KRAFT_FAHRTAG_REGEL}`
          : `${kurz(z.date)} ("${z.title}") bricht eine feste Regel des Athleten: ${regelText(r)}${bezugTitel}.${worte} Leg die Einheit auf einen Tag, an dem die Regel haelt.`,
        athletenText: standard
          ? `Am ${kurz(z.date)} steht «${z.title}» am selben Tag wie das Motorradfahren. Sag dem Coach im Chat, wohin er sie legen soll.`
          : `Am ${kurz(z.date)} steht «${z.title}» gegen deine Regel «${regelText(r)}». Sag dem Coach im Chat, wohin er die Einheit legen soll.`,
      });
    }
  }
  return out;
}

/** Verboete eine Regel an diesem Tag eine Krafteinheit? Fuer das Kraft-Netz (lib/wochenvertrag.ts), das sonst eintruege, was die Regel gerade gestrichen hat. */
export function kraftVerbotenAm(datum: string, zeilen: readonly RegelZeile[], regeln: readonly SkelettRegel[] | null | undefined, k: RegelLageHeute): boolean {
  if (!regeln?.length) return false;
  const probe: RegelZeile = { date: datum, title: "Kraft (Erhaltung)", detail: "", sessionTyp: "kraft" };
  const ohne = zeilen.filter((z) => z.date !== datum || einheitPasst(z, "training"));
  const vorher = regelVerstoesse(ohne, regeln.filter((r) => r.art === "folge"), k);
  return regelVerstoesse([...ohne, probe], regeln, k).some((v) => (v.datum === datum && v.titel === probe.title) || verlaengertFolge(v, probe, vorher));
}

/**
 * Macht diese Einheit eine Folge zu lang, auch wenn der Tag zu viel ein anderer ist (Donnerstag vor
 * Freitag und Samstag)? Was schon vorher so dastand, verschuldet sie nicht.
 */
export function verlaengertFolge(v: RegelVerstoss, neu: RegelZeile, vorher: readonly RegelVerstoss[]): boolean {
  if (v.regel.art !== "folge" || !v.folge?.tage.includes(neu.date) || !einheitPasst(neu, v.regel.einheit)) return false;
  return !vorher.some((x) => x.regel.id === v.regel.id && x.folge?.tage.join() === v.folge?.tage.join());
}

/**
 * Den Text einer Einheit ohne diese Woerter: der Satzteil, der sie nennt, faellt weg. Null, wenn
 * danach kein brauchbarer Text bliebe oder der Titel selbst das Wort nennt — dann ist es die
 * Einheit selbst, und die ersetzt kein Code.
 */
export function ohneBegriffe(z: Pick<RegelZeile, "title" | "detail">, begriffe: readonly string[]): string | null {
  if (begriffe.some((b) => nennt(z.title, b))) return null;
  const saetze = (z.detail ?? "").split(/(?<=[.!?])\s+/);
  const neu = saetze
    .map((satz) => {
      if (!begriffe.some((b) => nennt(satz, b))) return satz;
      const ende = /[.!?]$/.exec(satz)?.[0] ?? "";
      const teile = satz.replace(/[.!?]$/, "").split(/,\s+|;\s+|\s\+\s/);
      const rest = teile.filter((t) => !begriffe.some((b) => nennt(t, b)));
      return rest.length === 0 ? "" : rest.join(", ") + ende;
    })
    .filter(Boolean)
    .join(" ")
    .trim();
  return neu.length >= 20 ? neu : null;
}

/**
 * Der Text mit genau einer Zielgroesse. Null, wenn er danach nicht mehr lesbar waere, der Titel
 * selbst die Zahl nennt, oder eine harte Einheit ohne jeden Zielwert uebrig bliebe.
 */
function mitVorgabe(z: RegelZeile, fuehrt: VorgabeGroesse, puls: PulsGrenzen | undefined): string | null {
  const fremd = fremdeGroessen(fuehrt);
  if (zielAngaben(z.title).some((a) => fremd.includes(a.groesse))) return null;
  const neu = ohneZielwerte(z.detail ?? "", fremd);
  if (neu == null) return null;
  if (fuehrt === "gefuehl" || zielAngaben(neu).some((a) => a.groesse === fuehrt)) return neu;
  const satz = fuehrt === "puls" ? pulsSatz(z, puls) : null;
  if (!satz) return z.sessionTyp === "z1z2" ? neu : null;
  return `${neu.replace(/\s+$/, "")}${/[.!?]$/.test(neu.trim()) ? "" : "."} ${satz}`;
}

/**
 * Die letzte Sicherung: was der Code ohne Modell richten kann, richtet er. Kraft faellt weg
 * (das Kraft-Netz sucht ihr einen anderen Tag), schwere Beinkraft wird leicht, eine harte
 * Einheit locker, ein verbotenes Wort faellt aus dem Text, ein Zielwert in der falschen Groesse
 * auch (bei «nur nach Puls» kommt sein Pulsbereich dazu). Alles andere (ein Lauf, eine lange
 * Einheit) ist eine Trainingsentscheidung: es bleibt stehen und wird gemeldet.
 */
export function setzeRegelnDurch<T extends RegelZeile>(
  zeilen: readonly T[],
  regeln: readonly SkelettRegel[] | null | undefined,
  k: RegelLageHeute & { puls?: PulsGrenzen },
  ersatz: { leichteKraft: (z: T) => T; locker: (z: T) => T },
  /** Zeilen vor dem Fenster (gestern): ein Bezug fuer "am Tag danach", nie selbst geaendert. */
  davor: readonly RegelZeile[] = [],
): { zeilen: T[]; geaendert: { datum: string; vorher: string; was: "gestrichen" | "leicht" | "locker" | "text" | "vorgabe"; regel: SkelettRegel }[] } {
  let aktuell = [...zeilen];
  const geaendert: { datum: string; vorher: string; was: "gestrichen" | "leicht" | "locker" | "text" | "vorgabe"; regel: SkelettRegel }[] = [];
  const erledigt = new Set<string>();
  // Hoechstens eine Runde je Zeile und Regel: jede Runde behebt einen Verstoss oder hakt ihn ab.
  for (let runde = 0; runde < zeilen.length * (regeln?.length ?? 0) + 1; runde++) {
    const v = regelVerstoesse([...davor.filter((d) => d.date < k.heute || !zeilen.some((z) => z.date === d.date)), ...aktuell], regeln, k).find((x) => !x.fest && !erledigt.has(`${x.regel.id}|${x.datum}|${x.titel}`));
    if (!v) break;
    erledigt.add(`${v.regel.id}|${v.datum}|${v.titel}`);
    const r = v.regel;
    aktuell = aktuell.flatMap((z) => {
      if (z.date !== v.datum || z.title !== v.titel || z.pinned === true || z.fest === true || z.sessionTyp === "fix") return [z];
      if (r.art === "rueckfrage") return [z];
      if (r.art === "folge") {
        // Einen Fahrtag oder ein Rennen streicht kein Code. Sonst wird der Tag frei oder locker, wo die Regel ihn so haben will.
        if (z.sessionTyp === "wettkampf" || einheitPasst(z, "mx")) return [z];
        const lockererTag = v.folge?.ruhetag === true && r.danach === "locker";
        if (lockererTag ? einheitPasst(z, "hart") : !v.folge?.ruhetag && r.einheit === "hart") {
          geaendert.push({ datum: z.date, vorher: z.title, was: "locker", regel: r });
          return [ersatz.locker(z)];
        }
        // Eine lange Einheit am lockeren Tag: wohin damit, entscheidet der Coach mit ihm.
        if (lockererTag && !einheitPasst(z, "kraft")) return [z];
        if (!v.folge?.ruhetag && r.einheit === "beinkraft") {
          geaendert.push({ datum: z.date, vorher: z.title, was: "leicht", regel: r });
          return [ersatz.leichteKraft(z)];
        }
        if (!v.folge?.ruhetag && r.einheit !== "kraft" && r.einheit !== "training") return [z];
        geaendert.push({ datum: z.date, vorher: z.title, was: "gestrichen", regel: r });
        return [];
      }
      if (r.art === "ohne") {
        // Ist die Einheit selbst der ausgeschlossene Test, wird sie eine lockere: sonst bliebe er stehen.
        if (r.begriffe.some(istTestBegriff) && istLeistungstest(z as never)) {
          geaendert.push({ datum: z.date, vorher: z.title, was: "locker", regel: r });
          return [ersatz.locker(z)];
        }
        const text = ohneBegriffe(z, r.begriffe);
        if (text == null) return [z];
        geaendert.push({ datum: z.date, vorher: z.title, was: "text", regel: r });
        return [{ ...z, detail: text }];
      }
      if (r.art === "vorgabe") {
        const text = mitVorgabe(z, r.fuehrt, k.puls);
        if (text == null) return [z];
        geaendert.push({ datum: z.date, vorher: z.title, was: "vorgabe", regel: r });
        // Ohne watchZiele: die Schritte entstehen aus dem neuen Text neu.
        return [{ ...z, detail: text, watchZiele: undefined }];
      }
      if (r.einheit === "kraft" && z.sessionTyp === "kraft") {
        geaendert.push({ datum: z.date, vorher: z.title, was: "gestrichen", regel: r });
        return [];
      }
      if (r.einheit === "beinkraft" && z.sessionTyp === "kraft") {
        geaendert.push({ datum: z.date, vorher: z.title, was: "leicht", regel: r });
        return [ersatz.leichteKraft(z)];
      }
      if (r.einheit === "hart") {
        geaendert.push({ datum: z.date, vorher: z.title, was: "locker", regel: r });
        return [ersatz.locker(z)];
      }
      return [z];
    });
  }
  return { zeilen: aktuell, geaendert };
}

/** Der Auftrag an den Neuaufbau, ans Ende des Kontexts: jede Regel, die im Fenster gilt. */
export function festeRegelnAuftrag(regeln: readonly SkelettRegel[] | null | undefined, von: string, bis: string): string {
  const gueltig = (regeln ?? []).filter((r) => r.art !== "rueckfrage" && r.ausgesetzt == null && (r.ab == null || r.ab <= bis) && (r.bis == null || r.bis >= von));
  if (gueltig.length === 0) return "";
  return (
    "\n\n## Feste Regeln des Athleten (der Code prueft jede einzelne)\n" +
    gueltig.map((r) => `- ${regelText(r)}.${r.wortlaut ? ` Seine Worte: «${r.wortlaut}».` : ""}`).join("\n") +
    "\nSie gelten an jedem Tag dieses Plans und gehen jedem Standardmuster vor."
  );
}
