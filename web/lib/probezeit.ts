// Probezeit — die EINE Quelle der Wahrheit fuer "Tag X von 14".
//
// ── WOHER DIE TAGE KOMMEN ──────────────────────────────────────────────────
//
// AUFTRAG-ONBOARDING.md, Abschnitt 5 (E5, D2a): alles kostenlos ab dem
// ABSCHLUSS der Einrichtung (setup_completed_at), nicht ab der Registrierung —
// wer die Einrichtung liegen laesst, verbraucht keine Probetage und kostet
// nichts. Bis zum 07.09.2026 wurde der Anker gesetzt, aber nirgends gelesen:
// "Tag 23", "abgelaufen", "Sync laeuft 14 Tage weiter" gab es nur als
// Entscheidung (D3a, D4a), nicht im Code.
//
// ── 14 STATT 30 TAGE (Entscheid Fynn, 04.11.2026) ──────────────────────────
//
// "ändere den testzeitraum auf 14tagen. überall. alle die jetzt bereits im
// testzeitraum sind, behalten ihre 30 tage". Dazu per Rueckfrage: die
// Vorwarnung kommt 3 Tage vor dem Ende statt 7 (sonst stuende der Countdown
// die ganze zweite Haelfte da), der Bonus einer Einladung bleibt 30 Tage
// (also 44 statt 14). Seit dem 28.11.2026 verlaengert eine Einladung die
// Probezeit gar nicht mehr: ihre 15 Tage kommen beim Abschluss des Abos
// (lib/empfehlungen.ts bonusTageBeimAbschluss, testphaseTage unten). Wer vorher
// mit Einladung kam, behaelt seine Bonustage hier.
//
// BESTANDSSCHUTZ AN DER REGISTRIERUNG, nicht an der Einrichtung: wer sich vor
// dem Stichtag registriert hat, behaelt 30 Tage samt Vorwarnung 7 Tage vorher.
// Das deckt die laufenden Probezeiten (am 04.11. drei Konten, zwei davon an
// Tag 18 und 24 — mit 14 Tagen waeren sie im selben Deploy abgelaufen) und
// das Konto, das den AGB mit 30 Tagen zugestimmt, die Einrichtung aber noch
// nicht abgeschlossen hat. Fuer jedes Konto, das es heute gibt, rechnet die
// Lage damit genau wie vorher; nur neue Konten bekommen 14 Tage.
//
// Welche Regel gilt, entscheidet nur `probezeitRegel`. Wer die Lage rechnet,
// gibt `registriertAm` (users.created_at) mit — der Typ verlangt es, damit
// kein Aufrufer ein Bestandskonto stillschweigend auf 14 Tage setzt.
//
// ── DER SCHALTER ───────────────────────────────────────────────────────────
//
// Alles, was WIRKT (Sperren, Sync-Ende, Hinweis auf dem Dashboard), haengt an
// COACH_PROBEZEIT_AKTIV=1 — standardmaessig AUS. Solange es keine
// Bezahlschranke gibt (Stripe, /abo, Abo-Zustand in der Datenbank), darf nichts
// scharf werden: die Bestandskonten haben setup_completed_at = Anmeldedatum und
// waeren laengst "abgelaufen". Die LAGE selbst (probezeitLage) rechnet
// unabhaengig vom Schalter, damit /admin sie schon heute zeigen kann.
//
// Bewusst eine Umgebungsvariable und kein /admin-Schalter: das Scharfschalten
// ist ein Deploy-Ereignis, das mit dem Abo-Zustand zusammen kommen muss — ein
// Klick auf einer Seite waere zu leicht versehentlich.
//
// ── FREISCHALTUNG (Entscheid des Betreibers, 07.09.2026) ───────────────────
//
// Konten, die vom Abo-Modell ausgenommen sind: dauerhaft (Betreiber, Familie)
// oder bis zu einem Datum (ein Tester bekommt 60 Tage). Zwei Spalten auf
// athlete_profiles: probezeit_frei_dauerhaft und probezeit_frei_bis. Eine
// Freischaltung ist fuer die Gates dasselbe wie ein aktives Abo — nichts ruht,
// kein Hinweis. Laeuft sie ab, gilt wieder die normale Lage aus dem Anker.
// Neue Konten bekommen KEINE Freischaltung, ausser der Betreiber sagt es.
//
// ── DAS ABO (Infrastruktur Phase 5, seit 08.09.2026) ───────────────────────
//
// Der Abo-Zustand kommt aus Stripe (lib/abo.ts, lib/stripeWebhook.ts) und
// liegt als Kopie auf athlete_profiles. Ein Konto mit gueltigem Abo hat keine
// Probezeit-Lage mehr — es ist Status "abo", fuer die Gates dasselbe wie eine
// Freischaltung. Gueltig heisst aboAktiv(): Status active/trialing bis zum
// Periodenende plus Kulanz, past_due bis zur Zahlungsverzugs-Frist.

import { shiftIsoDate, todayIsoIn, zonenTeile } from "./time";
import { aboAktiv, aboLage, aboPausiert, datumText, LEERES_ABO, type AboLage, type AboZustand } from "./abo";
import { publicAppUrl } from "./appUrl";
import { datumLang } from "./freischaltung";

/**
 * D2a/E5: Laenge der Probezeit in Kalendertagen (Tag 1 = Abschluss der
 * Einrichtung) — fuer jedes Konto ab dem Stichtag. Die Website liest diese
 * Zeile per Regex (site/lib/zahlen.ts): die Zahl bleibt ein Literal.
 */
export const PROBEZEIT_TAGE = 14;
/** D4a: so viele Tage vor dem Ende zeigt das Dashboard die Restlaufzeit, und die Vorwarnung geht raus. */
export const HINWEIS_TAGE_VORHER = 3;
/** Bestandsschutz: so lange dauert die Probezeit fuer jedes Konto, das vor dem Stichtag registriert wurde. */
export const BESTAND_PROBEZEIT_TAGE = 30;
/** Bestandsschutz: die Vorwarnung wie bisher, ab Tag 23 von 30 ("noch 7 Tage"). */
export const BESTAND_HINWEIS_TAGE_VORHER = 7;
/**
 * Ab diesem Moment (Mitternacht in Zuerich) registrierte Konten haben 14 Tage.
 * Bewusst NACH dem Deploy, der Website und AGB auf 14 Tage stellt: wer sich
 * dazwischen registriert, bekommt mehr als versprochen, nie weniger.
 */
export const PROBEZEIT_STICHTAG = new Date("2026-11-05T00:00:00+01:00");
/** D3a: so lange laeuft der Sync nach dem Ende weiter — ein spaeter Abschluss hat dann keine Luecke. */
export const SYNC_NACHLAUF_TAGE = 14;
/**
 * Ab diesem Tag der Probezeit steht ueber jeder Seite der App ein schmaler
 * Balken: wie viele Tage noch, bis wann, und ein Knopf zum Abo (27.11.2026,
 * Fynn: „mach ab tag 5 noch einen kleinen erinnerungsbalken mit einem button
 * zum das abo abzuschliessen und einem countdown mit tagen bis wann das
 * probeabo gültig ist“).
 *
 * Bewusst die TAGESNUMMER, nicht die Restzeit wie bei der Vorwarnung
 * (HINWEIS_TAGE_VORHER): der Balken ist keine Warnung, er sagt nur, wie lange
 * es noch geht. Die ersten vier Tage gehoeren dem Ausprobieren; danach sieht
 * ihn jeder, auch wer mit einer Einladung 44 Tage hat.
 */
export const ERINNERUNG_AB_TAG = 5;
/**
 * Eine befristete Freischaltung kuendigt sich so viele Tage vorher an. Sie ist
 * ein Geschenk des Betreibers (Tester: 60 Tage), keine Probezeit — die
 * kuerzere Vorwarnung vom 04.11.2026 gilt fuer sie nicht.
 */
export const FREISCHALTUNG_HINWEIS_TAGE = 7;

export type ProbezeitRegel = {
  /** Grundlaenge ohne Empfehlungsbonus. */
  tage: number;
  /** Die Vorwarnung kommt, sobald hoechstens so viele Tage nach heute bleiben. */
  hinweisTage: number;
  /** Vor dem Stichtag registriert — es gelten die alten 30 Tage. */
  bestand: boolean;
};

/**
 * Welche Probezeit fuer ein Konto gilt — die EINE Stelle, die das entscheidet.
 *
 * Massgebend ist die Registrierung. Fehlt sie (ein Aufrufer ohne Konto-Zeile,
 * ein Test), zaehlt die Einrichtung: sie kommt immer danach, wer sie vor dem
 * Stichtag abgeschlossen hat, war also auch vorher registriert. Kennt keine der
 * beiden Angaben einen Zeitpunkt, gilt die neue Regel.
 */
export function probezeitRegel(p: { registriertAm?: Date | string | null; setupCompletedAt?: Date | string | null }): ProbezeitRegel {
  const bezug = alsDatum(p.registriertAm) ?? alsDatum(p.setupCompletedAt);
  const vorher = bezug != null && bezug.getTime() < PROBEZEIT_STICHTAG.getTime();
  return vorher
    ? { tage: BESTAND_PROBEZEIT_TAGE, hinweisTage: BESTAND_HINWEIS_TAGE_VORHER, bestand: true }
    : { tage: PROBEZEIT_TAGE, hinweisTage: HINWEIS_TAGE_VORHER, bestand: false };
}

/**
 * Die ganze Probezeit eines Kontos in Tagen, mit Empfehlungsbonus — fuer Texte
 * wie "30 Tage Probezeit ohne Karte" auf /abo, die auch ohne laufende
 * Probezeit stehen. Ein unsinniger Bonus verkuerzt sie nie.
 */
export function probezeitTageFuer(p: ProbezeitAnker): number {
  const bonus = Number(p.bonusTage);
  return probezeitRegel(p).tage + (Number.isFinite(bonus) ? Math.max(0, Math.trunc(bonus)) : 0);
}

/**
 * Die Tage der Stripe-Testphase beim Abschluss eines Abos — die EINE Rechnung
 * fuer lib/aboActions.ts und die Tests.
 *
 * Die Resttage der laufenden Probezeit werden angerechnet (seit 09.09.2026):
 * verbleibend + 1, weil "verbleibend" die Tage NACH heute zaehlt und der
 * heutige noch frei ist; am letzten Probetag genau 1, Stripes Untergrenze.
 * Eine Freischaltung ist ein Geschenk des Betreibers und kein Guthaben.
 *
 * Dazu die Tage einer Einladung, seit dem 28.11.2026 erst beim Abschluss
 * (Fynn: „die andere person soll die 15 tage erst bekommen wenn sie ein abo
 * abgeschlossen hat nicht schon vorher“): wer an Tag 10 von 14 mit Einladung
 * abschliesst, zahlt in 5 + 15 = 20 Tagen; nach der Probezeit sind es die 15
 * allein. Ob es sie gibt, sagt bonusTageBeimAbschluss (lib/empfehlungen.ts).
 */
export function testphaseTage(lage: ProbezeitLage | null, bonusBeimAbschluss = 0): number {
  const rest = lage?.status === "laeuft" ? lage.verbleibend + 1 : 0;
  const bonus = Number.isFinite(bonusBeimAbschluss) ? Math.max(0, Math.trunc(bonusBeimAbschluss)) : 0;
  return rest + bonus;
}

export type ProbezeitLage =
  /** setup_completed_at ist leer — die Einrichtung ist nicht abgeschlossen, es laufen keine Probetage. */
  | { status: "keine-einrichtung" }
  /** Abo aktiv — die Probezeit ist ohne Bedeutung. `abo` traegt die Lage fuer Anzeige und Admin. */
  | { status: "abo"; abo: AboLage }
  /**
   * Abo pausiert (lib/aboPause.ts): der Coach ruht wie nach der Probezeit,
   * der Sync laeuft weiter. `bis` ist der Tag, an dem der Coach zurueck ist.
   */
  | { status: "pausiert"; abo: AboLage; bis: string }
  /** Vom Abo-Modell ausgenommen: dauerhaft (bis = null) oder bis zu einem Tag. */
  | {
      status: "freigeschaltet";
      /** Letzter freigeschalteter Tag (ISO) — null heisst dauerhaft. */
      bis: string | null;
      /** Tage NACH heute bis zum Ende; null bei dauerhaft. */
      verbleibend: number | null;
      /** Das Ende steht kurz bevor — Hinweis wie bei D4a. */
      hinweis: boolean;
    }
  | {
      status: "laeuft";
      /** 1-basiert, in der Zeitzone des Athleten. */
      tag: number;
      /** Tage NACH heute bis zum Ende: bei 7 verbleibenden sind es 7, am letzten Tag 0. */
      verbleibend: number;
      /** Letzter Tag der Probezeit (ISO). */
      endetAm: string;
      /** D4a: Restlaufzeit anzeigen? */
      hinweis: boolean;
      /** Gesamtlaenge inkl. Empfehlungsbonus — "Tag 12 von 44". */
      laenge: number;
    }
  | {
      status: "abgelaufen";
      tag: number;
      /** Wie viele Tage seit dem Ende (1 = erster Tag danach). */
      seitTagen: number;
      endetAm: string;
      /** Letzter Tag, an dem der Sync noch laeuft (D3a). */
      syncBis: string;
      syncLaeuft: boolean;
      /** Gesamtlaenge inkl. Empfehlungsbonus. */
      laenge: number;
    };

/**
 * Der Schalter. Gelesen bei jedem Aufruf, damit Tests ihn umlegen koennen —
 * ohne uebergebene Umgebung als woertliches process.env.COACH_PROBEZEIT_AKTIV,
 * damit tests/umgebung.test.mjs die Variable der /admin-Liste zuordnen kann.
 */
export function probezeitAktiv(env?: NodeJS.ProcessEnv): boolean {
  const wert = env ? env.COACH_PROBEZEIT_AKTIV : process.env.COACH_PROBEZEIT_AKTIV;
  return wert === "1";
}

function tageZwischen(vonIso: string, bisIso: string): number {
  const [y1, m1, d1] = vonIso.split("-").map(Number);
  const [y2, m2, d2] = bisIso.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

function alsDatum(wert: Date | string | null | undefined): Date | null {
  if (wert == null) return null;
  const d = wert instanceof Date ? wert : new Date(wert);
  return Number.isFinite(d.getTime()) ? d : null;
}

export type ProbezeitAnker = {
  setupCompletedAt: Date | string | null | undefined;
  /**
   * users.created_at — entscheidet ueber den Bestandsschutz (probezeitRegel).
   * Pflicht im Typ, damit jeder Aufrufer daran denkt; null nur, wo das Konto
   * wirklich unbekannt ist (dann zaehlt allein die Einrichtung).
   */
  registriertAm: Date | string | null | undefined;
  /** Zeitzone des Athleten — Tag 1 beginnt an SEINEM Kalendertag, nicht in UTC. */
  timezone?: string | null;
  /** Freischaltung bis zu diesem Tag (einschliesslich); null = keine befristete Freischaltung. */
  freiBis?: Date | string | null;
  /** Dauerhaft vom Abo-Modell ausgenommen. */
  freiDauerhaft?: boolean | null;
  /** Der Abo-Zustand aus Stripe (Kopie in athlete_profiles). */
  abo?: AboZustand | null;
  /**
   * Zusaetzliche Probetage aus einem Aktionscode (lib/aktionscodes.ts) oder
   * aus einer Empfehlung von vor dem 28.11.2026 — seither kommen deren Tage
   * erst beim Abschluss des Abos (testphaseTage).
   *
   * Sie verlaengern die Probezeit, statt eine zweite Weiche zu oeffnen: aus
   * "Tag 12 von 14" wird "Tag 12 von 30". Bewusst NICHT ueber freiBis — eine
   * Freischaltung heisst "vom Abo-Modell ausgenommen", ein Bonus heisst "die
   * Probezeit dauert laenger", und der Unterschied ist im Text sichtbar.
   */
  bonusTage?: number | null;
};

/**
 * Die Lage — reine Funktion, ohne Datenbank, ohne Schalter.
 *
 * `heute` als ISO-Tag in der Zeitzone des Athleten; fehlt es, gilt sein
 * heutiger Tag. Die Rechnung laeuft ueber Kalendertage (Date.UTC-Arithmetik
 * auf ISO-Daten), damit die Zeitumstellung keinen Tag verschluckt.
 *
 * Reihenfolge: Abo, dann Freischaltung, dann die Probezeit aus dem Anker. Eine
 * ABGELAUFENE befristete Freischaltung zaehlt nicht mehr — dann gilt wieder,
 * was der Anker sagt (bei einem Bestandskonto: abgelaufen).
 *
 * `aboAktiv` ueberstimmt die Regel aus `abo` (Tests, Sonderfaelle); fehlt es,
 * entscheidet aboAktiv(abo) zum Zeitpunkt `jetzt`.
 */
export function probezeitLage(
  p: ProbezeitAnker & { heute?: string; aboAktiv?: boolean; jetzt?: Date },
): ProbezeitLage {
  const jetzt = p.jetzt ?? new Date();
  // Die Pause zuerst: waehrenddessen steht das Abo bei Stripe in einer
  // Testphase, aboAktiv() saehe es also als laufend — der Coach soll aber ruhen.
  if (aboPausiert(p.abo, jetzt)) {
    const abo = aboLage(p.abo ?? LEERES_ABO, { jetzt, timezone: p.timezone });
    if (abo.pause) return { status: "pausiert", abo, bis: abo.pause.bis };
  }
  const aktiv = p.aboAktiv ?? aboAktiv(p.abo, jetzt);
  if (aktiv) return { status: "abo", abo: aboLage(p.abo ?? LEERES_ABO, { jetzt, timezone: p.timezone }) };
  const heute = p.heute ?? todayIsoIn(p.timezone);

  if (p.freiDauerhaft) return { status: "freigeschaltet", bis: null, verbleibend: null, hinweis: false };
  const freiBis = alsDatum(p.freiBis);
  if (freiBis) {
    const bisIso = zonenTeile(freiBis, p.timezone).iso;
    if (heute <= bisIso) {
      const verbleibend = tageZwischen(heute, bisIso);
      return { status: "freigeschaltet", bis: bisIso, verbleibend, hinweis: verbleibend <= FREISCHALTUNG_HINWEIS_TAGE };
    }
  }

  const anker = alsDatum(p.setupCompletedAt);
  if (!anker) return { status: "keine-einrichtung" };

  const start = zonenTeile(anker, p.timezone).iso;
  // Tag 1 ist der Kalendertag des Abschlusses. Ein Abschluss "in der Zukunft"
  // (Uhr-Schiefstand) zaehlt als Tag 1, nicht als Tag 0.
  const tag = Math.max(1, tageZwischen(start, heute) + 1);
  // 14 Tage, oder 30 fuer ein Konto von vor dem Stichtag (probezeitRegel). Der
  // Empfehlungsbonus verlaengert dieselbe Probezeit — aus "von 14" wird
  // "von 44". Ein negativer oder unsinniger Wert kann sie nie verkuerzen.
  const regel = probezeitRegel(p);
  const laenge = probezeitTageFuer(p);
  const endetAm = shiftIsoDate(start, laenge - 1);

  if (tag <= laenge) {
    const verbleibend = laenge - tag;
    // Der Hinweis haengt an der RESTZEIT, nicht an der Tagesnummer: sonst
    // saehe ein Konto mit 44 Tagen die Warnung schon an Tag 11, also 33 Tage
    // vor dem Ende.
    return { status: "laeuft", tag, verbleibend, endetAm, hinweis: verbleibend <= regel.hinweisTage, laenge };
  }
  // D3a zaehlt ab dem LETZTEN FREIEN Tag. Nach einer abgelaufenen Freischaltung
  // ist das ihr Ende, nicht das der Probezeit: bis zum 09.11.2026 ruhte der Sync
  // dann sofort, waehrend die Schluss-Mail (lib/probezeitMail.ts, derselbe
  // spaetere der beiden Tage) noch 14 Tage Sync versprach.
  const freiIso = freiBis ? zonenTeile(freiBis, p.timezone).iso : null;
  // Ebenso nach einem beendeten Abo: sein letzter bezahlter Tag (16.11.2026).
  // Ohne ihn stand bei jemandem, der ein Jahr bezahlt hat, das Ende seiner
  // Probezeit von damals da: der Sync ruhte am Tag nach dem Abo-Ende, und die
  // Sichtgrenze (sichtBis) haette das ganze bezahlte Jahr verborgen.
  const aboBis = beendetesAboBis(p.abo, p.timezone, heute);
  const letzterFreierTag = [freiIso, aboBis].reduce<string>((spaetester, tag) => (tag && tag > spaetester ? tag : spaetester), endetAm);
  const syncBis = shiftIsoDate(letzterFreierTag, SYNC_NACHLAUF_TAGE);
  return {
    status: "abgelaufen",
    tag,
    seitTagen: tag - laenge,
    endetAm,
    syncBis,
    syncLaeuft: heute <= syncBis,
    laenge,
  };
}

/**
 * Der letzte bezahlte Tag eines Abos, das nicht mehr laeuft (ISO, in der Zone
 * des Athleten). Ein Abo, das nie bezahlt wurde (incomplete), zaehlt nicht;
 * ein Ende in der Zukunft (sofort beendet) zaehlt als heute.
 */
function beendetesAboBis(abo: AboZustand | null | undefined, timezone: string | null | undefined, heute: string): string | null {
  if (!abo?.status || abo.status === "incomplete" || abo.status === "incomplete_expired") return null;
  const bis = alsDatum(abo.bis);
  if (!bis) return null;
  const iso = zonenTeile(bis, timezone).iso;
  return iso > heute ? heute : iso;
}

/**
 * D3a: Modellaufrufe ruhen — aber nur mit umgelegtem Schalter. Auch in einer
 * Abo-Pause (lib/aboPause.ts): dort hat der Athlet es selbst so gewaehlt.
 */
export function modellRuht(lage: ProbezeitLage, env: NodeJS.ProcessEnv = process.env): boolean {
  return probezeitAktiv(env) && (lage.status === "abgelaufen" || lage.status === "pausiert");
}

/**
 * D3a: der Sync ruht erst SYNC_NACHLAUF_TAGE nach dem Ende — und nur mit Schalter.
 * In einer Abo-Pause nie: der Athlet kommt zurueck, und dann sollen die Daten
 * vom Winter da sein (Entscheid Fynn, 03.11.2026: "synchronisiert wird es noch").
 */
export function syncRuht(lage: ProbezeitLage, env: NodeJS.ProcessEnv = process.env): boolean {
  return probezeitAktiv(env) && lage.status === "abgelaufen" && !lage.syncLaeuft;
}

/**
 * Bis zu welchem Tag die App synchronisierte Daten zeigt — null heisst: alles
 * (16.11.2026, Fynn: „mit dem mcp soll lediglich die verbindung gehen, sonst
 * nichts, also kein analyse etc. pp“).
 *
 * Ruht der Sync, zeigt die App den Stand bis zu seinem letzten Tag. Was danach
 * noch ankommt (ein Abo fuer KI-Apps haelt den Sync am Leben, Apple Health
 * und Strava liefern von selbst, die Knoepfe auf /verbindungen), liegt in der
 * Datenbank und geht an die KI-App, aber nicht in Dashboard, Analyse, Plan
 * und Ernaehrung. So schaltet das kleine Abo in der App nichts frei, und wer
 * ganz ohne Abo ist, sieht nicht mehr als es: die AGB („Probezeit“)
 * versprechen 14 Tage Sync, danach den Stand bis dahin. Mit einem Abo oder
 * einer Freischaltung faellt die Grenze, und alles steht da.
 *
 * Angewendet nur ueber lib/sichtgrenze.ts (ladeSicht) und die SichtOpts der
 * Lader in lib/repo.ts; ein Waechter (tests/sichtgrenze.test.mjs) haelt jede
 * Seite daran.
 */
export function sichtBis(lage: ProbezeitLage | null, env: NodeJS.ProcessEnv = process.env): string | null {
  if (!lage || lage.status !== "abgelaufen") return null;
  return syncRuht(lage, env) ? lage.syncBis : null;
}

/** D4a: der Hinweis auf dem Dashboard — nur mit Schalter, sonst saehen die Bestandskonten "abgelaufen". */
export function hinweisAnzeigen(lage: ProbezeitLage, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!probezeitAktiv(env)) return false;
  // Eine Pause steht immer da: der Athlet soll sehen, warum der Coach schweigt
  // und wie er zurueckkommt.
  if (lage.status === "pausiert") return true;
  // Beim Abo gibt es genau einen Grund fuer einen Hinweis: eine offene Zahlung.
  // Der Athlet soll vom Verzug erfahren, BEVOR der Zugang ausläuft — nicht danach.
  if (lage.status === "abo") return lage.abo.verzug;
  if (lage.status === "freigeschaltet") return lage.hinweis;
  return (lage.status === "laeuft" && lage.hinweis) || lage.status === "abgelaufen";
}

export type ErinnerungsBalken = {
  /** Tage NACH heute bis zum Ende, wie in der Lage: am letzten Tag 0. */
  verbleibend: number;
  /** Letzter Tag der Probezeit (ISO). */
  endetAm: string;
  /** Die Vorwarnung ist faellig (Lage `hinweis`): der Balken sagt, was danach passiert. */
  dringend: boolean;
};

/**
 * Der Erinnerungsbalken ueber jeder Seite (ERINNERUNG_AB_TAG) — oder null.
 *
 * Nur mit Schalter, wie jeder Hinweis hier: ohne ihn saehen die Bestandskonten
 * Tage, die nichts bedeuten. Nur in der LAUFENDEN Probezeit: ein Abo, eine
 * Pause, eine Freischaltung und das Ende haben ihre eigenen Saetze auf dem
 * Dashboard (hinweisAnzeigen). Wo der Balken steht, laesst das Dashboard
 * seinen Hinweis zur laufenden Probezeit weg — dieselbe Restzeit zweimal
 * untereinander waere Laerm.
 */
export function erinnerungsBalken(lage: ProbezeitLage | null, env: NodeJS.ProcessEnv = process.env): ErinnerungsBalken | null {
  if (!lage || !probezeitAktiv(env)) return null;
  if (lage.status !== "laeuft" || lage.tag < ERINNERUNG_AB_TAG) return null;
  return { verbleibend: lage.verbleibend, endetAm: lage.endetAm, dringend: lage.hinweis };
}

export type ErinnerungsTexte = {
  /** Der Countdown: "9 Tage", "1 Tag", am letzten Tag "Heute". */
  zaehler: string;
  /** Der Satz neben dem Zaehler — kurz fuers Handy, lang ab mittlerer Breite. */
  kurz: string;
  lang: string;
  /** Der zweite Satz, nur auf breiten Bildschirmen: was ein Abschluss jetzt bringt oder was danach passiert. */
  zusatz: string;
  /** Alles als ein Satz — fuer Screenreader, die den Zaehler sonst ohne "noch" lesen. */
  vorgelesen: string;
};

/**
 * Die Worte im Balken. "Probezeit bis Samstag, 6. Dezember 2026": derselbe
 * Kalendertag wie `endetAm`, gebaut wie in der Freischaltung (datumLang), damit
 * Server und Browser dieselbe Zeichenkette sehen.
 *
 * Der Zusatz vor der Vorwarnung stimmt nur, weil lib/aboActions.ts die
 * restlichen Tage als Testphase an Stripe gibt (AGB Abschnitt 5) — wer frueh
 * abschliesst, verliert nichts.
 */
export function erinnerungsTexte(b: ErinnerungsBalken): ErinnerungsTexte {
  const lang = datumLang(b.endetAm);
  // "Samstag, 6. Dezember 2026" -> "6. Dezember": aufs Handy passt nur das, und
  // mit geschuetztem Leerzeichen, sonst bricht die Zeile zwischen "6." und "Dezember".
  const kurz = lang
    .replace(/^[^,]+,\s*/, "")
    .replace(/\s+\d{4}$/, "")
    .replace(/\.\s+/, ".\u00a0");
  const zusatz = b.dringend
    ? `${b.verbleibend === 0 ? "Ab morgen" : "Danach"} pausiert der Coach, bis ein Abo läuft.`
    : "Schliesst du vorher ab, zählen die restlichen Tage trotzdem.";
  if (b.verbleibend === 0) {
    return { zaehler: "Heute", kurz: "letzter Tag deiner Probezeit", lang: "letzter Tag deiner Probezeit", zusatz, vorgelesen: `Heute ist der letzte Tag deiner Probezeit. ${zusatz}` };
  }
  return {
    zaehler: tagText(b.verbleibend),
    kurz: `Probezeit bis ${kurz}`,
    lang: `Probezeit bis ${lang}`,
    zusatz,
    vorgelesen: `Noch ${tagText(b.verbleibend)} Probezeit, bis ${lang}. ${zusatz}`,
  };
}

/**
 * Der Satz, den ein Athlet liest, wenn der Coach wegen der Probezeit schweigt.
 * Einmal formuliert — er landet als Coach-Antwort im Verlauf (Chat) und im
 * Log (proaktiv). Der Weg zum Abo steht dabei: in der App unter „Abo“ (/abo)
 * — auch per Telegram gelesen muss der Satz sagen, wo es weitergeht.
 */
// Die Adresse aus APP_URL, nicht fest "sniixx.com": nach dem Wechsel liegt
// dort die Website, das Abo auf app.sniixx.com (lib/wechsel.ts). Nur auf dem
// Server gelesen (lib/budget.ts), dort ist APP_URL gesetzt.
//
// Die Zahl kommt aus der Lage des Kontos (`laenge`): seit dem 04.11.2026 sind
// es 14 Tage, fuer den Bestand 30, mit Einladung mehr. Bis dahin stand hier
// fest "30", auch bei einem Konto mit 60 Tagen.
export function probezeitSperrtext(laenge: number | null): string {
  return `${laenge ? `Deine ${laenge} Tage Probezeit sind vorbei` : "Deine Probezeit ist vorbei"}. Dein Plan, deine Daten und die Auswertungen bleiben lesbar — der Coach pausiert, bis ein Abo aktiv ist. Abschliessen kannst du es in der App unter „Abo“ (${new URL(publicAppUrl()).host}/abo).`;
}

/** "7 Tage" — Nominativ (noch 7 Tage). */
function tagText(n: number): string {
  return `${n} ${n === 1 ? "Tag" : "Tage"}`;
}
/** "7 Tagen" — Dativ (in 7 Tagen, seit 7 Tagen). */
function tagenText(n: number): string {
  return `${n} ${n === 1 ? "Tag" : "Tagen"}`;
}

/** Text fuer den Dashboard-Hinweis (D4a) und die Admin-Zeile. */
export function probezeitText(lage: ProbezeitLage, opts: { syncFuerKiApps?: boolean } = {}): string {
  switch (lage.status) {
    case "keine-einrichtung":
      return "Probezeit nicht gestartet — die Einrichtung ist nicht abgeschlossen.";
    case "abo":
    case "pausiert":
      return lage.abo.text;
    case "freigeschaltet":
      if (lage.bis == null) return "Freigeschaltet — dauerhaft, ohne Probezeit und ohne Abo.";
      return lage.hinweis
        ? `Dein Gratiszugang endet ${lage.verbleibend === 0 ? "heute" : `in ${tagenText(lage.verbleibend ?? 0)}`} (${lage.bis}) — danach pausiert der Coach, bis ein Abo aktiv ist.`
        : `Freigeschaltet bis ${lage.bis} (noch ${tagText(lage.verbleibend ?? 0)}).`;
    case "laeuft":
      return lage.verbleibend === 0
        ? `Heute ist der letzte Tag deiner Probezeit (Tag ${lage.tag} von ${lage.laenge}).`
        : `Noch ${tagText(lage.verbleibend)} Probezeit (Tag ${lage.tag} von ${lage.laenge}).`;
    case "abgelaufen": {
      const kopf = `Probezeit seit ${tagenText(lage.seitTagen)} abgelaufen — der Coach pausiert`;
      if (lage.syncLaeuft) return `${kopf}, der Sync läuft noch bis ${datumText(lage.syncBis)}.`;
      // Was die App danach zeigt, sagt sichtBis: den Stand bis syncBis.
      return opts.syncFuerKiApps
        ? `${kopf}. Neue Daten gehen nur noch an deine KI-App, hier siehst du den Stand bis ${datumText(lage.syncBis)}.`
        : `${kopf}, der Sync ruht. Hier siehst du den Stand bis ${datumText(lage.syncBis)}.`;
    }
  }
}

// ── Die Anbindung an die Datenbank ─────────────────────────────────────────
//
// Zwischengespeichert (60 s): die Frage kommt bei JEDER Chat-Nachricht und
// jedem proaktiven Lauf. Gespeichert wird der ANKER (vier Profilspalten), nicht
// die Entscheidung — der Schalter wird jedes Mal frisch gelesen, und der Tag
// kippt nur einmal am Tag. Zustand ausserhalb der Datenbank ist hier
// begruendet: er verfaellt nach einer Minute und kann hoechstens einen
// Sperr-Beginn um eine Minute verzoegern.
//
// MIT SCHALTER AUS KOSTET DAS NICHTS: dann wird die Datenbank gar nicht erst
// gefragt. Genau das ist der Sinn des Standardwerts — kein einziger Aufruf
// mehr, solange die Bezahlschranke nicht existiert.

type GespeicherterAnker = {
  setupCompletedAt: Date | null;
  registriertAm: Date | null;
  timezone: string | null;
  freiBis: Date | null;
  freiDauerhaft: boolean;
  abo: AboZustand;
  bonusTage: number;
};

// Zustand ausserhalb der Datenbank, begruendet (siehe oben): 60 Sekunden je
// Invocation, verfaellt von selbst, verzoegert hoechstens einen Sperr-Beginn.
const ankerCache = new Map<string, { wert: GespeicherterAnker | null; bis: number }>();
const ANKER_CACHE_MS = 60_000;

export async function probezeitFuer(userId: string, env: NodeJS.ProcessEnv = process.env): Promise<ProbezeitLage | null> {
  if (!probezeitAktiv(env)) return null;
  const jetzt = Date.now();
  const c = ankerCache.get(userId);
  let anker = c && c.bis > jetzt ? c.wert : undefined;
  if (anker === undefined) {
    try {
      const { leseProbezeitAnker } = await import("./repo");
      anker = await leseProbezeitAnker(userId);
    } catch (err) {
      // Im Zweifel NICHT sperren: ein Datenbankproblem darf den Coach nicht
      // stillschweigend abschalten — dieselbe Regel wie beim Budget.
      console.error("[Probezeit] Anker nicht lesbar, keine Sperre:", err);
      return null;
    }
    ankerCache.set(userId, { wert: anker, bis: jetzt + ANKER_CACHE_MS });
  }
  if (!anker) return null;
  return probezeitLage(anker);
}

/**
 * Der Erinnerungsbalken fuer dieses Konto — gefragt vom Layout bei jedem
 * Seitenaufbau. Ohne Schalter keine Abfrage (probezeitFuer), sonst eine aus
 * dem Zwischenspeicher oben. Wirft nie: im Zweifel steht kein Balken da.
 */
export async function erinnerungsBalkenFuer(userId: string, env: NodeJS.ProcessEnv = process.env): Promise<ErinnerungsBalken | null> {
  try {
    return erinnerungsBalken(await probezeitFuer(userId, env), env);
  } catch (err) {
    console.error("[Probezeit] Erinnerungsbalken nicht bestimmbar:", err);
    return null;
  }
}

/** Nur fuer Tests: den Zwischenspeicher leeren. */
export function probezeitCacheLeeren(): void {
  ankerCache.clear();
}

/** Sperrt die Probezeit gerade Modellaufrufe fuer diesen Athleten? null = nein. */
export async function probezeitSperre(userId: string, env: NodeJS.ProcessEnv = process.env): Promise<ProbezeitLage | null> {
  const lage = await probezeitFuer(userId, env);
  return lage && modellRuht(lage, env) ? lage : null;
}

/**
 * Ruht der Coach (Probezeit vorbei oder Abo pausiert, mit Schalter)? Dann legt
 * Sniixx nichts von selbst auf Uhr, Fern-Ziele und Kalender — weder der
 * proaktive Lauf noch eine Planaenderung (16.11.2026). Ist der Anker nicht
 * lesbar, ruht nichts: im Zweifel nicht sperren, wie ueberall hier.
 */
export async function coachRuhtFuer(userId: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const lage = await probezeitFuer(userId, env);
  return lage != null && modellRuht(lage, env);
}

/** Ruht der Hintergrund-Sync fuer diesen Athleten (D3a, 14 Tage nach dem Ende)? */
export async function syncRuhtFuer(userId: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  return syncRuhtBei(userId, await probezeitFuer(userId, env), env);
}

/**
 * Wie `syncRuhtFuer`, mit einer schon gelesenen Lage (die Quellen-Meldung liest
 * sie ohnehin). Wer fragt, ob der Sync eines Athleten ruht, fragt eine der
 * beiden: `syncRuht` allein kennt Sniixx in KI-Apps nicht. So schwieg die
 * Meldung ueber eine ausgefallene Quelle bei einem Abo fuer KI-Apps, obwohl der
 * Sync weiterlief (gefunden am 17.11.2026 beim Einmischen von main).
 */
export async function syncRuhtBei(userId: string, lage: ProbezeitLage | null, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  if (lage == null || !syncRuht(lage, env)) return false;
  // Sniixx in KI-Apps (Abo oder Probezeit dafuer) braucht frische Daten, auch
  // wenn der Coach pausiert. Dynamisch geladen: lib/mcp/zugang.ts liest dieses Modul.
  const { mcpHaeltSyncWach } = await import("./mcp/zugang");
  return !(await mcpHaeltSyncWach(userId, env));
}
