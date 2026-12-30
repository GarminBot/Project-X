// Die ersten vierzehn Tage eines neuen Kontos: kennenlernen, nicht urteilen (Phase 3, 26.12.2026).
//
// ── WAS IN DIESER ZEIT GILT ─────────────────────────────────────────────────
//   - Der Umfang beginnt dort, wo er steht, und steigt nicht ueber R-128 (lib/aufnahme.ts startUmfang,
//     gerechnet in lib/planPruefKontext.ts).
//   - Kein Urteil ueber Form und Oekonomie: die gerechneten Bloecke gehen gar nicht erst in den Kontext
//     (lib/coach.ts), und der fertige Text wird geprueft (lib/engines/formUrteil.ts). Ein Trend ueber
//     zwei Wochen misst vor allem, dass jemand neu angefangen hat.
//   - In der zweiten Woche ein Test je Zielsportart, ohne Zielvorgabe (R-92). Der Code setzt ihn, wo der
//     Plan Platz hat; er kommt nicht bei einer Beschwerde, einer Krankheit oder nahe an einem Wettkampf
//     und auch nicht, wenn schon einer da ist.
//   - Danach eine Zusammenfassung: Standort, Abstand zum Ziel, Stufen, die naechsten vier Wochen. Jede
//     Zahl darin ist gerechnet.
// Der Langzeitwert (R-129) braucht nichts von hier: er verlangt vier Wochen Werte und ein Fenster davor.
//
// Ein Einsteiger faehrt keinen Test bis zum Anschlag: fuer ihn sieht das Dokument eine feste Strecke im
// lockeren Bereich vor (3.2). Seine Testrunde ist darum eine lockere Einheit und setzt keine Schwelle.
//
// Rein, ohne Datenbank. Das Laden und Schreiben macht lib/kalibrierungPflege.ts.

import type { AufnahmeEintrag, PerformanceSettings, WatchSport } from "@/db/schema";
import { istNeuesKonto, zielSportarten, type AufnahmeProfil } from "./aufnahme";
import { einheitPasst } from "./festeRegelnPruefung";
import { sportFamilie } from "./sportFamilie";
import { STARTWERTE } from "./startwerte";
import { istLeistungstest, OHNE_ZIEL_SATZ, testProtokoll } from "./testOhneZiel";
import { shiftIsoDate, zurichDayKey } from "./time";
import type { Leiterteile } from "./zielleiter";

const K = STARTWERTE.kalibrierung;
export type TestSport = "lauf" | "rad";

export type KalibrierLage = {
  /** Tag der Einrichtung = 1. */
  tag: number;
  laeuft: boolean;
  /** Der letzte Tag der Kalibrierphase. */
  bis: string;
  testVon: string;
  testBis: string;
};

const tageZwischen = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const kurz = (iso: string): string => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Wo in der Kalibrierphase steht dieses Konto? null fuer Bestandskonten. */
export function kalibrierLage(p: { aufnahme?: AufnahmeEintrag | null }, heute: string): KalibrierLage | null {
  if (!istNeuesKonto(p)) return null;
  const start = zurichDayKey(new Date(p.aufnahme!.ab!));
  const tag = tageZwischen(start, heute) + 1;
  const am = (n: number) => shiftIsoDate(start, n - 1);
  return { tag, laeuft: tag >= 1 && tag <= K.tage, bis: am(K.tage), testVon: am(K.testAbTag), testBis: am(K.testBisTag) };
}

/** Kein Urteil ueber Form und Oekonomie, solange die Phase laeuft. */
export const ohneFormUrteil = (p: { aufnahme?: AufnahmeEintrag | null }, heute: string): boolean => kalibrierLage(p, heute)?.laeuft === true;

/** Was statt der Form im Kontext steht. */
export const FORM_OFFEN =
  "Kalibrierphase (die ersten 14 Tage): noch kein Urteil ueber Form, Fitness, Ermuedung oder Laufoekonomie, weder gut noch schlecht. Es gibt noch keinen Vergleich. Fragt er danach, sag ihm genau das und dass nach zwei Wochen eine Zusammenfassung kommt.";

// ── DER TEST IN DER ZWEITEN WOCHE ───────────────────────────────────────────

export type TestZeile = {
  id?: string | null;
  date: string;
  title: string;
  detail?: string | null;
  sessionTyp?: string | null;
  slot?: string | null;
  durationMin?: number | null;
  watchSport?: string | null;
  pinned?: boolean | null;
  outcome?: string | null;
  herkunft?: string | null;
};

export type TestLage = {
  heute: string;
  zeilen: readonly TestZeile[];
  races: readonly { date: string; endDate?: string | null; cancelledAt?: Date | null }[];
  /** Verabredungen und feste Termine. */
  terminTage: ReadonlySet<string>;
  krank: boolean;
  /** Sperrt eine Beschwerde oder eine feste Regel den Test dieser Sportart an diesem Tag? */
  gesperrt: (sport: TestSport, tag: string) => boolean;
};

const TESTRUNDE = /(?<![a-zäöüß])testrunde(?![a-zäöüß])/i;
/** Ein Test dieser Sportart, wie ihn Coach oder Code eintraegt. */
export const istKalibrierTest = (z: TestZeile, sport: TestSport): boolean =>
  (TESTRUNDE.test(z.title) || istLeistungstest(z)) && sportFamilie(z.title, z.watchSport ?? null) === sport;

/** Hat er schon einen Test gemacht, der die Schwelle gesetzt hat? Der Schaetzwert eines Geraets ist keiner. */
export function testVorhanden(ps: PerformanceSettings | null | undefined, sport: TestSport): boolean {
  const feld = sport === "rad" ? "ftpWatts" : "thresholdPaceMinPerKm";
  return Boolean(sport === "rad" ? ps?.ftpProtokoll : ps?.paceProtokoll) || (ps?.testVerlauf ?? []).some((t) => t.feld === feld);
}

/** Fuer welche Sportarten fehlt der Test dieser Phase noch? */
export function offeneTests(p: AufnahmeProfil, l: TestLage): TestSport[] {
  const k = kalibrierLage(p, l.heute);
  if (!k || l.heute >= k.testBis || l.krank) return [];
  return zielSportarten(p).filter(
    (sport) =>
      !testVorhanden(p.performanceSettings, sport) &&
      !l.zeilen.some((z) => z.date <= k.testBis && z.outcome !== "ausgefallen" && istKalibrierTest(z, sport)) &&
      // Hat der Code ihn schon gesetzt, und seither wurde nicht neu gebaut, dann hat ihn jemand mit Absicht weggenommen.
      !(p.aufnahme?.kalibrierung?.tests ?? []).some((t) => t.sport === sport && (p.planLastRegeneratedAt?.getTime() ?? 0) <= Date.parse(t.am)),
  );
}

/** Liegt der Tag zu nah an einem Wettkampf, davor oder am Tag danach? */
const naheWettkampf = (tag: string, races: TestLage["races"]): boolean =>
  races.some((r) => !r.cancelledAt && r.date <= shiftIsoDate(tag, K.wettkampfAbstandTage) && (r.endDate ?? r.date) >= shiftIsoDate(tag, -1));

/**
 * Die Einheiten der zweiten Woche, an deren Stelle der Test stehen kann, die beste zuerst: eine harte
 * derselben Sportart (der Test ersetzt sie, die Woche wird nicht haerter), dann eine lockere. Nie heute,
 * nie an einem Ruhetag, nie etwas Vereinbartes, eine Verabredung oder die lange Einheit.
 */
export function testKandidaten(p: AufnahmeProfil, sport: TestSport, l: TestLage): TestZeile[] {
  const k = kalibrierLage(p, l.heute);
  if (!k) return [];
  const einsteiger = p.level === "einsteiger";
  const andere = l.zeilen.filter((z) => z.outcome !== "ausgefallen" && (["lauf", "rad"] as const).some((s) => s !== sport && istKalibrierTest(z, s))).map((z) => z.date);
  const hart = (z: TestZeile) => z.sessionTyp === "hit" || z.sessionTyp === "schwelle";
  const lang = (z: TestZeile) => einheitPasst({ ...z, detail: z.detail ?? "" } as Parameters<typeof einheitPasst>[0], "lang");
  return l.zeilen
    .filter(
      (z) =>
        z.date > l.heute &&
        z.date >= k.testVon &&
        z.date <= k.testBis &&
        !z.pinned &&
        z.outcome == null &&
        z.herkunft !== "standard" &&
        (z.sessionTyp === "z1z2" || hart(z)) &&
        !lang(z) &&
        sportFamilie(z.title, z.watchSport ?? null) === sport &&
        !l.terminTage.has(z.date) &&
        !naheWettkampf(z.date, l.races) &&
        !l.gesperrt(sport, z.date) &&
        andere.every((d) => Math.abs(tageZwischen(d, z.date)) >= K.testAbstandTage),
    )
    .sort((a, b) => (einsteiger ? Number(hart(a)) - Number(hart(b)) : Number(hart(b)) - Number(hart(a))) || a.date.localeCompare(b.date));
}

export type TestInhalt = { title: string; detail: string; sessionTyp: "schwelle" | "z1z2"; durationMin: number; arbeitMin: number | null; watchSport: WatchSport };

/**
 * Dieselben Einheiten, aber zuerst die, nach denen auch der Test der anderen Zielsportart noch Platz hat:
 * sonst nimmt der erste Test den einzigen Tag, der fuer beide gereicht haette.
 */
export function testReihenfolge(p: AufnahmeProfil, sport: TestSport, l: TestLage): TestZeile[] {
  const kandidaten = testKandidaten(p, sport, l);
  const andere = offeneTests(p, l).filter((s) => s !== sport && testKandidaten(p, s, l).length > 0);
  const laesstPlatz = (z: TestZeile) => {
    const zeilen = l.zeilen.map((x) => (x === z ? { ...x, ...testInhalt(sport, p.level, x.durationMin) } : x));
    return andere.every((s) => testKandidaten(p, s, { ...l, zeilen }).length > 0);
  };
  return [...kandidaten.filter(laesstPlatz), ...kandidaten.filter((z) => !laesstPlatz(z))];
}

/** Der Inhalt des Tests, ohne Zielwert (R-92). */
export function testInhalt(sport: TestSport, level: string | null | undefined, bisherMin?: number | null): TestInhalt {
  const watchSport: WatchSport = sport === "rad" ? "cycling" : "running";
  if (level === "einsteiger") {
    const min = Math.min(bisherMin && bisherMin > 0 ? bisherMin : 40, 40);
    return {
      title: sport === "rad" ? "Testrunde Rad (locker)" : "Testrunde Laufen (locker)",
      detail:
        sport === "rad"
          ? "Eine flache Strecke, die du wieder findest, rund 25 Minuten lang. Die ganze Runde locker und gleichmässig, du kannst dabei reden. Zeit und Puls melden."
          : "Eine flache Strecke, die du wieder findest, rund 25 Minuten lang. Die ganze Runde locker und gleichmässig, du kannst dabei reden. Gehen ist erlaubt. Zeit und Puls melden.",
      sessionTyp: "z1z2",
      durationMin: min,
      arbeitMin: null,
      watchSport,
    };
  }
  const title = sport === "rad" ? "Feldtest Rad (20 Minuten)" : "Feldtest Laufen (20 Minuten)";
  return {
    title,
    detail: `${testProtokoll({ title, watchSport, arbeitMin: K.testArbeitMin }) ?? ""} ${OHNE_ZIEL_SATZ}`.trim(),
    sessionTyp: "schwelle",
    durationMin: K.testMinuten,
    arbeitMin: K.testArbeitMin,
    watchSport,
  };
}

const SPORT_WORT: Record<TestSport, string> = { lauf: "Laufen", rad: "Rad" };

/** Fuer den Neuaufbau: der Test gehoert gleich hinein, damit der Code ihn nicht nachtraeglich setzen muss. */
export function testAuftrag(p: AufnahmeProfil, l: TestLage): string {
  const k = kalibrierLage(p, l.heute);
  // Steht er schon im bisherigen Plan, gehoert er auch in den neuen: der Neuaufbau ersetzt ihn sonst.
  const fehlt = offeneTests(p, l);
  const steht = (s: TestSport) => !l.krank && !l.gesperrt(s, l.heute) && l.zeilen.some((z) => z.date > l.heute && z.outcome == null && !z.pinned && istKalibrierTest(z, s));
  const offen = k && l.heute < k.testBis ? zielSportarten(p).filter((s) => fehlt.includes(s) || steht(s)) : [];
  if (!k || offen.length === 0) return "";
  const art =
    p.level === "einsteiger"
      ? "je eine lockere Testrunde (Titel «Testrunde …», sessionTyp z1z2, eine feste flache Strecke, Zeit und Puls melden), kein Test bis zum Anschlag"
      : `je ein Feldtest (Titel «Feldtest …», sessionTyp schwelle, arbeitMin ${K.testArbeitMin}) an der Stelle einer harten Einheit, ohne Zielwert`;
  return (
    `\n\nTEST IN DER ZWEITEN WOCHE (neues Konto): zwischen ${k.testVon} und ${k.testBis} ${art}: ${offen.map((s) => SPORT_WORT[s]).join(" und ")}. ` +
    `Ausgeruht, nicht am Tag nach einer harten Einheit${offen.length > 1 ? `, mit mindestens ${K.testAbstandTage} Tagen dazwischen` : ""}. Fehlt er, setzt ihn der Code.`
  );
}

// ── DIE ZUSAMMENFASSUNG ─────────────────────────────────────────────────────

export const KALIBRIERUNG_ENDE = { kind: "kalibrierung-ende", dedupKey: "einmal" } as const;

/** Standort, Abstand zum Ziel und Stufen kommen fertig aus der Zielleiter (lib/zielAnsicht.ts zielteile), je ein Text oder leer. */
export type Zusammenfassung = Leiterteile & {
  /** Gemachte Einheiten und Minuten je Woche in den zwei Wochen, aus den Aufzeichnungen. */
  einheiten: number;
  minutenProWoche: number | null;
  /** Tage auf der Piste (R-156) und Runden Golf (R-161) in derselben Zeit: Sie zaehlen nicht mit, der Text nennt sie daneben. */
  pistentage?: number;
  golfrunden?: number;
  tests: { sport: TestSport; stand: "gemacht" | "offen" }[];
  wochen: readonly { montag: string; label: string }[];
};

const stundenText = (min: number): string => (min < 60 ? `${Math.round(min)} Minuten` : `${(Math.round(min / 6) / 10).toString().replace(".", ",")} Stunden`);

/** Faellig vom Tag nach der Phase an, einmal; nach STARTWERTE.kalibrierung.zusammenfassungBisTag nicht mehr. */
export function zusammenfassungFaellig(p: AufnahmeProfil, heute: string): boolean {
  const k = kalibrierLage(p, heute);
  return k != null && k.tag > K.tage && k.tag <= K.zusammenfassungBisTag && p.aufnahme?.kalibrierung?.zusammenfassungAm == null && p.planPhaseLabel != null;
}

export function zusammenfassungText(z: Zusammenfassung): string {
  const absaetze: string[] = ["Deine ersten zwei Wochen sind um. So stehst du da:"];
  const [piste, golf] = [z.pistentage ?? 0, z.golfrunden ?? 0];
  const daneben = [
    piste > 0 && (piste === 1 ? "ein Tag auf der Piste" : `${piste} Tage auf der Piste`),
    golf > 0 && (golf === 1 ? "eine Runde Golf" : `${golf} Runden Golf`),
  ]
    .filter(Boolean)
    .join(" und ");
  const umfang =
    z.einheiten > 0 && z.minutenProWoche != null
      ? `${z.einheiten} ${z.einheiten === 1 ? "Einheit" : "Einheiten"}, im Schnitt ${stundenText(z.minutenProWoche)} pro Woche${daneben ? `, dazu ${daneben}` : ""}.`
      : daneben
        ? `Aufgezeichnet ${piste + golf === 1 ? "ist" : "sind"} bisher nur ${daneben}. Sag mir, was du sonst gemacht hast.`
        : "Aufgezeichnet ist noch nichts. Verbinde deine Uhr oder sag mir, was du gemacht hast.";
  const offen = z.tests.filter((t) => t.stand === "offen").map((t) => SPORT_WORT[t.sport]);
  absaetze.push(
    ["**Standort:**", z.standort.trim(), umfang, offen.length > 0 ? `Der Test (${offen.join(" und ")}) steht noch aus, bis dahin trainierst du nach Gefühl und Puls.` : ""].filter(Boolean).join(" "),
  );
  if (z.abstand.trim()) absaetze.push(`**Dein Ziel:** ${z.abstand.trim()}`);
  if (z.stufen.trim()) absaetze.push(`**Nächste Stufen:** ${z.stufen.trim()}`);
  if (z.wochen.length > 0) absaetze.push(`**Die nächsten vier Wochen:**\n${z.wochen.slice(0, 4).map((w) => `- ab ${kurz(w.montag)}: ${w.label}`).join("\n")}`);
  return absaetze.join("\n\n");
}
