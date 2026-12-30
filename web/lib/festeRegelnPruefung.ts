// Die Pruefung der festen Regeln (lib/festeRegeln.ts) an Planzeilen, und was der Code selbst
// richten darf. EINE Rechnung fuer das Chat-Werkzeug, den Neuaufbau (Zweitversuch und Netz), den
// Planlauf und /plan.
//
// Rein, ohne Datenbank. Getrennt von festeRegeln.ts, weil lib/skeleton.ts jene Datei laedt und
// diese hier ueber lib/kraftAbstand.ts und lib/wochenvertrag.ts wieder bei skeleton.ts landet.

import type { RegelEinheit, SkelettRegel, TrainingSkeleton, VorgabeGroesse, Wochentag } from "@/db/schema";
import { istErsatzTitel } from "./ersatzTitel";
import { falte } from "./falte";
import { alsUhr, istTestBegriff, regelGiltAm, regelText, uhrMinuten } from "./festeRegeln";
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

/** Stehen diese Worte so in einer seiner Nachrichten? Ohne Satzzeichen und Gross/Klein. */
export function stehtDa(worte: string, nachrichten: readonly string[]): boolean {
  const z = woerter(worte);
  return z !== "" && nachrichten.some((n) => ` ${woerter(n)} `.includes(` ${z} `));
}

/**
 * Hat der Athlet das wirklich so geschrieben? Woertlich, ohne Satzzeichen und Gross/Klein. Ein
 * "ok" genuegt nicht: es stuende in fast jeder Nachricht.
 */
export function zitatBelegt(zitat: unknown, nachrichten: readonly string[]): boolean {
  if (typeof zitat !== "string") return false;
  const z = woerter(zitat);
  return z.length >= 10 && z.split(" ").length >= 2 && stehtDa(z, nachrichten);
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
 * Gefaltet (lib/falte.ts): die Regel nennt "liegestuetze", im Plan steht "Liegestütze".
 */
function nennt(text: string, begriff: string): boolean {
  const kern = istTestBegriff(begriff)
    ? "(?<![a-zäöüß])(?:leistungs|feld|schwellen|stufen|rampen|ramp|laktat|ftp|vdot|css)[- ]?(?:re)?tests?(?![a-zäöüß])"
    : maskiert(falte(begriff)) + (begriff === "unterarm" ? "(?!st(?:ü|ue)tz)" : "");
  return new RegExp(kern, "i").test(falte(text).replace(new RegExp(`${VERNEINT}${kern}`, "gi"), " "));
}

// ── ZEITFENSTER (R-131, Validator 31) ───────────────────────────────────────
//
// «Hab kein Rad an der Arbeit», «morgens und mittags nicht auf die Rolle»: das stand im Gedaechtnis,
// und die Planung legte trotzdem eine Rolleneinheit auf den Morgen. Geprueft wird mit dem, was die
// Planzeile weiss: mit Startzeit genau, sonst nach der Tageshaelfte, bei einer Einheit ohne beides
// nur der Tag und die Laenge.

type FensterRegel = Extract<SkelettRegel, { art: "fenster" }>;
const MITTAG = 12 * 60;
const TAG_MIN = 24 * 60;

/** Nennt der Text dieses Geraet? Am Wortanfang: "rolle" ist nicht die "Faszienrolle". */
export const nenntGeraet = (text: string, wort: string): boolean => {
  const kern = `(?<![a-zäöüß])${maskiert(wort)}`;
  // «Nicht auf der Rolle» verneint das Geraet, «nicht zu hart auf der Rolle» das Tempo.
  const nicht = String.raw`(?<![a-zäöüß])nicht\s+(?:(?:auf|mit|an|in|im|am)\s+)?(?:(?:de[rmn]|die|das|eine[rmn]?)\s+)?`;
  return new RegExp(kern, "i").test(text.replace(new RegExp(`(?:${VERNEINT}|${nicht})${maskiert(wort)}`, "gi"), " "));
};

/** Gilt das Fenster fuer diese Einheit? Ein fremder Termin und ein Wettkampf haben ihre eigene Zeit. */
function fensterGiltFuer(z: RegelZeile, r: FensterRegel): boolean {
  if (z.sessionTyp === "fix" || z.sessionTyp === "wettkampf" || !einheitPasst(z, r.einheit)) return false;
  const text = `${z.title}\n${z.detail ?? ""}`;
  return (!r.mit || r.mit.some((w) => nenntGeraet(text, w))) && !r.ausser?.some((w) => nenntGeraet(text, w));
}

/** Die Fenster dieses Tages, in Minuten seit Mitternacht. */
const fensterAm = (r: FensterRegel, datum: string): { von: number; bis: number }[] =>
  r.wann
    .filter((w) => !w.tage || w.tage.includes(weekdayShortZurich(datum) as Wochentag))
    .map((w) => ({ von: uhrMinuten(w.abUhr) ?? 0, bis: uhrMinuten(w.bisUhr) ?? TAG_MIN }));

/** Reicht das Fenster in diese Tageshaelfte: eine Stunde, bei einem kurzen Fenster die Haelfte davon? */
const reichtIn = (f: { von: number; bis: number }, haelfte: "am" | "pm"): boolean =>
  (haelfte === "am" ? Math.min(f.bis, MITTAG) - f.von : f.bis - Math.max(f.von, MITTAG)) >= Math.min(60, (f.bis - f.von) / 2);

/** Was nicht passt: der Tag hat kein Fenster ("tag"), die Zeit liegt daneben ("zeit"), sie ist zu lang ("lang"). Null = passt. */
export function nebenDemFenster(z: Pick<RegelZeile, "date" | "slot" | "startTime" | "durationMin">, r: FensterRegel): "tag" | "zeit" | "lang" | null {
  const alle = fensterAm(r, z.date);
  if (alle.length === 0) return "tag";
  const dauer = z.durationMin ?? 0;
  const lang = alle.filter((f) => f.bis - f.von >= dauer);
  if (lang.length === 0) return "lang";
  const start = uhrMinuten(z.startTime);
  // Bis Mitternacht offen heisst: ein Ende ist nicht gesagt.
  if (start != null) return lang.some((f) => start >= f.von && (f.bis === TAG_MIN || start + dauer <= f.bis)) ? null : "zeit";
  const haelfte = z.slot === "am" || z.slot === "pm" ? z.slot : null;
  return haelfte == null || lang.some((f) => reichtIn(f, haelfte)) ? null : "zeit";
}

/** Die Startzeit im Fenster, die der bisherigen am naechsten liegt, auf Wunsch in dieser Tageshaelfte. */
function startImFenster(z: Pick<RegelZeile, "date" | "startTime" | "durationMin">, r: FensterRegel, haelfte: "am" | "pm" | null): string | null {
  const start = uhrMinuten(z.startTime);
  if (start == null) return null;
  const moeglich = fensterAm(r, z.date).flatMap((f) => {
    const von = haelfte === "pm" ? Math.max(f.von, MITTAG) : f.von;
    const bis = Math.min(f.bis === TAG_MIN ? TAG_MIN - 1 : f.bis - (z.durationMin ?? 0), haelfte === "am" ? MITTAG - 1 : TAG_MIN - 1);
    return von <= bis ? [Math.min(Math.max(start, von), bis)] : [];
  });
  const beste = moeglich.sort((a, b) => Math.abs(a - start) - Math.abs(b - start))[0];
  return beste == null ? null : alsUhr(beste);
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
      if (r.art === "fenster") {
        if (!fensterGiltFuer(z, r)) continue;
        const neben = nebenDemFenster(z, r);
        if (!neben) continue;
        const laenge = Math.max(0, ...fensterAm(r, z.date).map((f) => f.bis - f.von));
        const wann = z.startTime ? ` um ${z.startTime}` : z.slot === "am" ? " am Vormittag" : z.slot === "pm" ? " nach 12 Uhr" : "";
        const rat =
          neben === "zeit"
            ? "Leg sie in ihr Zeitfenster (slot, startTime) oder nimm eine andere Sportart."
            : neben === "lang"
              ? `Das Fenster ist an diesem Tag ${laenge} Minuten lang: kuerz sie auf hoechstens so viel oder leg sie auf einen anderen Tag.`
              : r.wann.length === 0
                ? "Nimm eine andere Sportart."
                : "An diesem Tag geht es nicht: leg sie auf einen Tag mit Fenster oder nimm eine andere Sportart.";
        out.push({
          regel: r,
          datum: z.date,
          titel: z.title,
          bezugDatum: z.date,
          fest,
          text: `${kurz(z.date)} ("${z.title}"${wann}) liegt ausserhalb seiner Moeglichkeiten — feste Regel des Athleten: ${regelText(r)}.${worte} ${rat}`,
          athletenText: `Am ${kurz(z.date)} steht «${z.title}»${neben === "zeit" ? wann : ""}, aber es gilt: ${regelText(r)}. Sag dem Coach im Chat, wohin er die Einheit legen soll.`,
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
export const kraftVerbotenAm = (datum: string, zeilen: readonly RegelZeile[], regeln: readonly SkelettRegel[] | null | undefined, k: RegelLageHeute): boolean =>
  verbotenAm({ date: datum, title: "Kraft (Erhaltung)", detail: "", sessionTyp: "kraft" }, zeilen, regeln, k);

/** Verboete eine Regel diese Einheit an ihrem Tag? Auch fuer den Platz einer weichen Sportart (lib/wochenvertrag.ts sportPlatz). */
export function verbotenAm(probe: RegelZeile, zeilen: readonly RegelZeile[], regeln: readonly SkelettRegel[] | null | undefined, k: RegelLageHeute): boolean {
  if (!regeln?.length) return false;
  const datum = probe.date;
  const ohne = zeilen.filter((z) => z.date !== datum || einheitPasst(z, "training"));
  const vorher = regelVerstoesse(ohne, regeln.filter((r) => r.art === "folge"), k);
  return regelVerstoesse([...ohne, probe], regeln, k).some((v) => (v.datum === datum && v.titel === probe.title) || verlaengertFolge(v, probe, vorher));
}

/**
 * Sperrt eine feste Regel diese Einheit an JEDEM dieser Tage («kein Rad bis 10. Januar»)? Dann verlangt
 * sie dort niemand: am 27.12.2026 rief die Wochenzahl «Rad mindestens 1» nach dem Rad, das der
 * Athlet nicht hatte, und der Planer legte es zweimal hin. Der Wortlaut der Regel, sonst null. «Kein
 * Rad ausser der Rolle» laesst etwas offen und sperrt hier nichts.
 */
export function immerGesperrt(probe: Omit<RegelZeile, "date">, tage: readonly string[], regeln: readonly SkelettRegel[] | null | undefined): string | null {
  const streng = (regeln ?? []).filter((r) => !(r.art === "fenster" && r.ausser));
  if (streng.length === 0 || tage.length === 0) return null;
  const je = tage.map((d) => regelVerstoesse([{ ...probe, date: d }], streng, { heute: d }).find((v) => v.datum === d)?.regel);
  return je.every((r) => r != null) ? regelText(je[0]!) : null;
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

/** Steht diese Zeile fest: vereinbart, eine Verabredung, ein fremder Termin? */
const stehtFest = (z: RegelZeile): boolean => z.pinned === true || z.fest === true || z.sessionTyp === "fix" || z.sessionTyp === "wettkampf";

/**
 * Eine Einheit, die zur falschen Zeit am richtigen Tag liegt, in ihr Fenster legen: allein auf eine
 * andere Uhrzeit oder Tageshaelfte, zu zweit im Tausch mit der anderen («Rad morgens, Lauf abends»
 * wird «Lauf morgens, Rad abends»). Null, wenn es so nicht geht oder danach eine andere Regel braeche.
 */
function insFenster<T extends RegelZeile>(zeilen: readonly T[], z: T, r: FensterRegel, regeln: readonly SkelettRegel[], k: RegelLageHeute): T[] | null {
  if (nebenDemFenster(z, r) !== "zeit") return null;
  const haelfte = z.slot === "am" || z.slot === "pm" ? z.slot : null;
  const versuche: Map<T, T>[] = [new Map([[z, { ...z, startTime: startImFenster(z, r, haelfte) }]])];
  if (haelfte) {
    const drueben = haelfte === "am" ? ("pm" as const) : ("am" as const);
    const hinueber = (start: string | null | undefined) => ({ ...z, slot: drueben, startTime: startImFenster({ ...z, startTime: start ?? z.startTime }, r, drueben) });
    const amTag = zeilen.filter((x) => x !== z && x.date === z.date);
    const dort = amTag.filter((x) => x.slot === drueben);
    if (dort.length === 0 && !amTag.some((x) => einheitPasst(x, "training"))) versuche.push(new Map([[z, hinueber(null)]]));
    if (dort.length === 1 && !stehtFest(dort[0])) {
      const [o] = dort;
      versuche.push(new Map([[z, hinueber(o.startTime)], [o, { ...o, slot: haelfte, startTime: z.startTime ?? null }]]));
    }
  }
  const brueche = (liste: readonly RegelZeile[]) => new Set(regelVerstoesse(liste, regeln, k).map((v) => `${v.regel.id}|${v.datum}|${v.titel}`));
  const vorher = brueche(zeilen);
  for (const neu of versuche) {
    if (nebenDemFenster(neu.get(z)!, r)) continue;
    const liste = zeilen.map((x) => neu.get(x) ?? x);
    if ([...brueche(liste)].every((b) => vorher.has(b))) return liste;
  }
  return null;
}

/** Was der Code nach einer Regel gerichtet hat. «verlegt»: die harte Einheit steht jetzt am Tag `weg.auf`. */
export type RegelAenderung<V = { auf: string }> = { datum: string; vorher: string; was: "gestrichen" | "leicht" | "locker" | "text" | "vorgabe" | "zeit" | "verlegt"; regel: SkelettRegel; weg?: V };

/** Muss diese Einheit locker werden, damit die Regel haelt? Einen Fahrtag oder ein Rennen aendert kein Code. */
function mussLockerWerden(z: RegelZeile, v: RegelVerstoss): boolean {
  const r = v.regel;
  if (z.sessionTyp === "wettkampf" || einheitPasst(z, "mx")) return false;
  if (r.art === "paar") return r.einheit === "hart";
  if (r.art !== "folge") return false;
  return v.folge?.ruhetag === true ? r.danach === "locker" && einheitPasst(z, "hart") : r.einheit === "hart";
}

/**
 * Die letzte Sicherung: was der Code ohne Modell richten kann, richtet er. Kraft faellt weg
 * (das Kraft-Netz sucht ihr einen anderen Tag), schwere Beinkraft wird leicht, eine harte
 * Einheit kommt auf einen anderen Tag derselben Woche (`verlege`, lib/reizVerlegen.ts) und wird
 * erst ohne einen solchen locker, ein verbotenes Wort faellt aus dem Text, ein Zielwert in der
 * falschen Groesse auch (bei «nur nach Puls» kommt sein Pulsbereich dazu). Was am richtigen Tag zur
 * falschen Zeit liegt, wandert in sein Zeitfenster. Alles andere (ein Lauf, eine lange Einheit) ist
 * eine Trainingsentscheidung: es bleibt stehen und wird gemeldet.
 */
export function setzeRegelnDurch<T extends RegelZeile, V extends { zeilen: T[]; auf: string } = { zeilen: T[]; auf: string }>(
  zeilen: readonly T[],
  regeln: readonly SkelettRegel[] | null | undefined,
  k: RegelLageHeute & { puls?: PulsGrenzen },
  ersatz: { leichteKraft: (z: T) => T; locker: (z: T, regel: SkelettRegel) => T; verlege?: (zeilen: readonly T[], datum: string, behoben: (neu: readonly T[]) => boolean) => V | null },
  /** Zeilen vor dem Fenster (gestern): ein Bezug fuer "am Tag danach", nie selbst geaendert. */
  davor: readonly RegelZeile[] = [],
): { zeilen: T[]; geaendert: RegelAenderung<V>[] } {
  let aktuell = [...zeilen];
  const geaendert: RegelAenderung<V>[] = [];
  const erledigt = new Set<string>();
  const verstoesse = (zs: readonly T[]) => regelVerstoesse([...davor.filter((d) => d.date < k.heute || !zeilen.some((z) => z.date === d.date)), ...zs], regeln, k);
  // Hoechstens eine Runde je Zeile und Regel: jede Runde behebt einen Verstoss oder hakt ihn ab.
  for (let runde = 0; runde < zeilen.length * (regeln?.length ?? 0) + 1; runde++) {
    const alle = verstoesse(aktuell);
    const v = alle.find((x) => !x.fest && !erledigt.has(`${x.regel.id}|${x.datum}|${x.titel}`));
    if (!v) break;
    erledigt.add(`${v.regel.id}|${v.datum}|${v.titel}`);
    const r = v.regel;
    if (r.art === "fenster") {
      const z = aktuell.find((x) => x.date === v.datum && x.title === v.titel && !stehtFest(x) && fensterGiltFuer(x, r) && nebenDemFenster(x, r) != null);
      const neu = z && insFenster(aktuell, z, r, regeln ?? [], k);
      if (neu) {
        for (const [i, x] of neu.entries()) if (x !== aktuell[i]) geaendert.push({ datum: x.date, vorher: x.title, was: "zeit", regel: r });
        aktuell = neu;
      } else if (z?.sessionTyp === "kraft") {
        geaendert.push({ datum: z.date, vorher: z.title, was: "gestrichen", regel: r });
        aktuell = aktuell.filter((x) => x !== z);
      }
      continue;
    }
    const gemeint = (z: T) => z.date === v.datum && z.title === v.titel && z.pinned !== true && z.fest !== true && z.sessionTyp !== "fix";
    if (aktuell.some((z) => gemeint(z) && mussLockerWerden(z, v))) {
      const weg = ersatz.verlege?.(aktuell, v.datum, (neu) => verstoesse(neu).length < alle.length);
      if (weg) {
        geaendert.push({ datum: v.datum, vorher: v.titel, was: "verlegt", regel: r, weg });
        aktuell = weg.zeilen;
        continue;
      }
    }
    aktuell = aktuell.flatMap((z) => {
      if (!gemeint(z)) return [z];
      if (mussLockerWerden(z, v)) {
        geaendert.push({ datum: z.date, vorher: z.title, was: "locker", regel: r });
        return [ersatz.locker(z, r)];
      }
      if (r.art === "rueckfrage") return [z];
      if (r.art === "folge") {
        // Einen Fahrtag oder ein Rennen streicht kein Code. Sonst wird der Tag frei oder locker, wo die Regel ihn so haben will.
        if (z.sessionTyp === "wettkampf" || einheitPasst(z, "mx")) return [z];
        const lockererTag = v.folge?.ruhetag === true && r.danach === "locker";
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
          return [ersatz.locker(z, r)];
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
    "\nSie gelten an jedem Tag dieses Plans und gehen jedem Standardmuster vor." +
    (gueltig.some((r) => r.art === "fenster")
      ? " Zu den Zeitfenstern: an einem Tag ohne Fenster steht keine solche Einheit. Bei zwei Einheiten am selben Tag liegt sie in der Haelfte, in die ihr Fenster reicht (am = vor 12 Uhr, pm = danach), auch wenn dafuer die Prioritaets-Einheit an zweiter Stelle steht. Und sie ist nie laenger als das Fenster."
      : "")
  );
}
