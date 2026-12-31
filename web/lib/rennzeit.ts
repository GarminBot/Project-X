// Die Zeit eines Rennens und wie weit sie vom Ziel weg ist (R-155, 31.12.2026).
//
// Bis dahin verglich die Nachricht nach dem Rennen das Tempo der Uhr mit dem Zieltempo, mit zwei Prozent
// Spielraum, und nur, wenn die Distanz am Rennen stand. Die Uhr misst aber mehr als die Strecke, ihr Tempo sieht
// darum schneller aus: ein Rennen hiess «im Ziel», das eine Minute darueber lag. Und die Zeit kannte der Coach nur
// in ganzen Minuten. Jetzt rechnet der Code die Zeit auf die Sekunde und den Abstand zum Ziel. Fehlt beides in der
// Nachricht, haengt er es an (mitRennzeit).
//
// EINE RECHNUNG fuer die Nachricht nach dem Rennen, den Morgengruss und den Chat (R-149).
//
// Rein, ohne Datenbank.

import { dauerText } from "./einheitWerte";
import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./engines/aussagen";
import { gestoppteZeit, type ZeitQuelle } from "./gestoppteZeit";
import { zielzeitText } from "./prognoseSpanne";
import { alsLaufrennen, istHuegelig, letzterRenntag, rennArt, rennKm, type RennArt, type RenntagAthlet, type RenntagRennen } from "./renntag";
import { STARTWERTE } from "./startwerte";
import { rennstrecke, rennzielSek } from "./zielleiter";

const R = STARTWERTE.rennzeit;

/** Was die Rechnung von einer Aufzeichnung braucht. */
export type ZeitAufzeichnung = { distanceKm: number; durationMin: number; source?: string | null; garminDetail?: ZeitQuelle | null };

/** Eine Zielzeit ist ein Punkt, eine Zielpace mit Spielraum ein Bereich. */
export type Rennziel = { vonSek: number; bisSek: number; /** Es steht im Profil und nicht an diesem Rennen. */ imProfil: boolean };

export type Rennzeit = {
  sek: number;
  /** false: die Aufzeichnung kennt nur ganze Minuten. */
  genau: boolean;
  /** Die offizielle Zeit hat er genannt. Dann gilt sie und nicht die Uhr. */
  offiziell: boolean;
  /** So lange stand die Uhr dazwischen still. Die offizielle Zeit laeuft weiter. */
  pausenSek: number;
  ziel: Rennziel | null;
};

// ── RECHNEN ──────────────────────────────────────────────────────────────────

/** Im Motocross zaehlt der Rang und nicht die Dauer eines Laufs, im Spiel sowieso. */
const AUF_ZEIT: readonly RennArt[] = ["lauf", "rad", "mtb", "triathlon", "hyrox", "langlauf"];

/**
 * Steckt das Einlaufen mit drin, oder fehlt ein Teil der Strecke, ist die Dauer nicht die Zeit des Rennens. Wo es
 * keine Strecke sagt, sagt es das Ziel: seine halbe Zielzeit war das Aufwaermen oder ein Teil davon.
 */
function istDieZeit(z: Rennzeit, art: RennArt, km: number | null, a: ZeitAufzeichnung): boolean {
  if (km == null || a.distanceKm <= 0 || art === "triathlon" || art === "hyrox") return z.ziel == null || z.sek >= z.ziel.vonSek * R.zielVon;
  const anteil = a.distanceKm / km;
  return anteil >= R.distanzVon && anteil <= R.distanzBis;
}

/**
 * Das Ziel fuer dieses Rennen, in derselben Reihenfolge wie die Pace auf der Uhr (lib/renntag.ts zielband): was er
 * eigens fuer dieses Rennen genannt hat, die Notiz, sein Zieltext ueber dieselbe Strecke, das Zeitbudget. Ein Ziel
 * im Profil gilt fuer eine flache Strecke, am Berg zaehlt nur, was am Rennen steht.
 */
function rennziel(r: RenntagRennen, art: RennArt, athlet: RenntagAthlet): Rennziel | null {
  const punkt = (sek: number, imProfil = false): Rennziel => ({ vonSek: Math.round(sek), bisSek: Math.round(sek), imProfil });
  const lauf = alsLaufrennen(r);
  const strecke = art === "lauf" ? rennstrecke(lauf) : null;
  if (strecke) {
    const notiz = rennzielSek(lauf, strecke);
    const pace = r.wettkampfDaten?.renntag?.zielPace;
    // Liegt die Zeit der Notiz in seinem Paceband, ist sie die genauere Angabe.
    if (pace && !(notiz && notiz / strecke.km >= pace.vonSek - 1 && notiz / strecke.km <= pace.bisSek + 1)) {
      return { vonSek: Math.round(pace.vonSek * strecke.km), bisSek: Math.round(pace.bisSek * strecke.km), imProfil: false };
    }
    if (notiz) return punkt(notiz);
    const imProfil = istHuegelig(r) ? null : rennzielSek({ ...lauf, note: null }, strecke, athlet.goal);
    if (imProfil) return punkt(imProfil, true);
  }
  const budget = r.wettkampfDaten?.zeitbudget?.zielSek;
  return budget ? punkt(budget) : null;
}

/** Die Zeit an diesem Rennen: offiziell, wenn er sie genannt hat, sonst laut Uhr. null, wenn die Aufzeichnung keine hergibt. */
export function rennzeit(p: { rennen: RenntagRennen; athlet: RenntagAthlet; aufzeichnung: ZeitAufzeichnung | null }): Rennzeit | null {
  const { rennen: r, athlet, aufzeichnung: a } = p;
  const art = rennArt(r, athlet.sport);
  const offiziell = r.wettkampfDaten?.resultat?.gesamtSek;
  if (offiziell) return { sek: Math.round(offiziell), genau: true, offiziell: true, pausenSek: 0, ziel: rennziel(r, art, athlet) };
  // Einen Eintrag von Hand hat er selbst gemacht: seine Dauer kennt er. Und eine Etappe ist nicht das Rennen.
  if (!a || a.source === "Manuell" || letzterRenntag(r) || !AUF_ZEIT.includes(art)) return null;
  const { sek, pausenSek } = gestoppteZeit(a);
  const z: Rennzeit = { sek: sek ?? a.durationMin * 60, genau: sek != null, offiziell: false, pausenSek, ziel: rennziel(r, art, athlet) };
  return istDieZeit(z, art, rennKm(r), a) ? z : null;
}

export type Abstand = {
  /** offen: so nah dran, oder mit so viel Stillstand, dass erst die offizielle Zeit es sagt. */
  art: "drueber" | "drunter" | "getroffen" | "offen";
  /** Sekunden ueber (+) oder unter (−) dem Ziel. */
  sek: number;
};

export function zielAbstand(z: Rennzeit): Abstand | null {
  const ziel = z.ziel;
  if (!ziel) return null;
  const weg = (sek: number) => (sek > ziel.bisSek ? sek - ziel.bisSek : sek < ziel.vonSek ? sek - ziel.vonSek : 0);
  // Ganze Minuten koennen eine halbe daneben liegen, und gestoppt wird von Hand.
  const spiel = z.offiziell ? 0 : z.genau ? R.stoppuhrSek : 30;
  const artVon = (sek: number): Abstand["art"] =>
    Math.abs(sek) > spiel ? (sek > 0 ? "drueber" : "drunter") : sek === 0 && (z.offiziell || ziel.vonSek < ziel.bisSek) ? "getroffen" : "offen";
  const sek = weg(z.sek);
  const art = artVon(sek);
  return { art: art === artVon(weg(z.sek + z.pausenSek)) ? art : "offen", sek };
}

// ── DIE SAETZE ───────────────────────────────────────────────────────────────

const OFFIZIELL_SATZ = "Es zählt die offizielle Zeit.";
const HINWEIS = /offiziell|amtlich|zeitmessung|zeitnahme|rangliste|ergebnisliste|(?:chip|netto)-?zeit/i;

const zeitText = (z: Rennzeit): string => (z.genau ? dauerText(z.sek) : `rund ${Math.round(z.sek / 60)} Minuten`);
const alsBereich = (ziel: Rennziel): boolean => ziel.vonSek < ziel.bisSek;
const zielText = (ziel: Rennziel): string => (alsBereich(ziel) ? `${zielzeitText(ziel.vonSek)} bis ${zielzeitText(ziel.bisSek)}` : zielzeitText(ziel.vonSek));

function abstandText(sek: number, genau: boolean): string {
  const n = Math.abs(sek);
  if (!genau) {
    const min = Math.max(1, Math.round(n / 60));
    return min === 1 ? "rund eine Minute" : `rund ${min} Minuten`;
  }
  return n < 60 ? `${n} ${n === 1 ? "Sekunde" : "Sekunden"}` : `${dauerText(n)} ${n < 3600 ? "Minuten" : "Stunden"}`;
}

/** «Das ist rund eine Minute», «das sind 43 Sekunden». */
const eine = (sek: number, genau: boolean): boolean => (genau ? Math.abs(sek) === 1 : Math.abs(sek) < 90);

/** Der Abstand als Satzteil: «43 Sekunden über deinem Ziel von 42:00». null, wo er ein eigener Satz ist (eigenerSatz). */
function satzteil(z: Rennzeit, a: Abstand, ziel: Rennziel): string | null {
  const name = `deinem ${alsBereich(ziel) ? "Zielbereich" : "Ziel"} von ${zielText(ziel)}`;
  if (a.art === "getroffen") return alsBereich(ziel) ? `in ${name}` : null;
  if (a.art === "offen" || (a.art === "drueber" && ziel.imProfil)) return null;
  return `${abstandText(a.sek, z.genau)} ${a.art === "drueber" ? "über" : "unter"} ${name}`;
}

function eigenerSatz(z: Rennzeit, a: Abstand, ziel: Rennziel): string {
  const teil = satzteil(z, a, ziel);
  const uhr = z.offiziell ? "" : " laut Uhr";
  if (a.art === "getroffen") return teil ? `Das liegt${uhr} ${teil}.` : "Das ist genau dein Ziel.";
  if (teil) return `Das ${eine(a.sek, z.genau) ? "ist" : "sind"}${uhr} ${teil}.`;
  if (a.art === "offen") return `Ob das für dein Ziel von ${zielText(ziel)} reicht, sagt die offizielle Zeit.`;
  // Das Ziel im Profil gilt meist einem anderen Rennen: «über deinem Ziel» klaenge nach verpasst.
  return `Bis zu deinem Ziel von ${zielText(ziel)} ${eine(a.sek, z.genau) ? "fehlt" : "fehlen"} noch ${abstandText(a.sek, z.genau)}.`;
}

/** Zeit und Abstand fuer den Athleten, ohne den Hinweis auf die offizielle Zeit. */
function zeitSatz(z: Rennzeit): string {
  const a = zielAbstand(z);
  const teil = a && z.ziel ? satzteil(z, a, z.ziel) : null;
  const kopf = `Deine ${z.offiziell ? "offizielle Zeit" : "Zeit laut Uhr"}: ${zeitText(z)}${teil ? `, ${teil}` : ""}.`;
  return a && z.ziel && !teil ? `${kopf} ${eigenerSatz(z, a, z.ziel)}` : kopf;
}

const mitHinweis = (z: Rennzeit, satz: string): string => (z.offiziell || HINWEIS.test(satz) ? satz : `${satz} ${OFFIZIELL_SATZ}`.trimStart());

/** «Deine Zeit laut Uhr: 42:43, 43 Sekunden über deinem Ziel von 42:00. Es zählt die offizielle Zeit.» */
export const rennzeitSatz = (z: Rennzeit): string => mitHinweis(z, zeitSatz(z));

/** Dasselbe fuer das Modell, mit dem Grund, wo es kein Urteil gibt. */
export function rennzeitFakt(z: Rennzeit): string {
  const a = zielAbstand(z);
  const ziel = z.ziel;
  const kopf = `${z.offiziell ? "Offizielle Zeit" : "Zeit laut Uhr"}: ${zeitText(z)}.`;
  if (!a || !ziel) return `${kopf} Eine Zielzeit steht nicht am Rennen.`;
  const pause = z.pausenSek > R.stoppuhrSek ? ` Die Uhr stand dazwischen ${dauerText(z.pausenSek)} still, die offizielle Zeit läuft weiter.` : "";
  const name = `${ziel.imProfil ? "Ziel aus dem Profil, nicht eigens für dieses Rennen genannt" : alsBereich(ziel) ? "Zielbereich" : "Ziel"}: ${zielText(ziel)}.`;
  const urteil =
    a.art === "offen"
      ? "Das ist zu knapp für ein Urteil: ob es gereicht hat, sagt erst die offizielle Zeit."
      : a.art === "getroffen"
        ? "Das Ziel ist erreicht."
        : `Das ${eine(a.sek, z.genau) ? "ist" : "sind"} ${abstandText(a.sek, z.genau)} ${a.art === "drueber" ? "über" : "unter"} dem Ziel.`;
  return `${kopf}${pause} ${name} ${urteil}`;
}

/** Der Auftrag dazu in der Nachricht nach dem Rennen. */
export function rennzeitAuftrag(z: Rennzeit): string {
  const a = zielAbstand(z);
  const dazu = a?.art === "drueber" || a?.art === "drunter" ? " und den Abstand zum Ziel" : a?.art === "getroffen" ? " und dass das Ziel erreicht ist" : "";
  return (
    `Nenn ihm im ersten Absatz diese Zeit${dazu}, mit genau diesen Zahlen${z.offiziell ? "" : ", und dass die offizielle Zeit zählt"}.` +
    (a ? " Am Ziel misst du nur diese Zeit, nie das Tempo der Uhr." : "")
  );
}

// ── STEHT ES IM TEXT? ────────────────────────────────────────────────────────

/** Eine Zahl fuer sich: «42:43» steht nicht in «1:42:43». */
const zahl = (text: string | number, danach = ""): RegExp => new RegExp(String.raw`(?<![\d:.,])${text}(?!\d|[:.,]\d)${danach}`, "i");
const inMinuten = (sek: number): RegExp => zahl(Math.max(1, Math.round(sek / 60)), String.raw`\s?min`);

/** «42:43», «42 Minuten und 43 Sekunden» oder «43 Sekunden». */
function aufDieSekunde(text: string, sek: number): boolean {
  const min = Math.floor(sek / 60);
  return zahl(dauerText(sek)).test(text) || (min === 0 ? zahl(sek, String.raw`\s?s(?:ek|\b)`) : zahl(min, String.raw`\s?min\S*\s+(?:und\s+)?${sek % 60}(?!\d)`)).test(text);
}

const nenntZeit = (text: string, z: Rennzeit): boolean => (z.genau ? aufDieSekunde(text, z.sek) : inMinuten(z.sek).test(text));

/** Auch gerundet: «knapp 45 Sekunden» fuer 44, «gut 7 Minuten» fuer 7:10. */
function nenntAbstand(text: string, sek: number, genau: boolean): boolean {
  const n = Math.abs(sek);
  if (genau && [n - 1, n, n + 1].some((x) => aufDieSekunde(text, x))) return true;
  return (!genau || n >= 60) && (inMinuten(n).test(text) || (n < 90 && /\beine[rn]? minute/i.test(text)));
}

/** Nach welchem Satz der fehlende Teil steht: hinter der Zeit, sonst am Ende des ersten Absatzes, vor einer Frage. −1: ganz vorn. */
function stelleFuer(text: string, saetze: { satz: string; von: number; bis: number }[], z: Rennzeit, a: Abstand | null): number {
  const zusammen = (i: number): boolean => i + 1 < saetze.length && !text.slice(saetze[i].bis, saetze[i + 1].von).includes("\n");
  let i = saetze.findIndex((s) => nenntZeit(s.satz, z));
  if (i >= 0) {
    while (a && zusammen(i) && nenntAbstand(saetze[i + 1].satz, a.sek, z.genau)) i++;
    return i;
  }
  for (i = 0; !/\?\W*$/.test(saetze[i].satz); i++) if (!zusammen(i)) return i;
  return i - 1;
}

/** Die Nachricht, in der Zeit, Abstand und der Hinweis auf die offizielle Zeit sicher stehen. Ohne weiteren Modellaufruf. */
export function mitRennzeit(text: string, z: Rennzeit): string {
  const saetze = saetzeMitStelle(text);
  if (saetze.length === 0) return text;
  const a = zielAbstand(z);
  const zeitDa = nenntZeit(text, z);
  const hinweisDa = z.offiziell || HINWEIS.test(text);
  const abstandDa = !a || (a.art === "offen" ? hinweisDa : a.art === "getroffen" ? /ziel/i.test(text) : nenntAbstand(text, a.sek, z.genau));
  const satz = !zeitDa ? zeitSatz(z) : !abstandDa && z.ziel ? eigenerSatz(z, a, z.ziel) : "";
  const fehlt = hinweisDa ? satz : mitHinweis(z, satz);
  if (!fehlt) return text;
  const bis = saetze[stelleFuer(text, saetze, z, a)]?.bis ?? 0;
  return [text.slice(0, bis).trimEnd(), bis > 0 ? " " : "", fehlt, bis > 0 ? "" : " ", text.slice(bis)].join("");
}

// ── WIDERSPRICHT DER TEXT DER ZEIT? ──────────────────────────────────────────

const ZIEL = String.raw`\bziel(?:zeit|marke|vorgabe)?\b`;
const GESCHAFFT = String.raw`\b(?:erreicht|geschafft|getroffen|geknackt|unterboten|erfuellt|gepackt)\b`;
const VERPASST = String.raw`\b(?:verpasst|verfehlt|gerissen)\b`;
const NAH = ".{0,50}";
const NEBEN = String.raw`(?:dein\w* |das |dem |der |die )?${ZIEL}`;
const GESCHAFFT_IM_SATZ = new RegExp(`${ZIEL}${NAH}${GESCHAFFT}|${GESCHAFFT}${NAH}${ZIEL}`);
const VERPASST_IM_SATZ = new RegExp(`${ZIEL}${NAH}${VERPASST}|${VERPASST}${NAH}${ZIEL}`);
const DRUNTER_IM_SATZ = new RegExp(String.raw`\b(?:unter|schneller als|vor) ${NEBEN}`);
const DRUEBER_IM_SATZ = new RegExp(String.raw`\b(?:ueber|langsamer als|hinter) ${NEBEN}`);
const VERNEINT = /\b(?:nicht|kein\w*|nie|fast|beinahe)\b/;
/** Eine Frage, etwas Gedachtes, ein Teil der Strecke oder ein anderes Ziel als die Zeit: davon handelt die Rechnung nicht. */
const NICHT_GEMEINT = new RegExp(
  [
    String.raw`\?\W*$`,
    String.raw`\b(?:wenn|falls|haett\w*|waer\w*|naechste\w*)\b`,
    String.raw`\b(?:km|kilometer) ?\d`,
    String.raw`\b(?:erste\w*|zweite\w*|dritte\w*|letzte\w*|jede\w*|haelfte\w*|abschnitt\w*|runden?|anfang\w*|start|schluss|unterwegs|zwischenzeit\w*|bis dahin|da|dort)\b`,
    String.raw`\b(?:puls\w*|einteil\w*|gleichmaessig\w*|konstant\w*|kontrolliert\w*)\b`,
  ].join("|"),
);
const VOM_TEMPO = /\b(?:tempo|pace|schnitt)\b|\/km/;
const TEILSAETZE = /[,;:](?=\s)|\s[–—-]\s|\s(?:und|aber|sondern|doch|obwohl)\s/;

/** Was ein Satz ueber das Zeitziel sagt. null, wenn er davon nicht oder nicht eindeutig spricht. */
function urteilIm(t: string): "geschafft" | "verpasst" | null {
  if (NICHT_GEMEINT.test(t)) return null;
  const urteile = t.replace(/\bnicht nur\b/g, "").split(TEILSAETZE).flatMap((teil): ("geschafft" | "verpasst")[] => {
    // «Dein Tempo lag unter dem Ziel» sagt nichts ueber die Zeit, «mit diesem Tempo hast du dein Ziel erreicht» schon.
    const vergleich = !VOM_TEMPO.test(t);
    const ja = GESCHAFFT_IM_SATZ.test(teil) || (vergleich && DRUNTER_IM_SATZ.test(teil));
    const nein = VERPASST_IM_SATZ.test(teil) || (vergleich && DRUEBER_IM_SATZ.test(teil));
    if (ja === nein) return [];
    if (ja) return [VERNEINT.test(teil) ? "verpasst" : "geschafft"];
    return VERNEINT.test(teil) ? [] : ["verpasst"];
  });
  return new Set(urteile).size === 1 ? urteile[0] : null;
}

/** «43 Sekunden über», «um 1 Minute 12 Sekunden verpasst»: nur eine Zahl, die am Ziel haengt. */
const ZAHL_AM_ZIEL =
  /(knapp |gut |rund |etwa |fast )?(?<![\d:.,])(?:(\d+) ?min\S* (?:und )?)?(\d{1,3}) ?s(?:ek\w*)? (?:zu )?(?:ueber|unter|hinter|vor|neben|langsam\w*|schnell\w*|verpasst|verfehlt|unterboten|drueber|drunter)\b/;

function andereZahl(t: string, sek: number): boolean {
  const m = ZAHL_AM_ZIEL.exec(t);
  return m != null && Math.abs(Number(m[2] ?? 0) * 60 + Number(m[3]) - Math.abs(sek)) > (m[1] ? 5 : 1);
}

/** Saetze, die zu dieser Zeit und diesem Ziel nicht passen: ein falsches Urteil, oder eine andere Zahl Sekunden. */
export function pruefeRennzeit(text: string, z: Rennzeit): Falschaussage[] {
  const a = zielAbstand(z);
  if (!a) return [];
  return saetzeMitStelle(text).flatMap(({ satz }): Falschaussage[] => {
    const s = satz.trim();
    const t = normalisiere(s.replace(/[*_]+/g, ""));
    const sagt = urteilIm(t);
    if (!sagt) return [];
    const passt = a.art === "drueber" ? sagt === "verpasst" : a.art !== "offen" && sagt === "geschafft";
    if (passt && !(z.genau && andereZahl(t, a.sek))) return [];
    return [{ art: "ziel", satz: s, hinweis: `Du schreibst «${kurzZitat(s)}», aber die Rechnung sagt: ${rennzeitFakt(z)}`, ersatz: rennzeitSatz(z) }];
  });
}
